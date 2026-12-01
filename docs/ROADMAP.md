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
- [x] README with screenshots

**Accept:** fresh visitor can start, understand and meddle without instructions beyond the overlay.

## M7 — Worldglass

Items in work order. Diagnosis numbers are reviewed before M8 starts; if a pure data fix solves Europe, it lands in M7.

- [x] Rename lilworld → Worldglass (repo, package, title, docs, Pages base path) (D42)
- [x] Security hardening: pin Actions to SHAs; validate culture/religion IDs in saves (D43)
- [x] Bug: culture tab doesn't list all cultures (D23, D26)
- [x] FPS/tick-rate debug readout
- [x] Regional reference: historical-estimate population by region ~3000 BCE (source + licence in DECISIONS.md) (D44)
- [ ] Regional balance report: population share, births, deaths, net migration, harvest/pop by region over 150 years, several seeds; compares sim vs reference; checks seed variety (bench/)
- [ ] Europe overpopulation diagnosis: identify cause from the report (D__)
- [ ] Mobile: touch pan/pinch-zoom, tap select/target, narrow-screen layout, touch-sized toolbar/panels; fix overlay icon misalignment (DPR/resolution scaling) (D__)
- [ ] Nation readability: on-map polity labels, distinct neighbouring colours, hover tooltip, highlight whole polity on select; default to political map
- [ ] Era summary: quick restart (same/new seed) + highlights

**Accept:** site deploys as Worldglass; usable on a phone with no keyboard or mouse; regional report runs in `npm run bench`.

## M8 — Land and climate

Oversized at start of M8: Europe, the Baltics, east/south India, North Africa, East Africa.

- [ ] Terrain: per-province terrain type (river floodplain, temperate forest, steppe, desert, highland, etc.) from map data; affects farm yield, carrying capacity, movement; movement costs curb war snowballing/beelining (D__)
- [ ] Tech-gated land use: forest/clay soils yield little until bronze/iron tools and ploughs (ties into tech tree, D34)
- [ ] Weather: yearly regional harvest variation; marginal climates swing harder than irrigated cores (D__)
- [ ] Climate: slow multi-decade/century shifts (e.g. aridification episodes) shifting regional yields (D__)
- [ ] Storage buffering: polities/temples smooth bad years; famine hits periphery harder than cores (D__)
- [ ] Disease pressure: density-linked mortality so dense cores act as population sinks (D__)
- [ ] God tools: drought, cold snap, good-year blessing using the weather system (extends D38)
- [ ] Map mode: terrain and current weather/climate overlays

**Accept:** Europe's share of world population ≤ 20% at year 100 across 5 seeds (test); every report region's population share within 0.5×–2× of the historical reference at year 100 across 5 seeds, band fixed in the diagnosis decision (test); river-valley cores are the densest regions at start and year 100 (test); a drought measurably raises famine, migration and unrest in affected provinces (test); determinism holds.

## M9 — Legibility and meddling

- [ ] Census tab: per-polity demographics by culture/religion/job/province, groupable/sortable (original UI/text only)
- [ ] Event visibility: map pings/icons, revolt hatching, unrest/tech/monument map modes, clickable event toasts with filters
- [ ] Chronicle flavour: named people/places, causes, grouped events
- [ ] Meddling feedback: before/after impact panel for god-tool targets; "divine" causes tagged in chronicle
- [ ] Bigger god tools: flood, plus larger-area/longer/stronger versions of the M8 weather tools

**Accept:** after a 100-year run a new player can answer from the UI alone: which polity is biggest and what it is made of (census); where and why the last revolt happened (map + chronicle); what their last god tool changed (impact panel). Divine causes are tagged in the chronicle (test).

## Later

Sim in Web Worker · procedural world gen · markets/trade (incl. long-distance trade as treasury spending, D30) · tribute · politics · playable nation
