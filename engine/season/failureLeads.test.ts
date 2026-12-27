import { describe, expect, it } from 'vitest';
import type { RaceResult, RetirementCause } from '../racing';
import { failureLeadsOf } from './failureLeads';
import type { Season } from './schema';

const pairings = [
  { driverId: 'ana', teamId: 'red' },
  { driverId: 'bia', teamId: 'red' },
  { driverId: 'caio', teamId: 'blue' },
  { driverId: 'duda', teamId: 'blue' },
];

/* A result with only what the count reads: who retired, and why. */
const raceWith = (retirements: Readonly<Record<string, RetirementCause>>): RaceResult =>
  ({
    retired: pairings.filter(({ driverId }) => driverId in retirements),
    details: {
      retirementCauses: pairings
        .filter(({ driverId }) => driverId in retirements)
        .map(({ driverId }) => retirements[driverId]),
    },
  }) as unknown as RaceResult;

const seasonWith = (
  results: readonly RaceResult[],
  entries: Season['entries'] = pairings,
): Season => ({ entries, results }) as unknown as Season;

const anaBreaksDown = seasonWith([raceWith({ ana: 'mechanical' })]);

describe('failureLeadsOf', () => {
  it("leaves crashes and drivers' own errors out of the count", () => {
    const season = seasonWith([raceWith({ ana: 'error', caio: 'crash' })]);

    expect(failureLeadsOf([], season, 5)).toEqual({ ana: 0, bia: 0, caio: 0, duda: 0 });
  });

  it("counts each driver's mechanical failures against their teammate's", () => {
    const season = seasonWith([
      raceWith({ ana: 'mechanical', caio: 'mechanical', duda: 'mechanical' }),
      raceWith({ ana: 'mechanical' }),
    ]);

    expect(failureLeadsOf([], season, 5)).toEqual({ ana: 2, bia: -2, caio: 0, duda: 0 });
  });

  it('leaves crashes out', () => {
    const season = seasonWith([raceWith({ ana: 'crash' })]);

    expect(failureLeadsOf([], season, 5)).toMatchObject({ ana: 0, bia: 0 });
  });

  it('takes a result with no causes recorded as mechanical failures', () => {
    const result = { retired: [pairings[0]] } as unknown as RaceResult;

    expect(failureLeadsOf([], seasonWith([result]), 5)).toMatchObject({ ana: 1, bia: -1 });
  });

  it('carries the count over only the last seasons asked for', () => {
    const past = [anaBreaksDown, anaBreaksDown, anaBreaksDown];

    expect(failureLeadsOf(past, seasonWith([]), 3)).toMatchObject({ ana: 2, bia: -2 });
  });

  it('starts a new pairing level', () => {
    const swapped = [
      { driverId: 'ana', teamId: 'red' },
      { driverId: 'caio', teamId: 'red' },
    ];

    expect(failureLeadsOf([anaBreaksDown], seasonWith([], swapped), 5)).toEqual({
      ana: 0,
      caio: 0,
    });
  });

  it('does not count a season the two spent at another team', () => {
    const elsewhere = pairings.map((entry) =>
      entry.teamId === 'red' ? { ...entry, teamId: 'green' } : entry,
    );
    const past = seasonWith([raceWith({ ana: 'mechanical' })], elsewhere);

    expect(failureLeadsOf([past], seasonWith([]), 5)).toMatchObject({ ana: 0, bia: 0 });
  });
});
