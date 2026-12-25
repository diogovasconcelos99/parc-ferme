import { useState, type ReactNode } from 'react';
import { Button } from '../../shared/components/Button';
import { Dialog } from '../../shared/components/Dialog';
import { DriverLink } from '../../shared/components/DriverLink';
import { TeamLink } from '../../shared/components/TeamLink';
import { NO_VALUE, ordinal, percent, rating } from '../../shared/format';
import styles from './OffersDialog.module.css';
import type { OfferRow, OffersView } from './offersView';

interface OffersDialogProps {
  readonly open: boolean;
  readonly view: OffersView;
  readonly busy?: boolean;
  /** Signs the offer from this team and starts the new season. */
  readonly onSign: (teamId: string) => void;
  /** Turns every offer down, or accepts that there are none, and starts the new season. */
  readonly onSitOut: () => void;
  /** Closes without deciding: the season stays finished and the offers stay open. */
  readonly onClose: () => void;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

/**
 * The winter's offers to the player, when their contract has run out or they have no seat.
 * Signing one or sitting out starts the new season.
 */
export function OffersDialog({
  open,
  view,
  busy = false,
  onSign,
  onSitOut,
  onClose,
  onDriver,
  onTeam,
}: OffersDialogProps) {
  const { year, driverName, rows, lastChance } = view;
  const hasOffers = rows.length > 0;
  const careerOver = !hasOffers && lastChance;
  const [confirming, setConfirming] = useState(false);
  const stopConfirming = () => setConfirming(false);

  const decideLater = (
    <Button onClick={onClose} disabled={busy}>
      Decide later
    </Button>
  );

  const offersDialog = (
    <Dialog
      open={open}
      wide={hasOffers}
      title={
        careerOver
          ? 'Your career is over'
          : hasOffers
            ? `Offers for ${year}`
            : `No offers for ${year}`
      }
      onClose={onClose}
      actions={
        hasOffers ? (
          <>
            <Button
              variant="danger-outline"
              className={styles.sitOut}
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              {lastChance ? 'Sit out and retire' : 'Sit out the year'}
            </Button>
            {decideLater}
          </>
        ) : (
          <>
            {!careerOver && decideLater}
            <Button variant="primary" onClick={onSitOut} disabled={busy}>
              {careerOver ? 'Continue' : 'Sit out the year'}
            </Button>
          </>
        )
      }
    >
      <p>{introductionTo(view, driverName)}</p>
      {hasOffers && (
        <ul className={styles.offers} aria-label="Offers">
          {rows.map((row) => (
            <Offer
              key={row.teamId}
              row={row}
              busy={busy}
              onSign={onSign}
              onDriver={onDriver}
              onTeam={onTeam}
            />
          ))}
        </ul>
      )}
    </Dialog>
  );

  return (
    <>
      {offersDialog}
      {/* Turning every offer down can't be undone, so it is asked for twice. */}
      <Dialog
        open={open && confirming}
        title={lastChance ? 'Sit out and retire?' : `Sit out ${year}?`}
        onClose={stopConfirming}
        actions={
          <>
            <Button onClick={stopConfirming}>Back to offers</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                stopConfirming();
                onSitOut();
              }}
            >
              {lastChance ? 'Yes, retire' : 'Yes, sit out'}
            </Button>
          </>
        }
      >
        <p>
          {lastChance
            ? `${driverName} retires, and the career goes on without them.`
            : `${driverName} won't race in ${year} and can only look for a seat again next winter.`}{' '}
          This can&apos;t be undone.
        </p>
      </Dialog>
    </>
  );
}

function introductionTo({ year, rows, lastChance }: OffersView, driverName: string): string {
  if (rows.length === 0) {
    return lastChance
      ? `No team has offered ${driverName} a seat for ${year}, and it was their last winter to find one. They retire, and the career goes on without them.`
      : `No team has offered ${driverName} a seat for ${year}. They sit the year out as a free agent and can try again next winter.`;
  }
  return lastChance
    ? `${driverName} is on the market for the last time. Sign one offer for ${year}, or retire: another year without a seat ends their career.`
    : `${driverName} is on the market. Sign one offer for ${year}, or sit the year out as a free agent and try again next winter.`;
}

interface OfferProps {
  readonly row: OfferRow;
  readonly busy: boolean;
  readonly onSign: (teamId: string) => void;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
}

function Offer({ row, busy, onSign, onDriver, onTeam }: OfferProps) {
  return (
    <li className={styles.offer} aria-label={row.teamName}>
      <Fact label="Car" title="Where the car ranks for the new season">
        <span className={styles.carRank}>{ordinal(row.carRank)}</span>
      </Fact>
      <div>
        <TeamLink teamId={row.teamId} name={row.teamName} onTeam={onTeam} showFlag />
        {row.isCurrentTeam && <span className={styles.label}>Current team</span>}
      </div>
      <Fact label="Teammate" title="Drivers who stay at the team">
        {row.teammates.length === 0
          ? 'Not signed yet'
          : row.teammates.map((mate) => (
              <span key={mate.driverId} className={styles.teammate}>
                <DriverLink driverId={mate.driverId} name={mate.name} onDriver={onDriver} />{' '}
                <span className={styles.debug} title="Debug: overall pace">
                  {rating(mate.overallPace)}
                </span>
              </span>
            ))}
      </Fact>
      <Fact label="Contract">
        {row.seasons === 1 ? '1 season' : `${row.seasons} seasons`} · to {row.contractUntil}
      </Fact>
      <Fact label="Last season" title="Position in last season's constructors' standings">
        {row.lastPosition === null ? NO_VALUE : ordinal(row.lastPosition)}
      </Fact>
      <Fact label="Debug" title="Debug: car rating and chance a car finishes, for the new season">
        <span className={styles.debug}>
          {rating(row.carRating)} · {percent(row.reliability)} rel
        </span>
      </Fact>
      <Button
        variant="primary"
        onClick={() => onSign(row.teamId)}
        disabled={busy}
        aria-label={`Sign for ${row.teamName}`}
      >
        Sign
      </Button>
    </li>
  );
}

/** A value under its label. */
function Fact({
  label,
  title,
  children,
}: {
  readonly label: string;
  readonly title?: string;
  readonly children: ReactNode;
}) {
  return (
    <div title={title}>
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}
