# $ABO — Built on Proof.

Open-source website and live on-chain verifier for **$ABO**, a fair-launched Solana token.

**Built on Proof.** Supply and burns are not claims to take on trust. They are read from Solana mainnet, and anyone can check the same numbers on Solscan.

Live site: [https://abosol.vercel.app](https://abosol.vercel.app)

## Overview

$ABO is a Solana token whose public site shows the current supply, the amount permanently burned, and the burn transactions behind those figures.

This repository contains the website source and the serverless endpoints that query Solana mainnet directly:

- [`/api/supply`](https://abosol.vercel.app/api/supply) — live token supply and burned amount
- [`/api/burns`](https://abosol.vercel.app/api/burns) — listed burn transactions, with Solscan links when a signature is available
- [`/api/graduation`](https://abosol.vercel.app/api/graduation) — live Pump.fun bonding curve progress toward PumpSwap graduation
- [`/api/ohlcv`](https://abosol.vercel.app/api/ohlcv?tf=15m) — live USD price candles (5m, 15m, 1h, 4h) for the "Live $ABO Chart" section, sourced from the $ABO pool on GeckoTerminal

## Verified on-chain token details

| Field | Value |
| --- | --- |
| Contract address (CA) | `4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump` |
| Network | Solana (SPL Token-2022, `TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) |
| Decimals | `6` |
| Initial supply | `1,000,000,000 ABO` |
| Mint authority | Revoked (`null`) |
| Freeze authority | Revoked (`null`) |

Mint authority and freeze authority were confirmed revoked on Solana mainnet. With mint authority revoked, no new $ABO can be created. With freeze authority revoked, token accounts cannot be frozen by a mint authority.

Current supply is lower than the initial supply because tokens have been burned. The live figure is whatever `getTokenSupply` returns at the time of the request.

## Live on-chain verification

The site does not store a private ledger of supply or burns.

**`/api/supply`** calls Solana mainnet RPC `getTokenSupply` for the mint above. It returns:

- initial supply (`1,000,000,000`)
- current supply
- burned amount (`initial supply − current supply`)
- burned and remaining percentages
- the slot of the RPC response

**`/api/burns`** reads recent signatures for the tracked burn wallet, loads each transaction with `getTransaction` (`jsonParsed`), and keeps instructions that are `burn` or `burnChecked` for this mint on the Token-2022 program. Each live burn includes its transaction signature and a Solscan URL.

**`/api/graduation`** derives the Pump.fun bonding curve address for the $ABO mint (program `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`, seeds `["bonding-curve", mint]`) and reads that account from Solana mainnet with `getAccountInfo`. It decodes the curve's real and virtual reserves and its `complete` flag. `progressPct` is the share of the curve's initial real token reserve (793,100,000 $ABO) that has been bought, which is the same bonding curve progress Pump.fun and GeckoTerminal show; it is not `realSolReserves / 85`, because SOL accumulates along a curve rather than in a straight line. `realSolReserves` is the real SOL held in the curve, shown against the approximate 85 SOL graduation target. When the `complete` flag is set, the curve has graduated and `progressPct` is 100. Market cap, price, and 24h volume are added from DexScreener when it is reachable, and are `null` otherwise. The response includes `bondingCurveAddress` so the account can be checked on Solscan. The site shows these values in its "PumpSwap Graduation Tracker" section.

**Live chart.** The "Live $ABO Chart" section draws real OHLCV candles for the $ABO pool (`HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L`) with TradingView Lightweight Charts. The browser reads the public GeckoTerminal OHLCV endpoint directly, with price, market cap, and 24h volume from DexScreener and circulating supply from [`/api/supply`](https://abosol.vercel.app/api/supply); `/api/ohlcv?tf=5m|15m|1h|4h` is used as a fallback. Area and candle views and a Price / MCap switch are available, and every candle can be checked on [GeckoTerminal](https://www.geckoterminal.com/solana/pools/HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L).

Two earlier burns are listed as verified baseline records (10,101,000 $ABO on 2026-12-25 and 1,952,123 $ABO on 2026-12-26). Those baseline rows do not carry a transaction signature in the API response. Later burns discovered on-chain do.

Public RPC endpoints are tried in order until one answers. No API key is required to read the published endpoints.

Independent checks:

1. Open the token on [Solscan](https://solscan.io/token/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump) and compare supply, decimals, and authorities.
2. Open [https://abosol.vercel.app/api/supply](https://abosol.vercel.app/api/supply) and compare `currentSupply` with Solscan.
3. Open [https://abosol.vercel.app/api/burns](https://abosol.vercel.app/api/burns) and follow each `solscanUrl` for burns that include a signature.
4. Open [https://abosol.vercel.app/api/graduation](https://abosol.vercel.app/api/graduation) and compare the reserves with the bonding curve account on [Solscan](https://solscan.io/account/HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L).

## Official links

- Website: [https://abosol.vercel.app](https://abosol.vercel.app)
- X: [https://x.com/ABOCommunityy](https://x.com/ABOCommunityy)
- Telegram: [https://t.me/ABOCommunity](https://t.me/ABOCommunity)
- Solscan: [https://solscan.io/token/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump](https://solscan.io/token/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump)
- DexScreener: [https://dexscreener.com/solana/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump](https://dexscreener.com/solana/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump)
- Pump.fun: [https://pump.fun/coin/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump](https://pump.fun/coin/4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump)

## Repository layout

```
index.html          Landing page
src/                Landing page scripts and styles, including the live chart (`src/chart.js`)
api/supply.js       Live supply from Solana mainnet
api/burns.js        Live burn history from Solana mainnet
api/graduation.js   Live Pump.fun bonding curve graduation progress from Solana mainnet
api/ohlcv.js        Live price candles for the chart (fallback source)
public/             Static assets, privacy page, and the mobile web app
app/                Mobile web app build served at /app/
```

The Android APK linked from the live site is not included in this repository.

## Local development

```bash
npm install
npm run dev
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173).

```bash
npm run build
npm run preview
```

The Vite dev server serves the static site. The `/api/supply`, `/api/burns`, and `/api/graduation` routes are serverless functions on the deployed site; locally they are available on the production deployment linked above.

## License

MIT. See [LICENSE](LICENSE).
