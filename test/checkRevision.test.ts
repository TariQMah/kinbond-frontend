// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Asset, Keypair, Operation } from '@stellar/stellar-sdk';
import { checkRevision, type Intent } from '../src/chain/actions';
import { BOND, NOW, alice, bob, cfg, flags, issuer, plain, sandwich } from './fixtures';

const intent: Intent = { from: alice.publicKey(), to: bob.publicKey(), amount: '25' };
const check = (xdr: string, i = intent) => checkRevision(cfg, i, plain(i.amount), xdr, NOW);

describe('checkRevision', () => {
  it('accepts the genuine sandwich and describes it in plain words', () => {
    const r = check(sandwich());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.steps).toHaveLength(5);
      expect(r.steps[2]).toMatch(/You pay 25 KINB27/);
    }
  });

  it('accepts amounts written differently (25 vs 25.0000000)', () => {
    expect(check(sandwich({ amount: '25.0000000' }), { ...intent, amount: '25.00' }).ok).toBe(true);
  });

  const refuses = (what: string, xdr: () => string, why: RegExp, i = intent) =>
    it(`refuses ${what}`, () => {
      const r = check(xdr(), i);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(why);
    });

  refuses('a changed amount', () => sandwich({ amount: '26' }), /amount changed/);
  refuses('a different receiver', () => {
    const eve = Keypair.random().publicKey();
    return sandwich({
      ops: [flags(alice.publicKey(), true), flags(eve, true), Operation.payment({ destination: eve, asset: BOND, amount: '25' }), flags(eve, false), flags(alice.publicKey(), false)],
    });
  }, /wrong account/);
  refuses('a sixth operation, even an innocent-looking one', () => {
    const a = alice.publicKey();
    const b = bob.publicKey();
    return sandwich({
      ops: [flags(a, true), flags(b, true), Operation.payment({ destination: b, asset: BOND, amount: '25' }), flags(b, false), flags(a, false), Operation.bumpSequence({ bumpTo: '1000' })],
    });
  }, /expected 5 operations/);
  refuses('leaving the sender fully authorized at the end', () => {
    const a = alice.publicKey();
    const b = bob.publicKey();
    return sandwich({
      ops: [flags(a, true), flags(b, true), Operation.payment({ destination: b, asset: BOND, amount: '25' }), flags(b, false), flags(a, true)],
    });
  }, /unexpected flags/);
  refuses('a flag change sourced by the investor instead of the issuer', () => {
    const a = alice.publicKey();
    const b = bob.publicKey();
    return sandwich({
      ops: [flags(a, true, a), flags(b, true), Operation.payment({ destination: b, asset: BOND, amount: '25' }), flags(b, false), flags(a, false)],
    });
  }, /not from the issuer/);
  refuses('a payment in another asset', () => {
    const a = alice.publicKey();
    const b = bob.publicKey();
    const other = new Asset('KUSD', issuer.publicKey());
    return sandwich({
      ops: [flags(a, true), flags(b, true), Operation.payment({ destination: b, asset: other, amount: '25' }), flags(b, false), flags(a, false)],
    });
  }, /another asset/);
  refuses('a fee far above the expected', () => sandwich({ fee: '1000000' }), /fee/);
  refuses('a transaction valid for days', () => sandwich({ maxTime: NOW + 7 * 86400 }), /too long/);
  refuses('a changed sequence number', () => sandwich({ seq: '500' }), /sequence/);
  refuses('garbage', () => 'AAAA', /not a transaction/);
});
