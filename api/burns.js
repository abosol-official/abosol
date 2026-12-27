const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DECIMALS = 6;

// Wallets whose on-chain $ABO burns are listed. Add more addresses here to track them too.
const TRACKED_BURN_WALLETS = ["D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68"];

const SIGNATURE_LIMIT = 50;
const TX_CONCURRENCY = 4;

// Public Solana mainnet RPC endpoints, tried in order until one answers (same chain as /api/supply).
const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-mainnet.gateway.tatum.io",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];

// Verified historical burns recorded before live tracking started.
const BASELINE_BURNS = [
  {
    amount: 10101000,
    rawAmount: "10101000000000",
    date: "2026-12-25",
    blockTime: null,
    signature: null,
    authority: null,
    solscanUrl: null,
    source: "baseline",
    label: "Verified initial burn",
  },
  {
    amount: 1952123,
    rawAmount: "1952123000000",
    date: "2026-12-26",
    blockTime: null,
    signature: null,
    authority: null,
    solscanUrl: null,
    source: "baseline",
    label: "Verified second burn",
  },
];

async function rpcCall(endpoint, method, params, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (payload?.error) throw new Error(payload.error.message || "rpc error");
    if (!("result" in (payload || {}))) throw new Error("missing result");
    return payload.result;
  } finally {
    clearTimeout(timeout);
  }
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function burnAmount(info) {
  const tokenAmount = info?.tokenAmount;
  if (tokenAmount) {
    if (typeof tokenAmount.uiAmountString === "string" && tokenAmount.uiAmountString !== "") {
      const value = Number(tokenAmount.uiAmountString);
      if (Number.isFinite(value)) return { amount: value, rawAmount: String(tokenAmount.amount ?? "") };
    }
    if (typeof tokenAmount.uiAmount === "number") {
      return { amount: tokenAmount.uiAmount, rawAmount: String(tokenAmount.amount ?? "") };
    }
    const decimals = Number.isFinite(Number(tokenAmount.decimals)) ? Number(tokenAmount.decimals) : DECIMALS;
    return { amount: Number(tokenAmount.amount) / 10 ** decimals, rawAmount: String(tokenAmount.amount ?? "") };
  }
  if (info?.amount !== undefined && info?.amount !== null) {
    return { amount: Number(info.amount) / 10 ** DECIMALS, rawAmount: String(info.amount) };
  }
  return null;
}

function extractBurns(tx, signature, fallbackBlockTime) {
  if (!tx || tx.meta?.err !== null) return [];
  const instructions = [...(tx.transaction?.message?.instructions || [])];
  for (const group of tx.meta?.innerInstructions || []) {
    for (const inner of group?.instructions || []) instructions.push(inner);
  }

  let rawTotal = 0n;
  let amountTotal = 0;
  let authority = null;
  let found = false;

  for (const ix of instructions) {
    const parsed = ix?.parsed;
    if (!parsed || typeof parsed !== "object") continue;
    if (parsed.type !== "burn" && parsed.type !== "burnChecked") continue;
    const info = parsed.info || {};
    if (info.mint !== MINT) continue;
    if (ix.programId && ix.programId !== TOKEN_2022_PROGRAM && ix.program !== "spl-token") continue;
    const value = burnAmount(info);
    if (!value || !Number.isFinite(value.amount) || value.amount <= 0) continue;
    found = true;
    amountTotal += value.amount;
    try {
      rawTotal += BigInt(value.rawAmount || "0");
    } catch {
      // Ignore unparsable raw amounts; the UI amount is still counted.
    }
    if (!authority && typeof info.authority === "string") authority = info.authority;
    if (!authority && typeof info.multisigAuthority === "string") authority = info.multisigAuthority;
  }

  if (!found) return [];
  const blockTime = tx.blockTime ?? fallbackBlockTime ?? null;
  return [
    {
      amount: Math.round(amountTotal * 10 ** DECIMALS) / 10 ** DECIMALS,
      rawAmount: rawTotal.toString(),
      date: blockTime ? new Date(blockTime * 1000).toISOString() : null,
      blockTime,
      signature,
      authority,
      solscanUrl: "https://solscan.io/tx/" + signature,
      source: "on-chain",
      label: "Verified on-chain",
    },
  ];
}

async function fetchLiveBurns(endpoint) {
  const signatures = new Map();
  for (const wallet of TRACKED_BURN_WALLETS) {
    const list = await rpcCall(endpoint, "getSignaturesForAddress", [
      wallet,
      { limit: SIGNATURE_LIMIT, commitment: "confirmed" },
    ]);
    if (!Array.isArray(list)) throw new Error("invalid signature list");
    for (const entry of list) {
      if (!entry?.signature || entry.err !== null) continue;
      if (!signatures.has(entry.signature)) signatures.set(entry.signature, entry.blockTime ?? null);
    }
  }

  const entries = [...signatures.entries()];
  const burns = [];
  const txs = await mapWithConcurrency(entries, TX_CONCURRENCY, async ([signature]) => {
    const tx = await rpcCall(endpoint, "getTransaction", [
      signature,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
    ]);
    if (tx === null || tx === undefined) throw new Error("transaction unavailable");
    return tx;
  });

  txs.forEach((tx, index) => {
    const [signature, blockTime] = entries[index];
    burns.push(...extractBurns(tx, signature, blockTime));
  });
  return burns;
}

function mergeBurns(liveBurns) {
  const seen = new Set();
  const merged = [];
  for (const burn of [...liveBurns, ...BASELINE_BURNS]) {
    const key = burn.signature || `baseline:${burn.date}:${burn.rawAmount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(burn);
  }
  // Newest first. Baseline entries have no blockTime, so they fall back to their calendar date.
  const timeOf = (burn) =>
    burn.blockTime ? burn.blockTime * 1000 : Date.parse(burn.date + "T00:00:00Z") || 0;
  return merged.sort((a, b) => timeOf(b) - timeOf(a));
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");

  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const errors = [];
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const liveBurns = await fetchLiveBurns(endpoint);
      const burns = mergeBurns(liveBurns);
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json({
        live: true,
        mint: MINT,
        wallets: TRACKED_BURN_WALLETS,
        count: burns.length,
        liveCount: liveBurns.length,
        totalListed: burns.reduce((sum, burn) => sum + burn.amount, 0),
        burns,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      errors.push(`${new URL(endpoint).host}: ${error?.message || "failed"}`);
    }
  }

  const burns = mergeBurns([]);
  res.setHeader("Cache-Control", "public, s-maxage=10, stale-while-revalidate=30");
  return res.status(200).json({
    live: false,
    mint: MINT,
    wallets: TRACKED_BURN_WALLETS,
    count: burns.length,
    liveCount: 0,
    totalListed: burns.reduce((sum, burn) => sum + burn.amount, 0),
    burns,
    updatedAt: new Date().toISOString(),
    details: errors,
  });
}
