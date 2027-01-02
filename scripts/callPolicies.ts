/**
 * Stand-ins for a player's pit calls, for the metrics. A policy is asked once before each lap what
 * to do on it, and sees only what the live race view shows: the race so far, its gaps, stops and
 * tyres, and its own car's plan. It never reads another car's planned stops. Every policy is
 * deterministic, so the same race and policy always give the same calls.
 */
import {
  compoundsUsed,
  meetsCompoundRule,
  lastLapBeforeCliff,
  pitStopsOf,
  playRace,
  type CarState,
  type PlayerRace,
  type RaceCall,
  type TyreCompound,
} from '../engine/racing';
import type { World } from '../engine';

/** How close, in seconds, another car must be for a policy to aim a call at it. */
export const CLOSE_GAP_IN_SECONDS = 3;

/** A rival's stop is covered only when the car's own planned stop is due within this many laps. */
const COVER_WINDOW_IN_LAPS = 10;

/** How many laps early or late the undercut and overcut policies stop. */
const LAP_OFFSETS = [1, 2, 3] as const;

export type CallPolicyKind = 'stayOnPlan' | 'undercut' | 'overcut' | 'cliff' | 'cover';

/** The car a call is aimed at, and how far away it was when the call was made. */
interface CallAim {
  readonly targetDriverId: string;
  readonly gapInSeconds: number;
}

interface PolicyDecision {
  /** As in a `RaceCall`: the compound to box for, or null to stay out. */
  readonly boxFor: TyreCompound | null;
  readonly aim?: CallAim;
}

/**
 * What a policy does on the race's next lap, or null to follow the plan. `history[i]` is the race
 * after i laps, so the last one is where the call is made from.
 */
type Decide = (history: readonly PlayerRace[]) => PolicyDecision | null;

export interface CallPolicy {
  readonly label: string;
  readonly kind: CallPolicyKind;
  /** A fresh decider for one car's race: some policies remember an earlier call. */
  readonly start: (balance: World['balance']) => Decide;
}

/** A call a policy aimed at another car. */
export interface AimedCall extends CallAim {
  readonly lap: number;
}

export interface PolicyRun {
  /** The calls that changed the plan, in lap order: none when the policy never acted. */
  readonly calls: readonly RaceCall[];
  readonly aimedCalls: readonly AimedCall[];
  /** The race after each lap, from the start: `laps[i]` is the race after i laps. */
  readonly laps: readonly PlayerRace[];
}

/**
 * The race with a policy making the player's calls. `plannedLaps` is the same race with no calls,
 * the start first and then after each lap, so it is only run again from a lap the policy changes.
 */
export function runPolicy(
  plannedLaps: readonly PlayerRace[],
  balance: World['balance'],
  policy: CallPolicy,
): PolicyRun {
  const [start, ...rest] = plannedLaps;
  if (!start) throw new RangeError('A race has at least its start');
  const decide = policy.start(balance);
  const laps = [start];
  const calls: RaceCall[] = [];
  const aimedCalls: AimedCall[] = [];
  let current = start;
  let ahead = rest;
  let next = 0;

  while (next < ahead.length) {
    const lap = current.race.lapsCompleted + 1;
    const decision = playerCar(current).retiredOnLap === null ? decide(laps) : null;
    const planned = current.playerStops[0]?.lap === lap ? current.playerStops[0] : undefined;
    if (decision && decision.boxFor !== (planned?.compound ?? null)) {
      const call: RaceCall = { lap, boxFor: decision.boxFor, safetyCarCalledOnLap: null };
      calls.push(call);
      if (decision.aim) aimedCalls.push({ lap, ...decision.aim });
      ahead = playRace(current, balance, [call]);
      next = 0;
    }
    const after = ahead[next];
    if (!after) break;
    current = after;
    laps.push(current);
    next += 1;
  }
  return { calls, aimedCalls, laps };
}

/** The player's car in the race. */
function playerCar({ race, playerDriverId }: PlayerRace): CarState {
  const car = race.cars.find((candidate) => candidate.entry.driverId === playerDriverId);
  if (!car) throw new RangeError(`${playerDriverId} is not in this race`);
  return car;
}

/* How many pit stops a car has made: a change of tyres in a race suspension is not one. */
function pitStopsBy({ stopsMade }: CarState): number {
  return pitStopsOf(stopsMade).length;
}

/*
 * The running cars directly ahead of and behind the player's, where they are within
 * `CLOSE_GAP_IN_SECONDS`. A race state keeps its running cars first, in running order.
 */
function closeCars(playerRace: PlayerRace) {
  const { race, playerDriverId } = playerRace;
  const running = race.cars.filter((car) => car.retiredOnLap === null);
  const place = running.findIndex((car) => car.entry.driverId === playerDriverId);
  const player = running[place];
  const close = (car: CarState | undefined) => {
    if (!car || !player) return undefined;
    const gapInSeconds = Math.abs(car.raceTimeInSeconds - player.raceTimeInSeconds);
    return gapInSeconds <= CLOSE_GAP_IN_SECONDS ? { car, gapInSeconds } : undefined;
  };
  return { ahead: close(running[place - 1]), behind: close(running[place + 1]) };
}

/* The close car ahead, if it has made as many stops as the player: it still has this one to make. */
function targetAhead(playerRace: PlayerRace): CallAim | undefined {
  const { ahead } = closeCars(playerRace);
  if (!ahead || pitStopsBy(ahead.car) !== pitStopsBy(playerCar(playerRace))) {
    return undefined;
  }
  return { targetDriverId: ahead.car.entry.driverId, gapInSeconds: ahead.gapInSeconds };
}

/* The player's next planned stop and the lap about to be run. */
function nextStop(history: readonly PlayerRace[]) {
  const now = history.at(-1);
  if (!now) throw new RangeError('A history has at least the start');
  return { now, stop: now.playerStops[0], lap: now.race.lapsCompleted + 1 };
}

const stayOnPlan: CallPolicy = {
  label: 'Stay on plan',
  kind: 'stayOnPlan',
  start: () => () => null,
};

/* Boxes `laps` laps before a planned stop when the car ahead is close and still to make it. */
const undercut = (laps: number): CallPolicy => ({
  label: `Undercut ${laps}`,
  kind: 'undercut',
  start: () => (history) => {
    const { now, stop, lap } = nextStop(history);
    if (!stop || stop.lap - lap !== laps) return null;
    const aim = targetAhead(now);
    return aim ? { boxFor: stop.compound, aim } : null;
  },
});

/* Stays out `laps` laps past a planned stop when the car ahead is close and still to make it. */
const overcut = (laps: number): CallPolicy => ({
  label: `Overcut ${laps}`,
  kind: 'overcut',
  start: () => {
    let waiting: { readonly boxOnLap: number; readonly compound: TyreCompound } | undefined;
    return (history) => {
      const { now, stop, lap } = nextStop(history);
      if (waiting) {
        const { boxOnLap, compound } = waiting;
        if (lap === boxOnLap) {
          waiting = undefined;
          return { boxFor: compound };
        }
        /* The team may plan a stop sooner than this: the policy stays out of it. */
        return stop?.lap === lap ? { boxFor: null } : null;
      }
      /* Not so late that the stop would fall on the last lap, where none can be made. */
      if (!stop || stop.lap !== lap || lap + laps >= now.race.circuit.laps) return null;
      const aim = targetAhead(now);
      if (!aim) return null;
      waiting = { boxOnLap: lap + laps, compound: stop.compound };
      return { boxFor: null, aim };
    };
  },
});

/* Makes each planned stop on the last lap before the tyres' cliff, earlier or later than planned. */
const cliff: CallPolicy = {
  label: 'Cliff',
  kind: 'cliff',
  start: (balance) => (history) => {
    const { now, stop, lap } = nextStop(history);
    const car = playerCar(now);
    const { circuit, lapsCompleted } = now.race;
    const cliffLap = lastLapBeforeCliff(car, lapsCompleted, circuit, balance.tyres);
    if (!stop || cliffLap === null) return null;
    if (lap >= cliffLap && lap < circuit.laps) return { boxFor: stop.compound };
    if (stop.lap !== lap) return null;
    /* Staying out this late could leave no lap to use a second compound on. */
    const owesACompound = !meetsCompoundRule(compoundsUsed(car), balance.pitRules);
    return owesACompound && lap >= circuit.laps - 1 ? null : { boxFor: null };
  },
};

/*
 * Boxes the lap after a close rival, ahead or behind, makes the stop the player has still to make,
 * when the player's own is due soon.
 */
const cover: CallPolicy = {
  label: 'Cover',
  kind: 'cover',
  start: () => (history) => {
    const { now, stop, lap } = nextStop(history);
    const before = history.at(-2);
    if (!before || !stop || stop.lap <= lap || stop.lap - lap > COVER_WINDOW_IN_LAPS) return null;
    const stopsMadeBefore = pitStopsBy(playerCar(before));
    if (pitStopsBy(playerCar(now)) !== stopsMadeBefore) return null;
    const { ahead, behind } = closeCars(before);
    for (const rival of [ahead, behind]) {
      if (!rival || pitStopsBy(rival.car) !== stopsMadeBefore) continue;
      const targetDriverId = rival.car.entry.driverId;
      const rivalNow = now.race.cars.find((car) => car.entry.driverId === targetDriverId);
      if (rivalNow && pitStopsBy(rivalNow) > stopsMadeBefore) {
        return {
          boxFor: stop.compound,
          aim: { targetDriverId, gapInSeconds: rival.gapInSeconds },
        };
      }
    }
    return null;
  },
};

/** Every policy the metrics race. The first stays on the team plan: the one to compare with. */
export const CALL_POLICIES: readonly CallPolicy[] = [
  stayOnPlan,
  ...LAP_OFFSETS.map(undercut),
  ...LAP_OFFSETS.map(overcut),
  cliff,
  cover,
];
