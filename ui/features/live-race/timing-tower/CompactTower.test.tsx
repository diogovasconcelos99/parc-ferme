// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowCells } from '../../../testing/tables';
import { CompactTower, type TowerMode } from './CompactTower';
import type { LiveRaceRow } from '../liveRaceView';

const row = (driverCode: string, overrides: Partial<LiveRaceRow> = {}): LiveRaceRow => ({
  position: 2,
  placesGained: 0,
  disqualified: false,
  driverId: driverCode.toLowerCase(),
  driverName: `Driver ${driverCode}`,
  driverCode,
  fastestLap: false,
  penaltyInSeconds: 0,
  tookFlag: false,
  raceTime: null,
  teamId: 'alpha',
  teamName: 'Alpha',
  isPlayer: false,
  stints: [{ compound: 'medium', laps: 5 }],
  compound: 'medium',
  tyreAge: 5,
  sectors: [],
  lastLap: '-',
  lastLapBest: null,
  cleanAirLap: '-',
  passChance: '-',
  interval: '+0.400 s',
  gap: '+3.000 s',
  ...overrides,
});

const rows = [
  row('LEA', { position: 1, placesGained: 2 }),
  row('SEC', { placesGained: -1 }),
  row('OUT', { position: null, placesGained: null, gap: 'Lap 4' }),
];

const tower = (mode: TowerMode, shown: readonly LiveRaceRow[] = rows) =>
  render(<CompactTower rows={shown} inPitLane={new Map()} mode={mode} onMode={vi.fn()} />);
const values = () => ['LEA', 'SEC', 'Lap 4'].map((name) => rowCells(name)[2]);

afterEach(cleanup);

describe('CompactTower', () => {
  it.each([
    ['interval', ['Interval', '+0.400', 'Lap 4']],
    ['gap', ['Leader', '+3.000', 'Lap 4']],
    ['places', ['▲ 2', '▼ 1', 'Lap 4']],
    ['tyres', ['5 laps', '5 laps', 'Lap 4']],
  ] as const)('shows %s in its value column, and why a car is out', (mode, expected) => {
    tower(mode);

    expect(values()).toEqual(expected);
  });

  it('marks a car that has just overtaken', () => {
    render(
      <CompactTower
        rows={rows}
        inPitLane={new Map()}
        overtakingDriverIds={new Set(['sec'])}
        mode="interval"
        onMode={vi.fn()}
      />,
    );

    expect(screen.getAllByRole('img', { name: 'Overtook' })).toHaveLength(1);
  });

  it('asks for the mode pressed', () => {
    const onMode = vi.fn();
    render(<CompactTower rows={rows} inPitLane={new Map()} mode="interval" onMode={onMode} />);

    fireEvent.click(screen.getByRole('button', { name: 'Gap' }));

    expect(onMode).toHaveBeenCalledWith('gap');
    expect(screen.getByRole('button', { name: 'Interval' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('marks the fastest lap and a car that took the flag', () => {
    tower('interval', [
      row('FAST', { fastestLap: true }),
      row('WIN', { position: 1, tookFlag: true, raceTime: '1:31:04.2' }),
    ]);

    expect(screen.getByRole('img', { name: 'Fastest lap' }).closest('tr')?.textContent).toContain(
      'FAST',
    );
    expect(screen.getByRole('img', { name: 'Took the flag' }).closest('tr')?.textContent).toContain(
      'WIN',
    );
    expect(rowCells('WIN')[2]).toBe('1:31:04.2');
  });

  it('marks the penalty a car has still to serve, in place of the fastest lap', () => {
    tower('interval', [
      row('LEA', { position: 1 }),
      row('PEN', { fastestLap: true, penaltyInSeconds: 15 }),
    ]);

    expect(rowCells('PEN')[1]).toBe('PEN+15');
    expect(rowCells('LEA')[1]).toBe('LEA');
    expect(screen.getByTitle('15 s penalty still to serve')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Fastest lap' })).toBeNull();
  });

  it('says a car is in the box in place of its value, whatever the mode', () => {
    render(
      <CompactTower
        rows={rows}
        inPitLane={new Map([['sec', 'stop']])}
        mode="gap"
        onMode={vi.fn()}
      />,
    );

    expect(values()).toEqual(['Leader', 'IN BOX', 'Lap 4']);
  });

  it('says a car that a red flag brought in is in the pit lane', () => {
    render(
      <CompactTower
        rows={rows}
        inPitLane={new Map([['sec', 'red-flag']])}
        mode="gap"
        onMode={vi.fn()}
      />,
    );

    expect(values()).toEqual(['Leader', 'PIT LANE', 'Lap 4']);
  });
});
