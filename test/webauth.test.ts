// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Keypair, Networks, TransactionBuilder, WebAuth } from '@stellar/stellar-sdk';
import { login, tomlValue } from '../src/chain/webauth';
import type { Wallet } from '../src/wallet';
import { cfg } from './fixtures';

const server = Keypair.random();
const host = new URL(cfg.approvalServer).host;
const endpoint = `${cfg.approvalServer}/auth`;

function wallet(kp: Keypair) {
  const calls: string[] = [];
  const w: Wallet = {
    name: 'test',
    address: kp.publicKey(),
    networkPassphrase: Networks.TESTNET,
    signTransaction: async (xdr) => {
      calls.push(xdr);
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
  return { w, calls };
}

/** A fake SEP-10 server: `signer` signs the challenges it hands out. */
function stub(opts: { toml?: string; signer?: Keypair; challengeFor?: (a: string) => string } = {}) {
  const posted: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    if (url.endsWith('/.well-known/stellar.toml')) {
      return new Response(opts.toml ?? `WEB_AUTH_ENDPOINT = "${endpoint}"\nSIGNING_KEY = "${server.publicKey()}"\n`);
    }
    if (url.startsWith(`${endpoint}?account=`)) {
      const account = new URL(url).searchParams.get('account')!;
      const tx = opts.challengeFor
        ? opts.challengeFor(account)
        : WebAuth.buildChallengeTx(opts.signer ?? server, account, host, 300, Networks.TESTNET, host);
      return json(200, { transaction: tx, network_passphrase: Networks.TESTNET });
    }
    if (url === endpoint && init?.method === 'POST') {
      posted.push(JSON.parse(String(init.body)).transaction);
      return json(200, { token: 'tok-123' });
    }
    return json(404, {});
  }));
  return posted;
}

afterEach(() => vi.unstubAllGlobals());

describe('SEP-10 login', () => {
  it('signs a genuine challenge once and returns the token', async () => {
    const posted = stub();
    const kp = Keypair.random();
    const { w, calls } = wallet(kp);
    expect(await login(cfg, w)).toBe('tok-123');
    expect(calls).toHaveLength(1);
    // What went back is the server's challenge plus our signature
    const back = TransactionBuilder.fromXDR(posted[0]!, Networks.TESTNET);
    expect(back.signatures).toHaveLength(2);
  });

  it('returns null when the server has no SEP-10 (a local backend)', async () => {
    stub({ toml: 'NETWORK_PASSPHRASE = "x"\n' });
    expect(await login(cfg, wallet(Keypair.random()).w)).toBeNull();
  });

  it('never asks the wallet to sign a challenge from another key', async () => {
    stub({ signer: Keypair.random() });
    const { w, calls } = wallet(Keypair.random());
    await expect(login(cfg, w)).rejects.toThrow(/not valid, not signing/);
    expect(calls).toHaveLength(0);
  });

  it('never signs a challenge for another account', async () => {
    const other = Keypair.random().publicKey();
    stub({ challengeFor: () => WebAuth.buildChallengeTx(server, other, host, 300, Networks.TESTNET, host) });
    const { w, calls } = wallet(Keypair.random());
    await expect(login(cfg, w)).rejects.toThrow(/another account/);
    expect(calls).toHaveLength(0);
  });

  it('refuses a sign-in endpoint on another origin', async () => {
    stub({ toml: `WEB_AUTH_ENDPOINT = "https://evil.test/auth"\nSIGNING_KEY = "${server.publicKey()}"\n` });
    const { w, calls } = wallet(Keypair.random());
    await expect(login(cfg, w)).rejects.toThrow(/not on the approval server/);
    expect(calls).toHaveLength(0);
  });

  it('reads toml values', () => {
    expect(tomlValue('A = "1"\n  SIGNING_KEY = "GX"\n', 'SIGNING_KEY')).toBe('GX');
    expect(tomlValue('A = "1"', 'SIGNING_KEY')).toBeUndefined();
  });
});
