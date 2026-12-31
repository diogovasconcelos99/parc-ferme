import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compoundsUsed,
  currentCompound,
  damageLossInSecondsPerLap,
  nextCircuitIdOf,
  safetyCarStopCostInSeconds,
  stopCostInSeconds,
  stopOnLapPlanner,
  stintsOf,
  wingChangeInSeconds,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../engine';
import { stubById } from '../../testing/engineStubs';
import { fakeCareer } from '../../testing/fakeCareer';
import { fakeSafetyCarRaceLaps } from '../../testing/fakeSafetyCarRaceLaps';
import { damageAt, damageToAnswerAt, stayingOutLossOf } from './damage';
import { penaltyAtStopOn } from './penalties';
import { raceTimelineOf } from './raceTimeline';
import { pitPlansView } from './pitPlansView';

vi.mock('../../../engine');
vi.mock('./damage');
vi.mock('./penalties');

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

const planAfter = (boxFor: TyreCompound | null): Strategy => ({
  startingCompound: 'soft',
  stops: boxFor === null ? [{ lap: 5, compound: 'hard' }] : [{ lap: 2, compound: boxFor }],
});
const plansFor = (
  boxingFor: TyreCompound | null,
  {
    playerDriverId = 'bea',
    lap = 2,
    safetyCarCalledOnLap = 2,
  }: { playerDriverId?: string; lap?: number; safetyCarCalledOnLap?: number | null } = {},
) =>
  pitPlansView(
    { ...career, playerDriverId } as Career,
    timeline,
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
});

describe('pitPlansView', () => {
  it('has the race boxing leaves and the one staying out leaves, the one the car is on ticked', () => {
    expect(plansFor('hard')).toEqual([
      {
        label: 'Box for Hard',
        stints: stintsBoxing,
        note: 'Rejoin P2 or better',
        selected: true,
      },
      {
        label: 'Stay out',
        stints: stintsStayingOut,
        note: 'Next stop on lap 5',
        selected: false,
      },
    ]);
    expect(stintsOf).toHaveBeenCalledWith(planAfter('hard'), timeline.laps);
    expect(stintsOf).toHaveBeenCalledWith(planAfter(null), timeline.laps);
  });

  it('has boxing for the compound the team would pick while the car stays out', () => {
    const [boxing, stayingOut] = plansFor(null);

    expect(boxing).toMatchObject({ label: 'Box for Medium', selected: false });
    expect(stayingOut?.selected).toBe(true);
    expect(plannerFor).toHaveBeenCalledWith({
      tyresOn: { compound: 'soft', tyreAge: 1 },
      lap: 2,
      usedCompounds: ['soft'],
      damage: null,
    });
  });

  it('counts the cars a stop would put ahead, from the gaps at the call', () => {
    const anasNote = () => plansFor('hard', { playerDriverId: 'ana' })[0]?.note;

    expect(anasNote()).toBe('Rejoin P2 or better');
    vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1.5);
    expect(anasNote()).toBe('Rejoin P1');
  });

  it('says when staying out leaves no stop to make', () => {
    expect(plansFor(null, { lap: 5 })[1]?.note).toBe('No more stops');
  });

  it('says a penalty is added at the flag when staying out leaves no stop to serve it at', () => {
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);

    expect(plansFor(null, { lap: 5 })[1]?.note).toBe('5 s added at the flag');
    expect(plansFor(null)[1]?.note).toBe('Next stop on lap 5');
    expect(penaltyAtStopOn).toHaveBeenLastCalledWith(timeline, 'bea', {
      stopLap: 2,
      raceTimeInSeconds: 160,
    });
  });

  it('counts a penalty to serve in where boxing leaves the car', () => {
    vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1);
    const anasNote = () => plansFor('hard', { playerDriverId: 'ana' })[0]?.note;

    expect(anasNote()).toBe('Rejoin P1');
    vi.mocked(penaltyAtStopOn).mockReturnValue(5);
    expect(anasNote()).toBe('Rejoin P2 or better');
  });

  it('has none without a safety car or damage to answer', () => {
    expect(plansFor(null, { safetyCarCalledOnLap: null })).toEqual([]);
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
    const anasPlans = () =>
      plansFor(null, { playerDriverId: 'ana', lap: 2, safetyCarCalledOnLap: null });

    beforeEach(() => {
      vi.mocked(damageToAnswerAt).mockReturnValue(hit);
      vi.mocked(damageAt).mockReturnValue(damage);
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(0.6);
      vi.mocked(stopCostInSeconds).mockReturnValue(1);
      vi.mocked(stayingOutLossOf).mockReturnValue('Est. loss 1.8 s by lap 5');
    });

    it('has what the damage costs until the next stop, staying out', () => {
      expect(anasPlans()[1]?.note).toBe('Est. loss 1.8 s by lap 5');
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
      expect(anasPlans()[0]?.note).toBe('Rejoin P1');
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(2);
      expect(anasPlans()[0]?.note).toBe('Rejoin P2 or better');
      vi.mocked(damageLossInSecondsPerLap).mockReturnValue(0.6);
      vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
      expect(anasPlans()[0]?.note).toBe('Rejoin P2 or better');
    });

    it('gives way to the safety car, whose stop then costs a new wing too', () => {
      vi.mocked(safetyCarStopCostInSeconds).mockReturnValue(1);
      const plans = () => plansFor(null, { playerDriverId: 'ana' });

      expect(plans().map(({ note }) => note)).toEqual(['Rejoin P1', 'Next stop on lap 5']);
      vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
      expect(plans()[0]?.note).toBe('Rejoin P2 or better');
    });
  });

  it('has none for a player who is not in the race', () => {
    expect(plansFor(null, { playerDriverId: 'nobody' })).toEqual([]);
  });
});
