import { beforeEach, describe, expect, it, vi } from 'vitest';
import { constructorStandings, driverStandings, teamOfDriver } from '../../../engine';
import { namesOf } from '../../shared/names';
import { statsOf } from '../../shared/statsCache';
import { fakeCareer, fakeNames } from '../../testing/fakeCareer';
import { fakeCareerStats, fakeDriverSeason, fakeDriverStats } from '../../testing/fakeStats';
import { seasonSummaryView } from './seasonSummaryView';

vi.mock('../../../engine');
vi.mock('../../shared/names');
vi.mock('../../shared/statsCache');

const career = fakeCareer();
const season = { ...career.season, year: 2027 };

beforeEach(() => {
  vi.mocked(namesOf).mockReturnValue(fakeNames);
  vi.mocked(teamOfDriver).mockReturnValue('beta');
  vi.mocked(driverStandings).mockReturnValue([
    { id: 'carl', position: 1, points: 50, finishes: [2] },
    { id: career.playerDriverId, position: 2, points: 36, finishes: [1, 1] },
  ]);
  vi.mocked(constructorStandings).mockReturnValue([
    { id: 'beta', position: 1, points: 60, finishes: [2] },
  ]);
  vi.mocked(statsOf).mockReturnValue(
    fakeCareerStats({
      drivers: [
        fakeDriverStats(career.playerDriverId, {
          poles: 9,
          podiums: 9,
          bySeason: [fakeDriverSeason({ year: 2027, poles: 3, podiums: 2 })],
        }),
      ],
    }),
  );
});

describe('seasonSummaryView', () => {
  it("names both champions and sums up the player's season", () => {
    expect(seasonSummaryView(career, season)).toEqual({
      contractUntil: 2027,
      champion: {
        driverId: 'carl',
        name: fakeNames.driver('carl'),
        teamId: 'beta',
        teamName: fakeNames.teamOfDriver('carl'),
        points: 50,
      },
      constructorsChampion: { teamId: 'beta', name: fakeNames.team('beta'), points: 60 },
      player: { position: 2, points: 36, wins: 1, poles: 3, podiums: 2 },
    });
  });

  it("gives the end of the player's contract for the current season only", () => {
    const signed = {
      ...career,
      world: {
        ...career.world,
        entries: [{ driverId: career.playerDriverId, teamId: 'beta', contractUntil: 2029 }],
      },
    };

    expect(seasonSummaryView(signed, signed.season)?.contractUntil).toBe(2029);
    const past = { ...signed.season, year: signed.season.year - 1 };
    expect(seasonSummaryView(signed, past)?.contractUntil).toBeNull();
  });

  it('has no player season for a player with no place in it', () => {
    vi.mocked(driverStandings).mockReturnValue([
      { id: 'carl', position: 1, points: 50, finishes: [2] },
    ]);

    expect(seasonSummaryView(career, season)?.player).toBeNull();
  });

  it('is null for a season with no standings', () => {
    vi.mocked(driverStandings).mockReturnValue([]);

    expect(seasonSummaryView(career, season)).toBeNull();
  });
});
