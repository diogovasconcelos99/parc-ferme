import type { RetirementCause } from '../../../engine';
import type { RacedStint } from '../../shared/components/StintList';
import { NO_VALUE, ordinal, RETIREMENT_CAUSE_TITLES } from '../../shared/format';

/** A figure about the player's race, with the line under it. */
interface StoryFact {
  readonly value: string;
  readonly detail: string;
}

/** The player's race in short, shown above the full result. */
export interface RaceStory {
  readonly headline: string;
  readonly result: StoryFact;
  readonly points: StoryFact;
  /** Null when no other car of the player's team raced. */
  readonly teammate: StoryFact | null;
  /** The player's sets of tyres in order. Empty for a result recorded before stints were kept. */
  readonly stints: readonly RacedStint[];
}

interface StoryCar {
  readonly position: number | null;
  readonly disqualified: boolean;
  readonly grid: number;
  readonly driverName: string;
  readonly points: number;
  readonly stints: readonly RacedStint[];
  readonly gap: string;
  readonly gapTitle: string | null;
  readonly penaltyInSeconds: number;
  readonly retirementCause: RetirementCause | null;
}

export function raceStory({
  player,
  placeOverTheLine,
  teammate,
  retiredOnLap,
  seasonPoints,
  seasonLabel,
}: {
  readonly player: StoryCar;
  /** Where the player crossed the line, before any penalty was added. Null when not classified. */
  readonly placeOverTheLine: number | null;
  readonly teammate: StoryCar | undefined;
  /** The lap the player's car retired on, where the result kept it. */
  readonly retiredOnLap: number | undefined;
  /** The player's points in the season once this race was run. */
  readonly seasonPoints: number;
  /** When those points were scored, such as "this season". */
  readonly seasonLabel: string;
}): RaceStory {
  return {
    headline: headlineOf(player, retiredOnLap),
    result: resultOf(player, placeOverTheLine),
    points: { value: String(player.points), detail: `${seasonPoints} ${seasonLabel}` },
    teammate: teammate ? teammateFact(player, teammate) : null,
    stints: player.stints,
  };
}

function headlineOf(car: StoryCar, retiredOnLap: number | undefined): string {
  if (car.disqualified) return 'You were disqualified';
  if (car.position === null) {
    if (retiredOnLap === undefined) return 'You did not finish';
    const crashedOut = car.retirementCause === 'crash' || car.retirementCause === 'error';
    return `You ${crashedOut ? 'crashed out' : 'retired'} on lap ${retiredOnLap}`;
  }
  const finished = `You finished ${ordinal(car.position)}`;
  const gained = car.grid - car.position;
  if (gained === 0) return `${finished}, where you started on the grid`;
  const places = Math.abs(gained) === 1 ? 'place' : 'places';
  const direction = gained > 0 ? 'up' : 'down';
  return `${finished}, ${direction} ${Math.abs(gained)} ${places} from ${ordinal(car.grid)} on the grid`;
}

function resultOf(car: StoryCar, placeOverTheLine: number | null): StoryFact {
  if (car.disqualified) return { value: 'DSQ', detail: car.gapTitle ?? 'Against the pit rules' };
  if (car.position === null) {
    return { value: 'DNF', detail: RETIREMENT_CAUSE_TITLES[car.retirementCause ?? 'mechanical'] };
  }
  const value = `P${car.position}`;
  /* The places a penalty cost say more than the gap, which the table has. */
  if (car.penaltyInSeconds > 0 && placeOverTheLine !== null && placeOverTheLine < car.position) {
    return {
      value,
      detail: `P${placeOverTheLine} before the ${car.penaltyInSeconds} s penalty`,
    };
  }
  if (car.position === 1) return { value, detail: 'Won the race' };
  return { value, detail: car.gap === NO_VALUE ? '' : `${car.gap} behind the winner` };
}

function teammateFact(player: StoryCar, mate: StoryCar): StoryFact {
  const outcome =
    mate.position !== null
      ? `finished P${mate.position}`
      : mate.disqualified
        ? 'was disqualified'
        : 'did not finish';
  const detail = `${mate.driverName} ${outcome}`;
  if (player.position === null) {
    return { value: mate.position === null ? NO_VALUE : 'Behind', detail };
  }
  const ahead = mate.position === null || player.position < mate.position;
  return { value: ahead ? 'Ahead' : 'Behind', detail };
}
