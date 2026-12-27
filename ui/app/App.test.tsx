// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSeedWorld, SEED_YEAR } from '../../engine';
import { teamOptions } from '../features/new-career';
import { memorySaveSlot } from '../testing/memorySaveSlot';
import { App } from './App';
import { createGameStore, type GameStore } from './gameStore';

afterEach(cleanup);

const world = loadSeedWorld();

const renderApp = async (overrides: Partial<GameStore> = {}) => {
  const store = { ...createGameStore(world, () => 1, memorySaveSlot()), ...overrides };
  await store.load();
  render(<App store={store} teams={teamOptions(world, SEED_YEAR)} />);
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

/* The career starts with the first driver offered on Choose driver. */
const startCareer = async () => {
  click('New game');
  const [firstDriver] = screen
    .getAllByRole('listitem')
    .flatMap((item) => Array.from(item.querySelectorAll('button')));
  if (!firstDriver) throw new Error('No driver is offered');
  fireEvent.click(firstDriver);
  click(/^Start career as /);
  await screen.findByRole('navigation', { name: 'Main' });
};

describe('App', () => {
  it('has one main landmark, with and without the sidebar', async () => {
    await renderApp();
    expect(screen.getAllByRole('main')).toHaveLength(1);

    await startCareer();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main').querySelector('nav[aria-label="Main"]')).toBeNull();
  });

  it('tells the player when the game refuses an action, until they dismiss it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await renderApp({ recordRace: () => Promise.reject(new RangeError('Refused')) });
    await startCareer();

    click('Sim race');
    expect((await screen.findByRole('alert')).textContent).toContain('nothing changed');
    click('Dismiss');

    expect(screen.queryByRole('alert')).toBeNull();
    consoleError.mockRestore();
  });

  it('shows History after simulating seasons with a profile open', async () => {
    await renderApp();
    await startCareer();
    click('Standings');
    const [driverLink] = screen.getByRole('table', { name: /driver/i }).querySelectorAll('button');
    if (!driverLink) throw new Error('No driver is listed');
    fireEvent.click(driverLink);
    expect(screen.getByRole('button', { name: 'Close' })).toBeDefined();

    click('Sim 10 seasons (debug)');

    await screen.findByRole('heading', { level: 1, name: /history/i });
    expect(heading()).toMatch(/history/i);
  });

  it('opens every screen the sidebar leads to', async () => {
    await renderApp();
    await startCareer();
    const sidebar = () => screen.getByRole('navigation', { name: 'Main' });

    for (const name of [
      'Standings',
      'Free agents',
      'Rookies',
      'Retired drivers',
      'Transfers',
      'History',
      'Records',
      'Calendar',
    ]) {
      fireEvent.click(within(sidebar()).getByRole('button', { name }));
      expect(heading()?.toLowerCase()).toContain(name.toLowerCase());
    }
    fireEvent.click(within(sidebar()).getByRole('button', { name: 'Main menu' }));
    click('Continue');
    expect(heading()).toContain('Calendar');
  });

  it('plans, watches and records a race, then shows its result', async () => {
    await renderApp();
    await startCareer();

    click('Next race');
    expect(screen.getByRole('button', { name: 'Start race' })).toBeDefined();
    click('Back');
    click('Next race');
    click('Start race');
    click('Sim to flag');
    click('Race result');

    await screen.findByRole('navigation', { name: 'Main' });
    expect(screen.getByRole('button', { name: 'Back to calendar' })).toBeDefined();
    expect(screen.getByRole('table').textContent).toContain('Pts');
  });

  it('plays on through a finished season, and closes profiles one at a time or all at once', async () => {
    await renderApp();
    await startCareer();

    click('Sim to season end');
    await screen.findByRole('heading', { level: 1, name: /standings/i });
    const [driverLink] = screen.getAllByRole('table')[0]?.querySelectorAll('button') ?? [];
    if (!driverLink) throw new Error('No driver is listed');
    const standingsTitle = heading();
    fireEvent.click(driverLink);
    /* The first profile has nothing to go back to; one opened from it does. */
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    const driverTitle = heading();
    const [teamLink] = screen
      .getByRole('list', { name: 'About the driver' })
      .querySelectorAll('button');
    if (!teamLink) throw new Error('The driver has no team');
    fireEvent.click(teamLink);
    click('Back');
    expect(heading()).toBe(driverTitle);
    click('Close');
    expect(heading()).toBe(standingsTitle);
    fireEvent.click(screen.getAllByRole('table')[0]?.querySelector('button') ?? driverLink);
    click('Close');
    expect(heading()).toBe(standingsTitle);
  });
});
