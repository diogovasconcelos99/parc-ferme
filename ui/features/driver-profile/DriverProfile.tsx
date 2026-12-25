import { BackButton, CloseButton } from '../../shared/components/ProfileButtons';
import { CountryFlag } from '../../shared/components/CountryFlag';
import { DriverBadges } from '../../shared/components/DriverBadges';
import { DriverListLink } from '../../shared/components/DriverListLink';
import { FactsTable } from '../../shared/components/FactsTable';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TableGrid } from '../../shared/components/TableGrid';
import { TeamLink } from '../../shared/components/TeamLink';
import {
  championTitle,
  debutLine,
  NO_VALUE,
  ordinal,
  position,
  rating,
  RETIREMENT_DETAILS,
} from '../../shared/format';
import { Headlines } from '../../shared/components/Headlines';
import { ProfileIntro } from '../../shared/components/ProfileIntro';
import type { DriverProfileView } from './driverProfileView';
import { Button } from '../../shared/components/Button';
import {
  DebugCell,
  DebugHeader,
  EmptyCell,
  NumberCell,
  NumberHeader,
  Rank,
} from '../../shared/components/TableCells';

interface DriverProfileProps {
  readonly profile: DriverProfileView;
  /** Returns to the screen the profile was opened from. */
  /** Absent on the first profile opened, where closing is the only way out. */
  readonly onBack?: (() => void) | undefined;
  /** Closes every open profile, back to the screen underneath. */
  readonly onClose: () => void;
  /** Opens a team's profile. */
  readonly onTeam: (teamId: string) => void;
  /** Opens another driver's profile, such as a teammate's. */
  readonly onDriver: (driverId: string) => void;
  /** Opens a season's standings. */
  readonly onYear: (year: number) => void;
}

export function DriverProfile({
  profile,
  onBack,
  onTeam,
  onDriver,
  onYear,
  onClose,
}: DriverProfileProps) {
  const { headToHead: h2h } = profile;
  /* A chip is not a sentence, so it takes the line without its full stop. */
  const debut = debutLine(profile.prospectSince, profile.debutYear).replace(/\.$/, '');
  const yearLink = (year: number) => (
    <Button variant="link" onClick={() => onYear(year)}>
      {year}
    </Button>
  );
  return (
    <Screen
      title={profile.name}
      tightTitle
      titleAside={
        <>
          <DriverBadges driverId={profile.driverId} besideTitle />
        </>
      }
      titleLeading={
        <>
          {onBack && <BackButton onBack={onBack} />}
          <CountryFlag country={profile.nationality} named large />
        </>
      }
      headerActions={<CloseButton onClose={onClose} />}
    >
      <ProfileIntro
        label="About the driver"
        debugLine={
          <>
            Debug: qualifying pace{' '}
            {profile.qualifyingPace === null ? NO_VALUE : rating(profile.qualifyingPace)}, race pace{' '}
            {profile.racePace === null ? NO_VALUE : rating(profile.racePace)}
          </>
        }
      >
        {profile.isPlayer && <li>You</li>}
        <li>
          {profile.teamId ? (
            <>
              Drives for{' '}
              <TeamLink teamId={profile.teamId} name={profile.teamName} onTeam={onTeam} />
            </>
          ) : profile.retiredAfter !== null ? (
            `Retired after ${profile.retiredAfter}${profile.retirementReason === null ? '' : RETIREMENT_DETAILS[profile.retirementReason]}`
          ) : profile.prospect ? (
            'Prospect, yet to race: a free agent'
          ) : (
            'Not on the grid this season: a free agent'
          )}
        </li>
        {profile.rookie && <li>Rookie season</li>}
        {debut && <li>{debut}</li>}
        {profile.titleYears.length > 0 && (
          <li>
            {championTitle(profile.titleYears.length)} ({profile.titleYears.join(', ')})
          </li>
        )}
        <li>
          Age {profile.age} (born {profile.birthYear})
        </li>
      </ProfileIntro>

      <Headlines figures={profile.headlines} />

      <TableGrid>
        {profile.statGroups.map(({ caption, rows }) => (
          <FactsTable key={caption} caption={caption} rows={rows} />
        ))}
      </TableGrid>

      <Table variant="compact">
        <caption>Against teammates</caption>
        <thead>
          <tr>
            <th scope="col">Compared by</th>
            <NumberHeader>Ahead</NumberHeader>
            <NumberHeader>Behind</NumberHeader>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Qualifying</th>
            <NumberCell>{h2h.qualifyingAhead}</NumberCell>
            <NumberCell>{h2h.qualifyingBehind}</NumberCell>
          </tr>
          <tr>
            <th scope="row">Races (both finished)</th>
            <NumberCell>{h2h.racesAhead}</NumberCell>
            <NumberCell>{h2h.racesBehind}</NumberCell>
          </tr>
          <tr>
            <th scope="row">Seasons (standings)</th>
            <NumberCell>{h2h.seasonsAhead}</NumberCell>
            <NumberCell>{h2h.seasonsBehind}</NumberCell>
          </tr>
        </tbody>
      </Table>

      <Table variant="dense">
        <caption>Season by season</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <NumberHeader>Age</NumberHeader>
            <th scope="col">Team</th>
            <DebugHeader title="Debug: car rating that season, and its rank among that season's cars">
              Car
            </DebugHeader>
            <th scope="col">Teammate</th>
            <NumberHeader title="Against teammates on the starting grid: ahead - behind">
              Quali H2H
            </NumberHeader>
            <NumberHeader title="Against teammates in races where both finished: ahead - behind">
              Race H2H
            </NumberHeader>
            <NumberHeader>Pos</NumberHeader>
            <NumberHeader>Wins</NumberHeader>
            <NumberHeader>Poles</NumberHeader>
            <NumberHeader>Pod</NumberHeader>
            <NumberHeader>DNF</NumberHeader>
            <DebugHeader title="Debug: qualifying pace that season">Quali</DebugHeader>
            <DebugHeader title="Debug: race pace that season">Race</DebugHeader>
            <NumberHeader>Pts</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {profile.seasons.map((seasonRow) =>
            seasonRow.kind === 'seatless' ? (
              <tr key={seasonRow.year}>
                <td>{yearLink(seasonRow.year)}</td>
                <NumberCell>{seasonRow.age}</NumberCell>
                <EmptyCell colSpan={10}>No team</EmptyCell>
                <DebugCell>
                  {seasonRow.qualifyingPace === null ? NO_VALUE : rating(seasonRow.qualifyingPace)}
                </DebugCell>
                <DebugCell>
                  {seasonRow.racePace === null ? NO_VALUE : rating(seasonRow.racePace)}
                </DebugCell>
                <td />
              </tr>
            ) : (
              <tr key={seasonRow.year}>
                <td>{yearLink(seasonRow.year)}</td>
                <NumberCell>{seasonRow.age}</NumberCell>
                <td>
                  <TeamLink teamId={seasonRow.teamId} name={seasonRow.teamName} onTeam={onTeam} />
                </td>
                <DebugCell>
                  {rating(seasonRow.carRating)} <Rank>({ordinal(seasonRow.carRank)})</Rank>
                </DebugCell>
                <td>
                  <DriverListLink drivers={seasonRow.teammates} onDriver={onDriver} />
                </td>
                <NumberCell>{seasonRow.qualifyingHeadToHead}</NumberCell>
                <NumberCell>{seasonRow.raceHeadToHead}</NumberCell>
                <NumberCell>{position(seasonRow.position, seasonRow.complete)}</NumberCell>
                <NumberCell>{seasonRow.wins}</NumberCell>
                <NumberCell>{seasonRow.poles}</NumberCell>
                <NumberCell>{seasonRow.podiums}</NumberCell>
                <NumberCell>{seasonRow.dnfs}</NumberCell>
                <DebugCell>{rating(seasonRow.qualifyingPace)}</DebugCell>
                <DebugCell>{rating(seasonRow.racePace)}</DebugCell>
                <NumberCell>{seasonRow.points}</NumberCell>
              </tr>
            ),
          )}
        </tbody>
      </Table>
    </Screen>
  );
}
