import { expect, it } from 'vitest';
import { isWetter, trackConditionOf } from './trackCondition';

const wetTrack = { wetFrom: 0.25, veryWetFrom: 0.65 };

it('names the track from the wetness each wet tyre becomes the quickest at', () => {
  expect([0, 0.01, 0.24, 0.25, 0.64, 0.65, 1].map((w) => trackConditionOf(w, wetTrack))).toEqual([
    'dry',
    'damp',
    'damp',
    'wet',
    'wet',
    'very-wet',
    'very-wet',
  ]);
});

it('knows which of two conditions is the wetter', () => {
  expect(isWetter('very-wet', 'wet')).toBe(true);
  expect(isWetter('damp', 'damp')).toBe(false);
  expect(isWetter('dry', 'damp')).toBe(false);
});
