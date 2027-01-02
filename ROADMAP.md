# Roadmap

Development plan for **Parc Fermé**, a browser-based motorsport career simulator.

Each milestone ends with something playable or testable, and each one adds a layer without forcing a rewrite of the previous one. Tick items off as they are completed.

## Guiding principles

- **Simulation first, UI second.** The engine is a pure TypeScript library with no DOM or framework dependencies: `state + action -> new state`.
- **Determinism.** All randomness goes through a seeded PRNG. The same seed must always produce the same season.
- **Data over code.** Rulesets, calendars, teams and ratings live in JSON, validated by a schema (e.g. Zod). Adding a series or an era should be a data change, not a code change.
- **Serializable state.** `GameState` is a plain object. Saving is JSON in IndexedDB, with no backend.
- **Versioned saves.** Every save carries a `schemaVersion`. During early development it stays at 1 and
  saves are not migrated; after that, every breaking change to the state shape ships with a migration
  function.
- **Real names, no logos.** The default data is based on the 2026 season and stays isolated in `engine/data/`, so it can be swapped without code changes. Ratings are our own estimates.
- **Time-boxed balancing.** Balance work never finishes. Set a "good enough" bar per milestone and move on.

---

## Milestone 0: Foundations

**Goal:** a repo where tests run and the architecture boundary is enforced.

- [x] Vite + TypeScript + Vitest project
- [x] Linting, formatting and CI running tests on every push
- [x] Folder structure with a hard boundary: `/engine` (pure TS) and `/ui`
- [x] Seeded PRNG utility
- [x] Versioned, serializable `GameState` type

**Done when:** `npm test` runs in CI and a trivial deterministic test passes.

---

## Milestone 1: Headless season simulator

**Goal:** simulate full seasons with no UI.

- [x] Domain types: `Driver`, `Team`, `Circuit`, `Season`, `RaceResult`
- [x] 2026 seed data in JSON (11 teams, 22 drivers, 23 circuits)
- [x] Race simulator: `driver skill + car rating + noise`, plus a reliability roll
- [x] Points system and standings calculator
- [x] Season loop: calendar, results, final standings
- [x] Unit tests and snapshot tests for seasons

**Done when:** a script simulates 100 seasons, the champion distribution looks plausible (no dominant outliers), and the same seed gives identical results.

---

## Milestone 2: Playable single season

**Goal:** the first UI, and a full season you can play in the browser.

- [x] Screens: main menu, choose driver, calendar, race result, standings
- [x] "Next race" loop, with the UI as a pure view of a single state store
- [x] Save/load via IndexedDB, with a `schemaVersion` field
- [x] Basic error handling for corrupted or outdated saves

**Done when:** you can play a full season, close the tab, and resume exactly where you left off.

---

## Milestone 3: Career loop

**Goal:** seasons chain together into a coherent multi-year world.

- [x] End-of-season rollover
- [x] Driver ageing, progression and retirement
- [x] New rookies entering the world each year (prospects join a free-agent pool; teams sign the ones they want)
- [x] Contract system for AI drivers: contracts and their lengths, being dropped or signed
- [x] Contract system for the player: offers when the contract runs out (own team included), being dropped or signed. The player follows the same market rules as AI drivers: with no seat they sit out a year as a free agent and try again
- [x] Simple driver market (AI teams)
- [x] Transfers screen: every driver who moved to a new team during the career
- [x] Team strength changing year to year (development, regulation shake-ups every 5 years; budgets later)
- [x] Reliability changing year to year, on the same cycle as team strength
- [x] Player retirement: the player follows the same retirement rules as AI drivers (age, too many winters without a seat), and can also choose to retire at the end of a season
- [x] After the player retires, the career keeps simulating season after season until the player starts a new career from the main menu

**Done when:** you can play 10+ consecutive seasons and the world still feels coherent.

> **Boundary:** career code depends only on `RaceResult`, never on how a race is simulated, so Milestone 4 can replace the race model without touching it.

---

## Milestone 4: Race strategy

**Goal:** the player makes decisions during the race, not just between races.

Built in two phases. Phase A makes strategy playable with a plan chosen before the race; phase B
adds decisions while the race runs. A pre-race plan is already a list of race actions
(`chooseStartingTyre`, then `pit(compound)` on a given lap), so phase B only lets the plan change
while the race runs; it does not rewrite the race model. No decision ever stops the race, except the
choice of tyres and stops after a red flag, when it has stopped already.

**Design decisions**

- The race model runs lap by lap (lap times, gaps, tyre age), while the player decides only at
  stint level.
- Each race gets its own seed, drawn from the career RNG at the start of the race. The career RNG
  moves forward by exactly one draw per race, whatever strategy is chosen, so strategy choices never
  change the randomness of later races or seasons.
- Replacing the old race model is one planned snapshot break: seeded careers change once, in that
  PR, and the balance targets are checked again there. Afterwards seeded careers must again play
  out exactly as before.
- A dry race must use at least two different tyre compounds, so every car makes at least one stop.
  The rule is data in the ruleset, so wet races (later) can lift it.
- `RaceResult` keeps its shape. At most it gains an optional summary of stints and stops; laps are
  never stored, to keep saves small.
- A race is never saved half-run. Nothing is saved between qualifying and the flag, so the live race
  view offers no way out but Sim to flag, and a refresh mid-race starts the weekend again.
- Left for later: safety car, weather, fuel load, qualifying tyre rules, thermal degradation,
  and slower in-laps (for now a stop's whole pit loss goes on the in-lap).

### Phase A: strategy planned before the race

- [x] Glossary terms: stint, compound, pit window, lap time, tyre age, undercut
- [x] Race data per circuit: laps, pit-stop time loss, tyre stress
- [x] Tyre compounds and pit rules defined as data in the ruleset (pace, wear rate, drop-off, the two-compound rule), and a lap time from pace, compound and tyre age
- [x] Stint-based race model: a race is a sequence of stints, each with a tyre compound and a length in laps
- [x] Race as a `RaceState`: `state + action -> new state`, seeded and deterministic, with a pre-race plan applied as actions
- [x] AI strategies (e.g. one-stop vs. two-stop, matched to the circuit), within the pit rules
- [x] Quick-sim path that runs a race to the flag, producing the same `RaceResult` shape
- [x] Per-race seed and the switch to the new race model in seasons (the snapshot break)
- [x] Pre-race strategy screen: starting tyre and planned stops, with the AI's suggestion filled in
- [x] Stints and stops shown on the race result, with each finisher's gap to the winner
- [x] Strategy metrics: how much finishing positions change between strategies, the one-stop/two-stop mix per circuit

### Phase B: decisions during the race

- [x] Live race view: every car in race order with its gap, interval, compound and tyre age (a table only, no event log yet), played at 1x, 2x, 4x, 8x, 16x or 32x, with pause and Sim to flag, and no way to leave the race before the flag
- [x] Circuit overview in the live race view: a simplified top-down outline of each circuit, kept as data in `circuitOutlines.json` (outside the world and saves), with a dot for each car placed by race time along its lap and showing its position (the player's filled). A car stopping goes through a pit lane off the main straight, and a retired car's dot is removed. The map sits beside the table, and the screen fills the window, so every circuit is seen whole
- [x] Pit calls on any lap, made while the race runs: a tyre circle per compound boxes the player's car, on the lap it is on until it reaches the pit entry and on the next lap after; the planned compound is already selected on a planned lap, and unselecting it stays out. The race never stops by itself
- [x] Changing the plan mid-race: after each call that changes the plan, the team re-plans the laps left on the best plan in the tyre model (up to two more stops, meeting the pit rules while it still can). AI cars keep their pre-race plans
- [x] Disqualification for breaking the two-compound rule, after the flag (the live race already warns, more strongly on the last lap a stop can be made). It changes results, points and standings, so it needs its own design and snapshot check
- [x] Staying out without being asked again every lap: after the player stays out on a planned stop, the team's re-plan waits until the tyres' cliff, or a few laps for tyres already past it, before the next stop (the pit rules still come first)
- [x] Strategy metrics again: planned-only against in-race calls, e.g. how often the undercut works, and tuning so strategy calls matter (a snapshot break in its own PR, with the balance targets checked again)

**Done when:** the player's strategy calls visibly change race outcomes, the same seed and strategy give identical results, and a race can be skipped with a quick sim.

> **Go/no-go checkpoint: passed.** The career loop with race strategy is fun enough to keep building on.

---

## Milestone 5: UI foundation

**Goal:** one consistent base for every screen, before more features are added to them.

- [x] Consistent styles across screens
- [x] Shared components for the elements screens have in common
- [x] One layout pattern for screens
- [x] Compound colours wherever tyres are shown

**Done when:** every screen is built from the same shared components and styles.

---

## Milestone 6: Race engine depth

**Goal:** things happen during a race that change the outcome and call for a decision.

- [x] Real sector times from the engine, shown in the live race, replacing the estimated gaps between timing points (race results stay the same)
- [x] Overtaking worked out at several points round the lap instead of once per lap, so battles and passes happen where they are shown (changes results)
- [x] Crashes, with a realism toggle; very unlikely when one car is much quicker than the other
- [x] Solo crashes and individual driver errors: a driver can spin, lose time or crash out on their own
- [x] Safety car, with the player's calls and the AI's reaction to it, on top of the pit calls on any lap
- [x] Damage from contact, which can force a stop
- [x] Penalties for causing contact
- [x] Weather, with the calls and AI reactions it brings
- [x] Lapped cars: a car about to be lapped is shown blue flags and lets the leaders by, which can cost both of them time, and a lapped car finishes on the lap it is on when the winner takes the flag (changes results)
- [x] Red flags: a serious crash can stop the race, every team can change tyres while it is stopped, and the race restarts from the grid in the order the cars were running (changes results)

**Done when:** race events change results and the player has to react to them.

---

## Milestone 7: Qualifying engine

**Goal:** qualifying is a session that plays out, not a single roll per car.

- [ ] Qualifying run like the race engine (`state + action -> new state`)
- [ ] The track gains grip through the session, so leaving later is faster but risks a yellow or red flag mid-lap
- [ ] Fuel load: low fuel in qualifying, and a race that starts heavy and gets faster as it burns off (changes results)

**Done when:** the moment a car goes out for its lap can change where it starts the race.

---

## Milestone 8: Career depth

**Goal:** turn the career into a game with real trade-offs.

- [ ] Contract negotiation: the player negotiates the terms of the offers they get, starting with contract length
- [ ] Driver traits and driving style affecting different circuit types
- [ ] Injuries, with a realism toggle
- [ ] More circuits in the seed data, and a calendar the player can customize
- [ ] Reputation and press (optional)

**Done when:** the player faces meaningful choices rather than just clicking "next".

---

## Milestone 9: Feeder categories and multiple series

**Goal:** prove the architecture generalizes.

- [ ] Generalize `Ruleset` and series definitions as data (points, grid size, calendar)
- [ ] Add 2 to 3 lower categories
- [ ] Promotion and relegation between categories

**Done when:** adding a new category is a data change, not a code change.

---

## Milestone 10: Real data and eras

**Goal:** historical depth.

- [ ] Import and normalize historical results (check the licence of each source)
- [ ] Derive driver and car ratings (e.g. an Elo-style model)
- [ ] Era selector, with rules, points systems and safety levels varying by decade
- [ ] Optional fictional-names data layer
- [ ] Revisit the disclaimer and legal positioning

**Done when:** you can start in a chosen year and the grid and rules feel right for that era.

---

## Milestone 11: Official release

**Goal:** a polished game ready for players.

- [ ] Final UI and UX polish
- [ ] Onboarding and tutorial
- [ ] PWA support and offline play
- [ ] Performance pass
- [ ] Lighter autosaves: every race rewrites the whole career, about 65 KB per season (6.5 MB after 100 seasons). Store completed seasons apart from the current one so a race only rewrites the current season, keep less per race result, and consider compressing saves
- [ ] Optional: scenario mode, achievements, shareable career summaries
- [ ] Final public name, domain and trademark check

**Done when:** a new player can find the game, learn it and play a long career without help.

---

## Milestone 12: Multiplayer

**Goal:** several players share one career, each racing as their own driver on the same grid.

- [ ] Decide the model: same-device turns first, then online (turn by turn, or everyone live at once)
- [ ] Several player drivers in one career, each with their own offers, decisions and stats
- [ ] Turn flow: a race or a winter only runs once every player has made their decisions
- [ ] One shared career: since the engine is deterministic, a career can be rebuilt from its seed plus every player's decisions, which is all that needs syncing
- [ ] Online play needs a backend (accounts, hosting a career, syncing turns), which changes the "local saves, no backend" principle; keep the engine unaware of it

**Done when:** two players can race a full season against each other on the same grid, and the same seed and decisions give identical results on every player's screen.

---

## Milestone 13: Team principal mode

**Goal:** a second way to play, reusing the same engine.

- [ ] New action layer: hiring, engine supplier, development budget
- [ ] Owner expectations and end-of-year accountability
- [ ] Shared simulation with driver mode

**Done when:** both modes share the engine and differ only in the actions available to the player.

---

## Backlog

Not scheduled in any milestone.

- [ ] Internationalization (i18n)
- [ ] Audio and animations
- [ ] Sprint races: a shorter race on selected weekends, with its own points
- [ ] Penalties for other offences, such as speeding in the pit lane
- [ ] Better AI strategy that thinks like a human: AI cars change their plans during the race, going for the undercut or overcut and covering a rival's stop

---

## Cross-cutting checklist

- [x] Snapshot-test seasons so balance changes show up as diffs
- [x] Validate all JSON data against a schema
- [ ] After early development, write a save migration for every breaking state change
- [x] Keep the engine free of DOM and framework imports
- [ ] Keep the README and this roadmap up to date
