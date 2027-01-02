import type { ReactNode } from 'react';
import styles from './PlanPanels.module.css';

/** One of the race's figures, in a box of its own. They go in a `dl` with the `facts` class. */
export function Fact({
  label,
  className,
  children,
}: {
  readonly label: string;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className={`${styles.fact} ${className ?? ''}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
