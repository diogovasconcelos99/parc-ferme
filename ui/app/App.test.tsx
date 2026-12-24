// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSeedWorld, SEED_YEAR } from '../../engine';
import { teamOptions } from '../features/new-career';
import { memorySaveSlot } from '../testing/memorySaveSlot';
import { App } from './App';
import { createGameStore } from './gameStore';

afterEach(cleanup);

const world = loadSeedWorld();

const renderApp = async () => {
  const store = createGameStore(world, () => 1, memorySaveSlot());
  await store.load();
  render(<App store={store} teams={teamOptions(world, SEED_YEAR)} />);
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

/* The first driver offered on Choose driver starts the career. */
const startCareer = async () => {
  click('New game');
  const [firstDriver] = screen
    .getAllByRole('listitem')
    .flatMap((item) => Array.from(item.querySelectorAll('button')));
  if (!firstDriver) throw new Error('No driver is offered');
  fireEvent.click(firstDriver);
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
});
