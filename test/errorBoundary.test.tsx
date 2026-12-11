import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../src/App';
import type { Chain } from '../src/chain';
import { alice, bob, cfg } from './fixtures';

const u = (n: number) => BigInt(n) * 10_000_000n;
const later = Math.floor(Date.now() / 1000) + 86_400;

function fakeChain(over: Partial<Chain> = {}): Chain {
  return {
    assetStats: async () => ({
      flags: { required: true, revocable: true, clawback: true },
      accounts: { authorized: 0, resting: 3, unadmitted: 1 },
      supply: u(100_000),
    }),
    holders: async () => [
      { account: alice.publicKey(), balance: u(750), state: 'resting' },
      { account: bob.publicKey(), balance: u(650), state: 'resting' },
    ],
    account: async () => ({ exists: true, bond: { balance: u(750), state: 'resting' }, payout: { balance: u(22) } }),
    periods: async () => [{ period: 1, root: 'ab', total: u(42), claimed: u(42), recordLedger: 5_983_171, deadline: later, swept: false }],
    isClaimed: async () => false,
    holdReason: async () => null,
    coupon: async (p, h) => ({ period: p, holder: h, amount: 225_000_000n, proof: [] }),
    ...over,
  };
}

beforeEach(() => {
  window.location.hash = '';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const go = (hash: string) => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

/** The Overview page throws while rendering, so the boundary has something to catch. */
vi.mock('../src/pages/OverviewPage', () => ({
  OverviewPage: () => {
    throw new Error('Boom from the test page');
  },
}));

describe('error boundary', () => {
  it('shows a friendly fallback when a page throws, keeps the header, and clears on navigation', async () => {
    render(<App cfg={cfg} chain={fakeChain()} />);

    const fallback = await screen.findByRole('alert');
    expect(fallback).toBeTruthy();
    expect(screen.getByText('Something went wrong on this page')).toBeTruthy();
    expect(screen.getByText('Boom from the test page')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy();

    // The header stays visible and usable while the page has failed.
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();

    // Going to another page clears the error: the fallback link sets the
    // hash, and the hashchange below is what a browser fires for it.
    fireEvent.click(within(fallback).getByRole('link', { name: 'Portfolio' }));
    go('#/portfolio');
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(screen.getByRole('link', { name: 'Portfolio' }).getAttribute('aria-current')).toBe('page');
  });
});
