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

**D4 — Real map, invented peoples** · Accepted (revised 2026-11-30, see D5)
Choice: Natural Earth admin-1 (public domain) map stays real. Cultures, religions and nations are historical where known and invented where history is unknown. Procedural gen deferred.
Why: effort goes into simulation, not world gen; a 3500 BCE start (D5) has little reliable data on peoples.
Trade-off: modern province boundaries don't match the era; invented content must stay believable.
Originally: "Natural Earth admin-1 (public domain) + simplified real cultures/religions/nations."

**D5 — Start era: 3500 BCE, Copper Age** · Accepted (2026-11-30)
Choice: start 1 Jan 3500 BCE. On 1 Jan 3000 BCE the game pauses and shows a summary (chronicle, biggest nations, population); the player can stop or continue indefinitely.
Why: fits the design's mechanics (local economies, wars by numbers, religion/culture-driven unrest); early state formation is rich emergent material; little known history to contradict.
Trade-off: almost no real data; most content is invented (D4, D8). Considered: present day, 1815, ~1200 CE, 200 BCE.

**D6 — TypeScript 6.0 pinned** · Accepted
Choice: `typescript ~6.0` instead of 7.
Why: typescript-eslint supports TS ≤ 6.0; TS 7 dropped the JS compiler API it relies on. Type-checking is identical.
Trade-off: slower `tsc` than TS 7 (irrelevant at current size). Revisit when typescript-eslint supports TS 7.

**D7 — Map scope and crossings** · Accepted (2026-11-30)
Choice: all of Europe (incl. Britain, Ireland, Germania, southern Scandinavia, steppe edge), Mediterranean, Near East, Egypt and Nubia, Arabia, Iran, Central Asian link (Turkmenistan, Uzbekistan, Afghanistan), Pakistan and most of India incl. the south (not the far northeast), Bangladesh, East African coast/Horn of Africa. Modern Natural Earth coastlines and admin-1 shapes, rebalanced toward ~20–40k km² (revised 2026-11-30): merge small regions with same-country neighbours; tiny regions (< 2,000 km²) may also cross the sea (~75 km) and, if no same-country option exists, country lines (microstates such as Monaco, San Marino, Gibraltar, Jersey; the province records the absorbed modern countries), split large ones along natural barriers: mountain ranges first, then rivers; cradle river valleys (Nile, Tigris, Euphrates, Indus, Ganges) split across the river, never along it; elsewhere wobbly deterministic-noise borders. Deserts (Natural Earth desert regions) split only above ~200k km² (~120k pieces). Data: D15. Deserts sparse and slow to cross, not impassable. Sea crossings: straits (auto-detected: coasts ≤ 50 km apart across open sea, never across a third province or off-map land) plus named routes in `src/data/sea-routes.json` (Aegean islands, Crete, Cyprus, Gulf–Indus coast, English Channel, Irish Sea, Sicily–Tunisia). Islands beyond both stay isolated (Balearics, Gotland, Socotra; decided 2026-11-30). Tiny enclaves merge with the land around them before crossing the sea (Ceuta joins northern Morocco, so Gibraltar stays a strait).
Why: covers the cradle regions and their contact zones; a smaller map is faster and denser.
Trade-off: modern region shapes; split borders follow coarse Natural Earth barriers (ranges are broad areas, not ridge lines); merged provinces take their largest member's name. Originally: "uneven region sizes accepted for now (may rebalance before M3)".

**D8 — Creative liberties** · Accepted (2026-11-30)
Choice: believable but simplified. Invented cultures, names and religions where history is unknown; ~10–15 invented belief groups that spread and mix.
Why: little is known about 3500 BCE peoples; invention keeps the world full and coherent.
Trade-off: not educational history; invented content needs consistent style.

**D9 — Jobs and slavery** · Accepted (2026-11-30)
Choice: jobs are farmer, herder, hunter-gatherer, artisan, warrior, priest, chief, slave. Slavery and the slave trade are an economic and demographic mechanic that grows as states emerge.
Why: matches the era's economy and social structure.
Trade-off: expands v1 scope (new mechanic, rules TBD before M4).

**D10 — Polities** · Accepted (2026-11-30)
Choice: a few hundred city-states, chiefdoms and tribes at start. Known tribes are fierce, loosely organised nations; remote areas are unowned. Everyone starts at peace.
Why: fits the era; unowned land leaves room for expansion.
Trade-off: many small polities cost performance and need many invented names.

**D11 — Automatic tech tree** · Accepted (2026-11-30)
Choice: ~12 era-appropriate techs per polity, researched automatically (population, artisans/priests, stability), much cheaper if a neighbour or sea-route partner has it. Small inspectable bonuses. No player choice; finite, ends at early bronze. Real-world tech names; nothing copied from Civilization. Tree in DESIGN §8.
Why: lets inventions spread outward across the map, a core story of the era, without a player-facing tech game.
Trade-off: expands v1 scope; balance numbers TBD before M4.

**D12 — Date format** · Accepted (2026-11-30)
Choice: BCE/CE, e.g. "1 Jan 3500 BCE"; no year 0.
Why: neutral, standard in archaeology.
Trade-off: none significant.

**D13 — Map build and display** · Accepted (2026-11-30)
Choice: map asset built by a script with mapshaper (MPL-2.0, build-time dev dependency only, never shipped); generated `public/map/provinces.json` is committed. The build rebalances region sizes (D7) on full-resolution geometry: splits use a grid partition (barrier-weighted travel cost from seed points, area-balanced, seeded noise), then clean and simplify once so shared borders stay gap-free. Deterministic: same inputs → byte-identical asset. Simple equirectangular projection scaled for ~35°N. Modern region + country names are the base; era (culture-given) names are optional flavour added in M3/M4. Modern country labels follow Natural Earth's default view, including disputed areas: politics is out of scope and the labels are only orientation.
Why: mapshaper handles simplification without slivers and shared-border detection; committing the asset keeps CI and Pages offline from external downloads; modern names always exist, era names don't.
Trade-off: extra dev dependency; regenerating the asset is a manual step.

**D14 — Pop focus and demographic views** · Accepted (2026-11-30)
Choice: assimilation, migration, job changes and who-lives-where are the core of the pop system. Region panel shows population by culture, religion and job, each number clickable to explain its change. Small population-over-time charts per region and culture. World demographics view (biggest cultures, religions, jobs) that also feeds the 3000 BCE summary.
Why: this is what makes Victoria 2-style pops worth watching; explanations serve the Inspectable pillar.
Trade-off: expands v1 scope: two new UI views, explanation breakdowns stored per change, and population history (memory grows over long runs; sampling interval set by benchmark). Charts drawn without a chart library unless one is approved.

**D15 — Map data sources and licences** · Accepted (2026-11-30)
Choice: Natural Earth v5.1.2 (nvkelso/natural-earth-vector), each file pinned by sha256 in `scripts/map/build.ts`:

- `ne_10m_admin_1_states_provinces` — region shapes (D4)
- `ne_10m_geography_regions_polys` — mountain ranges (`Range/mtn`) and deserts (`Desert`, excluding the misclassified "PUNJAB")
- `ne_10m_rivers_lake_centerlines` — rivers (scalerank ≤ 7) as split barriers

Licence: public domain, verified 2026-11-30 from the repo's LICENSE.md at v5.1.2 ("Everything here is public domain… No permission is needed"). No attribution required; credited in the asset's `source` field anyway.
Not used yet: ETOPO elevation (NOAA) for real ridge lines — verify and log its licence before use.

**D16 — Sim state layout and RNG** · Accepted (2026-11-30)
Choice: static map data (`MapData`: names, areas, adjacency; validated by `parseMap`) is read-only and kept out of `SimState`, which holds only what changes (seed, RNG state, day counter, province owners, pops) plus the map's hash so a save can reject a different map asset. Pops are struct-of-arrays (one typed array per field, indexed by pop id, freed ids reused last-in first-out). RNG is sfc32 seeded through splitmix32 (four uint32 words of state). `hashState` (FNV-1a) covers everything that affects future ticks. Province terrain is deferred to M3, where pops first use it.
Why: small saves and hashes, cache-friendly per-pop loops (CLAUDE.md performance rules), and an RNG that is fast, well tested and exactly restorable.
Trade-off: struct-of-arrays code is more verbose than objects; a 32-bit hash can in theory collide (it is a determinism check, not a security measure).

**D17 — Calendar, speeds and tick loop** · Accepted (2026-11-30)
Choice: 365-day calendar with real month lengths and no leap years; day 0 = 1 Jan 3500 BCE. Speeds 1–4 = 1, 3, 10, 30 days/s; speed 5 runs ticks until ~8 ms of each frame is spent. The loop runs on the main thread, driven by the frame ticker through a fixed-rate accumulator (backlog capped at 4 ticks), so sim speed doesn't depend on frame rate.
Why: simple, exact day↔date math (dates this far back are notional); 500 years (~182,500 days) is reachable in reasonable time; a Web Worker adds messaging before there is any per-tick work.
Trade-off: dates drift from the real solar calendar (no leap days). Heavy ticks at max speed share the frame with rendering; revisit with a Web Worker if M3 benchmarks need it (the sim is pure, so the move is contained).

**D18 — Save format and storage** · Accepted (2026-11-30)
Choice: a save is the full `SimState` as versioned JSON (`version: 1`): seed, map hash, day, RNG words, province owners, pops as plain arrays up to `length` (free list included), and the command log (`{day, command}`). Float `-0` is written as the string `"-0"` so floats round-trip bit-exactly. Loading validates every field and rejects other versions and other map assets. The command log is a slot only until M5 adds the pipeline (`noop` is a placeholder command). The UI offers Save/Load (download/upload a `.json` file) and one quick-save slot in `localStorage`; loading pauses the game.
Why: loading the state directly is instant, while the log keeps runs replayable (D3); plain JSON is debuggable; `localStorage` is enough until pop counts are known.
Trade-off: JSON numbers are larger than binary, and `localStorage` caps at ~5 MB; a quick save that doesn't fit fails with a message. Revisit with IndexedDB (and/or compact encoding) after the M3 pop-cap benchmark. Old saves break on format changes until a migration is needed.

**D19 — Cultures, religions and naming** · Accepted (2026-11-30)
Choice: a fixed set of 12 invented religions; "mixing" means several religions coexist in a province and pops convert gradually (rates set with the M3 systems), with no religions created at runtime. 65 cultures in 12 culture groups; the group drives map shading and easier assimilation within the group. Names: attested ones where they exist (e.g. Sumerian, Elamite; also legendary or later-attested names such as Aratta, Keftiu, Pelasgian), elsewhere invented names in a regional style (often from rivers and mountains), each with a note on the archaeological culture that inspired it. Data lives in `src/data/{cultures,religions,jobs}.json`, validated by `parseContent`; array index = id.
Why: a fixed set keeps religions static data (simple saves, hashes and UI) and inspectable; groups give assimilation texture without a 100-culture map; invented-but-grounded names read as peoples, not museum labels.
Trade-off: no emergent syncretic religions in v1 (possible later item); some names are anachronistic for 3500 BCE (attested centuries later), accepted for flavour.

**D20 — Province terrain** · Accepted (2026-11-30)
Choice: the map build measures each province's desert share and mountain share (0–1, from the same Natural Earth desert and range polygons used for splitting, sampled on a 0.1° grid weighted by cos(lat)) and km of major rivers (Natural Earth scalerank ≤ 6: Nile, Tigris, Euphrates, Indus, Ganges, Danube, Rhine, Volga … Thames, Helmand, Yamuna). Revised 2026-11-30 (D22): also a steppe share from the Natural Earth Pontic Steppe, Kazakh Steppe and Upland, Caspian Depression, Ustyurt Plateau, Sahel, Masai and Iwembere Steppes, because dry grassland separates herders from farmers. Stored as `desert`, `mountain`, `steppe`, `riverKm` on each province in the asset, validated by `parseMap` and included in the map hash. No single terrain label is stored; systems derive what they need.
Why: starting density and later migration need terrain (D16 deferred it to M3). Measurements handle mixed provinces correctly; e.g. an Upper Egypt province is all desert but has a dense river strip, which one label can't express.
Trade-off: riverKm counts overlapping river lines twice (e.g. Nile branches), so it is a relative measure, not true length. Coarse Natural Earth polygons: mountain shares follow broad ranges, not elevation.

**D21 — Starting world** · Accepted (2026-11-30)
Choice: cultures are placed by anchors + spread. Each culture lists 1–4 homeland points; every province takes the culture with the cheapest path from an anchor province (Dijkstra over land and sea links; cost = km between province centres × terrain roughness (desert ×4, mountains ×3 at full share) × 2.5 for sea crossings). The runner-up becomes a minority of up to 30% when within 250 km of the winner. Each culture has a lifestyle (urban, farming, herding, foraging) with a density per km², a bonus per km of major river, and a job mix; desert land counts at 3% and mountain land at 40%. Pops start with needsMet 1, wealth 0, unrest 0 and the culture's religion. Setup uses no RNG (the starting world is the same for every seed). The map asset gains province centres (`lon`, `lat`). Total ≈ 8.5M people in ~6,900 pops; isolated islands (Balearics, Gotland, Socotra) start empty.
Why: compact, tunable data that survives map rebuilds; cultures follow geography (they don't jump deserts or seas); the total matches the usual ~7–14M world estimates for 3500–3000 BCE, with the river valleys densest.
Trade-off: anchors resolve to the province with the nearest centre, so big provinces need care (a test rejects two cultures sharing an anchor province). Densities are rough guesses, to be tuned in the balance pass. A small, non-zero number of slaves start in urban cultures.

**D22 — Monthly pop systems** · Accepted (2026-11-30); food model, job-change signal and growth rates superseded by D29
Choice: six monthly systems in this order, all parameters in `src/data/pops.json`:

1. _Food_ (interim until M4 production): farmers, herders and hunter-gatherers farm land with diminishing returns. Each food job has a land capacity per km² of open land and per km of major river, scaled by how well it copes with desert, mountains and steppe (steppe is poor for farming, rich for herding). One more worker yields `feeds` on empty land, falling linearly to 30% of it once the land is full. needsMet = food / people (max 1), set on every pop in the province.
2. _Growth_: births 3.5%/yr, deaths 3.4%/yr, plus 30%/yr × unmet needs. Fed populations grow ~0.1%/yr, roughly doubling by 3000 BCE (in line with ~7→14M world estimates).
3. _Job change_: only among food jobs, toward the job whose next worker yields more, at up to 0.2%/month, and only to jobs someone in the province already does, so farming spreads by contact (migrants, neighbours). Specialists and slaves change with the M4 economy and polities.
4. _Migration_: each non-slave pop sends up to 0.4%/month to the neighbour with the best prospects (needsMet × next-worker yield for its job), if the gain is ≥ 5%. Sea crossings halve it; desert destinations cut it by up to 70%. Empty land counts as fed, so it draws settlers.
5. _Assimilation_: pops take on the province's largest culture at 1%/yr × that culture's share (×2 within a culture group).
6. _Conversion_: the same for religion at 0.5%/yr × share. Religions "spread and mix" through migration plus this (D19).

Moves are planned for all pops, then applied together. Fractional moves are rounded with the seeded RNG, so small pops still change and seeds diverge. Foraging cultures start with no farmers or herders.
Why: smallest rules that give the D14 core (assimilation, migration, job change, who lives where) with believable rates; the food model gives needsMet a meaning before the M4 economy and is easy to replace.
Trade-off: assimilation pulls toward the local majority until polities (M4) let owners pull instead. Herding cultures on good farmland drift to farming (75% → ~40% herders within a century), probably too fast: a balance question. Rates are guesses for the balance pass. Measured: ~18 ms per sim-year in Node; 47 years in 4 s at max speed in the browser.

**D23 — Map modes** · Accepted (2026-11-30)
Choice: modes Map (plain land), Population, Culture, Religion. Population is people per km² in 8 classed steps (< 0.05 … 5+, roughly log-spaced) on a single-hue orange ramp, light = sparse to dark = dense; orange, not blue, because the sea is blue. Culture and religion colour each province by its largest culture/religion using the data colours; the culture legend lists the 12 groups, each with its cultures indented under it in their own colours (shades of the group's hue), in a box that scrolls past 40% of the screen height. Empty provinces are grey. A hover readout names the value behind the colour, so colour is never the only cue. Colours are computed by a pure function (`render/modes.ts`) and applied as tints only where they changed, at most once per sim month or on a mode or game change; geometry is never rebuilt.
Why: follows data-viz practice (sequential magnitude = one hue; identity backed by text); cheap enough to recolour 733 provinces every month at max speed.
Trade-off: 65 cultures and 12 religions exceed what colour alone can distinguish; the readout and the grouped legend carry identity. Some group hues are close (filed as an idea).

**D24 — Change ledger for explanations** · Accepted (2026-11-30)
Choice: the pop systems record every change by cause (births, deaths, migration, assimilation, conversion, job change) into a ledger: per province, per key (the total, or one culture/religion/job), deltas for the current month, the last full month, and a smoothed monthly trend (weight 1/n for the first n months, then 1/12). Moves record only the dimensions they change (a job change doesn't appear under culture). The ledger is UI data: sim logic never reads it, and it is not saved or hashed; after a load it starts empty and fills within a month. The region panel shows the trend × 12 as "/yr", and each row expands to its causes.
Why: D14 requires every number to explain its change, with the parts adding up. Recording at the point of change makes that exact by construction (tested on the real map: for every province and key, last month's causes sum to the actual change). Smoothing hides the ±1-person RNG rounding.
Trade-off: a few MB of sparse per-province maps; explanations are blank for the first month after a load.

**D25 — Population history and charts** · Accepted (2026-11-30)
Choice: a yearly `history` system samples people per province, per (province, culture), and per culture across the map. It is UI data like the ledger (D24): not read by sim logic, and not saved or hashed. Past 1,000 samples, every other sample is dropped and the interval doubles, so memory stays bounded however long a game runs (~1.5M numbers at most). Charts are hand-written SVG (no chart library, per D14): one series, 2px line, padded min–max y range shown as text, dates at both ends, hover crosshair with a date and value readout.
Why: yearly is fine-grained enough for centuries-long trends and cheap (one pass over ~9k pops a year). A min–max range shows slow changes that a zero-based axis would flatten.
Trade-off: history and ledger are lost on load until saves include them (filed as an idea). Charts are per province and culture only; world charts come with the demographics view.

**D26 — World demographics view** · Accepted (2026-11-30)
Choice: the world view has the same shape as a region summary and opens in the same side panel (World button, key W), replacing any selected province. It shows world population with its chart, the 10 biggest cultures (the rest behind one "+N smaller" line that expands to list them as normal rows and stays open across refreshes), all religions and all jobs. Each row has its yearly change from the ledger summed over provinces (migration nets to zero), its causes, and a chart for the total and top cultures.
Why: one panel and one rendering path for province and world; 10 cultures keeps the list readable out of 65, and the toggle keeps every culture reachable without a nested scroll box (which traps the wheel and works poorly on touch).
Trade-off: the world view and a province can't be open side by side.

**D27 — Pop cap per province** · Accepted (2026-11-30)
Choice: at most 64 pops per province (`pops.json` limits.maxPopsPerProvince). A move that would create a new pop in a full province doesn't happen that month; moves into existing pops are always allowed. Benchmarks in `bench/sim.perf.test.ts` (run by `npm test` and `npm run bench`) enforce the M3 target of one sim year in < 2 s.
Why: measured over a 500-year run, the pop count stays at 6,500–9,000 (max 45 in one province) because assimilation and conversion merge small groups, so the cap is a safety net for extreme cases (god tools, mass migration). Measured (Node, this machine): starting world 6,608 pops, 35 ms per sim year; every inhabited province at the cap, 46,720 pops, 269 ms per sim year. Population reaches 13.3M by 3000 BCE, close to the ~14M world estimates.
Trade-off: in a full province, new minorities can't appear until pops merge or die out. CI timing can vary, but the margin is ~7× even at the cap.

**D28 — Starting polities and names** · Accepted (2026-11-30)
Choice: hybrid formation. 25 attested sites around 3500 BCE are placed by hand in `polities.json` (one per province, each with a note), and all claim their capitals before any grows. The rest are generated, densest provinces first, from the culture's lifestyle: urban → city-state (1 province), farming → chiefdom (up to 3 provinces, ≥ 0.2 people/km²), herding → tribe (up to 6, ≥ 0.04/km²), foraging → none. A polity grows greedily into the densest unowned land neighbour of its culture. A polity's culture is its capital's largest culture, and its religion that culture's religion. Generated names join syllables from `names.json` per culture group (start + optional middle + end; a vowel meeting a vowel drops the second; at least 4 letters; unique), seeded by the capital's province id, so the starting world stays independent of the game seed (D21). Polities are saved (save format v2) and hashed. Political map mode (key L): culture colour, shaded by polity id; unowned land in the plain colour.
Why: attested names where history has them, consistent invented names elsewhere; generation keeps ~245 polities believable and cheap to retune. Result: 25 city-states, 162 chiefdoms, 58 tribes on 581 of 733 provinces.
Trade-off: modern province shapes make "one city-state = one province" coarse; v1 saves are rejected; polity borders are only shown by shade (filed as an idea).

**D29 — Economy: food, goods, sharing and harvests** · Accepted (2026-11-30; replaces the D22 food model)
Choice: a monthly `economy` system per province.

- Food comes from farmers, herders and hunter-gatherers on land with diminishing returns (as in D22; farmer river capacity raised to 800/km), × this year's harvest. Goods come from artisans (12 people's worth each).
- Output is pooled per province and shared by job weight: chief 2, priest 1.5, warrior 1.2, producers 1, slave 0.9. Chiefs eat first and slaves last; food and goods are conserved.
- needsMet = 0.8 × food eaten + 0.2 × goods (each capped at 1), per job. Only food shortage kills.
- Job change: producers (food jobs and artisans) move toward the job whose next worker adds the most value, valued by local scarcity: full below 0.9× need, then falling to 30% for food and 5% for goods above 1.1×. Surplus food keeps value (stores, fodder, tribute) while surplus goods barely do, so artisans level off near demand (~9% of people) instead of absorbing all surplus. Priests, warriors, chiefs and slaves grow and die at their province's average food rate, so their shares hold until tax, war and slavery (M4) drive them. This prevents a feedback loop seen in testing where well-fed specialists crowded out starving producers.
- Migration compares the same job across provinces: needs met there × output of one more worker (producers), or needs met (others).
- Harvest: drawn yearly on a 5° grid (8% bad years at 0.65, 8% good at 1.15, otherwise ±8%) and blended between grid points, so neighbours share droughts and bumper years. River-fed farmland is damped by 0.7 × its river share (irrigation, floods). Stored in state, saved and hashed (save v3).
- Growth: births 3.7%, deaths 3.5%: +0.2%/yr when fed, with famines pulling the long-run average down.
  Why: makes artisans and inequality matter, gives job change a real income signal, and produces regional famines and recoveries, so seeds diverge visibly. Measured over 500 years: 8.45M → 15.6M (estimate ~14M); Mesopotamia 1.6×, Egypt 1.15×, Europe and India ~2.2×; artisans ~9%; specialists steady.
  Trade-off: more parameters (all in `pops.json`). The Nile grows slower than history suggests. Herders still drift to farming on good land (#31). Slaves shrink with the over-crowded cities they live in until the slavery mechanic (D9) exists.

**D30 — Treasury spending** · Accepted (2026-11-30)
Choice: polities spend their treasury (filled by tax) on what early states historically did: warrior upkeep (unpaid warriors lose strength and drift back to farming), feeding dependants (topping up priests', chiefs' and artisans' shares), granaries / famine relief (treasury food to starving provinces in bad harvests, raising needsMet and lowering unrest), feasting / gifts (lowering unrest in a restless province), offerings (feeding priests, helping religion spread), monuments (need monumental building; a permanent small unrest reduction, logged in the chronicle) and irrigation works (need irrigation; more farmland capacity in a province). The AI follows a fixed monthly priority: upkeep → famine relief → calm unrest → building. Upkeep, dependants, relief, feasting and offerings are one roadmap item after war AI; monuments and irrigation are built as part of the tech tree item. Long-distance trade and tribute stay in Later (out of v1 scope).
Why: gives tax a purpose and ties the treasury to war, famine, unrest and tech with historically grounded uses; a fixed priority is simple, deterministic and easy to explain in the panel.
Trade-off: a fixed priority can't adapt (e.g. a polity at war still feasts if its upkeep is paid); numbers are tuned when the item is built.
Built (2026-11-30): numbers in `pops.json` `treasury`; system `treasury` runs monthly right after `economy`, so growth, unrest and conversion see what was spent. Chosen by the user: dependants are part of upkeep; unpaid warriors only drift to farming (no separate strength factor); offerings pull pops toward the owner's religion; the treasury stays one food-equivalent number (1 unit feeds a person for a month).

- Upkeep: 0.5 per warrior a month. If the polity can't pay all, the unpaid share × 5% of its warriors become farmers each month (ledger cause "unpaid warriors"). Then priests, chiefs and artisans are topped up to a full food share.
- Famine relief: provinces whose food (after tax) is below need get every job topped up toward full, in province-id order, while the money lasts. Top-ups raise `jobFed`, `needsMet` and pop needs met; the region panel shows "relief" per person.
- Feasts: a province with average unrest ≥ 0.15 costs 0.2 per person and takes 0.05 off the unrest target this month (part-paid feasts calm less); a new "feasts" part in the unrest breakdown.
- Offerings: 0.05 per person in every owned province; the share paid × 5% a year of pops of other religions convert to the owner's. Nothing new is saved: the month's relief, feasts and offerings are scratch in `PopContext`.
  Why: feast calm measured over 100 years (seed 1): 0.1 cut revolts from 703 to 197 and wars from 551 to 311; 0 left 554 revolts; 0.05 gives 333 revolts and 377 wars (seed 7: 323, 373), keeping history lively. Population over 100 years rises to 9.74M (from 8.53M without spending), almost all from feeding (relief and top-ups), not from fewer wars.
  Trade-off: income (~1.7M a month) far exceeds spending, so most polities always pay their warriors and treasuries pile up (~1.4B after 100 years); the tech item's monuments and irrigation will spend it. Relief and top-ups give a monthly lift, so the chronicle's famines (food production below 80%) still fire for relieved provinces.

Built (2026-11-30, monuments and irrigation): numbers in `pops.json` `treasury.building`; the techs in `techs.json` `buildingTechs`. Province levels `monuments` and `irrigation` (0–5) are saved (save v8) and hashed. Chosen by the user: levels with a cap, harvest shielding, a reserve with one work a month, monuments only in the chronicle, capture loss, upkeep with decay for both works, and costs 10× the first try.

- Building (step 5, after offerings): only while the treasury holds more than 12 months of upkeep (warriors + works) beyond the cost. Irrigation (needs irrigation) goes to the owned province with the most crowded farmland (farmers ÷ farmer capacity), if that is at least 0.2; otherwise a monument (needs monumental building) goes to the most populous owned province. Cost = people × (10 irrigation, 20 monument) × the level built. One work a month per polity. A monument logs a `monument` event (chronicle "Monuments": raised, or enlarged above level 1).
- Irrigation: per level, +10% farmer land capacity and +10% of farmland shielded from the harvest swing as if river-fed. A captured province loses 1 level.
- Monuments: per level, 0.02 off the unrest target ("monuments" in the breakdown).
- Upkeep: 0.005 per level per person a month for each work, paid after warriors (irrigation, then monuments). The unpaid share × 2% a month is the chance to lose a level; works on unowned land always risk it. Decay is not logged.
- The region panel shows "Monuments N · irrigation N" when a province has either.
  Why: the D22 land model keeps farmers at 5–32% of capacity (median 15%, seed 1, year 150), so the first rule, "farmers ≥ capacity", never fired; 0.2 is roughly the busiest quarter of provinces. Measured on seeds 1 / 7 (no building = D34's numbers; "without" = no capture loss and no upkeep):
  - 100 years: no building 319 / 342 revolts, 373 / 384 wars, 9.81M / 9.79M people; with everything 314 / 349 revolts, 373 / 387 wars, 9.80M / 9.78M, ~355 irrigation levels in ~140 provinces, no monuments yet (monumental building isn't known yet), treasuries 1.40B (from 1.51B); without, 334 / 332 revolts, 379 / 384 wars, 1.42B.
  - 500 years (to 3000 BCE): no building 1552 / 1465 revolts, 1508 / 1363 wars, 19.9M / 19.9M people, 15.8B / 15.9B treasuries; with everything 825 / 927 revolts, 948 / 998 wars, 20.6M / 20.4M, ~1,910 irrigation levels in ~430 provinces (~325 at 5), 9.5B / 9.6B treasuries; without, 860 / 817 revolts, 940 / 898 wars, 20.5M / 20.5M, 12.3B / 12.0B. With the first costs (1 / 2) treasuries ended at 15.5B / 15.7B.
  - Every owned, inhabited province (581) reaches monument level 5 in every variant (2,905 monument events, ~6 a year); no monument decayed, since no polity ran short of upkeep. ~0.12 s per sim year, as before.
    Trade-off: treasuries still pile up (~9.5B by 3000 BCE), so the reserve never binds and decay only matters on unowned land; leftover surplus is fine for now. Fully built monuments cut revolts by about 40% over 500 years. Capture loss and upkeep barely change outcomes while treasuries are this rich.

**D31 — Tax, unrest and revolts** · Accepted (2026-11-30)
Choice: numbers in `pops.json` (`tax`, `unrest`, `revolt`).

- Tax: an owned province gives 10% of its food and goods to its owner's treasury before sharing, but only from surplus beyond everyone's full share (output above total consumption weight), so tax never starves anyone. Unowned land pays none.
- Unrest: monthly, each pop's unrest moves 10% of the way toward a target = 0.5 × (1 − needsMet) + 0.25 if its culture isn't the owner's + 0.15 if its religion isn't + 1 × tax rate, minus 4 × the warrior share of the province's people (never below 0). On unowned land the target is 0. The parts are kept per province so the region panel explains the number (D14).
- Revolts: an owned province with average unrest ≥ 0.25 rises with a 5% monthly chance. Rebel strength = Σ size × unrest over non-warrior pops; the owner's = warriors in the province × 10. Rebels win with probability rebels / (rebels + owner). Winners found a new polity (kind by the culture's lifestyle, foragers → tribe; name from the culture group's syllables via the game RNG) of the rebels' largest culture and religion (weighted by unrest); the province's unrest resets and the old owner's capital moves to its lowest-id province if it was lost. Crushed rebels lose 5% × unrest of their people (ledger cause "crushed revolt") and keep half their unrest. Every revolt is stored in `state.events` (save v4, hashed) for the chronicle.
- Unrest map mode (key U): six red classes, the 4th starting at the revolt threshold; unowned land plain.
  Why: simple, explainable drivers matching DESIGN §3; warriors matter before war AI exists; a probabilistic fight makes garrisons decisive without making revolts impossible. Taxing the whole output (tested first) cut population from 8.45M to 6.9M over 100 years because the treasury isn't spent yet; surplus-only tax leaves growth unchanged (8.9M). Measured over 100 years: 13 revolts (9 successful) for seed 1, 9 (7) for seed 7; median province unrest ~2%.
  Trade-off: with wars not yet in, revolts come mostly from minorities and famines and are rare; numbers will need retuning once war and treasury spending (D30) exist. A province's owner label in an open panel updates only when it is reopened.

**D32 — War AI and border changes** · Accepted (2026-11-30)
Choice: numbers in `pops.json` (`war`); systems `war-declare` (yearly) and `war` (monthly) after revolts. Strength = warriors (no moving armies).

- Declaring: a polity at peace with warriors and provinces scores each bordering polity (land or sea links) at peace: ratio = its warriors / theirs (capped at 20) × bias (same culture 0.3, same culture group 0.6, else 1). The best with ratio ≥ 2 is attacked with chance 0.05 × bias × min(ratio / 2, 2). One war at a time per polity.
- Fighting: each month the attacker strikes the defender's border province with the fewest warriors. A = 50% of the attacker's warriors; D = that province's warriors + 25% of the defender's others. The attacker wins with probability A / (A + D). Loser loses 10%, winner 5% of the warriors that fought (ledger cause "war").
- Capture: the province changes owner; its local warriors stay and serve the new owner; the sack kills 3% of its people; 5% of pops of a culture other than the attacker's (not warriors or slaves) are enslaved in place (cause "enslaved"); unrest +0.2. The defender's capital moves if lost. A polity with no provinces is destroyed (kept in the store for history).
- Peace: after 3 captures, when either side falls below 50% of its warriors at the start, after 5 years, or when they no longer border each other.
- Events: war, capture, peace, destroyed (with revolts, the chronicle's source). Wars are saved (save v5) and hashed.
  Why: matches DESIGN §7 with few moving parts and explainable odds. The culture bias and the slaves taken in conquest were chosen by the user. A first version where defeated warriors retreated to the capital left captured provinces ungarrisoned, so they revolted at once and were reconquered (≈ 30 wars and 30 revolts a year); letting local warriors stay and lowering the war chance gives ~5 wars and ~7 revolts a year across ~200 polities. Measured over 100 years: seed 1: 551 wars, 510 polities destroyed, 703 revolts, largest polity 17 provinces, population 8.45M → 8.53M; seed 7: 535 wars, largest 11; ~0.1 s per sim year.
  Trade-off: most wars destroy a one-province city-state, and conquered foreign provinces often revolt back, so borders churn more than they consolidate. Enslaved people stay in their province until the slavery item (D9) adds the slave trade. A polity at war can't be attacked by anyone else.

**D33 — Chronicle** · Accepted (2026-11-30)
Choice: the chronicle reads `state.events`. New events from a monthly `chronicle` system (numbers in `pops.json` `chronicle`): a famine starts when a province with ≥ 1,000 people has food below 80% of need (after tax) and is logged once; it ends when food reaches 90% (`provinces.famine`). Mass emigration is logged on 1 Jan when a province's net emigration over the past year (`provinces.emigrants`, counted by migration) reached 3% of its people. Both fields are saved (save v6) and hashed; events may have no polity (−1). UI (`ui/chronicle.ts` pure, `ui/chronicleView.ts` DOM): side panel (key H), wars grouped as one entry with captures/destroyed/peace as details, other events one line; type and nation filters; place names select the province.
Why: grouping keeps a 100-year run (~1,700 events) readable; the panel pattern matches the World view (D26). Thresholds measured over 100 years (seed 1): famine below 70% gave 23 famines, 85% gave 800, 80% gives ~340 (~3 a year). Migration is capped at ~5% a year by the model, so a 10% threshold never fires; 3% gives ~22 per 100 years (the god tools' migration waves will add more).
Trade-off: the chronicle replaces the province or World view while open. Mass migration is rare under normal play. Event text is built from current names, so a renamed polity would rename its past (none are renamed in v1).

**D34 — Tech numbers, tin and trade links** · Accepted (2026-11-30)
Choice: closes the open question on D11. Techs live in `techs.json` (validated; a tech's index is its bit in a polity's `techs` mask). Five start techs (farming, herding, pottery, copper working, dugout boats) with no bonus, then the nine-line tree of DESIGN §8 (14 techs). System `tech` runs monthly after wars:

- Research: points a month = (0.001 × people + 0.02 × (artisans + priests)) × (1 − average unrest). A polity saves them toward the cheapest tech it can learn now (not known, prerequisites known, tin link if needed) and learns it once its points reach the cost (at most one a month; nothing saved while there is nothing to learn). Costs 600k–1.5M points; a tech known by the owner of a land or sea neighbour costs × 0.03.
- Horse taming can only be invented by steppe cultures; everyone else adopts it from a neighbour.
- Tin regions (chosen by the user: all real sources on the map): Taurus (Kestel), western Afghanistan, Zeravshan, Ore Mountains, Cornwall, Brittany, Galicia, Tuscany, Egypt's Eastern Desert, by lon/lat. Trade link (chosen by the user): the polity owns a province within 3 land/sea steps of a tin site.
- Bonuses, summed over known techs: food (× output), goods (× per artisan), tax (× rate), warriors (× strength in war and against revolts), unrest (taken off the target; a "tech" part in the breakdown). Each tech gives 2–10%. The region panel lists the owner's learned techs and totals.
- Rebels keep their old owner's techs. Polity `techs` and `research` are saved (save v7) and hashed. The first polity in the world to learn a tech logs an `invention` event (chronicle "Inventions"); adoptions aren't logged.
  Why: measured on seed 1. Costs 10× lower with factor 0.1 invented the whole tree within 60 years and spread it everywhere in 25. Now the first invention is around 3443 BCE (Ur, irrigation), about one more every decade, each spreading over ~20–50 years. Tin bronze appears around 3195 BCE (Tisan, near the Ore Mountains) and by 3000 BCE reaches only the polities with a tin link (66 of 105). Over 100 years: revolts 319 / wars 373 (seed 7: 342 / 384), close to D30's 333 / 377. Population 9.81M, against 9.74M.
  Trade-off: every polity ends up with every tech except tin bronze by ~3200 BCE, so late techs no longer set places apart. Research favours large polities with many specialists (Sumer, Egypt, the Indus). Population roughly doubles over 500 years (19.9M by 3000 BCE), partly from food bonuses.

**D35 — Slavery and the slave trade** · Accepted (2026-11-30)
Choice: closes the open slavery question on D9. Numbers in `pops.json` `slavery`. The work, sources, trade and freedom rules below were chosen by the user; the numbers are first guesses for the balance pass.

- Work (economy): slaves work at 0.8 of a free worker where most needed. If the province's food without them is short of need, they join the farmers on the land (as 0.8 farm labour each, sharing its diminishing returns); otherwise they make goods. They still eat last, so they no longer hold their share of the province in growth, and famine kills them first.
- Sources: conquest (D32); debt slavery, where producers in owned provinces become slaves at 1%/month × their food shortfall (after treasury relief); raids. Raids run yearly after war declarations. A polity at peace picks the bordering province (land or sea, owned by another polity not at war, or unowned) with the weakest defence that holds people of another culture. If its front (war frontShare × strength) is at least 1.5× that defence, it raids with chance 0.1 and wins with front / (front + defence). Both sides lose warriors at the war casualty rates. A win carries off 3% of the province's foreign non-warriors as slaves to the raider's bordering province. Successful raids are logged (`raid` event, chronicle "Raids").
- Trade (monthly): 1%/month × min(1, gain) of a pop's slaves move to the owned land or sea neighbour where one more slave is worth most. Worth is the economy's income signal, and the gain must be at least 20%; sea routes go at half rate. Each slave bought costs the buyer's treasury 3, paid to the seller's owner. Nothing is paid for slaves from unowned land, and trade within one polity nets out. Buyers spend no more than their treasury. Net imports per province are counted (`provinces.slaveImports`, saved v9, hashed), and on 1 Jan a province whose imports reached 2% of its people is logged (`slave-trade`, chronicle "Slave trade").
- Freedom: slaves' unrest target gets +0.3 ("bondage" part). A successful revolt frees the province's slaves into its best producer job. 0.1%/month are freed the same way (manumission). Children of slaves are slaves. Ledger causes: "enslaved" (conquest, raids, debt), "slave trade", "freed".
- Order: `slavery` runs monthly after revolts (manumission, debt, trade); raids run in the yearly war-declare step.
  Why: matches DESIGN §5 with the mechanics that already exist (income signal, treasury, moves, events). Measured over 100 years. Seed 1: slaves 0.37% → 0.71% of people (most in one province 5.9%); 1,269 raids, 19 slave-market entries, 440 wars, 430 revolts, 149 famines, population 8.45M → 9.73M; ~145 ms per sim year. Seed 7: 0.68% (most in one province 13.6%), 1,206 raids, 411 wars, 374 revolts.
  Trade-off: about 12 raids a year make them the chronicle's most common entry (they can be filtered out). The slave share stays low (< 1%), well below historical estimates for Bronze Age states. The +0.3 bondage unrest raises revolts (~430 against D34's ~320). All of these are for the balance pass.

**D36 — Era summary** · Accepted (2026-11-30)
Choice: closes D5's summary. When the sim reaches 1 Jan 3000 BCE it pauses mid-frame, even at max speed, and the side panel shows "Era summary". At the top are Continue (resumes at the previous speed), Stop (closes the summary and stays paused, so play can resume at any time) and Open chronicle. Below them is a table of the 10 biggest nations by people in their provinces (ties by id; unowned land and destroyed polities are left out), with province count and a clickable capital. Under that is the world demographics view (D26). It shows once, when the day is reached; continuing past it never shows it again.
Why: reuses the panel and world view instead of a new modal; stopping without ending the game loses nothing; population is the measure the rest of the UI uses.
Trade-off: the nations table is a snapshot taken when the summary opens. Loading a save dated exactly 1 Jan 3000 BCE skips the summary. Considered: a centred modal, Stop ending the game for good, ranking by provinces.

**D37 — Command pipeline** · Accepted (2026-11-30)
Choice: `issueCommand` in `src/sim/commands/` checks a command's type, applies it at once (on the current day, before that day's tick) and logs `{day, command}`. `replay` ticks a fresh state to a target day, issuing each logged command before the tick of its day, so seed + command log reproduces a run. Command effects live in a handler table keyed by command type, so a command without a handler fails the typecheck.
Why: applying at once gives feedback while paused; replay applies at the same point, so the result is identical.
Trade-off: commands issued mid-frame at high speed land on whichever day the clock has reached. Considered: queueing commands until the next tick (delays feedback while paused).

**D38 — God tools** · Accepted (2026-11-30)
Choice: five commands (D37), each `{type, province}`: famine, bumper, plague, migrationWave, inciteRevolt. Handlers also get the systems' shared context. Numbers in `pops.json` `god`. The four behaviours were chosen by the user.

- Famine / bumper harvest: the province's harvest × 0.3 / × 1.4 for 365 days, applied after river and irrigation shielding (so rivers don't soften a god famine). Stored as a factor and an end day, so nothing counts down; the region panel shows the combined harvest.
- Plague: an outbreak lasts 180 days and kills 4% of every pop a month (ledger cause "plague"); each month it spreads to each land or sea neighbour with a 5% chance; a province is then immune for 10 years. Newly infected provinces start after the month's deaths, so it moves one step a month. System `plague` runs monthly before growth.
- Migration wave: 30% of every non-slave pop leaves at once for its best-prospect neighbour (as in migration, sea and desert weighted; first land neighbour if none is better), counted as migration so mass emigration reaches the chronicle.
- Incite revolt: the province's pops go to full unrest and fight its warriors at once with the normal revolt odds (D31); nothing happens on unowned land.
- New state (`godHarvest`, `godHarvestUntil`, `plagueUntil`, `immuneUntil`) is saved (save v10) and hashed; the `noop` placeholder is gone.
  Why: each tool reuses an existing mechanic, so its effects ripple through hunger, migration, unrest and revolts. Measured: famine in a 1,500-person province triples emigration within 4 months and lifts unrest by ~0.08 (acceptance test). A plague from Baghdad over 3 years reached 1, 1 and 14 provinces (seeds 1, 7, 13), each losing ~22%: with ~6 neighbours it sometimes burns out and sometimes spreads.
  Trade-off: no chronicle entries or map display for god acts yet (toolbar item). Considered: overriding the drawn harvest until 1 Jan (length depends on the date), one-shot plague deaths, pulling migrants in, raising unrest only.

**D39 — God tools toolbar and targeting** · Accepted (2026-11-30)
Choice: a toolbar at the bottom centre with the five tools of D38 (keys F famine, B bumper harvest, D plague, E migration wave, I incite revolt; 1–5 are already speeds). A tool stays armed until Esc or its button is pressed again; while armed the cursor is a crosshair and a map click issues the command on that province (the sea does nothing) instead of selecting it, and the province flashes white for ~1 s. Targets are single provinces: DESIGN's "or region" is dropped. Feedback: each logged command is one chronicle line under a new "God acts" type ("Plague sent upon Basra"), read from the command log so nothing new is saved; the region panel lists acts still running (famine / bumper harvest, plague, immunity, with end dates); a Plague map mode (key X) colours outbreaks, immune and untouched provinces. All chosen by the user.
Why: staying armed makes repeated meddling quick; deriving chronicle lines from the command log keeps sim state and saves unchanged.
Trade-off: god acts have no nation, so a chronicle nation filter hides them. Esc while armed only disarms (it no longer also closes the panel). Considered: whole-nation or brush targeting, one-shot tools, tool buttons in the province panel.

**D40 — v1 balance pass** · Accepted (2026-11-30)
Choice: tuned from 200-year runs from the real start, with polities founded as in the app (seeds 1 and 2):

- Bad harvests 0.65 → 0.57, so famines don't die out once tech food bonuses pull food ahead of people. Famines from year 100 to 200: 4 → 65 / 56.
- Revolt threshold 0.25 → 0.4. Revolt-born one-province polities were being swallowed at once (wars mostly ended in destruction). New polities in 200 years: ~690 → ~65; revolts ~4.3 → ~0.4 a year; largest nation 19 → 35 / 41 provinces; 59 / 64 alive (from 244).
- Herder land capacity 0.3 → 0.45 per km²: herders at year 100 10.1% → 11.5% (start 15.5%).
- Chronicle: a raid is logged only when it carries off at least 200 people (`chronicle.raidMinPeople`; ~4.3 → ~1.2 a year), a monument only on reaching level 5 (`chronicle.monumentMinLevel`; ~1.5 a year, was up to ~7 once monuments spread).
- A polity left with no provinces loses its treasury (it had kept ~400M with nothing to spend it on).
- The perf bench now founds polities, so wars, treasury, tech and slavery are timed: 96 ms per sim year at the start, 562 ms with every province at the pop cap. `bench/balance.test.ts` (seed 1, 200 years, ~30 s) guards the targets: famines, raids ≤ 2 a year, ≤ 1 new polity a year, largest ≥ 25 provinces, herders ≥ 11% at year 100, no NaN or negative pops, no money in dead polities.
  Why: the M4 numbers were first guesses (D27, D35); measured runs showed a churning patchwork of tiny states, no late famines and a chronicle flooded by raids and monuments.
  Trade-off: treasuries of living polities still grow without limit (average ~19M by year 200); the user chose to fix that later with more buildings and other uses for money. Fewer revolts make them rarer chronicle events. Famine counts are noisy between seeds. The churn target was first "created ≤ 2.5 × alive", dropped because merging lowers the alive count.

**D41 — Help overlay** · Accepted (2026-11-30)
Choice: a centred modal (two columns on wide screens) with what lilworld is and every control: time, map, map modes, panels, god tools, save. It opens by itself on a first visit (a `lilworld.helpSeen` flag in localStorage), then from a "?" button above the save bar or the `?` key (H is the Chronicle). Esc, ×, "Start watching" or a backdrop click close it. While open, a capture-phase key listener registered before every other control swallows keys (Tab and Enter still reach its buttons), so nothing acts behind it. Map-mode and god-tool keys are read from `modes.ts` / `godtools.ts`, so the overlay can't drift from the bindings; a test checks every key is listed once. All chosen by the user.
Why: the M6 acceptance is that a fresh visitor understands and meddles with nothing beyond the overlay; the world already starts paused, so the overlay needn't touch the clock.
Trade-off: if localStorage is unavailable it shows on every visit. Considered: showing it on every load, a step-by-step tutorial.

**D42 — Rename to Worldglass** · Accepted (2026-11-30)
Choice: the project is renamed lilworld → Worldglass: package name, page title, help overlay, README, doc headings, Pages base path (`/worldglass/`) and the GitHub repo (`ATurna/worldglass`). localStorage keys become `worldglass.helpSeen` / `worldglass.quicksave`; on startup an old `lilworld.*` value is copied over (an existing new value wins) and the old key removed, so quicksaves survive. Past decision entries keep the old name as history; the local working folder stays `lilworld`. The repo is renamed before the PR merges so the first deploy with the new base path lands at the new URL. All chosen by the user.
Why: a name that fits the observe-and-meddle sandbox before wider sharing (M7).
Trade-off: the old Pages URL (`aturna.github.io/lilworld/`) stops working; GitHub redirects the repo but not Pages. Considered: keeping old storage keys, dropping old saves.

**D43 — Security hardening: pinned Actions, bounded save IDs** · Accepted (2026-11-30)
Choice: every GitHub Action in CI is pinned to the full commit SHA of an exact release (version in a trailing comment), not a moving major tag. Loading a save takes the content (`deserializeState(json, map, content)`) and rejects pop and polity culture/religion IDs outside the loaded `cultures.json` / `religions.json`, instead of only checking they fit in 16 bits.
Why: a moved or compromised tag can't change what runs in the deploy job; a hand-edited or foreign save can't put out-of-range IDs into sim and UI lookups.
Trade-off: pinned Actions don't update themselves (bumped by hand until automated); a save whose content had more cultures or religions than today's no longer loads.

**D44 — Regional population reference (HYDE)** · Accepted (2026-11-30)
Choice: the balance report compares the sim with HYDE 3.2.1 (History Database of the Global Environment; Klein Goldewijk, Beusen, Doelman and Stehfest 2017, ESSD 9, 927–953; Utrecht University / PBL), baseline scenario, population count grid `popc` for 3000 BCE (5′ cells, ESRI ASCII). `npm run reference:build -- <popc_3000BC.asc>` sums the grid over the map's provinces and writes `bench/data/reference-3000bce.json` (people per region, plus how much came from coastal cells). A cell counts for the province under its centre, else the first province under one of its corners, so coastal cells cut by the simplified coastline still count. The grid is never committed; only the totals are. Regions (`bench/data/regions.json`, chosen by the user): 16 historical regions, each a list of modern countries (every country on the map in exactly one): Mesopotamia, Levant and Cyprus, Anatolia and Caucasus, Egypt and Nubia, North Africa, Horn and East Africa, Arabia, Iran, Central Asia, Indus, India and Bengal, Balkans and Danube, Italy/Iberia/Gaul, Central Europe and the Isles, Scandinavia and the Baltic, Pontic–Caspian steppe. Data lives in `bench/`, not `src/data/`, because the app never uses it.
Source: 3.2.1 rather than 3.3 because Utrecht's Yoda file server (geo.public.data.uu.nl) sits behind a bot challenge, while the DANS Data Station copy of 3.2.1 (doi:10.17026/dans-25g-gez3, file `HYDE3_2_1-baseline.zip`, 5.3 GB) can be downloaded directly. Only the entry `baseline/asc/3000BC_pop/popc_3000BC.asc` was fetched, using HTTP range requests (Deflate64, 9.2 MB compressed, 78.8 MB unpacked, sha256 92ecbad1…afe85f4), on 2026-12-01.
Licence: CC BY 3.0. The two sources disagree: the DANS record (dataset version 2.0, released 2025-06-02) lists CC0 1.0, but the release README shipped with the data says "The Creative Commons License (CC BY 3.0) applies to all of the HYDE data". We follow the stricter one; both allow our use. Attribution is kept in the reference file's `source` field. (The HYDE 3.3 Yoda record lists CC BY 4.0, with older 2024 exports listing CC BY-NC-SA 4.0; this only matters if we switch to 3.3.)
Why: one consistent gridded estimate for every region, summed over our own province shapes, is reproducible and avoids hand-typing copyrighted atlas figures.
Trade-off: HYDE's 3000 BCE numbers are model estimates (back-cast from later data), not independent evidence, so they're a sanity reference, not a target. Regions follow modern borders (e.g. northern Syria counts as Levant, the whole of Russia and Kazakhstan as steppe). Considered: McEvedy & Jones atlas figures, both as a range, ~6 macro regions, one row per country.
