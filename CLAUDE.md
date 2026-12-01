# CLAUDE.md — Worldglass

Browser world/society simulator: Victoria 2-style pops + emergent history + god sandbox on the real Earth map (v1). Player observes and meddles; does not play a nation.
Docs: `docs/DESIGN.md` (what), `docs/ROADMAP.md` (order + acceptance criteria), `docs/DECISIONS.md` (why). Read only the sections relevant to the current task.

## Communication

- Ask before implementing when a requirement is ambiguous or a design choice isn't covered by the docs. Batch questions; offer options with a recommended one.
- Don't invent features or expand scope. Out-of-scope ideas become GitHub issues labelled `idea` (check for duplicates first), not code; list their links under "Suggestions". Approved ideas move into ROADMAP.md.
- Final report for every task, in this format and nothing more:
  ```
  Done: <1–3 lines>
  Files: <changed files>
  Checks: lint/typecheck/test/build — pass/fail
  Decisions needed: <none | list>
  Suggestions: <none | idea issue links>
  ```

## Working style

- Plan before multi-file changes. One task = one branch = one PR.
- Edit existing code over adding abstractions. No speculative generality, unused code, or new dependencies without asking.
- Run all checks and fix failures before reporting done.

## Stack

TypeScript (strict, `noUncheckedIndexedAccess`), Vite, npm, PixiJS (map), plain HTML/CSS UI, Vitest, ESLint + Prettier, GitHub Actions CI, GitHub Pages.

## Architecture rules

1. `src/sim/` is pure TS: no DOM, PixiJS or browser APIs. Runs in Node and a Web Worker.
2. Render/UI only read sim state. All mutations go through commands (`src/sim/commands/`).
3. Deterministic: randomness only via seeded `src/sim/rng.ts`. No `Math.random`, `Date.now`, or order-dependent iteration over Maps/Sets in sim logic.
4. Data-driven: content in `src/data/*.json`, validated on load.
5. One system per mechanic in `src/sim/systems/`, run in fixed order by `tick.ts`.

## Performance rules

- Hot paths (per-tick, per-pop): no per-iteration allocations, closures, or `map/filter` chains; plain `for` loops; typed/preallocated arrays where it matters.
- Entities referenced by numeric ID, stored in ID-indexed arrays.
- Systems that don't need daily resolution run monthly/yearly.
- Renderer updates only what changed; never rebuild all province geometry per frame.
- Measure before non-obvious optimizations; benchmarks live in `bench/`.

## Layout

```
src/sim/{state,tick,rng}.ts  src/sim/systems/  src/sim/commands/
src/render/  src/ui/  src/data/  src/main.ts
tests/ (mirrors src/)  bench/  docs/  public/
```

## Commands

`npm run dev` · `npm test` · `npm run lint` · `npm run typecheck` · `npm run build` · `npm run check` (all four non-dev checks)

## Definition of done

- `npm run check` passes
- New/changed sim logic has tests; determinism test where relevant
- Conventional Commits (`feat:` `fix:` `refactor:` `perf:` `test:` `docs:` `chore:`)
- ROADMAP checkboxes ticked; new decisions logged in DECISIONS.md

## Git

`main` always deployable. Branch per task (`feat/m1-map-render`). PR into `main`; CI must pass.

## Content & legal

Victoria 2 is inspiration only: no Paradox names, text, art or data. Map: Natural Earth (public domain). Log any other data source + licence in DECISIONS.md before use.
