import { useEffect, useRef, useState, type FormEvent } from 'react';
import { StrKey, type Transaction } from '@stellar/stellar-sdk';
import { isAmount, show, toStroops } from '../amount';
import { useApp } from '../context';
import { useAsync } from '../useAsync';
import { buildPayment, checkRevision, requestApproval, signAndSubmit, type Intent } from '../chain/actions';
import { ConnectPrompt } from './ConnectPrompt';
import { OnboardForm } from '../components/OnboardForm';
import { CopyId } from '../components/CopyId';
import { StateBadge } from '../components/StateBadge';

type Stage =
  | { kind: 'idle' }
  | { kind: 'asking' }
  | { kind: 'review'; intent: Intent; tx: Transaction; steps: string[] }
  | { kind: 'signing' }
  | { kind: 'done'; hash: string }
  | { kind: 'refused'; text: string }
  | { kind: 'onboard'; message: string; actionUrl: string }
  | { kind: 'pending'; text: string };

type ServerStatus = 'waking' | 'ready' | 'unreachable';

export function TransferPage() {
  const { cfg, chain, wallet } = useApp();
  const addr = wallet?.address;
  const acct = useAsync(async () => (addr ? chain.account(addr) : null), [chain, addr]);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [serverStatus, setServerStatus] = useState<ServerStatus>('waking');
  const serverPinged = useRef(false);
  useEffect(() => {
    // Wake the demo approval server as soon as the page mounts, so the
    // first "Request approval" does not pay the cold-start delay. One ping
    // per page visit; the ref also keeps StrictMode's double effect run in
    // dev from pinging twice.
    if (serverPinged.current) return;
    serverPinged.current = true;
    let cancelled = false;
    fetch(`${cfg.approvalServer}/health`)
      .then((res) => {
        if (!cancelled) setServerStatus(res.ok ? 'ready' : 'unreachable');
      })
      .catch(() => {
        if (!cancelled) setServerStatus('unreachable');
      });
    return () => {
      cancelled = true;
    };
  }, [cfg.approvalServer]);

  if (!wallet) return <ConnectPrompt what={`send ${cfg.bond.code}`} />;

  const balance = acct.data?.bond.balance ?? 0n;
  const toOk = StrKey.isValidEd25519PublicKey(to.trim()) && to.trim() !== wallet.address;
  const amtOk = isAmount(amount) && toStroops(amount) <= balance;
  const serverStatusText =
    serverStatus === 'waking' ? 'waking up…' : serverStatus === 'ready' ? 'ready' : 'unreachable';

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const intent: Intent = { from: wallet.address, to: to.trim(), amount: amount.trim() };
    setStage({ kind: 'asking' });
    try {
      const plain = await buildPayment(cfg, intent);
      const r = await requestApproval(cfg, plain.toXDR());
      if (r.status === 'revised' || r.status === 'success') {
        const c = checkRevision(cfg, intent, plain, r.tx);
        setStage(c.ok ? { kind: 'review', intent, tx: c.tx, steps: c.steps } : { kind: 'refused', text: c.reason });
      } else if (r.status === 'rejected') {
        setStage({ kind: 'refused', text: `The approval server refused: ${r.error}.` });
      } else if (r.status === 'action_required') {
        setStage({ kind: 'onboard', message: r.message, actionUrl: r.action_url });
      } else {
        setStage({ kind: 'pending', text: `${r.message ?? 'Your onboarding is being reviewed'}. Try again in about ${Math.round(r.timeout / 60000)} minutes.` });
      }
    } catch (err) {
      setStage({ kind: 'refused', text: (err as Error).message });
    }
  };

  const send = async (tx: Transaction) => {
    setStage({ kind: 'signing' });
    try {
      const hash = await signAndSubmit(wallet, cfg, tx);
      setStage({ kind: 'done', hash });
      acct.reload();
    } catch (err) {
      setStage({ kind: 'refused', text: (err as Error).message });
    }
  };

  return (
    <>
      <h1>Transfer {cfg.bond.code}</h1>
      <p className="lede">
        The approval server checks the transfer and wraps it in the issuer's authorization. This page then checks the
        wrapped transaction is exactly your payment before your wallet signs anything.
      </p>
      {acct.data?.exists && (
        <p className="row">
          You hold <b>{show(balance)}</b> {cfg.bond.code} <StateBadge state={acct.data.bond.state} />
        </p>
      )}

      <div className="grid two">
        <form className="stack card" onSubmit={ask} aria-label="Transfer">
          <label>
            Receiver
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="G…" spellCheck={false} />
          </label>
          <label>
            Amount ({cfg.bond.code})
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" />
          </label>
          {to && !toOk && <span className="small" style={{ color: 'var(--danger)' }}>Enter another account's G… address.</span>}
          {amount && !amtOk && <span className="small" style={{ color: 'var(--danger)' }}>Enter an amount up to your balance.</span>}
          <div className="row">
            <button className="primary" type="submit" disabled={!toOk || !amtOk || stage.kind === 'asking' || stage.kind === 'signing'}>
              {stage.kind === 'asking' ? 'Asking the approval server…' : 'Request approval'}
            </button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Approval server: <code>{cfg.approvalServer}</code> — <span aria-live="polite">{serverStatusText}</span>
          </p>
        </form>

        <div>
          {stage.kind === 'review' && (
            <div className="card" aria-label="Review">
              <h3>Approved. Here is exactly what you'll sign:</h3>
              <ol className="steps">
                {stage.steps.map((s, i) => (
                  <li key={i} className={i === 2 ? '' : 'issuer'}>
                    {s}
                  </li>
                ))}
              </ol>
              <p className="small muted">
                Fee up to {Number(stage.tx.fee) / 1e7} XLM. Valid until{' '}
                {new Date(Number(stage.tx.timeBounds!.maxTime) * 1000).toLocaleTimeString()}. Already signed by the issuer.
              </p>
              <button className="primary" onClick={() => void send(stage.tx)}>
                Sign and submit
              </button>
            </div>
          )}
          {stage.kind === 'signing' && <div className="note-box">Waiting for your wallet, then the network…</div>}
          {stage.kind === 'done' && (
            <div className="note-box ok">
              Transfer settled. <CopyId id={stage.hash} kind="tx" />
            </div>
          )}
          {stage.kind === 'refused' && <div className="note-box error">{stage.text}</div>}
          {stage.kind === 'pending' && <div className="note-box warn">{stage.text}</div>}
          {stage.kind === 'onboard' && (
            <div className="card">
              <h3>{stage.message}</h3>
              <OnboardForm actionUrl={stage.actionUrl} />
            </div>
          )}
          {stage.kind === 'refused' && /can't be reached/.test(stage.text) && (
            <p className="small muted">
              The demo approval server runs on a free plan that sleeps when idle and can take up to a minute to wake.
              Try again shortly. To use your own, run <code>kinbond-backend</code> and open this page with{' '}
              <code>?server=http://localhost:8008</code>.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
