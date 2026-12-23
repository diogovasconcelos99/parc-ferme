import { DriverLink } from '../../shared/components/DriverLink';
import { Screen } from '../../shared/components/Screen';
import { Table } from '../../shared/components/Table';
import { TeamLink } from '../../shared/components/TeamLink';
import { NO_VALUE, ordinal, percent, rating } from '../../shared/format';
import type { OffersView } from './offersView';
import { Button } from '../../shared/components/Button';
import { CellDetail, DebugCell, DebugHeader } from '../../shared/components/TableCells';

interface OffersProps {
  readonly view: OffersView;
  readonly busy?: boolean;
  /** Signs the offer from this team and starts the new season. */
  readonly onSign: (teamId: string) => void;
  /** Turns every offer down, or accepts that there are none, and starts the new season. */
  readonly onSitOut: () => void;
  /** Leaves without deciding: the season stays finished and the offers stay open. */
  readonly onBack: () => void;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

/**
 * The winter's offers to the player, shown when their contract has run out or they have no seat.
 * Signing one or sitting out starts the new season.
 */
export function Offers({
  view,
  busy = false,
  onSign,
  onSitOut,
  onBack,
  onDriver,
  onTeam,
}: OffersProps) {
  const { year, driverName, rows, lastChance } = view;
  const hasOffers = rows.length > 0;
  const sitOutLabel = !hasOffers
    ? 'Continue'
    : lastChance
      ? 'Sit out and retire'
      : 'Sit out the year';

  return (
    <Screen
      title={`Offers for ${year}`}
      actions={
        <>
          <Button onClick={onBack} disabled={busy}>
            Back
          </Button>
          <Button onClick={onSitOut} disabled={busy}>
            {sitOutLabel}
          </Button>
        </>
      }
    >
      {hasOffers ? (
        <>
          {lastChance ? (
            <p>
              {driverName} is on the market for the last time. Sign one offer for {year}, or retire:
              another year without a seat ends their career.
            </p>
          ) : (
            <p>
              {driverName} is on the market. Sign one offer for {year}, or sit the year out as a
              free agent and try again next winter.
            </p>
          )}
          <Table>
            <caption>Offers</caption>
            <thead>
              <tr>
                <th scope="col" title="Where the car ranks for the new season">
                  Car
                </th>
                <th scope="col">Team</th>
                <DebugHeader title="Debug: car rating for the new season">Rating</DebugHeader>
                <DebugHeader title="Debug: chance a car finishes">Rel</DebugHeader>
                <th scope="col" title="Position in last season's constructors' standings">
                  Last season
                </th>
                <th scope="col" title="Drivers who stay at the team">
                  Teammate
                </th>
                <th scope="col">Contract</th>
                <th scope="col" aria-label="Sign" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.teamId}>
                  <td>{ordinal(row.carRank)}</td>
                  <td>
                    <TeamLink teamId={row.teamId} name={row.teamName} onTeam={onTeam} />
                    {row.isCurrentTeam && <CellDetail>Current team</CellDetail>}
                  </td>
                  <DebugCell>{rating(row.carRating)}</DebugCell>
                  <DebugCell>{percent(row.reliability)}</DebugCell>
                  <td>{row.lastPosition === null ? NO_VALUE : ordinal(row.lastPosition)}</td>
                  <td>
                    {row.teammates.length === 0
                      ? 'Not signed yet'
                      : row.teammates.map((mate) => (
                          <span key={mate.driverId}>
                            <DriverLink
                              driverId={mate.driverId}
                              name={mate.name}
                              onDriver={onDriver}
                            />
                            <CellDetail debug>{rating(mate.overallPace)}</CellDetail>
                          </span>
                        ))}
                  </td>
                  <td>
                    {row.seasons === 1 ? '1 season' : `${row.seasons} seasons`}
                    <CellDetail>to {row.contractUntil}</CellDetail>
                  </td>
                  <td>
                    <Button
                      variant="primary"
                      onClick={() => onSign(row.teamId)}
                      disabled={busy}
                      aria-label={`Sign for ${row.teamName}`}
                    >
                      Sign
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      ) : lastChance ? (
        <p>
          No team has offered {driverName} a seat for {year}, and it was their last winter to find
          one. They retire, and the career goes on without them.
        </p>
      ) : (
        <p>
          No team has offered {driverName} a seat for {year}. They sit the year out as a free agent
          and can try again next winter.
        </p>
      )}
    </Screen>
  );
}
