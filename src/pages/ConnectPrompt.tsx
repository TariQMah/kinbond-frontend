import { useApp } from '../context';

export function ConnectPrompt({ what }: { what: string }) {
  const { connect, connecting, walletError, cfg } = useApp();
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h1 style={{ fontSize: 22 }}>Connect a wallet</h1>
      <p className="muted">
        Connect Freighter, set to {cfg.network}, to {what}.
      </p>
      <button className="primary" onClick={() => void connect()} disabled={connecting}>
        {connecting ? 'Connecting…' : 'Connect Freighter'}
      </button>
      {walletError && (
        <div className="note-box error" style={{ marginTop: 12 }}>
          {walletError}
        </div>
      )}
    </div>
  );
}
