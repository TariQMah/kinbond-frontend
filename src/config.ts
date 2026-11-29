/** Everything the portal needs to know about one bond. Served as /kinbond.json so a
 *  deployment can point at another bond without a rebuild. */
export interface Config {
  network: 'testnet' | 'public';
  networkPassphrase: string;
  horizonUrl: string;
  rpcUrl: string;
  explorer: string;
  bond: { code: string; issuer: string; sac: string; name: string; couponBps: number; periodsPerYear: number };
  payout: { code: string; issuer: string; sac: string };
  couponDistributor: string;
  /** Issuer-side accounts holding unsold inventory (not investors). */
  distributors: string[];
  /** The SEP-8 approval server. `?server=` in the page URL overrides it, for a local backend. */
  approvalServer: string;
  testnetRun: string;
}

const G = /^G[A-Z2-7]{55}$/;
const C = /^C[A-Z2-7]{55}$/;

export function parseConfig(raw: unknown, search = ''): Config {
  const c = raw as Config;
  const bad = (what: string): never => {
    throw new Error(`kinbond.json: ${what}`);
  };
  if (!c || typeof c !== 'object') bad('not an object');
  if (c.network !== 'testnet' && c.network !== 'public') bad('network');
  if (!G.test(c.bond?.issuer ?? '') || !C.test(c.bond?.sac ?? '')) bad('bond issuer / sac');
  if (!G.test(c.payout?.issuer ?? '') || !C.test(c.payout?.sac ?? '')) bad('payout issuer / sac');
  if (!C.test(c.couponDistributor ?? '')) bad('couponDistributor');
  const override = new URLSearchParams(search).get('server');
  const server = override && /^https?:\/\/[^\s]+$/.test(override) ? override : c.approvalServer;
  return { ...c, distributors: c.distributors ?? [], approvalServer: server.replace(/\/$/, '') };
}

export async function loadConfig(): Promise<Config> {
  const res = await fetch(`${import.meta.env.BASE_URL}kinbond.json`);
  if (!res.ok) throw new Error(`could not load kinbond.json (${res.status})`);
  return parseConfig(await res.json(), window.location.search);
}
