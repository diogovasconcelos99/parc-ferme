import { describe, expect, it } from 'vitest';
import { oneCompound, setupOf, workingCopyOf } from '../../testing/fakeRace';
import type { RaceBalance } from '../balance';
import { createRace } from '../createRace';
import type { CarDamage, Penalty } from '../schema';
import type { LapRun, WorkingCar } from './lapRun';
import { changeLap, extraStopInSeconds, pitLossOf, racedPitLossInSeconds } from './pitLoss';

/* A normal stop costs 20 s, one behind the safety car 10 s, and a new front wing 7.5 s more. */
const balance: RaceBalance = {
  ...oneCompound,
  damage: { ...oneCompound.damage, frontWingChangeInSeconds: 7.5 },
  safetyCar: { ...oneCompound.safetyCar, pitLossShare: 0.5 },
};
const bentWing: CarDamage = {
  permanentInSecondsPerLap: 0,
  frontWingInSecondsPerLap: 1,
  blownTyreInSecondsPerLap: 0,
};
const penaltyOf = (penalty: Partial<Penalty> = {}): Penalty => ({
  driverId: 'a',
  givenOnLap: 1,
  sizeInSeconds: 5,
  servedOnLap: null,
  ...penalty,
});

/* Lap 2 of 10, with car a the one to stop. */
const lap = 2;
const raceWith = (penalties: readonly Penalty[] = []) => ({
  ...workingCopyOf(createRace(setupOf({ balance }))),
  lapsCompleted: lap - 1,
  penalties,
});
const carWith = (changes: Partial<WorkingCar> = {}): WorkingCar => ({
  ...(raceWith().cars[0] as WorkingCar),
  ...changes,
});

describe('extraStopInSeconds', () => {
  it('is nothing for a car with no damage and no penalty', () => {
    expect(extraStopInSeconds(raceWith(), lap, carWith(), balance)).toBe(0);
  });

  it('is the time for a new front wing, while enough laps are left to win it back', () => {
    const car = carWith({ damage: bentWing });

    expect(extraStopInSeconds(raceWith(), 2, car, balance)).toBe(7.5);
    expect(extraStopInSeconds(raceWith(), 3, car, balance)).toBe(0);
  });

  it("is all of the driver's penalties still to serve, and nobody else's", () => {
    const penalties = [
      penaltyOf(),
      penaltyOf({ sizeInSeconds: 10 }),
      penaltyOf({ sizeInSeconds: 20, servedOnLap: 1 }),
      penaltyOf({ sizeInSeconds: 40, driverId: 'b' }),
    ];

    expect(extraStopInSeconds(raceWith(penalties), lap, carWith(), balance)).toBe(15);
  });

  it('adds the two together', () => {
    const car = carWith({ damage: bentWing });

    expect(extraStopInSeconds(raceWith([penaltyOf()]), lap, car, balance)).toBe(12.5);
  });
});

describe('racedPitLossInSeconds', () => {
  it("is the circuit's pit loss with the extra time on top", () => {
    const car = carWith({ damage: bentWing });

    expect(racedPitLossInSeconds(raceWith(), lap, carWith(), balance)).toBe(20);
    expect(racedPitLossInSeconds(raceWith([penaltyOf()]), lap, car, balance)).toBe(32.5);
  });
});

describe('pitLossOf', () => {
  const safetyCar = { calledAtInSeconds: 100 };
  const lossOf = (pitEntryInSeconds: number, damage: CarDamage | null = null) =>
    pitLossOf(
      raceWith([penaltyOf()]),
      safetyCar,
      { car: carWith({ lastLapPitEntryInSeconds: pitEntryInSeconds }), damage },
      lap,
      balance,
    );

  it('is cheaper only for a car that reached the pit entry after the call', () => {
    expect(lossOf(99)).toBe(20 + 5);
    expect(lossOf(100)).toBe(20 + 5);
    expect(lossOf(101)).toBe(10 + 5);
  });

  it('counts the damage done on the lap, which the car itself does not have yet', () => {
    expect(lossOf(101, bentWing)).toBe(10 + 5 + 7.5);
  });
});

describe('changeLap', () => {
  const stopNow = [{ lap, compound: 'hard' }] as const;
  const stopLater = [{ lap: 6, compound: 'hard' }] as const;
  const runWith = (changes: Partial<LapRun> = {}): LapRun => ({
    car: carWith(),
    startInSeconds: 90,
    cleanAirFinishInSeconds: 180,
    finishInSeconds: 180,
    lapWithoutNoiseInSeconds: 90,
    outLapLossInSeconds: 0,
    pitting: false,
    pitLossInSeconds: 0,
    plannedStops: stopLater,
    damage: null,
    ...changes,
  });
  const pitting = { pitting: true, pitLossInSeconds: 20, cleanAirFinishInSeconds: 200 };

  it('sends a car into the pits, with what the stop costs', () => {
    const run = runWith();

    changeLap(run, { plannedStops: stopNow, damage: bentWing }, raceWith(), lap, balance);

    expect(run).toMatchObject({
      plannedStops: stopNow,
      damage: bentWing,
      pitting: true,
      pitLossInSeconds: 27.5,
      cleanAirFinishInSeconds: 207.5,
    });
  });

  it('takes the cost off again for a car that stays out after all', () => {
    const run = runWith({ ...pitting, plannedStops: stopNow });

    changeLap(run, { plannedStops: stopLater, damage: null }, raceWith(), lap, balance);

    expect(run).toMatchObject({
      pitting: false,
      pitLossInSeconds: 0,
      cleanAirFinishInSeconds: 180,
    });
  });

  it('charges a car already stopping only what the damage adds', () => {
    const run = runWith({ ...pitting, plannedStops: stopNow });

    changeLap(run, { plannedStops: stopNow, damage: bentWing }, raceWith(), lap, balance);

    expect(run).toMatchObject({ pitLossInSeconds: 27.5, cleanAirFinishInSeconds: 207.5 });
  });

  it('leaves the car itself alone until the line', () => {
    const run = runWith();
    const before = { ...run.car };

    changeLap(run, { plannedStops: stopNow, damage: bentWing }, raceWith(), lap, balance);

    expect(run.car).toEqual(before);
  });
});
