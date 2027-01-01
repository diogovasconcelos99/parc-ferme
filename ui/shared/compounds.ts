/** How tyre compounds and stints are written on screen, so every screen writes them the same way. */
import type { Stint, TyreCompound } from '../../engine';

/** How each compound is named on screen. */
export const COMPOUND_NAMES: Readonly<Record<TyreCompound, string>> = {
  soft: 'Soft',
  medium: 'Medium',
  hard: 'Hard',
  intermediate: 'Intermediate',
  wet: 'Full wet',
};

/** The compounds for a wet track, the one for the least water first. */
export const WET_COMPOUNDS: readonly TyreCompound[] = ['intermediate', 'wet'];

/** The letter that stands for each compound where there is no room for its name. */
export const COMPOUND_LETTERS: Readonly<Record<TyreCompound, string>> = {
  soft: 'S',
  medium: 'M',
  hard: 'H',
  intermediate: 'I',
  wet: 'W',
};

/** Stints as one line of plain text, for a hover title: "S 26 · M 32". */
export function stintLine(stints: readonly Stint[]): string {
  return stints.map(({ compound, laps }) => `${COMPOUND_LETTERS[compound]} ${laps}`).join(' · ');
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
