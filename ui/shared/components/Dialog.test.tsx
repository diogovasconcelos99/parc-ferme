// @vitest-environment jsdom
import '../../testing/dialog';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

afterEach(cleanup);

const dialogWith = (open: boolean, onClose: () => void) => (
  <Dialog open={open} title="Box now?" onClose={onClose} actions={<button>Stay out</button>}>
    <p>The tyres are worn.</p>
  </Dialog>
);

describe('Dialog', () => {
  it('is shown, named by its title, only while open', () => {
    const { rerender } = render(dialogWith(false, vi.fn()));
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(dialogWith(true, vi.fn()));
    expect(screen.queryByRole('dialog', { name: 'Box now?' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Stay out' })).not.toBeNull();

    rerender(dialogWith(false, vi.fn()));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reports being dismissed by the player, but not being closed by its caller', () => {
    const onClose = vi.fn();
    const { rerender } = render(dialogWith(true, onClose));

    /* What the browser does on Escape. */
    fireEvent(screen.getByRole('dialog'), new Event('close'));
    expect(onClose).toHaveBeenCalledOnce();

    rerender(dialogWith(false, onClose));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
