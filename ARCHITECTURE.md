# Architecture

Parc Fermé is split along the lines of the game itself, following the strategic side of
Domain-Driven Design: the engine into **contexts** (one area of the simulation each) and the UI
into **features** (one screen, or a few closely related ones, each). Every folder owns its
code, its tests and its part of the data model, and the rest of the code reaches it only through
its `index.ts`. ESLint enforces all of this (see the boundaries in `eslint.config.js`, guarded
by `tests/boundary.test.ts`).

The engine stays plain data and pure functions: Zod schemas define the model and its invariants,
and functions turn one state into the next. There are no entity classes or repositories, and
the tactical patterns of DDD map onto this as follows:

| DDD idea       | In Parc Fermé                                                             |
| -------------- | ------------------------------------------------------------------------- |
| Aggregate root | `World` (the static data a season is built from) and `Season`             |
| Entity         | A schema with an `id`: driver, team, circuit                              |
| Value object   | A schema without one: entry, seat, race result, each balance section      |
| Invariant      | A schema's `refine`/`superRefine`, checked on seed data and on every load |
| App service    | `engine/career/gameState.ts`: what the UI calls to play the game          |
| Read model     | `engine/stats`: derived on demand, never saved                            |

[GLOSSARY.md](GLOSSARY.md) defines the terms used across both. Use them in code, comments and
screens with the meanings given there.

## Engine contexts

Dependencies run one way only, down this table: a context may import only the contexts in its
"Depends on" column. Any context may also import the **types** of the two aggregate roots,
`World` and `Season`, because engine functions take them whole (a race needs its season, the
market needs the world). Their code stays off-limits to the contexts above them in the table.

| Context  | Owns                                                                       | Depends on                                   |
| -------- | -------------------------------------------------------------------------- | -------------------------------------------- |
| `shared` | Seeded RNG, portable math, schema building blocks (id, name, rating scale) | nothing                                      |
| `racing` | Circuits, entries, qualifying and race, results, points, standings         | shared                                       |
| `driver` | The driver, ageing, retirement, new prospects and their names              | shared                                       |
| `team`   | The team and its car, car development, regulation cycles                   | shared                                       |
| `market` | Seats and contracts, the winter driver market, the player's offers         | shared, driver                               |
| `season` | The season: calendar, entries, form, ratings, running it race by race      | shared, racing, driver                       |
| `world`  | World aggregate, composed balance, the seed loader, outlines               | shared, racing, driver, team, market, season |
| `stats`  | Career stats, records, head-to-heads, expected positions                   | shared, racing, season, world                |
| `career` | A career's seasons, the game state, the off-season, free agents, saves     | everything above                             |

`engine/index.ts` is the engine's public API: the UI and the scripts use only that. It re-exports
from the contexts' indexes. `engine/testing/` holds helpers for tests only.

### Inside a context

- `schema.ts`: the context's part of the data model, as Zod schemas, with the types and small
  predicates derived from them (`isActive`, `isProspect`). In that order: schemas first, then their types, then the helpers.
- `balance.ts`: the schema of the context's tuning knobs. `world/balance.ts` composes them into
  the one `balance.json`, keeping its layout.
- One file per behaviour (`ageing.ts`, `retirement.ts`, `race.ts`), with its tests next to it.
- `index.ts`: what other contexts may use. Files inside the context import each other directly,
  never through their own index.

A context with too many files to take in at a glance groups some in subfolders, one level deep, with
its only `index.ts` left at the top. `racing` is the one that does:

| Subfolder   | Holds                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `lap/`      | One lap of a race for every car: pace, breakdowns, stops, safety car laps, red flags, and what the lap leaves behind   |
| `strategy/` | Tyres, and when to stop: planning stops, and planning them again during a race or for a restart                        |
| `on-track/` | What happens between cars on a lap: battles, traffic, contact, errors, damage, the safety car, red flags and penalties |
| `weather/`  | The rain in a race, how wet it leaves the track, and the forecast                                                      |

The rest stays at the top: the schema and balance, qualifying, standings, and the race from its grid
(`createRace.ts`) through its laps (`raceState.ts`) to its result (`raceResult.ts`). `lap/` builds on
the other three, and none of them imports it.

### Game data

All the game's JSON is in `engine/data/`. Only its loaders may import it, as they check it against a
schema (`DATA_LOADERS` in `eslint.config.js`); tests in the engine may too. Everything else uses
what the loaders export.

| File                   | Holds                                                  | Loaded by                            | In saves |
| ---------------------- | ------------------------------------------------------ | ------------------------------------ | -------- |
| `balance.json`         | Every tuning value                                     | `world/seed.ts`                      | yes      |
| `circuits.json`        | Circuits: laps, pit loss, tyre stress, chance of rain  | `world/seed.ts`                      | yes      |
| `drivers.json`         | Drivers and their ratings                              | `world/seed.ts`                      | yes      |
| `entries.json`         | Who drives for which team, and contract ends           | `world/seed.ts`                      | yes      |
| `names.json`           | Nationalities and names for generated drivers          | `world/seed.ts`                      | yes      |
| `points.json`          | Points by finishing position                           | `world/seed.ts`                      | yes      |
| `teams.json`           | Teams and their cars                                   | `world/seed.ts`                      | yes      |
| `circuitOutlines.json` | Each circuit's drawing for the live race map           | `world/circuitOutlines.ts`           | no       |
| `overtakingSpots.json` | Where cars can pass at each circuit, and its pit entry | `racing/on-track/overtakingSpots.ts` | no       |

A career starts from its own copy of the saved data, so editing those files reaches new careers
only. Edits to the last two reach every career.

## UI layers

| Folder          | Holds                                                                | May import                |
| --------------- | -------------------------------------------------------------------- | ------------------------- |
| `ui/shared/`    | Components, formatting, names, sorting and caches every feature uses | the engine's public API   |
| `ui/features/*` | One screen each (or a few related ones), with its view and tests     | `ui/shared`, the engine   |
| `ui/save/`      | The save slot and the screens and warnings about it                  | `ui/shared`, the engine   |
| `ui/app/`       | The shell: `main.tsx`, `App.tsx`, the store, navigation              | everything, through index |
| `ui/testing/`   | Fakes and helpers for tests                                          | everything, through index |

Features never import each other, the app or the save layer: the app wires them together and
hands them what they need through props. When two features need the same thing, it moves to
`ui/shared`. Features and the save layer are imported through their `index.ts`. `ui/shared` has
no index: its files are small and independent, so they are imported directly.

A feature folder holds:

- the screen component (`Standings.tsx`) and its CSS module, if any;
- the view (`standingsView.ts`): a plain function that turns a career into what the screen
  shows. Logic lives here, not in the component;
- their tests;
- `index.ts`, exporting what the app uses.

A feature with too many files to take in at a glance groups them in subfolders, one level deep, with
the screen, its view and the only `index.ts` left at the top. `live-race` is the one that does:

| Subfolder        | Holds                                                                  |
| ---------------- | ---------------------------------------------------------------------- |
| `timeline/`      | The race clock, and what has happened in the race by any moment on it  |
| `circuit-map/`   | The circuit's drawing, and where each car and the safety car are on it |
| `timing-tower/`  | The timing table, compact and full                                     |
| `pit-wall/`      | The player's choice to box or stay out, and the stops their team plans |
| `restart-menu/`  | The player's choice of tyre and stops while the race is suspended      |
| `toasts/`        | News of the race as it happens                                         |
| `weather-strip/` | The bar showing rain and how wet the track is, over the whole race     |

What several parts of the screen need about the race goes in `timeline/`, which imports none of the
other subfolders. What only one part needs goes in that part's subfolder.

## Where does new code go?

1. **Is it game logic?** It goes in the engine, in the context that owns the concept. If it
   needs a context that comes later in the table, it belongs in that later context, or in
   `career` if it ties several together.
2. **Is it a new concept?** Put its schema in the owning context's `schema.ts` and its tuning in
   that context's `balance.ts`. If no context owns it, that may be a new context: add it to the
   table above and to `ENGINE_CONTEXTS` in `eslint.config.js`, in dependency order.
3. **Is it a new screen?** Make a feature folder in `ui/features/`. The lint rules pick it up
   on their own.
4. **Does a second feature need it?** Move it to `ui/shared/`.
5. **Does the UI need something new from the engine?** Export it from the owning context's
   `index.ts`, then from `engine/index.ts`.

Upcoming milestones fit in as follows: race events (safety car, weather, crashes) grow
inside `racing`; feeder series and rulesets fit in `racing` and `world`; team principal mode is
a second set of actions in `career`, sharing every other context.
