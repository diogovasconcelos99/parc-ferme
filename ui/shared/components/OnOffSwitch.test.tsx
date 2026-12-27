// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OnOffSwitch } from './OnOffSwitch';

afterEach(cleanup);

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('OnOffSwitch', () => {
  it('names the setting and presses the button for how it stands', () => {
    render(<OnOffSwitch label="Crashes" on={false} onChange={vi.fn()} />);

    expect(screen.getByRole('group', { name: 'Crashes' })).not.toBeNull();
    expect(button('On').getAttribute('aria-pressed')).toBe('false');
    expect(button('Off').getAttribute('aria-pressed')).toBe('true');
  });

  it('asks for the setting whose button is pressed', () => {
    const onChange = vi.fn();
    render(<OnOffSwitch label="Crashes" on onChange={onChange} />);

    fireEvent.click(button('Off'));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('holds both buttons while disabled', () => {
    render(<OnOffSwitch label="Crashes" on onChange={vi.fn()} disabled />);

    expect([button('On').disabled, button('Off').disabled]).toEqual([true, true]);
  });
});
