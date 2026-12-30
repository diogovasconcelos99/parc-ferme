import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  damageLossInSecondsPerLap,
  lapIncidentsOf,
  withDamage,
  type CarDamage,
  type RaceState,
} from '../../../engine';
import { damageAt, damageFigureOf, damageNameOf, damagesOf } from './damage';
import type { CarTimeline } from './raceTimeline';

vi.mock('../../../engine');

const damageOf = (overrides: Partial<CarDamage>): CarDamage => ({
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0,
  blownTyreInSecondsPerLap: 0,
  ...overrides,
});
const bentWing = damageOf({ frontWingInSecondsPerLap: 0.6 });
const blownTyre = damageOf({ blownTyreInSecondsPerLap: 24.5 });
const everything = damageOf({
  permanentInSecondsPerLap: 0.3,
  frontWingInSecondsPerLap: 0.6,
  blownTyreInSecondsPerLap: 24.5,
});

beforeEach(() => {
  vi.mocked(damageLossInSecondsPerLap).mockReturnValue(0.64);
});

describe('damageNameOf', () => {
  it('names each kind of damage, and says when it is permanent', () => {
    expect(damageNameOf(bentWing)).toBe('front wing');
    expect(damageNameOf(blownTyre)).toBe('blown tyre');
    expect(damageNameOf(damageOf({ permanentInSecondsPerLap: 0.3 }))).toBe('permanent damage');
  });
});

describe('damageFigureOf', () => {
  it('is what the damage costs on every lap, and its kinds', () => {
    expect(damageFigureOf(bentWing)).toEqual({
      lossPerLap: '0.6 s',
      kinds: 'front wing',
      severity: 'damaged',
    });
    expect(damageLossInSecondsPerLap).toHaveBeenCalledWith(bentWing);
  });

  it('lists every kind a car has, and a blown tyre as critical', () => {
    expect(damageFigureOf(everything)).toMatchObject({
      kinds: 'front wing, blown tyre, permanent',
      severity: 'critical',
    });
  });

  it('says so when there is none', () => {
    expect(damageFigureOf(null)).toEqual({ lossPerLap: 'None', kinds: null, severity: 'none' });
  });
});

describe('damagesOf', () => {
  it('has each car a contact damaged, on its lap and at its time', () => {
    const unhurt = { retired: false, lostTimeInSeconds: 3 };
    vi.mocked(lapIncidentsOf).mockImplementation(({ lapsCompleted }) =>
      lapsCompleted === 2
        ? [
            {
              kind: 'contact',
              timeInSeconds: 130,
              harmedCars: [
                { driverId: 'ana', ...unhurt },
                { driverId: 'bea', ...unhurt, damage: bentWing },
              ],
            },
          ]
        : [],
    );
    const raceStates = [0, 1, 2].map((lapsCompleted) => ({ lapsCompleted }) as RaceState);

    expect(damagesOf(raceStates)).toEqual([
      { driverId: 'bea', lap: 2, timeInSeconds: 130, damage: bentWing },
    ]);
  });
});

describe('damageAt', () => {
  const hitOnLap2 = { driverId: 'bea', lap: 2, timeInSeconds: 130, damage: blownTyre };
  /* Bea crossed the line at the end of lap 1 with a bent wing, and of lap 2 with nothing. */
  const beaAt = (raceTimeInSeconds: number, lapsCompleted: number, damages = [hitOnLap2]) =>
    damageAt(
      { damages },
      {
        car: {
          entry: { driverId: 'bea' },
          lapStates: [{ damage: null }, { damage: bentWing }, { damage: null }],
        } as unknown as CarTimeline,
        lapsCompleted,
      },
      raceTimeInSeconds,
    );

  beforeEach(() => {
    vi.mocked(withDamage).mockReturnValue(everything);
  });

  it('adds what a contact does as it happens, before the car next crosses the line', () => {
    expect(beaAt(129, 1)).toBe(bentWing);
    expect(beaAt(130, 1)).toBe(everything);
    expect(withDamage).toHaveBeenCalledExactlyOnceWith(bentWing, blownTyre);
  });

  it('is what the car has at the line from there on, so a stop puts it right', () => {
    expect(beaAt(200, 2)).toBeNull();
  });

  it("leaves out other cars' damage", () => {
    expect(beaAt(130, 1, [{ ...hitOnLap2, driverId: 'ana' }])).toBe(bentWing);
  });
});
