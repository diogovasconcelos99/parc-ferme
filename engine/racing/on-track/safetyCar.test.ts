import { describe, expect, it } from 'vitest';
import type { SafetyCarBalance } from '../balance';
import {
  gainToBoxForWeatherInSeconds,
  gainToBoxInSeconds,
  isSlowedBySafetyCar,
  lastLapPitLossInSeconds,
  racingAgainFromLap,
  safetyCarAfterCall,
  safetyCarBroughtOut,
  safetyCarStopCostInSeconds,
  safetyCarUntilQueueCloses,
  settleSafetyCarLap,
  slowedFinishInSeconds,
  type SafetyCarRun,
} from './safetyCar';
import type { RaceState } from '../schema';

const balance: SafetyCarBalance = {
  chanceAfterCrash: 0.5,
  chanceAfterMechanicalFailure: 0.1,
  shortestStayInLaps: 3,
  longestStayInLaps: 5,
  yellowLapMultiplier: 1.5,
  queueLapMultiplier: 2,
  catchUpLapMultiplier: 1.2,
  queueGapInSeconds: 0.5,
  pitLossShare: 0.6,
  leastGainToBoxInSeconds: 2,
  mostGainToBoxInSeconds: 12,
  leastGainToBoxForWeatherInSeconds: 1,
  mostGainToBoxForWeatherInSeconds: 9,
};
const REFERENCE_LAP = 100;

describe('safetyCarBroughtOut', () => {
  const crashAt = (happenedAtInSeconds: number) => ({ happenedAtInSeconds, chance: 0.5 });
  const shortest: [number, number] = [0, 0.99];
  const midRace = { lap: 20, raceLaps: 50 };

  it('comes out when an incident happens, on its lap', () => {
    const safetyCar = safetyCarBroughtOut(
      [crashAt(1950)],
      { call: 0.49, laps: shortest },
      midRace,
      balance,
    );

    expect(safetyCar).toEqual({ calledOnLap: 20, calledAtInSeconds: 1950, lastLap: 22 });
  });

  it('stays in when the roll misses, or nothing happened', () => {
    const rolls = { call: 0.5, laps: shortest };

    expect(safetyCarBroughtOut([crashAt(1950)], rolls, midRace, balance)).toBeUndefined();
    expect(safetyCarBroughtOut([], { call: 0, laps: shortest }, midRace, balance)).toBeUndefined();
  });

  it('gives each incident its own chance, in the order they happened', () => {
    const calledAt = (call: number) =>
      safetyCarBroughtOut(
        [crashAt(1970), crashAt(1950)],
        { call, laps: shortest },
        midRace,
        balance,
      )?.calledAtInSeconds;

    expect(calledAt(0.49)).toBe(1950);
    /* Half of the half the first one left. */
    expect(calledAt(0.74)).toBe(1970);
    expect(calledAt(0.76)).toBeUndefined();
  });

  it('stays for the laps of the lower roll, counting the one it is called on', () => {
    const lastLapFor = (laps: [number, number]) =>
      safetyCarBroughtOut([crashAt(1950)], { call: 0, laps }, midRace, balance)?.lastLap;

    expect(lastLapFor([0.34, 0.99])).toBe(23);
    expect(lastLapFor([0.99, 0.34])).toBe(23);
    expect(lastLapFor([0.99, 0.99])).toBe(24);
  });

  it('comes out on any lap but the last, and stays to the flag when few laps are left', () => {
    const calledOn = (lap: number) =>
      safetyCarBroughtOut(
        [crashAt(4900)],
        { call: 0, laps: [0.99, 0.99] },
        { lap, raceLaps: 50 },
        balance,
      );

    expect(calledOn(48)?.lastLap).toBe(50);
    expect(calledOn(49)?.lastLap).toBe(50);
    expect(calledOn(50)).toBeUndefined();
  });
});

describe('safetyCarAfterCall', () => {
  const called = { calledOnLap: 20, calledAtInSeconds: 1950, lastLap: 22 };
  const lap = { pitEntryAt: 0.9, referenceLapInSeconds: REFERENCE_LAP, raceLaps: 50 };
  const early = { driverId: 'early', pitEntryInSeconds: 1940, finishInSeconds: 1955 };
  const late = { driverId: 'late', pitEntryInSeconds: 1960, finishInSeconds: 1980 };

  it('joins as the leader starts the next lap, when every car is still to reach the pit entry', () => {
    expect(safetyCarAfterCall(called, [late], lap)).toEqual({
      ...called,
      firstPitEntryLaps: { late: 20 },
      joinsOnLap: 21,
    });
  });

  it('waits a lap more for cars that had passed the pit entry, so they get there first', () => {
    expect(safetyCarAfterCall(called, [early, late], lap)).toMatchObject({
      firstPitEntryLaps: { early: 21, late: 20 },
      joinsOnLap: 22,
      lastLap: 22,
    });
  });

  it('waits for a car nearly a lap ahead, and stays out long enough to lead the queue', () => {
    /* It ended the lap 95 s before the call, so it had passed the next pit entry too. */
    const farAhead = { driverId: 'far', pitEntryInSeconds: 1845, finishInSeconds: 1855 };

    expect(safetyCarAfterCall(called, [farAhead, late], lap)).toMatchObject({
      firstPitEntryLaps: { far: 22, late: 20 },
      joinsOnLap: 23,
      lastLap: 23,
    });
  });

  it('goes in at the flag at the latest', () => {
    expect(safetyCarAfterCall(called, [early], { ...lap, raceLaps: 21 }).lastLap).toBe(21);
  });
});

describe('slowedFinishInSeconds', () => {
  const stretch = { startInSeconds: 100, finishInSeconds: 120 };

  it('slows only the part of a stretch after the call', () => {
    expect(slowedFinishInSeconds(stretch, 90, 1.5)).toBe(130);
    expect(slowedFinishInSeconds(stretch, 110, 1.5)).toBe(125);
    expect(slowedFinishInSeconds(stretch, 120, 1.5)).toBe(120);
  });
});

describe('settleSafetyCarLap', () => {
  const safetyCar = { calledAtInSeconds: 990, joinsOnLap: 12 };
  const runOf = (
    startInSeconds: number,
    pitLossInSeconds = 0,
    queueGapInSeconds = 0.5,
  ): SafetyCarRun => ({
    startInSeconds,
    pitLossInSeconds,
    queueGapInSeconds,
    finishInSeconds: startInSeconds,
  });
  const settle = (lap: number, runs: SafetyCarRun[]) =>
    settleSafetyCarLap(runs, { lap, safetyCar }, REFERENCE_LAP, balance);
  const finishesOf = (runs: SafetyCarRun[]) => runs.map((run) => run.finishInSeconds);

  it('holds the gaps until it joins, at the yellow flag pace', () => {
    const settled = settle(11, [runOf(1000), runOf(1008), runOf(1060)]);

    expect(finishesOf(settled)).toEqual([1150, 1158, 1210]);
  });

  it('slows a car only from the call on, when it started the lap before it', () => {
    const settled = settle(11, [runOf(970), runOf(1000)]);

    /* 20 s of racing, then the rest of the lap slowed. */
    expect(finishesOf(settled)).toEqual([1110, 1150]);
  });

  it('queues the cars that catch up, and has the others drive faster to get there', () => {
    const settled = settle(12, [runOf(1150), runOf(1158), runOf(1190), runOf(1240)]);

    expect(finishesOf(settled)).toEqual([1350, 1350.5, 1351, 1360]);
  });

  it('keeps each car its own gap behind the one ahead', () => {
    const settled = settle(12, [runOf(1150), runOf(1158, 0, 0.4), runOf(1190, 0, 0.6)]);

    expect(finishesOf(settled)).toEqual([1350, 1350.4, 1351]);
  });

  it('puts a car that stops back where its time does, in a place of its own', () => {
    const leader = runOf(1150, 12);
    const settled = settle(12, [leader, runOf(1158), runOf(1190), runOf(1242)]);

    expect(settled[2]).toBe(leader);
    expect(finishesOf(settled)).toEqual([1350.5, 1351, 1362, 1362.5]);
  });
});

describe('safetyCarUntilQueueCloses', () => {
  const safetyCar = {
    calledOnLap: 10,
    calledAtInSeconds: 990,
    lastLap: 13,
    firstPitEntryLaps: {},
    joinsOnLap: 12,
  };
  const runOf = (
    startInSeconds: number,
    pitLossInSeconds = 0,
    queueGapInSeconds = 0.5,
  ): SafetyCarRun => ({
    startInSeconds,
    pitLossInSeconds,
    queueGapInSeconds,
    finishInSeconds: startInSeconds,
  });
  const lastLapWith = (runs: SafetyCarRun[], lapsCompleted = 12, raceLaps = 50) =>
    safetyCarUntilQueueCloses(
      safetyCar,
      runs,
      { lapsCompleted, raceLaps, referenceLapInSeconds: REFERENCE_LAP },
      balance,
    ).lastLap;

  it('goes in as planned when the last car catches the queue on its last lap', () => {
    /* A car makes up 80 s a lap on the leader. */
    expect(lastLapWith([runOf(1350), runOf(1350.5), runOf(1430)])).toBe(13);
  });

  it('goes in once every car is its own gap behind the one ahead', () => {
    expect(lastLapWith([runOf(1350), runOf(1350.4, 0, 0.4), runOf(1351, 0, 0.6)])).toBe(13);
  });

  it('stays out a lap more when a car would still be short of the queue', () => {
    expect(lastLapWith([runOf(1350), runOf(1350.5), runOf(1440)])).toBe(14);
  });

  it('stays out a lap more for a car that a stop takes out of the queue', () => {
    expect(lastLapWith([runOf(1350), runOf(1350.5, 12), runOf(1351)])).toBe(14);
  });

  it('decides only at the end of the lap before its last', () => {
    expect(lastLapWith([runOf(1350), runOf(1440)], 11)).toBe(13);
    expect(lastLapWith([runOf(1350), runOf(1440)], 13)).toBe(13);
  });

  it('never stays out past the flag', () => {
    expect(lastLapWith([runOf(1350), runOf(1440)], 12, 13)).toBe(13);
  });

  it('leaves the cars as they were', () => {
    const runs = [runOf(1350), runOf(1440)];
    lastLapWith(runs);

    expect(runs).toEqual([runOf(1350), runOf(1440)]);
  });
});

describe('lastLapPitLossInSeconds', () => {
  const circuit = { pitLossInSeconds: 20 } as RaceState['circuit'];
  const safetyCar = { calledAtInSeconds: 990 };
  const lossOf = (lastLapPitEntryInSeconds?: number) =>
    lastLapPitLossInSeconds({ circuit, safetyCar }, { lastLapPitEntryInSeconds }, balance);

  it('is the full pit loss without a safety car', () => {
    expect(lastLapPitLossInSeconds({ circuit }, {}, balance)).toBe(20);
  });

  it('is cheaper for a car that reaches the pit entry after the call', () => {
    expect(lossOf(989)).toBe(20);
    expect(lossOf(991)).toBe(12);
  });

  it('is cheaper on every lap behind it, where the pit entry is not timed', () => {
    expect(lossOf()).toBe(12);
  });

  it('is longer for a new front wing or a penalty, by as much with the safety car out', () => {
    const lastStop = { lastLapExtraStopInSeconds: 7 };

    expect(lastLapPitLossInSeconds({ circuit }, lastStop, balance)).toBe(27);
    expect(lastLapPitLossInSeconds({ circuit, safetyCar }, lastStop, balance)).toBe(19);
  });
});

describe('isSlowedBySafetyCar', () => {
  it('has a lap slowed from the call to the last lap it is out, one only partly slowed included', () => {
    const safetyCar = { calledOnLap: 10, calledAtInSeconds: 950, lastLap: 12 };
    const isSlowed = (lap: number, endedAtInSeconds: number) =>
      isSlowedBySafetyCar(safetyCar, { lap, endedAtInSeconds });

    /* A car already home when it is called ran its whole lap at racing pace. */
    expect(isSlowed(10, 949)).toBe(false);
    expect(isSlowed(10, 951)).toBe(true);
    expect(isSlowed(12, 1400)).toBe(true);
    expect(isSlowed(13, 1500)).toBe(false);
  });
});

describe('safetyCarStopCostInSeconds', () => {
  it('is the cheaper pit loss, with the out-lap loss only when the next lap is raced', () => {
    const circuit = { pitLossInSeconds: 20 } as RaceState['circuit'];
    const cost = (isOutLapRaced: boolean) =>
      safetyCarStopCostInSeconds(
        circuit,
        { safetyCar: balance, tyres: { outLapLossInSeconds: 0.7 } },
        { isOutLapRaced },
      );

    expect(cost(false)).toBe(12);
    expect(cost(true)).toBeCloseTo(12.7);
  });
});

describe('gainToBoxInSeconds', () => {
  it('spreads teams evenly between the least and the most', () => {
    expect(gainToBoxInSeconds(0, balance)).toBe(2);
    expect(gainToBoxInSeconds(0.5, balance)).toBe(7);
  });
});

describe('gainToBoxForWeatherInSeconds', () => {
  it('spreads teams evenly over its own range', () => {
    expect(gainToBoxForWeatherInSeconds(0, balance)).toBe(1);
    expect(gainToBoxForWeatherInSeconds(0.5, balance)).toBe(5);
  });
});

describe('racingAgainFromLap', () => {
  it('is after the shortest stay, or the next lap once it has stayed that long', () => {
    const lapsSeenOn = [10, 11, 12, 13].map((lap) =>
      racingAgainFromLap({ calledOnLap: 10 }, lap, balance),
    );

    expect(lapsSeenOn).toEqual([13, 13, 13, 14]);
  });
});
