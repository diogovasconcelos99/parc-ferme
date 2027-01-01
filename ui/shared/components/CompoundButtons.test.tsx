// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompoundButtons } from './CompoundButtons';

afterEach(cleanup);

it('offers the dry compounds only, softest first', () => {
  render(<CompoundButtons groupLabel="Starting tyre" onPick={vi.fn()} />);

  expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
    'Soft',
    'Medium',
    'Hard',
  ]);
});
