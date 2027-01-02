# Glossary

The game's vocabulary. Code, comments and screens use these words with these meanings, and the
folder in brackets is the engine context that owns the term (see [ARCHITECTURE.md](ARCHITECTURE.md)).

## The game

- **Career**: one playthrough. The world it started from, the season being played and the
  completed seasons before it. `[career]`
- **Game state**: the career (none until the player picks a driver) plus the seed and state of
  its random numbers: what is saved and what the UI drives. `[career]`
- **Player**: the driver the person plays as, picked from the grid at the start. They follow the
  same market and retirement rules as every other driver. `[career]`
- **World**: the static data a season is built from: teams, drivers, circuits, seats, balance,
  points and names. It changes only between seasons. `[world]`
- **Seed data**: the world a new career starts from, in `engine/data/`, based on the 2026
  season. `[world]`
- **Balance**: every tuning knob of the game, in `balance.json`. Each context owns its section.
  `[world]`
- **Circuit outline**: a simplified top-down drawing of a circuit, its track and pit lane, for the
  live race view only. Outlines are kept out of the world, so they never become part of a save.
  `[world]`

## Racing

- **Circuit**: a track a race is held at. A calendar may visit one more than once. `[racing]`
- **Entry**: one car on the grid: a driver and their team. `[racing]`
- **Grid**: every entry in starting order, set by qualifying. Index 0 is pole. `[racing]`
- **Qualifying**: the one-lap session that sets the grid, decided by qualifying pace. `[racing]`
- **Qualifying failure** (**No time**): a car whose qualifying ended in a mechanical
  failure. It starts from the back and does not count in the teammate qualifying head-to-head.
  `[racing]`
- **Classified**: the cars that finished a race, in finishing order: by laps completed, then by race
  time, with any **penalty** still to be served added. It can differ from the order they crossed the
  line in. Cars level to the thousandth stay in the order they crossed it.
  `[racing]`
- **Lapped**: a car the leader is at least a whole lap ahead of. When the winner takes the flag,
  every other car finishes on the lap it is on, so a lapped car completes fewer laps. `[racing]`
- **Laps down**: how many laps a lapped car is behind the leader, or finished behind the winner. It
  shows as its gap, "+1 lap". `[racing]`
- **Blue flag**: shown to a car as another is about to lap it. The lapped car steps aside, and both
  lose a little time. Not while the safety car is out, nor under a red flag. `[racing]`
- **Meeting point**: how far round the lap a car reaches the one it laps, where the blue flag costs
  them time. Not to be confused with contact, which is a collision. `[racing]`
- **Lapping car**: the car going a lap ahead of a **lapped** one. It need not be the leader. `[racing]`
- **Unlapping**: a lapped car getting back past the car that lapped it. It stays behind unless it is
  quick enough to pass anywhere, or the other car stops or has an incident. A safety car unlaps every
  car, and so does a **race suspension**. `[racing]`
- **Retired from a race**: a car that did not finish (a DNF) and gets no position. Not to be
  confused with a driver retiring from the sport. `[racing]`
- **Points system**: the points each finishing position scores. `[racing]`
- **Standings**: drivers' and constructors' tables, by points. `[racing]`

## Race strategy

Terms for the race model of Milestone 4. The code takes them up as that milestone lands.

- **Lap**: one time round the circuit. A race is a fixed number of laps, set per circuit.
  `[racing]`
- **Sector**: one of the three parts of a lap. Its **timing points**, two to a sector, are where the
  live race reads each car's time. Both are worked out after the lap, and never change a result.
  A **pass** has its own time, when the two cars were at the spot or line where it happened.
  `[racing]`
- **Lap time**: how long a car takes for one lap, in seconds: its pace, its tyres and noise.
  Gaps between cars are the sums of their lap times. `[racing]`
- **Reference lap**: the quickest lap the tyre model can give at a circuit: the top pace on fresh
  softs with no noise. Every lap time there builds on it. `[racing]`
- **Tyre compound**: a kind of tyre. Soft, medium and hard are the dry ones, or **slicks**: softer
  ones are faster but wear sooner. **Intermediates** are for a wet track and **full wets** for a very
  wet one. Each one's pace, wear and drop-off is data in the ruleset. `[racing]`
- **Tyre age**: how many laps a set of tyres has done. `[racing]`
- **Tyre wear**: the lap time a set loses as it ages. Past its **cliff** it loses far more each
  lap (**drop-off**). How hard a circuit is on tyres is its **tyre stress**. A longer lap also
  wears them more, by the circuit's reference lap. `[racing]`
- **Stint**: the laps a car runs on one set of tyres, from the start, a pit stop or a change of
  tyres in a **race suspension** to the next one or the flag. A race is a sequence of stints. `[racing]`
- **Pit stop**: a car leaving the track to change tyres, which starts a new stint. It costs the
  circuit's **pit loss**, the time lost against staying out. A change of tyres in a **race
  suspension** is not one. `[racing]`
- **In-lap** and **out-lap**: the lap a car ends by stopping, through the pit lane, and the lap
  it starts there after the stop. For now the whole pit loss goes on the in-lap. The new tyres are
  cold on the out-lap, which costs it an **out-lap loss**.
  `[racing]`
- **Two-compound rule**: every car must use at least two different dry compounds, so each makes at
  least one stop, or changes tyres in a **race suspension**. A car that has raced on
  intermediates or full wets is exempt; the others are not, even if it rained. Part of the ruleset. `[racing]`
- **Wetness**: how wet the track is on a lap, from 0 (dry) to 1, the same all round the circuit and
  for every car. The track is **damp** above 0, **wet** from 0.25, where intermediates become quicker
  than slicks, and **very wet** from 0.65, where full wets become quicker than intermediates.
  `[racing]`
- **Shower**: a spell of rain in a race, with a start, which can be before the race, a length and a
  strength. The track soaks up to its strength in a few laps, and dries slowly after it. `[racing]`
- **Rain chance**: how likely rain is in a race at a circuit, on average. Each race draws its
  own chance around it. What the strategy screen shows before a race is the chance of rain still to
  come, given whether the track is wet already. `[racing]`
- **Forecast**: what every team knows of the weather from lap 1: when it rains and how wet the track
  gets on each lap. It is exact for now. Before the race teams only know how wet the track is and the
  chance of rain. `[racing]`
- **Weather stop**: a stop that changes to or from intermediates or full wets. Each team finds its best
  lap on the forecast, and misses it by up to a lap either way. `[racing]`
- **Weather call**: a lap the player's own team would box on for the weather. The live race slows down
  for the player to choose: box, for the team's tyre or another, or stay out. `[live-race]`
- **Wet start**: a race whose track is wet or damp as the cars line up. Nobody plans a stop before it,
  the player included: they pick only the tyre to start on. `[racing]`
- **Wet race**: a race with at least one lap on which intermediates were quicker than slicks. Only a
  label on the result: it changes no rule. `[racing]`
- **Disqualified** (DSQ): a car that takes the chequered flag against the pit rules, such as on
  one compound. It has no position and scores nothing, the cars behind it move up, and it is
  listed after the retired cars. It counts as a start, not a DNF. A car that broke down is
  retired, whatever compounds it used. `[racing]`
- **Strategy**: a car's plan for a race: its starting compound and its planned stops, each with
  a lap and a compound. A **one-stop** or **two-stop** strategy by its number of stops.
  `[racing]`
- **Team plan**: the strategy the player's car races when the player plans none: its own AI
  strategy, the plan the strategy screen offers first. `[racing]`
- **Pit window**: the laps in which a planned stop makes sense, before the tyres fall off their
  cliff. `[racing]`
- **Pit call**: the player's choice for one lap of the race they watch: box on it for a compound,
  or stay out. A race is recorded with its plan and its calls. `[racing]`
- **Call policy**: a fixed rule that stands in for a player's pit calls in the metrics, such as
  boxing a lap early when the car ahead is close. It sees only what the live race view shows.
  `[racing]`
- **Re-plan**: the team's new plan for the laps left after a pit call changes the plan: the best
  plan in the tyre model from the set the car is on, with up to two more stops. After the player
  stays out on a planned stop, it plans no stop before the tyres' cliff, or for a few laps on
  tyres already past it or with a damaged front wing, unless the pit rules need one sooner. It waits
  only two laps when the track is, or is about to be, too wet for the tyres. A blown tyre has it plan
  one for the next lap. `[racing]`
- **Pit entry cutoff**: the moment the player's car reaches the pit entry on screen. A pit call
  made before it is for the lap the car is on; one made after it, for the next lap. `[live-race]`
- **First pit entry**: the lap on which a car next reaches the pit entry once the safety car is
  called, and its team weighs a stop. Until then the player's call takes the team's place, and it
  can change nothing that happened before the safety car came out. `[racing]`
- **Undercut**: stopping before the car ahead to gain time on fresh tyres and come out ahead of
  it once it stops. **Overcut**: staying out longer to the same end. `[racing]`
- **Held up**: a car close behind the car ahead but not quick enough to pass it, so it ends the
  lap the **following gap** behind. To pass, a car must be quicker on the lap, judged on both
  cars' pace and tyres in clean air, without the lap's noise. `[racing]`
- **Pass chance**: how likely a car is to pass the car ahead on a lap. It grows smoothly with how
  much quicker the car is, through an even chance at the **even pass chance delta**, and a car that
  is no quicker has none. It also falls with the gap, to half at the **halving gap** and next to
  nothing at twice that. Older saves keep the **gap threshold** instead, with no chance beyond it,
  and the **pace delta**: a car quicker by more always passes. `[racing]`
- **Overtaking spot**: a place round a circuit where a car can try to pass, with a **strength**
  from 1 to 3 that sets how much of the lap's pass chance it holds. `[racing]`
- **Battle**: passing raced at the overtaking spots. A car makes a **move** on the one ahead,
  which passes it or is **denied**. A **tow** helps the chasing car, up to what it is worth at that
  spot, and it loses time in **dirty air**, less the further back it is. A car passed by a slower one gets a **fight-back** on it
  for a few laps. A car far quicker passes wherever it catches the other. On for new careers;
  careers saved before battles keep passing once a lap. `[racing]`
- **Contact**: a move that ends with the two cars touching, in place of the pass or the denial.
  Each may retire (a **crash**, unlike a **mechanical** failure) or lose time. The closer the two
  are on pace, the likelier it is. A career can turn it off. `[racing]`
- **Damage**: what contact can leave a car that carries on with, which makes its laps slower. It is
  a damaged **floor**, which lasts to the flag, a damaged **front wing**, which a stop can change
  for some extra time, or a **blown tyre**, gone with the next set of tyres. A **race suspension** puts
  the last two right for free. The team changes a wing only when the laps left win that time back, and boxes at once when that is the quicker plan.
  `[racing]`
- **At fault**: the driver blamed for a contact, either the one attacking or the one being passed. A
  contact that is nobody's fault is a **racing incident**. `[racing]`
- **Penalty**: time a driver at fault for contact must give up, more when the other car is out of the
  race. It is given as their car ends the lap of the contact, and none is when that car is out itself.
  A car serves all of its penalties at once, at its next stop, which takes that much longer, with the
  safety car out too, but not in a **race suspension**. Any not **served** by the flag are added to
  its race time there. Until then they are **pending**, and change nothing on track. The team brings the next stop forward when that costs
  little, but never adds one. `[racing]`
- **Place with penalties**: where a driver would be if every pending penalty, theirs and everyone
  else's, were added now. The pit wall gives it as an estimate, "Est. P6 with penalties", until every
  car is home. The live race keeps the order over the line to the end, so it can differ from the
  classification. `[live-race]`
- **Driver error**: a driver's own mistake at an overtaking spot, with no other car involved: it is a
  **wide moment**, which costs a little time, a **spin**, which costs more, or it retires the car.
  Likelier on tyres past their cliff (mostly the kinds that only cost time) and on a wet track, above
  all on the wrong tyre. A wide moment is the only incident that does not end a **fight-back**. The
  crashes switch turns it off too. `[racing]`
- **Safety car**: comes out after some crashes and mechanical failures, the moment they happen.
  Every car keeps to the **yellow flag pace**, so the gaps hold, and every team weighs a stop, which
  costs less, at its car's first pit entry; the player's calls come first. The safety car joins on
  the lap after the leader's first pit entry, and the cars then **queue** behind it, slower still,
  while those further back catch up. It stays out until the last car is in the queue. Nobody passes. In the live race it slows the playback to 1x for the player to choose. The
  **green flag** is racing starting again, as the leader crosses the line after its last lap.
  `[racing]`
- **Red flag**: stops the race after some crashes that retire a car, likelier when both cars are out.
  Never for a mechanical failure, nor with the leader on the last lap. A crash can also stop the race when the
  safety car has just come out for an earlier one on the same lap. From the
  crash every car keeps to the **yellow flag pace** and nobody passes. The race stops at the end of
  the lap the leader is on, when every car drives into the pit lane. In the live race it slows the
  playback to 1x, and nobody may box from then until the **restart**. `[racing]`
- **Race suspension**: the race standing still after a red flag, with the cars in the pit lane in
  the order they arrived. It adds no race time. Lapped cars get their laps back, and every car gets
  a new set of tyres for free. That is no pit stop: it costs no time and serves no penalty. In the
  live race the playback pauses once the last car is in, until the player goes on to the
  **restart menu**, and the other cars' new tyres show only from the restart. `[racing]`
- **Restart**: the standing start after a race suspension, in the order the cars arrived in the pit
  lane, for the laps still to run. After the restart menu the live race is paused with the cars on
  the grid, as at the start, until the player presses Play. `[racing]`
- **Restart plan**: what a team plans in a race suspension for the rest of the race: the tyre to
  restart on, always a new set, and the stops after it. Teams pick at random among plans close to
  the quickest, as before the race. The player makes their own in the restart menu, starting from
  their team's. `[racing]`
- **Restart menu**: the screen where the player picks their restart plan, in place of the live race
  while it is suspended. They open it with **Plan the restart** on the pit wall, or Play, once every
  car is in, and the race waits for them. Plans for it count the compounds already raced on
  for the two-compound rule. It does not open when the player's car is out, or on Sim to flag, which
  leave the plan to the team. `[live-race]`
- **Race state**: a race in progress: lap, gaps, each car's tyres and its strategy. It moves on
  only through race actions, so the same seed and actions always give the same race. `[racing]`
- **Race action**: a choice that changes a race state, such as choosing the starting compound or
  making a stop. A strategy is applied as race actions. `[racing]`
- **Race seed**: the seed a race weekend is run with, drawn from the career's random numbers
  (one draw a race) when the weekend starts. Qualifying, the AI strategies and the race take
  their randomness from it, in that order, so strategy choices never change later races.
  `[racing]`
- **Quick sim**: running a race to the flag at once, without playing it on screen, every car on its
  strategy. `[racing]`
- **Live race view**: the player's race played on screen on its **race clock**, at 1x (a second on
  screen is a second of the race) up to 32x. No decision stops the race but the one in the **restart
  menu**: the player makes every other while it runs. **Sim to flag** leaves it at once, running the
  rest of the race as a quick sim. `[racing]`

## Seasons

- **Season**: one year of racing: its calendar, entries, form, ratings and results so far.
  History is kept season by season. `[season]`
- **Calendar**: the circuits of a season, in race order. `[season]`
- **Round**: one race of the calendar, by its position in it. `[season]`
- **Form**: a seeded offset, in rating points, that each driver on the grid carries for a whole
  season. Cars have none. `[season]`
- **Season ratings**: the car ratings and paces a season is raced with, recorded when it starts,
  so past seasons keep their own. `[season]`

## Drivers

- **Race pace**: what a driver brings over a race distance. `[driver]`
- **Qualifying pace**: what a driver brings over one lap, on the same scale. `[driver]`
- **Overall pace**: the average of race and qualifying pace, where one number has to stand for
  the driver, as in retirement and the market. `[driver]`
- **Rating scale**: 0 to 99, decimals included, for paces and car ratings alike. `[shared]`
- **Ageing**: the change in a driver's paces each winter, by their age: growth while young, a
  plateau at their peak, then decline. `[driver]`
- **Prospect**: a driver who has never raced. Generated ones join the free-agent pool each
  winter. `[driver]`
- **Debut**: a driver's first season in the category. **Rookie**: a driver in their debut season.
  `[driver]`
- **Retirement**: a driver leaving the sport for good, after a season, for a reason: **age** (the
  roll after each season), **seatless** (too many winters in a row without a seat) or
  **voluntary** (the player choosing to). Retired drivers stay in the world for history.
  `[driver]`
- **Active driver**: a driver who has not retired, with a seat or without one. `[driver]`

## Teams

- **Car rating**: how fast a team's car is, on the rating scale. `[team]`
- **Reliability**: the chance that one of a team's cars finishes a race. Mechanical failures
  only. `[team]`
- **Failure balancing**: how teammates' mechanical failures are evened out. A driver who has had
  more of them than their teammate, over the last five seasons the two spent together at the team,
  is less likely to have the next one, and the teammate more likely. The five is a balance value.
  `[racing]`
- **Development**: the change in car ratings and reliability each winter. Within a regulation set
  every car closes part of its gap to the top (**catch-up**), so the field tightens. `[team]`
- **Failure rate**: the chance that a car has a mechanical failure in a race, one minus its
  reliability. New regulations draw each team's afresh. `[team]`
- **Regulation set**: the years between two regulation changes. **Regulation year**: the first
  season of a new set, when the order shuffles and the field spreads out again, in pace and in
  reliability. `[team]`

## The market

- **Winter** (**off-season**): the break between two seasons, when cars develop, drivers age or
  retire, and the market fills the grid. `[career]`
- **Market**: how teams fill their open seats each winter, best car first, from the free-agent
  pool. `[market]`
- **Seat**: a driver's place at a team for the next season, with the contract behind it. Seasons
  record only the entry. `[market]`
- **Contract**: how long a seat is a driver's, up to and including the season `contractUntil`.
  `[market]`
- **Free agent**: an active driver without a seat. The **free-agent pool** holds them, the
  prospects included. `[market]`
- **Rated pace**: the overall pace teams judge a candidate by, projected ahead along the ageing
  curve while the driver is still improving. `[market]`
- **Offer**: a team's proposal of a seat to the player, with its contract length. The player
  receives offers only when their contract ends or they have no seat. `[market]`
- **Sit out**: declining every offer, or getting none, and spending the season as a free agent.
  `[market]`
- **Transfer**: a driver moving to another team in a winter. `[market]`

## Stats

- **Head-to-head**: how two teammates compare: in races both finished, in qualifying sessions
  both set a time in, and in the standings of completed seasons. `[stats]`
- **Expected position**: where a driver or team would rank on pace alone, before noise and
  reliability. `[stats]`
- **Records**: the career's all-time leaders, counted over the simulated seasons only. `[stats]`
