import type { ReactNode } from 'react';
import styles from './WarningBanner.module.css';

/** A warning across the top of the window, announced to screen readers when it appears. */
export function WarningBanner({ children }: { readonly children: ReactNode }) {
  return (
    <div role="alert" className={styles.warning}>
      {children}
    </div>
  );
}
