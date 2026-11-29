import type { LineState } from '../chain/types';

export const STATE_LABEL: Record<LineState, string> = {
  resting: 'At rest',
  authorized: 'Mid-transfer',
  unadmitted: 'Not admitted / frozen',
  none: 'No trustline',
};

export const STATE_HELP: Record<LineState, string> = {
  resting: 'Holds the bond and receives coupons. Can only move it in a transfer the issuer co-signs.',
  authorized: 'Fully authorized. Outside a transfer sandwich this should never be seen.',
  unadmitted: 'A trustline with no flags: either waiting for the issuer to admit it, or frozen. The chain cannot tell which; the issuer\'s register can.',
  none: 'No trustline to the bond yet.',
};

export function StateBadge({ state }: { state: LineState }) {
  return (
    <span className={`badge ${state}`} title={STATE_HELP[state]}>
      {STATE_LABEL[state]}
    </span>
  );
}
