// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TyreCompound } from '../../../../engine';
import { PitPlans } from './PitPlans';
import type { PitPlans as PitPlansView } from './pitPlansView';

afterEach(cleanup);

const plansWith = (isBoxing: boolean): PitPlansView => ({
  boxing: {
    stints: [
      { compound: 'soft', laps: 18 },
      { compound: 'intermediate', laps: 39 },
    ],
    note: 'Rejoin P13 or better. Track wet from lap 20.',
    selected: isBoxing,
  },
  stayingOut: {
    stints: [{ compound: 'soft', laps: 57 }],
    note: 'Your team asks again on lap 20.',
    selected: !isBoxing,
  },
});

const renderPlans = (
  boxFor: TyreCompound | null,
  {
    plans = plansWith(boxFor !== null),
    warningLine = null,
  }: { plans?: PitPlansView; warningLine?: string | null } = {},
) => {
  const onCall = vi.fn();
  const call = { heading: 'Box this lap', boxFor, chosenBy: 'Team’s choice', warningLine } as const;
  render(<PitPlans plans={plans} call={call} onCall={onCall} />);
  return onCall;
};
const button = (name: string) => screen.getByRole('button', { name });
const boxingCard = () =>
  screen.getByRole('group', { name: 'Box this lap for' }).closest('div[data-selected]');

describe('PitPlans', () => {
  it('marks the plan the car is on and whose choice it is, with the stints and outcome of each', () => {
    renderPlans('intermediate');
    const stayOut = button('Stay out');

    expect(boxingCard()?.getAttribute('data-selected')).toBe('true');
    expect(boxingCard()?.textContent).toContain('Team’s choice');
    expect(boxingCard()?.textContent).toContain('Rejoin P13 or better. Track wet from lap 20.');
    expect(boxingCard()?.textContent).toContain('I · 39 laps');
    expect(stayOut.getAttribute('aria-pressed')).toBe('false');
    expect(stayOut.textContent).toContain('Your team asks again on lap 20.');
    expect(stayOut.textContent).not.toContain('Team’s choice');
    expect(screen.getByRole('img', { name: 'Soft 18 laps, Intermediate 39 laps' })).toBeTruthy();
  });

  it('boxes for any tyre but the one the car already boxes for, or stays out', () => {
    const onCall = renderPlans('intermediate');
    const tyres = within(screen.getByRole('group', { name: 'Box this lap for' }));

    for (const tyre of tyres.getAllByRole('button')) fireEvent.click(tyre);
    fireEvent.click(button('Stay out'));

    expect(onCall.mock.calls).toEqual([['soft'], ['medium'], ['hard'], ['wet'], [null]]);
  });

  it('changes nothing for staying out when the car already does', () => {
    const onCall = renderPlans(null);

    expect(button('Stay out').textContent).toContain('Team’s choice');
    fireEvent.click(button('Stay out'));
    expect(onCall).not.toHaveBeenCalled();
  });

  it('has a warning about the plan the car is on in place of its note', () => {
    renderPlans(null, { warningLine: 'Last lap to stop.' });

    expect(screen.getByRole('alert').textContent).toBe('Last lap to stop.');
    expect(button('Stay out').textContent).not.toContain('Your team asks again');
    expect(boxingCard()?.textContent).toContain('Rejoin P13 or better.');
  });

  it('shortens the labels of both plans when one has more stints than fit', () => {
    const plan = { note: '', selected: false };
    renderPlans(null, {
      plans: {
        boxing: { ...plan, stints: [{ compound: 'soft', laps: 57 }] },
        stayingOut: {
          ...plan,
          stints: [10, 16, 16, 15].map((laps) => ({ compound: 'medium' as const, laps })),
        },
      },
    });

    expect(screen.getAllByRole('img').map((bar) => bar.textContent)).toEqual([
      'S · 57',
      'M · 10M · 16M · 16M · 15',
    ]);
  });
});
