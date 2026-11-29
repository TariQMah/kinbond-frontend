// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fromStroops, isAmount, show, toStroops } from '../src/amount';
import { parseConfig } from '../src/config';
import { lineState } from '../src/chain/horizon';
import { parseHash } from '../src/router';
import { couponState } from '../src/pages/PortfolioPage';
import { cfg } from './fixtures';
import type { PeriodInfo } from '../src/chain/types';

describe('amounts', () => {
  it('round-trips without floats', () => {
    expect(toStroops('0.0000001')).toBe(1n);
    expect(fromStroops(toStroops('1250.5'))).toBe('1250.5000000');
    expect(show(toStroops('1234567.5'))).toBe('1,234,567.50');
    expect(show(toStroops('22.5'), 0)).toBe('22.5');
    expect(isAmount('0')).toBe(false);
    expect(isAmount('1.12345678')).toBe(false);
  });
});

describe('config', () => {
  it('lets ?server= point the portal at a local backend, and nothing else', () => {
    expect(parseConfig(cfg, '?server=http://localhost:8008/').approvalServer).toBe('http://localhost:8008');
    expect(parseConfig(cfg, '?server=javascript:alert(1)').approvalServer).toBe(cfg.approvalServer);
  });
  it('rejects a config with a bad contract id', () => {
    expect(() => parseConfig({ ...cfg, couponDistributor: 'nope' })).toThrow(/couponDistributor/);
  });
});

describe('trustline state', () => {
  it('maps Horizon flags', () => {
    expect(lineState(undefined)).toBe('none');
    expect(lineState({ asset_type: 'x', balance: '1', is_authorized: false, is_authorized_to_maintain_liabilities: true })).toBe('resting');
    expect(lineState({ asset_type: 'x', balance: '1', is_authorized: true })).toBe('authorized');
    expect(lineState({ asset_type: 'x', balance: '1', is_authorized: false, is_authorized_to_maintain_liabilities: false })).toBe('unadmitted');
  });
});

describe('router', () => {
  it('falls back to the overview', () => {
    expect(parseHash('#/transfer')).toBe('transfer');
    expect(parseHash('#/nope')).toBe('overview');
    expect(parseHash('')).toBe('overview');
  });
});

describe('coupon state', () => {
  const p = (deadline: number): PeriodInfo => ({ period: 1, root: '', total: 10n, claimed: 0n, recordLedger: 1, deadline, swept: false });
  const later = Date.now() / 1000 + 1000;
  const claim = { period: 1, holder: 'G', amount: 5n, proof: [] };
  it('orders the reasons a coupon cannot be claimed', () => {
    expect(couponState({ period: p(later), claim: null, claimed: false }, null).label).toMatch(/Not on the register/);
    expect(couponState({ period: p(later), claim, claimed: true }, null).label).toBe('Paid');
    expect(couponState({ period: p(1), claim, claimed: false }, null).label).toMatch(/closed/);
    expect(couponState({ period: p(later), claim, claimed: false }, 1).label).toBe('On hold');
    expect(couponState({ period: p(later), claim, claimed: false }, null).canClaim).toBe(true);
  });
});
