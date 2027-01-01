// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps, fakeCrashRaceLaps } from '../../../testing/fakeCircuitRaceLaps';
import { fakeSafetyCarRaceLaps } from '../../../testing/fakeSafetyCarRaceLaps';
import { CircuitMap } from './CircuitMap';
import { circuitPathsOf } from './circuitPaths';
import type { PreciseRaceTime } from '../timeline/raceClock';
import { raceTimelineOf } from '../timeline/raceTimeline';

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

  it('shows no dots once every car is home', () => {
    const { container, moveTo } = renderMap(150);

    moveTo(timeline.finishInSeconds);

    expect(dotsShown(container)).toEqual([]);
    expect(container.querySelector('svg polygon')).not.toBeNull();
  });
});
