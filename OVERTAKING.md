# How overtaking works

The terms in bold are also in the [glossary](GLOSSARY.md).

## The short version

Each lap is cut into stretches at the circuit's **overtaking spots**. At the end of each stretch,
every car looks at the car directly ahead of it and gets one of three outcomes:

1. **It passes.**
2. **It tries and is denied.**
3. **It does nothing**, and follows.

The chance of passing depends on two things: how much quicker the chasing car is, and how close it
is. A tow, a fight-back and dirty air bend those two. A try between two cars of similar pace can
also end in **contact**.

## A lap, step by step

1. **Breakdowns.** Cars that break down on this lap drop out.
2. **Pace.** Each car's lap is worked out from its car, driver, form on the day, tyres and a little
   randomness.
3. **Stretch by stretch.** The car drives to the next spot, losing time if it is in dirty air.
   Traffic is then settled from the front of the field to the back. A car passes at most one car at
   each spot, but a slow car can be passed by several.
4. **The run to the line.** Nobody can pass here, except a car far quicker than the one ahead.
5. **Pit stops.** A pitting car races normally up to the last spot, then leaves for the pits.

A car that does not pass can end a stretch no closer than about **0.35 s** behind the car ahead.
This is the **following gap**: it is what "held up" means. It varies by up to **0.1 s** either way,
drawn for each car on each lap, so a held-up car crosses the line 0.25 to 0.45 s behind.

## The chance of passing

> chance = chance from pace × share kept at this gap

### 1. Pace advantage

This is how much quicker a lap the chasing car is than the car ahead, on pace and tyres alone.
The lap's randomness is left out, so one lucky lap never earns a pass. A car that is not quicker
has no chance, unless a tow gives it one.

For a car right behind:

| Quicker by, per lap | Chance from pace |
| ------------------- | ---------------- |
| 0.10 s              | under 1%         |
| 0.27 s              | 6%               |
| 0.40 s              | 20%              |
| 0.60 s              | 50%              |
| 0.90 s              | 84%              |
| 1.20 s              | 96%              |
| 1.50 s or more      | 100%             |

Small advantages are worth very little, and the chance climbs steeply around 0.6 s.

### 2. Gap

The gap is measured at the start of the stretch. The share follows a bell curve:

| Gap to the car ahead | Share of the chance kept |
| -------------------- | ------------------------ |
| 0.35 s or less       | 100%                     |
| 0.6 s                | 90%                      |
| 0.8 s                | 72%                      |
| 1.0 s                | 50%                      |
| 1.2 s                | 31%                      |
| 1.5 s                | 11%                      |
| 2.0 s                | 1%                       |
| beyond about 2.7 s   | none                     |

There is no rule that a car must be within a set time to try. The cut at about 2.7 s is only a
shortcut: under 1 in 8000 of the chance is left there, and skipping it keeps races fast.

So a car 0.90 s a lap quicker has an 84% chance right behind, and about 42% from 1 s back.

### 3. Sharing it out between spots

The chance above is for a **whole lap**. Each spot holds part of it, according to its **strength**
from 1 to 3. A long straight with heavy braking (3) holds three times the share of a marginal
corner (1). Two cars that meet at every spot pass about as often as if the lap had a single
chance. The spots of every circuit are listed in `engine/data/overtakingSpots.json`.

## What helps and hinders

### Tow

The car ahead punches a hole in the air. It is worth up to **0.27 s** of advantage at a strength 3
spot, 0.18 s at strength 2 and 0.09 s at strength 1.

- A car **no quicker** adds the whole tow to its advantage. This is how two equal cars can swap
  places.
- A **quicker** car counts as at least the tow. If it is already quicker than that, the tow adds
  nothing.

### Fight-back

If a car is passed by a **slower** one, it gets **0.55 s** of extra advantage against that car,
for the rest of the lap and 3 more. It ends early once the place is retaken, or if the car boxes. A
stop ends it at the pit entry, so the car still fights back at every spot before that. This is why a
quicker car that loses a place usually gets it back soon.

### Dirty air

A following car loses lap time: up to **0.2 s a lap**, scaled by the same bell curve as the pass
chance. It loses all of it right behind, half at 1 s and almost nothing at 2 s.

In practice, a car less than 0.2 s a lap quicker cannot stay right behind, and drifts back. A car
quicker than that can stay close and keep attacking. Dirty air does not change the pass chance
directly, only through the gap.

## Moves

A **move** is an attempt, and it either passes or is **denied**.

- Every move costs **both** cars 0.1 s, so a long fight lets other cars close in.
- Cars close together are denied more often: right behind there is about one denied move for each
  pass, and fewer as the gap grows.
- A car that passes keeps its own time, so a pass never makes its lap quicker. The car it passed drops
  at least the following gap behind it.

### Contact

A move can end in contact, which takes the place of the pass or the denial. The chance depends
only on how far apart the two cars are on pace and tyres, whichever is the quicker. A tow and a
fight-back do not change it.

| Pace gap, per lap | Chance of contact per move |
| ----------------- | -------------------------- |
| none              | 10%                        |
| 0.10 s            | 7.9%                       |
| 0.25 s            | 5.2%                       |
| 0.50 s            | 2%                         |
| 0.70 s            | 0.5%                       |
| 0.90 s or more    | none                       |

A contact does one of three things:

| Outcome                                       | Share |
| --------------------------------------------- | ----- |
| One of the two cars retires, either as likely | 20%   |
| Both retire                                   | 5%    |
| Both carry on, each losing 2 to 10 s          | 75%   |

The more time it is, the less likely, so a car loses 4.7 s on average.

Neither car passes. A retired or delayed car holds nobody up, and it loses any fight-back it was
on. The player can turn crashes off for a career, and change that between races.

### Damage

A car that carries on from contact may be damaged, which makes it slower on every lap after. Each car
has its own chance, whether the other one retires or not, and in the other 25% it has no damage.

| Damage     | Chance | Costs, per lap                     | Put right by                          |
| ---------- | ------ | ---------------------------------- | ------------------------------------- |
| Floor      | 20%    | 0.2 to 0.5 s                       | nothing                               |
| Front wing | 50%    | 0.2 to 1 s                         | a stop 7.5 s longer than a normal one |
| Blown tyre | 5%     | 30% of the circuit's reference lap | any stop                              |

A race has about two damaged cars. Different kinds add up, and of two of the same kind the worse one
counts. It counts as pace, so a damaged car is easier to pass and less likely to touch a car it is now
much slower than. Behind the safety car it costs nothing.

- **At a stop**, the team changes a damaged wing only when the laps left win back more than the 7.5 s.
- **On the lap of the contact**, the team weighs boxing at once against staying out, by the tyre
  model, and takes the quicker. If a later stop is best, it plans that one instead.
- **The player can overrule the team** until the pit entry, when a stop on the lap would put any of the
  damage right. Staying out when the team would box has it plan the next stop for the next lap with a
  blown tyre, and no sooner than 5 laps later with a damaged wing.
- **With the safety car out**, damage counts in what a stop gains. The wing takes as long to change.

The live race says in the toast for the contact which part was damaged and how much time each car
lost there and then, and the pit wall has what the damage costs the player's car on every lap, what a
stop costs with a new wing and whether the next one changes it. All of it shows from the moment of
the contact.

### Penalties

A contact can be the attacking driver's fault, the other driver's, or nobody's, a racing incident.

| At fault                        | Share |
| ------------------------------- | ----- |
| The attacking driver            | 50%   |
| The defending driver            | 15%   |
| Nobody, it is a racing incident | 35%   |

The driver at fault gets a time penalty as their car ends that lap, on the last lap too. When that
car is out itself, there is none.

| The other car | Penalty |
| ------------- | ------- |
| Carries on    | 5 s     |
| Is out        | 10 s    |

That is about one penalty a season for each driver. About two in three are served at a stop, and those
added at the flag change the order in one race out of seven, though rarely the podium.

- **On track** a penalty still to be served changes nothing: gaps, passing and the safety car's queue
  never see it.
- **At its next stop** the car serves all of its penalties at once, on top of the stop and any new wing. With the safety
  car out the stop is cheaper but the penalty takes as long, though the queue then gives most of it back.
- **At the flag** what is left is added to the car's race time, so the classification, gaps and points
  can differ from the order over the line.
- **The team** brings its next stop forward, to the earliest lap that costs at most 2 s in the tyre
  model. It never adds one, and keeps its plan when the safety car came out on the same lap. A
  penalty also counts in what a stop with the safety car out gains.

The live race says so in a toast as a penalty is given, and marks the driver's row with the time still
to serve, "+5", until they have stopped. The pit wall has the place the player would have with every
penalty added, counts theirs in what a stop costs, and says which lap the next stop was planned for
before it was brought forward. The tower keeps the order on the road to the end; the race result adds
what was not served, and marks who it was added to.

### Driver errors

A driver can also make a mistake alone, at a spot, with no other car involved. It has nothing to do
with a move: every driver has the same chance, in traffic or in clean air.

| Error                             | Chance per driver, per race | On tyres past their cliff |
| --------------------------------- | --------------------------- | ------------------------- |
| Wide moment, losing a little time | 20%                         | 2.5 times as likely       |
| Spins and carries on, losing time | 5%                          | 2.5 times as likely       |
| Retires                           | 1.4%                        | 1.2 times as likely       |

A wide moment costs 0.5 to 5 s and a spin 2 to 10 s. As in contact, the more time it is, the less
likely, so they cost 2 s and 4.7 s on average. The car holds nobody up. A spin ends any fight-back it
was on, but a wide moment does not. The live race says in the toast for it how much time it cost.

A race has about 4.3 wide moments and one spin, and one retirement from an error every three or four
races. Turning crashes off for a career turns these off too.

A wet track makes errors likelier, on top of the tyres' age. From a wetness of 0.25, wide moments,
spins and retiring are each 3 times as likely. On the wrong tyre, slicks from 0.25 or intermediates
from 0.65, all three double again. A wet race has about 9 wide moments and two or three spins, and a
retirement from an error in more than every other race.

### Passing anywhere

A car at least **2.5 s a lap** quicker goes past as soon as it catches the car ahead, even between
spots. It cannot be denied, risks no contact and loses no time. Today's cars are rarely, if ever, that far apart.

### Blue flags

A car about to be lapped steps aside where the other reaches it, the **meeting point**, and both can
lose a little time: 0.4 to 0.6 s for the lapped car and 0 to 0.1 s for the other. This is not a move: it has no
roll and no risk of contact. A career whose balance has the lapped car lose nothing has no blue flags.

- The two cars are on different laps of the race, so the meeting point is worked out in advance from
  the laps both are about to run in clean air. A car within a second behind at the end of the lap
  counts as having got there.
- Each loss varies by up to `lossVariationInSeconds` either way, but is never below 0. The lapping car's
  is 0 before that, so about half the time it loses nothing.
- A lapped car then stays behind the one that lapped it. It goes back past only if it is at least
  2.5 s a lap quicker, as in passing anywhere, or if the other stops or has an incident.
- A car lets another by once. If it gets back at least 3 s in front, it can be lapped again.
- There are none while the safety car is out, which gives lapped cars their laps back.

## The pass chance column

With Debug on, the live race shows each car's chance of passing the car in the row above over a
**whole lap**, from the gap the interval column shows. It includes the tow and any fight-back.

It changes whenever the interval or the car above does: at each timing point and at each overtake.
The car above may be a lap ahead or behind, or on its way into the pits. A car passed by a slower
one shows its fight-back straight away.

It is an estimate: the race itself judges a pass from the gap at the start of the stretch to each
spot, and dirty air, stops and retirements can change what happens.

## Changing it

| What                               | Where                              | Reaches             |
| ---------------------------------- | ---------------------------------- | ------------------- |
| Balance values (the figures above) | `engine/data/balance.json`         | new careers only    |
| Spots                              | `engine/data/overtakingSpots.json` | every battle career |
| Lap noise and following gap noise  | `engine/racing/raceNoise.ts`       | every career        |
| Curve shapes, rules                | `engine/racing/`                   | every career        |

The main files are `traffic.ts` (chances), `battles.ts` (a lap of battles), `blueFlags.ts`,
`contact.ts`, `damage.ts`, `penalties.ts` and `errors.ts`. After a change,
check the results against the targets with `npm run simulate -- --race-outcomes` and
`--strategy-metrics`.

The balance values are `evenPassChanceDeltaInSeconds` (0.6), `certainPassAdvantageInSeconds`
(1.5), `halfPassChanceGapInSeconds` (1), `followingGapInSeconds` (0.35), and under `battles`:
`towInSeconds` (0.27), `dirtyAirInSecondsPerLap` (0.2), `fightLossInSeconds` (0.1),
`deniedMovesPerPass` (1), `passAnywhereAdvantageInSeconds` (2.5) and `fightBack` (0.55 s, 3 laps).
Contact has its own under `crashes`: `contactChanceAtEqualPace` (0.1), `noContactPaceGapInSeconds`
(0.9), `oneRetiresShare` (0.2), `bothRetireShare` (0.05) and 2 to 10 s of lost time. Damage has its
own under `damage`: `permanentChance` (0.2), `frontWingChance` (0.5), `blownTyreChance` (0.05), the
range of loss of the first two, `frontWingChangeInSeconds` (7.5) and `blownTyreLapMultiplier` (1.3).
Penalties have theirs under `penalties`: `attackerAtFaultShare` (0.5) and `defenderAtFaultShare` (0.15), the
rest being racing incidents, `contactPenaltyInSeconds` (5), `retiringContactPenaltyInSeconds` (10) and
`earlierStopWindowInSeconds` (2). Driver errors have theirs under `errors`: `wideMomentChancePerRace` (0.2), `spinChancePerRace` (0.05),
`retirementChancePerRace` (0.014), `pastCliffTimeLossMultiplier` (2.5), `pastCliffRetirementMultiplier`
(1.2), `wetTimeLossMultiplier` (3), `wetRetirementMultiplier` (3), `wrongTyreMultiplier` (2),
`wideMomentLostTime` (0.5 to 5 s) and `spinLostTime` (2 to 10 s). Blue flags have theirs under
`blueFlags`: `lappedCarLossInSeconds` (0.5; 0 turns them off), `lappingCarLossInSeconds` (0) and
`lossVariationInSeconds` (0.1).

The safety car closes the field up, so it sets how much passing follows a restart. Its values are under
`safetyCar`: `chanceAfterCrash` (0.5), `chanceAfterMechanicalFailure` (0.1), a stay of 3 to 5 laps,
or more until the queue has closed, `yellowLapMultiplier` (1.3), `queueLapMultiplier` (1.8),
`catchUpLapMultiplier` (1.1), `queueGapInSeconds` (0.5, up to 0.1 s
either way for each car), `pitLossShare` (0.65) and a gain of 3 to 18 s
for a team to box. A stop that
changes tyres for the weather needs -4 to 4 s, counted after what the stop costs: the team weighs
boxing now, while it is cheap, against boxing once racing starts again, so it may take slicks on a track
that is still a little too wet for them. Below 0 it boxes at a small loss by the tyre model, a gamble
on the places it gains.
