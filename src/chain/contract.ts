/** Reads from and calls the coupon distributor through Soroban RPC. */
import { Account, Address, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import type { Config } from '../config';
import type { CouponClaim, PeriodInfo } from './types';
import { fromHex, toHex } from '../hex';

/** Error codes of kinbond-contracts' `Error` enum. */
export const CONTRACT_ERRORS: Record<number, string> = {
  1: 'periods must increase',
  2: 'the amount is not valid',
  3: 'the record ledger is not in the past',
  4: 'the deadline is not in the future',
  5: 'that coupon period does not exist',
  6: 'the claim window for this period has closed',
  7: 'the claim window is still open',
  8: 'this account is on compliance hold',
  9: 'this coupon has already been claimed',
  10: 'the proof is too long',
  11: 'the proof does not match this period (wrong amount, holder or period)',
  12: 'the period would pay out more than it was funded with',
  13: 'the period has already been swept',
  14: 'no admin handover is pending',
};

export function explain(err: string): string {
  const m = /Error\(Contract, #(\d+)\)/.exec(err);
  if (m) return CONTRACT_ERRORS[Number(m[1])] ?? `contract error #${m[1]}`;
  if (/BalanceDeauthorized|#11\b/.test(err)) return 'a trustline is not authorized';
  return err.split('\n')[0] ?? err;
}

export const u32 = (n: number) => nativeToScVal(n, { type: 'u32' });

export class ContractReader {
  readonly server: rpc.Server;
  constructor(private cfg: Config) {
    this.server = new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.rpcUrl.startsWith('http://') });
  }

  /** Read-only call: simulate, never submit. Any existing account works as the source. */
  async read(method: string, args: xdr.ScVal[] = []): Promise<unknown> {
    const source = new Account(this.cfg.distributors[0] ?? this.cfg.bond.issuer, '0');
    const tx = new TransactionBuilder(source, { fee: '100', networkPassphrase: this.cfg.networkPassphrase })
      .addOperation(new Contract(this.cfg.couponDistributor).call(method, ...args))
      .setTimeout(30)
      .build();
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(explain(sim.error));
    const ret = sim.result?.retval;
    return ret ? scValToNative(ret) : undefined;
  }

  async periods(): Promise<PeriodInfo[]> {
    const last = (await this.read('last_period')) as number | undefined | null;
    if (last == null) return [];
    const out: PeriodInfo[] = [];
    // Periods only increase but may skip numbers; read the last 24 at most.
    for (let p = last; p >= 1 && out.length < 24; p--) {
      try {
        const r = (await this.read('period', [u32(p)])) as Record<string, any>;
        out.push({
          period: p,
          root: toHex(r.root as Uint8Array),
          total: BigInt(r.total),
          claimed: BigInt(r.claimed),
          recordLedger: Number(r.record_ledger),
          deadline: Number(r.deadline),
          swept: Boolean(r.swept),
        });
      } catch (e) {
        if (!/does not exist/.test(String((e as Error).message))) throw e;
      }
    }
    return out.reverse();
  }

  async isClaimed(period: number, holder: string): Promise<boolean> {
    return Boolean(await this.read('is_claimed', [u32(period), new Address(holder).toScVal()]));
  }

  async holdReason(holder: string): Promise<number | null> {
    const r = await this.read('hold_reason', [new Address(holder).toScVal()]);
    return r == null ? null : Number(r);
  }
}

export function claimOp(cfg: Config, c: CouponClaim): xdr.Operation {
  return new Contract(cfg.couponDistributor).call(
    'claim',
    u32(c.period),
    new Address(c.holder).toScVal(),
    nativeToScVal(c.amount, { type: 'i128' }),
    xdr.ScVal.scvVec(c.proof.map((h) => xdr.ScVal.scvBytes(fromHex(h)))),
  );
}
