import { createContext, useContext } from 'react';
import type { Config } from './config';
import type { Chain } from './chain/types';
import type { Wallet } from './wallet';

export interface AppCtx {
  cfg: Config;
  chain: Chain;
  wallet: Wallet | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  connecting: boolean;
  walletError: string | null;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside <App>');
  return c;
}
