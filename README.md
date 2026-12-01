# Worldglass

A living world in the browser. Invented peoples on the real map of Europe, North and East Africa, the Near East and India grow, starve, migrate, convert and revolt from 1 Jan 3500 BCE; city-states rise and fall, and the game writes the history. You don't rule anyone: you watch, and now and then you meddle.

**Play:** <https://aturna.github.io/worldglass/>

![Political map after a century](docs/screenshots/political.png)

## What you can do

- **Watch:** pause, play and speed up time (Space, 1–5). Pan and zoom the map and switch map modes: political, population, culture, religion, unrest, plague.
- **Inspect:** click a province to see its people by culture, religion and job, its harvest, unrest and why, its nation's techs and its population over time.
- **Read the history:** the chronicle records wars, revolts, famines, migrations, inventions, monuments, raids and the slave trade.
- **Meddle:** god tools cause famine, a bumper harvest, plague, a migration wave or a revolt in any province, and the effects spread through the world.
- **Save:** to a file, or quick save in the browser.

Press **?** in the game for every control.

![Province panel](docs/screenshots/province.png)

![Chronicle](docs/screenshots/chronicle.png)

![Help overlay](docs/screenshots/help.png)

## Run locally

Needs Node 26+.

```sh
npm install
npm run dev     # dev server
npm run check   # lint, typecheck, tests, build
```

## Docs

- [Design](docs/DESIGN.md): what the game is
- [Roadmap](docs/ROADMAP.md): build order and acceptance criteria
- [Decisions](docs/DECISIONS.md): why things are the way they are

## Credits

Map data: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Cultures, religions and nations are historical where known and invented elsewhere.
