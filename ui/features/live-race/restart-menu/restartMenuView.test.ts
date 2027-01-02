import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  currentCompound,
  restartOutlookOf,
  restartProblems,
  restartTimeBehindFastestInSeconds,
  stintsOf,
  stopCostInSeconds,
  type RestartOutlook,
  type Strategy,
} from '../../../../engine';
import { namesOf } from '../../../shared/names';
import { fakeCareer, fakeNames } from '../../../testing/fakeCareer';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { pendingPenaltyAt } from '../timeline/penalties';
import { raceTimelineOf } from '../timeline/raceTimeline';
import { weatherStripView, type WeatherStripView } from '../weather-strip/weatherStripView';
import { restartMenuView } from './restartMenuView';

vi.mock('../../../../engine');
vi.mock('../../../shared/names');
vi.mock('../timeline/penalties');
vi.mock('../weather-strip/weatherStripView');
/* These only read what they are given, so the real functions stand in for the mocks. */
const engine = await vi.importActual<typeof import('../../../../engine')>('../../../../engine');

/* Bea, the fake career's player, came in second of two after lap 2 of 4. */
const career = fakeCareer();
const timeline = raceTimelineOf(fakeRedFlagRaceLaps);
const [redFlag] = timeline.redFlagPeriods;
if (!redFlag) throw new Error('The race has a red flag');
const teamPlan: Strategy = { startingCompound: 'medium', stops: [] };
const slower: Strategy = { startingCompound: 'hard', stops: [{ lap: 3, compound: 'soft' }] };
const estimate = { newTyreLapInSeconds: 96.8716, wearInSecondsPerLap: 0.12 };
const outlook = {
  fromLap: 3,
  forecast: {},
  usedCompounds: ['soft'],
  tyres: [
    { compound: 'soft', ...estimate, lapsBeforeCliff: 1 },
    { compound: 'medium', ...estimate, lapsBeforeCliff: 2 },
  ],
  options: [
    { strategy: teamPlan, timeBehindFastestInSeconds: 0 },
    { strategy: slower, timeBehindFastestInSeconds: 4.5 },
  ],
} as unknown as RestartOutlook;
const view = () => restartMenuView(career, timeline, redFlag, teamPlan);

beforeEach(() => {
  vi.mocked(namesOf).mockReturnValue(fakeNames);
  vi.mocked(currentCompound).mockImplementation(engine.currentCompound);
  vi.mocked(stintsOf).mockImplementation(engine.stintsOf);
  vi.mocked(restartOutlookOf).mockReturnValue(outlook);
  vi.mocked(stopCostInSeconds).mockReturnValue(21.25);
  vi.mocked(pendingPenaltyAt).mockReturnValue(0);
});

describe('restartMenuView', () => {
  it('says where the race stopped, where the player restarts and what they have raced on', () => {
    expect(view()).toMatchObject({
      year: 2027,
      round: 3,
      suspensionLine: 'Red flag on lap 2, race suspended after lap 2',
      laps: 4,
      lapsLeft: 2,
      restartPosition: 2,
      racedStints: [{ compound: 'soft', laps: 2 }],
      usedCompounds: ['soft'],
      stopCostInSeconds: 21.25,
      floorDamage: 'None',
      penalties: 'None',
    });
    expect(restartOutlookOf).toHaveBeenCalledWith(
      timeline.raceStates[2],
      'bea',
      career.world.balance,
    );
  });

  it('has the restart order with the sets the cars came in on, never the new ones', () => {
    const order = view().order.map(({ position, driverId, isPlayer, cameInOn }) => [
      position,
      driverId,
      isPlayer,
      cameInOn,
    ]);

    expect(order).toEqual([
      [1, 'ana', false, { compound: 'soft', laps: 2 }],
      [2, 'bea', true, { compound: 'soft', laps: 2 }],
    ]);
  });

  it('has the tyres over the laps left, and the plans from the restart', () => {
    const { tyres, teamPlanSummary, options } = view();

    expect(tyres.map(({ compound, cliffAfter }) => [compound, cliffAfter])).toEqual([
      ['soft', '1 laps'],
      ['medium', 'None'],
    ]);
    expect(teamPlanSummary).toBe('restart on Medium, no stops');
    expect(options[1]).toEqual({
      strategy: slower,
      summary: 'restart on Hard, box on lap 3 for Soft',
      stops: 1,
      timeBehindFastestInSeconds: 4.5,
    });
  });

  it('has the floor damage that stays and the penalty still to serve', () => {
    const damage = {
      permanentInSecondsPerLap: 0.24,
      frontWingInSecondsPerLap: 0,
      blownTyreInSecondsPerLap: 0,
    };
    const raceStates = timeline.raceStates.map((state) => ({
      ...state,
      cars: state.cars.map((car) => ({ ...car, damage })),
    }));
    vi.mocked(pendingPenaltyAt).mockReturnValue(5);

    expect(restartMenuView(career, { ...timeline, raceStates }, redFlag, teamPlan)).toMatchObject({
      floorDamage: '+0.2 s per lap',
      penalties: '5 s to serve',
    });
  });

  it('has the forecast from the restart lap only when wet tyres are on offer', () => {
    const strip = { trackNow: 'wet' } as WeatherStripView;
    vi.mocked(weatherStripView).mockReturnValue(strip);
    expect(view().weather).toBeNull();

    const tyres = [{ compound: 'wet', ...estimate, lapsBeforeCliff: 30 }] as const;
    vi.mocked(restartOutlookOf).mockReturnValue({ ...outlook, tyres });
    expect(view().weather).toBe(strip);
    expect(weatherStripView).toHaveBeenLastCalledWith(
      timeline,
      { lap: 3, finished: false },
      career.world.balance.tyres.wetTrack,
    );
  });

  it('times a plan against the fastest, unless it has problems', () => {
    vi.mocked(restartProblems).mockReturnValue([]);
    vi.mocked(restartTimeBehindFastestInSeconds).mockReturnValue(3.5);
    expect(view().checkPlan(slower)).toEqual({ problems: [], timeBehindFastestInSeconds: 3.5 });

    vi.mocked(restartProblems).mockReturnValue(['Too few compounds']);
    expect(view().checkPlan(slower)).toEqual({
      problems: ['Too few compounds'],
      timeBehindFastestInSeconds: null,
    });
  });

  it('refuses a player whose car did not come in', () => {
    const out = fakeCareer({ playerDriverId: 'carl' });

    expect(() => restartMenuView(out, timeline, redFlag, teamPlan)).toThrow(RangeError);
  });
});
