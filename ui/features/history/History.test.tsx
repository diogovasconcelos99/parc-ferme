// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { championTitle } from '../../shared/format';
import { tableRows } from '../../testing/tables';
import { History } from './History';
import type { HistoryRow } from './historyView';

afterEach(cleanup);

const rows: HistoryRow[] = [
  {
    year: 2027,
    driverId: 'bea',
    driverName: 'Bea',
    driverBadges: { real: false, rookie: false, titles: 1, defendingChampion: false },
    driverTeamId: 'beta',
    driverTeamName: 'Beta',
    constructorId: 'alpha',
    constructorName: 'Alpha',
    isPlayer: false,
  },
  {
    year: 2026,
    driverId: 'ana',
    driverName: 'Ana',
    driverBadges: { real: true, rookie: false, titles: 2, defendingChampion: false },
    driverTeamId: 'alpha',
    driverTeamName: 'Alpha',
    constructorId: 'alpha',
    constructorName: 'Alpha',
    isPlayer: true,
  },
];

describe('History', () => {
  it('lists champions in the order given', () => {
    render(<History rows={rows} onDriver={vi.fn()} onTeam={vi.fn()} onYear={vi.fn()} />);

    expect(tableRows('Champions').slice(1)).toEqual([
      ['2027', 'Bea', 'Beta', 'Alpha'],
      /* The 2 is the title count beside the trophy. */
      ['2026', 'Ana2', 'Alpha', 'Alpha'],
    ]);
  });

  it("shows each row's own badges", () => {
    render(<History rows={rows} onDriver={vi.fn()} onTeam={vi.fn()} onYear={vi.fn()} />);

    expect(screen.getAllByRole('img').map((icon) => icon.getAttribute('aria-label'))).toEqual([
      championTitle(1),
      'Real-life driver',
      championTitle(2),
    ]);
  });

  it("opens a champion's profile and goes back", () => {
    const onDriver = vi.fn();
    render(<History rows={rows} onDriver={onDriver} onTeam={vi.fn()} onYear={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Bea' }));

    expect(onDriver).toHaveBeenCalledExactlyOnceWith('bea');
  });

  it('says so before any season is complete', () => {
    render(<History rows={[]} onDriver={vi.fn()} onTeam={vi.fn()} onYear={vi.fn()} />);

    expect(screen.queryByText('No season has been completed yet.')).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('opens team profiles from both team columns', () => {
    const onTeam = vi.fn();
    render(<History rows={rows} onDriver={vi.fn()} onTeam={onTeam} onYear={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));

    expect(onTeam).toHaveBeenCalledExactlyOnceWith('beta');
    expect(screen.getAllByRole('button', { name: 'Alpha' })).toHaveLength(3);
  });

  it("opens a year's standings", () => {
    const onYear = vi.fn();
    render(<History rows={rows} onDriver={vi.fn()} onTeam={vi.fn()} onYear={onYear} />);

    fireEvent.click(screen.getByRole('button', { name: '2026' }));

    expect(onYear).toHaveBeenCalledExactlyOnceWith(2026);
  });
});
