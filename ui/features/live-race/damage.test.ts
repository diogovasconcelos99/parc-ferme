import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  damageLossInSecondsPerLap,
  lapIncidentsOf,
  wingChangeInSeconds,
  withDamage,
  type CarDamage,
  type Career,
  type RaceState,
} from '../../../engine';
import {
  damageAt,
  damageFigureOf,
  damageNameOf,
  damagesOf,
  damageToAnswerAt,
  stayingOutLossOf,
} from './damage';
import type { CarTimeline } from './raceTimeline';

vi.mock('../../../engine');

const damageOf = (overrides: Partial<CarDamage>): CarDamage => ({
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 0,
  blownTyreInSecondsPerLap: 0,
  ...overrides,
});
const balance = {} as Career['world']['balance']['damage'];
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
  /* Ana loses time and Bea is damaged as well, on lap 2 of a race of so many. */
  const damageOnLap2 = (damage: CarDamage, laps = 5) => {
    const unhurt = { retired: false, lostTimeInSeconds: 3 };
    vi.mocked(lapIncidentsOf).mockImplementation(({ lapsCompleted }) =>
      lapsCompleted === 2
        ? [
            {
              kind: 'contact',
              timeInSeconds: 130,
              share: 0.4,
              harmedCars: [
                { driverId: 'ana', ...unhurt },
                { driverId: 'bea', ...unhurt, damage },
              ],
            },
          ]
        : [],
    );
    const raceStates = [0, 1, 2].map(
      (lapsCompleted) => ({ lapsCompleted, circuit: { laps } }) as RaceState,
    );
    return damagesOf(raceStates, balance);
  };

  beforeEach(() => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(0);
  });

  it('has each car a contact damaged, on its lap and at its time', () => {
    expect(damageOnLap2(bentWing)).toEqual([
      {
        driverId: 'bea',
        lap: 2,
        timeInSeconds: 130,
        share: 0.4,
        damage: bentWing,
        lostTimeInSeconds: 3,
        isWorthBoxingFor: false,
      },
    ]);
  });

  it('is worth boxing for when a stop on the lap puts any of it right', () => {
    const isWorthIt = (damage: CarDamage, laps?: number) =>
      damageOnLap2(damage, laps)[0]?.isWorthBoxingFor;

    expect(isWorthIt(blownTyre)).toBe(true);
    /* No stop can be made on the last lap. */
    expect(isWorthIt(blownTyre, 2)).toBe(false);
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);
    expect(isWorthIt(bentWing)).toBe(true);
    expect(wingChangeInSeconds).toHaveBeenLastCalledWith(bentWing, 3, balance);
  });
});

describe('damageToAnswerAt', () => {
  const hit = {
    driverId: 'bea',
    lap: 2,
    timeInSeconds: 130,
    share: 0.4,
    damage: blownTyre,
    lostTimeInSeconds: 3,
    isWorthBoxingFor: true,
  };
  const answerAt = (raceTimeInSeconds: number, lap = 2, damage = hit) =>
    damageToAnswerAt({ damages: [damage] }, 'bea', lap, raceTimeInSeconds);

  it('is what a contact has done to the car on the lap, once it has happened', () => {
    expect(answerAt(129)).toBeUndefined();
    expect(answerAt(130)).toBe(hit);
    expect(answerAt(130, 3)).toBeUndefined();
  });

  it('is none for damage not worth boxing for, or done to another car', () => {
    expect(answerAt(130, 2, { ...hit, isWorthBoxingFor: false })).toBeUndefined();
    expect(answerAt(130, 2, { ...hit, driverId: 'ana' })).toBeUndefined();
  });
});

describe('stayingOutLossOf', () => {
  const lossOf = (damage: CarDamage, nextStopLap: number | null) =>
    stayingOutLossOf(damage, { lap: 12, nextStopLap, laps: 22 }, balance);

  it('adds up the laps after this one until the stop that puts it right', () => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(7.5);

    expect(lossOf(bentWing, 19)).toBe('Est. loss 4.2 s by lap 19');
    expect(lossOf(blownTyre, 13)).toBe('Est. loss 24.5 s by lap 13');
    expect(wingChangeInSeconds).toHaveBeenCalledWith(bentWing, 3, balance);
  });

  it('runs to the flag for a front wing no stop changes', () => {
    vi.mocked(wingChangeInSeconds).mockReturnValue(0);

    expect(lossOf(bentWing, null)).toBe('Est. loss 6.0 s by the flag');
    expect(lossOf(bentWing, 19)).toBe('Est. loss 6.0 s by the flag');
  });

  it('leaves out permanent damage, which boxing would not save', () => {
    expect(lossOf({ ...blownTyre, permanentInSecondsPerLap: 0.5 }, 13)).toBe(
      'Est. loss 24.5 s by lap 13',
    );
  });
});

describe('damageAt', () => {
  const hitOnLap2 = {
    driverId: 'bea',
    lap: 2,
    timeInSeconds: 130,
    share: 0.4,
    damage: blownTyre,
    lostTimeInSeconds: 0,
    isWorthBoxingFor: true,
  };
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
