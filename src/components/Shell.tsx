import type { ReactNode } from 'react';
import { useApp } from '../context';
import { href, type Page } from '../router';
import { useTheme } from '../theme';
import { Logo } from './Logo';
import { short } from './CopyId';

const NAV: [Page, string][] = [
  ['overview', 'Overview'],
  ['register', 'Register'],
  ['portfolio', 'Portfolio'],
  ['transfer', 'Transfer'],
];

export function Shell({ page, children }: { page: Page; children: ReactNode }) {
  const { cfg, wallet, connect, disconnect, connecting } = useApp();
  const [theme, cycle] = useTheme();
  return (
    <>
      {cfg.network === 'testnet' && (
        <div className="banner">Testnet demo. Not an offer of securities, not audited, no real funds.</div>
      )}
      <header className="top">
        <div className="wrap">
          <a className="brand" href={href('overview')}>
            <Logo />
            kinbond
          </a>
          <nav className="main" aria-label="Main">
            {NAV.map(([p, label]) => (
              <a key={p} href={href(p)} aria-current={p === page ? 'page' : undefined}>
                {label}
              </a>
            ))}
          </nav>
          <div className="top-actions">
            <button type="button" className="ghost" onClick={cycle} aria-label={`Theme: ${theme}. Change theme`}>
              {theme === 'system' ? 'Auto' : theme === 'light' ? 'Light' : 'Dark'}
            </button>
            {wallet ? (
              <button type="button" onClick={disconnect} title={`${wallet.address} (click to disconnect)`}>
                <span className="mono">{short(wallet.address)}</span>
              </button>
            ) : (
              <button type="button" className="primary" onClick={() => void connect()} disabled={connecting}>
                {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </div>
        </div>
      </header>
      <main>
        <div className="wrap">{children}</div>
      </main>
      <footer>
        <div className="wrap">
          <span>Kinbond: open-source rails for diaspora bonds on Stellar.</span>
          <span>
            <a href="https://github.com/kinbond">GitHub</a> · <a href={cfg.testnetRun}>Testnet run record</a>
          </span>
        </div>
      </footer>
    </>
  );
}
