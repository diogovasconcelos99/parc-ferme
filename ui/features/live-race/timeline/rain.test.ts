import { describe, expect, it } from 'vitest';
import { rainyRaceLaps, wetTrack } from '../../../testing/fakeWeather';
import { raceTimelineOf } from './raceTimeline';
import { rainEventsOf, rainSpellsOf } from './rain';

const shower = (startsAtLap: number, endsAtLap: number, strength = 1) => ({
  startsAtLap,
  endsAtLap,
  strength,
});
const spellsOf = (...showers: ReturnType<typeof shower>[]) =>
  rainSpellsOf({ showers, wetnessByLap: [] }, 10);

describe('rainSpellsOf', () => {
  it('keeps to the race, leaving out rain that is over before it', () => {
    expect(spellsOf(shower(-4, -1), shower(-0.5, 3), shower(8, 14))).toEqual([
      { startsAtLap: 0, endsAtLap: 3, strength: 1 },
      { startsAtLap: 8, endsAtLap: 10, strength: 1 },
    ]);
  });

  it('takes showers that overlap as one, as strong as the strongest', () => {
    expect(spellsOf(shower(1, 6, 0.4), shower(2, 4, 0.8), shower(5, 8, 0.6))).toEqual([
      { startsAtLap: 1, endsAtLap: 8, strength: 0.8 },
    ]);
  });
});

describe('rainEventsOf', () => {
  const eventsOf = (...race: Parameters<typeof rainyRaceLaps>) =>
    rainEventsOf(raceTimelineOf(rainyRaceLaps(...race)), wetTrack);

  it("tells rain as far into the leader's lap as it starts, with what it does to the track", () => {
    expect(eventsOf([[1.4, 5.6, 0.85]], [0, 0, 0.3, 0.6, 0.7, 0.8, 0.5, 0.2])).toMatchObject([
      {
        lap: 2,
        timeInSeconds: 140,
        rainsUntilLap: 6,
        strength: 0.85,
        wetFrom: [
          { condition: 'wet', lap: 3 },
          { condition: 'very-wet', lap: 5 },
        ],
        staysDamp: false,
      },
    ]);
  });

  it('tells rain to the flag, and rain too light to make the track wet', () => {
    expect(eventsOf([[1.5, 9]], [0, 0, 0.1, 0.2])).toMatchObject([
      { rainsUntilLap: null, wetFrom: [], staysDamp: true },
    ]);
  });

  it('tells only what gets worse when the track is wet already', () => {
    expect(eventsOf([[1.5, 3.5]], [0.5, 0.4, 0.6, 0.7])).toMatchObject([
      { wetFrom: [{ condition: 'very-wet', lap: 4 }], staysDamp: false },
    ]);
    expect(eventsOf([[1.5, 3.5]], [0.9, 0.8, 0.8, 0.8])).toMatchObject([
      { wetFrom: [], staysDamp: false },
    ]);
  });

  it('has nothing to tell of rain from before the start, or of a dry race', () => {
    expect(eventsOf([[-2, 2]], [0.8, 0.8, 0.4])).toEqual([]);
    expect(eventsOf([], [0, 0, 0])).toEqual([]);
  });
});
