import { BackButton, CloseButton } from '../../shared/components/ProfileButtons';
import { CountryFlag } from '../../shared/components/CountryFlag';
import { DriverListLink } from '../../shared/components/DriverListLink';
import { FactsTable } from '../../shared/components/FactsTable';
import { Headlines } from '../../shared/components/Headlines';
import { ProfileIntro } from '../../shared/components/ProfileIntro';
import { TableGrid } from '../../shared/components/TableGrid';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TEAM_COUNTRIES } from '../../shared/countries';
import { ordinal, percent, position, rating } from '../../shared/format';
import type { TeamProfileView } from './teamProfileView';
import {
  DebugCell,
  DebugHeader,
  NumberCell,
  NumberHeader,
  Rank,
} from '../../shared/components/TableCells';

interface TeamProfileProps {
  readonly profile: TeamProfileView;
  readonly onDriver: (driverId: string) => void;
  /** Returns to the screen the profile was opened from. */
  /** Absent on the first profile opened, where closing is the only way out. */
  readonly onBack?: (() => void) | undefined;
  /** Closes every open profile, back to the screen underneath. */
  readonly onClose: () => void;
}

export function TeamProfile({ profile, onDriver, onBack, onClose }: TeamProfileProps) {
  return (
    <Screen
      title={profile.name}
      tightTitle
      titleLeading={
        <>
          {onBack && <BackButton onBack={onBack} />}
          <CountryFlag country={TEAM_COUNTRIES[profile.teamId] ?? ''} named large />
        </>
      }
      headerActions={<CloseButton onClose={onClose} />}
    >
      <ProfileIntro
        label="About the team"
        debugLine={
          profile.carRating !== null &&
          `Debug: car rating ${profile.carRating}, reliability ${profile.reliability}`
        }
      >
        {profile.isPlayerTeam && <li>Your team</li>}
        <li>
          {profile.drivers.length > 0 ? (
            <>
              Drivers: <DriverListLink drivers={profile.drivers} onDriver={onDriver} />
            </>
          ) : (
            'Not on the grid this season'
          )}
        </li>
      </ProfileIntro>

      <Headlines figures={profile.headlines} />

      <TableGrid>
        {profile.statGroups.map(({ caption, rows }) => (
          <FactsTable key={caption} caption={caption} rows={rows} />
        ))}
      </TableGrid>

      <Table>
        <caption>Season by season</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Drivers</th>
            <NumberHeader>Pos</NumberHeader>
            <NumberHeader>Wins</NumberHeader>
            <NumberHeader>Poles</NumberHeader>
            <NumberHeader>Pod</NumberHeader>
            <NumberHeader>1-2</NumberHeader>
            <NumberHeader>DNF</NumberHeader>
            <DebugHeader title="Debug: car rating that season, and its rank among that season's cars">
              Car
            </DebugHeader>
            <DebugHeader title="Debug: chance a car finishes">Rel</DebugHeader>
            <DebugHeader title="Debug: position on pace alone">Exp</DebugHeader>
            <NumberHeader>Pts</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {profile.seasons.map((seasonRow) => (
            <tr key={seasonRow.year}>
              <td>{seasonRow.year}</td>
              <td>
                <DriverListLink drivers={seasonRow.drivers} onDriver={onDriver} />
              </td>
              <NumberCell>{position(seasonRow.position, seasonRow.complete)}</NumberCell>
              <NumberCell>{seasonRow.wins}</NumberCell>
              <NumberCell>{seasonRow.poles}</NumberCell>
              <NumberCell>{seasonRow.podiums}</NumberCell>
              <NumberCell>{seasonRow.oneTwos}</NumberCell>
              <NumberCell>{seasonRow.dnfs}</NumberCell>
              <DebugCell>
                {rating(seasonRow.carRating)} <Rank>({ordinal(seasonRow.carRank)})</Rank>
              </DebugCell>
              <DebugCell>{percent(seasonRow.reliability)}</DebugCell>
              <DebugCell>{seasonRow.expected}</DebugCell>
              <NumberCell>{seasonRow.points}</NumberCell>
            </tr>
          ))}
        </tbody>
      </Table>
    </Screen>
  );
}
