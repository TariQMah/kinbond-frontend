<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/kinbond/.github/main/profile/kinbond-wordmark-dark.png">
    <img alt="Kinbond" src="https://raw.githubusercontent.com/kinbond/.github/main/profile/kinbond-wordmark-light.png" width="260">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/kinbond/kinbond-frontend/actions/workflows/ci.yml"><img src="https://github.com/kinbond/kinbond-frontend/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/wallet-Freighter-0F766E" alt="Freighter">
  <img src="https://img.shields.io/badge/Stellar-testnet-7D00FF" alt="Stellar testnet">
</p>

# kinbond-frontend

**Live: [kinbond-frontend.vercel.app](https://kinbond-frontend.vercel.app)**, reading the demo bond from Stellar testnet.

The investor portal for **Kinbond**, a reference stack for diaspora bonds on
Stellar. It reads the bond straight from the chain, and lets an investor
with Freighter open trustlines, onboard, transfer through the issuer's SEP-8
approval server, and claim coupons from the Soroban distributor in
[kinbond-contracts](https://github.com/kinbond/kinbond-contracts).

> Testnet reference implementation. Not an offer of securities, not audited.

| Page | What it shows | Reads from |
|---|---|---|
| **Overview** | supply, trustlines at rest, the "fully authorized = 0" invariant, issuer flags, coupon periods | Horizon `/assets`, the distributor contract (simulated reads) |
| **Register** | every trustline: balance, share, state (at rest / not admitted or frozen / mid-transfer) | Horizon `/accounts?asset=` |
| **Portfolio** | your position, one-click trustline setup, onboarding, your coupon per period and a Claim button | Horizon, the contract, the coupon snapshot |
| **Transfer** | the SEP-8 flow: request approval, review, sign, submit | the approval server, Horizon |

## The portal never signs what it hasn't checked

The approval server signs as the issuer, but the transaction is still the
investor's, and their signature would authorize anything in it. So before
asking the wallet to sign, `checkRevision` in
[src/chain/actions.ts](src/chain/actions.ts) checks the revision is exactly
the five-operation sandwich around the payment the investor asked for:

- same source and sequence number
- the issuer opens both trustlines, the payment runs, and the issuer closes both again
- the same receiver, asset and amount
- no extra operation
- no clawback flag
- a bounded fee and expiry

Anything else is refused with the reason, and the Sign button never appears.

Onboarding signs in with **SEP-10** first. The portal checks the challenge
the same way before the wallet signs it: it must be signed by the
`SIGNING_KEY` the server publishes in `stellar.toml`, have sequence 0 (so it
can never be submitted), and name this account and this domain.
[test/checkRevision.test.ts](test/checkRevision.test.ts) tampers with each
of these in turn.

## Verified on testnet

[`scripts/live-check.ts`](scripts/live-check.ts) runs the portal's own
transfer and claim code against testnet and a local kinbond-backend, with a
keypair standing in for Freighter:

| What | Result |
|---|---|
| Alice → Bob 5 KINB27: request, check the revision, sign, submit | [settled](https://stellar.expert/explorer/testnet/tx/3b0a3289b7c3e455b24c646e7093c296f67123c03e32dca9c1801c8cc8092eb1) |
| Alice → an outsider | refused: "receiver is not an eligible holder of KINB27" |
| Transfer while the register is closed for period 2 | refused: "register is closed for coupon period 2" |
| Period 2 opened from the closed-register snapshot (issuer) | [open_period](https://stellar.expert/explorer/testnet/tx/e7515f3878c53a9ddecc7132b89359b97a1b4560f4d6ce058f7f43f5b326932a) |
| Alice claims 22.35 KUSD, using the proof served by the backend | [claim](https://stellar.expert/explorer/testnet/tx/90f0e74d44fab2b74c37011551dcb7b6b34e5a7acc1ddc9e0244b840629b68db) |
| The same claim again | refused: "this coupon has already been claimed" |

Bob's period-2 coupon was left unclaimed on purpose, so the live portal
shows a period with claims open.

## Run it

```
npm ci
npm run dev          # http://localhost:5173
npm test             # 31 tests
npm run build        # static site in dist/
```

The portal reads [`public/kinbond.json`](public/kinbond.json): network,
Horizon and RPC URLs, the bond and payout assets, the distributor contract,
and the approval server. Point it at another bond by editing that file; no
rebuild is needed.

Transfers go through the demo approval server at
[kinbond-backend.onrender.com](https://kinbond-backend.onrender.com/health).
It's on Render's free plan, so after a quiet spell the first request can
take up to a minute while it wakes. To use your own, run kinbond-backend
and open the portal with `?server=http://localhost:8008`. Coupon
proofs come from the approval server when it's up, otherwise from the
snapshots published with the site in `public/data/`. A snapshot for another
contract deployment is ignored.

The site is static with hash routing, so any static host works.
`vercel.json` is set up for Vercel.

## License

Apache-2.0
