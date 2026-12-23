// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarLayout } from './SidebarLayout';

afterEach(cleanup);

const setup = ({ busy = false, withDebug = true } = {}) => {
  const callbacks = { onShow: vi.fn(), onSimSeasons: vi.fn() };
  render(
    <SidebarLayout
      current="records"
      onShow={callbacks.onShow}
      onSimSeasons={withDebug ? callbacks.onSimSeasons : undefined}
      busy={busy}
    >
      <p>The open screen</p>
    </SidebarLayout>,
  );
  return callbacks;
};

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('SidebarLayout', () => {
  it.each([
    ['Calendar', 'calendar'],
    ['Standings', 'standings'],
    ['Free agents', 'free-agents'],
    ['Rookies', 'rookies'],
    ['Retired drivers', 'retired-drivers'],
    ['Transfers', 'transfers'],
    ['History', 'history'],
    ['Records', 'records'],
    ['Main menu', 'menu'],
  ])('%s shows %s', (name, shown) => {
    const { onShow } = setup();

    click(name);

    expect(onShow).toHaveBeenCalledExactlyOnceWith(shown);
  });

  it('marks only the open screen, beside its content', () => {
    setup();

    const marked = screen.getAllByRole('button').filter((b) => b.ariaCurrent === 'page');
    expect(marked.map((b) => b.textContent)).toEqual(['Records']);
    expect(screen.getByRole('main').textContent).toBe('The open screen');
  });

  it('runs the debug simulation, unless busy', () => {
    const { onSimSeasons } = setup();
    click('Sim 10 seasons (debug)');
    expect(onSimSeasons).toHaveBeenCalledOnce();
    cleanup();

    const busy = setup({ busy: true });
    click('Sim 10 seasons (debug)');
    expect(busy.onSimSeasons).not.toHaveBeenCalled();
  });

  it('offers no debug simulation when there is none to run', () => {
    setup({ withDebug: false });

    expect(screen.queryByRole('button', { name: 'Sim 10 seasons (debug)' })).toBeNull();
  });
});
