/**
 * Commands (D3, D37): the only way player actions change sim state. A command applies at
 * once, on the current day before that day's tick, and is logged so the run can be replayed.
 * The god tools (DESIGN §10, M5) each target one province.
 */
import type { MapData } from '../map';
import type { SimState } from '../state';
import type { PopContext } from '../systems/context';
import { migrationWave } from '../systems/migration';
import { startPlague } from '../systems/plague';
import { inciteRevolt } from '../systems/revolt';
import { tick, type System } from '../tick';

export type Command = {
  readonly type: 'famine' | 'bumper' | 'plague' | 'migrationWave' | 'inciteRevolt';
  readonly province: number;
};

export const COMMAND_TYPES: readonly Command['type'][] = [
  'famine',
  'bumper',
  'plague',
  'migrationWave',
  'inciteRevolt',
];

/** A command and the sim day it was applied on. */
export interface LoggedCommand {
  readonly day: number;
  readonly command: Command;
}

/** What commands need from the running sim: its systems and their shared context. */
export interface CommandSim {
  readonly systems: readonly System[];
  readonly context: PopContext;
}

/** Applies a player command now and logs it. Throws on an unknown type or province. */
export function issueCommand(
  state: SimState,
  map: MapData,
  ctx: PopContext,
  command: Command,
): void {
  if (!COMMAND_TYPES.includes(command.type)) {
    throw new Error(`unknown command ${command.type}`);
  }
  const p = command.province;
  if (!Number.isInteger(p) || p < 0 || p >= map.provinces.length) {
    throw new Error(`command ${command.type}: no province ${String(p)}`);
  }
  HANDLERS[command.type](state, map, ctx, p);
  state.commandLog.push({ day: state.day, command });
}

type Handler = (state: SimState, map: MapData, ctx: PopContext, province: number) => void;

/** Sets a god harvest factor on province `p` for `harvestDays` from today. */
function setHarvest(state: SimState, ctx: PopContext, p: number, factor: number): void {
  state.provinces.godHarvest[p] = factor;
  state.provinces.godHarvestUntil[p] = state.day + ctx.content.pops.god.harvestDays;
}

/** What each command does to state; keyed by type, so a command without a handler won't typecheck. */
const HANDLERS: { readonly [T in Command['type']]: Handler } = {
  famine: (state, _map, ctx, p) => {
    setHarvest(state, ctx, p, ctx.content.pops.god.famineHarvest);
  },
  bumper: (state, _map, ctx, p) => {
    setHarvest(state, ctx, p, ctx.content.pops.god.bumperHarvest);
  },
  plague: (state, _map, ctx, p) => {
    startPlague(ctx, state, p);
  },
  migrationWave: (state, map, ctx, p) => {
    migrationWave(ctx, state, map, p);
  },
  inciteRevolt: (state, _map, ctx, p) => {
    inciteRevolt(ctx, state, p);
  },
};

/**
 * Ticks `state` up to `untilDay`, issuing each logged command before the tick of its day,
 * so a fresh start plus a command log reproduces the original run.
 */
export function replay(
  state: SimState,
  map: MapData,
  sim: CommandSim,
  log: readonly LoggedCommand[],
  untilDay: number,
): void {
  let next = 0;
  for (;;) {
    for (let entry = log[next]; entry !== undefined && entry.day <= state.day; entry = log[next]) {
      if (entry.day < state.day)
        throw new Error(`command for day ${String(entry.day)} is in the past`);
      issueCommand(state, map, sim.context, entry.command);
      next++;
    }
    if (state.day >= untilDay) return;
    tick(state, map, sim.systems);
  }
}
