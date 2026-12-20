// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import { fakeCircuitRaceLaps } from '../../testing/fakeCircuitRaceLaps';
import { CircuitMap } from './CircuitMap';
import { circuitPathsOf } from './circuitPaths';
import type { PreciseRaceTime } from './raceClock';
import { raceTimelineOf } from './raceTimeline';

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

/* Each dot's label, as its hover title gives it, from the leader down. */
function dotsShown(container: HTMLElement): string[] {
  return [...container.querySelectorAll('svg g > title')]
    .map((title) => title.textContent)
    .reverse();
}

const renderMap = (startInSeconds: number) => {
  const clock = handClock(startInSeconds);
  const { container } = render(
    <CircuitMap
      paths={paths}
      timeline={timeline}
      preciseTime={clock.preciseTime}
      playerDriverId="bea"
    />,
  );
  return { container, moveTo: clock.moveTo };
};

afterEach(cleanup);

describe('CircuitMap', () => {
  it("shows a dot for each running car with its position, and marks the player's", () => {
    const { container } = renderMap(150);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car', 'Position 3']);
    expect([...container.querySelectorAll('svg g > text')].map((text) => text.textContent)).toEqual(
      ['3', '2', '1'],
    );
  });

  it('removes a car that has broken down, as the clock moves', () => {
    const { container, moveTo } = renderMap(150);

    moveTo(210);

    expect(dotsShown(container)).toEqual(['Position 1', 'Position 2, your car']);
  });

  it('shows no dots once every car is home', () => {
    const { container, moveTo } = renderMap(150);

    moveTo(timeline.finishInSeconds);

    expect(dotsShown(container)).toEqual([]);
    expect(container.querySelector('svg polygon')).not.toBeNull();
  });
});
