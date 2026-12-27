import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fightBackStartedByPass,
  passOddsOnNextLap,
  timeAtSpotInSeconds,
  type Career,
  type CarState,
  type RaceState,
} from '../../../engine';
import { car, raceRoundEast } from '../../testing/fakeRaceState';
import { passPairsOf } from './passPairs';
import { raceTimelineOf, type TimelinePass } from './raceTimeline';

vi.mock('../../../engine');

type RaceBalance = Career['world']['balance'];

/* Four cars a second apart at the line after lap 1, in the order A, B, C, D. */
const state = raceRoundEast(3);
const field = (laps: number, overrides: Record<string, Partial<CarState>> = {}) =>
  ['a', 'b', 'c', 'd'].map((driverId, gridSlot) =>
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

/* Each car's time at the spot, by driver id. */
const SPOT_TIMES: Record<string, number> = { a: 150.8, b: 151.2, c: 150.4, d: 152 };

function pairsAt(
  raceTimeInSeconds: number,
  passes: readonly TimelinePass[],
  laps: RaceState[] = [state(1, field(1)), state(2, field(2))],
) {
  const [afterOne, afterTwo] = laps;
  const timeline = {
    ...raceTimelineOf([state(0, field(0)), afterOne as RaceState, afterTwo as RaceState]),
    passes,
  };
  const pairs = passPairsOf({
    timeline,
    lapsCompleted: 1,
    raceTimeInSeconds,
    circuit: (afterOne as RaceState).circuit,
    balance,
  });
  return Object.fromEntries(
    [...pairs].map(([driverId, { car: chaser, ahead }]) => [
      driverId,
      {
        aheadId: ahead?.entry.driverId ?? null,
        times: [chaser.raceTimeInSeconds, ahead?.raceTimeInSeconds],
        fightingBack: chaser.fightBack?.againstDriverId ?? null,
      },
    ]),
  );
}

beforeEach(() => {
  vi.mocked(timeAtSpotInSeconds).mockImplementation((chaser) => SPOT_TIMES[chaser.entry.driverId]);
  vi.mocked(passOddsOnNextLap).mockReturnValue({ advantageInSeconds: 0.2, passChance: 0.1 });
  vi.mocked(fightBackStartedByPass).mockReturnValue(undefined);
});

describe('passPairsOf', () => {
  it('changes nothing before the pass, or on a lap without one', () => {
    expect(pairsAt(149, [pass('c', 'b')])).toEqual({});
    expect(pairsAt(150, [{ ...pass('c', 'b'), lap: 3 }])).toEqual({});
  });

  it('pairs both cars of a pass, and the car behind them, with the car now ahead', () => {
    expect(pairsAt(150, [pass('c', 'b')])).toEqual({
      c: { aheadId: 'a', times: [150.4, 150.8], fightingBack: null },
      b: { aheadId: 'c', times: [151.2, 150.4], fightingBack: null },
      d: { aheadId: 'b', times: [152, 151.2], fightingBack: null },
    });
  });

  it('gives a car that has passed into the lead nobody to chase', () => {
    expect(pairsAt(150, [pass('b', 'a')]).b).toMatchObject({ aheadId: null });
  });

  it('has a quicker car fight back from the moment it is passed, and no longer once back past', () => {
    /* C is the slower one: B is quicker than it. */
    vi.mocked(passOddsOnNextLap).mockReturnValueOnce({ advantageInSeconds: -0.2, passChance: 0 });
    vi.mocked(fightBackStartedByPass).mockReturnValueOnce({ againstDriverId: 'c', lapsLeft: 3 });
    const passes = [pass('c', 'b'), pass('b', 'c', 160)];

    expect(pairsAt(150, passes).b).toMatchObject({ aheadId: 'c', fightingBack: 'c' });
    expect(vi.mocked(fightBackStartedByPass).mock.calls[0]?.[0]).toMatchObject({
      attackerDriverId: 'c',
      isDefenderQuicker: true,
      isDefenderPitting: false,
    });

    vi.mocked(passOddsOnNextLap).mockReturnValueOnce({ advantageInSeconds: -0.2, passChance: 0 });
    vi.mocked(fightBackStartedByPass).mockReturnValueOnce({ againstDriverId: 'c', lapsLeft: 3 });
    expect(pairsAt(160, passes).b).toMatchObject({ aheadId: 'a', fightingBack: null });
  });

  it('ends the fight-back of a car going into the pits, as the race does', () => {
    const fighting = { fightBack: { againstDriverId: 'a', lapsLeft: 2 } };
    const stopsMade = [{ lap: 2, compound: 'hard' }] as const;
    pairsAt(
      150,
      [pass('c', 'b')],
      [state(1, field(1, { b: fighting })), state(2, field(2, { b: { stopsMade } }))],
    );

    expect(vi.mocked(fightBackStartedByPass).mock.lastCall?.[0]).toMatchObject({
      isDefenderPitting: true,
    });
    expect(
      pairsAt(
        150,
        [pass('c', 'b')],
        [state(1, field(1, { b: fighting })), state(2, field(2, { b: { stopsMade } }))],
      ).b,
    ).toMatchObject({ fightingBack: null });
  });
});
