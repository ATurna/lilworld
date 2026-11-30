# Roadmap

Work top to bottom. Each item is one task/PR. A milestone is done when every acceptance criterion passes and it's live on GitHub Pages.

## M0 — Foundation

- [x] Scaffold Vite + TS strict; folder layout per CLAUDE.md
- [x] ESLint, Prettier, Vitest, `typecheck` and `check` scripts
- [x] GitHub Actions CI (`npm run check` on push/PR)
- [x] GitHub Pages deploy from `main`

**Accept:** placeholder page live; CI green; `npm run check` passes locally.

## M1 — Map

- [ ] Natural Earth admin-1 → simplified compact asset in `public/` (scripted, reproducible)
- [ ] PixiJS render, pan/zoom
- [ ] Hover highlight; click → province panel (name, country)
- [ ] Adjacency computed at build time, stored with the asset

**Accept:** whole Earth at 60 fps pan/zoom on a mid-range PC; asset < 5 MB gzipped.

## M2 — Sim core

- [ ] State types, seeded RNG
- [ ] Tick loop (daily/monthly/yearly cadence), pause + 1–5x, decoupled from render
- [ ] Date display
- [ ] Save/load JSON (state + seed + command log)

**Accept:** determinism test (same seed + commands → identical state hash after 10 years); save→load round-trips exactly.

## M3 — Pops

- [ ] Culture/religion/job data (real-world, simplified) with validation
- [ ] Starting pops per province
- [ ] Systems: growth, job change, migration, assimilation (tested individually)
- [ ] Map modes: population, culture, religion; pop breakdown in panel
- [ ] Benchmark → set pop cap per province

**Accept:** 1 sim-year at max speed in < 2 s; populations visibly change over time.

## M4 — Nations, economy, history

- [ ] Nations own provinces; political map mode
- [ ] Production/consumption → `needsMet`
- [ ] Tax, unrest, revolts
- [ ] War AI + border changes
- [ ] Chronicle panel

**Accept:** 100-year run produces a readable chronicle; different seeds give different histories; no NaN/negative pops (invariant test).

## M5 — God tools

- [ ] Command pipeline for player actions
- [ ] Famine, plague, bumper harvest, migration wave, incite revolt
- [ ] Toolbar + targeting

**Accept:** famine in a province measurably raises migration and unrest in following months (test).

## M6 — v1 release

- [ ] Balance + bug + perf pass
- [ ] Help overlay
- [ ] README with screenshots

**Accept:** fresh visitor can start, understand and meddle without instructions beyond the overlay.

## Later

Procedural world gen · sim in Web Worker · markets/trade · politics · playable nation
