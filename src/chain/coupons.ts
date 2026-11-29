import type { Config } from '../config';
import type { CouponClaim } from './types';

interface ClaimJson {
  holder: string;
  amount: string;
  proof: string[];
}

/** A holder's claim for a period: from the approval server if it is up, otherwise from the
 *  snapshot published with the site (data/coupons-<period>.json). */
export async function couponFor(cfg: Config, period: number, holder: string): Promise<CouponClaim | null> {
  const fromServer = await tryJson<{ contract: string; claim: ClaimJson }>(
    `${cfg.approvalServer}/coupons/${period}?holder=${holder}`,
  );
  if (fromServer && fromServer.contract === cfg.couponDistributor) return toClaim(period, fromServer.claim);

  const file = await tryJson<{ contract: string; claims: ClaimJson[] }>(
    `${import.meta.env?.BASE_URL ?? "/"}data/coupons-${period}.json`,
  );
  // A snapshot for another deployment would carry proofs the contract rejects.
  if (!file || file.contract !== cfg.couponDistributor) return null;
  const c = file.claims.find((x) => x.holder === holder);
  return c ? toClaim(period, c) : null;
}

const toClaim = (period: number, c: ClaimJson): CouponClaim => ({
  period,
  holder: c.holder,
  amount: BigInt(c.amount),
  proof: c.proof,
});

async function tryJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
