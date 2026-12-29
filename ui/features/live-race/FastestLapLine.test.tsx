// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FastestLapLine } from './FastestLapLine';

afterEach(cleanup);

describe('FastestLapLine', () => {
  it('says who set the fastest lap, its time and its lap', () => {
    const { container } = render(
      <FastestLapLine
        fastestLap={{
          driverName: 'Ana',
          driverCode: 'ANA',
          teamId: 'alpha',
          isPlayer: false,
          lapTime: '1:30.000',
          lap: 7,
        }}
      />,
    );

    expect(container.textContent).toBe('ANA 1:30.000 Lap 7');
  });

  it('keeps its place before a lap is complete', () => {
    const { container } = render(<FastestLapLine fastestLap={null} />);

    expect(container.textContent).toBe('No lap set yet');
  });
});
