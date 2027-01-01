import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compoundsUsed,
  currentCompound,
  damageLossInSecondsPerLap,
  forecastOf,
  isChangeForWeather,
  nextCircuitIdOf,
  planTimeInSeconds,
  safetyCarStopCostInSeconds,
  stopCostInSeconds,
  stopOnLapPlanner,
  stintsOf,
  wetnessOnLap,
  wingChangeInSeconds,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../../engine';
import { stubById } from '../../../testing/engineStubs';
import { fakeCareer } from '../../../testing/fakeCareer';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { damageAt, damageToAnswerAt, stayingOutLossOf } from '../timeline/damage';
import { penaltyAtStopOn } from '../timeline/penalties';
import { raceTimelineOf, type RaceTimeline } from '../timeline/raceTimeline';
import { pitPlansView } from './pitPlansView';

vi.mock('../../../../engine');
vi.mock('../timeline/damage');
vi.mock('../timeline/penalties');

/* Called at 150 s, on lap 2 of 6, with Ana leading Bea by 2 s. */
const timeline = raceTimelineOf(fakeSafetyCarRaceLaps);
const career = fakeCareer();
const plannerFor = vi.fn();
const stintsBoxing: Stint[] = [
  { compound: 'soft', laps: 2 },
  { compound: 'hard', laps: 4 },
];
const stintsStayingOut: Stint[] = [
  { compound: 'soft', laps: 5 },
  { compound: 'hard', laps: 1 },
];

const planAfter = vi.fn<Parameters<typeof pitPlansView>[4]>((boxFor): Strategy => ({
  startingCompound: 'soft',
  stops: boxFor === null ? [{ lap: 5, compound: 'hard' }] : [{ lap: 2, compound: boxFor }],
}));
const isForWet = (compound: TyreCompound) => compound === 'intermediate' || compound === 'wet';
const plansFor = (
  boxingFor: TyreCompound | null,
  {
    playerDriverId = 'bea',
    lap = 2,
    safetyCarCalledOnLap = 2,
    shown = timeline,
  }: {
    playerDriverId?: string;
    lap?: number;
    safetyCarCalledOnLap?: number | null;
    shown?: RaceTimeline;
  } = {},
) =>
  pitPlansView(
    { ...career, playerDriverId } as Career,
    shown,
    { lap, safetyCarCalledOnLap },
    { boxingFor, raceTimeInSeconds: 160 },
    planAfter,
  );

beforeEach(() => {
  stubById();
  vi.mocked(currentCompound).mockReturnValue('soft');
  vi.mocked(nextCircuitIdOf).mockReturnValue('north');
  vi.mocked(stintsOf).mockImplementation(({ stops }) =>
    stops[0]?.lap === 2 ? stintsBoxing : stintsStayingOut,
  );
  vi.mocked(compoundsUsed).mockReturnValue(['soft']);
  vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(13);
  vi.mocked(wingChangeInSeconds).mockReturnValue(0);
  vi.mocked(damageAt).mockReturnValue(null);
  vi.mocked(penaltyAtStopOn).mockReturnValue(0);
  vi.mocked(damageToAnswerAt).mockReturnValue(undefined);
  plannerFor.mockReturnValue({ stops: [{ lap: 2, compound: 'medium' }], gainInSeconds: -3 });
  vi.mocked(stopOnLapPlanner).mockReturnValue(plannerFor);
  vi.mocked(isChangeForWeather).mockImplementation((from, to) => isForWet(from) !== isForWet(to));
  vi.mocked(forecastOf).mockReturnValue({ showers: [], wetnessByLap: [0, 0, 0, 0.5, 0.5, 0.5] });
  vi.mocked(wetnessOnLap).mockImplementation((_weather, lap) => (lap < 4 ? 0 : 0.5));
  planAfter.mockClear();
});

describe('pitPlansView', () => {
  it('has the race boxing leaves and the one staying out leaves, the one the car is on ticked', () => {
    expect(plansFor('hard')).toEqual({
      boxing: {
        stints: stintsBoxing,
        note: 'Rejoin P2 or better. Stop cheaper now.',
        selected: true,
      },
      stayingOut: { stints: stintsStayingOut, note: 'Next stop on lap 5.', selected: false },
    });
    const runsLap = { runsLap: true };
    expect(planAfter.mock.calls).toEqual([
      [null, runsLap],
      ['hard', runsLap],
    ]);
    expect(stintsOf).toHaveBeenCalledWith(planAfter('hard', runsLap), timeline.laps);
    expect(stintsOf).toHaveBeenCalledWith(planAfter(null, runsLap), timeline.laps);
  });

  it('has boxing for the compound the team would pick while the car stays out', () => {
    const plans = plansFor(null);

    expect(plans?.boxing.selected).toBe(false);
    expect(plans?.stayingOut.selected).toBe(true);
    expect(planAfter).toHaveBeenCalledWith('medium', { runsLap: true });
    expect(plannerFor).toHaveBeenCalledWith({
      tyresOn: { compound: 'soft', tyreAge: 1 },
      lap: 2,
      usedCompounds: ['soft'],
      damage: null,
    });
  });

  it('counts the cars a stop would put ahead, from the gaps at the call', () => {
    const anasNote = () => plansFor('hard', { playerDriverId: 'ana' })?.boxing.note;

    expect(anasNote()).toBe('Rejoin P2 or better. Stop cheaper now.');
    vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1.5);
    expect(anasNote()).toBe('Rejoin P1. Stop cheaper now.');
  });

  it('says when staying out leaves no stop to make', () => {
    expect(plansFor(null, { lap: 5 })?.stayingOut.note).toBe('No more stops.');
  });

  it('says a penalty is added at the flag when staying out leaves no stop to serve it at', () => {
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);

    expect(plansFor(null, { lap: 5 })?.stayingOut.note).toBe('5 s added at the flag.');
    expect(plansFor(null)?.stayingOut.note).toBe('Next stop on lap 5.');
    expect(penaltyAtStopOn).toHaveBeenLastCalledWith(timeline, 'bea', {
      stopLap: 2,
      raceTimeInSeconds: 160,
    });
  });

  it('counts a penalty to serve in where boxing leaves the car', () => {
    vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1);
    const anasNote = () => plansFor('hard', { playerDriverId: 'ana' })?.boxing.note;

    expect(anasNote()).toBe('Rejoin P1. Stop cheaper now.');
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);
    expect(anasNote()).toBe('Rejoin P2 or better. Stop cheaper now, 5 s penalty.');
  });

  it('has none without a safety car, damage or the weather to answer', () => {
    expect(plansFor(null, { safetyCarCalledOnLap: null })).toBeNull();
  });

  describe("about damage to the player's car", () => {
    const damage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0.6,
      blownTyreInSecondsPerLap: 0,
    };
    /* Ana is hit at 100 s, two seconds ahead of Bea. */
    const hit = {
      driverId: 'ana',
      lap: 2,
      timeInSeconds: 100,
      share: 0.5,
      damage,
      lostTimeInSeconds: 0.1,
      isWorthBoxingFor: true,
    };
    /* The safety car of the fake race would make the stop cheaper. */
    const shown = { ...timeline, safetyCarPeriods: [] };
    const anasPlans = () =>
      plansFor(null, { playerDriverId: 'ana', lap: 2, safetyCarCalledOnLap: null, shown });

    beforeEach(() => {
      vi.mocked(damageToAnswerAt).mockReturnValue(hit);
      vi.mocked(damageAt).mockReturnValue(damage);
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(0.6);
      vi.mocked(stopCostInSeconds).mockReturnValue(1);
      vi.mocked(stayingOutLossOf).mockReturnValue('Est. loss 1.8 s by lap 5');
      plannerFor.mockReturnValue(null);
    });

    it('has what the damage costs until the next stop, staying out', () => {
      expect(anasPlans()?.stayingOut.note).toBe('Est. loss 1.8 s by lap 5.');
      expect(stayingOutLossOf).toHaveBeenCalledWith(
        damage,
        { lap: 2, nextStopLap: 5, laps: 6 },
        career.world.balance.damage,
      );
    });

    it('counts the damage in the stop the team would make', () => {
      anasPlans();

      expect(plannerFor).toHaveBeenLastCalledWith(expect.objectContaining({ lap: 2, damage }));
    });

    it('counts the new wing, the time lost and the slower lap in where boxing leaves the car', () => {
      /* A 1 s stop, 0.1 s lost and half a lap at 0.6 s keep Ana ahead of Bea. */
      expect(anasPlans()?.boxing.note).toBe('Rejoin P1.');
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(2);
      expect(anasPlans()?.boxing.note).toBe('Rejoin P2 or better.');
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(0.6);
      vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
      expect(anasPlans()?.boxing.note).toBe('Rejoin P2 or better. New wing.');
    });

    it('gives way to the safety car, whose stop then costs a new wing too', () => {
      vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1);
      const plans = () => plansFor(null, { playerDriverId: 'ana' });

      expect(plans()?.boxing.note).toBe('Rejoin P1. Stop cheaper now.');
      vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
      expect(plans()?.boxing.note).toBe('Rejoin P2 or better. Stop cheaper now, new wing.');
    });
  });

  it('has none for a player who is not in the race', () => {
    expect(plansFor(null, { playerDriverId: 'nobody' })).toBeNull();
  });

  describe('about the weather', () => {
    const forRain = {
      lap: 2,
      from: 'soft',
      compound: 'intermediate',
      timeInSeconds: 102,
      isAsked: true,
    } as const;
    /* The safety car of the fake race would make the stop cheaper. */
    const inRacing = { ...timeline, safetyCarPeriods: [], weatherCalls: [forRain] };
    const forWeather = (
      boxingFor: TyreCompound | null = 'intermediate',
      options: Parameters<typeof plansFor>[1] = { safetyCarCalledOnLap: null, shown: inRacing },
    ) => plansFor(boxingFor, options);
    /* Staying out takes this much longer than boxing now. */
    const losing = (seconds: number) =>
      vi
        .mocked(planTimeInSeconds)
        .mockImplementation(({ stops }) => (stops[0]?.lap === 2 ? 100 : 100 + seconds));

    beforeEach(() => {
      vi.mocked(stopCostInSeconds).mockReturnValue(20);
      losing(3.72);
    });

    it('says why to box, when the team asks again and what waiting costs', () => {
      expect(forWeather()).toMatchObject({
        boxing: { note: 'Rejoin P2 or better. Track wet from lap 4.', selected: true },
        stayingOut: {
          note: 'Your team asks again on lap 5, est. 3.7 s lost by then.',
          selected: false,
        },
      });
      /* The lap has only started, so nothing of it is given away. */
      expect(planAfter.mock.calls.every(([, { runsLap }]) => !runsLap)).toBe(true);
    });

    it('leaves out a loss too small to show', () => {
      losing(0.04);

      expect(forWeather()?.stayingOut.note).toBe('Your team asks again on lap 5.');
    });

    it("keeps to the team's tyre for boxing once the player stays out, and for what waiting costs", () => {
      forWeather(null);
      expect(planAfter).toHaveBeenCalledWith('intermediate', { runsLap: false });

      planAfter.mockClear();
      const plans = forWeather('medium');
      expect(plans?.boxing.note).toBe('Rejoin P2 or better.');
      expect(plans?.stayingOut.note).toContain('est. 3.7 s lost');
      expect(planAfter).toHaveBeenCalledWith('medium', { runsLap: false });
      expect(planAfter).toHaveBeenCalledWith('intermediate', { runsLap: false });
    });

    it('is one choice with the safety car, a new wing and a penalty', () => {
      vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
      vi.mocked(penaltyAtStopOn).mockReturnValue(5);

      expect(
        forWeather('intermediate', { shown: { ...timeline, weatherCalls: [forRain] } }),
      ).toMatchObject({
        boxing: {
          note: 'Rejoin P2 or better. Track wet from lap 4, stop cheaper now, new wing, 5 s penalty.',
        },
        stayingOut: { note: 'Your team asks again on lap 5, est. 3.7 s lost by then.' },
      });
      expect(planAfter).toHaveBeenCalledWith('intermediate', { runsLap: true });
    });

    it('has none before the car starts the lap', () => {
      const later = { ...inRacing, weatherCalls: [{ ...forRain, timeInSeconds: 161 }] };

      expect(forWeather('intermediate', { safetyCarCalledOnLap: null, shown: later })).toBeNull();
    });
  });
});
