/** Everything that changes chain state. Each takes a Wallet, so tests and the live check
 *  script can sign with a keypair instead of Freighter. */
import {
  Account,
  Asset,
  FeeBumpTransaction,
  Operation,
  TransactionBuilder,
  rpc,
  type OperationRecord,
  type Transaction,
} from '@stellar/stellar-sdk';
import { fromStroops, toStroops } from '../amount';
import type { Config } from '../config';
import type { Wallet } from '../wallet';
import { claimOp, explain } from './contract';
import type { CouponClaim } from './types';

export type Sep8Response =
  | { status: 'success'; tx: string; message?: string }
  | { status: 'revised'; tx: string; message: string }
  | { status: 'pending'; timeout: number; message?: string }
  | { status: 'action_required'; message: string; action_url: string; action_method: 'POST'; action_fields: string[] }
  | { status: 'rejected'; error: string };

export interface Intent {
  from: string;
  to: string;
  amount: string;
}

export const bondAsset = (cfg: Config) => new Asset(cfg.bond.code, cfg.bond.issuer);

/** Refuse to send anything if the wallet is on another network than the bond. */
export function assertNetwork(wallet: Wallet, cfg: Config): void {
  if (wallet.networkPassphrase !== cfg.networkPassphrase) {
    throw new Error(`${wallet.name} is on another network. Switch it to ${cfg.network} and connect again.`);
  }
}

async function loadAccount(cfg: Config, id: string): Promise<Account> {
  const res = await fetch(`${cfg.horizonUrl}/accounts/${id}`);
  if (res.status === 404) throw new Error('This account does not exist on the network yet. Fund it first.');
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  const a = (await res.json()) as { sequence: string };
  return new Account(id, a.sequence);
}

// ----------------------------------------------------------------- SEP-8 transfer

export async function buildPayment(cfg: Config, intent: Intent): Promise<Transaction> {
  const acct = await loadAccount(cfg, intent.from);
  return new TransactionBuilder(acct, { fee: '100', networkPassphrase: cfg.networkPassphrase })
    .addOperation(Operation.payment({ destination: intent.to, asset: bondAsset(cfg), amount: intent.amount }))
    .setTimeout(300)
    .build();
}

export async function requestApproval(cfg: Config, txXdr: string): Promise<Sep8Response> {
  let res: Response;
  try {
    res = await fetch(`${cfg.approvalServer}/tx-approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tx: txXdr }),
    });
  } catch {
    throw new Error(`The approval server at ${cfg.approvalServer} can't be reached.`);
  }
  const body = (await res.json().catch(() => null)) as Sep8Response | null;
  if (!body || typeof body.status !== 'string') throw new Error(`The approval server answered ${res.status} without a SEP-8 response.`);
  return body;
}

/** Most the portal will let a revision charge per operation (0.001 XLM). */
export const MAX_FEE_PER_OP = 10_000;
/** Longest a revision may stay valid. */
export const MAX_VALIDITY_SECS = 3600;

export type Checked = { ok: true; tx: Transaction; steps: string[] } | { ok: false; reason: string };

/**
 * The approval server's signature is the issuer's, but the transaction is still the
 * investor's: their signature would authorize anything in it. So before asking the wallet to
 * sign, check the revision is exactly the five-operation sandwich around the payment the
 * investor asked for, and nothing else.
 */
export function checkRevision(cfg: Config, intent: Intent, original: Transaction, revisedXdr: string, nowSecs = Math.floor(Date.now() / 1000)): Checked {
  const fail = (reason: string): Checked => ({ ok: false, reason: `Not signing: ${reason}.` });
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(revisedXdr, cfg.networkPassphrase);
  } catch {
    return fail('the server returned something that is not a transaction for this network');
  }
  if (parsed instanceof FeeBumpTransaction) return fail('the server returned a fee bump');
  const tx = parsed;
  if (tx.source !== intent.from) return fail('the transaction source changed');
  if (tx.sequence !== original.sequence) return fail('the sequence number changed');
  const ops = tx.operations;
  if (ops.length !== 5) return fail(`expected 5 operations, got ${ops.length}`);

  const issuer = cfg.bond.issuer;
  const amount = fromStroops(toStroops(intent.amount));
  const flagOp = (op: OperationRecord, trustor: string, open: boolean, what: string): string | null => {
    if (op.type !== 'setTrustLineFlags') return `${what} is not a trustline flag change`;
    if (op.source !== issuer) return `${what} is not from the issuer`;
    if (op.trustor !== trustor) return `${what} touches the wrong account`;
    if (op.asset.code !== cfg.bond.code || op.asset.issuer !== issuer) return `${what} touches another asset`;
    const f = op.flags as { authorized?: boolean; authorizedToMaintainLiabilities?: boolean; clawbackEnabled?: boolean };
    const want = open ? { authorized: true, maint: false } : { authorized: false, maint: true };
    if (f.authorized !== want.authorized || f.authorizedToMaintainLiabilities !== want.maint || f.clawbackEnabled !== undefined) {
      return `${what} sets unexpected flags`;
    }
    return null;
  };
  const problems = [
    flagOp(ops[0]!, intent.from, true, 'operation 1'),
    flagOp(ops[1]!, intent.to, true, 'operation 2'),
    flagOp(ops[3]!, intent.to, false, 'operation 4'),
    flagOp(ops[4]!, intent.from, false, 'operation 5'),
  ].filter((p): p is string => p !== null);
  if (problems.length) return fail(problems[0]!);

  const pay = ops[2]!;
  if (pay.type !== 'payment') return fail('operation 3 is not the payment');
  if (pay.source !== undefined && pay.source !== intent.from) return fail('the payment comes from another account');
  if (pay.destination !== intent.to) return fail('the payment goes to another account');
  if (pay.asset.code !== cfg.bond.code || pay.asset.issuer !== issuer) return fail('the payment is in another asset');
  if (pay.amount !== amount) return fail(`the payment amount changed to ${pay.amount}`);

  if (Number(tx.fee) > MAX_FEE_PER_OP * ops.length) return fail(`the fee (${tx.fee} stroops) is higher than expected`);
  const max = Number(tx.timeBounds?.maxTime ?? 0);
  if (max === 0 || max > nowSecs + MAX_VALIDITY_SECS) return fail('the transaction would stay valid too long');

  const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
  return {
    ok: true,
    tx,
    steps: [
      `The issuer opens your ${cfg.bond.code} trustline for this one transaction`,
      `The issuer opens ${short(intent.to)}'s trustline`,
      `You pay ${amount.replace(/\.?0+$/, '')} ${cfg.bond.code} to ${short(intent.to)}`,
      `The issuer closes ${short(intent.to)}'s trustline again`,
      'The issuer closes your trustline again',
    ],
  };
}

/** Submit a classic transaction to Horizon, turning result codes into words. */
export async function submitClassic(cfg: Config, signedXdr: string): Promise<string> {
  const res = await fetch(`${cfg.horizonUrl}/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ tx: signedXdr }),
  });
  const body = (await res.json()) as { hash?: string; extras?: { result_codes?: { transaction?: string; operations?: string[] } } };
  if (res.ok && body.hash) return body.hash;
  const codes = body.extras?.result_codes;
  const op = codes?.operations?.find((c) => c !== 'op_success');
  throw new Error(`The network refused the transaction (${op ?? codes?.transaction ?? res.status}).`);
}

export async function signAndSubmit(wallet: Wallet, cfg: Config, tx: Transaction): Promise<string> {
  assertNetwork(wallet, cfg);
  return submitClassic(cfg, await wallet.signTransaction(tx.toXDR(), cfg.networkPassphrase));
}

// ----------------------------------------------------------------- setup

/** One transaction opening both trustlines the portal needs: the bond, and the coupon asset. */
export async function openTrustlines(wallet: Wallet, cfg: Config, need: { bond: boolean; payout: boolean }): Promise<string> {
  assertNetwork(wallet, cfg);
  const b = new TransactionBuilder(await loadAccount(cfg, wallet.address), {
    fee: '100',
    networkPassphrase: cfg.networkPassphrase,
  }).setTimeout(180);
  if (need.bond) b.addOperation(Operation.changeTrust({ asset: bondAsset(cfg) }));
  if (need.payout) b.addOperation(Operation.changeTrust({ asset: new Asset(cfg.payout.code, cfg.payout.issuer) }));
  return signAndSubmit(wallet, cfg, b.build());
}

/** POST the SEP-8 onboarding action, with a SEP-10 token when the server uses one. */
export async function onboard(actionUrl: string, fields: Record<string, string>, token?: string | null): Promise<string> {
  const res = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(fields),
  });
  const body = (await res.json().catch(() => ({}))) as { result?: string; message?: string; error?: string };
  if (!res.ok) throw new Error(body.error ?? `The onboarding endpoint answered ${res.status}.`);
  return body.message ?? 'Submitted. The issuer reviews onboarding before you can transfer.';
}

// ----------------------------------------------------------------- coupons

export async function claim(wallet: Wallet, cfg: Config, c: CouponClaim, server = new rpc.Server(cfg.rpcUrl)): Promise<string> {
  assertNetwork(wallet, cfg);
  const acct = await server.getAccount(wallet.address);
  const built = new TransactionBuilder(acct, { fee: '100', networkPassphrase: cfg.networkPassphrase })
    .addOperation(claimOp(cfg, c))
    .setTimeout(180)
    .build();
  const sim = await server.simulateTransaction(built);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`Claim refused: ${explain(sim.error)}.`);
  const prepared = rpc.assembleTransaction(built, sim).build();
  const signed = TransactionBuilder.fromXDR(await wallet.signTransaction(prepared.toXDR(), cfg.networkPassphrase), cfg.networkPassphrase) as Transaction;
  const sent = await server.sendTransaction(signed);
  if (sent.status === 'ERROR') throw new Error('The network rejected the claim.');
  const final = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`Claim ${sent.hash} ended ${final.status}.`);
  return sent.hash;
}
