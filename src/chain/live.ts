import type { Config } from '../config';
import type { Chain } from './types';
import { account, assetStats, holders } from './horizon';
import { ContractReader } from './contract';
import { couponFor } from './coupons';

export function liveChain(cfg: Config): Chain {
  const reader = new ContractReader(cfg);
  return {
    assetStats: () => assetStats(cfg),
    holders: () => holders(cfg),
    account: (id) => account(cfg, id),
    periods: () => reader.periods(),
    isClaimed: (p, h) => reader.isClaimed(p, h),
    holdReason: (h) => reader.holdReason(h),
    coupon: (p, h) => couponFor(cfg, p, h),
  };
}
