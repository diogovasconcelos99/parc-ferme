// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../testing/dialog';
import { OffersDialog } from './OffersDialog';
import type { OfferRow, OffersView } from './offersView';

afterEach(cleanup);

const row = (overrides: Partial<OfferRow>): OfferRow => ({
  teamId: 'alpha',
  teamName: 'Alpha',
  isCurrentTeam: false,
  carRating: 91.44,
  carRank: 1,
  reliability: 0.9,
  lastPosition: 2,
  teammates: [],
  seasons: 1,
  contractUntil: 2027,
  ...overrides,
});

const view = (rows: readonly OfferRow[], lastChance = false): OffersView => ({
  year: 2027,
  driverName: 'Bea',
  rows,
  lastChance,
});

const offers = view([
  row({ teammates: [{ driverId: 'ana', name: 'Ana', overallPace: 89 }] }),
  row({
    teamId: 'beta',
    teamName: 'Beta',
    isCurrentTeam: true,
    carRating: 80,
    carRank: 3,
    reliability: 0.85,
    lastPosition: 1,
    seasons: 3,
    contractUntil: 2029,
  }),
]);

const renderView = (shown: OffersView, busy = false) => {
  const handlers = {
    onSign: vi.fn(),
    onSitOut: vi.fn(),
    onClose: vi.fn(),
    onDriver: vi.fn(),
    onTeam: vi.fn(),
  };
  render(<OffersDialog open view={shown} busy={busy} {...handlers} />);
  return handlers;
};

const offerTexts = () => screen.getAllByRole('listitem').map((item) => item.textContent);

describe('OffersDialog', () => {
  it('lists every offer in the order given, with the team info and the contract', () => {
    renderView(offers);

    expect(screen.queryByRole('heading', { name: 'Offers for 2027' })).not.toBeNull();
    expect(offerTexts()).toEqual([
      'Car1stAlphaTeammateAna 89.0Contract1 season · to 2027Last season2ndDebug91.4 · 90% relSign',
      'Car3rdBetaCurrent teamTeammateNot signed yetContract3 seasons · to 2029Last season1stDebug80.0 · 85% relSign',
    ]);
  });

  it('shows no last position for a team that did not race the finished season', () => {
    renderView(view([row({ lastPosition: null })]));

    expect(offerTexts()[0]).toContain('Last season-');
  });

  it('signs the offer picked, or sits the year out once confirmed', () => {
    const { onSign, onSitOut } = renderView(offers);

    fireEvent.click(screen.getByRole('button', { name: 'Sign for Beta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sit out the year' }));
    expect(onSitOut).not.toHaveBeenCalled();
    expect(screen.queryByText(/Bea won't race in 2027/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, sit out' }));

    expect(onSign).toHaveBeenCalledExactlyOnceWith('beta');
    expect(onSitOut).toHaveBeenCalledOnce();
  });

  it('goes back to the offers without sitting out', () => {
    const { onSitOut, onClose } = renderView(offers);

    fireEvent.click(screen.getByRole('button', { name: 'Sit out the year' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to offers' }));

    expect(screen.queryByRole('button', { name: 'Yes, sit out' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Offers for 2027' })).not.toBeNull();
    expect(onSitOut).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says so when no team made an offer, and sits the year out or waits', () => {
    const { onSitOut, onClose } = renderView(view([]));

    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'No offers for 2027' })).not.toBeNull();
    expect(screen.queryByText(/No team has offered Bea a seat for 2027/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Decide later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sit out the year' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSitOut).toHaveBeenCalledOnce();
  });

  it('opens teams and teammates, and closes without deciding', () => {
    const { onTeam, onDriver, onClose, onSign, onSitOut } = renderView(offers);

    fireEvent.click(screen.getByRole('button', { name: 'Alpha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decide later' }));

    expect(onTeam).toHaveBeenCalledExactlyOnceWith('alpha');
    expect(onDriver).toHaveBeenCalledExactlyOnceWith('ana');
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSign).not.toHaveBeenCalled();
    expect(onSitOut).not.toHaveBeenCalled();
  });

  it('disables every decision while a save is being written', () => {
    renderView(offers, true);

    for (const name of ['Sign for Alpha', 'Sign for Beta', 'Sit out the year', 'Decide later']) {
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true);
    }
  });

  describe('in the last winter to find a seat', () => {
    it('warns that sitting out means retiring', () => {
      const { onSitOut } = renderView(view(offers.rows, true));

      expect(screen.queryByText(/on the market for the last time/)).not.toBeNull();
      expect(screen.queryByRole('button', { name: 'Sit out the year' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Sit out and retire' }));
      expect(onSitOut).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Yes, retire' }));
      expect(onSitOut).toHaveBeenCalledOnce();
    });

    it('says the career is over when no team made an offer, with one way on', () => {
      const { onSitOut } = renderView(view([], true));

      expect(screen.queryByRole('heading', { name: 'Your career is over' })).not.toBeNull();
      expect(screen.queryByText(/They retire, and the career goes on without them/)).not.toBeNull();
      expect(screen.queryByRole('button', { name: 'Decide later' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      expect(onSitOut).toHaveBeenCalledOnce();
    });
  });
});
