// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DriverBadgeFacts } from '../driverBadges';
import { BadgeIcons } from './DriverBadges';
import { DriverBadgesContext } from './DriverBadgesContext';
import { DriverLink } from './DriverLink';

afterEach(cleanup);

const none: DriverBadgeFacts = {
  real: false,
  rookie: false,
  titles: 0,
  defendingChampion: false,
};

const labels = (facts: Partial<DriverBadgeFacts>) => {
  cleanup();
  render(<BadgeIcons {...none} {...facts} />);
  return screen.queryAllByRole('img').map((icon) => icon.getAttribute('aria-label'));
};

describe('BadgeIcons', () => {
  it('draws one icon for each fact', () => {
    expect(labels({})).toEqual([]);
    expect(labels({ real: true, rookie: true })).toEqual(['Real-life driver', 'Rookie']);
    expect(labels({ titles: 1 })).toEqual(['Champion']);
  });

  it('crowns a defending champion, adding the trophy from their second title', () => {
    expect(labels({ titles: 1, defendingChampion: true })).toEqual(['Defending champion']);
    expect(labels({ titles: 3, defendingChampion: true })).toEqual([
      'Defending champion',
      '3-time champion',
    ]);
  });
});

describe('DriverLink', () => {
  it("adds the badges looked up for its driver, outside the link's name", () => {
    const lookup = vi.fn(() => ({ ...none, rookie: true }));
    render(
      <DriverBadgesContext value={lookup}>
        <DriverLink driverId="ana" name="Ana" onDriver={vi.fn()} />
      </DriverBadgesContext>,
    );

    expect(lookup).toHaveBeenCalledWith('ana');
    expect(screen.getByRole('button', { name: 'Ana' }).textContent).toBe('Ana');
    expect(screen.queryByRole('img', { name: 'Rookie' })).not.toBeNull();
  });

  it('leaves the badges out where asked to', () => {
    render(
      <DriverBadgesContext value={() => ({ ...none, rookie: true })}>
        <DriverLink driverId="ana" name="Ana" onDriver={vi.fn()} showBadges={false} />
      </DriverBadgesContext>,
    );

    expect(screen.queryByRole('img')).toBeNull();
  });
});
