import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  endsFightBack,
  fightBackStartedByPass,
  lapIncidentsOf,
  passOddsOnNextLap,
  type Career,
  type CarState,
  type RaceState,
} from '../../../../engine';
import { car, raceRoundEast } from '../../../testing/fakeRaceState';
import { fightBacksOf } from './fightBacks';
import { raceTimelineOf, type TimelinePass } from './raceTimeline';

vi.mock('../../../../engine');

type RaceBalance = Career['world']['balance'];

/* Three cars a second apart at the line after lap 1, in the order A, B, C. */
const state = raceRoundEast(3);
const field = (laps: number, overrides: Record<string, Partial<CarState>> = {}) =>
  ['a', 'b', 'c'].map((driverId, gridSlot) =>
    car(driverId, gridSlot, { raceTimeInSeconds: 100 * laps + gridSlot, ...overrides[driverId] }),
  );
const balance = {
  overtaking: { battles: { fightBack: { advantageInSeconds: 1, laps: 3 } } },
} as unknown as RaceBalance;

/* A pass on lap 2, at the spot half way round, at 150 s unless given. */
const pass = (
  attackerDriverId: string,
  defenderDriverId: string,
  attackerTimeInSeconds = 150,
): TimelinePass => ({
  lap: 2,
  share: 0.5,
  attackerDriverId,
  defenderDriverId,
  attackerTimeInSeconds,
  defenderTimeInSeconds: attackerTimeInSeconds + 0.4,
  pointsBefore: 0,
  approachShare: 0.47,
  attackerApproachInSeconds: attackerTimeInSeconds,
  defenderApproachInSeconds: attackerTimeInSeconds,
});

function fightBacksAt(
  raceTimeInSeconds: number,
  passes: readonly TimelinePass[],
  laps: RaceState[] = [state(1, field(1)), state(2, field(2))],
  raceBalance = balance,
) {
  const [afterOne, afterTwo] = laps;
  const timeline = {
    ...raceTimelineOf([state(0, field(0)), afterOne as RaceState, afterTwo as RaceState]),
    passes,
  };
  const fightBacks = fightBacksOf({
    timeline,
    lapsCompleted: 1,
    raceTimeInSeconds,
    circuit: (afterOne as RaceState).circuit,
    balance: raceBalance,
  });
  return Object.fromEntries(
    [...fightBacks].map(([driverId, fightBack]) => [driverId, fightBack?.againstDriverId ?? null]),
  );
}

const fighting = { fightBack: { againstDriverId: 'a', lapsLeft: 2 } };
const withB = (afterTwo: Partial<CarState> = {}) => [
  state(1, field(1, { b: fighting })),
  state(2, field(2, { b: afterTwo })),
];

const contactHarmingB = {
  kind: 'contact',
  timeInSeconds: 155,
  share: 0.5,
  harmedCars: [{ driverId: 'b', retired: false, lostTimeInSeconds: 6 }],
} as const;

beforeEach(() => {
  vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0.2, passChance: 0.1 });
  vi.mocked(fightBackStartedByPass).mockReturnValue(undefined);
  vi.mocked(lapIncidentsOf).mockReturnValue([]);
  vi.mocked(endsFightBack).mockReturnValue(true);
});

describe('fightBacksOf', () => {
  it('keeps the fight-backs the lap started with while no pass touches them', () => {
    expect(fightBacksAt(149, [pass('c', 'b')], withB())).toEqual({ a: null, b: 'a', c: null });
    expect(fightBacksAt(150, [{ ...pass('b', 'a'), lap: 3 }], withB())).toMatchObject({ b: 'a' });
  });

  it('has a quicker car fight back from the moment it is passed, and no longer once back past', () => {
    /* C is the slower one: B is quicker than it. */
    vi.mocked(passOddsOnNextLap).mockReturnValueOnce({ advantageInSeconds: -0.2, passChance: 0 });
    vi.mocked(fightBackStartedByPass).mockReturnValueOnce({ againstDriverId: 'c', lapsLeft: 3 });
    const passes = [pass('c', 'b'), pass('b', 'c', 160)];

    expect(fightBacksAt(150, passes)).toMatchObject({ b: 'c' });
    expect(vi.mocked(fightBackStartedByPass).mock.calls[0]?.[0]).toMatchObject({
      attackerDriverId: 'c',
      isDefenderQuicker: true,
    });

    vi.mocked(passOddsOnNextLap).mockReturnValueOnce({ advantageInSeconds: -0.2, passChance: 0 });
    vi.mocked(fightBackStartedByPass).mockReturnValueOnce({ againstDriverId: 'c', lapsLeft: 3 });
    expect(fightBacksAt(160, passes)).toMatchObject({ b: null });
  });

  it('keeps the fight-back of a car that boxes on the lap, so a stop changes nothing before it', () => {
    const stopsMade = [{ lap: 2, compound: 'hard' }] as const;

    expect(fightBacksAt(150, [], withB({ stopsMade }))).toMatchObject({ b: 'a' });
  });

  it('drops the fight-back of a car a contact harms, once the clock reaches it', () => {
    vi.mocked(lapIncidentsOf).mockReturnValue([contactHarmingB]);

    expect(fightBacksAt(154, [], withB())).toMatchObject({ b: 'a' });
    expect(fightBacksAt(155, [], withB())).toMatchObject({ b: null });
  });

  it('keeps the fight-back of a car a contact only damages', () => {
    const damage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 0.6,
      blownTyreInSecondsPerLap: 0,
    };
    const harmedCars = [{ driverId: 'b', retired: false, lostTimeInSeconds: 0, damage }];
    vi.mocked(lapIncidentsOf).mockReturnValue([{ ...contactHarmingB, harmedCars }]);

    expect(fightBacksAt(155, [], withB())).toMatchObject({ b: 'a' });
  });

  it('keeps it after an incident that ends no fight-back', () => {
    vi.mocked(lapIncidentsOf).mockReturnValue([contactHarmingB]);
    vi.mocked(endsFightBack).mockReturnValue(false);

    expect(fightBacksAt(155, [], withB())).toMatchObject({ b: 'a' });
    expect(endsFightBack).toHaveBeenCalledWith('contact');
  });

  it('replays incidents and passes in the order they came', () => {
    vi.mocked(lapIncidentsOf).mockReturnValue([contactHarmingB]);
    vi.mocked(fightBackStartedByPass).mockReturnValue({ againstDriverId: 'c', lapsLeft: 3 });

    expect(fightBacksAt(160, [pass('c', 'b', 160)], withB())).toMatchObject({ b: 'c' });
    expect(fightBacksAt(160, [pass('c', 'b', 150)], withB())).toMatchObject({ b: null });
  });

  it('starts none in a race without battles', () => {
    const withoutBattles = { overtaking: {} } as unknown as RaceBalance;

    expect(fightBacksAt(150, [pass('c', 'b')], withB(), withoutBattles)).toMatchObject({ b: 'a' });
    expect(fightBackStartedByPass).not.toHaveBeenCalled();
  });
});
