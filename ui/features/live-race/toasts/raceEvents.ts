/** What the live race tells the player about as it happens, as toasts. */
import type { WetTrack } from '../../../shared/trackCondition';
import { lappedByLeaderEventsOf, type LappedByLeaderEvent } from '../timeline/blueFlags';
import { fastestLapsOf, type FastestLap } from '../timeline/fastestLaps';
import { raceIncidentsOf, type RaceIncident } from './incidents';
import { penaltyEventsOf, type PenaltyEvent } from '../timeline/penalties';
import type { RaceTimeline } from '../timeline/raceTimeline';
import { rainEventsOf, type RainEvent } from '../timeline/rain';
import { teamMessagesOf, type TeamMessage } from '../timeline/weatherCalls';

/** The safety car coming out, or racing starting again after it. */
export interface SafetyCarEvent {
  readonly id: string;
  readonly safetyCar: 'called' | 'green-flag';
  /** The lap it is called on, or the first one raced after it. */
  readonly lap: number;
  readonly timeInSeconds: number;
}

/** A red flag coming out, or the race starting again after it. */
export interface RedFlagEvent {
  readonly id: string;
  readonly redFlag: 'called' | 'restart';
  /** The lap the race stops at the end of, or the first one after the restart. */
  readonly lap: number;
  /** The laps still to run from the restart. */
  readonly lapsLeft: number;
  readonly timeInSeconds: number;
}

export type RaceEvent =
  | RaceIncident
  | PenaltyEvent
  | FastestLap
  | SafetyCarEvent
  | RedFlagEvent
  | RainEvent
  | TeamMessage
  | LappedByLeaderEvent;

/**
 * Someone always sets the fastest lap on lap 1, and it can change hands car by car as the field
 * crosses the line, so it is only worth telling from the lap after.
 */
const FIRST_LAP_TOLD = 2;

/**
 * A fastest lap beaten within this many race seconds is not told, only the one that beats it: cars
 * close together on the road can each beat the last as they cross the line.
 */
export const SOON_BEATEN_IN_SECONDS = 10;

/**
 * The race's incidents, its new fastest laps that are not soon beaten, its penalties, the cars its leader
 * laps, its safety cars and red flags, rain starting and what the player's team says about the weather, in the order they happen on
 * screen: the safety car or the red flag just after the incident that brings it out.
 */
export function raceEventsOf(timeline: RaceTimeline, wetTrack: WetTrack): readonly RaceEvent[] {
  const fastestLaps = fastestLapsOf(timeline).filter(({ lap, timeInSeconds }, index, all) => {
    const beatenAtInSeconds = all[index + 1]?.timeInSeconds ?? Infinity;
    return lap >= FIRST_LAP_TOLD && beatenAtInSeconds - timeInSeconds > SOON_BEATEN_IN_SECONDS;
  });
  /* The sort is stable, so what comes last here is on top of what happens at the same time. */
  return [
    ...raceIncidentsOf(timeline),
    ...fastestLaps,
    ...penaltyEventsOf(timeline),
    ...lappedByLeaderEventsOf(timeline),
    ...safetyCarEventsOf(timeline),
    ...redFlagEventsOf(timeline),
    ...rainEventsOf(timeline, wetTrack),
    ...teamMessagesOf(timeline, wetTrack),
  ].sort((a, b) => a.timeInSeconds - b.timeInSeconds);
}

/* A safety car that stays out to the flag, or until a red flag, has no green flag after it. */
function safetyCarEventsOf({ safetyCarPeriods }: RaceTimeline): readonly SafetyCarEvent[] {
  return safetyCarPeriods.flatMap(
    ({ calledOnLap, calledAtInSeconds, lastLap, endsAtInSeconds, staysToFlag, endsInRedFlag }) => {
      const called: SafetyCarEvent = {
        id: `safety-car-${calledOnLap}`,
        safetyCar: 'called',
        lap: calledOnLap,
        timeInSeconds: calledAtInSeconds,
      };
      if (staysToFlag || endsInRedFlag) return [called];
      const greenFlag: SafetyCarEvent = {
        id: `green-flag-${lastLap + 1}`,
        safetyCar: 'green-flag',
        lap: lastLap + 1,
        timeInSeconds: endsAtInSeconds,
      };
      return [called, greenFlag];
    },
  );
}

function redFlagEventsOf({ redFlagPeriods, laps }: RaceTimeline): readonly RedFlagEvent[] {
  return redFlagPeriods.flatMap(
    ({ stoppedAfterLap, calledAtInSeconds, restartsAtInSeconds }): readonly RedFlagEvent[] => {
      const lapsLeft = laps - stoppedAfterLap;
      return [
        {
          id: `red-flag-${stoppedAfterLap}`,
          redFlag: 'called',
          lap: stoppedAfterLap,
          lapsLeft,
          timeInSeconds: calledAtInSeconds,
        },
        {
          id: `restart-${stoppedAfterLap + 1}`,
          redFlag: 'restart',
          lap: stoppedAfterLap + 1,
          lapsLeft,
          timeInSeconds: restartsAtInSeconds,
        },
      ];
    },
  );
}
