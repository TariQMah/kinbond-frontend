/** SEP-10 sign-in: prove to the approval server that this wallet controls its account. */
import { WebAuth } from '@stellar/stellar-sdk';
import type { Config } from '../config';
import type { Wallet } from '../wallet';

export function tomlValue(toml: string, key: string): string | undefined {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm').exec(toml);
  return m?.[1];
}

/**
 * Returns a token for the wallet's account, or null when the server doesn't use SEP-10
 * (a local backend). The challenge is checked before the wallet is asked to sign: it must be
 * signed by the server's published SIGNING_KEY, have sequence 0 (so it can never be
 * submitted), name this wallet's account, and be for this server's domain.
 */
export async function login(cfg: Config, wallet: Wallet): Promise<string | null> {
  const toml = await fetch(`${cfg.approvalServer}/.well-known/stellar.toml`).then((r) => (r.ok ? r.text() : ''));
  const endpoint = tomlValue(toml, 'WEB_AUTH_ENDPOINT');
  const signingKey = tomlValue(toml, 'SIGNING_KEY');
  if (!endpoint || !signingKey) return null;

  const homeDomain = new URL(cfg.approvalServer).host;
  if (new URL(endpoint).origin !== new URL(cfg.approvalServer).origin) {
    throw new Error('The sign-in endpoint is not on the approval server. Not signing.');
  }
  const res = await fetch(`${endpoint}?account=${wallet.address}`);
  const body = (await res.json().catch(() => ({}))) as { transaction?: string; network_passphrase?: string; error?: string };
  if (!res.ok || !body.transaction) throw new Error(body.error ?? `Sign-in challenge failed (${res.status}).`);
  if (body.network_passphrase && body.network_passphrase !== cfg.networkPassphrase) {
    throw new Error('The sign-in challenge is for another network. Not signing.');
  }
  let read: ReturnType<typeof WebAuth.readChallengeTx>;
  try {
    read = WebAuth.readChallengeTx(body.transaction, signingKey, cfg.networkPassphrase, homeDomain, new URL(endpoint).host);
  } catch (e) {
    throw new Error(`The sign-in challenge is not valid, not signing: ${(e as Error).message}`);
  }
  if (read.clientAccountID !== wallet.address) throw new Error('The sign-in challenge is for another account. Not signing.');

  const signed = await wallet.signTransaction(body.transaction, cfg.networkPassphrase);
  const r2 = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transaction: signed }),
  });
  const t = (await r2.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!r2.ok || !t.token) throw new Error(t.error ?? `Sign-in failed (${r2.status}).`);
  return t.token;
}
