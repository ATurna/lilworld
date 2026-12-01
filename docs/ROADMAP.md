# Roadmap

Work top to bottom. Each item is one task/PR. A milestone is done when every acceptance criterion passes and it's live on GitHub Pages.

## M0 — Foundation

- [x] Scaffold Vite + TS strict; folder layout per CLAUDE.md
- [x] ESLint, Prettier, Vitest, `typecheck` and `check` scripts
- [x] GitHub Actions CI (`npm run check` on push/PR)
- [x] GitHub Pages deploy from `main`

**Accept:** placeholder page live; CI green; `npm run check` passes locally.

## M1 — Map

- [x] Natural Earth admin-1 within the map scope (D7) → simplified compact asset in `public/` (scripted, reproducible)
- [x] PixiJS render, pan/zoom
- [x] Region size rebalance toward ~20–40k km² in the map build (D7)
- [x] Hover highlight; click → province panel (name, country)
- [x] Adjacency (land borders + straits/sea routes, D7) computed at build time, stored with the asset

**Accept:** whole map scope at 60 fps pan/zoom on a mid-range PC; asset < 5 MB gzipped.

## M2 — Sim core

- [x] State types, seeded RNG
- [x] Tick loop (daily/monthly/yearly cadence), pause + 1–5x, decoupled from render
- [x] Date display (BCE/CE, D12)
- [x] Save/load JSON (state + seed + command log)

**Accept:** determinism test (same seed + commands → identical state hash after 10 years); save→load round-trips exactly.

## M3 — Pops

- [x] Culture/religion/job data (historical where known, invented elsewhere; D4, D8) with validation
- [x] Starting pops per province
- [x] Systems: growth, job change, migration, assimilation, religion spread/mixing (tested individually)
- [x] Map modes: population, culture, religion
- [x] Region panel: population by culture, religion and job; each number explains why it's changing (D14)
- [x] Population-over-time charts per region and culture (D14)
- [x] World demographics view: biggest cultures, religions, jobs (D14)
- [x] Benchmark → set pop cap per province

**Accept:** 1 sim-year at max speed in < 2 s; populations visibly change over time; every panel number's explanation adds up to its change (test).

## M4 — Nations, economy, history

- [x] Polities (city-states, chiefdoms, tribes; D10) own provinces; unowned land; political map mode
- [x] Production/consumption → `needsMet`
- [x] Tax, unrest, revolts (D31)
- [x] War AI + border changes (D32)
- [x] Treasury spending: warrior upkeep, feeding dependants, famine relief, feasting, offerings (D30)
- [x] Chronicle panel (D33)
- [x] Tech tree: automatic research, spread from neighbours, bonuses (D11, D34)
- [x] Treasury builds monuments and irrigation works (D30)
- [x] Slavery and slave trade (D9, D35)
- [x] 3000 BCE era summary (reuses world demographics view); stop or continue (D5, D36)

**Accept:** 100-year run produces a readable chronicle; different seeds give different histories; no NaN/negative pops (invariant test); techs spread outward from where they appear (test).

## M5 — God tools

- [x] Command pipeline for player actions (D37)
- [x] Famine, plague, bumper harvest, migration wave, incite revolt (D38)
- [x] Toolbar + targeting (D39)

**Accept:** famine in a province measurably raises migration and unrest in following months (test).

## M6 — v1 release

- [x] Balance + bug + perf pass (D40)
- [x] Help overlay (D41)
- [ ] README with screenshots

**Accept:** fresh visitor can start, understand and meddle without instructions beyond the overlay.

## Later

Procedural world gen · sim in Web Worker · markets/trade (incl. long-distance trade as treasury spending, D30) · tribute · politics · playable nation
