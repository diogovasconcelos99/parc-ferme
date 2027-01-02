// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { rowCells } from '../../../testing/tables';
import { FullTower } from './FullTower';
import type { LiveRaceRow } from '../liveRaceView';

const row: LiveRaceRow = {
  position: 2,
  placesGained: 0,
  disqualified: false,
  driverId: 'ana',
  driverName: 'Ana',
  driverCode: 'ANA',
  fastestLap: false,
  penaltyInSeconds: 0,
  tookFlag: false,
  raceTime: null,
  teamId: 'alpha',
  teamName: 'Alpha',
  isPlayer: false,
  stints: [{ compound: 'medium', laps: 5 }],
  compound: 'medium',
  tyreAge: 5,
  sectors: [],
  lastLap: '-',
  lastLapBest: null,
  cleanAirLap: '-',
  passChance: '-',
  interval: '+0.400 s',
  gap: '+3.000 s',
};

afterEach(cleanup);

describe('FullTower', () => {
  it('says a car is in the box in place of both its interval and its gap', () => {
    render(<FullTower rows={[row]} inPitLane={new Map([['ana', 'stop']])} debug={false} />);

    /* The last three cells: interval, gap and the flag's. */
    expect(rowCells('ANA').slice(-3)).toEqual(['IN BOX', 'IN BOX', '']);
  });
});
