// Drives the portal's own transfer and claim code against a real network, with a keypair
// standing in for Freighter. Not part of CI: it needs funded accounts and a running
// kinbond-backend.
//
//   KINBOND_KEYS=../kinbond-backend/out/testnet-keys.local.json \
//     npx tsx scripts/live-check.ts transfer alice <G...> 5 [--server http://localhost:8008]
//   ... live-check.ts claim alice <period>
//   ... live-check.ts onboard carol <CC> [--no-auth]   SEP-10 sign-in, then onboarding
import { readFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { parseConfig } from '../src/config';
import { buildPayment, checkRevision, claim, onboard, requestApproval, signAndSubmit } from '../src/chain/actions';
import { login } from '../src/chain/webauth';
import { liveChain } from '../src/chain/live';
import type { Wallet } from '../src/wallet';

setDefaultAutoSelectFamilyAttemptTimeout(3000);

const args = process.argv.slice(2);
const serverAt = args.indexOf('--server');
const server = serverAt >= 0 ? args.splice(serverAt, 2)[1] : 'http://localhost:8008';
const [cmd, who, a, b] = args;

const cfg = parseConfig(JSON.parse(readFileSync('public/kinbond.json', 'utf8')), `?server=${server}`);
const keys = JSON.parse(readFileSync(process.env.KINBOND_KEYS ?? '', 'utf8')) as Record<string, string>;
const kp = Keypair.fromSecret(keys[who ?? ''] ?? '');
const wallet: Wallet = {
  name: 'keypair',
  address: kp.publicKey(),
  networkPassphrase: cfg.networkPassphrase,
  async signTransaction(xdr, passphrase) {
    const tx = TransactionBuilder.fromXDR(xdr, passphrase);
    tx.sign(kp);
    return tx.toXDR();
  },
};

if (cmd === 'transfer' && a && b) {
  const intent = { from: wallet.address, to: a, amount: b };
  const plain = await buildPayment(cfg, intent);
  const verdict = await requestApproval(cfg, plain.toXDR());
  console.log('verdict:', verdict.status, 'error' in verdict ? verdict.error : '');
  if (verdict.status === 'revised' || verdict.status === 'success') {
    const checked = checkRevision(cfg, intent, plain, verdict.tx);
    if (!checked.ok) throw new Error(checked.reason);
    checked.steps.forEach((s, i) => console.log(`  ${i + 1}. ${s}`));
    console.log('settled:', await signAndSubmit(wallet, cfg, checked.tx));
  }
} else if (cmd === 'claim' && a) {
  const chain = liveChain(cfg);
  const c = await chain.coupon(Number(a), wallet.address);
  if (!c) throw new Error(`no coupon for ${wallet.address} in period ${a}`);
  console.log('claimed before:', await chain.isClaimed(c.period, c.holder), 'amount:', c.amount.toString());
  console.log('claim tx:', await claim(wallet, cfg, c));
  console.log('claimed after:', await chain.isClaimed(c.period, c.holder));
} else if (cmd === 'onboard' && a) {
  const url = `${cfg.approvalServer}/onboard?account=${wallet.address}`;
  const fields = { address_country_code: a, email_address: 'live-check@example.org' };
  if (args.includes('--no-auth')) {
    // What an attacker without the key can do: try onboarding someone else's account.
    console.log('without a token:', await onboard(url, fields).catch((e: Error) => `refused: ${e.message}`));
  } else {
    const token = await login(cfg, wallet);
    console.log('signed in:', token ? 'yes (SEP-10 token)' : 'server has no SEP-10');
    console.log('onboarding:', await onboard(url, fields, token));
  }
} else {
  console.error('usage: live-check.ts transfer <key> <G...> <amount> | claim <key> <period> | onboard <key> <CC> [--no-auth]');
  process.exit(2);
}
