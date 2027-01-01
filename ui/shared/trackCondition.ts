/** How wet the track is, in words, so every screen uses the same ones. */
import type { Career } from '../../engine';

/** The wetness from which each kind of wet tyre is the quickest, from the balance. */
export type WetTrack = Pick<
  Career['world']['balance']['tyres']['wetTrack'],
  'wetFrom' | 'veryWetFrom'
>;

/** From driest to wettest. */
const TRACK_CONDITIONS = ['dry', 'damp', 'wet', 'very-wet'] as const;
export type TrackCondition = (typeof TRACK_CONDITIONS)[number];

/** How each condition is named on screen. */
export const TRACK_CONDITION_NAMES: Readonly<Record<TrackCondition, string>> = {
  dry: 'Dry',
  damp: 'Damp',
  wet: 'Wet',
  'very-wet': 'Very wet',
};

/** What a track this wet, from 0 to 1, is called. */
export function trackConditionOf(
  wetness: number,
  { wetFrom, veryWetFrom }: WetTrack,
): TrackCondition {
  if (wetness <= 0) return 'dry';
  if (wetness < wetFrom) return 'damp';
  return wetness < veryWetFrom ? 'wet' : 'very-wet';
}

/** Whether a track is wetter in one condition than in another. */
export function isWetter(condition: TrackCondition, than: TrackCondition): boolean {
  return TRACK_CONDITIONS.indexOf(condition) > TRACK_CONDITIONS.indexOf(than);
}
