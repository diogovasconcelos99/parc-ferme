import { memo } from 'react';
import { carPlacesAt } from './carPlaces';
import styles from './CircuitMap.module.css';
import type { CircuitPaths, MapPath } from './circuitPaths';
import type { MapPoint } from './geometry';
import { usePreciseRaceTime, type PreciseRaceTime } from './raceClock';
import type { RaceTimeline } from './raceTimeline';

interface CircuitMapProps {
  readonly paths: CircuitPaths;
  readonly timeline: RaceTimeline;
  /** The race clock to the millisecond: the map is drawn again each time it moves. */
  readonly preciseTime: PreciseRaceTime;
  readonly playerDriverId: string;
}

/* Room around the outline, in grid units, so a dot on its edge is drawn whole. */
const MARGIN = 40;
/* The player's dot is bigger, to be found at a glance. */
const PLAYER_DOT_RADIUS = 30;
/* Half the length of the start/finish mark across the track, in grid units. */
const START_FINISH_HALF_LENGTH = 30;
/* A dot's radius, in grid units. */
const DOT_RADIUS = 24;

/**
 * The circuit from above, with a dot for each running car where the race clock has it, labelled
 * with its position, the player's bigger, filled and on top. The outline is drawn once; only the dots move. Each dot
 * names its position on hover; the table beside it says the same for screen readers.
 */
export function CircuitMap({ paths, timeline, preciseTime, playerDriverId }: CircuitMapProps) {
  const raceTimeInSeconds = usePreciseRaceTime(preciseTime);
  const places = carPlacesAt(timeline, paths, raceTimeInSeconds, playerDriverId);
  /* The leader after the cars it is passing, so it is on top; the player's car over every other. */
  const drawingOrder = [...places]
    .reverse()
    .sort((first, second) => Number(first.isPlayer) - Number(second.isPlayer));

  return (
    <svg
      className={styles.map}
      viewBox={viewBoxOf(paths)}
      role="img"
      aria-label="Circuit map: where each car is on its lap"
    >
      <Outline paths={paths} />
      {drawingOrder.map(({ driverId, position, point, isPlayer }) => (
        <g
          key={driverId}
          className={isPlayer ? `${styles.dot} ${styles.player}` : styles.dot}
          transform={`translate(${point[0]} ${point[1]})`}
        >
          <title>{isPlayer ? `Position ${position}, your car` : `Position ${position}`}</title>
          <circle r={isPlayer ? PLAYER_DOT_RADIUS : DOT_RADIUS} />
          <text>{position}</text>
        </g>
      ))}
    </svg>
  );
}

/* The track, the pit lane and the start/finish mark: drawn again only for another circuit. */
const Outline = memo(function Outline({ paths }: { readonly paths: CircuitPaths }) {
  const [markStart, markEnd] = startFinishMarkOf(paths.track);
  return (
    <g>
      <polyline className={styles.pitLane} points={pointsOf(paths.pitLane)} />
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

/* The outline's bounds with a margin, so the map fills its column without empty bands. */
function viewBoxOf({ track, pitLane }: CircuitPaths): string {
  const points = [...track.points, ...pitLane.points];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs) - MARGIN;
  const top = Math.min(...ys) - MARGIN;
  const width = Math.max(...xs) + MARGIN - left;
  const height = Math.max(...ys) + MARGIN - top;
  return `${left} ${top} ${width} ${height}`;
}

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
