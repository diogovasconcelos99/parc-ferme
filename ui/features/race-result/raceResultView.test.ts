import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compoundsUsed,
  driverStandings,
  pendingPenaltyInSeconds,
  stintsOf,
  strategyOfCode,
  type Strategy,
} from '../../../engine';
import { namesOf } from '../../shared/names';
import {
  ana,
  bea,
  carl,
  dan,
  fakeCareer,
  fakeNames,
  fakeRace,
  fakeSeason,
  pastSeason,
} from '../../testing/fakeCareer';
import { raceResultView } from './raceResultView';

vi.mock('../../../engine');
vi.mock('../../shared/names');

beforeEach(() => {
  vi.mocked(namesOf).mockReturnValue(fakeNames);
  vi.mocked(pendingPenaltyInSeconds).mockReturnValue(0);
  vi.mocked(driverStandings).mockReturnValue([
    { id: 'bea', position: 3, points: 12, finishes: [] },
  ]);
});

describe('raceResultView', () => {
  const career = fakeCareer();

  it('describes a round run this season: finishers with points, then retirements', () => {
    expect(raceResultView(career, 2)).toEqual({
      year: 2027,
      circuitName: 'Circuit south',
      country: 'Country south',
      round: 2,
      rounds: 3,
      rows: [
        {
          position: 1,
          disqualified: false,
          grid: 1,
          placesGained: 0,
          driverId: 'carl',
          driverName: 'Driver carl',
          teamId: 'beta',
          teamName: 'Team beta',
          points: 10,
          isPlayer: false,
          noQualifyingTime: false,
          stints: [],
          retirementCause: null,
          gap: '-',
          gapTitle: null,
          penaltyInSeconds: 0,
        },
        {
          position: 2,
          disqualified: false,
          grid: 4,
          placesGained: 2,
          driverId: 'ana',
          driverName: 'Driver ana',
          teamId: 'alpha',
          teamName: 'Team alpha',
          points: 6,
          isPlayer: false,
          noQualifyingTime: false,
          stints: [],
          retirementCause: null,
          gap: '-',
          gapTitle: null,
          penaltyInSeconds: 0,
        },
        {
          position: null,
          disqualified: false,
          grid: 3,
          placesGained: null,
          driverId: 'bea',
          driverName: 'Driver bea',
          teamId: 'alpha',
          teamName: 'Team alpha',
          points: 0,
          isPlayer: true,
          noQualifyingTime: false,
          stints: [],
          retirementCause: null,
          gap: '-',
          gapTitle: null,
          penaltyInSeconds: 0,
        },
        {
          position: null,
          disqualified: false,
          grid: 2,
          placesGained: null,
          driverId: 'dan',
          driverName: 'Driver dan',
          teamId: 'beta',
          teamName: 'Team beta',
          points: 0,
          isPlayer: false,
          noQualifyingTime: false,
          stints: [],
          retirementCause: null,
          gap: '-',
          gapTitle: null,
          penaltyInSeconds: 0,
        },
      ],
      story: {
        headline: 'You did not finish',
        result: { value: 'DNF', detail: 'Mechanical failure' },
        points: { value: '0', detail: '12 this season' },
        teammate: { value: 'Behind', detail: 'Driver ana finished P2' },
        stints: [],
      },
      fastestLap: null,
      safetyCarLaps: null,
      redFlagLine: null,
    });
  });

  it.each([
    { stays: [], shown: null },
    { stays: [[8, 11]], shown: '8–11' },
    {
      stays: [
        [1, 3],
        [8, 11],
        [40, 44],
      ],
      shown: '1–3, 8–11 and 40–44',
    },
  ])('lists the laps the safety car was out: $shown', ({ stays, shown }) => {
    const race = {
      ...fakeRace('north', [bea], [bea]),
      details: {
        strategyCodes: ['S'],
        retiredOnLaps: [],
        retirementCauses: [],
        lapsDown: [0],
        gapsToLeaderInSeconds: [0],
        fastestLap: null,
        redFlags: [],
        safetyCars: stays.map(([calledOnLap = 0, lastLap = 0]) => ({ calledOnLap, lastLap })),
        penalties: [],
        wetRace: false,
      },
    };

    expect(raceResultView({ ...career, season: fakeSeason(2027, [race]) }, 1)?.safetyCarLaps).toBe(
      shown,
    );
  });

  it('lists the laps red flags stopped the race after, and marks the sets fitted then', () => {
    const resultWith = (stoppedAfterLaps: readonly number[]) => {
      const race = {
        ...fakeRace('north', [bea], [bea]),
        details: {
          strategyCodes: ['S'],
          retiredOnLaps: [],
          retirementCauses: [],
          lapsDown: [0],
          gapsToLeaderInSeconds: [0],
          fastestLap: null,
          redFlags: stoppedAfterLaps.map((lap) => ({ calledOnLap: 1, stoppedAfterLap: lap })),
          safetyCars: [],
          penalties: [],
          wetRace: false,
        },
      };
      return raceResultView({ ...career, season: fakeSeason(2027, [race]) }, 1);
    };
    vi.mocked(strategyOfCode).mockReturnValue({
      startingCompound: 'soft',
      stops: [
        { lap: 9, compound: 'hard' },
        { lap: 28, compound: 'medium', duringSuspension: true },
      ],
    });
    vi.mocked(stintsOf).mockReturnValue([
      { compound: 'soft', laps: 9 },
      { compound: 'hard', laps: 19 },
      { compound: 'medium', laps: 30 },
    ]);

    expect(resultWith([])?.redFlagLine).toBeNull();
    expect(resultWith([9, 28, 40])?.redFlagLine).toBe('Red flags: laps 9, 28 and 40');
    const oneRedFlag = resultWith([28]);
    expect(oneRedFlag?.redFlagLine).toBe('Red flag: lap 28');
    expect(oneRedFlag?.rows[0]?.stints).toEqual([
      { compound: 'soft', laps: 9 },
      { compound: 'hard', laps: 19 },
      { compound: 'medium', laps: 30, fittedInSuspension: true },
    ]);
  });

  it("gives the race's fastest lap, with who set it", () => {
    const race = {
      ...fakeRace('north', [carl, bea], [carl, bea]),
      details: {
        strategyCodes: ['S', 'S'],
        retiredOnLaps: [],
        retirementCauses: [],
        lapsDown: [0, 0],
        gapsToLeaderInSeconds: [0, 1],
        fastestLap: { driverId: 'bea', lap: 33, lapTimeInSeconds: 82.096 },
        redFlags: [],
        safetyCars: [],
        penalties: [],
        wetRace: false,
      },
    };
    const withFastestLap = { ...career, season: fakeSeason(2027, [race]) };

    expect(raceResultView(withFastestLap, 1)?.fastestLap).toEqual({
      driverId: 'bea',
      driverName: 'Driver bea',
      isPlayer: true,
      lapTime: '1:22.096',
      lap: 33,
    });
  });

  it('shows the laps a lapped car is down for its gap, and the laps it ran', () => {
    const race = {
      ...fakeRace('north', [carl, ana, bea, dan], [carl, ana, bea, dan]),
      details: {
        strategyCodes: ['S', 'S', 'S', 'S'],
        retiredOnLaps: [],
        retirementCauses: [],
        lapsDown: [0, 0, 1, 2],
        gapsToLeaderInSeconds: [0, 62.349, 0, 0],
        fastestLap: null,
        redFlags: [],
        safetyCars: [],
        penalties: [],
        wetRace: false,
      },
    };
    vi.mocked(strategyOfCode).mockReturnValue({ startingCompound: 'soft', stops: [] });
    vi.mocked(stintsOf).mockClear();

    const view = raceResultView({ ...career, season: fakeSeason(2027, [race]) }, 1);

    expect(view?.rows.slice(1).map(({ gap }) => gap)).toEqual(['+1:02.349', '+1 lap', '+2 laps']);
    expect(view?.story?.result).toEqual({ value: 'P3', detail: '+1 lap behind the winner' });
    const [winnersLaps = 0, ...lapsRun] = vi.mocked(stintsOf).mock.calls.map(([, laps]) => laps);
    expect(lapsRun.map((laps) => winnersLaps - laps)).toEqual([0, 1, 2]);
  });

  it('has the penalties added at the flag for classified cars, and where the player was before', () => {
    const penalties = ['bea', 'dan'].map((driverId) => ({
      driverId,
      givenOnLap: 3,
      sizeInSeconds: 5,
      servedOnLap: null,
    }));
    const race = {
      ...fakeRace('north', [carl, ana, bea, dan], [carl, ana, bea], [dan]),
      details: {
        strategyCodes: ['S', 'S', 'S', 'S'],
        retiredOnLaps: [4],
        retirementCauses: ['mechanical' as const],
        lapsDown: [0, 0, 0],
        gapsToLeaderInSeconds: [0, 1, 4],
        fastestLap: null,
        redFlags: [],
        safetyCars: [],
        penalties,
        wetRace: false,
      },
    };
    vi.mocked(pendingPenaltyInSeconds).mockImplementation((_penalties, driverId) =>
      ['bea', 'dan'].includes(driverId) ? 5 : 0,
    );

    const view = raceResultView({ ...career, season: fakeSeason(2027, [race]) }, 1);

    expect(view?.rows.map((row) => [row.driverId, row.penaltyInSeconds])).toEqual([
      ['carl', 0],
      ['ana', 0],
      ['bea', 5],
      ['dan', 0],
    ]);
    expect(pendingPenaltyInSeconds).toHaveBeenCalledWith(penalties, 'bea');
    /* Bea crossed the line a second before Carl. */
    expect(view?.story?.result).toEqual({ value: 'P3', detail: 'P1 before the 5 s penalty' });
  });

  it("counts the player's season points up to that round only", () => {
    raceResultView(career, 1);

    const [season] = vi.mocked(driverStandings).mock.lastCall ?? [];
    expect(season?.results).toEqual(career.season.results.slice(0, 1));
  });

  it('dates the points of a past season, and tells no story without the player', () => {
    expect(raceResultView(career, 3, pastSeason)?.story?.points.detail).toBe('12 in 2026');
    const spectator = { ...career, playerDriverId: 'nobody' };
    expect(raceResultView(spectator, 1)?.story).toBeNull();
  });

  it('marks the cars that set no time in qualifying, and only those', () => {
    const race = {
      ...fakeRace('north', [carl, dan, bea, ana], [carl, ana, dan, bea]),
      qualifyingFailures: [bea, ana],
    };
    const season = fakeSeason(2027, [race]);

    const rows = raceResultView(fakeCareer({ season }), 1)?.rows ?? [];

    expect(rows.map((row) => [row.driverId, row.noQualifyingTime])).toEqual([
      ['carl', false],
      ['ana', true],
      ['dan', false],
      ['bea', true],
    ]);
  });

  it('counts places lost as negative', () => {
    const bea = raceResultView(career, 1)?.rows.find((row) => row.driverId === 'bea');

    expect(bea).toMatchObject({ position: 2, grid: 1, placesGained: -1 });
  });

  it('is null for a round not run yet, or out of range', () => {
    expect(raceResultView(career, 3)).toBeNull();
    expect(raceResultView(career, 0)).toBeNull();
  });

  it('describes a round of a past season, with its year, named from that season', () => {
    const view = raceResultView(career, 3, pastSeason);

    expect(view).toMatchObject({ year: 2026, round: 3, circuitName: 'Circuit east' });
    expect(view?.rows.map((row) => row.driverId)).toEqual(['bea', 'ana', 'carl', 'dan']);
    expect(namesOf).toHaveBeenCalledWith({ world: career.world, season: pastSeason });
  });

  describe('with the details of the race', () => {
    /* At the south circuit, 52 laps: Carl wins from Ana, then Bea breaks down on lap 30, Dan on 4. */
    const race = {
      ...fakeRace('south', [carl, dan, bea, ana], [carl, ana], [bea, dan]),
      details: {
        strategyCodes: ['carl-code', 'ana-code', 'bea-code', 'dan-code'],
        retiredOnLaps: [30, 4],
        retirementCauses: ['mechanical' as const, 'crash' as const],
        lapsDown: [0, 0],
        gapsToLeaderInSeconds: [0, 62.349],
        fastestLap: null,
        redFlags: [],
        safetyCars: [],
        penalties: [],
        wetRace: false,
      },
    };
    const rowsOf = () =>
      raceResultView(fakeCareer({ season: fakeSeason(2027, [race]) }), 1)?.rows ?? [];
    /* A stand-in strategy for each code, so the test can follow it into `stintsOf`. */
    const strategyOf = (code: string) => ({ code, stops: [] }) as unknown as Strategy;

    beforeEach(() => {
      vi.mocked(strategyOfCode).mockImplementation(strategyOf);
      vi.mocked(stintsOf).mockImplementation((_, lapsCompleted) => [
        { compound: 'soft', laps: 1 },
        { compound: 'hard', laps: lapsCompleted - 1 },
      ]);
    });

    it("writes each car's stints from its own strategy code, up to the laps it completed", () => {
      const rows = rowsOf();

      expect(
        rows.map((row) => [
          row.driverId,
          row.stints.map(({ compound, laps }) => `${compound} ${laps}`),
        ]),
      ).toEqual([
        ['carl', ['soft 1', 'hard 51']],
        ['ana', ['soft 1', 'hard 51']],
        ['bea', ['soft 1', 'hard 28']],
        ['dan', ['soft 1', 'hard 2']],
      ]);
      expect(vi.mocked(stintsOf).mock.calls).toEqual([
        [strategyOf('carl-code'), 52],
        [strategyOf('ana-code'), 52],
        [strategyOf('bea-code'), 29],
        [strategyOf('dan-code'), 3],
      ]);
    });

    describe('with a car disqualified', () => {
      /* Ana takes the flag second but against the pit rules: Bea and Dan broke down, as above. */
      const withDisqualified = {
        ...race,
        classified: [carl],
        disqualified: [ana],
        details: {
          ...race.details,
          strategyCodes: ['carl-code', 'bea-code', 'dan-code', 'ana-code'],
          lapsDown: [0],
          gapsToLeaderInSeconds: [0],
          fastestLap: null,
          redFlags: [],
          safetyCars: [],
          penalties: [],
          wetRace: false,
        },
      };
      const world = {
        ...fakeCareer().world,
        balance: { ...fakeCareer().world.balance, pitRules: { minimumDryCompounds: 2 } },
      };
      const disqualifiedRows = () =>
        raceResultView(fakeCareer({ world, season: fakeSeason(2027, [withDisqualified]) }), 1)
          ?.rows ?? [];

      beforeEach(() => {
        vi.mocked(compoundsUsed).mockReturnValue(['medium']);
      });

      it('lists it after the retired cars as DSQ, with no position or points, and the cars behind moved up', () => {
        const rows = disqualifiedRows();

        expect(
          rows.map((row) => [row.driverId, row.position, row.disqualified, row.points]),
        ).toEqual([
          ['carl', 1, false, 10],
          ['bea', null, false, 0],
          ['dan', null, false, 0],
          ['ana', null, true, 0],
        ]);
      });

      it('races it the whole distance on its own strategy, its Gap cell saying why it was disqualified', () => {
        const ana = disqualifiedRows().find((row) => row.driverId === 'ana');

        expect(ana).toMatchObject({
          stints: [
            { compound: 'soft', laps: 1 },
            { compound: 'hard', laps: 51 },
          ],
          gap: 'Pit rules',
          gapTitle: 'Disqualified: raced on 1 compound, fewer than the 2 the pit rules require.',
        });
        expect(vi.mocked(stintsOf)).toHaveBeenCalledWith(strategyOf('ana-code'), 52);
        expect(disqualifiedRows().filter((row) => row.gapTitle !== null)).toHaveLength(1);
      });
    });

    it('gives the race distance for the winner, gaps for the finishers and why cars retired', () => {
      expect(rowsOf().map((row) => [row.driverId, row.gap])).toEqual([
        ['carl', '52 laps'],
        ['ana', '+1:02.349'],
        ['bea', 'Mechanical · lap 30'],
        ['dan', 'Crash · lap 4'],
      ]);
    });
  });
});
