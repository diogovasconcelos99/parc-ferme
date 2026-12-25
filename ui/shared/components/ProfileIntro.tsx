import type { ReactNode } from 'react';
import styles from './ProfileIntro.module.css';
import { CellDetail } from './TableCells';

interface ProfileIntroProps {
  /** Names the chips for screen readers, such as "About the driver". */
  readonly label: string;
  /** The `<li>` of each fact, in display order. */
  readonly children: ReactNode;
  /** A quiet line of debug ratings after the chips. */
  readonly debugLine?: ReactNode;
}

/** The short facts a profile opens with, as chips. */
export function ProfileIntro({ label, children, debugLine }: ProfileIntroProps) {
  return (
    <div className={styles.intro}>
      <ul className={styles.chips} aria-label={label}>
        {children}
      </ul>
      {debugLine && (
        <p>
          <CellDetail>{debugLine}</CellDetail>
        </p>
      )}
    </div>
  );
}
