import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBalance } from '../testing/fakeWorld';
import { wingChangeInSeconds } from './damage';
import type { CarDamage, CarState, Circuit } from './schema';
import { LAPS_TO_WAIT_AFTER_STAYING_OUT, stopsAfterStayingOut } from './stayingOut';
import { replanStops } from './strategyOptions';
import { compoundsUsed, currentCompound, lastLapBeforeCliff } from './tyres';

vi.mock('./damage');
vi.mock('./strategyOptions');
vi.mock('./tyres');

const circuit = { id: 'ring', laps: 50 } as Circuit;
const car = { tyreAge: 11 } as CarState;
const plan = [{ lap: 30, compound: 'hard' as const }];
const bentWing: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0.6,
  blownTyreInSecondsPerLap: 0,
};
const blownTyre: CarDamage = { ...bentWing, blownTyreInSecondsPerLap: 24.5 };

/* The first lap the team may stop on, for a car that stayed out on lap 12. */
const earliestStopLapWith = (damage: CarDamage | null) => {
  stopsAfterStayingOut({ circuit, lap: 12, car, damage }, fakeBalance);
  return vi.mocked(replanStops).mock.lastCall?.[5]?.earliestStopLap;
};

beforeEach(() => {
  vi.mocked(replanStops).mockReset().mockReturnValue(plan);
  vi.mocked(currentCompound).mockReturnValue('soft');
  vi.mocked(compoundsUsed).mockReturnValue(['soft']);
  vi.mocked(lastLapBeforeCliff).mockReturnValue(40);
  vi.mocked(wingChangeInSeconds).mockReturnValue(0);
});

describe('stopsAfterStayingOut', () => {
  it('plans the laps after the one stayed out on, on tyres a lap older, with the damage', () => {
    expect(stopsAfterStayingOut({ circuit, lap: 12, car, damage: bentWing }, fakeBalance)).toBe(
      plan,
    );
    expect(replanStops).toHaveBeenCalledExactlyOnceWith(
      { compound: 'soft', tyreAge: 12 },
      13,
      ['soft'],
      circuit,
      fakeBalance,
      { earliestStopLap: 40, damage: bentWing },
    );
  });

  it("waits for the tyres' cliff, or a few laps once past it", () => {
    expect(earliestStopLapWith(null)).toBe(40);
    vi.mocked(lastLapBeforeCliff).mockReturnValue(12);
    expect(earliestStopLapWith(null)).toBe(12 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
  });

  it('waits only a few laps with a front wing worth changing', () => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);

    expect(earliestStopLapWith(bentWing)).toBe(12 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    expect(vi.mocked(wingChangeInSeconds).mock.lastCall?.slice(0, 2)).toEqual([bentWing, 33]);
    vi.mocked(lastLapBeforeCliff).mockReturnValue(14);
    expect(earliestStopLapWith(bentWing)).toBe(14);
  });

  it('may stop on the very next lap with a blown tyre', () => {
    expect(earliestStopLapWith(blownTyre)).toBe(13);
  });

  it('plans none after the last lap', () => {
    expect(stopsAfterStayingOut({ circuit, lap: 50, car, damage: null }, fakeBalance)).toEqual([]);
    expect(replanStops).not.toHaveBeenCalled();
  });
});
