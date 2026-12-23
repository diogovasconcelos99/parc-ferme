import type { ReactNode } from 'react';
import { Button } from '../shared/components/Button';
import type { ScreenName } from './navigation';
import styles from './SidebarLayout.module.css';

const GROUPS: readonly {
  readonly label: string;
  readonly links: readonly { readonly screen: ScreenName; readonly label: string }[];
}[] = [
  {
    label: 'Season',
    links: [
      { screen: 'calendar', label: 'Calendar' },
      { screen: 'standings', label: 'Standings' },
    ],
  },
  {
    label: 'Drivers',
    links: [
      { screen: 'free-agents', label: 'Free agents' },
      { screen: 'rookies', label: 'Rookies' },
      { screen: 'retired-drivers', label: 'Retired drivers' },
      { screen: 'transfers', label: 'Transfers' },
    ],
  },
  {
    label: 'History',
    links: [
      { screen: 'history', label: 'History' },
      { screen: 'records', label: 'Records' },
    ],
  },
];

interface SidebarLayoutProps {
  /** The open screen, marked in the sidebar. A screen with no link there marks none. */
  readonly current: ScreenName;
  readonly onShow: (screen: ScreenName) => void;
  /** Debug: completes the next ten seasons at once. Not offered while a past season is on view. */
  readonly onSimSeasons?: (() => void) | undefined;
  /** Disables the debug button while true, for example while the last race is being saved. */
  readonly busy?: boolean;
  readonly children: ReactNode;
}

/** The sidebar that leads to every screen between races, with the open screen beside it. */
export function SidebarLayout({
  current,
  onShow,
  onSimSeasons,
  busy = false,
  children,
}: SidebarLayoutProps) {
  return (
    <div className={styles.layout}>
      <nav aria-label="Main" className={styles.sidebar}>
        <p className={styles.name}>Parc Fermé</p>
        {GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className={styles.group}>
            <span aria-hidden="true" className={styles.groupLabel}>
              {group.label}
            </span>
            {group.links.map((link) => (
              <button
                key={link.screen}
                type="button"
                className={styles.link}
                aria-current={link.screen === current ? 'page' : undefined}
                onClick={() => onShow(link.screen)}
              >
                {link.label}
              </button>
            ))}
          </div>
        ))}
        <div className={styles.bottom}>
          {onSimSeasons && (
            <Button variant="debug" onClick={onSimSeasons} disabled={busy}>
              Sim 10 seasons (debug)
            </Button>
          )}
          <button type="button" className={styles.link} onClick={() => onShow('menu')}>
            Main menu
          </button>
        </div>
      </nav>
      <main className={styles.content}>{children}</main>
    </div>
  );
}
