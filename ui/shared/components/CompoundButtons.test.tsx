// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

it('offers the compounds it is given, called what it is told, with the one picked pressed', () => {
  const onPick = vi.fn();
  render(
    <CompoundButtons
      groupLabel="Box this lap for"
      compounds={['hard', 'intermediate', 'wet']}
      value="intermediate"
      labelOf={(compound) => `Box for ${compound}`}
      onPick={onPick}
    />,
  );
  const buttons = screen.getAllByRole('button');

  expect(
    buttons.map((button) => [
      button.getAttribute('aria-label'),
      button.getAttribute('aria-pressed'),
    ]),
  ).toEqual([
    ['Box for hard', 'false'],
    ['Box for intermediate', 'true'],
    ['Box for wet', 'false'],
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Box for wet' }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith('wet');
});
