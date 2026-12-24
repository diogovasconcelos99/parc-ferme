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

/** What parts one stint from the next in a list of them. */
export const STINT_SEPARATOR = ' · ';

/**
 * A strategy raced over `lapsCompleted` laps as its stints, each as its compound's letter and the
 * laps completed on it: "S 26 · M 32". The last number is the age of the set the car ends on.
 */
export function stintLine(strategy: Strategy, lapsCompleted: number): string {
  return stintsOf(strategy, lapsCompleted)
    .map(({ compound, laps }) => `${COMPOUND_LETTERS[compound]} ${laps}`)
    .join(STINT_SEPARATOR);
}

/** The Gap cell of a car disqualified under the pit rules, kept short so the cell never wraps. */
export const PIT_RULES_GAP = 'Pit rules';

/**
 * Why a car is disqualified under the two-compound rule: "Disqualified: raced on 1 compound, fewer
 * than the 2 the pit rules require."
 */
export function disqualifiedLine(compoundsRaced: number, required: number): string {
  const compounds = compoundsRaced === 1 ? 'compound' : 'compounds';
  return `Disqualified: raced on ${compoundsRaced} ${compounds}, fewer than the ${required} the pit rules require.`;
}
