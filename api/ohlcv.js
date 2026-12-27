const POOL = "HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L";
const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const INITIAL_SUPPLY = 1_000_000_000;

// Whitelisted timeframes -> GeckoTerminal OHLCV path.
const TIMEFRAMES = {
  "5m": { path: "minute?aggregate=5", seconds: 300, label: "5m" },
  "15m": { path: "minute?aggregate=15", seconds: 900, label: "15m" },
  "1h": { path: "hour?aggregate=1", seconds: 3600, label: "1H" },
  "4h": { path: "hour?aggregate=4", seconds: 14400, label: "4H" },
};

const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-mainnet.gateway.tatum.io",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

// Warm-instance cache of real GeckoTerminal responses, used when GeckoTerminal rate-limits (HTTP 429).
const candleCache = new Map();
const supplyCache = { value: null, at: 0 };
const dexCache = { value: null, at: 0 };
const FRESH_MS = 30_000;
const MAX_STALE_MS = 6 * 60 * 60_000;

async function fetchCandles(tf) {
  const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${POOL}/ohlcv/${TIMEFRAMES[tf].path}&limit=1000&currency=usd&token=base`;
  let payload = null;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      payload = await fetchJson(url, {
        headers: { Accept: "application/json;version=20230302" },
      });
      break;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  if (!payload) throw lastError || new Error("ohlcv unavailable");
  const list = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new Error("missing ohlcv_list");

  const byTime = new Map();
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [time, open, high, low, close, volume] = row.map(Number);
    if (![time, open, high, low, close].every(Number.isFinite)) continue;
    if (time <= 0 || open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    byTime.set(time, {
      time,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

async function fetchSupplyFrom(endpoint) {
  const payload = await fetchJson(
    endpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenSupply",
        params: [MINT, { commitment: "confirmed" }],
      }),
    },
    5000,
  );
  const value = payload?.result?.value;
  if (!value || payload.error) throw new Error("missing supply");
  const supply = typeof value.uiAmountString === "string" ? Number(value.uiAmountString) : Number(value.uiAmount);
  if (!Number.isFinite(supply) || supply <= 0) throw new Error("invalid supply");
  return supply;
}

async function fetchCirculatingSupply() {
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      return await fetchSupplyFrom(endpoint);
    } catch {
      // try next endpoint
    }
  }
  return null;
}

async function fetchDexStats() {
  try {
    const payload = await fetchJson(`https://api.dexscreener.com/latest/dex/tokens/${MINT}`, {}, 5000);
    const pairs = Array.isArray(payload?.pairs) ? payload.pairs : [];
    const pair =
      pairs.find((p) => p?.pairAddress === POOL) ||
      pairs.filter((p) => p?.chainId === "solana").sort((a, b) => (Number(b?.volume?.h24) || 0) - (Number(a?.volume?.h24) || 0))[0];
    if (!pair) return null;
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
    return {
      priceUsd: num(pair.priceUsd),
      marketCapUsd: num(pair.marketCap ?? pair.fdv),
      volume24hUsd: num(pair.volume?.h24),
      priceChange24hPct: num(pair.priceChange?.h24),
    };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");

  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawTf = Array.isArray(req.query?.tf) ? req.query.tf[0] : req.query?.tf;
  const tf = String(rawTf || "15m").toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(TIMEFRAMES, tf)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(400).json({ error: "Invalid timeframe", allowed: Object.keys(TIMEFRAMES) });
  }
  const rawMode = Array.isArray(req.query?.mode) ? req.query.mode[0] : req.query?.mode;
  const mode = String(rawMode || "price").toLowerCase() === "mcap" ? "mcap" : "price";

  try {
    const [candles, circulatingSupply, dex] = await Promise.all([
      fetchCandles(tf),
      fetchCirculatingSupply(),
      fetchDexStats(),
    ]);

    const supply = circulatingSupply ?? INITIAL_SUPPLY;
    const out = candles.map((c) => ({
      ...c,
      mcapOpen: c.open * supply,
      mcapHigh: c.high * supply,
      mcapLow: c.low * supply,
      mcapClose: c.close * supply,
    }));

    const last = out[out.length - 1] || null;
    const first = out[0] || null;
    const lastPrice = dex?.priceUsd ?? last?.close ?? null;
    const changePct =
      first && last && first.open > 0 ? ((last.close - first.open) / first.open) * 100 : null;
    const volumeTfUsd = out.reduce((sum, c) => sum + c.volume, 0);

    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=86400, stale-if-error=86400");
    return res.status(200).json({
      pool: POOL,
      mint: MINT,
      timeframe: tf,
      timeframeLabel: TIMEFRAMES[tf].label,
      intervalSeconds: TIMEFRAMES[tf].seconds,
      mode,
      currency: "usd",
      source: "GeckoTerminal",
      candles: out,
      count: out.length,
      circulatingSupply: supply,
      supplySource: circulatingSupply ? "solana-rpc" : "initial-supply",
      stats: {
        priceUsd: lastPrice,
        marketCapUsd: dex?.marketCapUsd ?? (lastPrice ? lastPrice * supply : null),
        volume24hUsd: dex?.volume24hUsd ?? null,
        priceChange24hPct: dex?.priceChange24hPct ?? null,
        timeframeChangePct: changePct,
        timeframeVolumeUsd: volumeTfUsd,
      },
      cached: cachedAt !== null,
      updatedAt: new Date(cachedAt ?? now).toISOString(),
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({
      error: "Chart data unavailable",
      timeframe: tf,
      pool: POOL,
      updatedAt: new Date().toISOString(),
    });
  }
}
