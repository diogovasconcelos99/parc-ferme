// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeasonPicker } from './SeasonPicker';

afterEach(cleanup);

describe('SeasonPicker', () => {
  it('lists the newest season first', () => {
    render(<SeasonPicker year={2028} years={[2026, 2027, 2028]} onYear={vi.fn()} />);
    const listedYears = screen.getAllByRole('option').map((option) => option.textContent);
    expect(listedYears).toEqual(['2028', '2027', '2026']);
  });
});
