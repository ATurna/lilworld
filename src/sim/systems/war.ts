/**
 * Wars (DESIGN §7, D32). Warriors stay in their provinces; a polity's strength is its warriors
 * × (1 + its tech warrior bonus, D34).
 * - Declaring (yearly): a polity at peace looks at the polities it borders (land or sea). The best
 *   target has the highest strength ratio × culture bias (kin are attacked less); if the ratio is at
 *   least `minRatio`, it attacks with chance yearlyChance × bias × min(ratio / minRatio, 2). A polity
 *   fights one war at a time.
 * - Fighting (monthly): the attacker strikes the defender's border province with the fewest warriors.
 *   Attack = frontShare of its warriors; defence = that province's warriors + defenderReserve of the
 *   rest; the attacker wins with probability A / (A + D). Both sides lose warriors.
 * - Capture: the province changes hands; its (local) warriors stay and serve the attacker; the
 *   sack kills some people, some pops of a culture other than the attacker's are enslaved in place, and
 *   unrest jumps. A polity with no provinces left is destroyed.
 * - Peace: after `maxCaptures`, when either side falls below `exhaustion` of its warriors at the
 *   start, after `maxYears`, or when they no longer border each other.
 * - Raids (yearly, after declaring; D35): a polity still at peace looks at the provinces it borders
 *   (land or sea, owned by others or unowned) that hold people of another culture, and picks the
 *   one with the weakest defence (its warriors × their owner's tech bonus). If its front is at least
 *   `slavery.raidMinRatio` × that, it raids with chance `raidYearlyChance`, winning with
 *   front / (front + defence). Both sides lose warriors as in a battle; a win carries off
 *   `raidTaken` of the province's foreign non-warriors as slaves to the raider's bordering province.
 */
import { TechBonus } from '../content';
import { Cause, recordPop } from '../ledger';
import type { MapData } from '../map';
import { moveCapital } from '../polities';
import { next } from '../rng';
import { Job, NO_OWNER, removePop, type SimState, type War } from '../state';
import type { System } from '../tick';
import { applyMoves, planMove, type PopContext } from './context';
import { polityBonus } from './tech';

interface Tally {
  /** Warriors per province, and per polity with its province count. */
  provinceWarriors: Float64Array;
  warriors: Float64Array;
  provinces: Int32Array;
}

function tally(t: Tally, state: SimState): Tally {
  const n = state.provinces.ownerId.length;
  const polities = state.polities.name.length;
  if (t.provinceWarriors.length !== n) t.provinceWarriors = new Float64Array(n);
  if (t.warriors.length < polities) {
    t.warriors = new Float64Array(polities * 2);
    t.provinces = new Int32Array(polities * 2);
  }
  t.provinceWarriors.fill(0);
  t.warriors.fill(0);
  t.provinces.fill(0);
  const pops = state.pops;
  for (let p = 0; p < n; p++) {
    const owner = state.provinces.ownerId[p] ?? NO_OWNER;
    let w = 0;
    const list = pops.byProvince[p];
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const id = list[i] ?? 0;
        if (pops.job[id] === Job.Warrior) w += pops.size[id] ?? 0;
      }
    }
    t.provinceWarriors[p] = w;
    if (owner === NO_OWNER) continue;
    t.warriors[owner] = (t.warriors[owner] ?? 0) + w;
    t.provinces[owner] = (t.provinces[owner] ?? 0) + 1;
  }
  return t;
}

const createTally = (): Tally => ({
  provinceWarriors: new Float64Array(0),
  warriors: new Float64Array(0),
  provinces: new Int32Array(0),
});

export function createWarSystems(ctx: PopContext): { declare: System; fight: System } {
  const t = createTally();
  return {
    declare: {
      name: 'war-declare',
      cadence: 'yearly',
      run: (state, map) => {
        declareWars(ctx, tally(t, state), state, map);
        raid(ctx, t, state, map);
      },
    },
    fight: {
      name: 'war',
      cadence: 'monthly',
      run: (state, map) => {
        if (state.wars.length > 0) fightWars(ctx, tally(t, state), state, map);
      },
    },
  };
}

export function declareWars(ctx: PopContext, t: Tally, state: SimState, map: MapData): void {
  const W = ctx.content.pops.war;
  const cultures = ctx.content.cultures;
  const owners = state.provinces.ownerId;
  const pol = state.polities;
  const count = pol.name.length;
  const atWar = new Uint8Array(count);
  for (const w of state.wars) {
    atWar[w.attacker] = 1;
    atWar[w.defender] = 1;
  }
  // Provinces per polity, in id order (yearly, so plain arrays are fine).
  const held: number[][] = Array.from({ length: count }, () => []);
  for (let p = 0; p < owners.length; p++) {
    const o = owners[p] ?? NO_OWNER;
    if (o !== NO_OWNER) held[o]?.push(p);
  }
  const might = (o: number): number =>
    (t.warriors[o] ?? 0) * (1 + polityBonus(ctx.content, state, o, TechBonus.Warriors));
  for (let a = 0; a < count; a++) {
    const strength = might(a);
    if (atWar[a] === 1 || strength <= 0 || (held[a]?.length ?? 0) === 0) continue;
    let best = -1;
    let bestScore = 0;
    let bestRatio = 0;
    let bestBias = 0;
    for (const p of held[a] ?? []) {
      const province = map.provinces[p];
      if (!province) continue;
      for (const links of [province.neighbours, province.seaNeighbours]) {
        for (const q of links) {
          const b = owners[q] ?? NO_OWNER;
          if (b === NO_OWNER || b === a || atWar[b] === 1) continue;
          const ratio = Math.min(strength / Math.max(might(b), 1), 10 * W.minRatio);
          if (ratio < W.minRatio) continue;
          const ca = pol.culture[a] ?? 0;
          const cb = pol.culture[b] ?? 0;
          const bias =
            ca === cb
              ? W.sameCultureBias
              : cultures[ca]?.group === cultures[cb]?.group
                ? W.sameGroupBias
                : 1;
          const score = ratio * bias;
          if (score > bestScore || (score === bestScore && b < best)) {
            best = b;
            bestScore = score;
            bestRatio = ratio;
            bestBias = bias;
          }
        }
      }
    }
    if (best < 0) continue;
    const chance = W.yearlyChance * bestBias * Math.min(bestRatio / W.minRatio, 2);
    if (next(state.rng) >= chance) continue;
    state.wars.push({
      attacker: a,
      defender: best,
      startDay: state.day,
      captures: 0,
      attackerWarriors: t.warriors[a] ?? 0,
      defenderWarriors: t.warriors[best] ?? 0,
    });
    atWar[a] = 1;
    atWar[best] = 1;
    state.events.push({ day: state.day, type: 'war', province: NO_OWNER, polity: a, other: best });
  }
}

export function raid(ctx: PopContext, t: Tally, state: SimState, map: MapData): void {
  const W = ctx.content.pops.war;
  const S = ctx.content.pops.slavery;
  const pops = state.pops;
  const owners = state.provinces.ownerId;
  const count = state.polities.name.length;
  const atWar = new Uint8Array(count);
  for (const w of state.wars) {
    atWar[w.attacker] = 1;
    atWar[w.defender] = 1;
  }
  const bonus = (o: number): number => 1 + polityBonus(ctx.content, state, o, TechBonus.Warriors);
  // Yearly, so plain arrays are fine: provinces per polity in id order.
  const held: number[][] = Array.from({ length: count }, () => []);
  for (let p = 0; p < owners.length; p++) {
    const o = owners[p] ?? NO_OWNER;
    if (o !== NO_OWNER) held[o]?.push(p);
  }
  for (let a = 0; a < count; a++) {
    const front = (t.warriors[a] ?? 0) * W.frontShare * bonus(a);
    if (atWar[a] === 1 || front <= 0) continue;
    const culture = state.polities.culture[a] ?? 0;
    let target = -1;
    let home = -1;
    let defence = 0;
    for (const p of held[a] ?? []) {
      const province = map.provinces[p];
      if (!province) continue;
      for (const links of [province.neighbours, province.seaNeighbours]) {
        for (const q of links) {
          const b = owners[q] ?? NO_OWNER;
          if (b === a || (b !== NO_OWNER && atWar[b] === 1)) continue;
          const d = (t.provinceWarriors[q] ?? 0) * bonus(b);
          if (target >= 0 && (d > defence || (d === defence && q >= target))) continue;
          if (foreigners(state, q, culture) * S.raidTaken < 1) continue;
          target = q;
          home = p;
          defence = d;
        }
      }
    }
    if (target < 0 || front < S.raidMinRatio * defence) continue;
    if (next(state.rng) >= S.raidYearlyChance) continue;
    const won = next(state.rng) * (front + defence) < front;
    const lossA = won ? W.winnerCasualties : W.loserCasualties;
    const lossD = won ? W.loserCasualties : W.winnerCasualties;
    killWarriors(ctx, t, state, a, lossA * W.frontShare, -1, 0);
    const list = pops.byProvince[target] ?? [];
    const b = owners[target] ?? NO_OWNER;
    for (let i = list.length - 1; i >= 0; i--) {
      const id = list[i] ?? 0;
      if (pops.job[id] !== Job.Warrior) continue;
      const lost = kill(ctx, state, id, lossD);
      t.provinceWarriors[target] = (t.provinceWarriors[target] ?? 0) - lost;
      if (b !== NO_OWNER) t.warriors[b] = (t.warriors[b] ?? 0) - lost;
    }
    if (!won) continue;
    let taken = 0;
    for (const id of list) {
      const job = pops.job[id];
      if (pops.culture[id] === culture || job === Job.Slave || job === Job.Warrior) continue;
      const amount = (pops.size[id] ?? 0) * S.raidTaken;
      taken += amount;
      planMove(ctx, id, amount, home, pops.culture[id] ?? 0, pops.religion[id] ?? 0, Job.Slave);
    }
    applyMoves(ctx, pops, Cause.Enslaved);
    if (taken >= ctx.content.pops.raidMinPeople) {
      state.events.push({ day: state.day, type: 'raid', province: target, polity: a, other: b });
    }
  }
}

/** People in province `p` who could be carried off by a polity of `culture`: other cultures, not warriors or slaves. */
function foreigners(state: SimState, p: number, culture: number): number {
  const pops = state.pops;
  let n = 0;
  for (const id of pops.byProvince[p] ?? []) {
    const job = pops.job[id];
    if (pops.culture[id] === culture || job === Job.Slave || job === Job.Warrior) continue;
    n += pops.size[id] ?? 0;
  }
  return n;
}

export function fightWars(ctx: PopContext, t: Tally, state: SimState, map: MapData): void {
  let kept = 0;
  for (let i = 0; i < state.wars.length; i++) {
    const w = state.wars[i];
    if (!w) continue;
    if (!fight(ctx, t, state, map, w)) state.wars[kept++] = w;
  }
  state.wars.length = kept;
}

/** One month of a war; returns true when it ended. */
function fight(ctx: PopContext, t: Tally, state: SimState, map: MapData, w: War): boolean {
  const W = ctx.content.pops.war;
  const { attacker, defender } = w;
  const peace = (): true => {
    state.events.push({
      day: state.day,
      type: 'peace',
      province: NO_OWNER,
      polity: attacker,
      other: defender,
    });
    return true;
  };
  if ((t.provinces[attacker] ?? 0) === 0 || (t.provinces[defender] ?? 0) === 0) return peace();
  const target = weakestBorder(t, state, map, attacker, defender);
  if (target < 0) return peace();
  const front = t.provinceWarriors[target] ?? 0;
  const bonus = (o: number): number => 1 + polityBonus(ctx.content, state, o, TechBonus.Warriors);
  const a = (t.warriors[attacker] ?? 0) * W.frontShare * bonus(attacker);
  const d = (front + W.defenderReserve * ((t.warriors[defender] ?? 0) - front)) * bonus(defender);
  const won = a + d > 0 && next(state.rng) * (a + d) < a;
  const lossA = won ? W.winnerCasualties : W.loserCasualties;
  const lossD = won ? W.loserCasualties : W.winnerCasualties;
  killWarriors(ctx, t, state, attacker, lossA * W.frontShare, -1, 0);
  killWarriors(ctx, t, state, defender, lossD * W.defenderReserve, target, lossD);
  if (won) {
    w.captures++;
    if (capture(ctx, t, state, target, attacker, defender)) {
      state.events.push({
        day: state.day,
        type: 'destroyed',
        province: target,
        polity: defender,
        other: attacker,
      });
      return true;
    }
  }
  if (
    w.captures >= W.maxCaptures ||
    (t.warriors[attacker] ?? 0) < W.exhaustion * w.attackerWarriors ||
    (t.warriors[defender] ?? 0) < W.exhaustion * w.defenderWarriors ||
    state.day - w.startDay >= W.maxYears * 365
  ) {
    return peace();
  }
  return false;
}

/** Defender's province bordering the attacker (land or sea) with the fewest warriors, or -1. */
function weakestBorder(
  t: Tally,
  state: SimState,
  map: MapData,
  attacker: number,
  defender: number,
): number {
  const owners = state.provinces.ownerId;
  let best = -1;
  for (let p = 0; p < owners.length; p++) {
    if (owners[p] !== defender) continue;
    const province = map.provinces[p];
    if (!province) continue;
    let borders = false;
    for (const q of province.neighbours) if (owners[q] === attacker) borders = true;
    for (const q of province.seaNeighbours) if (owners[q] === attacker) borders = true;
    if (!borders) continue;
    if (best < 0 || (t.provinceWarriors[p] ?? 0) < (t.provinceWarriors[best] ?? 0)) best = p;
  }
  return best;
}

/**
 * Kills `rate` of a polity's warriors (`focusRate` in province `focus`), recording the deaths and
 * keeping the tally current.
 */
function killWarriors(
  ctx: PopContext,
  t: Tally,
  state: SimState,
  polity: number,
  rate: number,
  focus: number,
  focusRate: number,
): void {
  const pops = state.pops;
  const owners = state.provinces.ownerId;
  for (let p = 0; p < owners.length; p++) {
    if (owners[p] !== polity) continue;
    const list = pops.byProvince[p];
    if (!list) continue;
    const r = p === focus ? focusRate : rate;
    // Backwards: removing a pop shifts the later ids in the list.
    for (let i = list.length - 1; i >= 0; i--) {
      const id = list[i] ?? 0;
      if (pops.job[id] !== Job.Warrior) continue;
      const lost = kill(ctx, state, id, r);
      t.provinceWarriors[p] = (t.provinceWarriors[p] ?? 0) - lost;
      t.warriors[polity] = (t.warriors[polity] ?? 0) - lost;
    }
  }
}

/** Kills `rate` of pop `id` (all of it if under one person would remain); returns the dead. */
function kill(ctx: PopContext, state: SimState, id: number, rate: number): number {
  const pops = state.pops;
  const before = pops.size[id] ?? 0;
  const size = before * (1 - rate);
  const after = size < 1 ? 0 : size;
  const p = pops.province[id] ?? 0;
  recordPop(
    ctx.ledger,
    p,
    pops.culture[id] ?? 0,
    pops.religion[id] ?? 0,
    pops.job[id] ?? 0,
    Cause.War,
    after - before,
  );
  if (size < 1) removePop(pops, id);
  else pops.size[id] = size;
  return before - after;
}

/** The attacker takes province `p`. Returns true if the defender has no provinces left. */
function capture(
  ctx: PopContext,
  t: Tally,
  state: SimState,
  p: number,
  attacker: number,
  defender: number,
): boolean {
  const W = ctx.content.pops.war;
  const pops = state.pops;
  state.provinces.ownerId[p] = attacker;
  // Fighting wrecks irrigation works (D30).
  const irrigation = state.provinces.irrigation;
  irrigation[p] = Math.max(0, (irrigation[p] ?? 0) - ctx.content.pops.building.captureLoss);
  t.provinces[attacker] = (t.provinces[attacker] ?? 0) + 1;
  t.provinces[defender] = (t.provinces[defender] ?? 0) - 1;
  state.events.push({
    day: state.day,
    type: 'capture',
    province: p,
    polity: attacker,
    other: defender,
  });
  moveCapital(state, defender);
  const destroyed = (t.provinces[defender] ?? 0) === 0;
  const list = pops.byProvince[p] ?? [];
  // The province's warriors are locals: they stay and now serve the attacker (a garrison).
  t.warriors[defender] = (t.warriors[defender] ?? 0) - (t.provinceWarriors[p] ?? 0);
  // Sack, then enslavement of other cultures, then unrest. Backwards: removals shift the list.
  for (let i = list.length - 1; i >= 0; i--) kill(ctx, state, list[i] ?? 0, W.sackDeaths);
  const culture = state.polities.culture[attacker] ?? 0;
  for (const id of list) {
    const job = pops.job[id];
    if (pops.culture[id] === culture || job === Job.Slave || job === Job.Warrior) continue;
    const amount = (pops.size[id] ?? 0) * W.enslaved;
    planMove(ctx, id, amount, p, pops.culture[id] ?? 0, pops.religion[id] ?? 0, Job.Slave);
  }
  applyMoves(ctx, pops, Cause.Enslaved);
  for (const id of list) pops.unrest[id] = Math.min(1, (pops.unrest[id] ?? 0) + W.conquestUnrest);
  // The garrison, after the sack, counts for the attacker.
  let stayed = 0;
  for (const id of list) if (pops.job[id] === Job.Warrior) stayed += pops.size[id] ?? 0;
  t.provinceWarriors[p] = stayed;
  t.warriors[attacker] = (t.warriors[attacker] ?? 0) + stayed;
  return destroyed;
}
