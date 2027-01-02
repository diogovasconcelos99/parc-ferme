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
  const NEVER: readonly number[] = [];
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
    const { result } = renderHook(() => useRaceClock(moments, 10, NEVER, NEVER));
    const onMove = vi.fn();
    result.current.preciseTime.subscribe(onMove);

    act(() => result.current.play());
    afterMilliseconds(2_000);

    expect(onMove.mock.calls.length).toBeGreaterThan(10);
    expect(result.current.preciseTime.raceTimeInSeconds()).toBeCloseTo(2, 1);
    expect(result.current.shownTimeInSeconds).toBe(0);
  });

  it('keeps the shown time on moments, and the precise time to the frame', () => {
    const { result } = renderHook(() => useRaceClock(moments, 10, NEVER, NEVER));

    act(() => result.current.play());
    afterMilliseconds(6_000);

    expect(result.current.shownTimeInSeconds).toBe(5);
    expect(result.current.preciseTime.raceTimeInSeconds()).toBeGreaterThan(5.5);
  });

  it('stops telling once unsubscribed, and keeps the same precise time across draws', () => {
    const { result, rerender } = renderHook(() => useRaceClock(moments, 10, NEVER, NEVER));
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
    const clock = renderHook(() => useRaceClock(moments, 10, NEVER, NEVER));
    const reader = renderHook(() => usePreciseRaceTime(clock.result.current.preciseTime));
    expect(reader.result.current).toBe(0);

    act(() => clock.result.current.play());
    afterMilliseconds(3_000);

    expect(reader.result.current).toBeCloseTo(3, 1);
  });

  it('jumps to the finish and stops there, saying it skipped', () => {
    const { result } = renderHook(() => useRaceClock(moments, 10, NEVER, NEVER));
    const onMove = vi.fn();
    result.current.preciseTime.subscribe(onMove);

    act(() => result.current.play());
    act(() => result.current.skipToFinish());

    expect(result.current.shownTimeInSeconds).toBe(10);
    expect(result.current.preciseTime.raceTimeInSeconds()).toBe(10);
    expect(result.current.playing).toBe(false);
    expect(result.current.started).toBe(true);
    expect(onMove).toHaveBeenLastCalledWith(true);
  });

  it('pauses at a moment to pause at, until Play is pressed, and keeps its speed', () => {
    const pauses = [4];
    const { result } = renderHook(() => useRaceClock([4, 100], 100, NEVER, pauses));
    const now = () => result.current.preciseTime.raceTimeInSeconds();
    act(() => result.current.chooseSpeed(8));
    act(() => result.current.play());

    afterMilliseconds(60_000);
    expect(now()).toBe(4);
    expect(result.current).toMatchObject({ speed: 8, playing: false, shownTimeInSeconds: 4 });
    act(() => result.current.play());
    afterMilliseconds(1_000);

    expect(now()).toBeGreaterThan(8);
    expect(result.current.playing).toBe(true);
  });

  describe('with a moment to slow down at', () => {
    const slowDowns = [4];
    const playingAt = (speed: 1 | 32) => {
      const { result } = renderHook(() => useRaceClock([4, 100], 100, slowDowns, NEVER));
      act(() => result.current.chooseSpeed(speed));
      act(() => result.current.play());
      return result;
    };

    it('goes on from that very moment at 1x, however fast it was going', () => {
      const result = playingAt(32);
      const times: number[] = [];
      const { preciseTime } = result.current;
      preciseTime.subscribe(() => times.push(preciseTime.raceTimeInSeconds()));

      afterMilliseconds(1_000);

      expect(times).toContain(4);
      expect(result.current).toMatchObject({ speed: 1, playing: true, shownTimeInSeconds: 4 });
      expect(preciseTime.raceTimeInSeconds()).toBeLessThan(5);
    });

    it('leaves the speed to the player from then on', () => {
      const result = playingAt(32);
      afterMilliseconds(1_000);

      act(() => result.current.chooseSpeed(16));
      afterMilliseconds(1_000);

      expect(result.current.speed).toBe(16);
      expect(result.current.preciseTime.raceTimeInSeconds()).toBeGreaterThan(15);
    });

    it('plays through it unchanged at 1x', () => {
      const result = playingAt(1);

      afterMilliseconds(6_000);

      expect(result.current.speed).toBe(1);
      expect(result.current.preciseTime.raceTimeInSeconds()).toBeCloseTo(6, 1);
    });
  });
});
