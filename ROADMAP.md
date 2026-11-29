# Roadmap

What's next, roughly in order. Each item becomes issues when it's picked up.

## Next

- **Host the approval server for the demo**, so transfers work on the
  public site without running the backend locally (needs the backend's
  durable register first).
- **Smaller first load.** The Stellar SDK is most of the 190 kB (gzip)
  bundle. Load it only for the pages that sign, and read Overview and
  Register over plain HTTP.
- **Discover the approval server from `stellar.toml`.** Read the issuer's
  home domain and take `approval_server` from there, as SEP-8 wallets do,
  instead of from config.
- **Transaction history** per investor: transfers and coupons received.

## Later

- Other wallets through Stellar Wallets Kit.
- An issuer view: closing the register, the snapshot diff, and opening a period.
- Translations. The investors are, by definition, spread across countries.
