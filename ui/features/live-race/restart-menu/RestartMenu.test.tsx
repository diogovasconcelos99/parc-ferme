// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Strategy } from '../../../../engine';
import type { PlanCheck } from '../../../shared/plans';
import { RestartMenu } from './RestartMenu';
import type { RestartMenuView } from './restartMenuView';

afterEach(cleanup);

const teamPlan: Strategy = { startingCompound: 'medium', stops: [] };
const oneStop: Strategy = { startingCompound: 'soft', stops: [{ lap: 45, compound: 'hard' }] };
const fine: PlanCheck = { problems: [], timeBehindFastestInSeconds: 1.25 };
const tyre = { newTyreLap: '1:36.872', lossPerLap: '+0.120 s', cliffAfter: 'None' };
const view: RestartMenuView = {
  year: 2027,
  round: 3,
  rounds: 3,
  circuitName: 'East Bay',
  country: 'Estland',
  suspensionLine: 'Red flag on lap 28, race suspended after lap 29',
  laps: 70,
  lapsLeft: 41,
  restartPosition: 2,
  racedStints: [
    { compound: 'soft', laps: 20 },
    { compound: 'medium', laps: 9 },
  ],
  usedCompounds: ['soft', 'medium'],
  stopCostInSeconds: 18.75,
  floorDamage: '+0.2 s per lap',
  penalties: '5 s to serve',
  trackNow: 'Dry',
  weather: null,
  tyres: [
    { compound: 'soft', ...tyre },
    { compound: 'medium', ...tyre },
    { compound: 'hard', ...tyre },
  ],
  teamPlan,
  teamPlanSummary: 'restart on Medium, no stops',
  options: [
    { strategy: teamPlan, summary: 'team', stops: 0, timeBehindFastestInSeconds: 0 },
    { strategy: oneStop, summary: 'other', stops: 1, timeBehindFastestInSeconds: 4.5 },
  ],
  order: [
    {
      position: 1,
      driverId: 'carl',
      driverName: 'Carl',
      teamName: 'Beta',
      isPlayer: false,
      cameInOn: { compound: 'hard', laps: 12 },
    },
    {
      position: 2,
      driverId: 'bea',
      driverName: 'Bea',
      teamName: 'Alpha',
      isPlayer: true,
      cameInOn: { compound: 'medium', laps: 9 },
    },
  ],
  checkPlan: () => fine,
};

const renderMenu = (shown: Partial<RestartMenuView> = {}, busy = false) => {
  const onRestart = vi.fn();
  render(<RestartMenu view={{ ...view, ...shown }} busy={busy} onRestart={onRestart} />);
  return onRestart;
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const factOf = (label: string) => screen.getAllByText(label)[0]?.nextElementSibling;

describe('RestartMenu', () => {
  it('has the race as it stopped', () => {
    renderMenu();

    expect(screen.getByText(/Red flag on lap 28, race suspended after lap 29/)).toBeTruthy();
    expect(factOf('Restart')?.textContent).toBe('P2 of 2');
    expect(factOf('Laps left')?.textContent).toBe('41 of 70');
    expect(factOf('Floor damage')?.textContent).toBe('+0.2 s per lap');
    expect(factOf('Penalties')?.textContent).toBe('5 s to serve');
    expect(factOf('Track now')?.textContent).toBe('Dry');
    const raced = factOf('Raced on so far') as HTMLElement;
    expect(
      within(raced)
        .getAllByRole('img')
        .map((badge) => badge.getAttribute('aria-label')),
    ).toEqual(['Soft', 'Medium']);
    const [, carl] = screen.getAllByRole('row').slice(-3);
    expect(carl?.textContent).toBe('1CarlBeta12');
  });

  it('starts on the team’s plan, and restarts on the one the player makes', () => {
    const onRestart = renderMenu();
    expect(screen.getByText('Lap 30')).toBeTruthy();
    const restartTyre = within(screen.getByRole('group', { name: 'Restart tyre' }));
    expect(restartTyre.getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(restartTyre.getByRole('button', { name: 'Hard' }));
    fireEvent.click(button('Add stop'));
    fireEvent.click(button('Stop 1 a lap later'));
    fireEvent.click(button('Restart race'));

    expect(onRestart).toHaveBeenCalledExactlyOnceWith({
      startingCompound: 'hard',
      stops: [{ lap: 50, compound: 'hard' }],
    });
  });

  it('goes back to the team’s plan', () => {
    const onRestart = renderMenu();
    fireEvent.click(button('Add stop'));
    fireEvent.click(button('Reset to team plan'));
    fireEvent.click(button('Restart race'));

    expect(onRestart).toHaveBeenCalledExactlyOnceWith(teamPlan);
  });

  it('does not restart on a plan with problems, nor while the game is busy', () => {
    renderMenu({
      checkPlan: () => ({ problems: ['Too few compounds'], timeBehindFastestInSeconds: null }),
    });
    expect(screen.getByText('Too few compounds')).toBeTruthy();
    expect(button('Restart race').disabled).toBe(true);
    cleanup();

    renderMenu({}, true);
    expect(button('Restart race').disabled).toBe(true);
  });

  it('has the forecast in place of the track, and every tyre on offer, in the wet', () => {
    const compounds = ['soft', 'medium', 'hard', 'intermediate', 'wet'] as const;
    renderMenu({
      tyres: compounds.map((compound) => ({ compound, ...tyre })),
      weather: {
        trackNow: 'wet',
        nowShare: 0.4,
        stretches: [{ condition: 'wet', laps: 70 }],
        rain: [],
        note: null,
        description: 'Track: wet to lap 70.',
      },
    });

    expect(screen.getByRole('img', { name: 'Track: wet to lap 70.' })).toBeTruthy();
    expect(screen.queryByText('Track now')).toBeNull();
    const restartTyre = within(screen.getByRole('group', { name: 'Restart tyre' }));
    expect(restartTyre.getAllByRole('button')).toHaveLength(5);
  });
});
