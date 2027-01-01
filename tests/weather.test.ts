/** The seed world's weather, with rain turned on, against how often the game is meant to be wet. */
import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../engine';
import { raceWeatherOf } from '../engine/racing';

const SEASONS = 4000;
const CAR_COUNT = 22;

describe('weather on the seed calendar', () => {
  it('gives about as many wet races, and as wet, as the game is meant to have', () => {
    const { circuits, balance } = loadSeedWorld();
    const weather = { ...balance.weather, rainChanceMultiplier: 1 };
    const { wetFrom } = balance.tyres.wetTrack;
    let wet = 0;
    let startWet = 0;
    let wetThroughout = 0;
    for (let season = 0; season < SEASONS; season++) {
      for (const [round, circuit] of circuits.entries()) {
        const seed = season * circuits.length + round;
        const { wetnessByLap } = raceWeatherOf(seed, circuit, CAR_COUNT, { weather });
        const isWet = wetnessByLap.map((wetness) => wetness >= wetFrom);
        if (!isWet.includes(true)) continue;
        wet++;
        if (isWet[0]) startWet++;
        if (!isWet.includes(false)) wetThroughout++;
      }
    }

    expect(Math.abs(wet / SEASONS - 5)).toBeLessThan(0.25);
    expect(Math.abs(startWet / wet - 0.4)).toBeLessThan(0.03);
    expect(Math.abs(wetThroughout / wet - 0.175)).toBeLessThan(0.02);
  });
});
