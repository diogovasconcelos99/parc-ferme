// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceRaceTime,
  LONGEST_FRAME_IN_MILLISECONDS,
  latestMoment,
  usePreciseRaceTime,
  useRaceClock,
} from './raceClock';

describe('advanceRaceTime', () => {
  const frame = { raceTimeInSeconds: 10, speed: 1, finishInSeconds: 100 } as const;

  it('moves the race on by the screen time, times the speed', () => {
    expect(advanceRaceTime({ ...frame, elapsedInMilliseconds: 100 })).toBeCloseTo(10.1);
    expect(advanceRaceTime({ ...frame, speed: 16, elapsedInMilliseconds: 100 })).toBeCloseTo(11.6);
  });

  it('counts at most a longest frame, so a tab coming back does not jump the race', () => {
    expect(advanceRaceTime({ ...frame, speed: 8, elapsedInMilliseconds: 60_000 })).toBeCloseTo(
      10 + (LONGEST_FRAME_IN_MILLISECONDS / 1000) * 8,
    );
    expect(advanceRaceTime({ ...frame, elapsedInMilliseconds: -5 })).toBe(10);
  });

  it('stops at the finish', () => {
    expect(
      advanceRaceTime({ ...frame, raceTimeInSeconds: 99.99, elapsedInMilliseconds: 200 }),
    ).toBe(100);
  });

  it('never passes the time the race waits at for a decision', () => {
    expect(advanceRaceTime({ ...frame, waitsAtInSeconds: 10.05, elapsedInMilliseconds: 200 })).toBe(
      10.05,
    );
    expect(
      advanceRaceTime({ ...frame, waitsAtInSeconds: null, elapsedInMilliseconds: 100 }),
    ).toBeCloseTo(10.1);
  });
});

describe('latestMoment', () => {
  const moments = [99, 100, 101, 198];

  it('gives the latest moment at or before the time, or 0 before the first', () => {
    expect([0, 98.9, 99, 100.5, 101, 500].map((time) => latestMoment(moments, time))).toEqual([
      0, 0, 99, 100, 101, 198,
    ]);
    expect(latestMoment([], 50)).toBe(0);
  });
});

describe('useRaceClock', () => {
  /* A race whose screen changes at 5 s and 10 s on its clock, and ends at 10 s. */
  const moments = [5, 10];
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

  it('tells what subscribes to the precise time on every frame, between moments too', () => {
    const { result } = renderHook(() => useRaceClock(moments, 10));
    const onMove = vi.fn();
    result.current.preciseTime.subscribe(onMove);

    act(() => result.current.play());
    afterMilliseconds(2_000);

    expect(onMove.mock.calls.length).toBeGreaterThan(10);
    expect(result.current.preciseTime.raceTimeInSeconds()).toBeCloseTo(2, 1);
    expect(result.current.shownTimeInSeconds).toBe(0);
  });

  it('keeps the shown time on moments, and the precise time to the frame', () => {
    const { result } = renderHook(() => useRaceClock(moments, 10));

    act(() => result.current.play());
    afterMilliseconds(6_000);

    expect(result.current.shownTimeInSeconds).toBe(5);
    expect(result.current.preciseTime.raceTimeInSeconds()).toBeGreaterThan(5.5);
  });

  it('stops telling once unsubscribed, and keeps the same precise time across draws', () => {
    const { result, rerender } = renderHook(() => useRaceClock(moments, 10));
    const { preciseTime } = result.current;
    const onMove = vi.fn();
    const unsubscribe = preciseTime.subscribe(onMove);

    unsubscribe();
    act(() => result.current.play());
    afterMilliseconds(1_000);
    rerender();

    expect(onMove).not.toHaveBeenCalled();
    expect(result.current.preciseTime).toBe(preciseTime);
  });

  it('draws a reader of the precise time again as the clock moves', () => {
    const clock = renderHook(() => useRaceClock(moments, 10));
    const reader = renderHook(() => usePreciseRaceTime(clock.result.current.preciseTime));
    expect(reader.result.current).toBe(0);

    act(() => clock.result.current.play());
    afterMilliseconds(3_000);

    expect(reader.result.current).toBeCloseTo(3, 1);
  });

  it('waits at a decision still playing, and plays on at its speed once the wait moves on', () => {
    const { result, rerender } = renderHook(
      ({ waitsAt }: { waitsAt: number | null }) => useRaceClock([5, 10], 10, waitsAt),
      { initialProps: { waitsAt: 5 as number | null } },
    );
    act(() => result.current.chooseSpeed(2));
    act(() => result.current.play());
    afterMilliseconds(10_000);

    expect(result.current).toMatchObject({ shownTimeInSeconds: 5, playing: true, waiting: true });

    rerender({ waitsAt: null });
    expect(result.current.waiting).toBe(false);
    /* 2.5 s on screen at 2x: from 5 s to the flag at 10 s. */
    afterMilliseconds(2_600);
    expect(result.current).toMatchObject({ shownTimeInSeconds: 10, playing: false, speed: 2 });
  });
});
