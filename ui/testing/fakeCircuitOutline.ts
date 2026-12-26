/**
 * A circuit outline built by hand for the circuit map tests: a square lap with round distances, and
 * a pit lane alongside the top straight.
 *
 * The start/finish line is at (500, 100), on the top straight, and the track runs clockwise from it:
 * right to (900, 100), down to (900, 900), left to (100, 900), up to (100, 100) and back to the line.
 * Each side is 800 long, so the lap is 3200, and the line sits 400 along the top straight.
 *
 * The pit lane leaves the track at (200, 100), 2900 round the lap, runs 30 below the top straight
 * and rejoins it at (800, 100), 300 round the lap. Its point beside the line is (500, 130).
 */
import type { CircuitOutline } from '../../engine';

export const fakeCircuitOutline: CircuitOutline = {
  circuitId: 'east',
  sectorEnds: [0.3, 0.65],
  track: [
    [500, 100],
    [900, 100],
    [900, 900],
    [100, 900],
    [100, 100],
  ],
  pitLane: [
    [200, 100],
    [240, 130],
    [760, 130],
    [800, 100],
  ],
};
