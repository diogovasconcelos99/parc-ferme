// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

afterEach(cleanup);

describe('Button', () => {
  it('is a secondary button that never submits a form', () => {
    render(<Button>Back</Button>);
    const button = screen.getByRole('button', { name: 'Back' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.dataset.variant).toBe('secondary');
  });

  it('passes its variant, state and click on to the button', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        Next race
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Next race' });
    fireEvent.click(button);
    expect(button.dataset.variant).toBe('primary');
    expect(onClick).toHaveBeenCalledOnce();
  });
});
