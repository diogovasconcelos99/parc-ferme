// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Strategy } from '../../../engine';
import type { PlanCheck } from '../../shared/plans';
import { RaceStrategy } from './RaceStrategy';
import type { RaceStrategyView } from './raceStrategyView';

afterEach(cleanup);

const teamPlan: Strategy = { startingCompound: 'soft', stops: [{ lap: 30, compound: 'medium' }] };
const twoStops: Strategy = {
  startingCompound: 'medium',
  stops: [
    { lap: 20, compound: 'hard' },
    { lap: 45, compound: 'hard' },
  ],
};

const view: RaceStrategyView = {
  year: 2027,
  round: 3,
  rounds: 3,
  circuitName: 'East Bay',
  country: 'Estland',
  laps: 70,
  stopCostInSeconds: 18.75,
  tyreStress: 1,
  trackNow: 'Damp',
  rainExpected: null,
  tyres: [
    { compound: 'soft', newTyreLap: '1:36.872', lossPerLap: '+0.120 s', cliffAfter: '22 laps' },
    { compound: 'hard', newTyreLap: '1:37.872', lossPerLap: '+0.035 s', cliffAfter: 'None' },
  ],
  wetStart: null,
  driverName: 'Bea',
  gridPosition: 2,
  grid: [
    {
      position: 1,
      driverId: 'carl',
      driverName: 'Carl',
      teamId: 'beta',
      teamName: 'Beta',
      isPlayer: false,
      noQualifyingTime: false,
    },
    {
      position: 2,
      driverId: 'bea',
      driverName: 'Bea',
      teamId: 'alpha',
      teamName: 'Alpha',
      isPlayer: true,
      noQualifyingTime: false,
    },
  ],
  teamStrategy: teamPlan,
  teamStrategySummary: 'start on Soft, box on lap 30 for Medium',
  options: [
    {
      strategy: teamPlan,
      summary: 'start on Soft, box on lap 30 for Medium',
      stops: 1,
      timeBehindFastestInSeconds: 0,
    },
    {
      strategy: twoStops,
      summary: 'start on Medium, box on lap 20 for Hard, box on lap 45 for Hard',
      stops: 2,
      timeBehindFastestInSeconds: 4.5,
    },
  ],
};

const fine: PlanCheck = { problems: [], timeBehindFastestInSeconds: 1.25 };

const renderScreen = (
  checkPlan = vi.fn<(plan: Strategy) => PlanCheck>(() => fine),
  busy = false,
  shown = view,
) => {
  const handlers = { onStart: vi.fn(), onBack: vi.fn() };
  render(<RaceStrategy view={shown} checkPlan={checkPlan} busy={busy} {...handlers} />);
  return { ...handlers, checkPlan };
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const pickTyre = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));
const startedWith = (onStart: ReturnType<typeof vi.fn>) => onStart.mock.calls[0]?.[0];

describe('RaceStrategy', () => {
  it('says how wet the track is, and the chance of rain only when there is one to tell', () => {
    renderScreen();
    expect(screen.getByText('Track now').parentElement?.textContent).toContain('Damp');
    expect(screen.queryByText('Rain expected')).toBeNull();
    cleanup();

    renderScreen(undefined, false, { ...view, rainExpected: '60%' });
    expect(screen.getByText('Rain expected').parentElement?.textContent).toContain('60%');
  });

  it('says on a dry start that the plan may change once rain is expected', () => {
    renderScreen();
    expect(screen.queryByText(/your team plans the stops again on lap 1/)).toBeNull();
    cleanup();

    renderScreen(undefined, false, { ...view, rainExpected: '60%' });
    expect(screen.queryByText(/your team plans the stops again on lap 1/)).not.toBeNull();
  });

  describe('on a wet start', () => {
    const wetView: RaceStrategyView = {
      ...view,
      trackNow: 'Wet',
      teamStrategy: { startingCompound: 'intermediate', stops: [] },
      wetStart: {
        tyres: (['soft', 'medium', 'hard', 'intermediate', 'wet'] as const).map((compound) => ({
          compound,
          newTyreLap: '1:40.000',
          lossPerLap: '+0.030 s',
          behindQuickest: compound === 'intermediate' ? null : '+2.0 s',
          isTeamsChoice: compound === 'intermediate',
        })),
        nowPercent: 40,
        ranges: [{ label: 'Wet', compounds: ['intermediate'], widthPercent: 100 }],
      },
    };
    const tyreButtons = () =>
      within(screen.getByRole('group', { name: 'Starting tyre' })).getAllByRole('button');

    it('offers every tyre and no stops to plan, with the one the team would pick marked', () => {
      const { onStart, checkPlan } = renderScreen(undefined, false, wetView);

      expect(tyreButtons()).toHaveLength(5);
      const [picked, ...others] = tyreButtons().filter(
        (tyre) => tyre.getAttribute('aria-pressed') === 'true',
      );
      expect(others).toEqual([]);
      expect(picked?.textContent).toContain('Intermediate Team’s choice');
      expect(picked?.textContent).toContain('Quickest');
      expect(screen.queryByRole('button', { name: 'Add stop' })).toBeNull();
      expect(screen.getByRole('region', { name: 'Stops' }).textContent).toContain(
        'Your team plans the stops on lap 1',
      );

      fireEvent.click(button('Start race'));
      expect(startedWith(onStart)).toEqual({ startingCompound: 'intermediate', stops: [] });
      expect(checkPlan).not.toHaveBeenCalled();
    });

    it("starts on any tyre the player picks, and goes back to the team's", () => {
      const { onStart } = renderScreen(undefined, false, wetView);

      for (const tyre of tyreButtons()) {
        fireEvent.click(tyre);
        expect(tyre.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(button('Start race'));
      }
      expect(onStart.mock.calls.map(([plan]) => plan as Strategy)).toEqual(
        ['soft', 'medium', 'hard', 'intermediate', 'wet'].map((startingCompound) => ({
          startingCompound,
          stops: [],
        })),
      );

      fireEvent.click(button('Reset to team plan'));
      fireEvent.click(button('Start race'));
      expect(onStart.mock.lastCall?.[0]).toMatchObject({ startingCompound: 'intermediate' });
    });
  });

  it("starts the race on the team's plan when the player changes nothing", () => {
    const { onStart, checkPlan } = renderScreen();

    expect(screen.getByText('+1.3 s').parentElement?.textContent).toContain(
      'Behind the fastest plan',
    );
    fireEvent.click(button('Start race'));

    expect(checkPlan).toHaveBeenLastCalledWith(teamPlan);
    expect(startedWith(onStart)).toEqual(teamPlan);
  });

  it('says the plan matches the fastest when the gap rounds to nothing', () => {
    renderScreen(vi.fn(() => ({ problems: [], timeBehindFastestInSeconds: 0.04 })));

    expect(screen.getByText('Matches the fastest plan')).not.toBeNull();
    expect(screen.queryByText('Behind the fastest plan', { exact: false })).toBeNull();
  });

  it('starts the race on the plan as edited: starting tyre, stop lap and stop tyre', () => {
    const { onStart } = renderScreen();

    pickTyre('Starting tyre', 'Medium');
    fireEvent.change(screen.getByLabelText('Stop 1 lap'), { target: { value: '25' } });
    pickTyre('Stop 1 tyre', 'Hard');
    fireEvent.click(button('Start race'));

    expect(startedWith(onStart)).toEqual({
      startingCompound: 'medium',
      stops: [{ lap: 25, compound: 'hard' }],
    });
  });

  it('loads an option into the plan, and resets to the team plan', () => {
    const { onStart } = renderScreen();

    fireEvent.click(button(`Use ${view.options[1]?.summary ?? ''}`));
    expect(screen.getByLabelText<HTMLInputElement>('Stop 2 lap').value).toBe('45');
    fireEvent.click(button('Reset to team plan'));
    fireEvent.click(button('Start race'));

    expect(startedWith(onStart)).toEqual(teamPlan);
  });

  it('adds and removes stops, up to three', () => {
    const { onStart } = renderScreen();

    fireEvent.click(button('Add stop'));
    fireEvent.click(button('Add stop'));
    expect(button('Add stop').disabled).toBe(true);
    fireEvent.click(button('Remove stop 1'));
    fireEvent.click(button('Start race'));

    expect(startedWith(onStart)?.stops).toHaveLength(2);
  });

  it('moves a stop a lap at a time, within the race', () => {
    const { onStart } = renderScreen();

    fireEvent.click(button('Stop 1 a lap later'));
    fireEvent.click(button('Stop 1 a lap later'));
    fireEvent.click(button('Stop 1 a lap earlier'));
    fireEvent.click(button('Start race'));
    expect(startedWith(onStart)?.stops[0]?.lap).toBe(31);

    fireEvent.change(screen.getByLabelText('Stop 1 lap'), { target: { value: '69' } });
    expect(button('Stop 1 a lap later').disabled).toBe(true);
  });

  it('marks the suggestion the plan matches', () => {
    renderScreen();
    const suggestion = () => button(`Use ${view.options[0]?.summary ?? ''}`);

    expect(suggestion().getAttribute('aria-pressed')).toBe('true');
    pickTyre('Starting tyre', 'Hard');
    expect(suggestion().getAttribute('aria-pressed')).toBe('false');
  });

  it('shows what to expect of each tyre', () => {
    renderScreen();
    const tyres = within(screen.getByRole('region', { name: 'Tyres' }));
    const cellsOf = (tyre: string) =>
      within(tyres.getByRole('row', { name: new RegExp(`^${tyre}`) }))
        .getAllByRole('cell')
        .slice(1)
        .map((cell) => cell.textContent);

    expect(cellsOf('Soft')).toEqual(['1:36.872', '+0.120 s', '22 laps']);
    expect(cellsOf('Hard')).toEqual(['1:37.872', '+0.035 s', 'None']);
  });

  it('shows the whole grid and marks the player in it', () => {
    const grid = Array.from({ length: 12 }, (_, index) => ({
      position: index + 1,
      driverId: `driver-${index + 1}`,
      driverName: `Driver ${index + 1}`,
      teamId: 'beta',
      teamName: 'Beta',
      isPlayer: index === 10,
      noQualifyingTime: false,
    }));
    render(
      <RaceStrategy
        view={{ ...view, grid }}
        checkPlan={() => fine}
        onStart={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.queryByRole('cell', { name: 'Driver 12' })).not.toBeNull();
    expect(screen.getByRole('row', { current: true }).textContent).toContain('Driver 11');
  });

  it('lists the problems of a plan and will not start the race on it', () => {
    const problem = 'It uses 1 dry compound(s), fewer than the 2 the pit rules require';
    renderScreen(vi.fn(() => ({ problems: [problem], timeBehindFastestInSeconds: null })));

    expect(screen.getByRole('list', { name: 'Problems with the plan' }).textContent).toBe(problem);
    expect(button('Start race').disabled).toBe(true);
  });

  it('will not start or leave while the game is busy, and goes back on Back', () => {
    const busy = renderScreen(undefined, true);
    expect(button('Start race').disabled).toBe(true);
    expect(button('Back').disabled).toBe(true);
    cleanup();

    const { onBack } = renderScreen();
    fireEvent.click(button('Back'));
    expect(onBack).toHaveBeenCalledOnce();
    expect(busy.onStart).not.toHaveBeenCalled();
  });
});
