// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SafetyCarPlans } from './SafetyCarPlans';

afterEach(cleanup);

describe('SafetyCarPlans', () => {
  it('marks the plan the car is on, with the stints and the outcome of each', () => {
    render(
      <SafetyCarPlans
        plans={[
          {
            label: 'Box for Medium',
            stints: [
              { compound: 'soft', laps: 18 },
              { compound: 'medium', laps: 39 },
            ],
            note: 'Rejoin P13 or better',
            selected: false,
          },
          {
            label: 'Stay out',
            stints: [{ compound: 'soft', laps: 57 }],
            note: 'No more stops',
            selected: true,
          },
        ]}
      />,
    );

    const [boxing, stayingOut] = screen.getAllByRole('listitem');
    expect(boxing?.getAttribute('aria-current')).toBeNull();
    expect(boxing?.textContent).toContain('Rejoin P13 or better');
    expect(stayingOut?.getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('img', { name: 'Soft 18 laps, Medium 39 laps' })).toBeTruthy();
  });
});
