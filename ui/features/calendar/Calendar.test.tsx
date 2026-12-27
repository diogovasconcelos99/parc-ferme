// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '../../testing/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playerStatusLine } from '../../shared/format';
import { rowCells } from '../../testing/tables';
import { Calendar } from './Calendar';
import type { CalendarRound } from './calendarView';

afterEach(cleanup);

const midSeason: CalendarRound[] = [
  {
    round: 1,
    circuitName: 'Alpha Ring',
    country: 'Aland',
    status: 'done',
    winnerId: 'ana',
    winnerName: 'Ana',
    poleId: 'carl',
    poleName: 'Carl',
    playerGrid: 'P2',
    playerFinish: 'P4',
  },
  {
    round: 2,
    circuitName: 'Beta Park',
    country: 'Bermuda',
    status: 'done',
    winnerId: 'bruno',
    winnerName: 'Bruno',
    poleId: 'bruno',
    poleName: 'Bruno',
    playerGrid: 'P7',
    playerFinish: 'DNF',
  },
  {
    round: 3,
    circuitName: 'Gamma Bay',
    country: 'Gabon',
    status: 'next',
    winnerId: null,
    winnerName: null,
    poleId: null,
    poleName: null,
    playerGrid: null,
    playerFinish: null,
  },
  {
    round: 4,
    circuitName: 'Delta Hill',
    country: 'Denmark',
    status: 'upcoming',
    winnerId: null,
    winnerName: null,
    poleId: null,
    poleName: null,
    playerGrid: null,
    playerFinish: null,
  },
];
const complete = midSeason.map((r) => ({ ...r, status: 'done' as const }));

const callbackMocks = () => ({
  onNextRace: vi.fn(),
  onSimRace: vi.fn(),
  onSimToSeasonEnd: vi.fn(),
  onRace: vi.fn(),
  onDriver: vi.fn(),
  onNextSeason: vi.fn(),
  onRetire: vi.fn(),
  onYear: vi.fn(),
  onStandings: vi.fn(),
  onTeam: vi.fn(),
  onCrashesEnabled: vi.fn(),
});

const summary = {
  contractUntil: 2029,
  champion: { driverId: 'dora', name: 'Dora', teamId: 'delta', teamName: 'Delta', points: 50 },
  constructorsChampion: { teamId: 'echo', name: 'Echo', points: 80 },
  player: { position: 2, points: 36, wins: 1, poles: 3, podiums: 2 },
};

const setup = (
  rounds = midSeason,
  busy = false,
  currentYear = true,
  seat: { teamName: string | null; retiredAfter: number | null; canRetire?: boolean } = {
    teamName: 'Alpha',
    retiredAfter: null,
  },
) => {
  const callbacks = callbackMocks();
  const { canRetire = false, ...playerProps } = seat;
  const { onNextRace, onSimRace, onSimToSeasonEnd, onRetire, onNextSeason, ...otherCallbacks } =
    callbacks;
  render(
    <Calendar
      crashesEnabled
      year={2027}
      years={[2026, 2027]}
      currentYear={currentYear}
      driverName="Ana"
      {...playerProps}
      rounds={rounds}
      nextRaceTrack={[
        [0, 0],
        [10, 0],
        [10, 10],
      ]}
      busy={busy}
      summary={summary}
      raceActions={{ onNextRace, onSimRace, onSimToSeasonEnd }}
      seasonEnd={{ canRetire, onRetire, onNextSeason }}
      {...otherCallbacks}
    />,
  );
  return callbacks;
};

describe('Calendar', () => {
  it.each([
    ['Next race', 'onNextRace'],
    ['Sim race', 'onSimRace'],
    ['Sim to season end', 'onSimToSeasonEnd'],
  ] as const)('%s calls %s and nothing else', (button, expected) => {
    const callbacks = setup();

    fireEvent.click(screen.getByRole('button', { name: button }));

    for (const [name, callback] of Object.entries(callbacks)) {
      expect(callback).toHaveBeenCalledTimes(name === expected ? 1 : 0);
    }
  });

  it('shows the crashes setting on the next race, and reports a change to it', () => {
    const { onCrashesEnabled } = setup();
    const card = within(screen.getByRole('region', { name: 'Next race' }));
    const crashes = within(card.getByRole('group', { name: 'Crashes' }));

    expect(crashes.getByRole('button', { name: 'On' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(crashes.getByRole('button', { name: 'Off' }));

    expect(onCrashesEnabled).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('names the year and the next race', () => {
    setup();

    expect(screen.queryByRole('heading', { name: 'Calendar' })).not.toBeNull();
    const card = within(screen.getByRole('region', { name: 'Next race' }));
    expect(card.queryByText('Next race · Round 3 of 4')).not.toBeNull();
    expect(card.queryByText('Gamma Bay')).not.toBeNull();
    expect(card.queryByText('Gabon')).not.toBeNull();
  });

  it("shows every round with its country, polesitter, winner and the player's grid and finish", () => {
    setup();

    expect(screen.getByText('Aland').closest('td')?.firstChild?.textContent).toBe('Alpha Ring');
    expect(rowCells('Alpha Ring')).toEqual(['1', 'Alpha RingAland', 'Carl', 'Ana', 'P2', 'P4']);
    expect(rowCells('Beta Park')).toEqual(['2', 'Beta ParkBermuda', 'Bruno', 'Bruno', 'P7', 'DNF']);
    expect(rowCells('Gamma Bay')).toEqual(['3', 'Gamma BayGabon', '', '', '', '']);
    expect(rowCells('Delta Hill')).toEqual(['4', 'Delta HillDenmark', '', '', '', '']);
  });

  it('offers Next season instead of Sim race and Next race once the season is complete', () => {
    const { onNextSeason } = setup(complete);

    expect(screen.queryByRole('button', { name: 'Next race' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sim race' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sim to season end' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Season complete' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next season' }));
    expect(onNextSeason).toHaveBeenCalledOnce();
  });

  it('disables the buttons that change the game while busy', () => {
    const callbacks = setup(midSeason, true);
    const button = screen.getByRole('button', { name: 'Next race' });

    fireEvent.click(button);

    expect(button).toHaveProperty('disabled', true);
    expect(callbacks.onNextRace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sim race' }));
    expect(callbacks.onSimRace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sim to season end' }));
    expect(callbacks.onSimToSeasonEnd).not.toHaveBeenCalled();
  });

  it('disables Next season while busy', () => {
    const { onNextSeason } = setup(complete, true);

    fireEvent.click(screen.getByRole('button', { name: 'Next season' }));

    expect(onNextSeason).not.toHaveBeenCalled();
  });

  it('opens the result of a round already run, but not of later rounds', () => {
    const { onRace } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Alpha Ring' }));

    expect(onRace).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.queryByRole('button', { name: 'Gamma Bay' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delta Hill' })).toBeNull();
  });

  it("opens a winner's profile", () => {
    const { onDriver } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Ana' }));

    expect(onDriver).toHaveBeenCalledExactlyOnceWith('ana');
  });

  it("opens a polesitter's profile", () => {
    const { onDriver } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Carl' }));

    expect(onDriver).toHaveBeenCalledExactlyOnceWith('carl');
  });

  it('picks another season of the career', () => {
    const { onYear } = setup();
    const picker = screen.getByRole('combobox', { name: 'Season' });

    expect((picker as HTMLSelectElement).value).toBe('2027');
    fireEvent.change(picker, { target: { value: '2026' } });

    expect(onYear).toHaveBeenCalledExactlyOnceWith(2026);
  });

  it('shows a past season for reference, without the buttons that play the game', () => {
    setup(complete, false, false);

    expect(screen.queryByText('Raced as Ana for Alpha.')).not.toBeNull();
    for (const name of ['Next race', 'Sim race', 'Sim to season end', 'Next season']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it("shows the player's status line for the season", () => {
    setup(midSeason, false, true, { teamName: null, retiredAfter: 2025 });

    const line = playerStatusLine({
      driverName: 'Ana',
      teamName: null,
      retiredAfter: 2025,
      year: 2027,
      currentSeason: true,
    });
    expect(screen.queryByText(line)).not.toBeNull();
  });

  it('keeps simulating on once the player has retired, without Next race to plan a race', () => {
    setup(midSeason, false, true, { teamName: null, retiredAfter: 2025 });

    for (const name of ['Sim race', 'Sim to season end']) {
      expect(screen.getByRole('button', { name })).toHaveProperty('disabled', false);
    }
    expect(screen.queryByRole('button', { name: 'Next race' })).toBeNull();
  });

  it('puts Sim race between Sim to season end and Next race', () => {
    setup();

    const names = screen.getAllByRole('button').map((button) => button.textContent);
    const simToSeasonEnd = names.indexOf('Sim to season end');
    expect(names.slice(simToSeasonEnd, simToSeasonEnd + 3)).toEqual([
      'Sim to season end',
      'Sim race',
      'Next race',
    ]);
  });

  it('offers Retire next to Next season once the season is complete, if the player may retire', () => {
    const { onRetire } = setup(complete, false, true, {
      teamName: 'Alpha',
      retiredAfter: null,
      canRetire: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retire' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, retire' }));
    expect(onRetire).toHaveBeenCalledOnce();
  });

  it('offers no Retire when the player may not retire', () => {
    setup(complete);

    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull();
  });

  it('sums up a finished season, and leads to the final standings and profiles', () => {
    const { onStandings, onDriver, onTeam } = setup(complete);
    const panel = within(screen.getByRole('region', { name: 'Season summary' }));

    expect(panel.queryByText('2nd · 36 pts')).not.toBeNull();
    expect(panel.queryByText('1 win · 3 poles · 2 podiums')).not.toBeNull();
    expect(panel.queryByText('Until 2029')).not.toBeNull();
    expect(panel.queryByText('With Alpha')).not.toBeNull();
    fireEvent.click(panel.getByRole('button', { name: 'Dora' }));
    fireEvent.click(panel.getByRole('button', { name: 'Echo' }));
    fireEvent.click(panel.getByRole('button', { name: 'Final standings' }));

    expect(onDriver).toHaveBeenCalledExactlyOnceWith('dora');
    expect(onTeam).toHaveBeenCalledExactlyOnceWith('echo');
    expect(onStandings).toHaveBeenCalledOnce();
  });

  it("leaves out the player's season and contract without a seat", () => {
    setup(complete, false, true, { teamName: null, retiredAfter: null });

    expect(screen.queryByText('Your season')).toBeNull();
    expect(screen.queryByText('Your contract')).toBeNull();
    expect(screen.queryByText("Drivers' champion")).not.toBeNull();
  });

  it('reports no contract once the player has retired after this season', () => {
    setup(complete, false, true, { teamName: 'Alpha', retiredAfter: 2027 });

    expect(screen.queryByText('Your season')).not.toBeNull();
    expect(screen.queryByText('Your contract')).toBeNull();
  });

  it('shows no summary while the season is running', () => {
    setup();

    expect(screen.queryByRole('region', { name: 'Season summary' })).toBeNull();
  });
});
