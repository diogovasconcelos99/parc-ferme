import { COMPOUND_LETTERS, COMPOUND_NAMES } from '../shared/compounds';
import type { TyreCompound } from '../../engine';

const COMPOUNDS = Object.keys(COMPOUND_NAMES) as TyreCompound[];

/**
 * An element's text the way a user sees it: each tyre badge, whose letter is drawn and not text,
 * reads as that letter. Not used by the app.
 */
export function shownText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const compound of COMPOUNDS) {
    for (const badge of copy.querySelectorAll(
      `[role="img"][aria-label="${COMPOUND_NAMES[compound]}"]`,
    )) {
      badge.replaceWith(COMPOUND_LETTERS[compound]);
    }
  }
  return copy.textContent;
}
