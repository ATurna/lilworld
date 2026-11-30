# Decisions

Format: ID — title · Status · Choice · Why · Trade-off. Append only; mark superseded entries instead of deleting.

**D1 — Browser, TypeScript** · Accepted
Choice: TS + Vite, single-player, client-only, GitHub Pages.
Why: playable from a link; TS is the standard for browser games and fast enough for the sim.
Trade-off: none significant.

**D2 — PixiJS renderer** · Accepted
Choice: PixiJS (WebGL).
Why: thousands of province polygons with smooth pan/zoom need GPU rendering.
Trade-off: extra dependency.

**D3 — Pure, deterministic sim** · Accepted
Choice: `src/sim/` has no browser deps; seeded RNG; mutations via commands.
Why: testable, replayable saves, movable to a Web Worker without rewrite.
Trade-off: discipline required (enforced by CLAUDE.md rules).

**D4 — Real-world data for v1** · Accepted
Choice: Natural Earth admin-1 (public domain) + simplified real cultures/religions/nations. Procedural gen deferred.
Why: effort goes into simulation, not world gen.
Trade-off: modern province boundaries may not match a historical start.

**D5 — Start era** · OPEN (owner: Abhay, needed before M1)
Options: (a) present-day — data ready, fastest; (b) historical date, e.g. 1836 — stronger Victoria 2 feel, needs historical border data + research.

**D6 — TypeScript 6.0 pinned** · Accepted
Choice: `typescript ~6.0` instead of 7.
Why: typescript-eslint supports TS ≤ 6.0; TS 7 dropped the JS compiler API it relies on. Type-checking is identical.
Trade-off: slower `tsc` than TS 7 (irrelevant at current size). Revisit when typescript-eslint supports TS 7.
