import type { ReactNode } from 'react';
import styles from './TableGrid.module.css';

/** Short tables side by side, such as the records, in as many columns as the screen has room for. */
export function TableGrid({ children }: { readonly children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}
