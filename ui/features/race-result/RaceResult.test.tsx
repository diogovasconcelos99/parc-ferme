// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shownText } from '../../testing/shownText';
import { rowCells } from '../../testing/tables';
import { RaceResult } from './RaceResult';
import type { RaceResultView } from './raceResultView';

afterEach(cleanup);

const race: RaceResultView = {
  year: 2027,
  circuitName: 'Test Ring',
  country: 'Testland',
  round: 4,
  rounds: 20,
  story: null,
  fastestLap: null,
  safetyCarLaps: null,
  redFlagLine: null,
  rows: [
    {
      position: 1,
      disqualified: false,
      grid: 3,
      placesGained: 2,
      driverId: 'ana',
      driverName: 'Ana',
      teamId: 'alpha',
      teamName: 'Alpha',
      points: 25,
      isPlayer: false,
      noQualifyingTime: false,
      stints: [
        { compound: 'soft', laps: 20 },
        { compound: 'medium', laps: 38 },
      ],
      gap: '58 laps',
      gapTitle: null,
      penaltyInSeconds: 0,
      retirementCause: null,
    },
    {
      position: 2,
      disqualified: false,
      grid: 2,
      placesGained: 0,
      driverId: 'bruno',
      driverName: 'Bruno',
      teamId: 'beta',
      teamName: 'Beta',
      points: 18,
      isPlayer: true,
      noQualifyingTime: true,
      stints: [
        { compound: 'medium', laps: 30 },
        { compound: 'hard', laps: 28 },
      ],
      gap: '+12.3 s',
      gapTitle: null,
      penaltyInSeconds: 0,
      retirementCause: null,
    },
    {
      position: null,
      disqualified: false,
      grid: 1,
      placesGained: null,
      driverId: 'carla',
      driverName: 'Carla',
      teamId: 'alpha',
      teamName: 'Alpha',
      points: 0,
      isPlayer: false,
      noQualifyingTime: false,
      stints: [{ compound: 'hard', laps: 11 }],
      gap: 'Mechanical · lap 12',
      gapTitle: null,
      penaltyInSeconds: 0,
      retirementCause: null,
    },
    {
      position: null,
      disqualified: true,
      grid: 4,
      placesGained: null,
      driverId: 'dino',
      driverName: 'Dino',
      teamId: 'alpha',
      teamName: 'Alpha',
      points: 0,
      isPlayer: false,
      noQualifyingTime: false,
      stints: [
        { compound: 'medium', laps: 30 },
        { compound: 'medium', laps: 28 },
      ],
      gap: 'Pit rules',
      gapTitle: 'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
      penaltyInSeconds: 0,
      retirementCause: null,
    },
  ],
};

const setup = () => {
  const callbacks = {
    onCalendar: vi.fn(),
    onStandings: vi.fn(),
    onDriver: vi.fn(),
    onTeam: vi.fn(),
  };
  render(<RaceResult race={race} {...callbacks} />);
  return callbacks;
};

describe('RaceResult', () => {
  it('names the race and its round', () => {
    setup();

    expect(screen.queryByRole('heading', { name: 'Test Ring' })).not.toBeNull();
    expect(screen.queryByText('2027 · Round 4 of 20 · Testland')).not.toBeNull();
  });

  it('says which laps the safety car was out on, beside the round', () => {
    render(
      <RaceResult
        race={{ ...race, safetyCarLaps: '8–11 and 25–28' }}
        onCalendar={vi.fn()}
        onStandings={vi.fn()}
        onDriver={vi.fn()}
        onTeam={vi.fn()}
      />,
    );

    expect(
      screen.queryByText('2027 · Round 4 of 20 · Testland · Safety car: laps 8–11 and 25–28'),
    ).not.toBeNull();
  });

  it('shows every row it is given, in order, with grid, places changed, tyres, gap and DNFs', () => {
    setup();

    expect(rowCells('Ana')).toEqual(['1', 'Ana', 'Alpha', '3▲ 2', 'S20M38', '58 laps', '25']);
    expect(rowCells('Bruno')).toEqual([
      '2',
      'BrunoNo time',
      'Beta',
      '2–',
      'M30H28',
      '+12.3 s',
      '18',
    ]);
    expect(rowCells('Carla')).toEqual([
      'DNF',
      'Carla',
      'Alpha',
      '1',
      'H11',
      'Mechanical · lap 12',
      '0',
    ]);
  });

  it('marks a disqualified car DSQ, its Gap cell saying why', () => {
    setup();

    expect(rowCells('Dino')).toEqual(['DSQ', 'Dino', 'Alpha', '4', 'M30M28', 'Pit rules', '0']);
    expect(screen.getByText('Pit rules').title).toBe(
      'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
    );
  });

  it('marks only the drivers who set no time in qualifying, explaining the mark', () => {
    setup();

    const marks = screen.getAllByText('No time');
    expect(marks).toHaveLength(1);
    expect(marks[0]?.title).toBe('No time in qualifying: mechanical failure');
    expect(screen.getByRole('row', { name: /Bruno/ }).contains(marks[0] ?? null)).toBe(true);
  });

  it('marks a penalty added at the flag, explaining the mark', () => {
    render(
      <RaceResult
        race={{
          ...race,
          rows: race.rows.map((row, index) =>
            index === 0 ? { ...row, penaltyInSeconds: 10 } : row,
          ),
        }}
        onCalendar={vi.fn()}
        onStandings={vi.fn()}
        onDriver={vi.fn()}
        onTeam={vi.fn()}
      />,
    );

    const marks = screen.getAllByText('+10 s');
    expect(marks).toHaveLength(1);
    expect(marks[0]?.title).toBe('10 s penalty added at the flag');
    expect(screen.getByRole('row', { name: /Ana/ }).contains(marks[0] ?? null)).toBe(true);
  });

  it("gives the race's fastest lap over the result, and marks who set it", () => {
    render(
      <RaceResult
        race={{
          ...race,
          fastestLap: {
            driverId: 'ana',
            driverName: 'Ana',
            isPlayer: false,
            lapTime: '1:22.096',
            lap: 33,
          },
        }}
        onCalendar={vi.fn()}
        onStandings={vi.fn()}
        onDriver={vi.fn()}
        onTeam={vi.fn()}
      />,
    );

    expect(screen.getByText('Fastest lap').parentElement?.textContent).toBe(
      'Fastest lap Ana 1:22.096 Lap 33',
    );
    const marks = within(screen.getByRole('table')).getAllByRole('img', { name: 'Fastest lap' });
    expect(marks.map((mark) => mark.closest('tr')?.textContent)).toEqual([
      expect.stringContaining('Ana'),
    ]);
  });

  it('has no fastest lap line for a race that kept none', () => {
    setup();

    expect(screen.queryByText('Fastest lap')).toBeNull();
  });

  it.each([
    ['Back to calendar', 'onCalendar'],
    ['Standings', 'onStandings'],
  ] as const)('%s calls %s and nothing else', (button, expected) => {
    const callbacks = setup();

    fireEvent.click(screen.getByRole('button', { name: button }));

    for (const [name, callback] of Object.entries(callbacks)) {
      expect(callback).toHaveBeenCalledTimes(name === expected ? 1 : 0);
    }
  });

  it("tells the player's race above the result, with each stop by the lap boxed on", () => {
    render(
      <RaceResult
        race={{
          ...race,
          story: {
            headline: 'You finished 2nd, where you started on the grid',
            result: { value: 'P2', detail: '+12.3 s behind the winner' },
            points: { value: '18', detail: '40 this season' },
            teammate: null,
            stints: [
              { compound: 'medium', laps: 30 },
              { compound: 'hard', laps: 28 },
            ],
          },
        }}
        onCalendar={vi.fn()}
        onStandings={vi.fn()}
        onDriver={vi.fn()}
        onTeam={vi.fn()}
      />,
    );

    const story = screen.getByRole('region', { name: 'Your race' });
    expect(story.textContent).toContain('You finished 2nd');
    expect(shownText(story)).toContain('1 stopM → box on lap 30 → H');
    expect(story.textContent).not.toContain('Teammate');
  });

  it("opens a driver's profile from their name", () => {
    const { onDriver } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Carla' }));

    expect(onDriver).toHaveBeenCalledExactlyOnceWith('carla');
  });

  it("opens a team's profile from its name", () => {
    const { onTeam } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Beta' }));

    expect(onTeam).toHaveBeenCalledExactlyOnceWith('beta');
  });
});

it("tells a set fitted under a red flag apart from the player's pit stops", () => {
  const stints = [
    { compound: 'soft', laps: 9 },
    { compound: 'hard', laps: 19 },
    { compound: 'medium', laps: 30, fittedInSuspension: true },
  ] as const;
  const fact = { value: 'P1', detail: '' };
  const story = { headline: 'You won', result: fact, points: fact, teammate: null, stints };
  render(
    <RaceResult
      race={{ ...race, story, redFlagLine: 'Red flag: lap 28' }}
      onCalendar={vi.fn()}
      onStandings={vi.fn()}
      onDriver={vi.fn()}
      onTeam={vi.fn()}
    />,
  );

  expect(screen.getByText(/Red flag: lap 28/)).toBeTruthy();
  expect(screen.getByText('1 stop')).toBeTruthy();
  const summary = shownText(screen.getByRole('region', { name: 'Your race' }));
  expect(summary).toContain('box on lap 9');
  expect(summary).toContain('red flag on lap 28');
});
