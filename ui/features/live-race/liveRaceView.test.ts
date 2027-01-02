import { beforeEach, describe, expect, it, vi } from 'vitest';
import { namesOf } from '../../shared/names';
import { stubById } from '../../testing/engineStubs';
import { fakeCareer, fakeNames } from '../../testing/fakeCareer';
import { fakeLappedRaceLaps } from '../../testing/fakeLappedRaceLaps';
import { fakeRaceLaps } from '../../testing/fakeRaceLaps';
import { fakeRedFlagRaceLaps } from '../../testing/fakeRedFlagRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../testing/fakeSafetyCarRaceLaps';
import {
  breaksPitRules,
  compoundsUsed,
  currentCompound,
  isSlowedBySafetyCar,
  lastLapBeforeCliff,
  meetsCompoundRule,
  nextCircuitIdOf,
  passOddsOnNextLap,
  safetyCarStopCostInSeconds,
  stintsOf,
  stopCostInSeconds,
  wetnessOnLap,
  wingChangeInSeconds,
  type CarDamage,
  type Career,
  type RaceCall,
  type TyreCompound,
} from '../../../engine';
import { damageAt, damageFigureOf } from './timeline/damage';
import { liveRaceView, pitCallView } from './liveRaceView';
import { fightBacksOf } from './timeline/fightBacks';
import { penaltyAtStopOn, pendingPenaltyAt, placeWithPenalties } from './timeline/penalties';
import { raceTimelineOf, type RaceTimeline } from './timeline/raceTimeline';
import { weatherStripView, type WeatherStripView } from './weather-strip/weatherStripView';

vi.mock('../../../engine');
vi.mock('../../shared/names');
vi.mock('./timeline/damage');
vi.mock('./timeline/fightBacks');
vi.mock('./timeline/penalties');
vi.mock('./weather-strip/weatherStripView');
/* These only read what they are given, so the real functions stand in for the mocks. */
const engine = await vi.importActual<typeof import('../../../engine')>('../../../engine');

beforeEach(() => {
  stubById();
  vi.mocked(currentCompound).mockImplementation(engine.currentCompound);
  vi.mocked(meetsCompoundRule).mockImplementation(engine.meetsCompoundRule);
  vi.mocked(nextCircuitIdOf).mockImplementation(engine.nextCircuitIdOf);
  vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0, passChance: null });
  vi.mocked(namesOf).mockReturnValue(fakeNames);
  vi.mocked(fightBacksOf).mockReturnValue(new Map());
  vi.mocked(stopCostInSeconds).mockReturnValue(21.25);
  vi.mocked(wingChangeInSeconds).mockReturnValue(0);
  /* No car has more damage than it last crossed the line with, which is none. */
  vi.mocked(damageAt).mockReturnValue(null);
  vi.mocked(pendingPenaltyAt).mockReturnValue(0);
  vi.mocked(penaltyAtStopOn).mockReturnValue(0);
  vi.mocked(placeWithPenalties).mockReturnValue(null);
  vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(13);
  vi.mocked(isSlowedBySafetyCar).mockImplementation(engine.isSlowedBySafetyCar);
  /* A stand-in that says what it was given: the stops made and the laps completed. */
  vi.mocked(stintsOf).mockImplementation(({ startingCompound, stops }, lapsCompleted) => [
    {
      compound:
        `${startingCompound}${stops.map((stop) => `>${stop.compound}@${stop.lap}`).join('')}` as TyreCompound,
      laps: lapsCompleted,
    },
  ]);
});

/* Bea, the fake career's player, two races into a season of three: this is round 3, at East. */
const career = fakeCareer();
const timeline = raceTimelineOf(fakeRaceLaps);
const racingAt = (raceTimeInSeconds: number) => ({ raceTimeInSeconds, started: true });
const bentWing: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0.6,
  blownTyreInSecondsPerLap: 0,
};
const view = (raceTimeInSeconds: number, started = true) =>
  liveRaceView(career, timeline, raceTimeInSeconds, started);
const rowsAt = (raceTimeInSeconds: number) =>
  view(raceTimeInSeconds).rows.map(({ driverId, position, stints, interval, gap }) => [
    driverId,
    position,
    stints.map(({ compound, laps }) => `${compound} ${laps}`).join(),
    interval,
    gap,
  ]);

describe('liveRaceView', () => {
  it("has the weather strip for the leader's lap, 0 on the grid and the last one at the flag", () => {
    const strip = { note: 'No rain forecast' } as WeatherStripView;
    vi.mocked(weatherStripView).mockReturnValue(strip);

    expect([view(0, false), view(150), view(200)].map(({ weather }) => weather)).toEqual([
      strip,
      strip,
      strip,
    ]);
    const { wetTrack } = career.world.balance.tyres;
    expect(vi.mocked(weatherStripView).mock.calls).toEqual([
      [timeline, { lap: 0, finished: false }, wetTrack],
      [timeline, { lap: 2, finished: false }, wetTrack],
      [timeline, { lap: 2, finished: true }, wetTrack],
    ]);
  });

  it('names the race as the round still to run', () => {
    expect(view(0, false)).toMatchObject({
      year: 2027,
      circuitName: 'Circuit east',
      country: 'Country east',
      round: 3,
      rounds: 3,
    });
  });

  it("gives the leader's lap for the progress bar, from 0 on the grid to the last", () => {
    expect([view(0, false), view(150), view(10_000)].map(({ lap, laps }) => [lap, laps])).toEqual([
      [0, timeline.laps],
      [2, timeline.laps],
      [timeline.laps, timeline.laps],
    ]);
  });

  it("gives each car's current set, and the player's race as the stops made and still planned", () => {
    const stints = [{ compound: 'soft' as const, laps: 1 }];
    vi.mocked(stintsOf).mockReturnValue(stints);
    /* Bea has stopped for Hard on lap 1. */
    const shown = view(199);

    expect(shown.rows[0]).toMatchObject({ driverId: 'bea', compound: 'hard' });
    expect(shown.playerStints).toBe(stints);
    expect(vi.mocked(stintsOf).mock.lastCall?.[1]).toBe(timeline.laps);
  });

  it('shows the grid in starting order before the start, with the gaps the grid slots give', () => {
    expect(view(0, false).lapLine).toBe('On the grid');
    expect(rowsAt(0)).toEqual([
      ['ana', 1, 'soft 0', '-', '-'],
      ['bea', 2, 'soft 0', '+0.500 s', '+0.500 s'],
      ['carl', 3, 'soft 0', '+0.500 s', '+1.000 s'],
    ]);
  });

  it('counts the places each running car has gained or lost from the grid as it changes', () => {
    const placesGained = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map((row) => [row.driverId, row.placesGained]);

    expect(placesGained(0)).toEqual([
      ['ana', 0],
      ['bea', 0],
      ['carl', 0],
    ]);
    /* Bea has crossed the line first, having passed Ana on lap 1. */
    expect(placesGained(99)).toEqual([
      ['bea', 1],
      ['ana', -1],
      ['carl', 0],
    ]);
    expect(placesGained(200)).toContainEqual(['carl', null]);
  });

  it("measures each car at the line at the end of its last lap, against the cars ahead's times there", () => {
    /* Bea is round lap 2; Ana and Carl have only completed lap 1, 1 s and 2 s after her. */
    expect(rowsAt(199)).toEqual([
      ['bea', 1, 'soft>hard@1 2', '-', '-'],
      ['ana', 2, 'soft 1', '+1.000 s', '+1.000 s'],
      ['carl', 3, 'soft 1', '+1.000 s', '+2.000 s'],
    ]);
  });

  it('writes a car passed on the lap under way as ahead at the last line, with a minus sign', () => {
    /* Bea crosses the end of lap 1 first, having passed Ana on it: Ana led at the grid's line. */
    expect(rowsAt(99)).toEqual([
      ['bea', 1, 'soft>hard@1 1', '-', '-'],
      ['ana', 2, 'soft 0', '-0.500 s', '-0.500 s'],
      ['carl', 3, 'soft 0', '+1.000 s', '+0.500 s'],
    ]);
  });

  it('gives the lap each car would have run in clean air, none on the grid or once broken down', () => {
    const cleanAirLaps = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ driverId, cleanAirLap }) => [driverId, cleanAirLap]);

    expect(cleanAirLaps(0)).toEqual([
      ['ana', '-'],
      ['bea', '-'],
      ['carl', '-'],
    ]);
    expect(cleanAirLaps(100)).toContainEqual(['ana', '1:39.200']);
    expect(cleanAirLaps(200)).toContainEqual(['carl', '-']);
  });

  describe('pass chance', () => {
    const passChances = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ driverId, passChance }) => [driverId, passChance]);

    /* What the engine was asked about: who chases whom, and the gap between their race times. */
    const askedAbout = () =>
      vi
        .mocked(passOddsOnNextLap)
        .mock.calls.map(([chaser, ahead]) => [
          chaser.entry.driverId,
          ahead.entry.driverId,
          chaser.raceTimeInSeconds - ahead.raceTimeInSeconds,
        ]);

    it('is against the car in the row above, from the gap the interval shows', () => {
      vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0.25, passChance: 0.125 });

      /* All on lap 2, which Bea leads from Ana and Carl, a second apart at the line. */
      expect(passChances(150)).toEqual([
        ['bea', '-'],
        ['ana', '12.5% (-0.25 s)'],
        ['carl', '12.5% (-0.25 s)'],
      ]);
      expect(askedAbout()).toEqual([
        ['ana', 'bea', 1],
        ['carl', 'ana', 1],
      ]);
    });

    it('follows the row above as soon as a car moves ahead, one on another lap too', () => {
      /* Bea has crossed the end of lap 1 and Ana has not, so Bea is now the row above her. */
      passChances(99);

      expect(askedAbout()).toEqual([
        ['ana', 'bea', -0.5],
        ['carl', 'ana', 1],
      ]);
    });

    it('counts the fight-back a car has at that moment', () => {
      const fightBack = { againstDriverId: 'bea', lapsLeft: 2 };
      vi.mocked(fightBacksOf).mockReturnValue(new Map([['ana', fightBack]]));

      passChances(150);

      expect(vi.mocked(passOddsOnNextLap).mock.calls[0]?.[0].fightBack).toBe(fightBack);
    });

    it('is given from the grid on, with only the pace difference for a car too far behind to try', () => {
      vi.mocked(passOddsOnNextLap)
        .mockReturnValueOnce({ advantageInSeconds: 1.5, passChance: 1 })
        .mockReturnValueOnce({ advantageInSeconds: -0.071, passChance: null });

      expect(passChances(0)).toEqual([
        ['ana', '-'],
        ['bea', '100.0% (-1.50 s)'],
        ['carl', '- (+0.07 s)'],
      ]);
    });

    it('is none once a car has run every lap or broken down', () => {
      vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0.25, passChance: 0.5 });

      expect(passChances(200)).toEqual([
        ['bea', '-'],
        ['ana', '-'],
        ['carl', '-'],
      ]);
    });
  });

  it("gives each car's time over its last completed lap, from line to line, none on the grid", () => {
    const lastLaps = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ driverId, lastLap }) => [driverId, lastLap]);

    expect(lastLaps(0)).toEqual([
      ['ana', '-'],
      ['bea', '-'],
      ['carl', '-'],
    ]);
    /* Bea set off 0.5 s behind the line and crossed it at 99 s, then at 198 s. */
    expect(lastLaps(199)).toEqual([
      ['bea', '1:39.000'],
      ['ana', '1:40.000'],
      ['carl', '1:40.000'],
    ]);
    expect(lastLaps(99)[0]).toEqual(['bea', '1:38.500']);
    expect(lastLaps(200)[2]).toEqual(['carl', '-']);
  });

  it('puts a car that broke down at the bottom, with its tyres up to then and its lap', () => {
    expect(rowsAt(200)).toEqual([
      ['bea', 1, 'soft>hard@1 2', '-', '-'],
      ['ana', 2, 'soft 2', '+2.000 s', '+2.000 s'],
      ['carl', null, 'soft 1', '-', 'Mechanical'],
    ]);
  });

  it('says a car that crashed out did', () => {
    const crashed = {
      ...timeline,
      cars: timeline.cars.map((timed) =>
        timed.entry.driverId === 'carl' ? { ...timed, retirementCause: 'crash' as const } : timed,
      ),
    };

    expect(liveRaceView(career, crashed, 200, true).rows.at(-1)?.gap).toBe('Crash');
  });

  it("follows the leader's lap, never past the last, and finishes once every car is home", () => {
    expect([1, 99, 199].map((time) => view(time).lapLine)).toEqual([
      'Lap 1 of 2',
      'Lap 2 of 2',
      'Lap 2 of 2',
    ]);
    expect(view(199).finished).toBe(false);
    expect(view(200)).toMatchObject({ lapLine: 'Finished', finished: true });
  });

  it("marks the player's row and tells them their next planned stop, until it is made", () => {
    expect(view(0).rows.map((row) => row.isPlayer)).toEqual([false, true, false]);
    expect(view(0).rows[1]).toMatchObject({ driverName: 'Driver bea', teamName: 'Team team-bea' });
    expect(view(0).planLine).toBe('Next stop: box on lap 1 for Hard.');
    expect(view(99).planLine).toBe('No more stops planned.');
  });

  it("has the figure for the damage on the player's car, until it has broken down", () => {
    const figure = { lossPerLap: '0.6 s', kinds: 'front wing', severity: 'damaged' } as const;
    vi.mocked(damageAt).mockReturnValue(bentWing);
    vi.mocked(damageFigureOf).mockReturnValue(figure);

    expect(view(0).damage).toBe(figure);
    expect(damageFigureOf).toHaveBeenCalledWith(bentWing);
    expect(liveRaceView(fakeCareer({ playerDriverId: 'carl' }), timeline, 200, true).damage).toBe(
      null,
    );
  });

  it('says whether the next stop changes a damaged front wing', () => {
    vi.mocked(damageAt).mockReturnValue(bentWing);
    vi.mocked(wingChangeInSeconds).mockReturnValueOnce(7.5);

    expect(view(0).planLine).toBe('Next stop: box on lap 1 for Hard, with a new front wing.');
    expect(wingChangeInSeconds).toHaveBeenCalledWith(bentWing, 1, career.world.balance.damage);
    expect(view(0).planLine).toBe('Next stop: box on lap 1 for Hard, without a new front wing.');
    /* Bea's stop is made: none is left to change it at. */
    expect(view(99).planLine).toBe('No more stops planned: the front wing stays as it is.');
  });

  describe('with penalties', () => {
    const owing = (penaltyInSeconds: number, driverId = 'bea') =>
      vi
        .mocked(pendingPenaltyAt)
        .mockImplementation((_timeline, penalised) =>
          penalised === driverId ? penaltyInSeconds : 0,
        );

    it('has what each running car has to serve at that moment, and none for one that is out', () => {
      vi.mocked(pendingPenaltyAt).mockReturnValue(5);

      expect(view(200).rows.map((row) => [row.driverId, row.penaltyInSeconds])).toEqual([
        ['bea', 5],
        ['ana', 5],
        ['carl', 0],
      ]);
      expect(pendingPenaltyAt).toHaveBeenCalledWith(timeline, 'bea', 200);
    });

    it('says the next stop serves it, and the lap that was planned for before', () => {
      owing(5);
      const broughtForward = {
        ...timeline,
        cars: timeline.cars.map((timed) =>
          timed.entry.driverId === 'bea'
            ? {
                ...timed,
                lapStates: timed.lapStates.map((state) => ({
                  ...state,
                  stopForPenalty: { lap: 1, plannedForLap: 2 },
                })),
              }
            : timed,
        ),
      };

      expect(view(0).planLine).toBe('Next stop: box on lap 1 for Hard, to serve the 5 s penalty.');
      expect(liveRaceView(career, broughtForward, 0, true).planLine).toBe(
        'Next stop: box on lap 1 (was 2) for Hard, to serve the 5 s penalty.',
      );
    });

    it('says what becomes of a damaged front wing too', () => {
      owing(5);
      vi.mocked(damageAt).mockReturnValue(bentWing);
      vi.mocked(wingChangeInSeconds).mockReturnValueOnce(7.5);

      expect(view(0).planLine).toBe(
        'Next stop: box on lap 1 for Hard, with a new wing and the 5 s penalty.',
      );
      expect(view(0).planLine).toBe(
        'Next stop: box on lap 1 for Hard, with the 5 s penalty but no new wing.',
      );
      expect(view(99).planLine).toBe(
        'No more stops planned: the front wing stays as it is, 5 s added at the flag.',
      );
    });

    it('says it is added at the flag with no stop left to serve it at', () => {
      owing(15);

      expect(view(99).planLine).toBe('No more stops planned: 15 s added at the flag.');
    });

    it("has the player's place with every penalty added, their own or another driver's", () => {
      /* Bea is second on the grid. */
      const placeOnTheGrid = (place: number, penalised: string) => {
        owing(5, penalised);
        vi.mocked(placeWithPenalties).mockReturnValue(place);
        return view(0).placeWithPenalties;
      };

      expect(placeOnTheGrid(3, 'bea')).toEqual({ line: 'Est. P3 with penalties', change: 'worse' });
      expect(placeOnTheGrid(2, 'bea')).toEqual({ line: 'Est. P2 with penalties', change: 'same' });
      expect(placeOnTheGrid(1, 'ana')).toEqual({
        line: 'Est. P1 with penalties',
        change: 'better',
      });
      expect(placeOnTheGrid(2, 'ana')).toBeNull();
    });

    it('keeps the order on the road to the end, and then says where penalties leave the player', () => {
      owing(5);
      vi.mocked(placeWithPenalties).mockReturnValue(2);

      expect(view(199).penaltiesLine).toBeNull();
      expect(view(200)).toMatchObject({
        rows: [
          { driverId: 'bea', position: 1, penaltyInSeconds: 5 },
          { driverId: 'ana', position: 2 },
          { driverId: 'carl' },
        ],
        placeWithPenalties: null,
        penaltiesLine: 'P1 over the line, P2 with penalties added.',
      });
      vi.mocked(placeWithPenalties).mockReturnValue(1);
      expect(view(200).penaltiesLine).toBeNull();
    });
  });

  it('gives the fastest lap to whoever has set it, none on the grid', () => {
    const holders = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds)
        .rows.filter((row) => row.fastestLap)
        .map((row) => row.driverId);

    expect(holders(0)).toEqual([]);
    expect(holders(99)).toEqual(['bea']);
  });

  it('gives who set the fastest lap, its time and its lap, none before a lap is complete', () => {
    expect(view(98).fastestLap).toBeNull();
    expect(view(99).fastestLap).toEqual({
      driverName: 'Driver bea',
      driverCode: 'BEA',
      teamId: 'team-bea',
      isPlayer: true,
      lapTime: '1:38.500',
      lap: 1,
    });
  });

  it("marks a last lap that is the race's fastest or the driver's own best", () => {
    const lastLapBests = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ driverId, lastLap, lastLapBest }) => [
        driverId,
        lastLap,
        lastLapBest,
      ]);

    expect(lastLapBests(0).map(([, , best]) => best)).toEqual([null, null, null]);
    /* Bea, from 0.5 s on the grid to 99 s, beats Ana and Carl, whose first laps are their best yet. */
    expect(lastLapBests(150)).toEqual([
      ['bea', '1:38.500', 'race-best'],
      ['ana', '1:40.000', 'personal-best'],
      ['carl', '1:40.000', 'personal-best'],
    ]);
    expect(lastLapBests(200)).toEqual([
      ['bea', '1:39.000', null],
      ['ana', '1:40.000', 'personal-best'],
      ['carl', '-', null],
    ]);
  });

  it('gives the gap of a lapped car in laps, and the seconds to the car ahead as its interval', () => {
    const lapped = raceTimelineOf(fakeLappedRaceLaps);
    const carlAt = (raceTimeInSeconds: number) =>
      liveRaceView(career, lapped, raceTimeInSeconds, true).rows[2];

    expect(carlAt(379)).toMatchObject({ gap: '+1:30.000', interval: '+1:00.000' });
    expect(carlAt(380)).toMatchObject({ gap: '+1 lap', interval: '+2:00.000', tookFlag: false });
    expect(carlAt(570)).toMatchObject({ gap: '+1 lap', position: 3, tookFlag: true });
  });

  it("gives the winner's race time once they take the flag, and marks who has taken it", () => {
    const flag = (raceTimeInSeconds: number) =>
      view(raceTimeInSeconds).rows.map(({ tookFlag, raceTime }) => [tookFlag, raceTime]);

    expect(flag(199)[0]).toEqual([true, '3:18.0']);
    expect(flag(199)[1]).toEqual([false, null]);
    expect(flag(200)[1]).toEqual([true, null]);
  });

  describe('at the flag, against the pit rules', () => {
    const withPitRules: Career = {
      ...career,
      world: {
        ...career.world,
        balance: { ...career.world.balance, pitRules: { minimumDryCompounds: 2 } },
      },
    };
    const disqualifying = (driverId: string) =>
      vi
        .mocked(breaksPitRules)
        .mockImplementation(
          (car) =>
            'entry' in car && (car as { entry: { driverId: string } }).entry.driverId === driverId,
        );

    beforeEach(() => {
      vi.mocked(compoundsUsed).mockReturnValue(['soft']);
    });

    it('marks a car that took the flag against them DSQ, last, and moves the cars behind it up', () => {
      disqualifying('bea');
      const rows = liveRaceView(withPitRules, timeline, 200, true).rows;

      expect(
        rows.map(({ driverId, position, disqualified, interval, gap }) => [
          driverId,
          position,
          disqualified,
          interval,
          gap,
        ]),
      ).toEqual([
        ['ana', 1, false, '-', '-'],
        ['carl', null, false, '-', 'Mechanical'],
        ['bea', null, true, '-', 'Pit rules'],
      ]);
      expect(rows[2]).toMatchObject({
        stints: [{ compound: 'soft>hard@1', laps: 2 }],
        lastLap: '1:39.000',
      });
    });

    it('disqualifies nobody before the flag, whatever the compounds', () => {
      disqualifying('bea');

      expect(
        liveRaceView(withPitRules, timeline, 199, true).rows.map((row) => row.disqualified),
      ).toEqual([false, false, false]);
      expect(liveRaceView(withPitRules, timeline, 199, true).disqualifiedLine).toBeNull();
    });

    it("tells the player why their car was disqualified, and no one else's", () => {
      disqualifying('bea');

      expect(liveRaceView(withPitRules, timeline, 200, true).disqualifiedLine).toBe(
        'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
      );
      disqualifying('ana');
      expect(liveRaceView(withPitRules, timeline, 200, true).disqualifiedLine).toBeNull();
    });
  });

  it("has no plan line once the player's car has broken down", () => {
    expect(liveRaceView(fakeCareer({ playerDriverId: 'carl' }), timeline, 200, true).planLine).toBe(
      null,
    );
  });
});

describe('pitCallView', () => {
  /* The fake career with the pit rules set: its balance is otherwise left empty. */
  const withRules = (minimumDryCompounds: number, playerDriverId = 'bea'): Career => ({
    ...career,
    playerDriverId,
    world: {
      ...career.world,
      balance: { ...career.world.balance, pitRules: { minimumDryCompounds } },
    },
  });

  beforeEach(() => {
    vi.mocked(compoundsUsed).mockReturnValue(['soft']);
    vi.mocked(lastLapBeforeCliff).mockReturnValue(12);
  });

  it("selects the compound the plan boxes for on the call's lap, as on Bea's planned lap 1", () => {
    vi.mocked(lastLapBeforeCliff).mockReturnValue(1);
    const panel = pitCallView(withRules(2), timeline, racingAt(50), 1, []);

    expect(panel).toMatchObject({
      callLap: 1,
      heading: 'Box this lap',
      boxFor: 'hard',
      chosenBy: 'As planned',
      callLine: 'Boxing this lap for Hard.',
      tyresLine: 'On Soft, 0 laps old, before its cliff until lap 1.',
      warningLine: null,
    });
  });

  it('selects nothing on a lap the plan does not stop, saying when the call is for', () => {
    const panel = pitCallView(withRules(2), timeline, racingAt(50), 2, []);

    expect(panel).toMatchObject({
      heading: 'Box next lap',
      boxFor: null,
      callLine: 'Staying out next lap.',
    });
  });

  it('says when the tyres are past their cliff', () => {
    vi.mocked(lastLapBeforeCliff).mockReturnValue(0);
    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, []).tyresLine).toBe(
      'On Soft, 0 laps old, past its cliff: every lap now costs more.',
    );
  });

  it('says when they last to the flag', () => {
    vi.mocked(lastLapBeforeCliff).mockReturnValue(timeline.laps);
    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, []).tyresLine).toBe(
      'On Soft, 0 laps old. They last to the flag.',
    );
  });

  it("says whose choice it is: the plan's, the team's or the player's", () => {
    const chosenBy = (shown: RaceTimeline, calls: RaceCall[] = []) =>
      pitCallView(withRules(2), shown, racingAt(50), 1, calls);
    const forTheWeather = {
      ...timeline,
      weatherCalls: [
        { lap: 1, from: 'soft', compound: 'hard', timeInSeconds: 1, isAsked: true } as const,
      ],
    };

    expect(chosenBy(timeline).chosenBy).toBe('As planned');
    expect(chosenBy(forTheWeather)).toMatchObject({
      chosenBy: 'Team’s choice',
      callLine: 'Your team is boxing this lap for Hard.',
    });
    expect(
      chosenBy(forTheWeather, [{ lap: 1, boxFor: 'hard', safetyCarCalledOnLap: null }]),
    ).toMatchObject({ chosenBy: 'Your choice', callLine: 'Boxing this lap for Hard.' });
  });

  it('warns of nothing on a wet grid, as the team has the stops still to plan', () => {
    vi.mocked(wetnessOnLap).mockReturnValue(0.4);
    const warningAt = (started: boolean) =>
      pitCallView(withRules(3), timeline, { raceTimeInSeconds: 0, started }, 1, []).warningLine;

    expect(warningAt(false)).toBeNull();
    expect(warningAt(true)).toContain('fewer than 3 compounds');
  });

  it('warns when the plan races on fewer compounds than the pit rules ask for', () => {
    expect(pitCallView(withRules(3), timeline, racingAt(50), 2, []).warningLine).toBe(
      'The plan races on fewer than 3 compounds: the car will be disqualified at the flag.',
    );
  });

  it('warns more strongly on the last lap a stop can be made, with no stop called on it', () => {
    /* Ana plans no stop, and lap 1 is the last lap of two a stop can be made on. */
    expect(pitCallView(withRules(2, 'ana'), timeline, racingAt(50), 1, []).warningLine).toBe(
      'Last lap to stop: box now, or the car is disqualified at the flag.',
    );
  });

  it('warns of nothing for a car that has raced on wet tyres, which is exempt', () => {
    vi.mocked(compoundsUsed).mockReturnValue(['intermediate']);

    expect(pitCallView(withRules(2, 'ana'), timeline, racingAt(50), 1, []).warningLine).toBeNull();
  });

  it('leaves every circle off when no call can be made', () => {
    expect(pitCallView(withRules(2), timeline, racingAt(50), null, [])).toMatchObject({
      callLap: null,
      heading: null,
      callLine: null,
      tyresLine: null,
      warningLine: null,
    });
  });

  it('says that new tyres fix a blown one, in place of its age', () => {
    vi.mocked(damageAt).mockReturnValue({ ...bentWing, blownTyreInSecondsPerLap: 24.5 });

    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, []).tyresLine).toBe(
      'New tyres fix the blown one.',
    );
  });

  it('adds a new front wing to what a stop costs, for the laps left after the call', () => {
    vi.mocked(damageAt).mockReturnValue(bentWing);
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);

    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, [])).toMatchObject({
      stopCost: '28.8 s',
      stopCostNote: null,
      stopCostIncludes: 'incl. new wing',
      isStopCheaper: false,
    });
    expect(vi.mocked(wingChangeInSeconds).mock.lastCall?.slice(0, 2)).toEqual([bentWing, 1]);
  });

  it('adds a penalty to what a stop costs, on top of a new front wing', () => {
    vi.mocked(damageAt).mockReturnValue(bentWing);
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);

    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, [])).toMatchObject({
      stopCost: '26.3 s',
      stopCostIncludes: 'incl. 5 s penalty',
      stopCosts: { racing: '26.3 s', behindSafetyCar: '18.0 s' },
    });
    expect(penaltyAtStopOn).toHaveBeenCalledWith(timeline, 'bea', {
      stopLap: 1,
      raceTimeInSeconds: 50,
    });
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, [])).toMatchObject({
      stopCost: '33.8 s',
      stopCostIncludes: 'incl. new wing + 5 s penalty',
    });
  });

  it("says a stop brought forward to serve a penalty is the team's, unless the player called it", () => {
    const broughtForward = {
      ...timeline,
      cars: timeline.cars.map((timed) => ({
        ...timed,
        lapStates: timed.lapStates.map((state) => ({
          ...state,
          stopForPenalty: { lap: 1, plannedForLap: 2 },
        })),
      })),
    };
    const callLine = (calls: RaceCall[]) =>
      pitCallView(withRules(2), broughtForward, racingAt(50), 1, calls).callLine;

    expect(callLine([])).toBe('Your team is boxing this lap for Hard.');
    expect(callLine([{ lap: 1, boxFor: 'hard', safetyCarCalledOnLap: null }])).toBe(
      'Boxing this lap for Hard.',
    );
  });

  it('leaves out a front wing the stop on this lap changes from what one on the next lap costs', () => {
    vi.mocked(damageAt).mockReturnValue(bentWing);
    pitCallView(withRules(2), timeline, racingAt(95), 2, []);

    /* Bea crosses the line at the end of lap 1 with none. */
    expect(vi.mocked(wingChangeInSeconds).mock.lastCall?.[0]).toBeNull();
  });

  it('gives what a stop costs when raced and with the safety car out', () => {
    const withTwoCompounds = withRules(2);
    const { circuits, balance } = withTwoCompounds.world;
    const east = circuits.find(({ id }) => id === 'east');

    expect(pitCallView(withTwoCompounds, timeline, racingAt(50), 1, []).stopCosts).toEqual({
      racing: '21.3 s',
      behindSafetyCar: '13.0 s',
    });
    expect(stopCostInSeconds).toHaveBeenCalledWith(east, balance.tyres);
    expect(safetyCarStopCostInSeconds).toHaveBeenCalledWith(east, balance, {
      isOutLapRaced: false,
    });
  });

  it('has a new front wing in both of those, while the player is racing', () => {
    vi.mocked(damageAt).mockReturnValue(bentWing);
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);

    expect(pitCallView(withRules(2), timeline, racingAt(50), 1, []).stopCosts).toEqual({
      racing: '28.8 s',
      behindSafetyCar: '20.5 s',
    });
    /* Carl has broken down. */
    expect(pitCallView(withRules(2, 'carl'), timeline, racingAt(200), null, []).stopCosts).toEqual({
      racing: '21.3 s',
      behindSafetyCar: '13.0 s',
    });
  });

  it('gives what a stop costs while the player has one to make', () => {
    const costAt = (raceTimeInSeconds: number, playerDriverId = 'bea') =>
      pitCallView(withRules(2, playerDriverId), timeline, racingAt(raceTimeInSeconds), null, [])
        .stopCost;

    expect([costAt(0), costAt(150)]).toEqual(['21.3 s', '21.3 s']);
    /* Bea takes the flag at 198 s, before Ana: there is none left to make, nor once Carl has broken down. */
    expect(costAt(198)).toBeNull();
    expect(costAt(10_000)).toBeNull();
    expect(costAt(200, 'carl')).toBeNull();
  });
});

/* Called at 150 s, on lap 2; its last lap, 4, starts at 345 s and racing is back at 525 s. */
describe('with the safety car out', () => {
  const raced = raceTimelineOf(fakeSafetyCarRaceLaps);
  const viewDuring = (raceTimeInSeconds: number) =>
    liveRaceView(career, raced, raceTimeInSeconds, true);
  const withPitRules: Career = {
    ...career,
    world: {
      ...career.world,
      balance: { ...career.world.balance, pitRules: { minimumDryCompounds: 2 } },
    },
  };
  const pitCallDuring = (raceTimeInSeconds: number, callLap: number, calls: RaceCall[] = []) =>
    pitCallView(withPitRules, raced, racingAt(raceTimeInSeconds), callLap, calls);

  beforeEach(() => {
    vi.mocked(compoundsUsed).mockReturnValue(['soft']);
    vi.mocked(lastLapBeforeCliff).mockReturnValue(12);
  });

  it('says so, and that it goes in, a lap before racing starts again', () => {
    expect(
      [149, 150, 344, 345, 524, 525].map((seconds) => viewDuring(seconds).safetyCarLine),
    ).toEqual([
      null,
      'Safety car',
      'Safety car',
      'Safety car in this lap',
      'Safety car in this lap',
      null,
    ]);
  });

  it('gives no chance of a pass, and no best for the laps it slowed', () => {
    vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0, passChance: 0.5 });

    expect(viewDuring(120).rows[1]?.passChance).toBe('50.0% (+0.00 s)');
    expect(viewDuring(160).rows[1]?.passChance).toBe('-');
    expect(viewDuring(120).rows[0]?.lastLapBest).toBe('race-best');
    expect(viewDuring(400).rows.map((row) => row.lastLapBest)).toEqual([null, null]);
    expect(viewDuring(400).fastestLap?.lap).toBe(1);
  });

  it("shows the team's stop as soon as it is out, in the plan and on the pit panel", () => {
    expect(viewDuring(149).planLine).toBe('Next stop: box on lap 5 for Hard.');
    expect(pitCallDuring(149, 2).callLine).toBe('Staying out this lap.');

    expect(viewDuring(150).planLine).toBe('Next stop: box on lap 2 for Hard.');
    expect(pitCallDuring(150, 2)).toMatchObject({
      callLine: 'Your team is boxing this lap for Hard.',
      warningLine: null,
    });
    expect(
      pitCallDuring(150, 2, [{ lap: 2, boxFor: 'hard', safetyCarCalledOnLap: null }]).callLine,
    ).toBe('Boxing this lap for Hard.');
  });

  it("says when staying out is the team's own choice, and when it is the player's", () => {
    const anasCallLine = (calls: RaceCall[]) =>
      pitCallView({ ...withPitRules, playerDriverId: 'ana' }, raced, racingAt(150), 3, calls)
        .callLine;

    expect(anasCallLine([])).toBe('Your team is staying out next lap.');
    expect(anasCallLine([{ lap: 3, boxFor: null, safetyCarCalledOnLap: 2 }])).toBe(
      'Staying out next lap.',
    );
  });

  it('makes a stop cheaper up to its last lap, on which racing starts with the out-lap', () => {
    const costOn = (raceTimeInSeconds: number, callLap: number) => {
      const panel = pitCallDuring(raceTimeInSeconds, callLap);
      return [panel.stopCost, panel.stopCostNote, panel.isStopCheaper];
    };

    expect(costOn(149, 2)).toEqual(['21.3 s', null, false]);
    expect(costOn(150, 2)).toEqual(['13.0 s', 'usually 21.3 s', true]);
    expect(vi.mocked(safetyCarStopCostInSeconds).mock.lastCall?.[2]).toEqual({
      isOutLapRaced: false,
    });
    expect(costOn(400, 4)).toEqual(['13.0 s', 'usually 21.3 s', true]);
    expect(vi.mocked(safetyCarStopCostInSeconds).mock.lastCall?.[2]).toEqual({
      isOutLapRaced: true,
    });
    /* Past the pit entry on lap 4, the next chance to stop is back in racing. */
    expect(costOn(520, 5)).toEqual(['21.3 s', null, false]);
  });

  it('has a penalty and a new front wing in what a stop costs and what it usually does', () => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);

    expect(pitCallDuring(150, 2)).toMatchObject({
      stopCost: '25.5 s',
      stopCostNote: 'usually 33.8 s',
      stopCostIncludes: 'incl. new wing + 5 s penalty',
    });
  });

  it('has a new front wing in what a stop costs and what it usually does', () => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);

    expect(pitCallDuring(150, 2)).toMatchObject({
      stopCost: '20.5 s',
      stopCostNote: 'usually 28.8 s',
      stopCostIncludes: 'incl. new wing',
      isStopCheaper: true,
    });
  });
});

describe('liveRaceView with a red flag', () => {
  const stopped = raceTimelineOf(fakeRedFlagRaceLaps);
  const at = (seconds: number) => liveRaceView(career, stopped, seconds, true);

  it('says where the race is, on the lap it stops on until the restart', () => {
    expect(
      [149, 150, 215, 230, 236].map((seconds) => [at(seconds).redFlagLine, at(seconds).lapLine]),
    ).toEqual([
      [null, 'Lap 2 of 4'],
      ['Red flag', 'Lap 2 of 4'],
      ['Race suspended', 'Lap 2 of 4'],
      ['Standing restart', 'Lap 3 of 4'],
      [null, 'Lap 3 of 4'],
    ]);
  });

  it('hides the new tyres until the restart, and then gives the gaps on the grid', () => {
    const rowAt = (seconds: number) => {
      const row = at(seconds).rows.find(({ driverId }) => driverId === 'bea');
      return [row?.compound, row?.tyreAge, row?.interval];
    };

    expect(rowAt(220)).toEqual(['soft', 1, '+2.000 s']);
    expect(rowAt(230)).toEqual(['medium', 0, '+0.500 s']);
  });

  it('times the restart lap without the wait', () => {
    expect(at(331).rows.find(({ driverId }) => driverId === 'bea')?.lastLap).toBe('1:40.500');
  });

  it('says the player plans the rest until the restart', () => {
    expect(at(150).planLine).toBe('You pick new tyres and the stops left once every car is in.');
    expect(at(230).planLine).toBe('No more stops planned.');
  });
});
