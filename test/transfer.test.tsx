import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';
import type { Chain } from '../src/chain/types';
import type { Wallet } from '../src/wallet';
import { alice, bob, cfg, sandwich } from './fixtures';

const u = (n: number) => BigInt(n) * 10_000_000n;

const chain = {
  assetStats: async () => {
    throw new Error('unused');
  },
  holders: async () => [],
  account: async () => ({ exists: true, bond: { balance: u(750), state: 'resting' }, payout: null }),
  periods: async () => [],
  isClaimed: async () => false,
  holdReason: async () => null,
  coupon: async () => null,
} as unknown as Chain;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/* Routes fetch by URL: Horizon account load, the approval server, Horizon submit. */
function stubNetwork(
  approval: unknown,
  submit: { ok: boolean; body: unknown } = { ok: true, body: { hash: 'f'.repeat(64) } },
  health?: Promise<Response>,
) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/health')) return health ?? json(404, {});
      if (url.endsWith(`/accounts/${alice.publicKey()}`)) return json(200, { sequence: '99' });
      if (url.endsWith('/tx-approve')) return json((approval as { status: string }).status === 'rejected' ? 400 : 200, approval);
      if (url.endsWith('/transactions')) return json(submit.ok ? 200 : 400, submit.body);
      return json(404, {});
    }),
  );
  return calls;
}

async function openTransfer() {
  window.location.hash = '#/transfer';
  const signed: string[] = [];
  const wallet: Wallet = {
    name: 'Test wallet',
    address: alice.publicKey(),
    networkPassphrase: cfg.networkPassphrase,
    signTransaction: async (x) => {
      signed.push(x);
      return x;
    },
  };
  render(<App cfg={cfg} chain={chain} connectWallet={async () => wallet} />);
  fireEvent.click(screen.getAllByRole('button', { name: /Connect/ })[0]!);
  await screen.findByLabelText('Receiver');
  return signed;
}

async function fill(amount = '25') {
  const signed = await openTransfer();
  fireEvent.change(screen.getByLabelText('Receiver'), { target: { value: bob.publicKey() } });
  fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: amount } });
  fireEvent.click(screen.getByRole('button', { name: 'Request approval' }));
  return signed;
}

describe('transfer', () => {
  it('shows the checked sandwich, signs only after the user confirms, and submits', async () => {
    // sequence 99 on Horizon -> both the built payment and the fixture sandwich use 100
    const calls = stubNetwork({ status: 'revised', tx: sandwich({ maxTime: Math.floor(Date.now() / 1000) + 300 }), message: 'ok' });
    const signed = await fill();
    expect(await screen.findByText(/Here is exactly what you'll sign/)).toBeTruthy();
    expect(screen.getByText('You pay 25 KINB27')).toBeTruthy();
    expect(signed).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sign and submit' }));
    expect(await screen.findByText(/Transfer settled/)).toBeTruthy();
    expect(signed).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([
      `POST ${cfg.approvalServer}/tx-approve`,
      `POST ${cfg.horizonUrl}/transactions`,
    ]);
  });

  it('refuses the transfer if the server can not sign it', async () => {
    const approval = await sandwich({});
    const calls = stubNetwork({ status: 'revised', tx: approval, message: 'ok' });
    await fill('1000');
    expect(await screen.findByText(/Enter an amount up to your balance/)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/transactions'))).toBe(false);
  });

  it('refuses the transfer if the server signs a different amount', async () => {
    const tx = await sandwich({ amount: '99', maxTime: Math.floor(Date.now() / 1000) + 300 });
    const calls = stubNetwork({ status: 'revised', tx, message: 'ok' });
    await fill('1');
    expect(await screen.findByText(/approved amount 99.0000000 KINB27 does not match your amount 1.0000000 KINB27/)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/transactions'))).toBe(false);
  });

  it('refuses the transfer if the server signs a different receiver', async () => {
    const tx = await sandwich({ receiver: alice.publicKey(), maxTime: Math.floor(Date.now() / 1000) + 300 });
    const calls = stubNetwork({ status: 'revised', tx, message: 'ok' });
    await fill('1');
    expect(await screen.findByText(/approved receiver .* does not match your receiver/)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/transactions'))).toBe(false);
  });

  it('refuses the transfer if the server rejects it', async () => {
    const calls = stubNetwork({ status: 'rejected', error: 'issuer: policy', tx: 'AAAA' });
    await fill('1');
    expect(await screen.findByText(/The approval server refused: issuer: policy/)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/transactions'))).toBe(false);
  });

  it('refuses the transfer if the server is unreachable', async () => {
    const calls = stubNetwork(null, { ok: false, body: { extras: { result_codes: { transaction: 'tx_bad_seq' } } } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`);
        if (url.includes('/accounts/')) return new Response('{}', { status: 200 });
        throw new Error('offline');
      }),
    );
    await fill('1');
    expect(await screen.findByText(/can't be reached/)).toBeTruthy();
    expect(await screen.findByText(/can take up to a minute to wake/)).toBeTruthy();
    expect(calls.some((c) => c.endsWith('/transactions'))).toBe(false);
  });

  it('wakes the approval server on mount and shows its status', async () => {
    let resolveHealth: (res: Response) => void;
    const health = new Promise<Response>((resolve) => {
      resolveHealth = resolve;
    });
    const calls = stubNetwork(null, undefined, health);
    await openTransfer();
    // While /health is still pending, the status says the server is waking up.
    expect(screen.getByText('waking up…')).toBeTruthy();
    // Exactly one ping per page visit.
    expect(calls.filter((c) => c.endsWith('/health'))).toHaveLength(1);
    // Once the server answers, the status flips to ready.
    resolveHealth!(json(200, { ok: true }));
    expect(await screen.findByText('ready')).toBeTruthy();
    expect(calls.filter((c) => c.endsWith('/health'))).toHaveLength(1);
  });

  it('shows unreachable when the approval server cannot be reached', async () => {
    let rejectHealth: (err: Error) => void;
    const health = new Promise<Response>((_resolve, reject) => {
      rejectHealth = reject;
    });
    const calls = stubNetwork(null, undefined, health);
    await openTransfer();
    expect(screen.getByText('waking up…')).toBeTruthy();
    rejectHealth!(new Error('offline'));
    expect(await screen.findByText('unreachable')).toBeTruthy();
    expect(calls.filter((c) => c.endsWith('/health'))).toHaveLength(1);
  });
});
