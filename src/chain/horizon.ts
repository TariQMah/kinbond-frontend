import { toStroops } from '../amount';
import type { Config } from '../config';
import type { AccountView, AssetStats, Holder, LineState } from './types';

interface Balance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  is_authorized?: boolean;
  is_authorized_to_maintain_liabilities?: boolean;
}

export function lineState(b: Balance | undefined): LineState {
  if (!b) return 'none';
  if (b.is_authorized) return 'authorized';
  if (b.is_authorized_to_maintain_liabilities) return 'resting';
  return 'unadmitted';
}

const find = (bs: Balance[], code: string, issuer: string) =>
  bs.find((b) => b.asset_code === code && b.asset_issuer === issuer);

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  return (await res.json()) as T;
}

export async function assetStats(cfg: Config): Promise<AssetStats> {
  const r = await get<{ _embedded: { records: any[] } }>(
    `${cfg.horizonUrl}/assets?asset_code=${cfg.bond.code}&asset_issuer=${cfg.bond.issuer}`,
  );
  const a = r._embedded.records[0];
  if (!a) throw new Error(`${cfg.bond.code} has not been issued on this network`);
  const bal = a.balances ?? {};
  return {
    flags: {
      required: !!a.flags?.auth_required,
      revocable: !!a.flags?.auth_revocable,
      clawback: !!a.flags?.auth_clawback_enabled,
    },
    accounts: {
      authorized: a.accounts?.authorized ?? 0,
      resting: a.accounts?.authorized_to_maintain_liabilities ?? 0,
      unadmitted: a.accounts?.unauthorized ?? 0,
    },
    supply:
      toStroops(bal.authorized ?? '0') +
      toStroops(bal.authorized_to_maintain_liabilities ?? '0') +
      toStroops(bal.unauthorized ?? '0') +
      toStroops(a.contracts_amount ?? '0') +
      toStroops(a.claimable_balances_amount ?? '0'),
  };
}

export async function holders(cfg: Config): Promise<Holder[]> {
  const out: Holder[] = [];
  let url = `${cfg.horizonUrl}/accounts?asset=${cfg.bond.code}:${cfg.bond.issuer}&limit=200&order=asc`;
  for (let pages = 0; pages < 50; pages++) {
    const page = await get<{ _embedded: { records: { account_id: string; balances: Balance[] }[] }; _links: { next: { href: string } } }>(url);
    for (const r of page._embedded.records) {
      const b = find(r.balances, cfg.bond.code, cfg.bond.issuer);
      const state = lineState(b);
      if (b && state !== 'none') out.push({ account: r.account_id, balance: toStroops(b.balance), state });
    }
    if (page._embedded.records.length < 200) break;
    url = page._links.next.href;
  }
  return out;
}

export async function account(cfg: Config, id: string): Promise<AccountView> {
  const res = await fetch(`${cfg.horizonUrl}/accounts/${id}`);
  if (res.status === 404) return { exists: false, bond: { balance: 0n, state: 'none' }, payout: null };
  if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
  const { balances } = (await res.json()) as { balances: Balance[] };
  const b = find(balances, cfg.bond.code, cfg.bond.issuer);
  const p = find(balances, cfg.payout.code, cfg.payout.issuer);
  return {
    exists: true,
    bond: { balance: b ? toStroops(b.balance) : 0n, state: lineState(b) },
    payout: p ? { balance: toStroops(p.balance) } : null,
  };
}
