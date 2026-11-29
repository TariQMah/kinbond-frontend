import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';
import type { Chain } from '../src/chain/types';
import type { Wallet } from '../src/wallet';
import { alice, bob, cfg, sandwich } from './fixtures';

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

const wallet: Wallet = {
  name: 'Test wallet',
  address: alice.publicKey(),
  networkPassphrase: cfg.networkPassphrase,
  signTransaction: vi.fn(async (x: string) => x),
};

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

describe('overview', () => {
  it('shows supply, the zero-authorized invariant, issuer flags and coupon periods', async () => {
    render(<App cfg={cfg} chain={fakeChain()} />);
    expect(await screen.findByText('100,000')).toBeTruthy();
    expect(screen.getByText('Fully authorized now').parentElement?.textContent).toMatch(/0Outside a co-signed transfer/);
    expect(screen.getAllByText('✓')).toHaveLength(3);
    expect(await screen.findByText('5,983,171')).toBeTruthy();
    expect(screen.getByText(/42\.00 \(100%\)/)).toBeTruthy();
  });

  it('says so when Horizon is down instead of showing zeros', async () => {
    render(<App cfg={cfg} chain={fakeChain({ assetStats: async () => { throw new Error('Horizon answered 503'); } })} />);
    expect(await screen.findByText(/Could not read the bond from Horizon: Horizon answered 503/)).toBeTruthy();
  });
});

describe('register', () => {
  it('lists holders by balance with their share', async () => {
    go('#/register');
    render(<App cfg={cfg} chain={fakeChain()} />);
    expect(await screen.findByText('750.00')).toBeTruthy();
    const rows = screen.getAllByRole('row');
    expect(rows[1]!.textContent).toMatch(/750\.00.*53\.57%.*At rest/);
    expect(rows[2]!.textContent).toMatch(/650\.00/);
  });
});

describe('portfolio', () => {
  it('asks for a wallet first', async () => {
    go('#/portfolio');
    render(<App cfg={cfg} chain={fakeChain()} />);
    expect(screen.getByRole('heading', { name: 'Connect a wallet' })).toBeTruthy();
  });

  it('refuses a wallet on the wrong network', async () => {
    go('#/portfolio');
    render(<App cfg={cfg} chain={fakeChain()} connectWallet={async () => ({ ...wallet, networkPassphrase: 'Public Global Stellar Network ; September 2015' })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Connect/ })[0]!);
    expect(await screen.findByText(/on another network/)).toBeTruthy();
  });

  it('shows the position and a claimable coupon', async () => {
    go('#/portfolio');
    render(<App cfg={cfg} chain={fakeChain()} connectWallet={async () => wallet} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Connect/ })[0]!);
    expect(await screen.findByText('Ready to claim')).toBeTruthy();
    expect(screen.getByText('22.50')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Claim' })).toBeTruthy();
  });

  it('offers onboarding when the trustline is not admitted, and no claim when on hold', async () => {
    go('#/portfolio');
    const chain = fakeChain({
      account: async () => ({ exists: true, bond: { balance: 0n, state: 'unadmitted' }, payout: null }),
      holdReason: async () => 1,
    });
    render(<App cfg={cfg} chain={chain} connectWallet={async () => wallet} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Connect/ })[0]!);
    expect(await screen.findByRole('form', { name: 'Investor onboarding' })).toBeTruthy();
    expect(await screen.findByText('On hold')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Claim' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open trustlines' })).toBeTruthy();
  });
});
