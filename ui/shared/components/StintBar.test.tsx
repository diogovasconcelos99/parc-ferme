// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StintBar } from './StintBar';

afterEach(cleanup);

describe('StintBar', () => {
  it('reads each stint out with its laps, one lap in the singular', () => {
    render(
      <StintBar
        stints={[
          { compound: 'soft', laps: 1 },
          { compound: 'hard', laps: 40 },
        ]}
      />,
    );

    const bar = screen.getByRole('img');
    expect(bar.getAttribute('aria-label')).toMatch(/^\w+ 1 lap, \w+ 40 laps$/);
    expect(bar.textContent).toMatch(/ · 1\w+ · 40 laps$/);
  });
});
