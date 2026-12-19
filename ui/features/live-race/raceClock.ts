/**
 * The live race view's clock: how far into the race the screen is, in race seconds. At 1x a second
 * on screen is a second of the race. The clock only decides what is shown when: the race itself is
 * worked out before it starts, so neither the speed nor pausing can change how it ends.
 */
import { useEffect, useRef, useState } from 'react';

/** The speeds the race can be watched at, as race seconds per second on screen. */
export const PLAYBACK_SPEEDS = [1, 2, 4, 8, 16, 32] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/**
 * The most screen time one frame may move the clock by, in milliseconds. A browser stops drawing
 * frames in a hidden tab, so the first frame back would otherwise jump the race on by all the time
 * the tab was away.
 */
export const LONGEST_FRAME_IN_MILLISECONDS = 250;

/**
 * The clock a frame later: `elapsedInMilliseconds` of screen time, at most a longest frame, at
 * `speed`, and never past the finish.
 */
export function advanceRaceTime({
  raceTimeInSeconds,
  elapsedInMilliseconds,
  speed,
  finishInSeconds,
}: {
  readonly raceTimeInSeconds: number;
  readonly elapsedInMilliseconds: number;
  readonly speed: PlaybackSpeed;
  readonly finishInSeconds: number;
}): number {
  const elapsed = Math.min(Math.max(elapsedInMilliseconds, 0), LONGEST_FRAME_IN_MILLISECONDS);
  return Math.min(raceTimeInSeconds + (elapsed / 1000) * speed, finishInSeconds);
}

/**
 * The latest of the moments, in order, at or before `raceTimeInSeconds`, or 0 before the first:
 * the time the screen last changed. Found by halving the list.
 */
export function latestMoment(
  momentsInSeconds: readonly number[],
  raceTimeInSeconds: number,
): number {
  let low = 0;
  let high = momentsInSeconds.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((momentsInSeconds[middle] ?? Infinity) <= raceTimeInSeconds) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? 0 : (momentsInSeconds[low - 1] ?? 0);
}

export interface RaceClock {
  /** The time the screen shows, in race seconds: the latest moment the clock has passed. */
  readonly shownTimeInSeconds: number;
  /** True once Play has been pressed. */
  readonly started: boolean;
  readonly playing: boolean;
  readonly speed: PlaybackSpeed;
  readonly play: () => void;
  readonly pause: () => void;
  readonly chooseSpeed: (speed: PlaybackSpeed) => void;
}

/**
 * Runs the race clock from the start, paused, at 1x. While playing, each animation frame moves it
 * on by the screen time since the last frame, and it stops at the finish. The screen is drawn again
 * only when the clock passes one of `momentsInSeconds`, not on every frame.
 */
export function useRaceClock(
  momentsInSeconds: readonly number[],
  finishInSeconds: number,
): RaceClock {
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [shownTimeInSeconds, setShownTimeInSeconds] = useState(0);
  /* The clock to the millisecond, which changes on every frame without drawing the screen. */
  const raceTimeInSeconds = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let lastFrameAt: number | null = null;
    const onFrame = (now: number) => {
      const elapsedInMilliseconds = lastFrameAt === null ? 0 : now - lastFrameAt;
      lastFrameAt = now;
      raceTimeInSeconds.current = advanceRaceTime({
        raceTimeInSeconds: raceTimeInSeconds.current,
        elapsedInMilliseconds,
        speed,
        finishInSeconds,
      });
      setShownTimeInSeconds(latestMoment(momentsInSeconds, raceTimeInSeconds.current));
      if (raceTimeInSeconds.current >= finishInSeconds) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(onFrame);
    };
    frame = requestAnimationFrame(onFrame);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, momentsInSeconds, finishInSeconds]);

  return {
    shownTimeInSeconds,
    started,
    playing,
    speed,
    play: () => {
      if (raceTimeInSeconds.current >= finishInSeconds) return;
      setStarted(true);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    chooseSpeed: setSpeed,
  };
}
