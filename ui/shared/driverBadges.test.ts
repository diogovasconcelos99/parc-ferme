import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isRookieIn, isSeasonComplete, isSeedDriver } from '../../engine';
import { fakeCareer } from '../testing/fakeCareer';
import { fakeCareerStats } from '../testing/fakeStats';
import { driverBadgesOf } from './driverBadges';
import { statsOf } from './statsCache';

vi.mock('../../engine');
vi.mock('./statsCache');

const career = fakeCareer();
const year = career.season.year;
const champion = (championYear: number, driverId: string) => ({
  year: championYear,
  driverId,
  driverTeamId: 'alpha',
  constructorId: 'alpha',
});

beforeEach(() => {
  vi.mocked(isSeedDriver).mockImplementation((id) => id === 'ana');
  vi.mocked(isRookieIn).mockReturnValue(false);
  vi.mocked(isSeasonComplete).mockReturnValue(false);
  vi.mocked(statsOf).mockReturnValue({
    ...fakeCareerStats({}),
    champions: [champion(year - 2, 'ana'), champion(year - 1, 'bea'), champion(year, 'ana')],
  });
});

describe('driverBadgesOf', () => {
  it('counts only earlier titles while the season runs', () => {
    const badges = driverBadgesOf(career, year);
    expect(badges('ana')).toEqual({
      real: true,
      rookie: false,
      titles: 1,
      defendingChampion: false,
    });
    expect(badges('bea')).toMatchObject({ real: false, titles: 1, defendingChampion: true });
  });

  it('hands the crown to the winner once the current season is over', () => {
    vi.mocked(isSeasonComplete).mockReturnValue(true);
    const badges = driverBadgesOf(career, year);
    expect(badges('ana')).toMatchObject({ titles: 2, defendingChampion: true });
    expect(badges('bea')).toMatchObject({ defendingChampion: false });
  });

  it('shows a past season as it was during it', () => {
    vi.mocked(isSeasonComplete).mockReturnValue(true);
    const badges = driverBadgesOf(career, year - 1);
    expect(badges('ana')).toMatchObject({ titles: 1, defendingChampion: true });
    expect(badges('bea')).toMatchObject({ titles: 0, defendingChampion: false });
  });
});
