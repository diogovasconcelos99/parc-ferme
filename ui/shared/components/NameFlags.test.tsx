// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSeedWorld } from '../../../engine';
import { TEAM_COUNTRIES } from '../countries';
import { DriverCountryContext } from './DriverCountryContext';
import { DriverLink } from './DriverLink';
import { TeamLink } from './TeamLink';

afterEach(cleanup);

describe('flags beside names', () => {
  it('has a flag for every team in the game', () => {
    const withoutFlag = loadSeedWorld().teams.filter((team) => !TEAM_COUNTRIES[team.id]);

    expect(withoutFlag).toEqual([]);
  });

  it("shows a team's flag only where asked for", () => {
    const link = (showFlag: boolean) => (
      <TeamLink teamId="ferrari" name="Ferrari" onTeam={vi.fn()} showFlag={showFlag} />
    );
    const { rerender } = render(link(true));
    expect(screen.getByRole('img', { name: 'Italy' })).toBeDefined();

    rerender(link(false));
    expect(screen.queryByRole('img')).toBeNull();
  });

  it("shows a driver's flag unless turned off", () => {
    const link = (showFlag: boolean) => (
      <DriverCountryContext value={() => 'Spain'}>
        <DriverLink driverId="ana" name="Ana" onDriver={vi.fn()} showFlag={showFlag} />
      </DriverCountryContext>
    );
    const { rerender } = render(link(true));
    expect(screen.getByRole('img', { name: 'Spain' })).toBeDefined();

    rerender(link(false));
    expect(screen.queryByRole('img')).toBeNull();
  });
});
