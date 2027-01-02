// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { shownText } from '../../testing/shownText';
import { StintList } from './StintList';

afterEach(cleanup);

const stints = [
  { compound: 'soft', laps: 3 },
  { compound: 'medium', laps: 12 },
  { compound: 'hard', laps: 40 },
] as const;

describe('StintList', () => {
  it('shows each stint as a badge named after its compound, then its laps', () => {
    const { container } = render(<StintList stints={stints} />);

    expect(screen.getAllByRole('img').map((badge) => badge.getAttribute('aria-label'))).toEqual([
      'Soft',
      'Medium',
      'Hard',
    ]);
    expect(shownText(container)).toBe('S3M12H40');
    expect(container.querySelector('[title]')).toBeNull();
  });

  it('shows only the latest stints when limited, with every one on hover', () => {
    const { container } = render(<StintList stints={stints} latestShown={2} />);

    expect(shownText(container)).toBe('…M12H40');
    expect(container.querySelector('[title]')?.getAttribute('title')).toBe('S 3 · M 12 · H 40');
  });

  it('has a red flag before a set fitted in a race suspension', () => {
    const [soft, medium] = stints;
    render(<StintList stints={[soft, { ...medium, fittedInSuspension: true }]} />);

    expect(screen.getAllByRole('img').map((icon) => icon.getAttribute('aria-label'))).toEqual([
      'Soft',
      'Fitted under a red flag',
      'Medium',
    ]);
  });

  it('shows a dash when there are no stints', () => {
    const { container } = render(<StintList stints={[]} />);

    expect(container.textContent).toBe('-');
  });
});
