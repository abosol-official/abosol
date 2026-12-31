const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const DECIMALS = 6;

// Team burn wallet, kept in the response for backward compatibility.
const TRACKED_BURN_WALLETS = ["D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68"];

// Every $ABO burn references the mint account, whoever burns. So the mint's
// transaction history is scanned for new burns from any wallet.
const SIGNATURE_PAGE = 1000;
const MAX_SIGNATURE_PAGES = 5;
const TX_CONCURRENCY = 8;
// Stay well inside the serverless function time limit.
const SCAN_BUDGET_MS = 8000;
const RPC_TIMEOUT_MS = 6000;

// Public Solana mainnet RPC endpoints. Full-history endpoint first; other endpoints
// can return empty histories and must not be treated as a complete scan in that case.
const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];
// Max time spent on one endpoint before trying the next.
const ENDPOINT_BUDGET_MS = 4500;

// Newest mint transaction at the time the snapshot below was verified (2026-12-30 21:28:30 UTC).
// Only mint transactions newer than this cursor are fetched live.
const SNAPSHOT_CURSOR = "5TbGRCyJ9qwbTHApGLAJ55XZtBGGwE3dXRgmVuRrG9WkxXFQVTwJmE7PvBkUJetmFyxBx2UbCqY9TG4UPdd66eUe";
const SNAPSHOT_CURSOR_TIME = 1798666110;

// Every verified on-chain $ABO burn from launch until the cursor, from any wallet.
// Found by scanning the full mint history; their sum equals the on-chain burned supply
// (initial supply - current supply = 13,949,836.417602 ABO).
const SNAPSHOT_BURNS = [
  { signature: "3ZjULkNZCk146kUFXmyCvBV4cQzV89oJ6P23Bex3XPRbhyUtddw6btR8MRKRZkGWWEb99AcfMNrm7QoUjg2gdj8Y", blockTime: 1798665350, rawAmount: "953025758407", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "3G8Wghw289b3YQQE7CpDTmhT5zyMPgDDo2FnZR1WcBHynrA3kJDrNhF4uwXh1mDC9nKtSAJqbB3Wqt92K6DvAf8", blockTime: 1798653910, rawAmount: "2500000000", authority: "6c9ZHdx5rM8NkfEmVmbdze5Ey2QKcEvprmdvmUTvQZmc" },
  { signature: "5sHdFHKhQxmZdmQgEwtry41c9HQvfkz5L4rfzNNQ246SqsNBeqBbpgekXnn9KmvmrkhuYskUjbThtTxZ1gXH3Qgh", blockTime: 1798599445, rawAmount: "10000000000", authority: "T8r6Rkm43i2qycGMjLH5iq1uesXtho6ZUsRCNhskdVz" },
  { signature: "53LXK4eKb5vLKzXn6R4WjnXGbzTK2SrSrFY4hTXyNmsVMPCP66XFUK7pM5fZbS3NCZNk3u7jHNRsprGk2mATFC3L", blockTime: 1798555936, rawAmount: "150000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "5LrqhJndKu7A7X9R89NeyHGvMwsrUS68szEoBkmd2TuvT7HEVukKU9p7qSidirnQtpB6LXMnV3N765NmLpZkvQsy", blockTime: 1798544942, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "67PDZu4QCMw7u3JuHXEPJENkvVNGXQWju45KtTaw3AjicixveazKCa4hJJ95ds84LXum8X2ZP5zsnU3MULybGaxp", blockTime: 1798534169, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "ZGZNCyQSdxhcLbLtASnJsETBofXvX6JbkvhhgrYYzhWkpawiP7CtXn1caPBf7yFqUW5WDf96HpH2NwswCvDBbYJ", blockTime: 1798523284, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "3pHAm2FB19GjsFKDUPZDvQPb1yKirZACZvBXHvetkGZaS7k3XaxfjJx6Fya4HAbGXbfKaoCKQPn1FMJAiwWy6BF8", blockTime: 1798512917, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "4i8Wob6aM2EV6DzUyoHWhVyw4z2VgAqCeoMR2ifmYPfd4BzcFjCpFW9j1fWGVpQv1129vJh7xwuxX3YMxaVCLLoF", blockTime: 1798501964, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "2EMLbqXLoLShegUCyHqJi3x1h215rjHVfZcaXYjXrXZa7YQNbYYrBNmqxnTgmH45tLfSwbekFJVnX75oRqtRu8u", blockTime: 1798491378, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "2ijnRnmmr7R4sbnoxyf9g5xWm7EB3MczKVwC31YZGRHGcGy8aPsDTjW9nSwVxXho3AasgS8aq9CtmDm5VXde59kx", blockTime: 1798480354, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "451njoGXmdNqsZhwzQHrQftSknzpP7qGT8zo11W9SCYasYYjjSx9JWV8mpCqaf8bCrWLp7SaFs7c3eSqxwFGRFMX", blockTime: 1798469714, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "4q3WhtjoJ7vDYukpVJH7DCcV8SfvcLwtBPVYWuY4M48hWZnZgiZRn7iRMAAgju4ePkEPaw3snSomvg6sQrpeZEpb", blockTime: 1798459149, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "45DQF3ZJCd8CENGMS2pKBqPauH3GHnK6vtvpx8BS3DWiZqE5ETXCwZcGAovjMx7YVSmXLshESMnYpzsiQHTdeKtn", blockTime: 1798415273, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "4CfUoDLSpMNZ5yTgVNoZTsA7NZiQxRw5FrwRwxLCeCN3GQZbv5ZTe4aPqHxeJ2k94FNz6RxhCg8FoCLAvMCLVJ3z", blockTime: 1798404748, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "3ds5inDyWZPaKFxf8TscMnvSS7HozArXMcYhu26f99sEBVywL9EFAAPNBVaruFaajjWh6ztf7FCCBFdYZLvYQ9C6", blockTime: 1798393830, rawAmount: "10000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "3ZkR5RhTsodeZAXUTgtjtKY5eoNBH5ryhNGEmo7mMQ7WYemPyBtPC8Wh5KnnoHYZGwsLKyHApSfpxkkTRgdhQ1y2", blockTime: 1798388264, rawAmount: "30000000000", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "5R4KpyhChxrgWRjMj7NYch8Q67x2HLUAyxU44SiTE6GTi3fnYFCKX5n6HJFks2UcLWPsNbrR9oeWyorrHnvtpBjx", blockTime: 1798330634, rawAmount: "592944059881", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "Y9RKj738w3sdjKcs5ufeYgAPr8dz1EpnGeM92ZUuPHm2wAriVLjTw1AsK21YhQxaqpDAhtiBBUB6EvCYZATrMNB", blockTime: 1798328822, rawAmount: "38243420430", authority: "D5nmCdR97dA1PQ83EBGDWwgDffrqdfJuN6UhCsXmhw68" },
  { signature: "KggtVqRR3JKhjSP8d7PZkM3eKQsMpvM3KZszPt8foGAvTnz9bMBW8dWWEB1s4k64Sv6zAtgCUyVMGivg5RkVuUH", blockTime: 1798312534, rawAmount: "1952123178884", authority: "EAoMoTFjpG8DyXdgs6wXCMaZYaNHkayDd2rsH5AAbvGa" },
  { signature: "5hmj56fSpd4H7S1CgaLhHYFHoToCwxPPjELjzzoR7qNey8wBq6qDrH2FsbaR6yNfKSUmATPTvNqjxKYadrEqk2N4", blockTime: 1798202777, rawAmount: "10101000000000", authority: "EAoMoTFjpG8DyXdgs6wXCMaZYaNHkayDd2rsH5AAbvGa" },
];

// Warm-instance memory: remembers burns found after the snapshot and how far the scan got,
// so later requests on the same instance only look at newer transactions.
const memory = globalThis.__aboBurnScan || {
  cursor: SNAPSHOT_CURSOR,
  cursorTime: SNAPSHOT_CURSOR_TIME,
  burns: new Map(),
};
globalThis.__aboBurnScan = memory;

async function rpcCall(endpoint, method, params, timeoutMs = RPC_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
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
  return [makeEntry({ signature, blockTime, rawAmount: rawTotal.toString(), authority, amount: amountTotal })];
}

function makeEntry({ signature, blockTime, rawAmount, authority, amount }) {
  const value = Number.isFinite(amount) ? amount : Number(rawAmount) / 10 ** DECIMALS;
  return {
    amount: Math.round(value * 10 ** DECIMALS) / 10 ** DECIMALS,
    rawAmount: String(rawAmount),
    date: blockTime ? new Date(blockTime * 1000).toISOString() : null,
    blockTime: blockTime ?? null,
    signature,
    authority: authority ?? null,
    solscanUrl: "https://solscan.io/tx/" + signature,
    source: "on-chain",
    label: "Verified on-chain",
  };
}

// Lists mint signatures newer than the cursor (newest first).
async function listNewerSignatures(endpoint, cursor, cursorTime, deadline) {
  const newer = [];
  let before;
  let reachedCursor = false;
  let exhausted = false;
  for (let page = 0; page < MAX_SIGNATURE_PAGES; page++) {
    const remaining = deadline - Date.now();
    if (remaining < 800) throw new Error("scan budget exceeded");
    const options = { limit: SIGNATURE_PAGE, commitment: "confirmed" };
    if (before) options.before = before;
    const list = await rpcCall(endpoint, "getSignaturesForAddress", [MINT, options], Math.min(RPC_TIMEOUT_MS, remaining));
    if (!Array.isArray(list)) throw new Error("invalid signature list");
    for (const entry of list) {
      if (!entry?.signature) continue;
      if (entry.signature === cursor) {
        reachedCursor = true;
        break;
      }
      newer.push(entry);
    }
    if (reachedCursor) break;
    if (list.length < SIGNATURE_PAGE) {
      exhausted = true;
      break;
    }
    before = list[list.length - 1].signature;
  }
  const oldest = newer.length ? newer[newer.length - 1] : null;
  // Complete when the cursor was found, or when the endpoint ran out of history after
  // going back past the cursor's time (cursor itself pruned). An empty response does not
  // prove that there are no newer transactions, because some endpoints omit mint history.
  const complete =
    reachedCursor ||
    (exhausted && oldest && Number.isFinite(oldest.blockTime) && oldest.blockTime <= cursorTime);
  return { newer, complete, newest: newer.length ? newer[0] : null };
}

async function fetchBurnsForSignatures(endpoint, entries, deadline) {
  const candidates = entries.filter((entry) => entry.err === null || entry.err === undefined);
  const burns = [];
  let failed = 0;
  await mapWithConcurrency(candidates, TX_CONCURRENCY, async (entry) => {
    const remaining = deadline - Date.now();
    if (remaining < 500) {
      failed++;
      return;
    }
    const params = { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" };
    let tx = null;
    try {
      tx = await rpcCall(endpoint, "getTransaction", [entry.signature, params], Math.min(RPC_TIMEOUT_MS, remaining));
    } catch {
      // Newer transactions can be version 1; retry once on the same endpoint.
      try {
        tx = await rpcCall(endpoint, "getTransaction", [entry.signature, params], Math.min(RPC_TIMEOUT_MS, deadline - Date.now()));
      } catch {
        failed++;
        return;
      }
    }
    if (!tx) {
      failed++;
      return;
    }
    burns.push(...extractBurns(tx, entry.signature, entry.blockTime ?? null));
  });
  return { burns, failed };
}

// Scans mint transactions newer than the known cursor on one endpoint.
async function scanEndpoint(endpoint, deadline) {
  const startCursor = memory.cursor;
  const startCursorTime = memory.cursorTime;
  const { newer, complete, newest } = await listNewerSignatures(endpoint, startCursor, startCursorTime, deadline);
  const { burns, failed } = await fetchBurnsForSignatures(endpoint, newer, deadline);
  for (const burn of burns) memory.burns.set(burn.signature, burn);
  // Advance the cursor only if everything newer than it was inspected successfully.
  if (complete && failed === 0 && newest?.signature && memory.cursor === startCursor) {
    memory.cursor = newest.signature;
    memory.cursorTime = newest.blockTime ?? startCursorTime;
  }
  return { complete: complete && failed === 0, inspected: newer.length };
}

function mergeBurns(extraBurns) {
  const seen = new Set();
  const merged = [];
  for (const burn of [...extraBurns, ...memory.burns.values(), ...SNAPSHOT_BURNS.map(makeEntry)]) {
    if (!burn?.signature || seen.has(burn.signature)) continue;
    seen.add(burn.signature);
    merged.push(burn);
  }
  return merged.sort((a, b) => (b.blockTime || 0) - (a.blockTime || 0));
}

function totalOf(burns) {
  const raw = burns.reduce((sum, burn) => {
    try {
      return sum + BigInt(burn.rawAmount || "0");
    } catch {
      return sum;
    }
  }, 0n);
  return Number(raw) / 10 ** DECIMALS;
}

function respond(res, { live, burns, details, scan }) {
  res.setHeader("Cache-Control", live ? "public, s-maxage=60, stale-while-revalidate=300" : "public, s-maxage=15, stale-while-revalidate=60");
  const body = {
    live,
    mint: MINT,
    wallets: TRACKED_BURN_WALLETS,
    scope: "all-wallets",
    count: burns.length,
    liveCount: burns.filter((burn) => burn.signature).length,
    totalListed: totalOf(burns),
    burns,
    updatedAt: new Date().toISOString(),
  };
  if (scan) body.scan = scan;
  if (details) body.details = details;
  return res.status(200).json(body);
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");

  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const deadline = Date.now() + SCAN_BUDGET_MS;
  const errors = [];
  let partial = null;
  for (const endpoint of RPC_ENDPOINTS) {
    if (deadline - Date.now() < 1000) break;
    const host = new URL(endpoint).host;
    try {
      const result = await scanEndpoint(endpoint, Math.min(deadline, Date.now() + ENDPOINT_BUDGET_MS));
      if (result.complete) {
        return respond(res, { live: true, burns: mergeBurns([]), scan: { endpoint: host, complete: true } });
      }
      partial = partial || { endpoint: host, complete: false };
      errors.push(`${host}: scan incomplete`);
    } catch (error) {
      errors.push(`${host}: ${error?.message || "failed"}`);
    }
  }

  // Fall back to the verified snapshot plus anything found so far.
  return respond(res, {
    live: Boolean(partial),
    burns: mergeBurns([]),
    scan: partial || { complete: false },
    details: errors,
  });
}
