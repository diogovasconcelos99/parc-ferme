/**
 * The live race view's clock: how far into the race the screen is, in race seconds. At 1x a second
 * on screen is a second of the race. The clock only decides what is shown when: the race itself is
 * worked out before it starts, so neither the speed nor pausing can change how it ends.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

/** The speeds the race can be watched at, as race seconds per second on screen. */
export const PLAYBACK_SPEEDS = [1, 2, 4, 8, 16, 32] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** The speed the race slows down to by itself, for the player to follow what happens. */
const SLOWED_SPEED: PlaybackSpeed = 1;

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

/**
 * The clock to the millisecond, for what moves on every frame, such as the dots on the circuit map.
 * Reading it draws nothing; only what subscribes is drawn again when it moves.
 */
export interface PreciseRaceTime {
  /** The clock now, in race seconds. */
  readonly raceTimeInSeconds: () => number;
  /**
   * Calls `onMove` each time the clock moves, until the function it returns is called. `skipped` is
   * true when the clock jumped there without playing what was in between.
   */
  readonly subscribe: (onMove: (skipped?: boolean) => void) => () => void;
}

/**
 * Calls `onPassed` for each event the clock moves over, in their order, until the function it
 * returns is called. Events already behind the clock, or skipped over, are not told.
 */
export function subscribeToEvents<RaceEvent>(
  time: PreciseRaceTime,
  events: readonly RaceEvent[],
  timeInSecondsOf: (event: RaceEvent) => number,
  onPassed: (event: RaceEvent) => void,
): () => void {
  let previousInSeconds = time.raceTimeInSeconds();
  return time.subscribe((skipped) => {
    const nowInSeconds = time.raceTimeInSeconds();
    for (const event of events) {
      const eventInSeconds = timeInSecondsOf(event);
      if (!skipped && eventInSeconds > previousInSeconds && eventInSeconds <= nowInSeconds) {
        onPassed(event);
      }
    }
    previousInSeconds = nowInSeconds;
  });
}

export interface RaceClock {
  /** The time the screen shows, in race seconds: the latest moment the clock has passed. */
  readonly shownTimeInSeconds: number;
  /** The same clock to the millisecond. The same object for as long as the clock runs. */
  readonly preciseTime: PreciseRaceTime;
  /** True once Play has been pressed. */
  readonly started: boolean;
  readonly playing: boolean;
  readonly speed: PlaybackSpeed;
  readonly play: () => void;
  readonly pause: () => void;
  /** Jumps to the finish and stops there. */
  readonly skipToFinish: () => void;
  readonly chooseSpeed: (speed: PlaybackSpeed) => void;
}

/**
 * Runs the race clock from the start, paused, at 1x. While playing, each animation frame moves it
 * on by the screen time since the last frame, and it stops at the finish. At each of
 * `slowDownsAtInSeconds`, in order, it goes on at 1x until the player picks another speed: a frame
 * never moves past one, so nothing after it is missed at a higher speed. At each of
 * `pausesAtInSeconds` it pauses, until the player presses Play. The screen is drawn again only when the clock passes one of `momentsInSeconds`, not on every frame; what reads
 * `preciseTime` through `usePreciseRaceTime` is drawn again on every frame.
 */
export function useRaceClock(
  momentsInSeconds: readonly number[],
  finishInSeconds: number,
  slowDownsAtInSeconds: readonly number[],
  pausesAtInSeconds: readonly number[],
): RaceClock {
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [shownTimeInSeconds, setShownTimeInSeconds] = useState(0);
  /* The clock to the millisecond, which changes on every frame without drawing the screen. */
  const [preciseClock] = useState(preciseClockFromStart);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let lastFrameAt: number | null = null;
    /* The next frame can come before the screen is drawn again with a new speed. */
    let speedNow = speed;
    const onFrame = (now: number) => {
      const elapsedInMilliseconds = lastFrameAt === null ? 0 : now - lastFrameAt;
      lastFrameAt = now;
      const previousInSeconds = preciseClock.time.raceTimeInSeconds();
      const nextInSeconds = advanceRaceTime({
        raceTimeInSeconds: previousInSeconds,
        elapsedInMilliseconds,
        speed: speedNow,
        finishInSeconds,
      });
      const firstPassed = (timesInSeconds: readonly number[]) =>
        timesInSeconds.find(
          (atInSeconds) => atInSeconds > previousInSeconds && atInSeconds <= nextInSeconds,
        ) ?? Infinity;
      const slowDownAtInSeconds = firstPassed(slowDownsAtInSeconds);
      const pauseAtInSeconds = firstPassed(pausesAtInSeconds);
      const raceTimeInSeconds = Math.min(slowDownAtInSeconds, pauseAtInSeconds, nextInSeconds);
      if (slowDownAtInSeconds === raceTimeInSeconds) {
        speedNow = SLOWED_SPEED;
        setSpeed(SLOWED_SPEED);
      }
      preciseClock.moveTo(raceTimeInSeconds);
      setShownTimeInSeconds(latestMoment(momentsInSeconds, raceTimeInSeconds));
      if (raceTimeInSeconds >= finishInSeconds || pauseAtInSeconds === raceTimeInSeconds) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(onFrame);
    };
    frame = requestAnimationFrame(onFrame);
    return () => cancelAnimationFrame(frame);
  }, [
    playing,
    speed,
    momentsInSeconds,
    finishInSeconds,
    slowDownsAtInSeconds,
    pausesAtInSeconds,
    preciseClock,
  ]);

  return {
    shownTimeInSeconds,
    preciseTime: preciseClock.time,
    started,
    playing,
    speed,
    play: () => {
      if (preciseClock.time.raceTimeInSeconds() >= finishInSeconds) return;
      setStarted(true);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    skipToFinish: () => {
      setStarted(true);
      setPlaying(false);
      preciseClock.moveTo(finishInSeconds, true);
      setShownTimeInSeconds(latestMoment(momentsInSeconds, finishInSeconds));
    },
    chooseSpeed: setSpeed,
  };
}

/**
 * The clock to the millisecond, drawing the component that reads it again each time it moves: on
 * every frame while the race plays.
 */
export function usePreciseRaceTime(time: PreciseRaceTime): number {
  return useSyncExternalStore(time.subscribe, time.raceTimeInSeconds);
}

/* The clock to the millisecond at the start, with what is told when it moves. */
function preciseClockFromStart(): {
  readonly time: PreciseRaceTime;
  readonly moveTo: (raceTimeInSeconds: number, skipped?: boolean) => void;
} {
  let current = 0;
  const listeners = new Set<(skipped?: boolean) => void>();
  return {
    time: {
      raceTimeInSeconds: () => current,
      subscribe: (onMove) => {
        listeners.add(onMove);
        return () => listeners.delete(onMove);
      },
    },
    moveTo: (raceTimeInSeconds, skipped = false) => {
      if (raceTimeInSeconds === current) return;
      current = raceTimeInSeconds;
      listeners.forEach((onMove) => onMove(skipped));
    },
  };
}
