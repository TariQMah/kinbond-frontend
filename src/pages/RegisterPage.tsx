import { show } from '../amount';
import { useApp } from '../context';
import { useAsync } from '../useAsync';
import { CopyId } from '../components/CopyId';
import { StateBadge, STATE_HELP } from '../components/StateBadge';

export function RegisterPage() {
  const { cfg, chain } = useApp();
  const holders = useAsync(() => chain.holders(), [chain]);
  const rows = [...(holders.data ?? [])].sort((a, b) => (b.balance > a.balance ? 1 : b.balance < a.balance ? -1 : 0));
  const total = rows.reduce((s, h) => s + h.balance, 0n);

  return (
    <>
      <h1>Register</h1>
      <p className="lede">
        Every account with a {cfg.bond.code} trustline, read live from Horizon. On a coupon's record date the register
        closes, and this list is what the coupon snapshot is built from.
      </p>
      {holders.error && <div className="note-box error">Could not read holders: {holders.error}</div>}
      {holders.loading && !holders.data && <p className="muted">Loading the register…</p>}
      {holders.data && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Role</th>
                <th className="num">Balance</th>
                <th className="num">Share</th>
                <th>Trustline</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.account}>
                  <td>
                    <CopyId id={h.account} />
                  </td>
                  <td>{cfg.distributors.includes(h.account) ? 'Distributor (unsold)' : 'Investor'}</td>
                  <td className="num">{show(h.balance)}</td>
                  <td className="num">{total > 0n ? `${(Number((h.balance * 10000n) / total) / 100).toFixed(2)}%` : '–'}</td>
                  <td>
                    <StateBadge state={h.state} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">{STATE_HELP.unadmitted}</p>
    </>
  );
}
