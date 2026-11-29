import { useState } from 'react';
import { show } from '../amount';
import { useApp } from '../context';
import { useAsync } from '../useAsync';
import { StateBadge, STATE_HELP } from '../components/StateBadge';
import { CopyId } from '../components/CopyId';
import { OnboardForm } from '../components/OnboardForm';
import { claim, openTrustlines } from '../chain/actions';
import { periodStatus } from './OverviewPage';
import { ConnectPrompt } from './ConnectPrompt';
import type { CouponClaim, PeriodInfo } from '../chain/types';

interface CouponRow {
  period: PeriodInfo;
  claim: CouponClaim | null;
  claimed: boolean;
}

export function PortfolioPage() {
  const { cfg, chain, wallet } = useApp();
  const addr = wallet?.address;
  const acct = useAsync(async () => (addr ? chain.account(addr) : null), [chain, addr]);
  const hold = useAsync(async () => (addr ? chain.holdReason(addr) : null), [chain, addr]);
  const coupons = useAsync(async (): Promise<CouponRow[]> => {
    if (!addr) return [];
    const periods = await chain.periods();
    return Promise.all(
      periods.map(async (p) => ({
        period: p,
        claim: await chain.coupon(p.period, addr),
        claimed: await chain.isClaimed(p.period, addr),
      })),
    );
  }, [chain, addr]);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; hash?: string } | null>(null);

  if (!wallet) return <ConnectPrompt what="see your bond position and claim coupons" />;

  const run = async (key: string, fn: () => Promise<string>, done: string) => {
    setBusy(key);
    setResult(null);
    try {
      const hash = await fn();
      setResult({ ok: true, text: done, hash });
      acct.reload();
      coupons.reload();
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const a = acct.data;
  const needBond = a?.exists && a.bond.state === 'none';
  const needPayout = a?.exists && !a.payout;

  return (
    <>
      <h1>Your portfolio</h1>
      <p className="lede">
        <CopyId id={wallet.address} label={wallet.address} />
      </p>
      {acct.error && <div className="note-box error">{acct.error}</div>}
      {a && !a.exists && (
        <div className="note-box warn">
          This account doesn't exist on {cfg.network} yet. Fund it with XLM first
          {cfg.network === 'testnet' && (
            <>
              {' '}
              (<a href={`https://friendbot.stellar.org/?addr=${wallet.address}`}>Friendbot</a>)
            </>
          )}
          .
        </div>
      )}

      {a?.exists && (
        <div className="grid two">
          <div className="card">
            <div className="muted small">{cfg.bond.code} held</div>
            <div style={{ fontSize: 28, fontWeight: 750, color: 'var(--ink)' }}>{show(a.bond.balance)}</div>
            <div className="row" style={{ marginTop: 6 }}>
              <StateBadge state={a.bond.state} />
              {hold.data != null && <span className="badge closed">Compliance hold (code {hold.data})</span>}
            </div>
            <p className="small muted" style={{ marginBottom: 0 }}>
              {STATE_HELP[a.bond.state]}
            </p>
          </div>
          <div className="card">
            <div className="muted small">{cfg.payout.code} (coupons are paid in this)</div>
            <div style={{ fontSize: 28, fontWeight: 750, color: 'var(--ink)' }}>{a.payout ? show(a.payout.balance) : '–'}</div>
            {!a.payout && <p className="small muted">You need a {cfg.payout.code} trustline to receive coupons.</p>}
          </div>
        </div>
      )}

      {(needBond || needPayout) && (
        <>
          <h2>Set up</h2>
          <div className="card">
            <p style={{ marginTop: 0 }}>
              Open {needBond && <code>{cfg.bond.code}</code>}
              {needBond && needPayout && ' and '}
              {needPayout && <code>{cfg.payout.code}</code>} trustline{needBond && needPayout ? 's' : ''} in one transaction.
            </p>
            <button
              className="primary"
              disabled={busy !== null}
              onClick={() =>
                run('trust', () => openTrustlines(wallet, cfg, { bond: !!needBond, payout: !!needPayout }), 'Trustlines opened.')
              }
            >
              {busy === 'trust' ? 'Waiting for wallet…' : 'Open trustlines'}
            </button>
          </div>
        </>
      )}

      {a?.exists && a.bond.state === 'unadmitted' && (
        <>
          <h2>Onboarding</h2>
          <div className="card">
            <p style={{ marginTop: 0 }}>
              Your trustline exists but the issuer hasn't admitted it. If you haven't onboarded yet, do it here; the
              issuer admits your trustline once you're approved.
            </p>
            <OnboardForm actionUrl={`${cfg.approvalServer}/onboard?account=${wallet.address}`} />
          </div>
        </>
      )}

      {result && (
        <div className={`note-box ${result.ok ? 'ok' : 'error'}`} style={{ marginTop: 16 }}>
          {result.text} {result.hash && <CopyId id={result.hash} kind="tx" />}
        </div>
      )}

      <h2>Coupons</h2>
      {coupons.error && <div className="note-box error">{coupons.error}</div>}
      {coupons.loading && !coupons.data && <p className="muted">Reading coupon periods…</p>}
      {coupons.data && coupons.data.length === 0 && <p className="muted">No coupon period has been opened yet.</p>}
      {coupons.data && coupons.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th className="num">Your coupon ({cfg.payout.code})</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {coupons.data.map((r) => {
                const st = couponState(r, hold.data ?? null);
                return (
                  <tr key={r.period.period}>
                    <td>{r.period.period}</td>
                    <td className="num">{r.claim ? show(r.claim.amount) : '–'}</td>
                    <td>
                      <span className={`badge ${st.badge}`}>{st.label}</span>
                    </td>
                    <td>
                      {st.canClaim && r.claim && (
                        <button
                          className="primary"
                          disabled={busy !== null}
                          onClick={() => run(`claim-${r.period.period}`, () => claim(wallet, cfg, r.claim!), `Coupon for period ${r.period.period} paid.`)}
                        >
                          {busy === `claim-${r.period.period}` ? 'Claiming…' : 'Claim'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function couponState(r: CouponRow, hold: number | null): { label: string; badge: string; canClaim: boolean } {
  if (!r.claim) return { label: 'Not on the register', badge: 'none', canClaim: false };
  if (r.claimed) return { label: 'Paid', badge: 'claimed', canClaim: false };
  if (periodStatus(r.period) !== 'open') return { label: 'Claim window closed', badge: 'closed', canClaim: false };
  if (hold !== null) return { label: 'On hold', badge: 'closed', canClaim: false };
  return { label: 'Ready to claim', badge: 'claimable', canClaim: true };
}
