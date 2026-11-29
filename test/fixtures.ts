import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, type Transaction, type xdr } from '@stellar/stellar-sdk';
import { parseConfig, type Config } from '../src/config';

export const issuer = Keypair.random();
export const alice = Keypair.random();
export const bob = Keypair.random();

export const cfg: Config = parseConfig({
  network: 'testnet',
  networkPassphrase: Networks.TESTNET,
  horizonUrl: 'https://horizon.test',
  rpcUrl: 'https://rpc.test',
  explorer: 'https://explorer.test',
  bond: { code: 'KINB27', issuer: issuer.publicKey(), sac: 'CDPIU22MXKL7YKDAV6P6MMDUIP7SQNB2DJ34EOLVTQ5WEWC3BBMNT4L3', name: 'Test bond', couponBps: 600, periodsPerYear: 2 },
  payout: { code: 'KUSD', issuer: Keypair.random().publicKey(), sac: 'CCMQXESXOV6YIF36MUKBCVRNOEFHOMJXWB5B5UXX52E7R3QYNMIRUVZK' },
  couponDistributor: 'CDK4U3FY5HYTQIPHIA3NOR6UWLJDZALIQMM4MJJ7NOU2FCMQNCWBYO7H',
  distributors: [],
  approvalServer: 'https://approve.test',
  testnetRun: 'https://run.test',
});

export const BOND = new Asset('KINB27', issuer.publicKey());
export const NOW = 1_800_000_000;

export function plain(amount = '25'): Transaction {
  return new TransactionBuilder(new Account(alice.publicKey(), '99'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: bob.publicKey(), asset: BOND, amount }))
    .setTimebounds(0, NOW + 300)
    .build();
}

const flags = (trustor: string, open: boolean, src = issuer.publicKey()) =>
  Operation.setTrustLineFlags({
    trustor,
    asset: BOND,
    flags: open ? { authorized: true, authorizedToMaintainLiabilities: false } : { authorized: false, authorizedToMaintainLiabilities: true },
    source: src,
  });

/** The sandwich exactly as kinbond-backend builds it, with optional tampering. */
export function sandwich(opts: { ops?: xdr.Operation[]; fee?: string; maxTime?: number; seq?: string; amount?: string } = {}): string {
  const a = alice.publicKey();
  const b = bob.publicKey();
  const ops = opts.ops ?? [
    flags(a, true),
    flags(b, true),
    Operation.payment({ destination: b, asset: BOND, amount: opts.amount ?? '25' }),
    flags(b, false),
    flags(a, false),
  ];
  const tb = new TransactionBuilder(new Account(a, opts.seq ?? '99'), {
    fee: opts.fee ?? '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: opts.maxTime ?? NOW + 300 },
  });
  ops.forEach((o) => tb.addOperation(o));
  const tx = tb.build();
  tx.sign(issuer);
  return tx.toXDR();
}

export { flags };
