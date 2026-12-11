import { useCallback, useMemo, useState } from 'react';
import type { Config } from './config';
import type { Chain } from './chain/types';
import { Ctx, type AppCtx } from './context';
import { connectFreighter, type Wallet } from './wallet';
import { usePage } from './router';
import { Shell } from './components/Shell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterPage } from './pages/RegisterPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { TransferPage } from './pages/TransferPage';

export function App({ cfg, chain, connectWallet = connectFreighter }: { cfg: Config; chain: Chain; connectWallet?: () => Promise<Wallet> }) {
  const page = usePage();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const connect = useCallback(async () => {
    setConnecting(true);
    setWalletError(null);
    try {
      const w = await connectWallet();
      if (w.networkPassphrase !== cfg.networkPassphrase) {
        throw new Error(`${w.name} is on another network. Switch it to ${cfg.network} and connect again.`);
      }
      setWallet(w);
    } catch (e) {
      setWalletError((e as Error).message);
    } finally {
      setConnecting(false);
    }
  }, [connectWallet, cfg]);

  const value: AppCtx = useMemo(
    () => ({ cfg, chain, wallet, connect, disconnect: () => setWallet(null), connecting, walletError }),
    [cfg, chain, wallet, connect, connecting, walletError],
  );

  return (
    <Ctx.Provider value={value}>
      <Shell page={page}>
        <ErrorBoundary key={page} page={page}>
          {page === 'overview' && <OverviewPage />}
          {page === 'register' && <RegisterPage />}
          {page === 'portfolio' && <PortfolioPage />}
          {page === 'transfer' && <TransferPage />}
        </ErrorBoundary>
      </Shell>
    </Ctx.Provider>
  );
}
