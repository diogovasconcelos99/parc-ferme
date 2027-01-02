import { describe, expect, it, vi } from 'vitest';
import type { BattleBalance, CrashBalance, OvertakingBalance } from '../balance';
import {
  endsFightBack,
  fightBackStartedByPass,
  runBattleLap,
  type BattleCrashes,
  type BattleRun,
} from './battles';
import type { CarDamage, CarState } from '../schema';
import type { OvertakingSpot } from './overtakingSpots';

const overtaking: OvertakingBalance = {
  gapThresholdInSeconds: 1,
  evenPassChanceDeltaInSeconds: 0.5,
  certainPassAdvantageInSeconds: 1.5,
  followingGapInSeconds: 0.3,
};
const quiet: BattleBalance = {
  towInSeconds: 0,
  dirtyAirInSecondsPerLap: 0,
  fightLossInSeconds: 0,
  deniedMovesPerPass: 0,
};
const spots: OvertakingSpot[] = [
  { at: 0.25, strength: 3 },
  { at: 0.75, strength: 1 },
];

/* A 90 s lap, less `quickerInSeconds`, starting `startInSeconds` into the race. */
function runOf(
  driverId: string,
  gridSlot: number,
  startInSeconds: number,
  quickerInSeconds = 0,
  { pitting = false, fightBack }: { pitting?: boolean; fightBack?: CarState['fightBack'] } = {},
): BattleRun {
  const lapInSeconds = 90 - quickerInSeconds;
  const pitLossInSeconds = pitting ? 20 : 0;
  return {
    car: { entry: { driverId, teamId: 'team' }, gridSlot, fightBack, damage: null },
    startInSeconds,
    cleanAirFinishInSeconds: startInSeconds + lapInSeconds + pitLossInSeconds,
    finishInSeconds: startInSeconds + lapInSeconds + pitLossInSeconds,
    lapWithoutNoiseInSeconds: lapInSeconds,
    pitting,
    outLapLossInSeconds: 0,
    pitLossInSeconds,
  };
}

interface LapOptions {
  readonly battles?: Partial<BattleBalance>;
  readonly roll?: number;
}

function battle(runs: readonly BattleRun[], { battles, roll = 0.999 }: LapOptions = {}) {
  return runBattleLap({
    runs,
    spots,
    overtaking,
    battles: { ...quiet, ...battles },
    rollOf: () => roll,
  });
}

const orderOf = (lap: ReturnType<typeof battle>) =>
  lap.finishers.map((run) => run.car.entry.driverId);

describe('runBattleLap', () => {
  it('passes at the first spot a car reaches with the certain advantage, whatever it rolls', () => {
    const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.5, 1.5)]);

    expect(orderOf(lap)).toEqual(['bob', 'ann']);
    expect(lap.moves).toEqual([
      { at: 0.25, attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true },
    ]);
  });

  it('costs a car the time it loses to blue flags on the stretch it loses it on', () => {
    const blueFlagLosses = [
      { at: 0.5, lostTimeInSeconds: 0.5 },
      { at: 1, lostTimeInSeconds: 0.2 },
    ];
    const lap = battle([{ ...runOf('ann', 0, 0), blueFlagLosses }]);

    expect(lap.spotTimesInSeconds.get(0)).toEqual([22.5, 68]);
    expect(lap.finishers[0]?.finishInSeconds).toBeCloseTo(90.7);
  });

  it('makes the lap of a car that passes no quicker than it would be alone', () => {
    const [passer, passed] = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.9, 1.5)]).finishers;

    expect(passer?.car.entry.driverId).toBe('bob');
    expect((passer?.finishInSeconds ?? 0) - 0.9).toBeCloseTo(88.5);
    expect(passed?.finishInSeconds).toBeGreaterThan(90);
  });

  it('lets one car pass a car at each spot', () => {
    const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.4), runOf('cat', 2, 0.8, 3)]);

    expect(orderOf(lap)).toEqual(['cat', 'ann', 'bob']);
    expect(lap.moves.map((move) => move.at)).toEqual([0.25, 0.75]);
  });

  it('records a denied move, which costs both cars time', () => {
    /* bob is 0.5 s quicker: an even chance over a lap, so under even at one spot. */
    const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.3, 0.5)], {
      battles: { deniedMovesPerPass: 10, fightLossInSeconds: 0.2 },
      roll: 0.6,
    });

    expect(orderOf(lap)).toEqual(['ann', 'bob']);
    expect(lap.moves[0]).toMatchObject({ attackerDriverId: 'bob', passed: false });
    expect(lap.finishers[0]?.finishInSeconds).toBeGreaterThan(90);
  });

  it('lets the tow give an equal car a move it would not have', () => {
    const runs = () => [runOf('ann', 0, 0), runOf('bob', 1, 0.3)];

    expect(battle(runs(), { roll: 0 }).moves).toEqual([]);
    const towed = battle(runs(), { battles: { towInSeconds: 0.5 }, roll: 0 });
    /* bob passes, then ann, now behind, takes the place back at the next spot. */
    expect(towed.moves.map((move) => move.attackerDriverId)).toEqual(['bob', 'ann']);
  });

  it('slows a car by the dirty air of one it is close behind, only while it is close', () => {
    const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.5), runOf('cat', 2, 5)], {
      battles: { dirtyAirInSecondsPerLap: 1 },
    });

    expect(lap.finishers.map((run) => run.finishInSeconds)).toEqual([90, 91.25, 95]);
  });

  describe('with a pass anywhere advantage', () => {
    const anywhere = { passAnywhereAdvantageInSeconds: 2.5 };

    it('passes a car that quick at the first stretch it catches up on, with nothing to deny', () => {
      /* bob starts 1.4 s behind, too far to try at the first spot, but catches ann before it. */
      const runs = () => [runOf('ann', 0, 0), runOf('bob', 1, 1.4, 6)];

      expect(battle(runs()).moves[0]).toMatchObject({ at: 0.75 });
      const lap = battle(runs(), { battles: { ...anywhere, fightLossInSeconds: 1 } });

      expect(lap.moves).toMatchObject([
        { attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true },
      ]);
      /* bob makes up its 1.4 s, and ann then ends the stretch held up 0.3 s behind it. */
      const [move] = lap.moves;
      expect(move?.at).toBeCloseTo(0.25 * (1.4 / 1.7));
      expect(move?.timeInSeconds).toBeCloseTo(1.4 + 84 * 0.25 * (1.4 / 1.7));
      expect(lap.finishers[0]?.finishInSeconds).toBeCloseTo(1.4 + 84);
    });

    it('passes between the last spot and the line too', () => {
      /* bob only catches ann on the way to the line. */
      const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 2.7, 3)], { battles: anywhere });

      expect(orderOf(lap)).toEqual(['bob', 'ann']);
      expect(lap.moves).toMatchObject([
        { attackerDriverId: 'bob', defenderDriverId: 'ann', passed: true },
      ]);
      expect(lap.moves[0]?.at).toBeGreaterThan(0.75);
      expect(lap.moves[0]?.at).toBeLessThan(1);
    });

    it('has each car of a queue pass a slow car as it catches it, one after the other', () => {
      const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.3, 20), runOf('cat', 2, 0.9, 20)], {
        battles: anywhere,
      });

      expect(orderOf(lap)).toEqual(['bob', 'cat', 'ann']);
      expect(lap.moves.map((move) => move.at)).toEqual([
        expect.closeTo(0.3 / 20),
        expect.closeTo(0.9 / 20),
      ]);
    });

    it('leaves a car short of it to the spots', () => {
      const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 2.3, 2.4)], { battles: anywhere });

      expect(orderOf(lap)).toEqual(['ann', 'bob']);
      expect(lap.moves).toEqual([]);
    });
  });

  describe('with a fight-back', () => {
    const fightBack = { advantageInSeconds: 1, laps: 3 };
    /* bob is slower, and only the tow lets him past ann, who is 0.1 s quicker. */
    const passedBySlower = () => [runOf('ann', 0, 0, 0.1), runOf('bob', 1, 0.3)];
    const withTow = { towInSeconds: 0.5, fightBack };

    it('lets a car passed by a slower one take the place back at the next spot', () => {
      const lap = battle(passedBySlower(), { battles: withTow, roll: 0.2 });
      const withoutIt = battle(passedBySlower(), { battles: { towInSeconds: 0.5 }, roll: 0.2 });

      expect(withoutIt.moves.map((move) => move.attackerDriverId)).toEqual(['bob']);
      expect(lap.moves.map((move) => move.attackerDriverId)).toEqual(['bob', 'ann']);
      /* The fight is over once the place is back. */
      expect(lap.fightBacks.size).toBe(0);
    });

    it('keeps a new fight-back for the laps of the balance', () => {
      /* The one spot is where bob gets by, so ann has no spot left to answer at. */
      const lap = runBattleLap({
        runs: passedBySlower(),
        spots: [{ at: 0.5, strength: 3 }],
        overtaking,
        battles: { ...quiet, ...withTow },
        rollOf: () => 0,
      });

      expect([...lap.fightBacks]).toEqual([[0, { againstDriverId: 'bob', lapsLeft: 3 }]]);
    });

    it('uses up a lap of it on each later lap, then drops it', () => {
      const fighting = (lapsLeft: number) =>
        battle([
          runOf('bob', 1, 0),
          runOf('ann', 0, 5, 0.1, { fightBack: { againstDriverId: 'bob', lapsLeft } }),
        ]).fightBacks;

      expect([...fighting(3)]).toEqual([[0, { againstDriverId: 'bob', lapsLeft: 2 }]]);
      expect(fighting(1).size).toBe(0);
    });

    it('starts none for a car passed by a quicker one', () => {
      const lap = battle([runOf('ann', 0, 0), runOf('bob', 1, 0.5, 2)], { battles: { fightBack } });

      expect(orderOf(lap)).toEqual(['bob', 'ann']);
      expect(lap.fightBacks.size).toBe(0);
    });

    it('ends it when the car pits', () => {
      const lap = battle(
        [
          runOf('bob', 1, 0),
          runOf('ann', 0, 0.3, 0.1, {
            pitting: true,
            fightBack: { againstDriverId: 'bob', lapsLeft: 2 },
          }),
        ],
        { battles: { fightBack } },
      );

      expect(lap.fightBacks.size).toBe(0);
    });

    it('keeps it up to the pit entry, so a stop changes no earlier move', () => {
      const lapWith = (pitting: boolean) =>
        battle(
          [
            runOf('bob', 1, 0),
            runOf('ann', 0, 0.3, 0.1, {
              pitting,
              fightBack: { againstDriverId: 'bob', lapsLeft: 2 },
            }),
          ],
          { battles: { fightBack }, roll: 0.2 },
        );

      const staysOut = lapWith(false);
      const pits = lapWith(true);

      expect(staysOut.moves).toMatchObject([{ attackerDriverId: 'ann', passed: true }]);
      expect(pits.moves).toEqual(staysOut.moves);
      expect(pits.spotTimesInSeconds).toEqual(staysOut.spotTimesInSeconds);
    });

    it('starts it for a car passed by a slower one on the lap it pits', () => {
      const lapWith = (pitting: boolean) =>
        battle([runOf('ann', 0, 0, 0.1, { pitting }), runOf('bob', 1, 0.3)], {
          battles: withTow,
          roll: 0.2,
        });

      const staysOut = lapWith(false);
      const pits = lapWith(true);

      expect(staysOut.moves.map((move) => move.attackerDriverId)).toEqual(['bob', 'ann']);
      expect(pits.moves).toEqual(staysOut.moves);
      expect(pits.spotTimesInSeconds).toEqual(staysOut.spotTimesInSeconds);
    });
  });

  it('shows the same spots whether or not a car pits at the end of the lap', () => {
    const lapWith = (pitting: boolean) =>
      battle([runOf('ann', 0, 0), runOf('bob', 1, 0.5, 2, { pitting }), runOf('cat', 2, 0.9)]);

    const staysOut = lapWith(false);
    const pits = lapWith(true);

    expect(pits.moves).toEqual(staysOut.moves);
    expect(pits.spotTimesInSeconds).toEqual(staysOut.spotTimesInSeconds);
    expect(orderOf(pits)).toEqual(['ann', 'cat', 'bob']);
  });
});

describe('runBattleLap with a halving gap', () => {
  const halving: OvertakingBalance = {
    halfPassChanceGapInSeconds: 1,
    evenPassChanceDeltaInSeconds: 0.5,
    followingGapInSeconds: 0.4,
  };
  const battleAt = (gapInSeconds: number, roll: number, quickerInSeconds = 0) =>
    runBattleLap({
      runs: [runOf('ann', 0, 0), runOf('bob', 1, gapInSeconds, quickerInSeconds)],
      spots: [{ at: 0.5, strength: 1 }],
      overtaking: halving,
      battles: { ...quiet, dirtyAirInSecondsPerLap: 1, deniedMovesPerPass: 1 },
      rollOf: () => roll,
    });

  it('fades the dirty air with the gap', () => {
    const [, chasing] = battleAt(1, 0.999).finishers;

    /* Half the share over the first half of the lap, and half again from about there on. */
    expect(chasing?.finishInSeconds).toBeGreaterThan(91.3);
    expect(chasing?.finishInSeconds).toBeLessThan(92);
  });

  it('denies a car close behind more often than one further back', () => {
    /* An even chance right behind, and about a half of it after the dirty air at 1 s. */
    expect(battleAt(0.4, 0.8, 0.5).moves).toMatchObject([{ passed: false }]);
    expect(battleAt(1, 0.8, 0.5).moves).toEqual([]);
  });
});

describe('fightBackStartedByPass', () => {
  const pass = {
    attackerDriverId: 'slower',
    isDefenderQuicker: true,
    battles: { fightBack: { advantageInSeconds: 1, laps: 3 } },
  };

  it('has a quicker car fight back against the car that passed it', () => {
    expect(fightBackStartedByPass(pass)).toEqual({ againstDriverId: 'slower', lapsLeft: 3 });
  });

  it('starts none for a car no quicker or a race without them', () => {
    expect([
      fightBackStartedByPass({ ...pass, isDefenderQuicker: false }),
      fightBackStartedByPass({ ...pass, battles: {} }),
    ]).toEqual([undefined, undefined]);
  });
});

describe('endsFightBack', () => {
  it('is true of every incident but a wide moment', () => {
    const kinds = ['contact', 'error', 'wide-moment'] as const;

    expect(kinds.map(endsFightBack)).toEqual([true, true, false]);
  });
});

describe('runBattleLap with driver errors', () => {
  const errorLap = (outcome: { retired: boolean; lostTimeInSeconds: number }, spotIndex = 0) =>
    runBattleLap({
      runs: [runOf('ann', 0, 0), runOf('bob', 1, 1), runOf('cat', 2, 2)],
      spots,
      overtaking,
      battles: quiet,
      rollOf: () => 0.999,
      errors: {
        errorOf: ({ car }) =>
          car.entry.driverId === 'ann' ? { spotIndex, error: { kind: 'error', ...outcome } } : null,
      },
    });

  it('drops a car that loses time behind the cars it now trails, holding nobody up', () => {
    const lap = errorLap({ retired: false, lostTimeInSeconds: 10 });

    expect(orderOf(lap)).toEqual(['bob', 'cat', 'ann']);
    expect(lap.lostTimesInSeconds.get(0)).toBe(10);
    expect(lap.incidents).toEqual([
      {
        kind: 'error',
        at: 0.25,
        cars: [{ driverId: 'ann', retired: false, lostTimeInSeconds: 10 }],
      },
    ]);
  });

  it('takes a retired car out at the spot where it erred', () => {
    const lap = errorLap({ retired: true, lostTimeInSeconds: 0 }, 1);

    expect(orderOf(lap)).toEqual(['bob', 'cat']);
    expect(lap.crashed.map((run) => run.car.entry.driverId)).toEqual(['ann']);
    expect(lap.incidents[0]?.at).toBe(0.75);
    /* It got through the first spot, and its times end at the second. */
    expect(lap.spotTimesInSeconds.get(0)).toHaveLength(2);
  });
});

describe('runBattleLap with a car on a fight-back that errs', () => {
  const lapWithError = (kind: 'error' | 'wide-moment') =>
    runBattleLap({
      runs: [
        runOf('bob', 1, 0),
        runOf('ann', 0, 5, 0.1, { fightBack: { againstDriverId: 'bob', lapsLeft: 3 } }),
      ],
      spots,
      overtaking,
      battles: quiet,
      rollOf: () => 0.999,
      errors: {
        errorOf: ({ car }) =>
          car.entry.driverId === 'ann'
            ? { spotIndex: 0, error: { kind, retired: false, lostTimeInSeconds: 2 } }
            : null,
      },
    });

  it('keeps it after a wide moment, which still costs the car its time', () => {
    const lap = lapWithError('wide-moment');

    expect([...lap.fightBacks]).toEqual([[0, { againstDriverId: 'bob', lapsLeft: 2 }]]);
    expect(lap.lostTimesInSeconds.get(0)).toBe(2);
    expect(lap.incidents[0]?.kind).toBe('wide-moment');
  });

  it('ends it after a spin', () => {
    expect(lapWithError('error').fightBacks.size).toBe(0);
  });
});

describe('runBattleLap with crashes', () => {
  const balance: CrashBalance = {
    contactChanceAtEqualPace: 1,
    noContactPaceGapInSeconds: 1,
    oneRetiresShare: 0.6,
    bothRetireShare: 0.1,
    minimumLostTimeInSeconds: 5,
    maximumLostTimeInSeconds: 15,
  };
  /* Ann, then bob 0.5 s quicker right behind, then cat: bob always tries a move. */
  const crashLap = (
    outcome: number,
    contact = 0,
    damage: Pick<BattleCrashes<BattleRun>, 'damageOf' | 'onDamageToPitEntry'> = {},
  ) =>
    runBattleLap({
      runs: [runOf('ann', 0, 0), runOf('bob', 1, 0.3, 0.5), runOf('cat', 2, 8)],
      spots,
      overtaking,
      battles: { ...quiet, deniedMovesPerPass: 10 },
      rollOf: () => 0.6,
      crashes: {
        balance,
        rollsOf: () => ({
          contact,
          outcome,
          retiringCar: 0,
          attackerLostTime: 0,
          defenderLostTime: 0.75,
        }),
        ...damage,
      },
    });

  it('takes a retired car out of the lap, in place of the pass or denial', () => {
    const lap = crashLap(0.3);

    expect(orderOf(lap)).toEqual(['ann', 'cat']);
    expect(lap.crashed.map((run) => run.car.entry.driverId)).toEqual(['bob']);
    expect(lap.moves).toEqual([]);
    expect(lap.incidents).toEqual([
      {
        kind: 'contact',
        at: 0.25,
        cars: [
          { driverId: 'bob', retired: true, lostTimeInSeconds: 0 },
          { driverId: 'ann', retired: false, lostTimeInSeconds: 0 },
        ],
      },
    ]);
    /* Its spot times end where it retired. */
    expect(lap.spotTimesInSeconds.get(1)).toHaveLength(1);
    expect(lap.spotTimesInSeconds.get(0)).toHaveLength(2);
  });

  it('drops delayed cars back by their lost time, holding nobody up', () => {
    const lap = crashLap(0.9);

    /* bob loses 5 s and stays ahead of cat, 8 s back; ann loses 10 s and drops behind both. */
    expect(orderOf(lap)).toEqual(['bob', 'cat', 'ann']);
    expect(lap.finishers.map((run) => run.finishInSeconds)).toEqual([
      expect.closeTo(94.8),
      98,
      expect.closeTo(100),
    ]);
    expect(lap.lostTimesInSeconds.get(1)).toBe(5);
    expect(lap.lostTimesInSeconds.get(0)).toBe(10);
  });

  it('leaves a move alone when the contact roll misses', () => {
    const lap = crashLap(0.3, 0.999);

    expect(lap.incidents).toEqual([]);
    expect(lap.moves[0]).toMatchObject({ attackerDriverId: 'bob', passed: false });
  });

  describe('with damage', () => {
    const bentWing: CarDamage = {
      permanentInSecondsPerLap: 0,
      frontWingInSecondsPerLap: 4,
      blownTyreInSecondsPerLap: 0,
    };

    it('slows a damaged car from the spot on, and tells of it at the pit entry', () => {
      const onDamageToPitEntry = vi.fn();
      const lap = crashLap(0.9, 0, {
        damageOf: (_attacker, _spotIndex, role) => (role === 'attacker' ? bentWing : null),
        onDamageToPitEntry,
      });

      /* bob, 5 s down from the contact, loses three quarters of 4 s more. */
      const bob = lap.finishers.find((run) => run.car.entry.driverId === 'bob');
      expect(bob?.finishInSeconds).toBeCloseTo(97.8);
      expect(lap.lostTimesInSeconds.get(1)).toBe(8);
      expect(onDamageToPitEntry).toHaveBeenCalledExactlyOnceWith(bob, bentWing);
    });

    it('has the damage in the incident, for the car it was done to', () => {
      const lap = crashLap(0.9, 0, {
        damageOf: (_attacker, _spotIndex, role) => (role === 'attacker' ? bentWing : null),
      });

      expect(lap.incidents[0]?.cars[0]).toMatchObject({ driverId: 'bob', damage: bentWing });
      expect(lap.incidents[0]?.cars[1]).not.toHaveProperty('damage');
    });

    it('pits a car sent in for its damage', () => {
      const lap = crashLap(0.9, 0, {
        damageOf: (_attacker, _spotIndex, role) => (role === 'attacker' ? bentWing : null),
        onDamageToPitEntry: (run) => Object.assign(run, { pitting: true, pitLossInSeconds: 20 }),
      });

      expect(orderOf(lap).at(-1)).toBe('bob');
      expect(lap.finishers.at(-1)?.finishInSeconds).toBeCloseTo(117.8);
    });

    it('leaves a car that retires out of it', () => {
      const damageOf = vi.fn(() => null);
      crashLap(0.3, 0, { damageOf });

      expect(damageOf.mock.calls.map((call) => call.at(-1))).toEqual(['defender']);
    });
  });
});

describe('runBattleLap with the safety car called', () => {
  const called = (
    runs: readonly BattleRun[],
    calledAtInSeconds: number,
    onPitEntry: (run: BattleRun, reachedInSeconds: number) => void = () => undefined,
  ) =>
    runBattleLap({
      runs,
      spots,
      overtaking,
      battles: quiet,
      rollOf: () => 0.999,
      safetyCar: { calledAtInSeconds, yellowLapMultiplier: 2, pitEntryAt: 0.9, onPitEntry },
    });
  const muchQuicker = () => [runOf('a', 0, 0), runOf('b', 1, 0.5, 2)];

  it('slows every car from the call on, and leaves what came before as it was', () => {
    const lap = called([runOf('a', 0, 0), runOf('b', 1, 10)], 45);

    expect(lap.spotTimesInSeconds.get(0)?.[0]).toBe(22.5);
    /* Half its lap raced, then half slowed. */
    expect(lap.finishers.map((run) => run.finishInSeconds)).toEqual([135, 155]);
  });

  it('lets nobody past after the call, however quick', () => {
    expect(orderOf(battle(muchQuicker()))).toEqual(['b', 'a']);
    expect(orderOf(called(muchQuicker(), 10))).toEqual(['a', 'b']);
  });

  it('keeps a pass made before the call', () => {
    const lap = called(muchQuicker(), 30);

    expect(orderOf(lap)).toEqual(['b', 'a']);
    expect(lap.moves).toHaveLength(1);
  });

  it('keeps a pass at a spot only if the car passing gets there before the call', () => {
    /* ann gets to the first spot at 22.5 s, and bob at 23.025 s. */
    const runs = () => [runOf('ann', 0, 0), runOf('bob', 1, 0.9, 1.5)];

    expect(called(runs(), 23.1).moves).toHaveLength(1);
    const calledBetween = called(runs(), 22.8);
    expect(calledBetween.moves).toEqual([]);
    expect(orderOf(calledBetween)).toEqual(['ann', 'bob']);
  });

  it('costs a car nothing for a blue flag after the call', () => {
    const blueFlagLosses = [
      { at: 0.5, lostTimeInSeconds: 1 },
      { at: 0.9, lostTimeInSeconds: 2 },
    ];
    /* Half way round at 45 s, and a second later to 0.9 of the lap, at 82 s. */
    const lap = called([{ ...runOf('a', 0, 0), blueFlagLosses }], 70);

    expect(lap.spotTimesInSeconds.get(0)).toEqual([22.5, 68.5]);
    expect(lap.finishers[0]?.finishInSeconds).toBeCloseTo(70 + 2 * 21);
  });

  it('lets no driver err after the call', () => {
    const lap = runBattleLap({
      runs: [runOf('a', 0, 0)],
      spots,
      overtaking,
      battles: quiet,
      rollOf: () => 0.999,
      errors: {
        errorOf: () => ({
          spotIndex: 1,
          error: { kind: 'error', retired: true, lostTimeInSeconds: 0 },
        }),
      },
      safetyCar: {
        calledAtInSeconds: 30,
        yellowLapMultiplier: 2,
        pitEntryAt: 0.9,
        onPitEntry: () => undefined,
      },
    });

    expect(lap.incidents).toEqual([]);
    expect(orderOf(lap)).toEqual(['a']);
  });

  it('still has a crash bad enough to stop the race, at the pace the call leaves', () => {
    const laterCrash = {
      kind: 'error',
      at: spots[1]?.at ?? 1,
      cars: [{ driverId: 'a', retired: true, lostTimeInSeconds: 0 }],
    } as const;
    const lapWith = (crash?: typeof laterCrash) =>
      runBattleLap({
        runs: [runOf('a', 0, 0), runOf('b', 1, 10)],
        spots,
        overtaking,
        battles: quiet,
        rollOf: () => 0.999,
        safetyCar: {
          calledAtInSeconds: 30,
          yellowLapMultiplier: 2,
          pitEntryAt: 0.9,
          onPitEntry: () => undefined,
          laterCrash: crash,
        },
      });
    const lap = lapWith(laterCrash);
    const without = lapWith();

    expect(lap.incidents).toEqual([laterCrash]);
    expect(lap.crashed.map(({ car }) => car.entry.driverId)).toEqual(['a']);
    expect(lap.spotTimesInSeconds.get(0)).toEqual(without.spotTimesInSeconds.get(0));
    expect(orderOf(lap)).toEqual(['b']);
  });

  it('tells when each car reaches the pit entry, and pits those it sends in', () => {
    const reached: Record<string, number> = {};
    const lap = called([runOf('a', 0, 0), runOf('b', 1, 10)], 85, (run, reachedInSeconds) => {
      const { driverId } = run.car.entry;
      reached[driverId] = reachedInSeconds;
      if (driverId === 'b') Object.assign(run, { pitting: true, pitLossInSeconds: 12 });
    });
    const withoutStop = called([runOf('a', 0, 0), runOf('b', 1, 10)], 85);

    /* It is 81 s into the lap: a gets there before the call, and b slows for its last 6 s. */
    expect(reached).toEqual({ a: 81, b: 97 });
    expect(lap.finishers[1]?.finishInSeconds).toBe(
      (withoutStop.finishers[1]?.finishInSeconds ?? 0) + 12,
    );
  });
});
