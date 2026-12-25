import { useContext, type ReactNode } from 'react';
import type { DriverBadgeFacts } from '../driverBadges';
import { championTitle } from '../format';
import styles from './DriverBadges.module.css';
import { DriverBadgesContext } from './DriverBadgesContext';

interface DriverBadgesProps {
  readonly driverId: string;
  /** Sized to sit beside a screen's title, not a name in running text. */
  readonly besideTitle?: boolean;
}

/** The icons after a driver's name, looked up by their id. */
export function DriverBadges({ driverId, besideTitle = false }: DriverBadgesProps) {
  const lookup = useContext(DriverBadgesContext);
  if (!lookup) return null;
  const icons = <BadgeIcons {...lookup(driverId)} />;
  return besideTitle ? <span className={styles.besideTitle}>{icons}</span> : icons;
}

/**
 * Real driver, defending champion, titles and rookie, in that order. The crown stands for one
 * title, so a defending champion only gets the trophy from their second.
 */
export function BadgeIcons({ real, rookie, titles, defendingChampion }: DriverBadgeFacts) {
  return (
    <>
      {real && (
        <Badge label="Real-life driver" className={styles.real}>
          <path d="M8 .8l1.8 1.4 2.3-.1.7 2.2 1.9 1.3-.8 2.4.8 2.4-1.9 1.3-.7 2.2-2.3-.1L8 15.2l-1.8-1.4-2.3.1-.7-2.2-1.9-1.3.8-2.4-.8-2.4 1.9-1.3.7-2.2 2.3.1z" />
          <path className={styles.cutOut} d="M5.2 8.1l1.9 1.9 3.7-3.8" />
        </Badge>
      )}
      {defendingChampion && (
        <Badge label="Defending champion" className={styles.champion}>
          <path d="M1.5 4.5l3.3 3L8 2.5l3.2 5 3.3-3-1.3 7.5H2.8zM2.8 13h10.4v1.5H2.8z" />
        </Badge>
      )}
      {titles > (defendingChampion ? 1 : 0) && (
        <>
          <Badge label={championTitle(titles)} className={styles.champion}>
            <path d="M4 1.5h8V3h2.5v2c0 1.7-1.2 3-2.8 3.1A4 4 0 018.8 10.4V12H11v2.5H5V12h2.2v-1.6a4 4 0 01-2.9-2.3C2.7 8 1.5 6.7 1.5 5V3H4zM3 4.5V5c0 .7.4 1.3 1 1.5v-2zm9 0v2c.6-.2 1-.8 1-1.5v-.5z" />
          </Badge>
          {titles > 1 && (
            <span className={styles.count} aria-hidden="true">
              {titles}
            </span>
          )}
        </>
      )}
      {rookie && (
        <Badge label="Rookie" className={styles.rookie}>
          <path d="M7.2 14.5V9.6C3.9 9.6 1.5 7.4 1.5 3.8c3.3 0 5.7 1.7 6.3 4.2.6-3 3-4.8 6.7-4.8 0 3.7-2.5 6.2-5.7 6.2v5.1z" />
        </Badge>
      )}
    </>
  );
}

function Badge({
  label,
  className,
  children,
}: {
  readonly label: string;
  readonly className: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <span className={`${styles.badge} ${className}`} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {children}
      </svg>
    </span>
  );
}
