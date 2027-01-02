import { describe, expect, it } from 'vitest';
import type { Season } from '../season';
import { floatAtDraw } from '../shared';
import { fakeBalance } from '../testing/fakeWorld';
import type { RaceBalance } from './balance';
import {
  firstLapChangedBy,
  isOnChosenStops,
  playRace,
  playerRaceOf,
  raceWithPlayerStops,
  runRace,
  stopsAfterCall,
  withCall,
  withWeatherPlan,
  type PlayerRace,
  type RaceCall,
  type RestartChoice,
} from './playerRace';
import { createRace } from './createRace';
import { raceResultOf } from './raceResult';
import { runToFlag, stepLap } from './raceState';
import type { CarState, Circuit, Entry, RaceState, Strategy, TyreCompound } from './schema';
import { LAPS_TO_WAIT_AFTER_STAYING_OUT, stopsAfterStayingOut } from './strategy/stayingOut';
import { replanStops } from './strategy/strategyOptions';
import { lastLapBeforeCliff } from './strategy/tyres';

/* A noisy race with breakdowns, so traffic, stops and failures all play their part. */
const balance: RaceBalance = fakeBalance;
const circuit: Circuit = {
  id: 'test-ring',
  name: 'Test Ring',
  country: 'Nowhere',
  laps: 40,
  pitLossInSeconds: 21,
  tyreStress: 4,
  rainChance: 0,
};
const CAR_COUNT = 10;
const PLAYER = 'e';

const grid: Entry[] = Array.from({ length: CAR_COUNT }, (_, i) => {
  const id = String.fromCharCode(97 + i);
  return { driverId: id, teamId: `team-${id}` };
});
const ratings: Season['ratings'] = {
  cars: Object.fromEntries(
    grid.map(({ teamId }, i) => [teamId, { carRating: 84 - i * 0.6, reliability: 0.85 }]),
  ),
  race: Object.fromEntries(grid.map(({ driverId }, i) => [driverId, 82 - i * 0.4])),
  qualifying: Object.fromEntries(grid.map(({ driverId }) => [driverId, 80])),
  freeAgents: {},
};
const aiPlan = (i: number): Strategy =>
  i % 2 === 0
    ? { startingCompound: 'medium', stops: [{ lap: 18 + (i % 3), compound: 'hard' }] }
    : {
        startingCompound: 'soft',
        stops: [
          { lap: 11 + (i % 3), compound: 'medium' },
          { lap: 26 + (i % 2), compound: 'medium' },
        ],
      };
const playerPlan: Strategy = {
  startingCompound: 'soft',
  stops: [
    { lap: 12, compound: 'medium' },
    { lap: 27, compound: 'hard' },
  ],
};

const raceOn = (seed: number, plan: Strategy = playerPlan): RaceState =>
  createRace({
    seed,
    circuit,
    grid,
    strategies: Object.fromEntries(
      grid.map(({ driverId }, i) => [driverId, driverId === PLAYER ? plan : aiPlan(i)]),
    ),
    balance,
    form: { drivers: {} },
    ratings,
  });

const SEEDS = Array.from({ length: 25 }, (_, i) => 1000 + i * 7919);
const CHOICES: readonly (TyreCompound | null)[] = ['soft', 'medium', 'hard', null];

/* A few calls a player might make, drawn from the seed: on about one lap in six, any choice. */
const callsFor = (seed: number): RaceCall[] =>
  Array.from({ length: circuit.laps - 2 }, (_, i) => i + 2).flatMap((lap) => {
    if (floatAtDraw(seed ^ 0x5bd1e995, lap) > 1 / 6) return [];
    const boxFor = CHOICES[Math.floor(floatAtDraw(seed ^ 0x2545f491, lap) * CHOICES.length)];
    return boxFor === undefined ? [] : [{ lap, boxFor, safetyCarCalledOnLap: null }];
  });

/* What a finished race records, and how each car got there. */
const outcomeOf = (race: RaceState) => ({
  result: raceResultOf(race, [], balance),
  cars: race.cars.map(({ entry, raceTimeInSeconds, stopsMade, retiredOnLap }) => ({
    driverId: entry.driverId,
    raceTimeInSeconds,
    stopsMade,
    retiredOnLap,
  })),
});

const playerOf = (race: RaceState): CarState => {
  const car = race.cars.find(({ entry }) => entry.driverId === PLAYER);
  if (!car) throw new Error('No player car');
  return car;
};

describe('a race with pit calls', () => {
  it('gives the race its plan gives with no calls', () => {
    for (const seed of SEEDS) {
      const planned = runToFlag(raceOn(seed), balance);
      expect(outcomeOf(runRace(playerRaceOf(raceOn(seed), PLAYER), balance, []))).toEqual(
        outcomeOf(planned),
      );
    }
  });

  it('gives the same race as the stops the calls leave, planned whole before the start', () => {
    let racesTheCallsChanged = 0;
    for (const seed of SEEDS) {
      const atFlag = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, callsFor(seed));
      const player = playerOf(atFlag);
      /*
       * The plan put straight on the car, not through createRace: the calls may break the pit
       * rules, which a plan made before the start may not.
       */
      const start = playerRaceOf(raceOn(seed), PLAYER);
      const plannedWhole = raceWithPlayerStops({ ...start, playerStops: player.stopsMade });
      expect(outcomeOf(atFlag)).toEqual(outcomeOf(runToFlag(plannedWhole, balance)));
      const onThePlan = runToFlag(raceOn(seed), balance);
      if (playerOf(onThePlan).raceTimeInSeconds !== player.raceTimeInSeconds) {
        racesTheCallsChanged += 1;
      }
    }
    /* The calls drawn above must change most races, or this test would prove nothing. */
    expect(racesTheCallsChanged).toBeGreaterThan(SEEDS.length / 2);
  });

  it('gives the same race every time for the same seed, plan and calls', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const once = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, callsFor(seed));
      const again = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, callsFor(seed));
      expect(again).toEqual(once);
    }
  });

  it("never changes any car's luck: race pace and breakdowns stay as the plan gives them", () => {
    const luckOf = (race: RaceState) =>
      [...race.cars]
        .sort((a, b) => a.gridSlot - b.gridSlot)
        .map(({ racePace, retiredOnLap }) => ({ racePace, retiredOnLap }));
    for (const seed of SEEDS) {
      const planned = runToFlag(raceOn(seed), balance);
      const called = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, callsFor(seed));
      expect(luckOf(called)).toEqual(luckOf(planned));
    }
  });

  it('leaves every car that finished a lap before the player started it as it was', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      for (const playerRace of playRace(playerRaceOf(raceOn(seed), PLAYER), balance, [])) {
        const { race } = playerRace;
        const lap = race.lapsCompleted + 1;
        const player = playerOf(race);
        if (lap >= circuit.laps || player.retiredOnLap !== null) continue;
        const after = (boxFor: TyreCompound | null) => {
          const playerStops = stopsAfterCall(
            playerRace,
            { lap, boxFor, safetyCarCalledOnLap: null },
            balance,
          );
          return playRace({ ...playerRace, playerStops }, balance, []).at(0)?.race;
        };
        const [first, ...others] = CHOICES.map(after);
        for (const car of first?.cars ?? []) {
          if (car.retiredOnLap !== null || car.raceTimeInSeconds > player.raceTimeInSeconds)
            continue;
          for (const other of others) {
            const same = other?.cars.find(({ entry }) => entry.driverId === car.entry.driverId);
            expect(same?.raceTimeInSeconds).toBe(car.raceTimeInSeconds);
          }
        }
      }
    }
  });

  it('plays each lap from the grid, showing the stops still planned', () => {
    const start = playerRaceOf(raceOn(SEEDS[0] ?? 1), PLAYER);
    const laps = playRace(start, balance, []);
    expect(laps).toHaveLength(circuit.laps);
    expect(playerOf(start.race).plannedStops).toEqual([]);
    expect(playerOf(raceWithPlayerStops(start)).plannedStops).toEqual(playerPlan.stops);
  });

  it('starts from a race already under way, leaving out the calls for laps already run', () => {
    const start = playerRaceOf(raceOn(SEEDS[1] ?? 1), PLAYER);
    const calls: RaceCall[] = [
      { lap: 5, boxFor: 'hard', safetyCarCalledOnLap: null },
      { lap: 20, boxFor: null, safetyCarCalledOnLap: null },
    ];
    const whole = playRace(start, balance, calls);
    const atLapTen = whole[9];
    if (!atLapTen) throw new Error('The race runs 40 laps');
    expect(playRace(atLapTen, balance, calls)).toEqual(whole.slice(10));
  });

  it('refuses calls out of lap order, two for one lap, or a stop on the last lap', () => {
    const start = playerRaceOf(raceOn(SEEDS[0] ?? 1), PLAYER);
    const twice: RaceCall[] = [
      { lap: 5, boxFor: 'hard', safetyCarCalledOnLap: null },
      { lap: 5, boxFor: null, safetyCarCalledOnLap: null },
    ];
    expect(() => playRace(start, balance, twice)).toThrow(RangeError);
    const backwards: RaceCall[] = [
      { lap: 9, boxFor: 'hard', safetyCarCalledOnLap: null },
      { lap: 5, boxFor: 'hard', safetyCarCalledOnLap: null },
    ];
    expect(() => playRace(start, balance, backwards)).toThrow(RangeError);
    expect(() =>
      playRace(start, balance, [{ lap: 40, boxFor: 'hard', safetyCarCalledOnLap: null }]),
    ).toThrow(RangeError);
  });
});

describe('stopsAfterCall', () => {
  /* The player's car after `lapsCompleted` laps on its starting softs, with the plan's stops. */
  const playerRaceAt = (lapsCompleted: number): PlayerRace => {
    let race = raceOn(SEEDS[2] ?? 1);
    let playerRace = playerRaceOf(race, PLAYER);
    while (race.lapsCompleted < lapsCompleted) {
      race = stepLap(playerRace.race, balance);
      playerRace = { ...playerRace, race };
    }
    return playerRace;
  };

  it('changes nothing for a call that keeps to the plan', () => {
    const beforeStop = playerRaceAt(11);
    expect(
      stopsAfterCall(
        beforeStop,
        { lap: 12, boxFor: 'medium', safetyCarCalledOnLap: null },
        balance,
      ),
    ).toBe(beforeStop.playerStops);
    const anotherLap = playerRaceAt(5);
    expect(
      stopsAfterCall(anotherLap, { lap: 6, boxFor: null, safetyCarCalledOnLap: null }, balance),
    ).toBe(anotherLap.playerStops);
  });

  it('boxes on the lap for the compound called, the team re-planning every lap after it', () => {
    const playerRace = playerRaceAt(5);
    expect(
      stopsAfterCall(playerRace, { lap: 6, boxFor: 'hard', safetyCarCalledOnLap: null }, balance),
    ).toEqual([
      { lap: 6, compound: 'hard' },
      ...replanStops({ compound: 'hard', tyreAge: 0 }, 7, ['soft', 'hard'], circuit, balance),
    ]);
  });

  it('drops a planned stop when staying out, the team waiting for the tyres’ cliff', () => {
    const playerRace = playerRaceAt(11);
    const car = playerOf(playerRace.race);
    const cliffLap = lastLapBeforeCliff(car, 11, circuit, balance.tyres) ?? 0;
    /* The softs reach their cliff later than the next lap, so the team waits until then. */
    expect(cliffLap).toBeGreaterThan(13);
    const stops = stopsAfterCall(
      playerRace,
      { lap: 12, boxFor: null, safetyCarCalledOnLap: null },
      balance,
    );

    expect(stops).toEqual(
      replanStops({ compound: 'soft', tyreAge: car.tyreAge + 1 }, 13, ['soft'], circuit, balance, {
        earliestStopLap: cliffLap,
      }),
    );
    expect(stops[0]?.lap).toBeGreaterThanOrEqual(cliffLap);
  });

  it('waits a few laps after staying out on tyres already past their cliff', () => {
    const playerRace = stayingOutUntilPastTheCliff();
    const { lapsCompleted } = playerRace.race;
    const car = playerOf(playerRace.race);
    const call = { lap: lapsCompleted + 1, boxFor: null, safetyCarCalledOnLap: null };
    const stops = stopsAfterCall(playerRace, call, balance);

    expect(stops[0]?.lap).toBeGreaterThanOrEqual(call.lap + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    expect(stops).toEqual(
      replanStops(
        { compound: 'soft', tyreAge: car.tyreAge + 1 },
        call.lap + 1,
        ['soft'],
        circuit,
        balance,
        { earliestStopLap: call.lap + LAPS_TO_WAIT_AFTER_STAYING_OUT },
      ),
    );
  });

  it('counts the damage the car has when it stays out', () => {
    const playerRace = playerRaceAt(11);
    const damage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 20,
    };
    const cars = playerRace.race.cars.map((car) =>
      car.entry.driverId === PLAYER ? { ...car, damage } : car,
    );
    const damaged = { ...playerRace, race: { ...playerRace.race, cars } };
    const call = { lap: 12, boxFor: null, safetyCarCalledOnLap: null };
    const stops = stopsAfterCall(damaged, call, balance);

    expect(stops).toEqual(
      stopsAfterStayingOut(
        {
          circuit,
          lap: 12,
          car: playerOf(damaged.race),
          damage,
          forecast: damaged.race.weather,
        },
        balance,
      ),
    );
    expect(stops[0]?.lap).toBe(13);
  });

  it('asks again no sooner than the wait: staying out once moves the stop past the next lap', () => {
    for (const seed of SEEDS) {
      let race = raceOn(seed);
      let playerRace = playerRaceOf(race, PLAYER);
      while (race.lapsCompleted < 11) {
        race = stepLap(playerRace.race, balance);
        playerRace = { ...playerRace, race };
      }
      if (playerOf(race).retiredOnLap !== null) continue;
      const stops = stopsAfterCall(
        playerRace,
        { lap: 12, boxFor: null, safetyCarCalledOnLap: null },
        balance,
      );
      expect(stops[0]?.lap ?? Infinity).toBeGreaterThan(13);
    }
  });

  /*
   * The player's race once its car is past the softs' cliff, having stayed out on every lap, with
   * a stop planned on the next lap.
   */
  function stayingOutUntilPastTheCliff(): PlayerRace {
    let playerRace = playerRaceAt(0);
    for (;;) {
      const { race } = playerRace;
      const car = playerOf(race);
      const cliffLap = lastLapBeforeCliff(car, race.lapsCompleted, circuit, balance.tyres) ?? 0;
      if (cliffLap <= race.lapsCompleted + 1) {
        /* A stop planned on the next lap, for the player to stay out on. */
        return {
          ...playerRace,
          playerStops: [{ lap: race.lapsCompleted + 1, compound: 'medium' }],
        };
      }
      const next = stepLap(race, balance);
      playerRace = { ...playerRace, race: next, playerStops: [] };
    }
  }

  it('refuses a call for any lap but the next', () => {
    expect(() =>
      stopsAfterCall(
        playerRaceAt(5),
        { lap: 8, boxFor: 'hard', safetyCarCalledOnLap: null },
        balance,
      ),
    ).toThrow(RangeError);
  });
});

describe('with rain on the way', () => {
  /* Wet enough for intermediates from lap 15 to lap 28, on a dry start. */
  const wetnessByLap = Array.from({ length: circuit.laps }, (_, index) =>
    index + 1 >= 15 && index + 1 <= 28 ? 0.45 : 0,
  );
  const rainyRace = (seed: number, wetness = wetnessByLap) =>
    playerRaceOf({ ...raceOn(seed), weather: { showers: [], wetnessByLap: wetness } }, PLAYER);
  const stay = (lap: number): RaceCall => ({ lap, boxFor: null, safetyCarCalledOnLap: null });
  const box = (lap: number, boxFor: TyreCompound): RaceCall => ({ ...stay(lap), boxFor });
  const racesFrom = (start: PlayerRace, calls: readonly RaceCall[]) => [
    start,
    ...playRace(start, balance, calls),
  ];

  it('has the stops the team makes before the lap it plans them on, and leaves the rest as they are', () => {
    let onNewTyres = 0;
    for (const seed of SEEDS) {
      const races = racesFrom(rainyRace(seed), []);
      for (const [lapsCompleted, before] of races.slice(0, -1).entries()) {
        const planned = withWeatherPlan(before, balance, []);
        expect(planned.race).toBe(before.race);
        const car = playerOf(before.race);
        if (car.tyreAge > 0 || car.retiredOnLap !== null) {
          expect(planned.playerStops).toBe(before.playerStops);
          continue;
        }
        onNewTyres++;
        const after = races[lapsCompleted + 1];
        const next = after && playerOf(after.race);
        /* A breakdown or damage on the lap itself may change the plan again. */
        if (!after || next?.retiredOnLap !== null || next.damage !== null) continue;
        const stopsOnLap = next.stopsMade.filter(({ lap }) => lap === lapsCompleted + 1);
        expect(planned.playerStops).toEqual([...stopsOnLap, ...after.playerStops]);
      }
    }
    expect(onNewTyres).toBeGreaterThan(SEEDS.length);
  });

  it('keeps the plan in the dry, and after the flag', () => {
    const inTheDry = playerRaceOf(raceOn(SEEDS[0] ?? 1), PLAYER);
    expect(withWeatherPlan(inTheDry, balance, []).playerStops).toBe(inTheDry.playerStops);
    const atFlag = racesFrom(rainyRace(SEEDS[0] ?? 1), []).at(-1);
    expect(atFlag && withWeatherPlan(atFlag, balance, [])).toEqual(atFlag);
  });

  it('gives the same race for a call that keeps to the plan on a lap the team plans it on', () => {
    for (const seed of SEEDS) {
      const start = rainyRace(seed);
      const plain = racesFrom(start, []).at(-1);
      /* On lap 1 the team plans for the rain and stays out, so staying out changes nothing. */
      expect(withWeatherPlan(start, balance, []).playerStops[0]?.lap).toBeGreaterThan(1);

      expect(racesFrom(start, [stay(1)]).at(-1)?.race).toEqual(plain?.race);
    }
  });

  it('shows after a call to box the plan the team then makes on the new tyres', () => {
    for (const seed of SEEDS) {
      const start = withWeatherPlan(rainyRace(seed), balance, []);
      const called = stopsAfterCall(start, box(1, 'medium'), balance);
      const [, after] = racesFrom(start, [box(1, 'medium')]);
      if (!after || playerOf(after.race).retiredOnLap !== null) continue;

      expect(called).toEqual([
        { lap: 1, compound: 'medium' },
        ...withWeatherPlan(after, balance, []).playerStops,
      ]);
    }
  });

  it('asks again two laps after staying out of a stop for the rain, and five as it dries', () => {
    const asksAgainAfter = (isWetter: boolean) =>
      SEEDS.flatMap((seed) => {
        const start = rainyRace(seed);
        const stop = racesFrom(start, [])
          .at(-1)
          ?.race.cars.find(({ entry }) => entry.driverId === PLAYER)
          ?.stopsMade.find(
            ({ lap, compound }) => lap > 8 && (compound === 'intermediate') === isWetter,
          );
        if (!stop) return [];
        const before = racesFrom(start, [])[stop.lap - 1];
        const next = before && stopsAfterCall(before, stay(stop.lap), balance)[0];
        return next ? [next.lap - stop.lap] : [];
      });

    expect(Math.min(...asksAgainAfter(true))).toBe(2);
    expect(Math.min(...asksAgainAfter(false))).toBe(5);
  });

  it('may box for any tyre, and gives the same race from the start or from any lap before', () => {
    const start = SEEDS.map((seed) => rainyRace(seed)).find((race) => {
      const atFlag = racesFrom(race, []).at(-1);
      return atFlag && playerOf(atFlag.race).retiredOnLap === null;
    });
    if (!start) throw new Error('No race the player finishes');
    for (const compound of ['soft', 'medium', 'hard', 'intermediate', 'wet'] as const) {
      const calls = [box(16, compound), stay(20)];
      const races = racesFrom(start, calls);
      const atFlag = races.at(-1);
      const before = racesFrom(start, [])[10];
      if (!atFlag || !before) throw new Error('The race has every lap');

      expect(playerOf(atFlag.race).stopsMade).toContainEqual({ lap: 16, compound });
      expect(racesFrom(before, calls).at(-1)?.race).toEqual(atFlag.race);
    }
  });
});

describe('the two-compound rule at the flag', () => {
  /* The player stays out on every lap a stop could be made: the car ends on the set it started on. */
  const stayingOutEveryLap: RaceCall[] = Array.from({ length: circuit.laps - 1 }, (_, i) => ({
    lap: i + 1,
    boxFor: null,
    safetyCarCalledOnLap: null,
  }));

  it('disqualifies no car in a race with no calls: the result is the one a one-compound rule gives', () => {
    const oneCompound = { ...balance, pitRules: { minimumDryCompounds: 1 } };
    for (const seed of SEEDS) {
      for (const atFlag of [
        runToFlag(raceOn(seed), balance),
        runRace(playerRaceOf(raceOn(seed), PLAYER), balance, []),
      ]) {
        const result = raceResultOf(atFlag, [], balance);
        expect(result).not.toHaveProperty('disqualified');
        expect(result).toEqual(raceResultOf(atFlag, [], oneCompound));
      }
    }
  });

  it('disqualifies the player who never stops, unless the car broke down first', () => {
    let disqualifications = 0;
    for (const seed of SEEDS) {
      const atFlag = runRace(playerRaceOf(raceOn(seed), PLAYER), balance, stayingOutEveryLap);
      const player = playerOf(atFlag);
      const result = raceResultOf(atFlag, [], balance);

      expect(player.stopsMade).toEqual([]);
      expect(result.classified).not.toContainEqual(player.entry);
      if (player.retiredOnLap === null) {
        expect(result.disqualified).toEqual([player.entry]);
        disqualifications += 1;
      } else {
        expect(result.retired).toContainEqual(player.entry);
        expect(result).not.toHaveProperty('disqualified');
      }
    }
    /* Most of these races must see the player at the flag, or this test would prove little. */
    expect(disqualifications).toBeGreaterThan(SEEDS.length / 2);
  });
});

describe('a race with a safety car', () => {
  /* A real circuit's spots, crashes in most races, and a team that always finds a stop worth it. */
  const albertPark: Circuit = { ...circuit, id: 'albert-park' };
  const boxing: RaceBalance = {
    ...balance,
    overtaking: {
      ...balance.overtaking,
      battles: {
        towInSeconds: 0.2,
        dirtyAirInSecondsPerLap: 0,
        fightLossInSeconds: 0,
        deniedMovesPerPass: 1,
      },
    },
    errors: { ...balance.errors, retirementChancePerRace: 0.2 },
    safetyCar: {
      ...balance.safetyCar,
      chanceAfterCrash: 1,
      leastGainToBoxInSeconds: -1000,
      mostGainToBoxInSeconds: -1000,
    },
  };
  const startOf = (seed: number) =>
    createRace({
      seed,
      circuit: albertPark,
      grid,
      strategies: Object.fromEntries(
        grid.map(({ driverId }, i) => [driverId, driverId === PLAYER ? playerPlan : aiPlan(i)]),
      ),
      balance: boxing,
      form: { drivers: {} },
      ratings,
    });
  /*
   * The stops the player's team made because of a safety car, on the lap it was called and on a later
   * one, with their race up to there.
   */
  const teamStops = Array.from({ length: 150 }, (_, seed) => seed).flatMap((seed) => {
    const laps = playRace(playerRaceOf(startOf(seed), PLAYER), boxing, []);
    const called = laps.find(
      ({ race }) => race.safetyCar?.calledOnLap === race.lapsCompleted,
    )?.race;
    const lap = called?.safetyCar?.firstPitEntryLaps[PLAYER];
    if (!called?.safetyCar || lap === undefined) return [];
    const isPlanned = playerPlan.stops.some((stop) => stop.lap === lap);
    const hasStopped = laps[lap - 1]?.race.cars.some(
      ({ entry, stopsMade }) =>
        entry.driverId === PLAYER && stopsMade.some((stop) => stop.lap === lap),
    );
    return hasStopped && !isPlanned ? [{ seed, lap, safetyCar: called.safetyCar }] : [];
  });
  const callFor = (
    { lap, safetyCar }: (typeof teamStops)[number],
    boxFor: RaceCall['boxFor'],
  ): RaceCall => ({ lap, boxFor, safetyCarCalledOnLap: safetyCar.calledOnLap });

  it("gives the quick sim's race with no calls: the team makes the player's stops in both", () => {
    for (const seed of SEEDS) {
      const start = startOf(seed);
      const watched = runRace(playerRaceOf(start, PLAYER), boxing, []);

      expect(outcomeOf(watched)).toEqual(outcomeOf(runToFlag(start, boxing)));
    }
    expect(teamStops.length).toBeGreaterThan(0);
  });

  it('has stops to overrule on the lap of the call, and on a later one', () => {
    const isLater = teamStops.map(({ lap, safetyCar }) => lap > safetyCar.calledOnLap);

    expect(new Set(isLater)).toEqual(new Set([false, true]));
  });

  it('keeps the plan of a player who stays out when the team would box', () => {
    for (const teamStop of teamStops) {
      const { seed, lap } = teamStop;
      const calls = [callFor(teamStop, null)];
      const after = playRace(playerRaceOf(startOf(seed), PLAYER), boxing, calls)[lap - 1];

      expect(after && playerOf(after.race).stopsMade.some((stop) => stop.lap === lap)).toBe(false);
      expect(after?.playerStops).toEqual(playerPlan.stops.filter((stop) => stop.lap > lap));
    }
  });

  it("keeps the plan for a usual call to stay out, made before the team's answer shows", () => {
    const later = teamStops.filter(({ lap, safetyCar }) => lap > safetyCar.calledOnLap);
    expect(later.length).toBeGreaterThan(0);
    for (const { seed, lap } of later) {
      const planned = playerPlan.stops.filter((stop) => stop.lap >= lap);
      const start = playerRaceOf(startOf(seed), PLAYER);
      const before = playRace(start, boxing, [])[lap - 2];
      const usual: RaceCall = { lap, boxFor: null, safetyCarCalledOnLap: null };

      expect(before?.playerStops[0]?.lap).toBe(lap);
      expect(before && playerOf(before.race).stopsBeforeSafetyCar).toEqual(planned);
      expect(before && stopsAfterCall(before, usual, boxing)).toEqual(planned);
      expect(playRace(start, boxing, [usual])[lap - 1]?.playerStops).toEqual(planned);
    }
  });

  it('boxes the player for another compound than the team would', () => {
    for (const teamStop of teamStops) {
      const { seed, lap } = teamStop;
      const calls = [callFor(teamStop, 'soft')];
      const race = playRace(playerRaceOf(startOf(seed), PLAYER), boxing, calls)[lap - 1]?.race;

      expect(race && playerOf(race).stopsMade.at(-1)).toEqual({ lap, compound: 'soft' });
    }
  });

  it('brings the safety car out just the same whatever the player then calls', () => {
    for (const teamStop of teamStops) {
      const { seed, safetyCar } = teamStop;
      for (const boxFor of CHOICES) {
        const calls = [callFor(teamStop, boxFor)];
        const laps = playRace(playerRaceOf(startOf(seed), PLAYER), boxing, calls);
        const { calledOnLap, calledAtInSeconds } = safetyCar;

        expect(laps[calledOnLap - 1]?.race.safetyCar).toMatchObject({
          calledOnLap,
          calledAtInSeconds,
          firstPitEntryLaps: safetyCar.firstPitEntryLaps,
        });
      }
    }
  });

  it('keeps a usual call for the lap as it was until the safety car came out', () => {
    const [teamStop] = teamStops.filter(({ lap, safetyCar }) => lap === safetyCar.calledOnLap);
    if (!teamStop) throw new Error('No stop on the lap of the call');
    const { seed, lap } = teamStop;
    const usual: RaceCall = { lap, boxFor: 'soft', safetyCarCalledOnLap: null };
    const start = playerRaceOf(startOf(seed), PLAYER);
    const boxed = playRace(start, boxing, [usual])[lap - 1]?.race;
    /* The player boxes for Soft, and the safety car changes their mind. */
    const safetyCar = boxed?.safetyCar;
    if (safetyCar?.firstPitEntryLaps[PLAYER] !== lap) throw new Error('The call moved it');
    const calls = withCall([usual], callFor({ seed, lap, safetyCar }, null));
    const stayed = playRace(start, boxing, calls)[lap - 1]?.race;

    expect(stayed?.safetyCar?.calledAtInSeconds).toBe(safetyCar.calledAtInSeconds);
    expect(boxed && playerOf(boxed).stopsMade.at(-1)).toEqual({ lap, compound: 'soft' });
    expect(stayed && playerOf(stayed).stopsMade.some((stop) => stop.lap === lap)).toBe(false);
  });
});

describe('withCall', () => {
  const usual: RaceCall = { lap: 12, boxFor: 'hard', safetyCarCalledOnLap: null };
  const aboutSafetyCar: RaceCall = { lap: 12, boxFor: null, safetyCarCalledOnLap: 11 };

  it('keeps calls in lap order, a usual one before one about the safety car', () => {
    const earlier: RaceCall = { ...usual, lap: 4 };

    expect(withCall([aboutSafetyCar], usual)).toEqual([usual, aboutSafetyCar]);
    expect(withCall([usual, aboutSafetyCar], earlier)).toEqual([earlier, usual, aboutSafetyCar]);
  });

  it('takes the place of the call of its kind for the lap', () => {
    const changed: RaceCall = { ...aboutSafetyCar, boxFor: 'soft' };

    expect(withCall([usual, aboutSafetyCar], changed)).toEqual([usual, changed]);
  });
});

describe('firstLapChangedBy', () => {
  it('is the lap a call is for, or the one the safety car it is about was called on', () => {
    expect(firstLapChangedBy({ lap: 12, boxFor: null, safetyCarCalledOnLap: null })).toBe(12);
    expect(firstLapChangedBy({ lap: 12, boxFor: null, safetyCarCalledOnLap: 11 })).toBe(11);
  });
});

describe('a race with a restart choice', () => {
  /* The race called off on lap 5 with the leader already on lap 6, so stopped after that one. */
  const stopping = (seed: number, wetness = 0) => {
    const race = stepLap(stepLaps(raceOn(seed), 4), balance);
    const calledAtInSeconds = (race.cars[0]?.raceTimeInSeconds ?? 0) + 30;
    const weather = { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(wetness) };
    return playerRaceOf(
      { ...race, weather, redFlag: { calledOnLap: 5, calledAtInSeconds } },
      PLAYER,
    );
  };
  const stepLaps = (race: RaceState, laps: number): RaceState =>
    laps === 0 ? race : stepLaps(stepLap(race, balance), laps - 1);
  const choice: RestartChoice = {
    calledOnLap: 5,
    stoppedAfterLap: 6,
    plan: {
      startingCompound: 'hard',
      stops: [
        { lap: 20, compound: 'soft' },
        { lap: 30, compound: 'medium' },
      ],
    },
  };
  const racesWith = (
    start: PlayerRace,
    choices: readonly RestartChoice[],
    calls: RaceCall[] = [],
  ) => playRace(start, balance, calls, choices);

  it('restarts the player on their tyre and stops, and changes nothing on any other car', () => {
    for (const seed of SEEDS) {
      const start = stopping(seed);
      const [chosen, ...rest] = racesWith(start, [choice]);
      const [byTeam] = racesWith(start, []);
      if (!chosen || !byTeam || playerOf(chosen.race).retiredOnLap !== null) continue;

      expect(chosen.playerStops).toEqual(choice.plan.stops);
      expect(playerOf(chosen.race)).toMatchObject({ tyreAge: 0 });
      expect(playerOf(chosen.race).stopsMade.at(-1)).toMatchObject({ lap: 6, compound: 'hard' });
      const othersIn = ({ race }: PlayerRace) =>
        race.cars.filter(({ entry }) => entry.driverId !== PLAYER);
      expect(othersIn(chosen)).toEqual(othersIn(byTeam));
      expect(isOnChosenStops(chosen, [choice])).toBe(true);
      expect(isOnChosenStops(chosen, [])).toBe(false);
      expect(rest.at(-1)?.race.lapsCompleted).toBe(circuit.laps);
    }
  });

  it('keeps the chosen stops where the team would plan them again for the weather', () => {
    for (const seed of SEEDS) {
      const races = racesWith(stopping(seed, 0.45), [choice]);
      const undamaged = races.filter(({ race }) => {
        const { retiredOnLap, damage } = playerOf(race);
        return retiredOnLap === null && damage === null && race.safetyCars.length === 0;
      });
      for (const playerRace of undamaged) {
        const { lapsCompleted } = playerRace.race;
        expect(playerRace.playerStops).toEqual(
          choice.plan.stops.filter(({ lap }) => lap > lapsCompleted),
        );
        expect(withWeatherPlan(playerRace, balance, [choice])).toBe(playerRace);
      }
    }
  });

  it('still takes a call afterwards, which has the team plan what is left', () => {
    const calls: RaceCall[] = [{ lap: 12, boxFor: 'medium', safetyCarCalledOnLap: null }];
    for (const seed of SEEDS) {
      const after = racesWith(stopping(seed), [choice], calls)[6];
      if (!after || playerOf(after.race).retiredOnLap !== null) continue;

      expect(after.race.lapsCompleted).toBe(12);
      expect(playerOf(after.race).stopsMade.at(-1)).toEqual({ lap: 12, compound: 'medium' });
      expect(isOnChosenStops(after, [choice])).toBe(false);
    }
  });

  it('drops a choice for a red flag that was not called then, or a race not stopped then', () => {
    const start = stopping(SEEDS[0] ?? 1);
    const byTeam = racesWith(start, []);

    expect(racesWith(start, [{ ...choice, calledOnLap: 6 }])).toEqual(byTeam);
    expect(racesWith(start, [{ ...choice, stoppedAfterLap: 7 }])).toEqual(byTeam);
  });

  it('refuses stops the laps left cannot have', () => {
    const stoppingOn =
      (...laps: number[]) =>
      () =>
        racesWith(stopping(1), [
          {
            ...choice,
            plan: { ...choice.plan, stops: laps.map((lap) => ({ lap, compound: 'soft' })) },
          },
        ]);

    for (const refused of [stoppingOn(6), stoppingOn(40), stoppingOn(20, 20), stoppingOn(9.5)]) {
      expect(refused).toThrow(RangeError);
    }
  });
});
