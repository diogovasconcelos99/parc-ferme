import type { CareerTotals } from '../careerTotals';
import { NumberCell, NumberHeader } from './TableCells';

/** How many columns the career totals take, for an empty row that spans the whole table. */
export const CAREER_TOTALS_COLUMNS = 6;

/** The headers of a driver's career totals, for the end of a table row. */
export function CareerTotalsHeaders() {
  return (
    <>
      <NumberHeader>Seasons</NumberHeader>
      <NumberHeader>Starts</NumberHeader>
      <NumberHeader>Wins</NumberHeader>
      <NumberHeader>Pod</NumberHeader>
      <NumberHeader>Poles</NumberHeader>
      <NumberHeader>Titles</NumberHeader>
    </>
  );
}

/** The cells under `CareerTotalsHeaders`, in the same order. */
export function CareerTotalsCells({ totals }: { readonly totals: CareerTotals }) {
  return (
    <>
      <NumberCell>{totals.seasons}</NumberCell>
      <NumberCell>{totals.starts}</NumberCell>
      <NumberCell>{totals.wins}</NumberCell>
      <NumberCell>{totals.podiums}</NumberCell>
      <NumberCell>{totals.poles}</NumberCell>
      <NumberCell>{totals.titles}</NumberCell>
    </>
  );
}
