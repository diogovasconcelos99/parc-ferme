import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balance,
  carOf,
  circuit,
  dryTrack,
  gridOf,
  oneCompound,
  oneStop,
  setupOf,
  softLap,
  stepLaps,
  stepLapsToFlag,
} from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import { lapNoiseDeviationInSeconds, noisyFollowingGapInSeconds } from '../raceNoise';
import { lapsToFlag, runToFlag, stepLap } from '../raceState';
import type { CarDamage, CarState, Circuit, RaceState, Strategy } from '../schema';
import { LAPS_TO_WAIT_AFTER_STAYING_OUT } from '../strategy/stayingOut';
import { raceWeatherOf } from '../weather/weather';
import { passOddsOnNextLap } from './passOdds';

vi.mock('../raceNoise');

/* No noise, unless a test asks for it: every lap and every held-up gap is exactly its value. */
beforeEach(() => {
  vi.mocked(lapNoiseDeviationInSeconds).mockReturnValue(0);
  vi.mocked(noisyFollowingGapInSeconds).mockImplementation(
    (followingGapInSeconds) => followingGapInSeconds,
  );
});

describe('weather', () => {
  const onWetness = (race: RaceState, wetness: number): RaceState => ({
    ...race,
    weather: { showers: [], wetnessByLap: Array<number>(circuit.laps).fill(wetness) },
  });
  /* Every car racing at overtaking spots, with noise, failures, errors and a lot of rain. */
  const eventful: RaceBalance = {
    ...oneCompound,
    raceNoise: 1,
    overtaking: {
      ...oneCompound.overtaking,
      evenPassChanceDeltaInSeconds: 0.5,
      battles: {
        towInSeconds: 0.5,
        dirtyAirInSecondsPerLap: 0.2,
        fightLossInSeconds: 0.1,
        deniedMovesPerPass: 1,
      },
    },
    errors: { ...oneCompound.errors, wideMomentChancePerRace: 0.5, spinChancePerRace: 0.3 },
    weather: { ...oneCompound.weather, rainChanceMultiplier: 10 },
  };
  const eventfulSetup = (raceBalance: RaceBalance, seed: number) =>
    setupOf({
      paces: [80, 82, 84, 86],
      reliability: 0.8,
      balance: raceBalance,
      seed,
      circuit: { ...circuit, id: 'albert-park', rainChance: 1 },
    });
  /* A seed it rains on. */
  const rainySeed = Array.from({ length: 50 }, (_, seed) => seed).find(
    (seed) => createRace(eventfulSetup(eventful, seed)).weather.showers.length > 0,
  ) as number;

  it('is dry on every lap while the balance turns rain off', () => {
    const wettest = { ...circuit, rainChance: 1 };

    expect(createRace(setupOf({ circuit: wettest })).weather).toEqual({
      showers: [],
      wetnessByLap: Array(circuit.laps).fill(0),
    });
  });

  it('is known from the seed before the race is', () => {
    const setup = eventfulSetup(eventful, rainySeed);

    expect(createRace(setup).weather).toEqual(raceWeatherOf(rainySeed, setup.circuit, 4, eventful));
  });

  it('gives every car the same track on a lap, and slows it by what its tyres lose there', () => {
    const strategies = { b: { startingCompound: 'intermediate', stops: [] } } as const;
    /* Stops too slow for a team to make one. */
    const noStopsHere = { ...circuit, pitLossInSeconds: 1000 };
    const race = onWetness(createRace(setupOf({ strategies, circuit: noStopsHere })), 0.5);
    const after = stepLap(race, oneCompound);

    expect(carOf(after, 'a').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80) + 13.5);
    expect(carOf(after, 'b').cleanAirLastLapInSeconds).toBeCloseTo(softLap(80) + 9);
  });

  it('counts in the odds of passing', () => {
    const strategies = { b: { startingCompound: 'intermediate', stops: [] } } as const;
    const race = createRace(setupOf({ strategies }));
    const advantageOn = (wetness: number) =>
      passOddsOnNextLap(
        carOf(race, 'b'),
        carOf(race, 'a'),
        { circuit, wetness, isRestartLap: false },
        oneCompound,
      ).advantageInSeconds;

    expect(advantageOn(0)).toBeCloseTo(-4.5);
    expect(advantageOn(0.5)).toBeCloseTo(4.5);
  });

  it('moves no other roll: rain that costs nothing leaves the race as it was', () => {
    const harmless: RaceBalance = {
      ...eventful,
      errors: {
        ...eventful.errors,
        wetTimeLossMultiplier: 1,
        wetRetirementMultiplier: 1,
        wrongTyreMultiplier: 1,
      },
      tyres: {
        ...eventful.tyres,
        wetTrack: {
          ...eventful.tyres.wetTrack,
          slickLossInSeconds: 0,
          intermediateLossInSeconds: 0,
          wetLossInSeconds: 0,
        },
      },
    };
    const dry = { ...harmless, weather: { ...harmless.weather, rainChanceMultiplier: 0 } };
    const raced = (raceBalance: RaceBalance) =>
      runToFlag(createRace(eventfulSetup(raceBalance, rainySeed)), raceBalance);
    const inRain = raced(harmless);
    const inTheDry = raced(dry);

    expect(inRain.weather).not.toEqual(inTheDry.weather);
    expect(inRain.cars).toEqual(inTheDry.cars);
  });

  describe('has each team plan its stops on the forecast', () => {
    /* Dry for five laps, then very wet: full wets gain 20 s or more a lap on slicks. */
    const rainFromLap6 = Array.from({ length: circuit.laps }, (_, index) => (index < 5 ? 0 : 1));
    const inRain = (race: RaceState): RaceState => ({
      ...race,
      weather: { showers: [], wetnessByLap: rainFromLap6 },
    });
    const missingBy = (maxWeatherStopLapShift: number): RaceBalance => ({
      ...oneCompound,
      aiStrategy: { ...oneCompound.aiStrategy, maxWeatherStopLapShift },
    });
    const paces = [80, 80, 80, 80, 80, 80];
    const nextStops = (race: RaceState) => race.cars.map((car) => car.plannedStops[0]);

    it('as the race starts, whatever it planned before it', () => {
      const exact = missingBy(0);
      const strategies = Object.fromEntries(
        gridOf(paces.length).map(({ driverId }) => [driverId, oneStop(3)]),
      );
      const start = inRain(createRace(setupOf({ paces, strategies })));

      expect(nextStops(start).every((stop) => stop?.lap === 3)).toBe(true);
      expect(nextStops(stepLap(start, exact))).toEqual(
        paces.map(() => ({ lap: 5, compound: 'wet' })),
      );
      expect(runToFlag(start, exact).cars.map((car) => car.stopsMade.length)).toEqual(
        paces.map(() => 1),
      );
    });

    it('missing the best lap by its own roll, the same for the same seed', () => {
      const missing = missingBy(2);
      const lapsOn = (seed: number) =>
        nextStops(stepLap(inRain(createRace(setupOf({ paces, seed }))), missing)).map(
          (stop) => stop?.lap ?? 0,
        );
      const laps = Array.from({ length: 20 }, (_, seed) => lapsOn(seed));

      expect(lapsOn(3)).toEqual(laps[3]);
      expect(new Set(laps.flat())).toEqual(new Set([3, 4, 5, 6, 7]));
      expect(laps.some((ofRace) => new Set(ofRace).size > 1)).toBe(true);
    });

    it('again after each stop, for the rain still to come', () => {
      const exact = missingBy(0);
      const strategies = { a: oneStop(2) };
      const start = inRain(createRace(setupOf({ strategies })));
      /* Its player has it keep to the plan as the race starts. */
      const afterFirst = stepLap(start, exact, { calledDriverId: 'a' });
      const afterStop = stepLaps(afterFirst, 1, exact);

      expect(carOf(afterFirst, 'a').plannedStops).toEqual(oneStop(2).stops);
      expect(carOf(afterStop, 'a').stopsMade).toHaveLength(1);
      expect(carOf(stepLap(afterStop, exact), 'a').plannedStops).toEqual([
        { lap: 5, compound: 'wet' },
      ]);
    });

    it('but not on a restart, which has its plan already', () => {
      const exact = missingBy(0);
      const start = inRain(createRace(setupOf()));
      const redFlags = [{ stoppedAfterLap: 0 }] as unknown as RaceState['redFlags'];

      expect(nextStops(stepLap(start, exact))).not.toEqual([undefined, undefined]);
      expect(nextStops(stepLap({ ...start, redFlags }, exact))).toEqual([undefined, undefined]);
    });

    it('and leaves the plans alone once the track stays dry', () => {
      const start = createRace(setupOf({ strategies: { a: oneStop(3) } }));

      expect(carOf(stepLap(start, missingBy(2)), 'a').plannedStops).toEqual(oneStop(3).stops);
    });
  });

  it('plays out the same lap by lap or straight to the flag', () => {
    const race = createRace(eventfulSetup(eventful, rainySeed));

    expect(stepLapsToFlag(race, eventful)).toEqual(runToFlag(race, eventful));
  });
});

describe('damage', () => {
  const noDamage: CarDamage = {
    permanentInSecondsPerLap: 0,
    frontWingInSecondsPerLap: 0,
    blownTyreInSecondsPerLap: 0,
  };
  const everything: CarDamage = {
    permanentInSecondsPerLap: 0.3,
    frontWingInSecondsPerLap: 2,
    blownTyreInSecondsPerLap: 20,
  };
  /* The race with car a damaged. */
  const withDamaged = (race: RaceState, damage: CarDamage): RaceState => ({
    ...race,
    cars: race.cars.map((car) => (car.entry.driverId === 'a' ? { ...car, damage } : car)),
  });

  describe('a car has', () => {
    const start = (strategies: Readonly<Record<string, Strategy>> = {}) =>
      createRace(setupOf({ strategies }));
    const cleanAirLapOf = (race: RaceState) =>
      carOf(stepLap(race, oneCompound), 'a').cleanAirLastLapInSeconds ?? NaN;

    it('makes every lap slower by what it costs', () => {
      const race = start();

      expect(cleanAirLapOf(withDamaged(race, everything)) - cleanAirLapOf(race)).toBeCloseTo(22.3);
    });

    it('gives the car behind a better chance to pass', () => {
      const race = stepLap(start(), oneCompound);
      const [ahead, behind] = race.cars as [CarState, CarState];
      const damaged = { ...ahead, damage: everything };

      expect(
        passOddsOnNextLap(behind, damaged, dryTrack, oneCompound).advantageInSeconds -
          passOddsOnNextLap(behind, ahead, dryTrack, oneCompound).advantageInSeconds,
      ).toBeCloseTo(22.3);
    });

    it('is put right by a stop, all but the floor, which takes longer for a new wing', () => {
      const race = start({ a: oneStop(1) });
      const stopped = stepLap(withDamaged(race, everything), oneCompound);

      expect(carOf(stopped, 'a')).toMatchObject({
        damage: { ...noDamage, permanentInSecondsPerLap: 0.3 },
        lastLapExtraStopInSeconds: 7.5,
      });
      expect(cleanAirLapOf(withDamaged(race, everything)) - cleanAirLapOf(race)).toBeCloseTo(
        22.3 + 7.5,
      );
      expect(carOf(stepLap(stopped, oneCompound), 'a').lastLapExtraStopInSeconds).toBeUndefined();
    });

    it('keeps a damaged wing on a stop too late to win the change back', () => {
      const bentWing = { ...noDamage, frontWingInSecondsPerLap: 2 };
      const lateStop = circuit.laps - 3;
      const race = stepLaps(start({ a: oneStop(lateStop) }), lateStop - 1);

      const stopped = carOf(stepLap(withDamaged(race, bentWing), oneCompound), 'a');

      expect(stopped.stopsMade).toHaveLength(1);
      expect(stopped.damage).toEqual(bentWing);
      expect(stopped.lastLapExtraStopInSeconds).toBeUndefined();
    });
  });

  describe('from contact', () => {
    const albertPark: Circuit = { ...circuit, laps: 30, id: 'albert-park' };
    /* Every move is a contact both cars carry on from. */
    const touching = (damage: Partial<RaceBalance['damage']>): RaceBalance => ({
      ...oneCompound,
      overtaking: {
        ...oneCompound.overtaking,
        evenPassChanceDeltaInSeconds: 0.5,
        battles: {
          towInSeconds: 0.5,
          dirtyAirInSecondsPerLap: 0,
          fightLossInSeconds: 0,
          deniedMovesPerPass: 100,
        },
      },
      crashes: {
        ...oneCompound.crashes,
        contactChanceAtEqualPace: 1,
        oneRetiresShare: 0,
        bothRetireShare: 0,
      },
      damage: { ...oneCompound.damage, ...damage },
    });
    const firstLap = (
      raceBalance: RaceBalance,
      options: {
        crashesEnabled?: boolean;
        calledDriverId?: string | undefined;
      } = {},
    ) => {
      const { crashesEnabled, calledDriverId } = options;
      const setup = setupOf({
        paces: [80, 80],
        balance: raceBalance,
        circuit: albertPark,
        strategies: { a: oneStop(15), b: oneStop(15) },
      });
      return stepLap(createRace({ ...setup, crashesEnabled }), raceBalance, { calledDriverId });
    };

    it('has the team box on the same lap for a blown tyre', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }));

      expect(race.lastLapIncidents?.[0]?.kind).toBe('contact');
      for (const car of race.cars) {
        expect(car.stopsMade.map((stop) => stop.lap)).toEqual([1]);
        expect(car.damage).toBeNull();
      }
    });

    it('leaves the stop to a player who has made their call for the lap', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { calledDriverId: 'a' });

      expect(carOf(race, 'a')).toMatchObject({
        stopsMade: [],
        damage: { ...noDamage, blownTyreInSecondsPerLap: expect.closeTo(27) as number },
      });
      expect(carOf(race, 'b').stopsMade).toHaveLength(1);
    });

    it('has a player who stays out on a blown tyre box on the next lap', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { calledDriverId: 'a' });

      expect(carOf(race, 'a').plannedStops[0]?.lap).toBe(2);
    });

    it('waits a few laps for a front wing the player would not box for', () => {
      const wingFallingOff = touching({
        frontWingChance: 1,
        minimumFrontWingLossInSecondsPerLap: 9,
        maximumFrontWingLossInSecondsPerLap: 9,
      });
      const race = firstLap(wingFallingOff, { calledDriverId: 'a' });

      expect(carOf(race, 'b').stopsMade).toHaveLength(1);
      expect(carOf(race, 'a').plannedStops[0]?.lap).toBe(1 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    });

    it("gives a player who stays out as their team would the team's own plan", () => {
      const bentWing = touching({
        frontWingChance: 1,
        minimumFrontWingLossInSecondsPerLap: 1.6,
        maximumFrontWingLossInSecondsPerLap: 1.6,
      });
      /* On tyres that wear, the team fits the wing two laps later rather than at once. */
      const wearing = (compound: 'soft' | 'medium' | 'hard') => ({
        ...bentWing.tyres.compounds[compound],
        wearInSecondsPerLap: 0.2,
      });
      const compounds = {
        ...bentWing.tyres.compounds,
        soft: wearing('soft'),
        medium: wearing('medium'),
        hard: wearing('hard'),
      };
      const onWearingTyres = { ...bentWing, tyres: { ...bentWing.tyres, compounds } };
      const stopLapsOf = (calledDriverId?: string) => {
        const race = firstLap(onWearingTyres, { calledDriverId });
        return carOf(race, 'a').plannedStops.map(({ lap }) => lap);
      };

      expect(stopLapsOf()).toEqual([3, 17]);
      expect(stopLapsOf('a')).toEqual([3, 17]);
    });

    it('keeps the plan for floor damage, which no stop helps', () => {
      const race = firstLap(touching({ permanentChance: 1 }));

      for (const car of race.cars) {
        expect(car.damage?.permanentInSecondsPerLap).toBeGreaterThanOrEqual(0.2);
        expect(car.plannedStops).toEqual(oneStop(15).stops);
      }
    });

    it('never comes with crashes off', () => {
      const race = firstLap(touching({ blownTyreChance: 1 }), { crashesEnabled: false });

      expect(race.cars.every((car) => car.damage === null)).toBe(true);
    });

    describe('in races with a safety car', () => {
      const raceBalance: RaceBalance = {
        ...touching({ permanentChance: 0.2, frontWingChance: 0.5, blownTyreChance: 0.3 }),
        errors: { ...balance.errors, retirementChancePerRace: 0.3 },
        safetyCar: { ...balance.safetyCar, chanceAfterCrash: 1 },
      };
      const races = (racedOn = raceBalance) =>
        Array.from({ length: 20 }, (_, seed) => {
          const paces = Array.from({ length: 10 }, (_slot, slot) => 85 - slot / 4);
          const setup = setupOf({ paces, balance: racedOn, circuit: albertPark, seed });
          return lapsToFlag(createRace(setup), racedOn);
        });

      it('plays out the same lap by lap or straight to the flag', () => {
        for (const laps of races()) {
          expect(runToFlag(laps[0] as RaceState, raceBalance)).toEqual(laps.at(-1));
        }
      });

      it('changes a wing while it is out too', () => {
        const hasBoth = races().filter((laps) =>
          laps.some(
            ({ safetyCar, cars }) =>
              safetyCar !== undefined && cars.some((car) => car.lastLapExtraStopInSeconds),
          ),
        );
        expect(hasBoth.length).toBeGreaterThan(0);
      });

      const lapsWithCall = (laps = races()) =>
        laps.flatMap((race) =>
          race.flatMap((after, lap) => {
            const before = race[lap - 1];
            return before && after.safetyCar?.calledOnLap === lap ? [{ before, after }] : [];
          }),
        );
      /* The cars damaged on those laps that run on, reach the pit entry after the call and may stop. */
      const carsWithChoice = (laps = lapsWithCall()) =>
        laps.flatMap(({ before, after }) => {
          const lap = after.lapsCompleted;
          const calledAt = after.safetyCar?.calledAtInSeconds ?? Infinity;
          if (lap + LAPS_TO_WAIT_AFTER_STAYING_OUT >= albertPark.laps) return [];
          return (after.lastLapIncidents ?? []).flatMap(({ cars }) =>
            cars.flatMap(({ driverId, damage }) => {
              const { retiredOnLap, lastLapPitEntryInSeconds = 0 } = carOf(after, driverId);
              return damage && retiredOnLap === null && lastLapPitEntryInSeconds > calledAt
                ? [{ driverId, damage, lap, before, after }]
                : [];
            }),
          );
        });

      it('counts damage from the lap it is called on for a player who stays out', () => {
        /* A front wing worth a stop of its own. */
        const wing = {
          minimumFrontWingLossInSecondsPerLap: 9,
          maximumFrontWingLossInSecondsPerLap: 9,
        };
        const racedOn = { ...raceBalance, damage: { ...raceBalance.damage, ...wing } };
        const waits = { blownTyre: [] as number[], frontWing: [] as number[] };
        for (const choice of carsWithChoice(lapsWithCall(races(racedOn)))) {
          const { driverId, lap, before, after } = choice;
          if (!carOf(after, driverId).stopsMade.some((stop) => stop.lap === lap)) continue;
          const race = stepLap(before, racedOn, {
            safetyCarCall: { driverId, stopsFromPitEntry: carOf(before, driverId).plannedStops },
          });
          const { stopsMade, plannedStops, damage } = carOf(race, driverId);
          expect(stopsMade).toEqual(carOf(before, driverId).stopsMade);
          const wait = (plannedStops[0]?.lap ?? Infinity) - lap;
          if (damage?.blownTyreInSecondsPerLap) waits.blownTyre.push(wait);
          else if (damage?.frontWingInSecondsPerLap) waits.frontWing.push(wait);
        }

        expect(new Set(waits.blownTyre)).toEqual(new Set([1]));
        /* Later still, or never, when a stop then would not win its time back. */
        expect(Math.min(...waits.frontWing)).toBe(LAPS_TO_WAIT_AFTER_STAYING_OUT);
      });

      it('has a team that stays out plan to put the damage right later', () => {
        const never = { leastGainToBoxInSeconds: 1000, mostGainToBoxInSeconds: 1000 };
        const cautious = { ...raceBalance, safetyCar: { ...raceBalance.safetyCar, ...never } };
        const blownTyres = carsWithChoice(lapsWithCall(races(cautious))).filter(
          ({ damage }) => damage.blownTyreInSecondsPerLap > 0,
        );

        expect(blownTyres.length).toBeGreaterThan(3);
        for (const { driverId, lap, after } of blownTyres) {
          expect(carOf(after, driverId).plannedStops[0]?.lap).toBe(lap + 1);
        }
      });

      it('damages no car that a call earlier on the lap kept from contact', () => {
        const callLaps = lapsWithCall();
        expect(callLaps.length).toBeGreaterThan(5);
        for (const { before, after } of callLaps) {
          const touched = (after.lastLapIncidents ?? [])
            .filter(({ kind }) => kind === 'contact')
            .flatMap(({ cars }) => cars.map((car) => car.driverId));
          const newlyDamaged = after.cars.filter(
            (car) => car.damage && !carOf(before, car.entry.driverId).damage,
          );
          expect(touched).toEqual(
            expect.arrayContaining(newlyDamaged.map((car) => car.entry.driverId)),
          );
        }
      });
    });
  });
});
