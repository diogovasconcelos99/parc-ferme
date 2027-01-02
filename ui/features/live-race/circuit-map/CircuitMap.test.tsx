// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps, fakeCrashRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeLappedRaceLaps } from '../../../testing/fakeLappedRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { fakeRedFlagRaceLaps } from '../../../testing/fakeRedFlagRaceLaps';
import { CircuitMap } from './CircuitMap';
import { circuitPathsOf } from './circuitPaths';
import { blueFlaggedDriverIdsAt } from '../timeline/blueFlags';
import type { PreciseRaceTime } from '../timeline/raceClock';
import { raceTimelineOf } from '../timeline/raceTimeline';

vi.mock('../timeline/blueFlags');

beforeEach(() => {
  vi.mocked(blueFlaggedDriverIdsAt).mockReturnValue(new Set());
});

const timeline = raceTimelineOf(fakeCircuitRaceLaps);
const paths = circuitPathsOf(fakeCircuitOutline);

/* A stand-in clock, moved by hand. */
function handClock(startInSeconds: number) {
  let current = startInSeconds;
  const listeners = new Set<() => void>();
  const preciseTime: PreciseRaceTime = {
    raceTimeInSeconds: () => current,
    subscribe: (onMove) => {
      listeners.add(onMove);
      return () => listeners.delete(onMove);
    },
  };
  const moveTo = (raceTimeInSeconds: number) =>
    act(() => {
      current = raceTimeInSeconds;
      listeners.forEach((onMove) => onMove());
    });
  return { preciseTime, moveTo };
}

/* Each dot's label, as its hover title gives it, by position. */
function dotsShown(container: HTMLElement): string[] {
  return [...container.querySelectorAll('svg g > title')].map((title) => title.textContent).sort();
}

const renderMap = (startInSeconds: number, raced: typeof timeline = timeline) => {
  const clock = handClock(startInSeconds);
  const { container } = render(
    <CircuitMap
      paths={paths}
      timeline={raced}
      preciseTime={clock.preciseTime}
      playerDriverId="bea"
    />,
  );
  return { container, moveTo: clock.moveTo };
};

afterEach(cleanup);

describe('CircuitMap', () => {
  it("shows a dot for each running car with its position, and draws the player's on top", () => {
    const { container } = renderMap(150);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car', 'Position 3']);
    expect([...container.querySelectorAll('svg g > text')].map((text) => text.textContent)).toEqual(
      ['3', '1', '2'],
    );
  });

  it("puts one pulse under the dots, for the player's car", () => {
    const { container } = renderMap(150);
    const playerDot = [...container.querySelectorAll('svg > g')].at(-1);
    const pulse = container.querySelector('svg > g[aria-hidden="true"]');

    expect(pulse?.getAttribute('transform')).toBe(playerDot?.getAttribute('transform'));
    expect(container.querySelectorAll('svg > g[aria-hidden="true"]')).toHaveLength(1);
  });

  it('marks a car that has broken down, as the clock moves', () => {
    const { container, moveTo } = renderMap(150);

    moveTo(210);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car', 'Stopped car']);
  });

  it('marks a crashed car, without a position, until it is cleared away', () => {
    const { container, moveTo } = renderMap(150, raceTimelineOf(fakeCrashRaceLaps));

    moveTo(160);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car', 'Stopped car']);

    moveTo(260);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car']);
  });

  it('shows the safety car only while it is out', () => {
    const { container, moveTo } = renderMap(140, raceTimelineOf(fakeSafetyCarRaceLaps));
    expect(dotsShown(container)).not.toContain('Safety car');

    moveTo(400);
    expect(dotsShown(container)).toContain('Safety car');

    moveTo(530);
    expect(dotsShown(container)).not.toContain('Safety car');
  });

  it('puts a ring round a car shown a blue flag, and says so', () => {
    vi.mocked(blueFlaggedDriverIdsAt).mockImplementation(
      (_, raceTimeInSeconds) => new Set(raceTimeInSeconds < 211 ? ['carl'] : []),
    );
    const { container, moveTo } = renderMap(205, raceTimelineOf(fakeLappedRaceLaps));
    const ringedDots = () => [...container.querySelectorAll('[class*="blueFlagRing"]')].length;

    expect(dotsShown(container)).toContain('Position 3, blue flag');
    expect(ringedDots()).toBe(1);
    /* Over Ana, who is lapping him, and under the player's Bea. */
    expect([...container.querySelectorAll('svg g > text')].map((text) => text.textContent)).toEqual(
      ['1', '3', '2'],
    );

    moveTo(212);
    expect(dotsShown(container)).toContain('Position 3');
    expect(ringedDots()).toBe(0);
  });

  it('puts no blue flag ring round a car while the safety car is out', () => {
    vi.mocked(blueFlaggedDriverIdsAt).mockReturnValue(new Set(['ana', 'bea', 'carl']));
    const { container, moveTo } = renderMap(140, raceTimelineOf(fakeSafetyCarRaceLaps));
    const rings = () => container.querySelectorAll('[class*="blueFlagRing"]');
    expect(rings()).not.toHaveLength(0);

    moveTo(400);
    expect(rings()).toHaveLength(0);
  });

  it('shows no dots once every car is home', () => {
    const { container, moveTo } = renderMap(150);

    moveTo(timeline.finishInSeconds);

    expect(dotsShown(container)).toEqual([]);
    expect(container.querySelector('svg polygon')).not.toBeNull();
  });
});

it('gives the track edges from a red flag to the restart, and brings the cars back then', () => {
  const { container, moveTo } = renderMap(149, raceTimelineOf(fakeRedFlagRaceLaps));
  const trackLines = () => container.querySelectorAll('polygon').length;

  expect(trackLines()).toBe(1);
  moveTo(229);
  expect(trackLines()).toBe(2);
  expect(dotsShown(container)).toEqual(['Position 2, your car', 'Stopped car']);
  moveTo(230);
  expect(trackLines()).toBe(1);
  expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car']);
});
