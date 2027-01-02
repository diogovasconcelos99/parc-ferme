import { memo, useMemo } from 'react';
import { teamColoursOf } from '../../../shared/teamColours';
import { viewBoxAround } from '../../../shared/viewBox';
import { carPlacesAt, stoppedCarPlacesAt, type CarPlace } from './carPlaces';
import styles from './CircuitMap.module.css';
import type { CircuitPaths, MapPath } from './circuitPaths';
import type { MapPoint } from './geometry';
import { blueFlaggedDriverIdsAt, lappingsOf } from '../timeline/blueFlags';
import { usePreciseRaceTime, type PreciseRaceTime } from '../timeline/raceClock';
import type { RaceTimeline } from '../timeline/raceTimeline';
import { redFlagAt } from '../timeline/redFlagPeriods';
import { safetyCarAt } from '../timeline/safetyCarPeriods';
import { safetyCarPlaceAt } from './safetyCarPlace';

interface CircuitMapProps {
  readonly paths: CircuitPaths;
  readonly timeline: RaceTimeline;
  /** The race clock to the millisecond: the map is drawn again each time it moves. */
  readonly preciseTime: PreciseRaceTime;
  readonly playerDriverId: string;
}

/* Room around the outline, in grid units, so a stopped car beside its edge is drawn whole. */
const MARGIN = 78;
/* Half the length of the start/finish mark across the track, in grid units. */
const START_FINISH_HALF_LENGTH = 30;
/* A dot's radius, in grid units. */
const DOT_RADIUS = 18;
/* A blue flag's ring, clear of the dot, as team colours can be blue too. */
const BLUE_FLAG_RING_RADIUS = DOT_RADIUS + 6;

const NO_DRIVER_IDS: ReadonlySet<string> = new Set();

/**
 * The circuit from above, with a dot for each running car where the race clock has it, in its
 * team's colours and labelled with its position. The player's is on top, with a pulse under every
 * dot to find it by. A car being lapped has a blue ring from before the other goes past until after.
 * A car that retires is dimmed beside the track with a warning mark until it is cleared away. While
 * the safety car is out the track has yellow edges, and its marker leads the queue. From a red flag to
 * the restart the edges are red, and each car leaves the map as it gets to the line in the pit lane.
 * The outline is drawn once; only the dots move. Each dot names its position on hover; the table
 * beside it says the same for screen readers.
 */
export function CircuitMap({ paths, timeline, preciseTime, playerDriverId }: CircuitMapProps) {
  const raceTimeInSeconds = usePreciseRaceTime(preciseTime);
  const places = carPlacesAt(timeline, paths, raceTimeInSeconds, playerDriverId);
  const teamIds = useMemo(
    () => new Map(timeline.cars.map(({ entry }) => [entry.driverId, entry.teamId])),
    [timeline],
  );
  const lappings = useMemo(() => lappingsOf(timeline), [timeline]);
  const edges = redFlagAt(timeline.redFlagPeriods, raceTimeInSeconds)
    ? 'red'
    : safetyCarAt(timeline.safetyCarPeriods, raceTimeInSeconds)
      ? 'yellow'
      : null;
  /* None with the safety car or a red flag out, even for a car only just lapped. */
  const blueFlagged = edges ? NO_DRIVER_IDS : blueFlaggedDriverIdsAt(lappings, raceTimeInSeconds);
  /*
   * The leader after the cars it is passing, so it is on top; a car shown a blue flag over those, as
   * the one lapping it is so close that it would hide it; the player's car over every other.
   */
  const layerOf = ({ driverId, isPlayer }: CarPlace) =>
    isPlayer ? 2 : Number(blueFlagged.has(driverId));
  const drawingOrder = [...places]
    .reverse()
    .sort((first, second) => layerOf(first) - layerOf(second));
  const playerPlace = places.find(({ isPlayer }) => isPlayer);
  const stoppedCars = stoppedCarPlacesAt(timeline, paths, raceTimeInSeconds, playerDriverId);
  const safetyCarPoint = safetyCarPlaceAt(timeline, paths, raceTimeInSeconds);

  return (
    <svg
      className={styles.map}
      viewBox={viewBoxAround([...paths.track.points, ...paths.pitLane.points], MARGIN)}
      role="img"
      aria-label="Circuit map: where each car is on its lap"
    >
      <Outline paths={paths} edges={edges} />
      {stoppedCars.map(({ driverId, point, isPlayer }) => (
        <g key={driverId} transform={translateTo(point)}>
          <title>{isPlayer ? 'Stopped: your car' : 'Stopped car'}</title>
          <StoppedDot teamId={teamIds.get(driverId) ?? ''} />
        </g>
      ))}
      {playerPlace && (
        <g transform={translateTo(playerPlace.point)} aria-hidden="true">
          <circle className={styles.pulse} r={DOT_RADIUS} />
        </g>
      )}
      {safetyCarPoint && (
        <g className={styles.safetyCar} transform={translateTo(safetyCarPoint)}>
          <title>Safety car</title>
          <rect x="-23" y="-17" width="46" height="34" rx="8" />
          <text>SC</text>
        </g>
      )}
      {drawingOrder.map(({ driverId, position, point, inPitLane, isPlayer }) => {
        const isBlueFlagged = blueFlagged.has(driverId) && !inPitLane;
        return (
          <g key={driverId} className={styles.dot} transform={translateTo(point)}>
            <title>
              {`Position ${position}${isPlayer ? ', your car' : ''}${isBlueFlagged ? ', blue flag' : ''}`}
            </title>
            {isBlueFlagged && <BlueFlagRing />}
            <Dot teamId={teamIds.get(driverId) ?? ''} position={position} />
          </g>
        );
      })}
    </svg>
  );
}

/* Round a dot, with a dark gap between the two so that it reads on any team's colours. */
function BlueFlagRing() {
  return (
    <>
      <circle className={styles.blueFlagGap} r={BLUE_FLAG_RING_RADIUS} />
      <circle className={styles.blueFlagRing} r={BLUE_FLAG_RING_RADIUS} />
    </>
  );
}

/* A car's dot in its team's colours, its position on it. */
function Dot({ teamId, position }: { readonly teamId: string; readonly position: number }) {
  const { fill, edge, number, leftHalf } = teamColoursOf(teamId);
  return (
    <>
      <circle r={DOT_RADIUS} style={{ fill }} />
      {leftHalf && (
        <path
          d={`M0 ${-DOT_RADIUS}a${DOT_RADIUS} ${DOT_RADIUS} 0 0 0 0 ${2 * DOT_RADIUS}z`}
          style={{ fill: leftHalf }}
        />
      )}
      {/* The edge last, so that it goes all the way round a split dot too. */}
      <circle className={styles.edge} r={DOT_RADIUS} style={{ stroke: edge }} />
      {/* A number across two halves is outlined in the darker one, to read on both. */}
      <text
        className={leftHalf ? styles.outlined : undefined}
        style={{ fill: number, stroke: leftHalf }}
      >
        {position}
      </text>
    </>
  );
}

/* The dot of a car that has retired, with no position left to show, dimmed under a warning mark. */
function StoppedDot({ teamId }: { readonly teamId: string }) {
  const { fill, edge, leftHalf } = teamColoursOf(teamId);
  return (
    <>
      <g className={styles.stoppedDot}>
        <circle r={DOT_RADIUS} style={{ fill }} />
        {leftHalf && (
          <path
            d={`M0 ${-DOT_RADIUS}a${DOT_RADIUS} ${DOT_RADIUS} 0 0 0 0 ${2 * DOT_RADIUS}z`}
            style={{ fill: leftHalf }}
          />
        )}
        <circle className={styles.edge} r={DOT_RADIUS} style={{ stroke: edge }} />
      </g>
      <circle className={styles.warningRing} r={DOT_RADIUS + 6} />
      <g transform="translate(18 -20)">
        <path className={styles.warningSign} d="M0 -13L14 11H-14Z" />
        <text className={styles.warningText} y="3">
          !
        </text>
      </g>
    </>
  );
}

function translateTo([x, y]: MapPoint): string {
  return `translate(${x} ${y})`;
}

/*
 * The track, the pit lane and the start/finish mark: drawn again only for another circuit, or as the
 * safety car or a red flag comes and goes.
 */
const Outline = memo(function Outline({
  paths,
  edges,
}: {
  readonly paths: CircuitPaths;
  readonly edges: 'yellow' | 'red' | null;
}) {
  const [markStart, markEnd] = startFinishMarkOf(paths.track);
  return (
    <g>
      <polyline className={styles.pitLane} points={pointsOf(paths.pitLane)} />
      {edges && (
        <polygon
          className={edges === 'red' ? styles.redEdges : styles.yellowEdges}
          points={pointsOf(paths.track)}
        />
      )}
      <polygon className={styles.track} points={pointsOf(paths.track)} />
      <line
        className={styles.startFinish}
        x1={markStart[0]}
        y1={markStart[1]}
        x2={markEnd[0]}
        y2={markEnd[1]}
      />
    </g>
  );
});

/* A short line across the track at its first point, square to the way the track leaves it. */
function startFinishMarkOf({ points }: MapPath): readonly [MapPoint, MapPoint] {
  const [line, next] = points;
  if (!line || !next) throw new RangeError('A track needs at least two points');
  const [dx, dy] = [next[0] - line[0], next[1] - line[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [acrossX, acrossY] = [
    (-dy / length) * START_FINISH_HALF_LENGTH,
    (dx / length) * START_FINISH_HALF_LENGTH,
  ];
  return [
    [line[0] + acrossX, line[1] + acrossY],
    [line[0] - acrossX, line[1] - acrossY],
  ];
}

function pointsOf({ points }: MapPath): string {
  return points.map(([x, y]) => `${x},${y}`).join(' ');
}
