// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChooseDriver } from './ChooseDriver';
import type { TeamOption } from './driverOptions';

vi.mock('../../../engine');

afterEach(cleanup);

const teams: TeamOption[] = [
  {
    teamId: 'alpha',
    teamName: 'Alpha',
    carRating: 90.4,
    drivers: [
      {
        driverId: 'ana',
        driverName: 'Ana',
        nationality: 'Spain',
        age: 21,
        rookie: false,
        racePace: 81.4,
        qualifyingPace: 83,
      },
      {
        driverId: 'bruno',
        driverName: 'Bruno',
        nationality: 'Italy',
        age: 34,
        rookie: false,
        racePace: 82,
        qualifyingPace: 80.6,
      },
    ],
  },
];

const setup = () => {
  const props = { teams, onChoose: vi.fn(), onBack: vi.fn() };
  render(<ChooseDriver {...props} />);
  return props;
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('ChooseDriver', () => {
  it("shows the team ratings and each driver's age, qualifying pace and race pace", () => {
    setup();

    expect(screen.queryByText('Car 90.4')).not.toBeNull();
    const figuresOf = (name: string) => screen.getByRole('button', { name }).textContent;
    expect(figuresOf('Ana')).toBe('AnaAge 21Quali 83.0Race 81.4');
    expect(figuresOf('Bruno')).toBe('BrunoAge 34Quali 80.6Race 82.0');
  });

  it("shows each driver's flag", () => {
    setup();

    expect(screen.getAllByRole('img').map((flag) => flag.getAttribute('alt'))).toEqual([
      'Spain',
      'Italy',
    ]);
  });

  it('reports the id of the chosen driver', () => {
    const { onChoose, onBack } = setup();

    click('Bruno');

    expect(onChoose).toHaveBeenCalledExactlyOnceWith('bruno');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('reports Back without choosing anyone', () => {
    const { onChoose, onBack } = setup();

    click('Back');

    expect(onBack).toHaveBeenCalledOnce();
    expect(onChoose).not.toHaveBeenCalled();
  });
});
