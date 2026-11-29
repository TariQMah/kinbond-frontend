/** Trustline states of the bond, as the issuer's flags put them.
 *  - none: no trustline
 *  - unadmitted: trustline with no flags: new and not yet admitted, or frozen.
 *    The chain can't tell those two apart; the issuer's register can.
 *  - resting: AUTHORIZED_TO_MAINTAIN_LIABILITIES, the normal state of a holder
 *  - authorized: fully authorized; only ever true inside a transfer sandwich */
export type LineState = 'none' | 'unadmitted' | 'resting' | 'authorized';

export interface Holder {
  account: string;
  balance: bigint;
  state: Exclude<LineState, 'none'>;
}

export interface AssetStats {
  flags: { required: boolean; revocable: boolean; clawback: boolean };
  accounts: { authorized: number; resting: number; unadmitted: number };
  supply: bigint;
}

export interface PeriodInfo {
  period: number;
  root: string;
  total: bigint;
  claimed: bigint;
  recordLedger: number;
  /** unix seconds */
  deadline: number;
  swept: boolean;
}

export interface CouponClaim {
  period: number;
  holder: string;
  amount: bigint;
  proof: string[];
}

export interface AccountView {
  exists: boolean;
  bond: { balance: bigint; state: LineState };
  payout: { balance: bigint } | null;
}

/** Everything the pages read. `live.ts` talks to Horizon and Soroban RPC; tests pass a fake. */
export interface Chain {
  assetStats(): Promise<AssetStats>;
  holders(): Promise<Holder[]>;
  account(id: string): Promise<AccountView>;
  periods(): Promise<PeriodInfo[]>;
  isClaimed(period: number, holder: string): Promise<boolean>;
  holdReason(holder: string): Promise<number | null>;
  /** The holder's claim and proof for a period, or null if they have none. */
  coupon(period: number, holder: string): Promise<CouponClaim | null>;
}
