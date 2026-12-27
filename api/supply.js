const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const INITIAL_SUPPLY = 1_000_000_000;

// Public Solana mainnet RPC endpoints, tried in order until one answers.
const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-mainnet.gateway.tatum.io",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];

async function fetchSupplyFrom(endpoint) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenSupply",
        params: [MINT, { commitment: "confirmed" }],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const value = payload?.result?.value;
    if (!value || payload.error) throw new Error(payload?.error?.message || "missing supply");
    const decimals = Number(value.decimals);
    let currentSupply = null;
    if (typeof value.uiAmountString === "string" && value.uiAmountString !== "") {
      currentSupply = Number(value.uiAmountString);
    } else if (typeof value.uiAmount === "number") {
      currentSupply = value.uiAmount;
    } else if (typeof value.amount === "string" && Number.isFinite(decimals)) {
      currentSupply = Number(value.amount) / 10 ** decimals;
    }
    if (!Number.isFinite(currentSupply) || currentSupply < 0) throw new Error("invalid supply");
    return { currentSupply, slot: payload?.result?.context?.slot ?? null };
  } finally {
    clearTimeout(timeout);
  }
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
      const { currentSupply, slot } = await fetchSupplyFrom(endpoint);
      const burned = Math.max(0, INITIAL_SUPPLY - currentSupply);
      const burnedPct = (burned / INITIAL_SUPPLY) * 100;
      const remainingPct = (currentSupply / INITIAL_SUPPLY) * 100;
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json({
        initialSupply: INITIAL_SUPPLY,
        currentSupply,
        burned,
        burnedPct,
        remainingPct,
        mint: MINT,
        updatedAt: new Date().toISOString(),
        slot,
      });
    } catch (error) {
      errors.push(`${new URL(endpoint).host}: ${error?.message || "failed"}`);
    }
  }

  res.setHeader("Cache-Control", "no-store");
  return res.status(503).json({
    error: "Solana RPC unavailable",
    mint: MINT,
    initialSupply: INITIAL_SUPPLY,
    updatedAt: new Date().toISOString(),
    details: errors,
  });
}
