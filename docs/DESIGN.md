# Design — lilworld

Source of truth for _what_ the game is. Change here first, then code.

## Vision

A living world in the browser: pops are born, work, starve, migrate, convert and revolt across real Earth; nations rise and fall; the game writes the history. Watch it or reach in and change it.

## Pillars (tie-breakers for any design question)

1. **Emergent:** stories come from interacting systems, never scripts.
2. **Inspectable:** every number on screen can be clicked to see why.
3. **Consequential:** god actions ripple through systems.
4. **Zero-install:** single-player, runs fully in the browser.

## Player

- **Observe:** pan/zoom, map modes, inspect province/pop/nation, read chronicle, time control (pause, 1–5x).
- **Meddle:** god tools (see §7).
- Not v1: playing as a nation or character.

## Systems (v1)

### 1. Map

- Provinces = Natural Earth admin-1, simplified.
- Province: `id, name, terrain, neighbours[], ownerId, popIds[]`.
- Map modes: political, population, culture, religion, unrest.

### 2. Time

- Tick = 1 day. Systems declare cadence: daily / monthly / yearly.
- Sim speed independent of frame rate.

### 3. Pops

- Pop = unique (province, culture, religion, job).
- Fields: `size, cultureId, religionId, job, wealth, needsMet (0–1), unrest (0–1)`.
- Jobs: farmer, labourer, artisan, soldier, clergy, aristocrat.
- Monthly: growth/decline from `needsMet`; job change toward better income; migration to better neighbouring provinces; slow assimilation/conversion toward owner's culture/religion.
- Unrest rises from unmet needs and culture/religion mismatch with owner.

### 4. Economy

- Province output (food, goods) = f(pops by job, terrain).
- Pops consume locally → `needsMet`. No global market in v1.

### 5. Nations

- `id, name, primaryCultureId, religionId, provinceIds[], treasury`.
- Tax from pops. Simple AI: strong vs weaker neighbour → chance of war; resolved by soldier strength over time; provinces transfer.
- High-unrest provinces can revolt and form new nations.

### 6. Chronicle

- Dated text log of notable events (wars, famines, revolts, new nations, mass migration). Filterable by type/nation. Text-only UI.

### 7. God tools

- Target province or region → famine, plague, bumper harvest, migration wave, incite revolt.
- Each is a command (deterministic, replayable).

### 8. Save/load

- Full state + seed + command log → JSON (file and browser storage).

## Out of scope (v1)

Procedural world/history gen · global markets/trade/industry · politics/ideology/diplomacy · playable nation/character · multiplayer.

## Open questions

- Start era → DECISIONS D5.
- Max pops per province → set by benchmark in M3.
