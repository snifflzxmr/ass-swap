import { AppConfig } from '@/config'

export const atomicMarkdown = `# Atomic swaps (proof of concept)

Exploratory BasicSwap interface on Leprechaun Swap. This page is a proof of concept. It does not move coins.

- Page: ${AppConfig.baseUrl}/atomic
- Order book: public BasicSwap markets snapshot, read in the browser
- Swap flow: simulated eight-step adaptor-signature settlement
- Custody: none. No account. No KYC.

## Pairs

BTC↔XMR, XMR↔LTC, XMR↔ETH, XMR↔USDT0 (Stable), XMR↔USDC (Arc).

## What is live vs mocked

The public order book can be live. Bids, offers posted from this page, lock transactions, and settlement are mocked so the owner can judge the UX without running a BasicSwap node.

## Production

A live integration needs the MIT BasicSwap engine in the browser or an extension, a mesh or relay for offers and bids, chain backends, and honest timing: both chains settle on-chain, and Monero typically needs about 10 confirmations before a new output can be spent.
`
