// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import { rowCells } from '../../testing/tables';
import { LiveRace } from './LiveRace';
import type { LiveRaceView, PitCallView } from './liveRaceView';
import { callLapAt, playerPitEntriesInSeconds } from './pitCalls';
import type { RaceTimeline } from './raceTimeline';

vi.mock('./pitCalls');

const NO_SECTORS = Array.from({ length: 3 }, () => ({ time: '-', mark: null }));

/* A race whose screen changes at 5 s, 10 s and 20 s on its clock, and ends at 20 s. */
const timeline: RaceTimeline = {
  laps: 2,
  timingPointsPerLap: 1,
  timingPointShares: [1],
  raceStates: [],
  cars: [],
  passes: [],
  timeLosses: [],
  safetyCarPeriods: [],
  momentsInSeconds: [5, 10, 20],
  finishInSeconds: 20,
};

/* A stand-in view that shows the clock it was asked for. */
const viewAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
  year: 2027,
  circuitName: 'East',
  country: 'Eastland',
  round: 3,
  rounds: 3,
  lapLine: started ? `At ${raceTimeInSeconds} s` : 'On the grid',
  lap: started ? 1 : 0,
  laps: 2,
  planLine: null,
  safetyCarLine: null,
  stopCosts: { racing: '20.8 s', behindSafetyCar: '13.0 s' },
  playerStints: null,
  disqualifiedLine: null,
  rows: [],
  fastestLap: null,
  finished: raceTimeInSeconds >= 20,
});

/* A stand-in pit panel: Hard selected on lap 7, the lap a call is for whenever there is one. */
const pitCallAt = (_raceTimeInSeconds: number, callLap: number | null): PitCallView => ({
  callLap,
  heading: 'Box this lap for',
  tyres: [
    { compound: 'soft', letter: 'S', label: 'Box for Soft', selected: false },
    { compound: 'medium', letter: 'M', label: 'Box for Medium', selected: false },
    { compound: 'hard', letter: 'H', label: 'Boxing for Hard', selected: true },
  ],
  callLine: 'Boxing this lap for Hard.',
  tyresLine: 'On Soft, 6 laps old.',
  warningLine: 'The plan races on fewer than 2 compounds.',
  stopCost: '19.3 s',
  isStopCheaper: false,
});

const button = (name: string) => screen.getByRole('button', { name });
const afterMilliseconds = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  vi.mocked(callLapAt).mockReturnValue(null);
  vi.mocked(playerPitEntriesInSeconds).mockReturnValue([]);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LiveRace', () => {
  it('opens paused on the grid at 1x, and Sim to flag jumps to the end on this screen', () => {
    const onFinish = vi.fn();
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={onFinish}
      />,
    );
    afterMilliseconds(10_000);

    expect(screen.getByText('On the grid')).toBeTruthy();
    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Sim to flag'));
    expect(screen.getByText('At 20 s')).toBeTruthy();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();
    fireEvent.click(button('Race result'));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('plays the race in race seconds at the chosen speed, and holds it while paused', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Play'));
    afterMilliseconds(6_000);
    expect(screen.getByText('At 5 s')).toBeTruthy();

    fireEvent.click(button('Pause'));
    afterMilliseconds(30_000);
    expect(screen.getByText('At 5 s')).toBeTruthy();

    fireEvent.click(button('4x'));
    fireEvent.click(button('Play'));
    /* 1 s on screen at 4x: the clock goes from about 6 s to about 10 s. */
    afterMilliseconds(1_100);
    expect(screen.getByText('At 10 s')).toBeTruthy();
  });

  it('stops at the flag, where Race result takes the place of the playback buttons', () => {
    const onFinish = vi.fn();
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={onFinish}
      />,
    );

    fireEvent.click(button('32x'));
    fireEvent.click(button('Play'));
    afterMilliseconds(2_000);

    expect(screen.queryByRole('toolbar')).toBeNull();
    fireEvent.click(button('Race result'));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("says the safety car is out in the tower's header, in place of the game's name", () => {
    const withSafetyCar = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      safetyCarLine: started ? 'Safety car in this lap' : null,
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={withSafetyCar}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    expect(screen.queryByText('Parc Fermé')).not.toBeNull();

    fireEvent.click(button('Play'));

    expect(screen.queryByText('Safety car in this lap')).not.toBeNull();
    expect(screen.queryByText('Parc Fermé')).toBeNull();
  });

  it("shows what a stop costs in the pit wall, beside the player's position", () => {
    const running = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      rows: [
        {
          position: 4,
          placesGained: 0,
          disqualified: false,
          driverId: 'ana',
          driverName: 'Ana',
          driverCode: 'ANA',
          fastestLap: false,
          tookFlag: false,
          raceTime: null,
          teamId: 'alpha',
          teamName: 'Alpha',
          isPlayer: true,
          stints: [{ compound: 'soft' as const, laps: 4 }],
          compound: 'soft',
          tyreAge: 4,
          sectors: NO_SECTORS,
          lastLap: '1:30.000',
          lastLapBest: null,
          cleanAirLap: '1:29.500',
          passChance: '-',
          interval: '+0.4 s',
          gap: '+3.0 s',
        },
      ],
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={running}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByText('Est. time lost per stop').nextElementSibling?.textContent).toBe(
      '19.3 s',
    );
  });

  it('marks a disqualified car DSQ and tells the player why, as a status', () => {
    const disqualifiedAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      disqualifiedLine:
        'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
      rows: [
        {
          position: null,
          placesGained: null,
          disqualified: true,
          driverId: 'ana',
          driverName: 'Ana',
          driverCode: 'ANA',
          fastestLap: false,
          tookFlag: false,
          raceTime: null,
          teamId: 'alpha',
          teamName: 'Alpha',
          isPlayer: true,
          stints: [
            { compound: 'medium' as const, laps: 30 },
            { compound: 'medium' as const, laps: 28 },
          ],
          compound: 'medium',
          tyreAge: 28,
          sectors: NO_SECTORS,
          lastLap: '1:30.000',
          lastLapBest: null,
          cleanAirLap: '1:29.500',
          passChance: '12.5% (-0.25 s)',
          interval: '-',
          gap: 'Pit rules',
        },
      ],
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={disqualifiedAt}
        pitCallAt={(...at) => ({ ...pitCallAt(...at), stopCost: null })}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByText('Est. time lost per stop').nextElementSibling?.textContent).toBe('-');
    expect(rowCells('ANA')).toEqual(['DSQ', 'ANA', 'Pit rules', 'M', '']);
    fireEvent.click(button('Full timing'));
    expect(rowCells('ANA')[0]).toBe('DSQ');
    fireEvent.click(button('Debug'));
    expect(rowCells('ANA')).toContain('12.5% (-0.25 s)');
    expect(screen.getByRole('status').textContent).toBe(
      'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
    );
  });

  it("shows each car's places gained and lost from the grid beside its position", () => {
    const row = (driverName: string, position: number | null, placesGained: number | null) => ({
      position,
      placesGained,
      disqualified: false,
      driverId: driverName.toLowerCase(),
      driverName,
      driverCode: driverName.toUpperCase(),
      fastestLap: false,
      tookFlag: false,
      raceTime: null,
      teamId: 'alpha',
      teamName: 'Alpha',
      isPlayer: false,
      stints: [{ compound: 'medium' as const, laps: 5 }],
      compound: 'medium' as const,
      tyreAge: 5,
      sectors: NO_SECTORS,
      lastLap: '1:30.000',
      lastLapBest: null,
      cleanAirLap: '1:30.000',
      passChance: '-',
      interval: '-',
      gap: '-',
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={(raceTimeInSeconds, started) => ({
          ...viewAt(raceTimeInSeconds, started),
          rows: [row('Bea', 1, 2), row('Ana', 2, 0), row('Carl', 3, -2), row('Dan', null, null)],
        })}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Full timing'));
    expect(['BEA', 'ANA', 'CARL', 'DAN'].map((code) => rowCells(code).slice(0, 3))).toEqual([
      ['1', 'BEA', '▲ 2'],
      ['2', 'ANA', '–'],
      ['3', 'CARL', '▼ 2'],
      ['OUT', 'DAN', '-'],
    ]);
  });

  it("shows a car's last two sets of tyres, with every set on hover", () => {
    const sets = [
      { compound: 'soft' as const, laps: 3 },
      { compound: 'soft' as const, laps: 2 },
      { compound: 'medium' as const, laps: 12 },
      { compound: 'soft' as const, laps: 1 },
      { compound: 'hard' as const, laps: 40 },
    ];
    const manyStopsAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      rows: [
        {
          position: 1,
          placesGained: 0,
          disqualified: false,
          driverId: 'ana',
          driverName: 'Ana',
          driverCode: 'ANA',
          fastestLap: false,
          tookFlag: false,
          raceTime: null,
          teamId: 'alpha',
          teamName: 'Alpha',
          isPlayer: true,
          stints: sets,
          compound: 'hard',
          tyreAge: 40,
          sectors: NO_SECTORS,
          lastLap: '1:30.000',
          lastLapBest: null,
          cleanAirLap: '1:30.000',
          passChance: '-',
          interval: '-',
          gap: '-',
        },
      ],
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={manyStopsAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Full timing'));
    expect(rowCells('ANA')).toContain('…S1H40');
    expect(screen.getByTitle('S 3 · S 2 · M 12 · S 1 · H 40').textContent).toBe('…S1H40');
  });

  it('shows the sector times with all columns, each saying on hover how good it is', () => {
    const sectors = [
      { time: '28.114', mark: 'race-best' as const },
      { time: '31.002', mark: 'personal-best' as const },
      { time: '19.480', mark: 'neutral' as const },
    ];
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={(raceTimeInSeconds, started) => ({
          ...viewAt(raceTimeInSeconds, started),
          rows: [
            {
              position: 1,
              placesGained: 0,
              disqualified: false,
              driverId: 'ana',
              driverName: 'Ana',
              driverCode: 'ANA',
              fastestLap: false,
              tookFlag: false,
              raceTime: null,
              teamId: 'alpha',
              teamName: 'Alpha',
              isPlayer: true,
              stints: [{ compound: 'medium', laps: 5 }],
              compound: 'medium',
              tyreAge: 5,
              sectors,
              lastLap: '1:18.596',
              lastLapBest: null,
              cleanAirLap: '1:18.500',
              passChance: '-',
              interval: '-',
              gap: '-',
            },
          ],
        })}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    expect(screen.queryByText('28.114')).toBeNull();

    fireEvent.click(button('Full timing'));

    expect(screen.getByText('28.114').title).toBe('Best of the race');
    expect(screen.getByText('31.002').title).toBe("Driver's best");
    expect(screen.getByText('19.480').title).toBe('No best');
  });

  it('shows the circuit map beside the table', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('img', { name: /Circuit map/ })).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('keeps the debug columns back until Debug is pressed in the full timing', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    const header = (name: string) => screen.queryByRole('columnheader', { name });

    expect(header('Pass chance')).toBeNull();
    fireEvent.click(button('Full timing'));
    expect(header('Pass chance')).toBeNull();
    fireEvent.click(button('Debug'));
    expect(header('Pass chance')).not.toBeNull();
    fireEvent.click(button('Compact tower'));
    expect(header('Pass chance')).toBeNull();
  });

  it('disables leaving while the game is busy', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        busy
        onFinish={vi.fn()}
      />,
    );

    expect((button('Sim to flag') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a button per compound once a call can be made, the one the car boxes for pressed', () => {
    const onCall = vi.fn();
    vi.mocked(callLapAt).mockReturnValue(7);
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={onCall}
        onFinish={vi.fn()}
      />,
    );

    expect(button('Boxing for Hard').getAttribute('aria-pressed')).toBe('true');
    expect(button('Box for Soft').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Boxing this lap for Hard.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('The plan races on fewer than 2 compounds.');

    /* Picking the compound already boxed for changes nothing: cancelling has its own button. */
    fireEvent.click(button('Boxing for Hard'));
    fireEvent.click(button('Cancel stop'));
    fireEvent.click(button('Box for Soft'));
    expect(onCall.mock.calls).toEqual([[{ lap: 7, boxFor: null }], [{ lap: 7, boxFor: 'soft' }]]);
  });

  it("shows a pit warning in place of the tyres' line", () => {
    vi.mocked(callLapAt).mockReturnValue(7);
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('The plan races on fewer than 2 compounds.');
    expect(screen.queryByText('On Soft, 6 laps old.')).toBeNull();
  });

  it('shows no tyre buttons when no call can be made', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.queryByRole('region', { name: 'Pit call' })).toBeNull();
  });

  it('draws the screen again as the player reaches the pit entry, where a call moves on', () => {
    vi.mocked(playerPitEntriesInSeconds).mockReturnValue([7]);
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        onCall={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    fireEvent.click(button('Play'));
    afterMilliseconds(8_000);

    expect(screen.getByText('At 7 s')).toBeTruthy();
  });
});
