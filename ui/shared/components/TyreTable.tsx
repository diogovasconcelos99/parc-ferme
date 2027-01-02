import { COMPOUND_NAMES } from '../compounds';
import type { TyreRow } from '../plans';
import { CompoundBadge } from './CompoundBadge';
import panels from './PlanPanels.module.css';
import { Table } from './Table';
import { NumberCell, NumberHeader } from './TableCells';
import styles from './TyreTable.module.css';

/** What each compound offers the player's car. Its wear holds only until its cliff. */
export function TyreTable({
  tyres,
  note = 'Estimates for your car in clean air',
}: {
  readonly tyres: readonly TyreRow[];
  /** What the figures are for. */
  readonly note?: string;
}) {
  return (
    <section className={panels.panel} aria-labelledby="tyres">
      <div className={panels.panelHeader}>
        <h2 id="tyres">Tyres</h2>
        <span className={panels.quiet}>{note}</span>
      </div>
      <Table>
        <thead>
          <tr>
            <th scope="col">Tyre</th>
            <NumberHeader>New tyre lap</NumberHeader>
            <NumberHeader>Loss per lap</NumberHeader>
            <NumberHeader>Cliff after</NumberHeader>
          </tr>
        </thead>
        <tbody>
          {tyres.map(({ compound, newTyreLap, lossPerLap, cliffAfter }) => (
            <tr key={compound}>
              <td>
                <span className={styles.tyre}>
                  <CompoundBadge compound={compound} />
                  <span aria-hidden="true">{COMPOUND_NAMES[compound]}</span>
                </span>
              </td>
              <NumberCell>
                <strong>{newTyreLap}</strong>
              </NumberCell>
              <NumberCell>{lossPerLap}</NumberCell>
              <NumberCell>{cliffAfter}</NumberCell>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}
