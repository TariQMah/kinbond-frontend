import { show } from '../amount';
import { useApp } from '../context';
import { useAsync } from '../useAsync';
import { Kpi } from '../components/Kpi';
import { CopyId } from '../components/CopyId';
import { href } from '../router';
import type { PeriodInfo } from '../chain/types';

export function periodStatus(p: PeriodInfo, nowSecs = Date.now() / 1000): 'open' | 'closed' | 'swept' {
  if (p.swept) return 'swept';
  return nowSecs > p.deadline ? 'closed' : 'open';
}

const STATUS_LABEL = (p: PeriodInfo): [string, string] => {
  const st = periodStatus(p);
  if (st === 'swept') return ['Swept', 'closed'];
  if (p.claimed >= p.total) return ['Fully paid', 'claimed'];
  return st === 'open' ? ['Claims open', 'claimable'] : ['Closed', 'closed'];
};

const date = (secs: number) => new Date(secs * 1000).toISOString().slice(0, 10);

export function OverviewPage() {
  const { cfg, chain } = useApp();
  const stats = useAsync(() => chain.assetStats(), [chain]);
  const periods = useAsync(() => chain.periods(), [chain]);
  const rate = (cfg.bond.couponBps / 100).toFixed(2);
  const paid = periods.data?.reduce((s, p) => s + p.claimed, 0n);

  return (
    <>
      <h1>{cfg.bond.name}</h1>
      <p className="lede">
        <code>{cfg.bond.code}</code> pays {rate}% a year in {cfg.payout.code}, {cfg.bond.periodsPerYear === 2 ? 'twice a year' : `${cfg.bond.periodsPerYear} times a year`}.
        Only onboarded investors can hold it. Every transfer is co-signed by the issuer's SEP-8 approval server, and
        coupons are paid on-chain to whoever was on the register at the record date.
      </p>

      {stats.error && <div className="note-box error">Could not read the bond from Horizon: {stats.error}</div>}
      <div className="grid kpis">
        <Kpi label="Outstanding" value={stats.data ? show(stats.data.supply, 0) : '…'} note={`${cfg.bond.code} units`} />
        <Kpi label="Trustlines at rest" value={stats.data?.accounts.resting ?? '…'} note="Can hold it, can't move it alone" />
        <Kpi
          label="Fully authorized now"
          value={stats.data?.accounts.authorized ?? '…'}
          note="Outside a co-signed transfer this stays 0"
        />
        <Kpi label="Coupons paid" value={paid !== undefined ? show(paid) : '…'} note={`${cfg.payout.code}, all periods`} />
      </div>

      <h2>Issuer controls</h2>
      <div className="card">
        <div className="chips" aria-label="Issuer flags">
          <Flag on={stats.data?.flags.required} label="AUTH_REQUIRED" />
          <Flag on={stats.data?.flags.revocable} label="AUTH_REVOCABLE" />
          <Flag on={stats.data?.flags.clawback} label="AUTH_CLAWBACK_ENABLED" />
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Issuer <CopyId id={cfg.bond.issuer} /> · Bond contract <CopyId id={cfg.bond.sac} kind="contract" /> · Coupon
          distributor <CopyId id={cfg.couponDistributor} kind="contract" />
        </p>
      </div>

      <h2>How a transfer works</h2>
      <div className="grid two">
        <div className="card">
          <ol className="steps">
            <li>Your wallet builds a plain payment and sends it to the approval server.</li>
            <li className="issuer">The server checks both sides are eligible investors, the register is open, and the receiver stays under the holding limit.</li>
            <li className="issuer">It wraps the payment: open both trustlines, pay, close both again, and signs as the issuer.</li>
            <li>This portal checks the wrapped transaction is exactly that before your wallet signs it.</li>
          </ol>
          <p className="small" style={{ marginBottom: 0 }}>
            <a href={href('transfer')}>Make a transfer →</a>
          </p>
        </div>
        <div className="card">
          <h3>Skipping the server doesn't work</h3>
          <p className="small muted">Shown on testnet, with transaction hashes in the run record:</p>
          <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
            <li>A plain payment sent straight to the network fails with <code>op_not_authorized</code>.</li>
            <li>
              Calling the bond's Soroban contract <code>transfer</code> directly fails with <code>BalanceDeauthorizedError</code>.
            </li>
          </ul>
          <p className="small" style={{ marginBottom: 0 }}>
            <a href={cfg.testnetRun}>Testnet run record →</a>
          </p>
        </div>
      </div>

      <h2>Coupon periods</h2>
      {periods.error && <div className="note-box error">Could not read the coupon contract: {periods.error}</div>}
      {periods.data && periods.data.length === 0 && <p className="muted">No coupon period has been opened yet.</p>}
      {periods.data && periods.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Period</th>
                <th className="num">Record ledger</th>
                <th className="num">Funded ({cfg.payout.code})</th>
                <th className="num">Claimed</th>
                <th>Claims until</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {periods.data.map((p) => {
                const [label, badge] = STATUS_LABEL(p);
                return (
                  <tr key={p.period}>
                    <td>{p.period}</td>
                    <td className="num">{p.recordLedger.toLocaleString('en')}</td>
                    <td className="num">{show(p.total)}</td>
                    <td className="num">
                      {show(p.claimed)} ({p.total > 0n ? Number((p.claimed * 1000n) / p.total) / 10 : 0}%)
                    </td>
                    <td>{date(p.deadline)}</td>
                    <td>
                      <span className={`badge ${badge}`}>{label}</span>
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

function Flag({ on, label }: { on: boolean | undefined; label: string }) {
  return (
    <span className={`chip ${on ? 'on' : 'off'}`}>
      {on === undefined ? '…' : on ? '✓' : '✕'} <code>{label}</code>
    </span>
  );
}
