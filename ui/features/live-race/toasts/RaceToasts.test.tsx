// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RaceToasts, MOST_TOASTS, TOAST_DURATION_IN_MILLISECONDS } from './RaceToasts';
import type { RaceIncident } from './incidents';
import type { PreciseRaceTime } from '../timeline/raceClock';

/* A clock moved by hand. */
function fakeClock() {
  let raceTimeInSeconds = 0;
  const listeners = new Set<(skipped?: boolean) => void>();
  const preciseTime: PreciseRaceTime = {
    raceTimeInSeconds: () => raceTimeInSeconds,
    subscribe: (onMove) => {
      listeners.add(onMove);
      return () => listeners.delete(onMove);
    },
  };
  const moveTo = (nextInSeconds: number, skipped = false) =>
    act(() => {
      raceTimeInSeconds = nextInSeconds;
      listeners.forEach((onMove) => onMove(skipped));
    });
  return { preciseTime, moveTo };
}

const incidentAt = (timeInSeconds: number, overrides: Partial<RaceIncident> = {}) => ({
  id: String(timeInSeconds),
  title: `At ${timeInSeconds} s`,
  lap: 7,
  timeInSeconds,
  cars: [{ driverId: 'ana', retired: false, damage: null, lostTimeInSeconds: null }],
  ...overrides,
});
const rows = ['ana', 'bea'].map((driverId) => ({
  driverId,
  driverName: driverId,
  driverCode: driverId.toUpperCase(),
  teamId: 'alpha',
  isPlayer: false,
}));

const stopCosts = { racing: '20.8 s', behindSafetyCar: '13.0 s' };

const shownTexts = () =>
  [...screen.getByRole('log', { name: 'Race events' }).children].map((toast) => toast.textContent);
const waitOnScreen = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('RaceToasts', () => {
  it('says what happened, on which lap, to whom and who is out, once the clock is there', () => {
    const { preciseTime, moveTo } = fakeClock();
    const crash = incidentAt(10, {
      title: 'Crash',
      cars: [
        { driverId: 'ana', retired: true, damage: null, lostTimeInSeconds: null },
        { driverId: 'bea', retired: true, damage: null, lostTimeInSeconds: null },
      ],
    });
    render(
      <RaceToasts
        events={[crash]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(9);
    expect(shownTexts()).toEqual([]);
    moveTo(10);
    expect(shownTexts()).toEqual(['Crash Lap 7ANA outBEA out']);
  });

  it('says what is damaged on each car that carries on and how much time it lost, to the tenth', () => {
    const { preciseTime, moveTo } = fakeClock();
    const contact = incidentAt(10, {
      title: 'Contact',
      cars: [
        { driverId: 'ana', retired: false, damage: 'front wing', lostTimeInSeconds: 5.24 },
        { driverId: 'bea', retired: false, damage: null, lostTimeInSeconds: 3.08 },
      ],
    });
    render(
      <RaceToasts
        events={[contact]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(10);

    expect(shownTexts()).toEqual(['Contact Lap 7ANA front wing, lost 5.2 sBEA lost 3.1 s']);
  });

  it('says who the leader has lapped, the lapped driver first', () => {
    const { preciseTime, moveTo } = fakeClock();
    render(
      <RaceToasts
        events={[
          {
            id: 'lapped',
            lappedDriverId: 'bea',
            lappingDriverId: 'ana',
            lap: 7,
            timeInSeconds: 10,
          },
        ]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(10);

    expect(shownTexts()).toEqual(['Blue flag Lap 7BEAlapped byANA']);
  });

  it('says only what is damaged on a car that lost no time', () => {
    const { preciseTime, moveTo } = fakeClock();
    const crash = incidentAt(10, {
      title: 'Crash',
      cars: [
        { driverId: 'ana', retired: true, damage: null, lostTimeInSeconds: null },
        { driverId: 'bea', retired: false, damage: 'front wing', lostTimeInSeconds: null },
      ],
    });
    render(
      <RaceToasts
        events={[crash]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(10);

    expect(shownTexts()).toEqual(['Crash Lap 7ANA outBEA front wing']);
  });

  it('takes a toast down after its time on screen, which stands still while paused', () => {
    const { preciseTime, moveTo } = fakeClock();
    const incidents = [incidentAt(10)];
    const toasts = (paused: boolean) => (
      <RaceToasts
        events={incidents}
        preciseTime={preciseTime}
        paused={paused}
        rows={rows}
        stopCosts={stopCosts}
      />
    );
    const { rerender } = render(toasts(false));
    moveTo(10);

    waitOnScreen(TOAST_DURATION_IN_MILLISECONDS - 1000);
    rerender(toasts(true));
    waitOnScreen(60_000);
    expect(shownTexts()).toHaveLength(1);

    rerender(toasts(false));
    waitOnScreen(999);
    expect(shownTexts()).toHaveLength(1);
    waitOnScreen(1);
    expect(shownTexts()).toEqual([]);
  });

  it('puts the newest on top and drops the oldest past the most it shows', () => {
    const { preciseTime, moveTo } = fakeClock();
    const incidents = [10, 11, 12, 13].map((time) => incidentAt(time));
    render(
      <RaceToasts
        events={incidents}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(13);

    expect(shownTexts()).toHaveLength(MOST_TOASTS);
    expect(shownTexts().map((text) => text.slice(0, 7))).toEqual(['At 13 s', 'At 12 s', 'At 11 s']);
  });

  it('clears the toasts when the clock skips ahead, without showing what it skipped', () => {
    const { preciseTime, moveTo } = fakeClock();
    const incidents = [incidentAt(10), incidentAt(20)];
    render(
      <RaceToasts
        events={incidents}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );
    moveTo(10);
    expect(shownTexts()).toHaveLength(1);

    moveTo(100, true);

    expect(shownTexts()).toEqual([]);
  });

  it('says how big a penalty is, whose it is and who the contact was with, if it can tell', () => {
    const { preciseTime, moveTo } = fakeClock();
    const penaltyAt = (timeInSeconds: number, otherDriverId: string | null) => ({
      id: `penalty ${timeInSeconds}`,
      driverId: 'ana',
      otherDriverId,
      penaltyInSeconds: 5,
      lap: 7,
      timeInSeconds,
    });
    render(
      <RaceToasts
        events={[penaltyAt(10, 'bea'), penaltyAt(11, null)]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(11);

    expect(shownTexts()).toEqual([
      '5 s penalty Lap 7ANAfor contact',
      '5 s penalty Lap 7ANAfor contact with BEA',
    ]);
  });

  it("gives a new fastest lap's driver, time and lap", () => {
    const { preciseTime, moveTo } = fakeClock();
    const fastestLap = {
      id: 'fastest',
      driverId: 'bea',
      lap: 7,
      lapTimeInMilliseconds: 82_096,
      timeInSeconds: 10,
    };
    render(
      <RaceToasts
        events={[fastestLap]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(10);

    expect(shownTexts()).toEqual(['Fastest lap Lap 7BEA1:22.096']);
  });

  it('takes down the fastest lap a new one beats, and nothing else, for its whole time up', () => {
    const { preciseTime, moveTo } = fakeClock();
    const fastestLapAt = (timeInSeconds: number, driverId: string) => ({
      id: `fastest ${timeInSeconds}`,
      driverId,
      lap: 7,
      lapTimeInMilliseconds: 90_000 - timeInSeconds,
      timeInSeconds,
    });
    const events = [
      fastestLapAt(10, 'ana'),
      incidentAt(11),
      incidentAt(12),
      fastestLapAt(13, 'bea'),
    ];
    render(
      <RaceToasts
        events={events}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );
    moveTo(12);
    waitOnScreen(1000);

    moveTo(13);

    expect(shownTexts()).toEqual([
      'Fastest lap Lap 7BEA1:29.987',
      expect.stringContaining('At 12 s'),
      expect.stringContaining('At 11 s'),
    ]);
    waitOnScreen(TOAST_DURATION_IN_MILLISECONDS - 1);
    expect(shownTexts()).toEqual(['Fastest lap Lap 7BEA1:29.987']);
    waitOnScreen(1);
    expect(shownTexts()).toEqual([]);
  });

  it('says what boxing costs as the safety car comes out, and again at the green flag', () => {
    const { preciseTime, moveTo } = fakeClock();
    const events = [
      { id: 'called', safetyCar: 'called' as const, lap: 7, timeInSeconds: 10 },
      { id: 'green', safetyCar: 'green-flag' as const, lap: 11, timeInSeconds: 20 },
    ];
    render(
      <RaceToasts
        events={events}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(20);

    expect(shownTexts()).toEqual([
      'Green flag Lap 11Boxing costs 20.8 s again',
      'Safety car Lap 7Boxing now costs 13.0 s',
    ]);
  });

  it('says how long rain lasts and what it does to the track', () => {
    const { preciseTime, moveTo } = fakeClock();
    const rain = { lap: 18, staysDamp: false, wetFrom: [] };
    const events = [
      {
        ...rain,
        id: 'heavy',
        rainsUntilLap: 30,
        strength: 0.85,
        wetFrom: [
          { condition: 'wet' as const, lap: 19 },
          { condition: 'very-wet' as const, lap: 24 },
        ],
        timeInSeconds: 10,
      },
      {
        ...rain,
        id: 'light',
        rainsUntilLap: null,
        strength: 0.2,
        staysDamp: true,
        timeInSeconds: 20,
      },
    ];
    render(
      <RaceToasts
        events={events}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(20);

    expect(shownTexts()).toEqual([
      'Rain Lap 18To the flag, 20% strength. The track gets no more than damp.',
      'Rain Lap 18Until lap 30, 85% strength. Track wet from lap 19, very wet from lap 24.',
    ]);
  });

  it('has what the team says about the weather', () => {
    const { preciseTime, moveTo } = fakeClock();
    const message = 'Your team wants Intermediate. Track wet from lap 14.';
    render(
      <RaceToasts
        events={[{ id: 'call', title: 'Box for the rain?', message, lap: 13, timeInSeconds: 10 }]}
        preciseTime={preciseTime}
        paused={false}
        rows={rows}
        stopCosts={stopCosts}
      />,
    );

    moveTo(10);

    expect(shownTexts()).toEqual([`Box for the rain? Lap 13${message}`]);
  });
});

it('says when a red flag stops the race, then how long is left from the restart', () => {
  const { preciseTime, moveTo } = fakeClock();
  const redFlag = { lapsLeft: 1, lap: 7, timeInSeconds: 10 };
  render(
    <RaceToasts
      events={[
        { ...redFlag, id: 'red', redFlag: 'called' },
        { ...redFlag, id: 'restart', redFlag: 'restart', lap: 8, timeInSeconds: 20 },
      ]}
      preciseTime={preciseTime}
      paused={false}
      rows={rows}
      stopCosts={stopCosts}
    />,
  );

  moveTo(10);
  moveTo(20);

  expect(shownTexts()).toEqual([
    'Restart Lap 8Standing start, 1 lap left',
    'Red flag Lap 7The race stops at the end of this lap. New tyres are free until the restart.',
  ]);
});
