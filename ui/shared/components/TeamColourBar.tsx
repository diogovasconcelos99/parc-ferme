import { teamColoursOf } from '../teamColours';
import styles from './TeamColourBar.module.css';

/**
 * A team's colour as a small upright bar beside a name: the map's legend. Hidden from screen
 * readers, which have the team by name.
 */
export function TeamColourBar({ teamId }: { readonly teamId: string }) {
  const { fill, edge, leftHalf, bar = fill } = teamColoursOf(teamId);
  /* A split livery keeps an outline, or its dark half would be lost on the dark background. */
  const style = leftHalf
    ? {
        background: `linear-gradient(90deg, ${leftHalf} 50%, ${fill} 50%)`,
        border: `1px solid ${edge}`,
      }
    : { background: bar };
  return <span className={styles.bar} style={style} aria-hidden="true" />;
}
