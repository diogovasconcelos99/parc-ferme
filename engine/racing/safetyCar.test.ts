import { describe, expect, it } from 'vitest';
import type { SafetyCarBalance } from './balance';
import {
  gainToBoxInSeconds,
  isSlowedBySafetyCar,
  lastLapPitLossInSeconds,
  safetyCarBroughtOut,
  safetyCarStopCostInSeconds,
  settleSafetyCarLap,
  slowedFinishInSeconds,
  type SafetyCarRun,
} from './safetyCar';
import type { RaceState } from './schema';

const balance: SafetyCarBalance = {
  chanceAfterCrash: 0.5,
  chanceAfterMechanicalFailure: 0.1,
  shortestStayInLaps: 3,
  longestStayInLaps: 5,
  yellowLapMultiplier: 1.5,
  queueLapMultiplier: 2,
  queueGapInSeconds: 0.5,
  pitLossShare: 0.6,
  leastGainToBoxInSeconds: 2,
  mostGainToBoxInSeconds: 12,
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

describe('slowedFinishInSeconds', () => {
  const stretch = { startInSeconds: 100, finishInSeconds: 120 };

  it('slows only the part of a stretch after the call', () => {
    expect(slowedFinishInSeconds(stretch, 90, 1.5)).toBe(130);
    expect(slowedFinishInSeconds(stretch, 110, 1.5)).toBe(125);
    expect(slowedFinishInSeconds(stretch, 120, 1.5)).toBe(120);
  });
});

describe('settleSafetyCarLap', () => {
  const safetyCar = { calledOnLap: 10, calledAtInSeconds: 990, lastLap: 12 };
  const runOf = (startInSeconds: number, pitLossInSeconds = 0): SafetyCarRun => ({
    startInSeconds,
    pitLossInSeconds,
    finishInSeconds: startInSeconds,
  });
  const settle = (lap: number, runs: SafetyCarRun[]) =>
    settleSafetyCarLap(runs, { lap, safetyCar }, REFERENCE_LAP, balance);
  const finishesOf = (runs: SafetyCarRun[]) => runs.map((run) => run.finishInSeconds);

  it('holds the gaps on the lap after the call, at the yellow flag pace', () => {
    const settled = settle(11, [runOf(1000), runOf(1008), runOf(1060)]);

    expect(finishesOf(settled)).toEqual([1150, 1158, 1210]);
  });

  it('slows a car only from the call on, when it started the lap before it', () => {
    const settled = settle(11, [runOf(970), runOf(1000)]);

    /* 20 s of racing, then the rest of the lap slowed. */
    expect(finishesOf(settled)).toEqual([1110, 1150]);
  });

  it('queues the cars that catch up, and leaves the others at the yellow flag pace', () => {
    const settled = settle(12, [runOf(1150), runOf(1158), runOf(1190), runOf(1240)]);

    expect(finishesOf(settled)).toEqual([1350, 1350.5, 1351, 1390]);
  });

  it('puts a car that stops back where its time does, in a place of its own', () => {
    const leader = runOf(1150, 12);
    const settled = settle(12, [leader, runOf(1158), runOf(1190), runOf(1212)]);

    expect(settled[2]).toBe(leader);
    expect(finishesOf(settled)).toEqual([1350.5, 1351, 1362, 1362.5]);
  });
});

describe('lastLapPitLossInSeconds', () => {
  const circuit = { pitLossInSeconds: 20 } as RaceState['circuit'];
  const safetyCar = { calledOnLap: 10, calledAtInSeconds: 990, lastLap: 12 };
  const lossOn = (lapsCompleted: number, spotTimes?: number[]) =>
    lastLapPitLossInSeconds(
      { circuit, lapsCompleted, safetyCar },
      { lastLapSpotTimesInSeconds: spotTimes },
      balance,
    );

  it('is the full pit loss without a safety car', () => {
    expect(lastLapPitLossInSeconds({ circuit, lapsCompleted: 10 }, {}, balance)).toBe(20);
  });

  it('is cheaper on the lap it is called for a car that reaches the pit entry after it', () => {
    expect(lossOn(10, [900, 989])).toBe(20);
    expect(lossOn(10, [900, 991])).toBe(12);
  });

  it('is cheaper on every later lap it is out', () => {
    expect(lossOn(11)).toBe(12);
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
