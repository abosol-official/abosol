// ABO Official Bot — background market/rewards cache.
// Refreshes public APIs every 45s so command and button replies never wait on upstream.

const CA = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const BONDING_CURVE = "HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L";
const REFRESH_MS = 45_000;
const UPSTREAM_TIMEOUT_MS = 4000;
const TTL_MS = 30_000;

const cache = {
  rewards: null,
  supply: null,
  graduation: null,
  burns: null,
  market: null,
  updatedAt: 0,
  refreshing: null,
};

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchJson(url, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "ABOOfficialBot/1.1" },
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function settle(promise) {
  try { return await promise; } catch { return null; }
}

function pickDexPair(payload) {
  const pairs = Array.isArray(payload?.pairs) ? payload.pairs : [];
  if (!pairs.length) return null;
  const solana = pairs.filter((p) => p?.chainId === "solana");
  const list = solana.length ? solana : pairs;
  return list.slice().sort((a, b) => (Number(b?.liquidity?.usd) || Number(b?.volume?.h24) || 0) - (Number(a?.liquidity?.usd) || Number(a?.volume?.h24) || 0))[0];
}

async function readDexMarket() {
  const payload = await fetchJson("https://api.dexscreener.com/latest/dex/tokens/" + CA);
  const pair = pickDexPair(payload);
  if (!pair) return null;
  const priceUsd = num(pair.priceUsd);
  const marketCapUsd = num(pair.marketCap ?? pair.fdv);
  if (priceUsd === null && marketCapUsd === null) return null;
  return {
    source: "DexScreener",
    priceUsd,
    marketCapUsd,
    volume24hUsd: num(pair.volume?.h24),
    change24hPct: num(pair.priceChange?.h24),
  };
}

async function readGeckoMarket() {
  const payload = await fetchJson("https://api.geckoterminal.com/api/v2/networks/solana/pools/" + BONDING_CURVE);
  const a = payload?.data?.attributes;
  if (!a) return null;
  const priceUsd = num(a.base_token_price_usd);
  const marketCapUsd = num(a.market_cap_usd ?? a.fdv_usd);
  if (priceUsd === null && marketCapUsd === null) return null;
  return {
    source: "GeckoTerminal",
    priceUsd,
    marketCapUsd,
    volume24hUsd: num(a.volume_usd?.h24),
    change24hPct: num(a.price_change_percentage?.h24),
  };
}

function curveMarket(graduation, supply, sol) {
  const virtualSol = num(graduation?.virtualSolReserves);
  const virtualToken = num(graduation?.virtualTokenReserves);
  const solUsd = num(sol?.data?.amount);
  if (!virtualSol || !virtualToken || !solUsd) return null;
  const priceUsd = (virtualSol / virtualToken) * solUsd;
  const current = num(supply?.currentSupply);
  const supplyNow = current && current > 0 ? current : 1_000_000_000;
  return {
    source: "Pump.fun bonding curve",
    priceUsd,
    marketCapUsd: priceUsd * supplyNow,
    volume24hUsd: null,
    change24hPct: null,
  };
}

export async function refreshCache() {
  if (cache.refreshing) return cache.refreshing;
  cache.refreshing = (async () => {
    const [rewards, supply, graduation, burns, dex, gecko, sol] = await Promise.all([
      settle(fetchJson("https://abosol.vercel.app/api/rewards")),
      settle(fetchJson("https://abosol.vercel.app/api/supply")),
      settle(fetchJson("https://abosol.vercel.app/api/graduation")),
      settle(fetchJson("https://abosol.vercel.app/api/burns")),
      settle(readDexMarket()),
      settle(readGeckoMarket()),
      settle(fetchJson("https://api.coinbase.com/v2/prices/SOL-USD/spot")),
    ]);
    const market = dex || gecko || curveMarket(graduation || cache.graduation, supply || cache.supply, sol);
    if (rewards) cache.rewards = rewards;
    if (supply) cache.supply = supply;
    if (graduation) cache.graduation = graduation;
    if (burns) cache.burns = burns;
    if (market) cache.market = market;
    cache.updatedAt = Date.now();
    return snapshot();
  })().finally(() => { cache.refreshing = null; });
  return cache.refreshing;
}

export function snapshot() {
  return {
    rewards: cache.rewards,
    supply: cache.supply,
    graduation: cache.graduation,
    burns: cache.burns,
    market: cache.market,
    updatedAt: cache.updatedAt,
  };
}

// Warm module-level cache: reuse data younger than 30s, otherwise refresh in parallel.
export async function ensureCache() {
  const fresh = cache.updatedAt && Date.now() - cache.updatedAt < TTL_MS && (cache.supply || cache.rewards || cache.market || cache.graduation);
  if (fresh) return snapshot();
  try {
    await refreshCache();
  } catch {}
  return snapshot();
}

export function startCacheLoop() {
  const tick = () => { refreshCache().catch(() => {}); };
  tick();
  const timer = setInterval(tick, REFRESH_MS);
  timer.unref?.();
  return timer;
}
