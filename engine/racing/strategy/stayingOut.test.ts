import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBalance } from '../../testing/fakeWorld';
import { wingChangeInSeconds } from '../on-track/damage';
import type { CarDamage, CarState, Circuit } from '../schema';
import {
  LAPS_TO_WAIT_AFTER_STAYING_OUT,
  LAPS_TO_WAIT_ON_TYRES_TOO_DRY,
  stopsAfterStayingOut,
} from './stayingOut';
import { replanStops } from './strategyOptions';
import { compoundsUsed, currentCompound, isWrongTyreForWet, lastLapBeforeCliff } from './tyres';

vi.mock('../on-track/damage');
vi.mock('./strategyOptions');
vi.mock('./tyres');

const circuit = { id: 'ring', laps: 50 } as Circuit;
const car = { tyreAge: 11 } as CarState;
const dry = { showers: [], wetnessByLap: Array<number>(50).fill(0) };
const plan = [{ lap: 30, compound: 'hard' as const }];
const bentWing: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0.6,
  blownTyreInSecondsPerLap: 0,
};
const blownTyre: CarDamage = { ...bentWing, blownTyreInSecondsPerLap: 24.5 };

/* The first lap the team may stop on, for a car that stayed out on lap 12. */
const earliestStopLapWith = (damage: CarDamage | null, forecast = dry) => {
  stopsAfterStayingOut({ circuit, lap: 12, car, damage, forecast }, fakeBalance);
  return vi.mocked(replanStops).mock.lastCall?.[5]?.earliestStopLap;
};

beforeEach(() => {
  vi.mocked(replanStops).mockReset().mockReturnValue(plan);
  vi.mocked(currentCompound).mockReturnValue('soft');
  vi.mocked(compoundsUsed).mockReturnValue(['soft']);
  vi.mocked(lastLapBeforeCliff).mockReturnValue(40);
  vi.mocked(wingChangeInSeconds).mockReturnValue(0);
  vi.mocked(isWrongTyreForWet).mockImplementation((_compound, wetness) => wetness >= 0.25);
});

describe('stopsAfterStayingOut', () => {
  it('plans the laps after the one stayed out on, on tyres a lap older, with the damage', () => {
    const input = { circuit, lap: 12, car, damage: bentWing, forecast: dry };

    expect(stopsAfterStayingOut(input, fakeBalance)).toBe(plan);
    expect(replanStops).toHaveBeenCalledExactlyOnceWith(
      { compound: 'soft', tyreAge: 12 },
      13,
      ['soft'],
      circuit,
      fakeBalance,
      { earliestStopLap: 40, damage: bentWing, forecast: dry },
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

  it("waits only a few laps with rain ahead, which the tyres' cliff says nothing about", () => {
    const wetFrom = (firstWetLap: number) => ({
      showers: [],
      wetnessByLap: dry.wetnessByLap.map((_, index) => (index + 1 === firstWetLap ? 0.4 : 0)),
    });

    expect(earliestStopLapWith(null, wetFrom(20))).toBe(12 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    expect(earliestStopLapWith(blownTyre, wetFrom(20))).toBe(13);
    expect(earliestStopLapWith(null, wetFrom(12))).toBe(40);
  });

  it('waits only two laps on a track too wet for its tyres, or about to be', () => {
    const wetOn = (firstWetLap: number, lastWetLap: number) => ({
      showers: [],
      wetnessByLap: dry.wetnessByLap.map((_, index) =>
        index + 1 >= firstWetLap && index + 1 <= lastWetLap ? 0.4 : 0.1,
      ),
    });
    const soon = 12 + LAPS_TO_WAIT_ON_TYRES_TOO_DRY;

    expect(earliestStopLapWith(null, wetOn(13, 50))).toBe(soon);
    expect(earliestStopLapWith(null, wetOn(17, 50))).toBe(soon);
    expect(earliestStopLapWith(null, wetOn(18, 50))).toBe(12 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    /* Too wet no longer: it only dries from here. */
    expect(earliestStopLapWith(null, wetOn(1, 12))).toBe(12 + LAPS_TO_WAIT_AFTER_STAYING_OUT);
    expect(vi.mocked(isWrongTyreForWet).mock.lastCall?.[0]).toBe('soft');
  });

  it('plans none after the last lap', () => {
    const input = { circuit, lap: 50, car, damage: null, forecast: dry };

    expect(stopsAfterStayingOut(input, fakeBalance)).toEqual([]);
    expect(replanStops).not.toHaveBeenCalled();
  });
});
