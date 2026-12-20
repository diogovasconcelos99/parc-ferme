// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import { LiveRace } from './LiveRace';
import type { LiveRaceView } from './liveRaceView';
import type { RaceTimeline } from './raceTimeline';

/* A race whose screen changes at 5 s, 10 s and 20 s on its clock, and ends at 20 s. */
const timeline: RaceTimeline = {
  laps: 2,
  pitLossInSeconds: 20,
  cars: [],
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
  planLine: null,
  rows: [],
  finished: raceTimeInSeconds >= 20,
});

const button = (name: string) => screen.getByRole('button', { name });
const afterMilliseconds = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LiveRace', () => {
  it('opens paused on the grid at 1x, and only Sim to flag leaves it', () => {
    const onFinish = vi.fn();
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        onFinish={onFinish}
      />,
    );
    afterMilliseconds(10_000);

    expect(screen.getByText('On the grid')).toBeTruthy();
    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Sim to flag'));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('plays the race in race seconds at the chosen speed, and holds it while paused', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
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

  it('shows the circuit map beside the table', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('img', { name: /Circuit map/ })).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('disables leaving while the game is busy', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        viewAt={viewAt}
        busy
        onFinish={vi.fn()}
      />,
    );

    expect((button('Sim to flag') as HTMLButtonElement).disabled).toBe(true);
  });
});
