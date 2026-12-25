import type { Fact } from './FactsTable';
import styles from './Headlines.module.css';

/** The figures a profile is judged by, as large cards in a row. */
export function Headlines({ figures }: { readonly figures: readonly Fact[] }) {
  return (
    <dl className={styles.headlines}>
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
