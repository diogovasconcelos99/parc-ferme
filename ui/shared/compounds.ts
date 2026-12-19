/** How tyre compounds and stints are written on screen, so every screen writes them the same way. */
import { stintsOf, type Strategy, type TyreCompound } from '../../engine';

/** How each compound is named on screen. */
export const COMPOUND_NAMES: Readonly<Record<TyreCompound, string>> = {
  soft: 'Soft',
  medium: 'Medium',
  hard: 'Hard',
};

/** How the stint line names each compound. */
export const COMPOUND_LETTERS: Readonly<Record<TyreCompound, string>> = {
  soft: 'S',
  medium: 'M',
  hard: 'H',
};

/**
 * A strategy raced over `lapsCompleted` laps as its stints, each as its compound's letter and the
 * laps completed on it: "S 26 · M 32". The last number is the age of the set the car ends on.
 */
export function stintLine(strategy: Strategy, lapsCompleted: number): string {
  return stintsOf(strategy, lapsCompleted)
    .map(({ compound, laps }) => `${COMPOUND_LETTERS[compound]} ${laps}`)
    .join(' · ');
}
