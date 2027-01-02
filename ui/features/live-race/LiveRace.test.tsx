// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCircuitOutline } from '../../testing/fakeCircuitOutline';
import type { Strategy, TyreCompound } from '../../../engine';
import { shownText } from '../../testing/shownText';
import { rowCells } from '../../testing/tables';
import { LiveRace } from './LiveRace';
import type { LiveRaceView, PitCallView } from './liveRaceView';
import { nextCallAt, playerPitEntriesInSeconds, slowDownsInSeconds } from './pit-wall/pitCalls';
import type { RestartMenuView } from './restart-menu/restartMenuView';
import type { RaceTimeline } from './timeline/raceTimeline';

vi.mock('./pit-wall/pitCalls');

const NO_SECTORS = Array.from({ length: 3 }, () => ({ time: '-', mark: null }));

/* A race whose screen changes at 5 s, 10 s and 20 s on its clock, and ends at 20 s. */
const timeline: RaceTimeline = {
  laps: 2,
  timingPointsPerLap: 1,
  timingPointShares: [1],
  raceStates: [],
  cars: [],
  passes: [],
  timeLosses: [],
  damages: [],
  lapEndStates: [],
  safetyCarPeriods: [],
  redFlagPeriods: [],
  weatherCalls: [],
  forecastPlan: null,
  momentsInSeconds: [5, 10, 20],
  finishInSeconds: 20,
};

/* A stand-in view that shows the clock it was asked for. */
const viewAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
  year: 2027,
  circuitName: 'East',
  country: 'Eastland',
  round: 3,
  rounds: 3,
  lapLine: started ? `At ${raceTimeInSeconds} s` : 'On the grid',
  lap: started ? 1 : 0,
  laps: 2,
  weather: {
    trackNow: 'damp',
    nowShare: started ? 0.25 : null,
    stretches: [{ condition: 'damp', laps: 2 }],
    rain: [],
    note: null,
    description: 'Track: damp to lap 2.',
  },
  planLine: null,
  damage: { lossPerLap: 'None', kinds: null, severity: 'none' },
  placeWithPenalties: null,
  safetyCarLine: null,
  redFlagLine: null,
  playerStints: null,
  disqualifiedLine: null,
  penaltiesLine: null,
  rows: [],
  fastestLap: null,
  finished: raceTimeInSeconds >= 20,
});

/* The same, with the player's car, Ana, running fourth. */
const running = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
  ...viewAt(raceTimeInSeconds, started),
  rows: [
    {
      position: 4,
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
      isPlayer: true,
      stints: [{ compound: 'soft' as const, laps: 4 }],
      compound: 'soft',
      tyreAge: 4,
      sectors: NO_SECTORS,
      lastLap: '1:30.000',
      lastLapBest: null,
      cleanAirLap: '1:29.500',
      passChance: '-',
      interval: '+0.4 s',
      gap: '+3.0 s',
    },
  ],
});

/* A stand-in pit panel: Hard selected on lap 7, the lap a call is for whenever there is one. */
const pitCallAt = (
  _raceTimeInSeconds: number,
  _started: boolean,
  callLap: number | null,
): PitCallView => ({
  callLap,
  heading: 'Box this lap',
  boxFor: 'hard',
  chosenBy: 'Team’s choice',
  callLine: 'Boxing this lap for Hard.',
  tyresLine: 'On Soft, 6 laps old.',
  warningLine: 'The plan races on fewer than 2 compounds.',
  stopCost: '19.3 s',
  stopCostNote: null,
  stopCostIncludes: null,
  isStopCheaper: false,
  stopCosts: { racing: '20.8 s', behindSafetyCar: '13.0 s' },
});

const wetTrack = { wetFrom: 0.25, veryWetFrom: 0.65 };
const withoutWarning = (...at: Parameters<typeof pitCallAt>): PitCallView => ({
  ...pitCallAt(...at),
  warningLine: null,
});
const noPlans = () => null;
const noMenu = () => {
  throw new Error('The race is not waiting for a choice');
};

/* A red flag on lap 1 whose restart is at 5 s, with the player's car in it. */
const redFlag = {
  calledOnLap: 1,
  calledAtInSeconds: 1,
  stoppedAfterLap: 1,
  arrivalTimesInSeconds: { ana: 4 },
  suspendedAtInSeconds: 2,
  restartsAtInSeconds: 5,
};
const teamPlan: Strategy = { startingCompound: 'hard', stops: [] };
const restartMenu: RestartMenuView = {
  year: 2027,
  circuitName: 'East',
  country: 'Eastland',
  round: 3,
  rounds: 3,
  suspensionLine: 'Red flag on lap 1, race suspended after lap 1',
  laps: 10,
  lapsLeft: 9,
  restartPosition: 1,
  racedStints: [{ compound: 'soft', laps: 1 }],
  usedCompounds: ['soft'],
  stopCostInSeconds: 20,
  floorDamage: 'None',
  penalties: 'None',
  trackNow: 'Dry',
  weather: null,
  tyres: [
    { compound: 'medium', newTyreLap: '1:30.000', lossPerLap: '+0.100 s', cliffAfter: 'None' },
    { compound: 'hard', newTyreLap: '1:31.000', lossPerLap: '+0.100 s', cliffAfter: 'None' },
  ],
  teamPlan,
  teamPlanSummary: 'restart on Hard, no stops',
  options: [],
  order: [],
  checkPlan: () => ({ problems: [], timeBehindFastestInSeconds: 0 }),
};
const stintsOn = (compound: TyreCompound) => [{ compound, laps: 2 }];

const button = (name: string) => screen.getByRole('button', { name });
const afterMilliseconds = (milliseconds: number) =>
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });

beforeEach(() => {
  vi.mocked(nextCallAt).mockReturnValue(null);
  vi.mocked(slowDownsInSeconds).mockReturnValue([]);
  vi.mocked(playerPitEntriesInSeconds).mockReturnValue([]);
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('LiveRace', () => {
  it('has the weather on the pit wall', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('img', { name: 'Track: damp to lap 2.' })).toBeTruthy();
  });

  it('opens paused on the grid at 1x, and Sim to flag jumps to the end on this screen', () => {
    const onFinish = vi.fn();
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={onFinish}
      />,
    );
    afterMilliseconds(10_000);

    expect(screen.getByText('On the grid')).toBeTruthy();
    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Sim to flag'));
    expect(screen.getByText('At 20 s')).toBeTruthy();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(onFinish).not.toHaveBeenCalled();
    fireEvent.click(button('Race result'));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it('says under a red flag that nobody boxes, and how many cars are in the pit lane', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(...at) => ({ ...running(...at), redFlagLine: 'Red flag' })}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByText('Red flag')).toBeTruthy();
    expect(screen.getByText('Red flag: no stops until the restart.')).toBeTruthy();
    expect(screen.getByText('0 of 1 cars in the pit lane.')).toBeTruthy();
  });

  describe('at the restart after a red flag', () => {
    const renderRace = (arrivalTimesInSeconds: Readonly<Record<string, number>>) => {
      const onRestart = vi.fn();
      render(
        <LiveRace
          timeline={{ ...timeline, redFlagPeriods: [{ ...redFlag, arrivalTimesInSeconds }] }}
          outline={fakeCircuitOutline}
          playerDriverId="ana"
          wetTrack={wetTrack}
          viewAt={viewAt}
          pitCallAt={pitCallAt}
          pitPlansFor={noPlans}
          onCall={vi.fn()}
          restartMenuFor={() => restartMenu}
          onRestart={onRestart}
          onFinish={vi.fn()}
        />,
      );
      return onRestart;
    };

    it('pauses with every car in, then opens the menu, then waits on the grid for Play', () => {
      const onRestart = renderRace({ ana: 4 });
      fireEvent.click(button('Play'));
      afterMilliseconds(9_000);

      expect(screen.queryByText('Restart order')).toBeNull();
      expect(button('Play')).toBeTruthy();
      fireEvent.click(button('Plan the restart'));
      afterMilliseconds(100);

      expect(screen.getByText('Restart order')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
      fireEvent.click(button('Medium'));
      fireEvent.click(button('Restart race'));

      expect(onRestart).toHaveBeenCalledExactlyOnceWith(1, {
        calledOnLap: 1,
        stoppedAfterLap: 1,
        plan: { startingCompound: 'medium', stops: [] },
      });
      expect(screen.queryByText('Restart order')).toBeNull();
      afterMilliseconds(6_000);
      expect(screen.getByText('At 5 s')).toBeTruthy();
      fireEvent.click(button('Play'));
      afterMilliseconds(6_000);
      expect(screen.getByText('At 10 s')).toBeTruthy();
    });

    it('opens the menu from Play too, and makes no choice for the player who keeps the team’s plan', () => {
      const onRestart = renderRace({ ana: 4 });
      fireEvent.click(button('Play'));
      afterMilliseconds(9_000);
      fireEvent.click(button('Play'));
      afterMilliseconds(100);
      fireEvent.click(button('Restart race'));

      expect(onRestart).toHaveBeenCalledExactlyOnceWith(1, null);
    });

    it('only pauses for a player whose car is out', () => {
      renderRace({ bea: 4 });
      fireEvent.click(button('Play'));
      afterMilliseconds(9_000);

      expect(screen.getByText('At 5 s')).toBeTruthy();
      expect(button('Play')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Plan the restart' })).toBeNull();
      expect(screen.queryByText('Restart order')).toBeNull();
    });

    it('is gone past by Sim to flag, without a choice', () => {
      const onRestart = renderRace({ ana: 4 });
      fireEvent.click(button('Sim to flag'));

      expect(screen.getByText('At 20 s')).toBeTruthy();
      expect(onRestart).not.toHaveBeenCalled();
    });
  });

  it('plays the race in race seconds at the chosen speed, and holds it while paused', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Play'));
    afterMilliseconds(6_000);
    expect(screen.getByText('At 5 s')).toBeTruthy();

    fireEvent.click(button('Pause'));
    afterMilliseconds(30_000);
    expect(screen.getByText('At 5 s')).toBeTruthy();

    fireEvent.click(button('4x'));
    fireEvent.click(button('Play'));
    /* 1 s on screen at 4x: the clock goes from about 6 s to about 10 s. */
    afterMilliseconds(1_100);
    expect(screen.getByText('At 10 s')).toBeTruthy();
  });

  it('stops at the flag, where Race result takes the place of the playback buttons', () => {
    const onFinish = vi.fn();
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={onFinish}
      />,
    );

    fireEvent.click(button('32x'));
    fireEvent.click(button('Play'));
    afterMilliseconds(2_000);

    expect(screen.queryByRole('toolbar')).toBeNull();
    fireEvent.click(button('Race result'));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("says the safety car is out in the tower's header, in place of the game's name", () => {
    const withSafetyCar = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      safetyCarLine: started ? 'Safety car in this lap' : null,
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={withSafetyCar}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    expect(screen.queryByText('Parc Fermé')).not.toBeNull();

    fireEvent.click(button('Play'));

    expect(screen.queryByText('Safety car in this lap')).not.toBeNull();
    expect(screen.queryByText('Parc Fermé')).toBeNull();
  });

  it("shows what a stop and any damage cost in the pit wall, beside the player's position", () => {
    const raceWith = (damage: LiveRaceView['damage'], stopCostNote: string | null) => (
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(...at) => ({ ...running(...at), damage })}
        pitCallAt={(...at) => ({ ...pitCallAt(...at), stopCostNote })}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />
    );
    const { rerender } = render(raceWith(viewAt(0, false).damage, null));

    const figure = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
    expect(figure('Est. time lost per stop')).toBe('19.3 s');
    expect(figure('Est. damage loss per lap')).toBe('None');

    rerender(
      raceWith(
        { lossPerLap: '0.9 s', kinds: 'front wing, floor', severity: 'damaged' },
        'usually 21.3 s',
      ),
    );
    expect(figure('Est. time lost per stop')).toBe('19.3 s usually 21.3 s');
    expect(figure('Est. damage loss per lap')).toBe('0.9 s front wing, floor');
  });

  it("has the player's place with penalties, and what a stop's cost takes in, under those figures", () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(...at) => ({
          ...running(...at),
          placeWithPenalties: { line: 'Est. P6 with penalties', change: 'worse' },
        })}
        pitCallAt={(...at) => ({ ...pitCallAt(...at), stopCostIncludes: 'incl. 5 s penalty' })}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    const underFigure = (label: string) =>
      screen.getByText(label).parentElement?.lastElementChild?.textContent;

    expect(underFigure('Position')).toBe('Est. P6 with penalties');
    expect(underFigure('Est. time lost per stop')).toBe('incl. 5 s penalty');
    expect(underFigure('Gap ahead')).toBe('+0.4 s');
  });

  it('says what the penalties added at the flag do to their place, as a status', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(...at) => ({
          ...viewAt(...at),
          penaltiesLine: 'P1 over the line, P4 with penalties added.',
        })}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('status').textContent).toBe(
      'P1 over the line, P4 with penalties added.',
    );
  });

  it('marks a disqualified car DSQ and tells the player why, as a status', () => {
    const disqualifiedAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      disqualifiedLine:
        'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
      rows: [
        {
          position: null,
          placesGained: null,
          disqualified: true,
          driverId: 'ana',
          driverName: 'Ana',
          driverCode: 'ANA',
          fastestLap: false,
          penaltyInSeconds: 0,
          tookFlag: false,
          raceTime: null,
          teamId: 'alpha',
          teamName: 'Alpha',
          isPlayer: true,
          stints: [
            { compound: 'medium' as const, laps: 30 },
            { compound: 'medium' as const, laps: 28 },
          ],
          compound: 'medium',
          tyreAge: 28,
          sectors: NO_SECTORS,
          lastLap: '1:30.000',
          lastLapBest: null,
          cleanAirLap: '1:29.500',
          passChance: '12.5% (-0.25 s)',
          interval: '-',
          gap: 'Pit rules',
        },
      ],
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={disqualifiedAt}
        pitCallAt={(...at) => ({ ...pitCallAt(...at), stopCost: null })}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByText('Est. time lost per stop').nextElementSibling?.textContent).toBe('-');
    expect(rowCells('ANA')).toEqual(['DSQ', 'ANA', 'Pit rules', 'M', '']);
    fireEvent.click(button('Full timing'));
    expect(rowCells('ANA')[0]).toBe('DSQ');
    fireEvent.click(button('Debug'));
    expect(rowCells('ANA')).toContain('12.5% (-0.25 s)');
    expect(screen.getByRole('status').textContent).toBe(
      'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
    );
  });

  it("shows each car's places gained and lost from the grid beside its position", () => {
    const row = (driverName: string, position: number | null, placesGained: number | null) => ({
      position,
      placesGained,
      disqualified: false,
      driverId: driverName.toLowerCase(),
      driverName,
      driverCode: driverName.toUpperCase(),
      fastestLap: false,
      penaltyInSeconds: 0,
      tookFlag: false,
      raceTime: null,
      teamId: 'alpha',
      teamName: 'Alpha',
      isPlayer: false,
      stints: [{ compound: 'medium' as const, laps: 5 }],
      compound: 'medium' as const,
      tyreAge: 5,
      sectors: NO_SECTORS,
      lastLap: '1:30.000',
      lastLapBest: null,
      cleanAirLap: '1:30.000',
      passChance: '-',
      interval: '-',
      gap: '-',
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(raceTimeInSeconds, started) => ({
          ...viewAt(raceTimeInSeconds, started),
          rows: [row('Bea', 1, 2), row('Ana', 2, 0), row('Carl', 3, -2), row('Dan', null, null)],
        })}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Full timing'));
    expect(['BEA', 'ANA', 'CARL', 'DAN'].map((code) => rowCells(code).slice(0, 3))).toEqual([
      ['1', 'BEA', '▲ 2'],
      ['2', 'ANA', '–'],
      ['3', 'CARL', '▼ 2'],
      ['OUT', 'DAN', '-'],
    ]);
  });

  it("shows a car's last two sets of tyres, with every set on hover", () => {
    const sets = [
      { compound: 'soft' as const, laps: 3 },
      { compound: 'soft' as const, laps: 2 },
      { compound: 'medium' as const, laps: 12 },
      { compound: 'soft' as const, laps: 1 },
      { compound: 'hard' as const, laps: 40 },
    ];
    const manyStopsAt = (raceTimeInSeconds: number, started: boolean): LiveRaceView => ({
      ...viewAt(raceTimeInSeconds, started),
      rows: [
        {
          position: 1,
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
          isPlayer: true,
          stints: sets,
          compound: 'hard',
          tyreAge: 40,
          sectors: NO_SECTORS,
          lastLap: '1:30.000',
          lastLapBest: null,
          cleanAirLap: '1:30.000',
          passChance: '-',
          interval: '-',
          gap: '-',
        },
      ],
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={manyStopsAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    fireEvent.click(button('Full timing'));
    expect(rowCells('ANA')).toContain('…S1H40');
    expect(shownText(screen.getByTitle('S 3 · S 2 · M 12 · S 1 · H 40'))).toBe('…S1H40');
  });

  it('shows the sector times with all columns, each saying on hover how good it is', () => {
    const sectors = [
      { time: '28.114', mark: 'race-best' as const },
      { time: '31.002', mark: 'personal-best' as const },
      { time: '19.480', mark: 'neutral' as const },
    ];
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(raceTimeInSeconds, started) => ({
          ...viewAt(raceTimeInSeconds, started),
          rows: [
            {
              position: 1,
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
              isPlayer: true,
              stints: [{ compound: 'medium', laps: 5 }],
              compound: 'medium',
              tyreAge: 5,
              sectors,
              lastLap: '1:18.596',
              lastLapBest: null,
              cleanAirLap: '1:18.500',
              passChance: '-',
              interval: '-',
              gap: '-',
            },
          ],
        })}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    expect(screen.queryByText('28.114')).toBeNull();

    fireEvent.click(button('Full timing'));

    expect(screen.getByText('28.114').title).toBe('Best of the race');
    expect(screen.getByText('31.002').title).toBe("Driver's best");
    expect(screen.getByText('19.480').title).toBe('No best');
  });

  it('shows the circuit map beside the table', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('img', { name: /Circuit map/ })).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('keeps the debug columns back until Debug is pressed in the full timing', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    const header = (name: string) => screen.queryByRole('columnheader', { name });

    expect(header('Pass chance')).toBeNull();
    fireEvent.click(button('Full timing'));
    expect(header('Pass chance')).toBeNull();
    fireEvent.click(button('Debug'));
    expect(header('Pass chance')).not.toBeNull();
    fireEvent.click(button('Compact tower'));
    expect(header('Pass chance')).toBeNull();
  });

  it('disables leaving while the game is busy', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        busy
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect((button('Sim to flag') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a button per compound once a call can be made, the one the car boxes for pressed', () => {
    const onCall = vi.fn();
    vi.mocked(nextCallAt).mockReturnValue({ lap: 7, safetyCarCalledOnLap: null });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={onCall}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(button('Boxing for Hard').getAttribute('aria-pressed')).toBe('true');
    expect(button('Box for Soft').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Boxing this lap for Hard.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('The plan races on fewer than 2 compounds.');

    /* Picking the compound already boxed for changes nothing: staying out has its own button. */
    fireEvent.click(button('Boxing for Hard'));
    fireEvent.click(button('Stay out'));
    fireEvent.click(button('Box for Soft'));
    expect(onCall.mock.calls).toEqual([
      [{ lap: 7, boxFor: null, safetyCarCalledOnLap: null }],
      [{ lap: 7, boxFor: 'soft', safetyCarCalledOnLap: null }],
    ]);
  });

  it('ticks Stay out while the car boxes for nothing, and then it changes nothing', () => {
    const onCall = vi.fn();
    vi.mocked(nextCallAt).mockReturnValue({ lap: 7, safetyCarCalledOnLap: null });
    const stayingOut = (...at: Parameters<typeof pitCallAt>): PitCallView => ({
      ...pitCallAt(...at),
      boxFor: null,
    });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={stayingOut}
        pitPlansFor={noPlans}
        onCall={onCall}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(button('Stay out').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Stay out'));
    expect(onCall).not.toHaveBeenCalled();
  });

  describe('when the safety car comes out', () => {
    const plansFor = vi.fn(() => ({
      boxing: { stints: stintsOn('hard'), note: 'Rejoin P9 or better.', selected: true },
      stayingOut: { stints: stintsOn('soft'), note: 'No more stops.', selected: false },
    }));
    const onCall = vi.fn();
    /* Called at 10 s, with the player's car at the pit entry at 15 s. */
    const renderRace = () => {
      vi.mocked(slowDownsInSeconds).mockReturnValue([10]);
      vi.mocked(playerPitEntriesInSeconds).mockReturnValue([15]);
      vi.mocked(nextCallAt).mockImplementation((_timeline, _paths, _driverId, seconds) => ({
        lap: seconds < 15 ? 7 : 8,
        safetyCarCalledOnLap: seconds >= 10 && seconds < 15 ? 7 : null,
      }));
      render(
        <LiveRace
          timeline={timeline}
          outline={fakeCircuitOutline}
          playerDriverId="ana"
          wetTrack={wetTrack}
          viewAt={(raceTimeInSeconds, started) => ({
            ...viewAt(raceTimeInSeconds, started),
            playerStints: [{ compound: 'soft', laps: 2 }],
            planLine: 'No more stops planned.',
          })}
          pitCallAt={withoutWarning}
          pitPlansFor={plansFor}
          onCall={onCall}
          restartMenuFor={noMenu}
          onRestart={vi.fn()}
          onFinish={vi.fn()}
        />,
      );
      fireEvent.click(button('32x'));
      fireEvent.click(button('Play'));
      afterMilliseconds(500);
    };
    const plans = () => screen.queryByRole('group', { name: 'Pit plans' });

    it('slows down to 1x without stopping, and shows both plans in the pit wall', () => {
      renderRace();

      expect(button('1x').getAttribute('aria-pressed')).toBe('true');
      expect(button('Pause')).toBeTruthy();
      expect(screen.getByText('At 10 s')).toBeTruthy();
      expect(plans()?.textContent).toContain('Rejoin P9 or better.');
      expect(plansFor).toHaveBeenLastCalledWith(
        { lap: 7, safetyCarCalledOnLap: 7 },
        { boxingFor: 'hard', raceTimeInSeconds: 10 },
      );
    });

    it('makes the call about the safety car', () => {
      renderRace();

      fireEvent.click(button('Stay out'));

      expect(onCall).toHaveBeenLastCalledWith({ lap: 7, boxFor: null, safetyCarCalledOnLap: 7 });
    });

    it('goes back to the plan at the pit entry, at the speed the player has picked', () => {
      renderRace();
      fireEvent.click(button('4x'));
      afterMilliseconds(1_500);

      expect(plans()).toBeNull();
      expect(screen.getByText('No more stops planned.')).toBeTruthy();
      expect(button('4x').getAttribute('aria-pressed')).toBe('true');
    });
  });

  it("shows both plans once the player's car is damaged, slowing down to 1x, until the pit entry", () => {
    vi.mocked(slowDownsInSeconds).mockReturnValue([10]);
    vi.mocked(nextCallAt).mockImplementation((_timeline, _paths, _driverId, seconds) => ({
      lap: seconds < 15 ? 7 : 8,
      safetyCarCalledOnLap: null,
    }));
    const hit = {
      driverId: 'ana',
      lap: 7,
      timeInSeconds: 10,
      share: 0.4,
      damage: {
        permanentInSecondsPerLap: 0,
        frontWingInSecondsPerLap: 0,
        blownTyreInSecondsPerLap: 24.5,
      },
      lostTimeInSeconds: 0,
      isWorthBoxingFor: true,
    };
    render(
      <LiveRace
        timeline={{ ...timeline, damages: [hit] }}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(raceTimeInSeconds, started) => ({
          ...viewAt(raceTimeInSeconds, started),
          playerStints: [{ compound: 'soft', laps: 2 }],
        })}
        pitCallAt={withoutWarning}
        pitPlansFor={() => ({
          boxing: { stints: stintsOn('hard'), note: 'Fixes the blown tyre.', selected: false },
          stayingOut: {
            stints: stintsOn('soft'),
            note: 'Est. loss 24.5 s by lap 8.',
            selected: true,
          },
        })}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    const plans = () => screen.queryByRole('group', { name: 'Pit plans' });
    fireEvent.click(button('32x'));
    expect(plans()).toBeNull();
    fireEvent.click(button('Play'));
    afterMilliseconds(500);

    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    expect(plans()?.textContent).toContain('Est. loss 24.5 s by lap 8.');
    fireEvent.click(button('32x'));
    afterMilliseconds(500);
    expect(plans()).toBeNull();
  });

  it('offers every tyre for a stop for the weather, telling the player and slowing down to 1x', () => {
    const onCall = vi.fn();
    vi.mocked(slowDownsInSeconds).mockReturnValue([10]);
    vi.mocked(nextCallAt).mockReturnValue({ lap: 7, safetyCarCalledOnLap: null });
    const forRain = {
      lap: 7,
      from: 'soft',
      compound: 'intermediate',
      timeInSeconds: 10,
      isAsked: true,
    } as const;
    render(
      <LiveRace
        timeline={{ ...timeline, weatherCalls: [forRain] }}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={(...at) => ({ ...viewAt(...at), playerStints: stintsOn('soft') })}
        pitCallAt={(...at) => ({ ...pitCallAt(...at), boxFor: 'intermediate', warningLine: null })}
        pitPlansFor={(_slot, { raceTimeInSeconds }) =>
          raceTimeInSeconds < 10
            ? null
            : {
                boxing: { stints: stintsOn('intermediate'), note: 'Rejoin P9.', selected: true },
                stayingOut: { stints: stintsOn('soft'), note: 'Asks again.', selected: false },
              }
        }
        onCall={onCall}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    const plans = () => screen.queryByRole('group', { name: 'Pit plans' });
    fireEvent.click(button('32x'));
    fireEvent.click(button('Play'));
    expect(plans()).toBeNull();
    afterMilliseconds(500);

    expect(button('1x').getAttribute('aria-pressed')).toBe('true');
    expect(button('Pause')).toBeTruthy();
    expect(screen.getByRole('log', { name: 'Race events' }).textContent).toContain(
      'Box for the rain?',
    );
    expect(plans()?.textContent).toContain('Team’s choice');
    for (const name of [
      'Boxing for Intermediate',
      'Box for Full wet',
      'Box for Soft',
      'Box for Medium',
      'Box for Hard',
      'Stay out',
    ]) {
      fireEvent.click(button(name));
    }
    /* The team's own choice stands without a call. */
    expect(onCall.mock.calls.map(([call]) => (call as { boxFor: unknown }).boxFor)).toEqual([
      'wet',
      'soft',
      'medium',
      'hard',
      null,
    ]);
  });

  it("shows a pit warning in place of the tyres' line", () => {
    vi.mocked(nextCallAt).mockReturnValue({ lap: 7, safetyCarCalledOnLap: null });
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('The plan races on fewer than 2 compounds.');
    expect(screen.queryByText('On Soft, 6 laps old.')).toBeNull();
  });

  it('shows no tyre buttons when no call can be made', () => {
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );

    expect(screen.queryByRole('region', { name: 'Pit call' })).toBeNull();
  });

  it('draws the screen again as the player reaches the pit entry, where a call moves on', () => {
    vi.mocked(playerPitEntriesInSeconds).mockReturnValue([7]);
    render(
      <LiveRace
        timeline={timeline}
        outline={fakeCircuitOutline}
        playerDriverId="ana"
        wetTrack={wetTrack}
        viewAt={viewAt}
        pitCallAt={pitCallAt}
        pitPlansFor={noPlans}
        onCall={vi.fn()}
        restartMenuFor={noMenu}
        onRestart={vi.fn()}
        onFinish={vi.fn()}
      />,
    );
    fireEvent.click(button('Play'));
    afterMilliseconds(8_000);

    expect(screen.getByText('At 7 s')).toBeTruthy();
  });
});
