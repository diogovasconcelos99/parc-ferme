/**
 * Usage: npm run simulate -- [--seasons 100] [--seed 1]
 *   [--career [--runs 20] | --race-outcomes | --strategy-metrics]
 *
 * By default every season is an independent run of the seed year, reported as a drivers' table and
 * a constructors' table, averaged per season, with how the seasons play out (see seasonMetrics.ts). With --career, one career is
 * played for that many seasons in a row and reported season by season: driver race pace, driver
 * qualifying pace, car ratings, reliability, the grid, retirements and rookies. Every season gets a column, and
 * seasons under new regulations are highlighted. With --runs as well, that many careers are played
 * from consecutive seeds and only their retirements, rookies and grid are summed up. With
 * --race-outcomes, the outcomes of the races of that many independent seasons are counted, the dry
 * and the wet ones apart (see raceOutcomes.ts). With --strategy-metrics, every classified car of the races of that many
 * independent seasons (20 unless --seasons says otherwise) is raced again on each strategy option,
 * and the stops the AI raced at each circuit are counted (see strategyMetrics.ts). It is then raced
 * again with each policy of pit calls (see callMetrics.ts). It never rains in these.
 */
import { parseArgs, styleText } from 'node:util';
import { byId, loadSeedWorld, type World } from '../engine';
import {
  decimal as formatDecimal,
  NO_VALUE,
  percent as formatPercent,
  signed,
} from '../ui/shared/format';
import { nameOf } from '../ui/shared/names';
import {
  STAR_RACE_PACE,
  summariseCareer,
  summariseCareers,
  type CareerSigning,
  type CareerSummary,
} from './career';
import { callMetrics } from './callMetrics';
import { seasonMetrics, seasonShape, type SeasonShape } from './seasonMetrics';
import { raceOutcomes, type RaceOutcomes } from './raceOutcomes';
import { BALANCE_TARGET, summarise } from './stats';
import {
  strategyMetrics,
  totalStops,
  type StopCounts,
  type StrategyGains,
} from './strategyMetrics';
import { renderTable, type Table } from './table';
import {
  callTargetChecks,
  raceTargetChecks,
  seasonTargetChecks,
  targetsTable,
  wetRaceTargetChecks,
} from './targets';

const { values } = parseArgs({
  options: {
    seasons: { type: 'string' },
    seed: { type: 'string', default: '1' },
    career: { type: 'boolean', default: false },
    runs: { type: 'string' },
    'race-outcomes': { type: 'boolean', default: false },
    'strategy-metrics': { type: 'boolean', default: false },
  },
});
/* Strategy metrics race every car on every option, so they default to fewer seasons. */
const seasons = Number(values.seasons ?? (values['strategy-metrics'] ? 20 : 100));
const seed = Number(values.seed);
if (!Number.isInteger(seasons) || seasons < 1 || !Number.isInteger(seed) || seed < 0) {
  throw new RangeError('--seasons must be a positive integer and --seed a non-negative integer');
}

/** Marks a season raced under new regulations, so it shows even without colour. */
const REGULATION_MARK = '★';

/**
 * Regulation seasons in yellow. `styleText` leaves the text plain when the output is not a
 * terminal or NO_COLOR is set, so a report piped to a file has no colour codes.
 */
const highlightRegulations = (text: string) =>
  styleText('yellow', text, { stream: process.stdout });

const yearLabel = (season: { year: number; regulationYear: boolean }) =>
  season.regulationYear ? `${season.year} ${REGULATION_MARK}` : String(season.year);

const printTable = (title: string, table: Table) => {
  console.log(`\n${title}:`);
  console.log(renderTable(table, highlightRegulations));
};

/*
 * A short report can have nothing to average or take a share of, such as no retirements after one
 * season: that shows as no value, not as "NaN".
 */
const decimal = (value: number) => (Number.isFinite(value) ? formatDecimal(value) : NO_VALUE);
const percent = (share: number, decimals = 0) =>
  Number.isFinite(share) ? formatPercent(share, decimals) : NO_VALUE;
const average = (value: number | null) => (value === null ? NO_VALUE : decimal(value));
const placesGained = (value: number | null) => (value === null ? NO_VALUE : signed(value));

/* The results both the drivers' and the constructors' table count. */
const RESULT_COLUMNS = [
  { header: 'Titles', align: 'right' as const },
  { header: 'Avg pts', align: 'right' as const },
  { header: 'Wins', align: 'right' as const },
  { header: 'Poles', align: 'right' as const },
  { header: 'Avg finish', align: 'right' as const },
  { header: 'Places +/-', align: 'right' as const },
];

/* The off-season counts that close both grid tables, of one career and of many. */
const MARKET_COLUMNS = [
  { header: 'Retired', align: 'right' as const },
  { header: 'No seat, retired', align: 'right' as const },
  { header: 'Rookies', align: 'right' as const },
  { header: 'Team changes', align: 'right' as const },
  { header: 'Dropped', align: 'right' as const },
  { header: 'Free agents', align: 'right' as const },
];

function printIndependentSeasons(world: World) {
  const shapes: SeasonShape[] = [];
  const { drivers, teams, poleWinShare, frontRowWinShare, averagePlacesMoved } = summarise(
    world,
    seasons,
    seed,
    (season) => shapes.push(seasonShape(season, world.points)),
  );
  const driverOf = (driverId: string) => byId(world.drivers, driverId);
  const teamOf = (teamId: string) => byId(world.teams, teamId);

  console.log(`\n${seasons} seasons from seed ${seed}`);

  printTable('Drivers', {
    columns: [
      { header: 'Driver' },
      { header: 'Race pace', align: 'right' },
      { header: 'Quali pace', align: 'right' },
      ...RESULT_COLUMNS,
      { header: 'Quali h2h', align: 'right' },
      { header: 'Race h2h', align: 'right' },
    ],
    rows: drivers.map((driverSummary) => {
      const driver = driverOf(driverSummary.id);
      return {
        cells: [
          driver?.name ?? driverSummary.id,
          driver ? decimal(driver.racePace) : NO_VALUE,
          driver ? decimal(driver.qualifyingPace) : NO_VALUE,
          percent(driverSummary.titleShare, 1),
          String(Math.round(driverSummary.avgPoints)),
          decimal(driverSummary.avgWins),
          decimal(driverSummary.avgPoles),
          average(driverSummary.avgFinish),
          placesGained(driverSummary.avgPlacesGained),
          `${decimal(driverSummary.qualifyingAheadOfTeammate)}-${decimal(driverSummary.qualifyingBehindTeammate)}`,
          `${decimal(driverSummary.aheadOfTeammate)}-${decimal(driverSummary.behindTeammate)}`,
        ],
      };
    }),
  });

  printTable('Constructors', {
    columns: [
      { header: 'Team' },
      { header: 'Car', align: 'right' },
      { header: 'Reliability', align: 'right' },
      ...RESULT_COLUMNS,
      { header: 'DNFs', align: 'right' },
    ],
    rows: teams.map((teamSummary) => {
      const team = teamOf(teamSummary.id);
      return {
        cells: [
          team?.name ?? teamSummary.id,
          team ? decimal(team.carRating) : NO_VALUE,
          team ? percent(team.reliability) : NO_VALUE,
          percent(teamSummary.titleShare, 1),
          String(Math.round(teamSummary.avgPoints)),
          decimal(teamSummary.avgWins),
          decimal(teamSummary.avgPoles),
          average(teamSummary.avgFinish),
          placesGained(teamSummary.avgPlacesGained),
          decimal(teamSummary.avgDnfs),
        ],
      };
    }),
  });

  console.log(
    `\nWon from pole: ${percent(poleWinShare, 1)} ` +
      `from the front row: ${percent(frontRowWinShare, 1)}, ` +
      `finishers end ${averagePlacesMoved.toFixed(1)} places from where they started`,
  );

  // Milestone 1 balance target.
  const champions = drivers.filter((driverSummary) => driverSummary.titleShare > 0).length;
  const constructorChampions = teams.filter((teamSummary) => teamSummary.titleShare > 0).length;
  const top = drivers[0]?.titleShare ?? 0;
  const { minChampions, minConstructorChampions, maxTitleShare } = BALANCE_TARGET;
  const met =
    champions >= minChampions &&
    constructorChampions >= minConstructorChampions &&
    top <= maxTitleShare;
  console.log(
    `\nBalance target (${minChampions}+ driver champions, ` +
      `${minConstructorChampions}+ constructor champions, ` +
      `no driver above ${percent(maxTitleShare, 1)}): ` +
      `${met ? 'MET' : 'NOT MET'} ` +
      `(${champions} driver champions, ${constructorChampions} constructor champions, ` +
      `top driver share ${percent(top, 1)})`,
  );

  const shape = seasonMetrics(shapes, world.circuits.length);
  printTable('Seasons', {
    columns: [{ header: 'Measure' }, { header: 'Sim', align: 'right' }],
    rows: [
      ['Race winners a season', decimal(shape.raceWinners)],
      ['Podium finishers a season', decimal(shape.podiumFinishers)],
      ["Drivers' title margin, median points", String(shape.driverTitleMargin)],
      ["Constructors' title margin, median points", String(shape.teamTitleMargin)],
      ["Drivers' title decided, median round", `${shape.decidingRound} of ${shape.rounds}`],
    ].map((cells) => ({ cells })),
  });
}

function printCareer(seedWorld: World) {
  const summary = summariseCareer(seedWorld, seasons, seed);
  const { world } = summary;
  /* Every season gets a column. The first season is where the career starts, never highlighted. */
  const yearColumns = summary.seasons.map((season) => ({
    header: yearLabel(season),
    align: 'right' as const,
    highlight: season.regulationYear,
  }));
  const cellsByYear = (write: (year: number) => string | undefined) =>
    summary.seasons.map((season) => write(season.year) ?? '');

  console.log(`\nOne career of ${seasons} seasons from seed ${seed}`);
  console.log(`${REGULATION_MARK} first season under new regulations`);

  /* Race and qualifying pace share one table layout. */
  const printPaceTable = (title: string, histories: typeof summary.driverRacePaces) =>
    printTable(title, {
      columns: [
        { header: 'Driver' },
        ...yearColumns,
        { header: 'Peak', align: 'right' },
        { header: 'Change', align: 'right' },
      ],
      rows: histories.map((history) => ({
        cells: [
          nameOf(world.drivers, history.driverId),
          ...cellsByYear((year) => {
            const pace = history.paceByYear.get(year);
            const age = history.ageByYear.get(year);
            return pace === undefined ? undefined : `${decimal(pace)} (${age ?? '?'})`;
          }),
          `${decimal(history.peakPace)} (${history.peakYear})`,
          signed(history.lastPace - history.firstPace),
        ],
      })),
    });

  printPaceTable('Driver race pace (age) by season', summary.driverRacePaces);
  printPaceTable('Driver qualifying pace (age) by season', summary.driverQualifyingPaces);

  printTable('Car rating by season', {
    columns: [{ header: 'Team' }, ...yearColumns],
    rows: summary.carRatings.map((car) => ({
      cells: [
        nameOf(world.teams, car.teamId),
        ...cellsByYear((year) => {
          const carRating = car.ratingByYear.get(year);
          return carRating === undefined ? undefined : decimal(carRating);
        }),
      ],
    })),
  });

  printTable('Reliability by season', {
    columns: [{ header: 'Team' }, ...yearColumns],
    rows: summary.carRatings.map((car) => ({
      cells: [
        nameOf(world.teams, car.teamId),
        ...cellsByYear((year) => {
          const reliability = car.reliabilityByYear.get(year);
          return reliability === undefined ? undefined : percent(reliability);
        }),
      ],
    })),
  });

  printTable('Grid by season', {
    columns: [
      { header: 'Year' },
      { header: 'Avg race pace', align: 'right' },
      { header: 'Avg age', align: 'right' },
      { header: 'Race pace spread', align: 'right' },
      { header: 'Best driver' },
      { header: 'Avg quali pace', align: 'right' },
      { header: 'Best qualifier' },
      { header: 'Champion' },
      { header: 'Constructors' },
      ...MARKET_COLUMNS,
    ],
    rows: summary.seasons.map((season) => ({
      highlight: season.regulationYear,
      cells: [
        yearLabel(season),
        decimal(season.averageRacePace),
        decimal(season.averageAge),
        decimal(season.racePaceSpread),
        `${nameOf(world.drivers, season.bestDriverId)} ${decimal(season.bestDriverRacePace)}`,
        decimal(season.averageQualifyingPace),
        `${nameOf(world.drivers, season.bestQualifierId)} ${decimal(season.bestQualifierPace)}`,
        `${nameOf(world.drivers, season.driverChampionId)} (${nameOf(world.teams, season.driverChampionTeamId)})`,
        nameOf(world.teams, season.constructorChampionId),
        String(season.retirements),
        String(season.seatlessRetirements),
        String(season.rookies),
        String(season.teamChanges),
        String(season.dropped),
        String(season.freeAgents),
      ],
    })),
  });

  printMarket(summary);

  printTable('Retirements', {
    columns: [
      { header: 'After' },
      { header: 'Why' },
      { header: 'Driver' },
      { header: 'Age', align: 'right' },
      { header: 'Race pace', align: 'right' },
      { header: 'Overall vs grid', align: 'right' },
    ],
    rows: summary.retirements.map((retirement) => ({
      cells: [
        String(retirement.lastSeason),
        retirement.withoutSeat
          ? `no seat in ${retirement.seasonsOut + 1} winters`
          : retiredByChoice(retirement.seasonsOut),
        nameOf(world.drivers, retirement.driverId),
        String(retirement.age),
        decimal(retirement.racePace),
        signed(retirement.overallPaceAboveAverage),
      ],
    })),
  });

  printTable('Rookies', {
    columns: [
      { header: 'Debut' },
      { header: 'Driver' },
      { header: 'Nationality' },
      { header: 'Age', align: 'right' },
      { header: 'Race pace', align: 'right' },
      { header: 'Quali pace', align: 'right' },
      { header: 'Peak race pace (age)', align: 'right' },
    ],
    rows: summary.rookies.map((rookie) => ({
      cells: [
        String(rookie.debutYear),
        nameOf(world.drivers, rookie.driverId),
        rookie.nationality,
        String(rookie.age),
        decimal(rookie.racePace),
        decimal(rookie.qualifyingPace),
        `${decimal(rookie.peakRacePace)} (${rookie.peakAge})`,
      ],
    })),
  });

  const titles = summary.driverTitles
    .map(({ id, titles: count }) => `${nameOf(world.drivers, id)} ${count}`)
    .join(', ');
  console.log(`\nDrivers titles: ${titles}`);
}

/** "1 season" or "2 seasons". */
function seasonsLabel(count: number) {
  return count === 1 ? '1 season' : `${count} seasons`;
}

/** Why a driver retired by choice: straight after racing, or after sitting seasons out. */
function retiredByChoice(seasonsOut: number) {
  return seasonsOut === 0 ? 'chose to' : `chose to, ${seasonsLabel(seasonsOut)} out`;
}

/**
 * Every winter's moves: retirements by choice, rookies, team changes, returns, renewals and seats
 * lost.
 */
function printMarket(summary: CareerSummary) {
  const { world } = summary;
  const driver = (id: string) => nameOf(world.drivers, id);
  const team = (id: string | undefined) => (id === undefined ? '?' : nameOf(world.teams, id));
  console.log('\nDriver market by winter (contract length in seasons)');
  for (const season of summary.seasons.slice(1)) {
    const signed = summary.signings.filter((signing) => signing.year === season.year);
    const describe = (kind: CareerSigning['kind'], write: (signing: CareerSigning) => string) =>
      signed.filter((signing) => signing.kind === kind).map(write);
    const lines = [
      [
        'Retired',
        summary.retirements
          .filter((row) => row.offSeasonBefore === season.year && !row.withoutSeat)
          .map((row) =>
            row.seasonsOut === 0
              ? `${driver(row.driverId)} (${row.age})`
              : `${driver(row.driverId)} (${row.age}, after ${seasonsLabel(row.seasonsOut)} out)`,
          ),
      ],
      [
        'Rookies',
        describe('rookie', (move) =>
          `${driver(move.driverId)} (${move.age}) ${team(move.teamId)} ${move.years}`),
      ],
      [
        'Moves',
        describe('move', (move) =>
          `${driver(move.driverId)} ${team(move.fromTeamId)} → ${team(move.teamId)} ${move.years}`),
      ],
      [
        'Returns',
        describe('return', (move) =>
          `${driver(move.driverId)} → ${team(move.teamId)} ${move.years}`),
      ],
      ['Renewed', describe('renewal', (move) => `${driver(move.driverId)} ${move.years}`)],
      [
        'Lost seat',
        summary.seatLosses
          .filter((loss) => loss.year === season.year)
          .map((loss) => `${driver(loss.driverId)} (${team(loss.fromTeamId)})`),
      ],
    ] as const;
    console.log(`\n${yearLabel(season)}`);
    for (const [label, items] of lines) {
      if (items.length > 0) console.log(`  ${label}: ${items.join(', ')}`);
    }
  }
}

function printCareers(seedWorld: World, runs: number) {
  const seeds = Array.from({ length: runs }, (_, index) => seed + index);
  const summary = summariseCareers(seedWorld, seasons, seeds);
  console.log(`\n${runs} careers of ${seasons} seasons from seeds ${seed} to ${seed + runs - 1}`);

  const total = (counts: ReadonlyMap<number, number>) =>
    [...counts.values()].reduce((a, b) => a + b, 0);
  const histogram = (counts: ReadonlyMap<number, number>) => {
    const drivers = total(counts);
    return {
      columns: [
        { header: 'Age' },
        { header: 'Drivers', align: 'right' as const },
        { header: 'Share', align: 'right' as const },
      ],
      rows: [...counts].map(([age, count]) => ({
        cells: [String(age), String(count), percent(count / drivers, 1)],
      })),
    };
  };
  const allRetirements = total(summary.retirementsByAge);
  printTable(
    `Retirements by age raced last (average ${decimal(summary.averageRetirementAge)}, ` +
      `by choice ${decimal(summary.averageChosenRetirementAge)})`,
    {
      columns: [
        { header: 'Age' },
        { header: 'By choice', align: 'right' },
        { header: 'No seat', align: 'right' },
        { header: 'Share', align: 'right' },
      ],
      rows: [...summary.retirementsByAge].map(([age, count]) => {
        const withoutSeat = summary.seatlessRetirementsByAge.get(age) ?? 0;
        return {
          cells: [
            String(age),
            String(count - withoutSeat),
            String(withoutSeat),
            percent(count / allRetirements, 1),
          ],
        };
      }),
    },
  );
  printTable('Rookies by arrival age', histogram(summary.rookiesByAge));

  const allContracts = total(summary.contractsByYears);
  printTable('Contract lengths', {
    columns: [
      { header: 'Seasons' },
      { header: 'Contracts', align: 'right' },
      { header: 'Share', align: 'right' },
    ],
    rows: [...summary.contractsByYears].map(([years, count]) => ({
      cells: [String(years), String(count), percent(count / allContracts, 1)],
    })),
  });
  const allSeats = total(summary.seatsByContractYears);
  printTable('Seats by the length of the contract they race on, each season', {
    columns: [
      { header: 'Seasons' },
      { header: 'Seats', align: 'right' },
      { header: 'Share', align: 'right' },
    ],
    rows: [...summary.seatsByContractYears].map(([years, count]) => ({
      cells: [String(years), String(count), percent(count / allSeats, 1)],
    })),
  });
  const allMoves = summary.movesByCarRatingGain.reduce((sum, range) => sum + range.moves, 0);
  printTable('Moves between teams by car rating gain', {
    columns: [
      { header: 'New car vs old' },
      { header: 'Moves', align: 'right' },
      { header: 'Share', align: 'right' },
    ],
    rows: summary.movesByCarRatingGain.map((range) => ({
      cells: [
        range.lowest === undefined
          ? 'worse'
          : range.highest === undefined
            ? `+${range.lowest} or more`
            : `+${range.lowest} to +${range.highest}`,
        String(range.moves),
        percent(range.moves / allMoves, 1),
      ],
    })),
  });
  printTable('Contract lengths by age on signing', {
    columns: [
      { header: 'Age' },
      { header: 'Contracts', align: 'right' },
      { header: 'Avg seasons', align: 'right' },
      { header: '1 season', align: 'right' },
    ],
    rows: summary.contractsByAge.map((range) => ({
      cells: [
        range.oldestAge === undefined
          ? `${range.youngestAge}+`
          : `${range.youngestAge}-${range.oldestAge}`,
        String(range.signings),
        decimal(range.averageYears),
        percent(range.oneYearShare, 0),
      ],
    })),
  });

  printTable(`Rookies reaching ${STAR_RACE_PACE}+ race pace, by debut decade, per career`, {
    columns: [
      { header: 'Debuts' },
      { header: 'Rookies', align: 'right' },
      { header: `${STAR_RACE_PACE}+`, align: 'right' },
      { header: 'Fewest', align: 'right' },
      { header: 'Most', align: 'right' },
    ],
    rows: summary.starYears.map((starYear) => ({
      cells: [
        `${starYear.firstYear}-${starYear.lastYear}`,
        decimal(starYear.rookiesPerCareer),
        decimal(starYear.starsPerCareer),
        String(starYear.fewestStars),
        String(starYear.mostStars),
      ],
    })),
  });

  printTable('Grid by season, averaged over the careers', {
    columns: [
      { header: 'Year' },
      { header: 'Avg race pace', align: 'right' },
      { header: 'Avg age', align: 'right' },
      ...MARKET_COLUMNS,
    ],
    rows: summary.grid.map((gridRow) => ({
      cells: [
        String(gridRow.year),
        decimal(gridRow.averageRacePace),
        decimal(gridRow.averageAge),
        decimal(gridRow.retirements),
        decimal(gridRow.seatlessRetirements),
        decimal(gridRow.rookies),
        decimal(gridRow.teamChanges),
        decimal(gridRow.dropped),
        decimal(gridRow.freeAgents),
      ],
    })),
  });
}

function printRaceOutcomes(world: World) {
  const { dry, wet } = raceOutcomes(world, seasons, seed);
  const columns = [
    { header: 'Dry races', outcomes: dry },
    { header: 'Wet races', outcomes: wet },
  ].flatMap(({ header, outcomes }) =>
    outcomes ? [{ header, rows: raceOutcomeRows(world, outcomes) }] : [],
  );
  const races = (dry?.races ?? 0) + (wet?.races ?? 0);
  console.log(
    `\n${races} races of ${seasons} seasons from seed ${seed}, raced with the race state`,
  );
  printTable('Race outcomes', {
    columns: [
      { header: 'Measure' },
      ...columns.map(({ header }) => ({ header, align: 'right' as const })),
    ],
    rows: (columns[0]?.rows ?? []).map(([measure], index) => ({
      cells: [measure, ...columns.map(({ rows }) => rows[index]?.[1] ?? NO_VALUE)],
    })),
  });
  if (dry) printTable('Race targets, dry races', targetsTable(raceTargetChecks(dry)));
  if (wet) printTable('Race targets, wet races', targetsTable(wetRaceTargetChecks(wet)));
  printTable('Season targets, all races', targetsTable(seasonTargetChecks({ dry, wet })));
}

/* The outcomes of dry or of wet races, each as its name and its value. */
function raceOutcomeRows(
  world: World,
  outcomes: RaceOutcomes,
): readonly (readonly [string, string])[] {
  const { penalties, weather } = outcomes;
  const { retiringContactPenaltyInSeconds } = world.balance.penalties;
  return [
    ['Races', String(outcomes.races)],
    ['Races a season', weather.racesPerSeason.toFixed(2)],
    [
      'Wet at the start / throughout',
      [weather.wetStartShare, weather.wetThroughoutShare]
        .map((share) => percent(share, 1))
        .join(' / '),
    ],
    [
      'Car laps on tyres too dry / too wet',
      [weather.tooDryTyresShare, weather.tooWetTyresShare]
        .map((share) => percent(share, 1))
        .join(' / '),
    ],
    ['Stops a car', weather.stopsPerCar.toFixed(2)],
    ['Cars disqualified a race', weather.disqualifiedPerRace.toFixed(2)],
    ['Won from pole', percent(outcomes.poleWinShare, 1)],
    ['Won from the front row', percent(outcomes.frontRowWinShare, 1)],
    ['Won by the fastest car', percent(outcomes.fastestCarWinShare, 1)],
    ['Places moved per finisher', outcomes.averagePlacesMoved.toFixed(2)],
    ['Starters not classified', percent(outcomes.notClassifiedShare, 1)],
    ['Contacts a race', outcomes.contactsPerRace.toFixed(2)],
    ['Cars retired by contact a race', outcomes.crashRetirementsPerRace.toFixed(2)],
    ['Cars carrying on from contact a race', outcomes.damagePerRace.carsCarryingOn.toFixed(2)],
    ['Cars damaged a race', outcomes.damagePerRace.carsDamaged.toFixed(2)],
    [
      'Floor / front wing / blown tyre among them',
      [
        outcomes.damagePerRace.permanent,
        outcomes.damagePerRace.frontWing,
        outcomes.damagePerRace.blownTyre,
      ]
        .map((cars) => cars.toFixed(2))
        .join(' / '),
    ],
    [
      'Unplanned stops on the lap of the hit a race',
      outcomes.damagePerRace.unplannedStops.toFixed(2),
    ],
    ['New front wings a race', outcomes.damagePerRace.newFrontWings.toFixed(2)],
    ['Penalties a race', penalties.perRace.toFixed(2)],
    ['Penalties a season per driver', penalties.perDriverSeason.toFixed(2)],
    [
      `${retiringContactPenaltyInSeconds} s ones among them`,
      penalties.shares === null ? NO_VALUE : percent(penalties.shares.forRetiringContact, 1),
    ],
    [
      'Penalties served racing / with a safety car out',
      penalties.shares === null
        ? NO_VALUE
        : [penalties.shares.servedRacing, penalties.shares.servedWithSafetyCar]
            .map((share) => percent(share, 1))
            .join(' / '),
    ],
    [
      'Penalties added at the flag / never counted',
      penalties.shares === null
        ? NO_VALUE
        : [penalties.shares.addedAtFlag, penalties.shares.neverCounted]
            .map((share) => percent(share, 1))
            .join(' / '),
    ],
    [
      'Races where they change the order / podium / winner',
      [penalties.orderChangeShare, penalties.podiumChangeShare, penalties.winnerChangeShare]
        .map((share) => percent(share, 1))
        .join(' / '),
    ],
    ['Driver errors a race', outcomes.driverErrorsPerRace.toFixed(2)],
    ['Wide moments among them', outcomes.wideMomentsPerRace.toFixed(2)],
    ['Cars retired by driver errors a race', outcomes.errorRetirementsPerRace.toFixed(2)],
    ['Safety cars a race', outcomes.safetyCarsPerRace.toFixed(2)],
    ['Races with a safety car', percent(outcomes.safetyCarRaceShare, 1)],
    [
      'Cars that stop under a safety car',
      outcomes.safetyCarStopShare === null ? NO_VALUE : percent(outcomes.safetyCarStopShare, 1),
    ],
    ['Red flags a race', outcomes.redFlagsPerRace.toFixed(2)],
    ['Races with a red flag', percent(outcomes.redFlagRaceShare, 1)],
    ['Overtakes a race, from lap 2', decimal(outcomes.overtakesPerRace)],
    ['Net swaps a race, from lap 2', decimal(outcomes.netOvertakesPerRace)],
    ['Net swaps a race, lap 1 included', decimal(outcomes.netOvertakesPerRaceWithLapOne)],
    ['Unwanted swaps, of all passes', percent(outcomes.unwantedSwapShare, 1)],
    ...outcomes.retakesByPace.map(({ paceBand, chances, retakeShare }): [string, string] => [
      `Retaken when quicker by ${paceBand}`,
      `${percent(retakeShare, 1)} of ${chances}`,
    ]),
    ['Car laps held up', percent(outcomes.heldUpShare, 1)],
    ['Lead changes a race, from lap 2', outcomes.leadChangesPerRace.toFixed(2)],
    ['Winning margin, median seconds', decimal(outcomes.winningMarginInSeconds)],
    ['Gap to 10th, median seconds', decimal(outcomes.gapToTenthInSeconds)],
    [
      'Winners on 1, 2, 3+ stops',
      [
        outcomes.winnersByStops.one,
        outcomes.winnersByStops.two,
        outcomes.winnersByStops.threeOrMore,
      ]
        .map((wins) => percent(wins / outcomes.races))
        .join(' / '),
    ],
    ...outcomes.undercuts.map((undercut): [string, string] => [
      `AI undercuts ${undercut.gapBand} behind: success`,
      `${percent(undercut.successShare, 1)} of ${undercut.attempts}`,
    ]),
  ];
}

/** Says how many car races a report leaves out, since a car that retired has no finish to compare. */
function printCarRacesLeftOut(carRacesLeftOut: number, when: string) {
  if (carRacesLeftOut === 0) return;
  console.log(`Car races left out because the car retired ${when}: ${carRacesLeftOut}`);
}

/** Places gained with two decimals and their sign: "+0.45", "-3.61". */
const signedPlaces = (places: number) => (places >= 0 ? '+' : '') + places.toFixed(2);

function printStrategyMetrics(world: World) {
  const metrics = strategyMetrics(world, seasons, seed);
  console.log(
    `\n${metrics.races} races of ${seasons} seasons from seed ${seed}: each classified car raced ` +
      'again on each strategy option, every other car on its AI strategy',
  );
  printCarRacesLeftOut(metrics.carRacesLeftOut, 'on one of the options');
  for (const line of [
    'Places gained against the team plan, on average:',
    '  Spread: the worst finish over the options minus the best.',
    '  Best, Worst: the best and the worst option in hindsight.',
    '  Top option: the first option, the fastest in the tyre model.',
    '  Informed: the best option for the circuit and grid band in the even seasons, scored in the odd ones.',
    'Then the share of car races where no option beats the team plan, and where some option gains a place, or three.',
  ]) {
    console.log(line);
  }
  const gainsRow = (label: string, gains: StrategyGains) => ({
    cells: [
      label,
      String(gains.carRaces),
      gains.spreadInPlaces.toFixed(2),
      signedPlaces(gains.bestGainInPlaces),
      signedPlaces(gains.worstGainInPlaces),
      signedPlaces(gains.topOptionGainInPlaces),
      gains.informedGainInPlaces === null ? NO_VALUE : signedPlaces(gains.informedGainInPlaces),
      percent(gains.teamPlanBestShare, 1),
      percent(gains.someOptionGainsAPlaceShare, 1),
      percent(gains.someOptionGainsThreePlacesShare, 1),
    ],
  });
  printTable('Strategy calls', {
    columns: [
      { header: 'Grid' },
      { header: 'Car races', align: 'right' },
      { header: 'Spread', align: 'right' },
      { header: 'Best', align: 'right' },
      { header: 'Worst', align: 'right' },
      { header: 'Top option', align: 'right' },
      { header: 'Informed', align: 'right' },
      { header: 'Team plan best', align: 'right' },
      { header: 'Gains 1+', align: 'right' },
      { header: 'Gains 3+', align: 'right' },
    ],
    rows: [
      ...metrics.byGridBand.map(({ band, gains }) => gainsRow(band.label, gains)),
      gainsRow('All', metrics.all),
    ],
  });

  console.log('\nClassified cars by stops made.');
  const shares = (counts: StopCounts) =>
    [counts.oneStop, counts.twoStops, counts.threeOrMoreStops].map((cars) =>
      percent(cars / counts.cars),
    );
  printTable('Stops per circuit', {
    columns: [
      { header: 'Round', align: 'right' },
      { header: 'Circuit' },
      { header: 'Tyre stress', align: 'right' },
      { header: '1 stop', align: 'right' },
      { header: '2 stops', align: 'right' },
      { header: '3+ stops', align: 'right' },
      { header: 'Most raced', align: 'right' },
    ],
    rows: [
      ...metrics.stopsByCircuit.map((stops, index) => ({
        cells: [
          String(index + 1),
          stops.circuitId,
          String(byId(world.circuits, stops.circuitId)?.tyreStress ?? NO_VALUE),
          ...shares(stops),
          `${stops.mostRacedCompounds} ${percent(stops.mostRacedCars / stops.cars)}`,
        ],
      })),
      {
        cells: ['', 'All', '', ...shares(totalStops(metrics.stopsByCircuit)), ''],
      },
    ],
  });
}

function printCallMetrics(world: World) {
  const metrics = callMetrics(world, seasons, seed);
  console.log(
    `\n${metrics.races} races of ${seasons} seasons from seed ${seed}: each classified car raced ` +
      'again with each policy of pit calls, every other car on its AI strategy',
  );
  printCarRacesLeftOut(metrics.carRacesLeftOut, 'with one of the policies');
  for (const line of [
    'Against staying on the team plan. AI cars never react to a call.',
    '  Best, Worst: the best and the worst policy in hindsight.',
    '  Informed: the best policy for the circuit and grid band in the even seasons, scored in the odd ones.',
  ]) {
    console.log(line);
  }

  const gainsColumns = [
    { header: 'Car races', align: 'right' as const },
    { header: 'Spread', align: 'right' as const },
    { header: 'Best', align: 'right' as const },
    { header: 'Worst', align: 'right' as const },
    { header: 'Informed', align: 'right' as const },
    { header: 'Gains 1+', align: 'right' as const },
    { header: 'Gains 3+', align: 'right' as const },
  ];
  const gainsCells = (gains: StrategyGains) => [
    String(gains.carRaces),
    gains.spreadInPlaces.toFixed(2),
    signedPlaces(gains.bestGainInPlaces),
    signedPlaces(gains.worstGainInPlaces),
    gains.informedGainInPlaces === null ? NO_VALUE : signedPlaces(gains.informedGainInPlaces),
    percent(gains.someOptionGainsAPlaceShare, 1),
    percent(gains.someOptionGainsThreePlacesShare, 1),
  ];
  printTable('Pit calls by grid band', {
    columns: [{ header: 'Grid' }, ...gainsColumns],
    rows: [
      ...metrics.byGridBand.map(({ band, gains }) => ({
        cells: [band.label, ...gainsCells(gains)],
      })),
      { cells: ['All', ...gainsCells(metrics.all)] },
    ],
  });
  printTable('Pit calls by circuit', {
    columns: [{ header: 'Circuit' }, ...gainsColumns],
    rows: metrics.byCircuit.map(({ circuitId, gains }) => ({
      cells: [circuitId, ...gainsCells(gains)],
    })),
  });

  console.log('\nFigures from Places on are over the car races where the policy made a call.');
  printTable('Pit call policies', {
    columns: [
      { header: 'Policy' },
      ...[
        'Called',
        'Places',
        'Points',
        'Gained',
        'Lost',
        'Places lost when losing',
        'Wins +/-',
        'Podiums +/-',
        'DSQ',
      ].map((header) => ({ header, align: 'right' as const })),
    ],
    rows: metrics.byPolicy.map(({ label, gains }) => ({
      cells: [
        label,
        percent(gains.calledCarRaces / gains.carRaces, 1),
        signedPlaces(gains.gainInPlaces),
        signedPlaces(gains.gainInPoints),
        percent(gains.gainedShare, 1),
        percent(gains.lostShare, 1),
        gains.placesLostWhenLosing.toFixed(2),
        `${gains.winsGained}/${gains.winsLost}`,
        `${gains.podiumsGained}/${gains.podiumsLost}`,
        String(gains.disqualifications),
      ],
    })),
  });

  console.log(
    '\nOne driver follows the policy all season, every other car its plan: per driver and season.',
  );
  printTable('Season effect of calls', {
    columns: [
      { header: 'Policy' },
      ...[
        'Points',
        'Places',
        'Moved up',
        'Moved down',
        'Titles won',
        'Titles lost',
        'Lowest title winner',
      ].map((header) => ({ header, align: 'right' as const })),
    ],
    rows: metrics.bySeason.map(({ label, effect }) => ({
      cells: [
        label,
        signedPlaces(effect.gainInPoints),
        signedPlaces(effect.gainInPlaces),
        percent(effect.movedUpShare, 1),
        percent(effect.movedDownShare, 1),
        String(effect.titlesWon),
        String(effect.titlesLost),
        effect.lowestTitleWinnerPosition === null
          ? NO_VALUE
          : `P${effect.lowestTitleWinnerPosition}`,
      ],
    })),
  });

  console.log(
    "\nAhead of the car aimed at once both have stopped, or at the flag, with the call and without it: each car race's first call.",
  );
  printTable('Undercut and overcut', {
    columns: [
      { header: 'Policy' },
      { header: 'Gap' },
      { header: 'Attempts', align: 'right' },
      { header: 'With call', align: 'right' },
      { header: 'Without', align: 'right' },
    ],
    rows: metrics.attempts.map((attempt) => ({
      cells: [
        attempt.label,
        attempt.gapBand,
        String(attempt.attempts),
        percent(attempt.successShare, 1),
        percent(attempt.controlShare, 1),
      ],
    })),
  });
  printTable('Pit call targets', targetsTable(callTargetChecks(metrics, seasons)));
}

/* The world with rain off: the strategy options and the pit call targets are for dry races. */
function withoutRain(world: World): World {
  const weather = { ...world.balance.weather, rainChanceMultiplier: 0 };
  return { ...world, balance: { ...world.balance, weather } };
}

const world = loadSeedWorld();
const runs = values.runs === undefined ? undefined : Number(values.runs);
if (runs !== undefined && (!values.career || !Number.isInteger(runs) || runs < 1)) {
  throw new RangeError('--runs needs --career and a positive integer');
}
if (values['race-outcomes'] && values.career) {
  throw new RangeError('--race-outcomes runs independent seasons, so it cannot go with --career');
}
if (values['strategy-metrics'] && (values.career || values['race-outcomes'])) {
  throw new RangeError('--strategy-metrics cannot go with --career or --race-outcomes');
}
if (runs !== undefined) printCareers(world, runs);
else if (values['race-outcomes']) printRaceOutcomes(world);
else if (values['strategy-metrics']) {
  const dryWorld = withoutRain(world);
  printStrategyMetrics(dryWorld);
  printCallMetrics(dryWorld);
} else if (values.career) printCareer(world);
else printIndependentSeasons(world);
