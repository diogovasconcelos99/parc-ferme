# Parc Fermé

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](./LICENSE)

A free, open-source, browser-based motorsport career simulator. Start at the bottom of the grid, negotiate contracts, survive the driver market, and build a legacy one season at a time.

> **Status:** early development. You can play a career in the browser as any driver on the 2026 grid, season after season, planning race strategy and moving through the driver market.

## Features (planned)

- Driver career from feeder series to the top category
- Contract market and negotiation, driver progression and team development
- Deterministic, seeded simulation (same seed, same season)
- Data-driven rulesets, so new series and eras are config, not code
- Local-only saves: everything runs in your browser, no account or backend

## Tech

TypeScript, React, Vite and Vitest. The simulation engine is a pure library with no DOM dependencies, and the UI is a thin layer on top of it.

## Getting started

Requires Node 22.13+ or 24+ (CI uses the version in `.nvmrc`).

```bash
npm install
npm run dev
npm test
npm run simulate
```

`npm run simulate -- --seasons 2000 --seed 1` simulates many seasons and prints the title spread and
driver statistics, with each driver's race and qualifying pace. Each season is an independent run of 2026. Add `--career` to play one career for
that many seasons in a row instead and see how the world changes year by year: every driver's
race pace and qualifying pace with their age, every car's rating, the grid's average paces and
champions, the driver market of every winter (rookies, moves, returns, renewals and lost seats, with
contract lengths), then every retirement and rookie. Add `--runs 20` as well to play that many
careers from consecutive seeds and see only retirements by age (by choice or for lack of a seat),
rookies by age, contract lengths, moves by how much better the new car is, how many rookies per decade reach 90 race pace, and the grid
over time: average pace and age, retirements, rookies, team changes, drivers dropped and free
agents. Every season gets a
column, and seasons under new regulations are marked ★ and shown in yellow on a terminal.

Season snapshots fail when ratings, tuning or race logic change the results. If that is intended,
run `npx vitest run -u` and commit the updated snapshots.

`npm run check` runs formatting, lint, type checks and tests. `npm run format` fixes formatting.

`npm test` runs every test. `npm run test:unit` runs only those next to the code in `engine/` and
`ui/`, and `npm run test:simulation` the slower ones in `tests/`, which run whole races and seasons.

## Project layout

| Path       | Contents                                                                 |
| ---------- | ------------------------------------------------------------------------ |
| `engine/`  | Pure TypeScript simulation, split into contexts. Public API: `index.ts`  |
| `scripts/` | Command-line tools that run the engine in Node                           |
| `ui/`      | Browser layer, split into features. Depends on the engine, never reverse |
| `tests/`   | Repo-level tests, such as the boundary checks                            |

[ARCHITECTURE.md](ARCHITECTURE.md) maps the engine's contexts and the UI's features, which
direction their dependencies run in and where new code goes. [GLOSSARY.md](GLOSSARY.md) defines
the game's terms, such as seat, entry, prospect and free agent.

The engine may import only its own modules and `zod`, has no DOM types, and cannot use
`Math.random` or the current time. ESLint and the TypeScript config enforce this, and ESLint
enforces the boundaries between contexts and features too.

### How the UI works

Data flows one way:

1. **Engine** (`engine/`): pure functions that take a `GameState` and return the next one.
2. **Store** (`ui/app/gameStore.ts`): holds the current state, runs player actions through the engine
   and saves after each change through a `SaveSlot` (IndexedDB in the browser, in memory in tests).
   Only one tab plays at a time: the slot holds a lock while its tab is open, and another tab waits
   on the "Already open in another tab" screen until it closes.
   It is plain TypeScript, so it is tested without React.
3. **Views** (`ui/features/*/*View.ts`): plain functions that turn a career into what a screen shows, such as
   `standingsView`. Logic lives here, not in components.
4. **Screens** (in each `ui/features/*/`, next to their view): React components that render the
   data they are given and report clicks through callbacks. `ui/app/` connects them to the store
   (`gameActions.ts`) and decides which screen is open (`renderScreen.tsx`).

Component tests check this contract (what is shown, which callback fires), not looks.

Each race weekend has a qualifying session (`engine/racing/qualifying.ts`) and a race
(`engine/racing/race.ts`), both run on the weekend's race seed: one draw from the career's random
numbers. Qualifying ranks the cars by their car rating and the drivers' qualifying pace, plus a
little noise, to set the grid; a car can fail to set a time and start at the back. The race then
runs lap by lap (`engine/racing/raceState.ts`): every car on a tyre strategy, its lap times from
its pace and its tyres (`engine/racing/strategy/tyres.ts`), pit stops and mechanical failures. A car only
gets past the one ahead when it starts the lap close behind and is quicker on pace and tyres: the
quicker it is, the better its chance each lap, so qualifying matters: pole wins about two in five
races. New tyres are cold on the lap after a stop, so
stopping early does not always pay. Showers (`engine/racing/weather/weather.ts`) can wet the track, which
slows slicks the most, makes intermediates and then full wets the quicker tyre, and brings more
driver errors. About five races a season are wet, more at some circuits than at others
(`rainChance` in `circuits.json`). Tuning
lives in `engine/data/balance.json` (`qualifyingNoise`, `raceNoise`, `overtaking`, `tyres`,
`weather`),
and `npm run simulate -- --race-outcomes` counts the races' outcomes, the dry and the wet
ones apart: wins from pole, the front
row and by the fastest car, places moved, cars not classified, contact and the damage it does, penalties and the results they change,
driver errors, safety cars, red flags, overtakes, places taken back, cars held up, lead changes, the winner's margin
and gap to 10th, the winners' stops and how often the AI's undercuts work, leaving out those that
damage, a penalty, a safety car or a red flag had a part in. It also counts how many races are wet, the laps on
the wrong kind of tyre and the stops. That report and `--strategy-metrics` also check the figures
against the tuning targets (`scripts/targets.ts`); dry and wet races have their own, and
red flags a season are counted over both.

Every AI car races a strategy picked around the circuit's fastest plans
(`engine/racing/strategy/strategyOptions.ts`). On a wet start every car starts on the tyre for the
track instead, with no stop planned. From lap 1, while the track is wet or rain is ahead, every team
plans its stops on the forecast (`forecastPlanner.ts`), again after each one. The player plans their own after qualifying: Next race opens
the strategy screen on the grid, with the team plan (the player's car's own AI strategy) filled in,
the five fastest plans with their time behind the fastest, and the starting compound and up to
three stops to edit. The weekend is worked out ahead from the career's state without saving anything
(`upcomingRaceWeekend`), so the race then runs on the same grid, and the player's plan changes no
other car's strategy or luck. The screen also shows what to expect of each compound at the player's
own race pace (`tyreEstimates` in `engine/racing/strategy/tyres.ts`): its lap on new tyres, what it loses a
lap and when it reaches its cliff, and how wet the track is, with the chance of rain during the race from
40% up (`weatherOutlookOf` in `engine/racing/weather/weather.ts`). On a wet or damp track it offers only the
starting tyre (`WetStart.tsx`), intermediates and full wets too, each with its lap on the track as it is,
and no stops to plan. Next race is offered only while the player has a seat. Sim race
runs the next race at once, and Sim to season end every race left; both, and every race the player
is not in, keep the player's car on its AI strategy.

Start race on the strategy screen opens the live race view (`ui/features/live-race/`): every car in
race order with its stints so far (the last three, where it has had more), its time over the last lap it completed, its interval to the car
ahead and its gap to the leader, and the player's next planned stop. It opens paused on the grid
and plays on a race clock, where at 1x a second on screen is a second of the race, up to 32x. Each car moves on as it crosses the line, and
is measured there against the cars ahead's times at the same line. A car a lap or more behind the leader
has its gap in laps ("+1 lap"), and finishes on the lap it is on when the winner takes the flag. Beside the table, a map of the
circuit (its outline from `circuitOutlines.json`) shows a dot for each running car, labelled with
its position, the player's filled. A dot runs its lap at an even speed by distance, from line to
line; on an in-lap it keeps the pace of a lap without the stop into the pit lane, stands beside
the line for the rest of the lap, and an out-lap starts there. A car leaves the map when it takes the
flag, and one that retires stays beside the track, where it stopped, for about a lap. The screen fills the window: the table scrolls in its own column and the map is
drawn whole beside it. The table changes only as cars cross the line or break down, while the dots
move on every frame.

A car being lapped has a light blue ring on the map, from 20 s of race time before the other car goes
past until 10 s after (`timeline/blueFlags.ts`), though never with the safety car or a red flag out.

With the safety car out, the header over the table says so, and when it goes in at the end of the lap.
The track has yellow edges, and an SC marker waits at the end of the pit lane, leads the queue and goes
back in. The race slows down to 1x as it is called, and until the player's car next reaches the pit entry
the pit wall shows the plans boxing and staying out leave side by side, with what a stop costs meanwhile
and the team's choice ticked, for the player to change or let be. The speed is then the player's to raise.
Laps and sectors it slowed count towards no best.

A red flag slows the race down to 1x too. A red strip over the table says so until the restart, the
track has red edges, and nobody may box. Each car drives into the pit lane at the end of the lap,
where the table has "PIT LANE" for its gap, and its dot goes as it reaches the line. When the last
car is in, the race pauses, and **Plan the restart** on the pit wall (or Play) opens the restart
menu (`restart-menu/RestartMenu.tsx`) in place of the live race, laid out as the strategy screen is.
Every car restarts on a new set, which costs no time: the player picks the tyre and the stops for
the laps left, starting from their team's plan, beside what to expect of each tyre on the restart
lap, the quickest plan on each and the order of the restart, with what each car came in on. A plan
has to meet the two-compound rule, with the compounds already raced on, and its stops have to fit
the laps left (`restartProblems`). When the track is wet or rain is ahead, the forecast is there too
and all five compounds are on offer. **Restart race** goes back to the live race, paused on the grid
with every car's new tyres in the table, until the player presses Play. The choice (`RestartChoice`)
goes into the race as the calls do, and the team then leaves the chosen stops alone, but for a call,
the safety car, damage or a penalty. Calls made before the red flag for the laps after it are
dropped. Without the player's car in the restart there is no menu, only the pause, and Sim to flag
leaves every restart to the team. The time a car waits in the pit lane counts towards no lap, and a
safety car that was out goes in as the red flag is called (`timeline/redFlagPeriods.ts`).

A driver given a penalty has it told in a toast and marked in the table, "+5", until they have served it
at a stop. For the player, the pit wall counts it in what a stop costs, and says when the team has brought
the next stop forward for it. Under their position it gives the place they would have with every penalty
added, their own or another driver's: "Est. P6 with penalties". None of it shows before the penalty is
given. The table keeps the order on the road to the end; the pit wall then says where the penalties not
served leave the player, as the race result has it.

Across the top of the pit wall a strip has the weather (`WeatherStrip.tsx`): how wet the track is and, from
lap 1, the forecast for the whole race, when it rains over how wet that leaves the track, with the leader's
place in it. Rain starting is told in a toast, which changes nothing else.

When the forecast changes the player's stops on lap 1, a toast says so, and the plan line gives the stop
the next one took the place of. On each lap their team would then box on to or from intermediates or full
wets (`weatherCalls.ts`), the race slows down to 1x and the pit wall shows the same two plans, as it does
for the safety car: why to box, and when the team would ask again and what waiting costs until then
(`planTimeInSeconds`). The team's choice stands if the player does nothing. With the safety car out, damage
or a penalty on the same lap there is still one choice, about all of it.

Contact that damages the player's car leaves the same choice when boxing on that lap would put any of
it right. With the safety car out on the same lap there is one choice, about both. Staying out then says what the damage costs
until the next stop.

In the pit wall, a tyre circle for each compound (S, M, H, I, W) makes a **pit call** for the
player's car: selecting one boxes for that compound, on the lap the car is on until it reaches the
pit entry on the map and on the next lap after. On a lap the plan stops, the planned compound is
already selected, and **Stay out**, ticked on every other lap, calls it off. After a call that
changes the plan, the team re-plans the laps left on the best plan in the tyre model
(`replanStops`). After staying out, it plans no stop before the tyres' cliff, or for
`LAPS_TO_WAIT_AFTER_STAYING_OUT` laps on tyres already past it, so the player isn't asked again
every lap; a damaged front wing brings that forward to those few laps, a track too wet for the tyres
to `LAPS_TO_WAIT_ON_TYRES_TOO_DRY`, a blown tyre to the next lap, and the pit rules still come
first. The panel shows the tyres' age and their cliff, and warns when the plan races on fewer
compounds than the pit rules ask for, more strongly on the last lap a stop can be made: the player
may still do it, and the car is then disqualified after the flag (`breaksPitRules`), marked DSQ in
the table with the reason in the panel. The race never stops by itself for a call, only for the
restart menu after a red flag; AI cars keep their pre-race plans.

The race is worked out lap by lap ahead of the clock, from the same starting state the quick sim
runs (`raceAtStart`), with the player's calls and restart choices (`playRace`), and again from the
lap a new one is for, so the speed and pausing never change how it ends. Nothing is saved until the
player leaves: Sim to flag, or Race result at the flag, records the race through `advanceRace` with
the same plan, calls and restart choices, which runs the very race the player watched, and opens its
result. A refresh mid-race starts the weekend again.

`npm run simulate -- --strategy-metrics` measures how much those plans matter
(`scripts/strategyMetrics.ts`). Every race of 20 independent seasons (or `--seasons`) is raced
again once for each classified car and each strategy option, with that car on the option as a
player's plan would put it and every other car on its AI strategy. The report gives, by grid band,
the places each car could gain or lose against its team plan: the best and worst option in
hindsight, the fastest option, and the informed pick (the option that did best at that circuit
from that grid band in the even seasons, scored in the odd ones). It then counts the stops the AI
raced at each circuit. A car that retires on any of the options is left out of the comparison, and
the report says how many were. It never rains in these races, as their targets are for dry ones.

The same command then measures pit calls (`scripts/callMetrics.ts`). Each classified car is raced
again with each of the policies standing in for a player (`scripts/callPolicies.ts`): the undercut
and overcut by 1 to 3 laps on a car within 3 seconds, boxing at the tyres' cliff, and covering a
close rival's stop. A policy sees only what the live race view shows. The report compares each with
staying on the team plan, by grid band, circuit and policy, and gives how often the undercut and
overcut get ahead of the car they aim at, against the same race with no call. It also gives the
season effect: one driver follows a policy in every race and the championship is counted again, for
the points, places and titles it wins or loses. AI cars never react to a call, so these gains are
the most a player could make against them. Cars that retire with any of the policies are left out here
too.

The default `npm run simulate` report ends with how the seasons play out
(`scripts/seasonMetrics.ts`): race winners and podium finishers a season, the title margins and the
round that decides the drivers' title.

The race result shows each car's stints (compound and laps completed, such as "S 26 · M 32") and
each finisher's gap to the winner, in laps for a lapped car ("+1 lap"), or the lap a retired car broke down on. The laps the safety car was
out go under the title, with the laps red flags stopped the race after, and a small flag marks each set of
tyres fitted while it was stopped. A car that took the
flag against the pit rules is disqualified (DSQ): `raceResultOf` lists it in the result's
`disqualified` (missing when no car is, and in results saved before), after the retired cars, with
no position or points, so the cars behind move up; its Gap reads "Pit rules", with the reason in
its title, and it counts as a start but not a DNF. Results keep the stints and gaps in
their `details`, written short to keep saves small: each car's strategy as raced as a strategy
code (`engine/racing/strategy/strategyCode.ts`, "M27H" for medium, then hard from lap 28), each retired
car's lap of retirement, the laps each finisher is down and its gap to the first car on as many laps, to the thousandth, the race's fastest lap, which
the screen shows above the result, and the laps of each safety car and red flag. Other laps are never stored, and results saved before the details
were kept show "-" in their place.

Between seasons every car develops (`engine/team/development.ts`). Under one set of regulations, every
car closes part of its gap to the top rating (99) each winter, plus a small seeded change: worse
cars have more to gain, so the field tightens year after year, as it did from 2022 to 2025. New
regulations (every 5 years from 2031) shuffle the order, put the field's average back where it
started and spread it out wider than the 2026 grid, with no car above 95 so even the best one has
room to develop. Car ratings keep their decimals, like driver paces, and screens show one decimal.

Reliability develops on the same cycle, with its own rolls, so a fast car can be a fragile one. Each
ordinary winter every team closes part of its gap to the top reliability, plus a small seeded change.
New regulations draw every team's failure rate afresh: most teams land close together, and now and
then one is very fragile.

Tuning lives under `development` in `engine/data/balance.json`.
Each season records the ratings it was raced with.

Drivers age too (`engine/driver/ageing.ts`). A driver's age in a season is its year minus their birth
year. Each winter their skill moves by an amount that depends only on that age: young drivers
improve less every year until 29, skill holds until 33, then the decline starts slowly and speeds
up. Both sides of the curve are parabolas. Gains also scale with how far a driver is from the top
rating (99), so weaker young drivers improve more and the young field tightens without changing
order; declines are the same for everyone. There is no randomness in ageing, since season form
already varies how a driver performs from year to year.
Drivers have two skills: race pace and qualifying pace, their one-lap speed, which ages by the same
rule separately. Skills keep their decimals so small changes add up;
screens show one decimal. Tuning lives under
`ageing` in `engine/data/balance.json`.

After each season AI drivers may retire (`engine/driver/retirement.ts`), on the grid or off it. The chance
follows a parabola of their age that season, from nothing at 33 to 80% at 49, and every 2 points of
overall pace (race and qualifying pace averaged) above that season's grid average halve it, every 2
below double it, so good drivers race on for longer. An AI driver always retires after a season
raced at 50. The player's driver follows the same rules, and can also choose to retire once a season
is over. Retired drivers stay in the world,
marked with the last season they raced, so history keeps their names. Tuning lives under
`retirement` in `engine/data/balance.json`.

Every seat has a contract (`contractUntil`, its last season). The 2026 grid starts with the
contracts known at the end of 2026, such as Ocon to 2026, most drivers to 2027 and Norris to 2030.
Each winter the driver market (`engine/market/market.ts`) fills the grid:

1. Seats of retired drivers and of contracts that ended open up, and their drivers join the
   free-agent pool, along with drivers who sat the last season out.
2. Four new prospects join the pool (`engine/driver/rookie.ts`): aged 18 to 21, more often older, with a
   fictional name from one of 35 nationalities, some rarer than others
   (`engine/data/names.json`), and a race pace drawn on arrival.
3. Teams pick in order of car rating, best first. Each takes the candidate with the best overall
   pace projected three seasons ahead along the ageing curve while they are still improving (their
   pace now once they are not, so veterans are not marked down for the decline ahead), plus a
   small random offset per candidate each winter, and a loyalty bonus for the driver whose
   contract with that team just ended. A team keeps a driver whose contract just ended if he
   ranks among its best candidates; he then only leaves for a car more than 2 points better. Prospects debut when signed, so the number of rookies varies from year to year.
4. The contract length depends on skill and age: one season by default, longer the closer the
   driver is to the best on the market and the nearer to 30, up to five.
5. A driver without a seat in a third winter in a row retires; a prospect who never raced is
   removed.

The player's driver follows the same market rules, but signs only by choice: once their contract
ends, every team that wants them makes an offer, and they sign one or sit the season out. A driver
is a rookie in their debut season. Tuning lives under `market`, `contracts` and `rookies` in
`engine/data/balance.json`.

Career stats (wins, podiums, titles, head-to-heads, records) are derived from the stored seasons by
`engine/stats/stats.ts` whenever a screen needs them, and are never saved. While the game is being
balanced, the standings and driver profiles also show debug values from the world: ratings,
season form and the position pace alone would give. While the current season is on view, the sidebar
has a **Sim 10 seasons (debug)** button to build up history quickly.

A save is the serialized `GameState`, including a copy of the world it started with. During early
development `schemaVersion` stays at 1 and saves are not migrated: after a change to the shape of
`GameState` or of the world data, an older save shows the "Saved game unavailable" screen.

## Releasing

The game is hosted on Cloudflare Pages, and only releases deploy it. To release, run the
**Release** workflow (`.github/workflows/release.yml`) from the Actions tab on `main`, with a
version such as `v0.1.0`. After checking the version, it runs the same jobs as CI
(`.github/workflows/ci.yml`), and stops there if any of them fails. Its `build` job then runs
`npm run build` and creates the GitHub Release and its tag, with the build attached as a zip. Its
`deploy` job then uploads that same build to the `parc-ferme` Pages project's production branch,
with the Wrangler locked in `.github/wrangler/`. If only the deploy fails, re-run that job. Pushes
to `main` and pull requests only run CI.

The workflow needs a repository secret, `CLOUDFLARE_API_TOKEN` (a Cloudflare API token with the
**Account › Cloudflare Pages › Edit** permission), and a repository variable,
`CLOUDFLARE_ACCOUNT_ID`. The first release creates the Pages project. `public/_headers` sets the
site's security headers, including its Content-Security-Policy. `public/404.html` makes a missing
file return a 404 instead of `index.html`, so a browser never keeps the wrong content for a file
that is still being deployed.

## Roadmap

See [ROADMAP.md](./ROADMAP.md).

## Disclaimer

Parc Fermé is an independent project. It is not affiliated with or endorsed by any racing series, governing body or team. The default data uses real names from the 2026 season; names and trademarks belong to their owners. Ratings are subjective estimates, not official data.

## License

Copyright (c) 2026 Diogo Vasconcelos

Released under the [GNU Affero General Public License, version 3 only](./LICENSE). You're free to use, modify, distribute and sell this software, but if you distribute a modified version, or let people use one over a network, you must offer them its source code under the same license.

The circuit outlines in `engine/data/circuitOutlines.json` are simplified from Tomislav Bacinger's circuit data, under the MIT License: see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
