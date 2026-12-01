# Design — Worldglass

Source of truth for _what_ the game is. Change here first, then code.

## Vision

A living world in the browser: pops are born, work, starve, migrate, convert and revolt across real Earth; nations rise and fall; the game writes the history. Watch it or reach in and change it.

## Pillars (tie-breakers for any design question)

1. **Emergent:** stories come from interacting systems, never scripts.
2. **Inspectable:** every number on screen can be clicked to see why.
3. **Consequential:** god actions ripple through systems.
4. **Zero-install:** single-player, runs fully in the browser.

## Setting (D5, D7, D8, D11)

- **Start:** 1 Jan 3500 BCE, Copper Age.
- **Technology:** a small automatic tech tree per polity, ending at early bronze (§8).
- **Era summary:** on 1 Jan 3000 BCE the game pauses and shows a summary: chronicle, biggest nations, population (from the world demographics view, §3). The player can stop or continue indefinitely.
- **Map scope:** all of Europe (incl. Britain, Ireland, Germania, southern Scandinavia, steppe edge), the Mediterranean, Near East, Egypt and Nubia, Arabia, Iran, Central Asian link (Turkmenistan, Uzbekistan, Afghanistan), Pakistan and most of India incl. the south (not the far northeast), Bangladesh, East African coast and Horn of Africa. Exact region list lives in the map build script. Everything else is off-map.
- **Creative liberties:** believable but simplified. Where history is unknown, cultures, names and religions are invented. The map (coastlines, region shapes) stays real.

## Player

- **Observe:** pan/zoom, map modes, inspect province/pop/nation, world demographics, population charts, read chronicle, time control (pause, 1–5x), era summary.
- **Meddle:** god tools (see §10).
- **Help (D41):** an overlay explaining the world and every control; opens on a first visit, then from the "?" button or key.
- Not v1: playing as a nation or character.

## Systems (v1)

### 1. Map

- Provinces = Natural Earth admin-1 regions inside the map scope, modern coastlines, rebalanced in the map build toward ~20–40k km² (D7): small regions merge with same-country neighbours (tiny regions < 2,000 km² may also cross the sea, or country lines for microstates); large ones are split along natural barriers: mountain ranges first, then rivers (Natural Earth geography regions and rivers); the cradle river valleys (Nile, Tigris, Euphrates, Indus, Ganges) are split across the river, never along it; where there is no barrier (deserts, flat steppe) borders wobble with deterministic noise. Deserts (Natural Earth desert regions) may stay larger (split only above ~200k km²). Merged regions take their largest member's name; split pieces are numbered ("Karnataka 1"). Each province stores its area.
- Names: the modern region name (and modern country) is the base and always shown. An era name (culture-given) is optional flavour shown alongside when the data has one.
- Province: `id, name, terrain, neighbours[], seaNeighbours[], ownerId | none, popIds[]`.
- Terrain includes desert: sparsely populated and slow to cross, never impassable.
- Terrain is stored as measurements from the map build (D20): desert, mountain and steppe shares (0–1) and km of major rivers. Systems derive what they need from these (e.g. density, crossing cost) instead of a single terrain label.
- Adjacency = shared land borders (`neighbours`) + sea crossings (`seaNeighbours`, kept separate so sea travel can cost more). Sea crossings are straits (coasts ≤ 50 km apart across open sea, found by the map build) plus named routes in `src/data/sea-routes.json`: Aegean islands, Crete, Cyprus, Gulf–Indus coast (Mesopotamia–Dilmun–Magan–Indus delta), English Channel, Irish Sea, Sicily–Tunisia. Islands beyond both stay isolated on purpose (Balearics, Gotland, Socotra).
- Map modes: political, population, culture, religion, unrest, plague (D39). Population, culture and religion exist since M3 (D23): toolbar buttons and keys M/P/C/R, a legend (culture: each group with its cultures), and a hover readout naming the value behind each colour (e.g. "Basra: Sumerian 100%").

### 2. Time

- Tick = 1 day. Systems declare cadence: daily / monthly / yearly.
- Sim speed independent of frame rate: pause, speeds 1–4 = 1, 3, 10, 30 days/s, speed 5 = as fast as possible within a per-frame budget (D17). Starts paused.
- Calendar: 365-day years, real month lengths, no leap years (D17). Monthly systems run on the 1st, yearly on 1 Jan; the first tick (1 Jan 3500 BCE) runs all of them.
- Dates shown as BCE/CE, e.g. "1 Jan 3500 BCE". No year 0 (1 BCE → 1 CE).

### 3. Pops

- Pop = unique (province, culture, religion, job). At most 64 pops per province (D27); a move that would create one more waits.
- Fields: `size, cultureId, religionId, job, wealth, needsMet (0–1), unrest (0–1)`.
- Jobs: farmer, herder, hunter-gatherer, artisan, warrior, priest, chief, slave.
- Monthly (D22): food → growth/decline from `needsMet`; job change toward better income; migration to better neighbouring provinces; slow assimilation/conversion toward owner's culture/religion (the local majority until polities exist in M4). needsMet comes from the economy (§6, D29); job change follows the value of a worker's output.
- Unrest rises from unmet needs, culture/religion mismatch with owner, and tax; the province's warriors calm it; it fades on unowned land (D31). Unrest map mode (key U); the region panel shows unrest, where it is heading and why.
- **Starting world (D21):** each culture has homeland anchor points and a lifestyle (urban, farming, herding, foraging). Cultures spread from their anchors over the adjacency graph (distance, made dearer by desert, mountains and sea); each province takes the nearest culture, and the runner-up becomes a minority near borders. Province population = area × lifestyle density × open-land factor (desert and mountains thin it) + km of major river × river bonus, split into one pop per job by the lifestyle's job mix, with the culture's religion. ~8.5M people in ~6,900 pops. Numbers live in `src/data/start.json`. Isolated islands start empty.
- **Priorities (D14):** assimilation, migration, job changes and seeing who lives where are the core of the pop system. When trading off M3 work, these come first.
- **Region panel:** population broken down by culture, religion and job. Every number is clickable and explains why it is changing (e.g. "+120/yr: births +300, migration −150, assimilation −30"). Changes are a smoothed yearly trend (≈ last 12 months) from a change ledger the systems write (D24); causes are births, deaths, migration, assimilation, conversion, job change.
- **Population charts:** small population-over-time charts per region and per culture. History is sampled yearly (D25), not every tick; the region panel shows the province total and, in an expanded culture row, that culture in the province. World totals per culture are kept for the world demographics view.
- **World demographics view:** biggest cultures, religions and jobs across the map. The era summary (Setting) reuses it. Opened with the World button or key W, in the side panel (D26): world population with chart, the 10 biggest cultures (the rest behind an expandable line), all religions and jobs, each with its yearly change, causes and chart.

### 4. Cultures and religions

- Cultures: historical where known (e.g. Sumerian, Egyptian), invented elsewhere (D19). ~50–65 cultures in ~12 culture groups; groups drive map shading and make assimilation within a group easier.
- Names: attested names (historical or legendary) where they exist; elsewhere invented, archaeology-inspired names, each with a note on what inspired it.
- Religions: a fixed set of ~12 invented belief groups (D19). They spread and mix by coexisting in provinces and converting pops gradually; no new religions appear in v1.
- Data: `src/data/cultures.json`, `religions.json`, `jobs.json`, validated on load; a record's index is its id.

### 5. Slavery

- Slavery and the slave trade are an economic and demographic mechanic that grows as states emerge.
- Slaves are a pop job (§3). They work at less than a free worker's output, where most needed: on the land when the province is short of food, otherwise making goods. They eat last (D35).
- Sources: conquest enslaves a share of a captured province's foreign pops in place (D32); strong polities raid weaker foreign neighbours for captives; hungry producers in owned provinces sell themselves (debt slavery).
- Trade: slaves are sold to neighbouring owned provinces where they are worth more; buyers pay the seller's treasury. Big slave markets appear in the chronicle.
- Unrest and freedom: slaves resent bondage (an unrest part). A successful revolt frees a province's slaves, and a few are freed every month. Children of slaves are slaves.

### 6. Economy

- Province output (food, goods) = f(pops by job, terrain, harvest) (D29). Food from farmers, herders and hunter-gatherers on land with diminishing returns; goods from artisans.
- Pops consume locally → `needsMet`. Output is pooled per province and shared by job weight (chiefs eat first, slaves last); needsMet = 80% food + 20% goods. Only food shortage kills. No global market in v1.
- Harvests vary yearly by region (shared droughts and bumper years); river-fed farmland is partly shielded. The region panel shows harvest, food and goods as shares of need.

### 7. Nations

- A few hundred polities at start: city-states, chiefdoms and tribes.
- `id, name, kind (city-state | chiefdom | tribe), primaryCultureId, religionId, provinceIds[], treasury`.
- Known tribes are fierce, loosely organised nations. Remote areas are unowned.
- Starting polities (D28): ~25 attested sites placed by hand (Uruk, Ur, Kish, Susa, Nekhen, Pe, Nagar, Byblos, Harappa, Maykop, Talianki…), then generated from the starting pops: urban cultures found city-states (1 province), farming cultures chiefdoms (≤ 3 provinces), herding cultures tribes (≤ 6), grown over dense neighbouring provinces of the same culture; foragers and sparse land stay unowned. ~245 polities on ~80% of provinces. Names are generated from per-culture-group syllables (`names.json`). Political map mode (key L).
- Everyone starts at peace.
- Tax (D31): owners take 10% of a province's food and goods, but only surplus beyond everyone's full share, into the treasury (spent per Treasury spending below).
- War AI (D32): strong vs weaker neighbour (land or sea) → chance of war, likelier against foreign cultures than kin; one war at a time. Fought monthly over the defender's weakest border province by warrior strength; captures move borders (sack, some foreign pops enslaved, unrest spike; local warriors switch sides); peace after 3 captures, exhaustion or 5 years; a polity with no provinces is destroyed. The province readout shows "at war with X".
- High-unrest provinces can revolt (D31): rebels (people × unrest) fight the province's warriors; winners found a new polity of their culture, losers die and calm down. Revolts are logged as events for the chronicle.

#### Treasury spending (D30)

Polities spend their treasury on what early states did, in a fixed monthly priority: upkeep (warriors, then dependants) → famine relief → feasts → offerings → building. The treasury is one food-equivalent number.

- Warrior upkeep: warriors cost treasury each month. Unpaid warriors drift back to farming (strength is headcount).
- Feeding dependants: treasury tops up the shares of priests, chiefs and artisans.
- Granaries / famine relief: in bad harvests, treasury food goes to starving provinces (raises needsMet, lowers unrest).
- Feasting / gifts: spend to lower unrest in a restless province (shown as "feasts" in the unrest breakdown).
- Offerings: paid per person; they pull pops of other religions toward the polity's religion.
- Monuments (needs monumental building, §8): levels 1–5 in a province, each a small unrest reduction ("monuments" in the unrest breakdown); logged in the chronicle.
- Irrigation works (needs irrigation, §8): levels 1–5, each raising a province's farmland capacity and shielding its harvest; a captured province loses a level.
- Both cost monthly upkeep per level; unkept works (or works on unowned land) may lose a level. One work a month per polity, only while it keeps a reserve of a year's upkeep.
- Long-distance trade and tribute are out of v1 scope (Later).

### 8. Technology

- Automatic tech tree per polity, ~12 era-appropriate techs. No player choice. Finite: nothing beyond early bronze.
- Known by everyone at start: farming, herding, pottery, copper working, dugout boats.
- Tree (A → B means A is required for B):
  - irrigation → ard plough
  - secondary products (milk, wool)
  - horse taming (steppe cultures first)
  - arsenical bronze → tin bronze (also needs a trade link to a tin region)
  - potter's wheel → wheel & cart
  - tokens & seals → proto-writing
  - monumental building
  - organised warfare (needs arsenical bronze)
  - sail → coastal trade
- Research is automatic, driven by population, artisans/priests and stability. Much cheaper if a neighbour or sea-route partner already has the tech, so inventions spread outward.
- Each tech gives small, inspectable bonuses (food, warrior strength, goods, tax, unrest).
- Real-world tech names only; no names or tree layout copied from other games.
- Numbers (D34): research = (0.001 × people + 0.02 × artisans/priests) × (1 − unrest) a month, spent on the cheapest tech available; a tech a neighbour knows costs 3%. Horse taming is invented only by steppe cultures. Tin bronze needs an owned province within 3 land/sea steps of a real tin source. Bonuses of 2–10% each to food, goods, tax, warrior strength or unrest. The region panel lists the owner's techs; the chronicle logs each tech's first inventor.

### 9. Chronicle

- Dated text log of notable events (wars, famines, revolts, new nations, mass migration). Filterable by type/nation. Text-only UI.
- Chronicle (D33): Chronicle button or key H opens it in the side panel, newest first. Each war is one entry ("Uruk destroyed Kish: 2 provinces taken in 1 yr 1 mo") that expands to its captures and end; revolts, famines and mass emigrations are one line each. Type checkboxes; clicking a nation shows only its events (opening the chronicle from a province starts with its owner); clicking a place selects it on the map. Shows 300 entries at a time.

### 10. God tools

- Target a province → famine, plague, bumper harvest, migration wave, incite revolt.
- Toolbar (D39): one button per tool (keys F/B/D/E/I). A tool stays armed until Esc or its button again; while armed, clicking a province uses it (the province flashes) instead of selecting it. Each act is a chronicle line (type "God acts"); the region panel shows effects still running; a Plague map mode (key X) shows outbreaks and immunity.
- Each is a command (deterministic, replayable; D38): famine / bumper harvest scale a province's harvest for a year; plague kills monthly for months and spreads to neighbours, then leaves immunity; a migration wave sends 30% of free people to neighbours at once; incite revolt makes a province rise at once against its warriors.

### 11. Save/load

- Full state + seed + command log → JSON (file and browser storage; D18).

## Out of scope (v1)

Procedural world/history gen · global markets/trade/industry (except the slave trade §5 and tech trade links §8) · politics/ideology/diplomacy · playable nation/character · multiplayer · regions outside the map scope.

## Open questions

None.
