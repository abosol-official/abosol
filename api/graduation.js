import { createHash } from "node:crypto";

const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

// Pump.fun bonding curve graduation: the curve completes once its real token
// reserves fall from the initial 793,100,000 tokens (6 decimals) to zero,
// which corresponds to roughly 85 SOL of real SOL reserves.
const INITIAL_REAL_TOKEN_RESERVES = 793_100_000_000_000n;
const TARGET_SOL = 85;
const LAMPORTS_PER_SOL = 1_000_000_000;
const BONDING_CURVE_DISCRIMINATOR = "17b7f83760d8ac60";

const DEX_URL = "https://api.dexscreener.com/latest/dex/tokens/" + MINT;

// Public Solana mainnet RPC endpoints, tried in order until one answers (same chain as /api/supply).
const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-mainnet.gateway.tatum.io",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58Decode(value) {
  let n = 0n;
  for (const char of value) {
    const index = BASE58_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("invalid base58");
    n = n * 58n + BigInt(index);
  }
  const bytes = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const char of value) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

function base58Encode(buffer) {
  let n = BigInt("0x" + (buffer.toString("hex") || "0"));
  let out = "";
  while (n > 0n) {
    out = BASE58_ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const byte of buffer) {
    if (byte !== 0) break;
    out = "1" + out;
  }
  return out;
}

// Ed25519 on-curve check, used to find a valid program-derived address.
const P = 2n ** 255n - 19n;
const D = (-121665n * modPow(121666n, P - 2n, P)) % P;

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

function isOnCurve(bytes) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(bytes[i]);
  y &= (1n << 255n) - 1n;
  if (y >= P) return false;
  const y2 = (y * y) % P;
  const u = (y2 - 1n + P) % P;
  const v = (D * y2 + 1n) % P;
  const x2 = (u * modPow(v, P - 2n, P)) % P;
  if (x2 === 0n) return true;
  return modPow(x2, (P - 1n) / 2n, P) === 1n;
}

function findBondingCurveAddress() {
  const mint = base58Decode(MINT);
  const program = base58Decode(PUMP_PROGRAM);
  for (let bump = 255; bump >= 0; bump--) {
    const hash = createHash("sha256")
      .update(Buffer.from("bonding-curve"))
      .update(mint)
      .update(Buffer.from([bump]))
      .update(program)
      .update(Buffer.from("ProgramDerivedAddress"))
      .digest();
    if (!isOnCurve(hash)) return base58Encode(hash);
  }
  throw new Error("bonding curve address not found");
}

const BONDING_CURVE = findBondingCurveAddress();

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function decodeBondingCurve(data) {
  if (!Buffer.isBuffer(data) || data.length < 49) throw new Error("bonding curve account too short");
  if (data.subarray(0, 8).toString("hex") !== BONDING_CURVE_DISCRIMINATOR) {
    throw new Error("unexpected bonding curve discriminator");
  }
  return {
    virtualTokenReserves: data.readBigUInt64LE(8),
    virtualSolReserves: data.readBigUInt64LE(16),
    realTokenReserves: data.readBigUInt64LE(24),
    realSolReserves: data.readBigUInt64LE(32),
    tokenTotalSupply: data.readBigUInt64LE(40),
    complete: data[48] === 1,
  };
}

async function fetchCurveFrom(endpoint) {
  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [BONDING_CURVE, { encoding: "base64", commitment: "confirmed" }],
      }),
    },
    6000,
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload?.error) throw new Error(payload.error.message || "rpc error");
  const value = payload?.result?.value;
  if (!value) throw new Error("bonding curve account not found");
  if (value.owner !== PUMP_PROGRAM) throw new Error("unexpected account owner");
  if (!Array.isArray(value.data) || value.data[1] !== "base64") throw new Error("unexpected account encoding");
  return { curve: decodeBondingCurve(Buffer.from(value.data[0], "base64")), slot: payload?.result?.context?.slot ?? null };
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

async function fetchDexScreener() {
  try {
    const response = await fetchWithTimeout(DEX_URL, { headers: { Accept: "application/json" } }, 4500);
    if (!response.ok) return null;
    const payload = await response.json();
    const pairs = Array.isArray(payload?.pairs)
      ? payload.pairs.filter((pair) => pair && pair.chainId === "solana" && pair.baseToken?.address === MINT)
      : [];
    if (!pairs.length) return null;
    // Prefer the Pump.fun bonding curve pair while it exists, otherwise the most traded pair.
    const curvePair = pairs.find((pair) => pair.pairAddress === BONDING_CURVE);
    const pair =
      curvePair ||
      pairs.slice().sort((a, b) => (toNumber(b?.volume?.h24) || 0) - (toNumber(a?.volume?.h24) || 0))[0];
    return {
      marketCapUsd: toNumber(pair.marketCap ?? pair.fdv),
      priceUsd: toNumber(pair.priceUsd),
      volume24hUsd: toNumber(pair.volume?.h24),
      dexId: typeof pair.dexId === "string" ? pair.dexId : null,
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

  const dexPromise = fetchDexScreener();
  const errors = [];
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const { curve, slot } = await fetchCurveFrom(endpoint);
      const dex = await dexPromise;

      const realSolReserves = Number(curve.realSolReserves) / LAMPORTS_PER_SOL;
      const soldTokens =
        curve.realTokenReserves >= INITIAL_REAL_TOKEN_RESERVES
          ? 0n
          : INITIAL_REAL_TOKEN_RESERVES - curve.realTokenReserves;
      let progressPct = curve.complete
        ? 100
        : (Number(soldTokens) / Number(INITIAL_REAL_TOKEN_RESERVES)) * 100;
      progressPct = round(Math.min(100, Math.max(0, progressPct)), 2);

      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json({
        complete: curve.complete,
        progressPct,
        realSolReserves: round(realSolReserves, 9),
        targetSol: TARGET_SOL,
        remainingSol: round(Math.max(0, TARGET_SOL - realSolReserves), 9),
        realTokenReserves: Number(curve.realTokenReserves) / 1_000_000,
        initialRealTokenReserves: Number(INITIAL_REAL_TOKEN_RESERVES) / 1_000_000,
        virtualSolReserves: Number(curve.virtualSolReserves) / LAMPORTS_PER_SOL,
        virtualTokenReserves: Number(curve.virtualTokenReserves) / 1_000_000,
        progressBasis: "share of the bonding curve's initial real token reserves that has been bought",
        bondingCurveAddress: BONDING_CURVE,
        bondingCurveUrl: "https://solscan.io/account/" + BONDING_CURVE,
        mint: MINT,
        marketCapUsd: dex?.marketCapUsd ?? null,
        priceUsd: dex?.priceUsd ?? null,
        volume24hUsd: dex?.volume24hUsd ?? null,
        marketSource: dex ? "DexScreener" : null,
        slot,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      errors.push(`${new URL(endpoint).host}: ${error?.message || "failed"}`);
    }
  }

  res.setHeader("Cache-Control", "no-store");
  return res.status(503).json({
    error: "Solana RPC unavailable",
    mint: MINT,
    bondingCurveAddress: BONDING_CURVE,
    updatedAt: new Date().toISOString(),
    details: errors,
  });
}
