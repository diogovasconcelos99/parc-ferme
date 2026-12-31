// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PitPlans } from './PitPlans';

afterEach(cleanup);

describe('PitPlans', () => {
  it('marks the plan the car is on, with the stints and the outcome of each', () => {
    render(
      <PitPlans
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
    expect(boxing?.textContent).toContain('M · 39 laps');
  });

  it('shortens the labels of both plans when one has more stints than fit', () => {
    const plan = { note: '', selected: false };
    render(
      <PitPlans
        plans={[
          { ...plan, label: 'Box for Soft', stints: [{ compound: 'soft', laps: 57 }] },
          {
            ...plan,
            label: 'Stay out',
            stints: [10, 16, 16, 15].map((laps) => ({ compound: 'medium' as const, laps })),
          },
        ]}
      />,
    );

    expect(screen.getAllByRole('img').map((bar) => bar.textContent)).toEqual([
      'S · 57',
      'M · 10M · 16M · 16M · 15',
    ]);
  });
});
