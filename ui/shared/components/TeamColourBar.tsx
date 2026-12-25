import { teamColoursOf } from '../teamColours';
import styles from './TeamColourBar.module.css';

/**
 * A team's colours as a small upright bar beside a name: the map's legend. Hidden from screen
 * readers, which have the team by name.
 */
export function TeamColourBar({ teamId }: { readonly teamId: string }) {
  const { fill, edge, leftHalf } = teamColoursOf(teamId);
  const background = leftHalf ? `linear-gradient(90deg, ${leftHalf} 50%, ${fill} 50%)` : fill;
  return (
    <span className={styles.bar} style={{ background, borderColor: edge }} aria-hidden="true" />
  );
}
