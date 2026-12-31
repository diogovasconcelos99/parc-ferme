import { describe, expect, it } from 'vitest';
import { raceStory } from './raceStory';

type Car = Parameters<typeof raceStory>[0]['player'];

const car = (changes: Partial<Car> = {}): Car => ({
  position: 5,
  disqualified: false,
  grid: 5,
  driverName: 'Ana',
  points: 10,
  stints: [],
  gap: '+4.0 s',
  gapTitle: null,
  penaltyInSeconds: 0,
  retirementCause: null,
  ...changes,
});

const story = (player: Car, teammate?: Car, retiredOnLap?: number, placeOverTheLine = 5) =>
  raceStory({
    player,
    placeOverTheLine,
    teammate,
    retiredOnLap,
    seasonPoints: 10,
    seasonLabel: 'this season',
  });

describe('raceStory', () => {
  it.each([
    [{ position: 16, grid: 17 }, 'You finished 16th, up 1 place from 17th on the grid'],
    [{ position: 5, grid: 3 }, 'You finished 5th, down 2 places from 3rd on the grid'],
    [{ position: 1, grid: 1 }, 'You finished 1st, where you started on the grid'],
    [{ position: null, disqualified: true }, 'You were disqualified'],
  ])('sums up %o', (changes, headline) => {
    expect(story(car(changes)).headline).toBe(headline);
  });

  it('says on which lap a car broke down', () => {
    expect(story(car({ position: null }), undefined, 38).headline).toBe('You retired on lap 38');
  });

  it('says a car crashed out, in the headline and the result', () => {
    const crashed = story(car({ position: null, retirementCause: 'crash' }), undefined, 12);

    expect(crashed.headline).toBe('You crashed out on lap 12');
    expect(crashed.result).toEqual({ value: 'DNF', detail: 'Crash' });
  });

  it("says a driver error was a crash of the player's own, not a failure of the car", () => {
    const erred = story(car({ position: null, retirementCause: 'error' }), undefined, 40);

    expect(erred.headline).toBe('You crashed out on lap 40');
    expect(erred.result).toEqual({ value: 'DNF', detail: 'Driver error' });
  });

  it('says where a car was before a penalty that cost it places, and its gap for one that did not', () => {
    const resultFrom = (placeOverTheLine: number) =>
      story(car({ penaltyInSeconds: 10 }), undefined, undefined, placeOverTheLine).result;

    expect(resultFrom(1)).toEqual({ value: 'P5', detail: 'P1 before the 10 s penalty' });
    expect(resultFrom(5)).toEqual({ value: 'P5', detail: '+4.0 s behind the winner' });
  });

  it('says a winner won', () => {
    expect(story(car({ position: 1 })).result).toEqual({ value: 'P1', detail: 'Won the race' });
  });

  it.each([
    [{ position: 8 }, { value: 'Ahead', detail: 'Bea finished P8' }],
    [{ position: 2 }, { value: 'Behind', detail: 'Bea finished P2' }],
    [{ position: null }, { value: 'Ahead', detail: 'Bea did not finish' }],
    [
      { position: null, disqualified: true },
      { value: 'Ahead', detail: 'Bea was disqualified' },
    ],
  ])('compares the player with a teammate who is %o', (changes, teammate) => {
    expect(story(car(), car({ driverName: 'Bea', ...changes })).teammate).toEqual(teammate);
  });
});
