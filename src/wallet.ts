/** What the portal needs from a wallet. Freighter is the one adapter; tests and the live
 *  check script use a keypair-backed one. */
export interface Wallet {
  name: string;
  address: string;
  networkPassphrase: string;
  signTransaction(xdr: string, networkPassphrase: string): Promise<string>;
}

export class WalletError extends Error {}

function check<T extends { error?: { message?: string } | string }>(r: T, doing: string): T {
  if (r.error) {
    const msg = typeof r.error === 'string' ? r.error : (r.error.message ?? 'unknown error');
    throw new WalletError(`Freighter could not ${doing}: ${msg}`);
  }
  return r;
}

/** Loaded on demand so the public pages never ship a wallet library. */
export async function connectFreighter(): Promise<Wallet> {
  const api = await import('@stellar/freighter-api');
  const { isConnected } = await api.isConnected();
  if (!isConnected) throw new WalletError('Freighter is not installed in this browser. Get it from freighter.app.');
  const { address } = check(await api.requestAccess(), 'share an address');
  if (!address) throw new WalletError('Freighter did not share an address.');
  const net = check(await api.getNetworkDetails(), 'say which network it is on');
  return {
    name: 'Freighter',
    address,
    networkPassphrase: net.networkPassphrase,
    async signTransaction(xdr, networkPassphrase) {
      const r = check(await api.signTransaction(xdr, { networkPassphrase, address }), 'sign the transaction');
      return r.signedTxXdr;
    },
  };
}
