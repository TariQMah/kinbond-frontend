import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';
import type { Chain } from '../src/chain/types';
import type { Wallet } from '../src/wallet';
import { alice, bob, cfg, sandwich } from './fixtures';

const u = (n: number) => BigInt(n) * 10_000_000n;

const chain = {
  assetStats: async () => { throw new Error('unused'); },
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

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Routes fetch by URL: Horizon account load, the approval server, Horizon submit. */
function stubNetwork(approval: unknown, submit: { ok: boolean; body: unknown } = { ok: true, body: { hash: 'f'.repeat(64) } }, health?: Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.endsWith('/health')) return health ?? json(404, {});
    if (url.endsWith(`/accounts/${alice.publicKey()}`)) return json(200, { sequence: '99' });
    if (url.endsWith('/tx-approve')) return json((approval as { status: string }).status === 'rejected' ? 400 : 200, approval);
    if (url.endsWith('/transactions')) return json(submit.ok ? 200 : 400, submit.body);
    return json(404, {});
  }));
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
    expect(screen.getByText(/You pay 25 KINB27/)).toBeTruthy();
    expect(signed).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sign and submit' }));
    expect(await screen.findByText(/Transfer settled/)).toBeTruthy();
    expect(signed).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([`POST ${cfg.approvalServer}/tx-approve`, `POST ${cfg.horizonUrl}/transactions`]);
  });

  it('never offers to sign a revision that changed the amount', async () => {
    stubNetwork({ status: 'revised', tx: sandwich({ amount: '2500', maxTime: Math.floor(Date.now() / 1000) + 300 }), message: 'ok' });
    const signed = await fill();
    expect(await screen.findByText(/Not signing: the payment amount changed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign and submit' })).toBeNull();
    expect(signed).toHaveLength(0);
  });

  it("shows the server's reason when it refuses", async () => {
    stubNetwork({ status: 'rejected', error: 'receiver is not an eligible holder of KINB27' });
    await fill();
    expect(await screen.findByText(/receiver is not an eligible holder/)).toBeTruthy();
  });

  it('turns action_required into the onboarding form', async () => {
    stubNetwork({ status: 'action_required', message: 'complete investor onboarding', action_url: 'https://approve.test/onboard?account=G', action_method: 'POST', action_fields: [] });
    await fill();
    expect(await screen.findByRole('form', { name: 'Investor onboarding' })).toBeTruthy();
  });

  it('explains a network refusal in words', async () => {
    stubNetwork(
      { status: 'revised', tx: sandwich({ maxTime: Math.floor(Date.now() / 1000) + 300 }), message: 'ok' },
      { ok: false, body: { extras: { result_codes: { transaction: 'tx_failed', operations: ['op_success', 'op_success', 'op_underfunded'] } } } },
    );
    await fill();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign and submit' }));
    expect(await screen.findByText(/refused the transaction \(op_underfunded\)/)).toBeTruthy();
  });

  it('blocks amounts above the balance before asking anyone', async () => {
    window.location.hash = '#/transfer';
    render(<App cfg={cfg} chain={chain} connectWallet={async () => ({ name: 'w', address: alice.publicKey(), networkPassphrase: cfg.networkPassphrase, signTransaction: async (x) => x })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Connect/ })[0]!);
    fireEvent.change(await screen.findByLabelText('Receiver'), { target: { value: bob.publicKey() } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '751' } });
    expect(screen.getByText(/up to your balance/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Request approval' }) as HTMLButtonElement).disabled).toBe(true);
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
