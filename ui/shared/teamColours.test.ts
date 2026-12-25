import { describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../../engine';
import { teamColoursOf } from './teamColours';

describe('teamColoursOf', () => {
  it('has colours of its own for every team in the seed data', () => {
    const neutral = teamColoursOf('no-such-team');

    expect(loadSeedWorld().teams.filter(({ id }) => teamColoursOf(id) === neutral)).toEqual([]);
  });
});
