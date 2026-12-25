import type { ReactNode } from 'react';
import { DriverLink } from '../../shared/components/DriverLink';
import { TeamLink } from '../../shared/components/TeamLink';
import { ordinal } from '../../shared/format';
import type { SeasonSummaryView } from './seasonSummaryView';
import styles from './SeasonSummary.module.css';

interface SeasonSummaryProps {
  readonly summary: SeasonSummaryView;
  /** The player's team that season. Null if they had no seat, and their season is then left out. */
  readonly teamName: string | null;
  /**
   * What happens to the player's seat: 'ends' when offers come next, 'continues' otherwise. Null
   * for a past season, where it is long settled.
   */
  readonly contract: 'ends' | 'continues' | null;
  readonly onDriver: (driverId: string) => void;
  readonly onTeam: (teamId: string) => void;
  /** The buttons that go on from the season. */
  readonly actions: ReactNode;
}

function Fact({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      <dd className={styles.label}>{note}</dd>
    </div>
  );
}

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** The panel that sums up a finished season, above its calendar. */
export function SeasonSummary({
  summary,
  teamName,
  contract,
  onDriver,
  onTeam,
  actions,
}: SeasonSummaryProps) {
  const { champion, constructorsChampion, contractUntil, player } = summary;
  const seated = teamName !== null;
  return (
    <section aria-label="Season summary" className={styles.panel}>
      <dl className={styles.facts}>
        {seated && player && (
          <Fact
            label="Your season"
            value={`${ordinal(player.position)} · ${player.points} pts`}
            note={`${counted(player.wins, 'win')} · ${counted(player.poles, 'pole')} · ${counted(player.podiums, 'podium')}`}
          />
        )}
        <Fact
          label="Drivers' champion"
          value={
            <DriverLink driverId={champion.driverId} name={champion.name} onDriver={onDriver} />
          }
          note={
            <>
              <TeamLink teamId={champion.teamId} name={champion.teamName} onTeam={onTeam} /> ·{' '}
              {champion.points} pts
            </>
          }
        />
        <Fact
          label="Constructors' champion"
          value={
            <TeamLink
              teamId={constructorsChampion.teamId}
              name={constructorsChampion.name}
              onTeam={onTeam}
              showFlag
            />
          }
          note={`${constructorsChampion.points} pts`}
        />
        {seated && contract && contractUntil !== null && (
          <Fact
            label="Your contract"
            value={`Until ${contractUntil}`}
            note={contract === 'ends' ? 'Ends now · offers come next' : `With ${teamName}`}
          />
        )}
      </dl>
      <div className={styles.actions}>{actions}</div>
    </section>
  );
}
