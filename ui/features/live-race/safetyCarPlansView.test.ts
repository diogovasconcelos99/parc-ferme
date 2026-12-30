import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compoundsUsed,
  currentCompound,
  nextCircuitIdOf,
  safetyCarStopCostInSeconds,
  stopOnLapPlanner,
  stintsOf,
  type Career,
  type Stint,
  type Strategy,
  type TyreCompound,
} from '../../../engine';
import { stubById } from '../../testing/engineStubs';
import { fakeCareer } from '../../testing/fakeCareer';
import { fakeSafetyCarRaceLaps } from '../../testing/fakeSafetyCarRaceLaps';
import { raceTimelineOf } from './raceTimeline';
import { safetyCarPlansView } from './safetyCarPlansView';

vi.mock('../../../engine');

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
  { playerDriverId = 'bea', lap = 2 }: { playerDriverId?: string; lap?: number } = {},
) =>
  safetyCarPlansView(
    { ...career, playerDriverId } as Career,
    timeline,
    { lap, safetyCarCalledOnLap: 2 },
    boxingFor,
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
  plannerFor.mockReturnValue({ stops: [{ lap: 2, compound: 'medium' }], gainInSeconds: -3 });
  vi.mocked(stopOnLapPlanner).mockReturnValue(plannerFor);
});

describe('safetyCarPlansView', () => {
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

  it('has none for a player who is not in the race', () => {
    expect(plansFor(null, { playerDriverId: 'nobody' })).toEqual([]);
  });
});
