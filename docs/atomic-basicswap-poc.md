# BasicSwap atomic-swap POC

This branch adds `/atomic`, an exploratory Leprechaun-branded interface for BasicSwap. It is for judging UX. It is not a production swap path.

## Approach chosen

Three integration options were checked against the current BasicSwap docs (API page updated 30 November 2026, Desktop v0.19.7, Web/CoreSwaps as of December 2026):

1. **JSON API at `http://localhost:12700/json/`.** This is the real BasicSwap control plane: wallets, offers, bids, Smart Buy. It is bound to a local node. Anyone who can reach it can spend the node's coins. A Vercel-hosted site cannot use it, and this POC must not ask visitors to expose that port.
2. **MIT BasicSwap engine in the browser.** BasicSwap Web is the protocol packaged for sites and extensions. CoreSwaps is the first live app: the site runs the screens, and an optional extension keeps keys out of the page. The public CoreSwaps repo is the extension wrapper; the engine is not a drop-in npm package this UI can vendor in a preview without shipping wallet keys into the tab.
3. **CoreSwaps as the reference browser UX.** Useful for timing and copy (deposit confirmations, keep the tab open, refund addresses). It is a separate product, with its own fee and coins (BTC, XMR, LTC).

The POC therefore:

- Reads the **live public order book** from `https://orderbook.basicswapdex.com/orderbook.json` in the browser (CORS is open). No Leprechaun backend, no visitor IP forwarded by this app, no API key.
- Falls back to a cached snapshot in `src/lib/atomic/fallback-book.json` if that fetch fails.
- Simulates offer posting, bidding, and the eight OtVES steps, with compressed confirmation waits and the real estimated durations on screen.

## What works vs what is mocked

| Surface | Status |
| --- | --- |
| Pair picker for BTC/XMR, XMR/LTC, XMR/ETH, XMR/USDT0, XMR/USDC | Works |
| Public order book display | Live when the markets snapshot loads; otherwise cached |
| Take offer, partial fill, receive + refund addresses | UI works; addresses stay in the tab |
| Post offer / bid | Local only; not gossiped to SMSG or Nostr |
| Eight-step progress and confirmation counters | Simulated, with honest timing copy |
| Wallet, keys, lock txs, refunds | Not implemented |
| Leprechaun custody | None |

## Production requirements

- Ship and update the BasicSwap engine (or a maintained browser build of it). Prefer an extension so keys never sit in the website origin.
- Join the same order book as Desktop: SMSG and/or Nostr, plus whatever relay a web client needs. A website that only reads `orderbook.basicswapdex.com` can display offers; it cannot bid.
- Chain backends: Electrum or equivalent for BTC/LTC, Ethereum/Stable/Arc RPC for EVM coins, Monero daemon or a light wallet with view keys. Light mode trusts the node's view of the chain.
- Liquidity: BTC/XMR is the deep book. LTC/XMR is usable. ETH, USDT0, and USDC books are thinner and sometimes one-sided. Offers expire quickly. Makers must stay online through lock and claim.
- Timing: sequential on-chain waits. Monero outputs typically need about 10 confirmations (~20 minutes) before they can be spent. Bitcoin is one confirmation in the happy path and can take hours when fees spike. The UI must keep the tab or extension alive until settlement or refund.
- Failure: timelock refunds, fee bumping, and a support path that never takes custody.
- Site rules stay: no accounts, no KYC, no analytics, no logging of addresses or txids, Mozilla A+ headers already served by this app.

## Out of scope for this branch

Do not merge to production until the engine, key handling, and refunds are real. The existing THORChain/Maya swap and the Private tab stay the live products.
