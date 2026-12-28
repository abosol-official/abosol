// $ABO Community Quest Reward Pool — live on-chain balance of the dedicated rewards wallet.

const MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const REWARD_WALLET = "97BCg3ytT9KSJgrpjQjFFJHRVj5qWJXjGo7JnTkExZc8";

const RPC_ENDPOINTS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-mainnet.gateway.tatum.io",
  "https://solana.api.pocket.network",
  "https://solana-rpc.publicnode.com",
];

const QUESTS = [
  {
    id: "telegram",
    reward: 2500,
    title: "Join the Telegram channel",
    titleTr: "Telegram kanalına katıl",
    how: "Join @ABOCommunity, then send /claim <your Solana wallet> to @ABOOfficialBot.",
    howTr: "@ABOCommunity kanalına katıl, sonra @ABOOfficialBot'a /claim <Solana cüzdanın> yaz.",
    verification: "automatic",
  },
  {
    id: "x_share",
    reward: 5000,
    title: "Follow @ABOCommunityy and post about $ABO",
    titleTr: "@ABOCommunityy hesabını takip et ve $ABO hakkında paylaşım yap",
    how: "Include the CA " + MINT + " in your post, then send /submit x <X post link>.",
    howTr: "Paylaşımına CA " + MINT + " adresini ekle, sonra /submit x <X paylaşım linki> gönder.",
    verification: "review",
  },
  {
    id: "game",
    reward: 2500,
    title: "Play $ABO Burn Runner and share your score on X",
    titleTr: "$ABO Burn Runner oyna ve skorunu X'te paylaş",
    how: "Play https://abosol.vercel.app/game/, share your score, then send /submit game <X post link>.",
    howTr: "https://abosol.vercel.app/game/ adresinde oyna, skorunu paylaş, sonra /submit game <X paylaşım linki> gönder.",
    verification: "review",
  },
  {
    id: "vote",
    reward: 2500,
    title: "Vote for $ABO on CoinSniper, Coinvote or CoinMooner",
    titleTr: "CoinSniper, Coinvote veya CoinMooner'da $ABO için oy ver",
    how: "Vote, then send /submit vote coinsniper (or coinvote / coinmooner).",
    howTr: "Oy ver, sonra /submit vote coinsniper (veya coinvote / coinmooner) gönder.",
    verification: "review",
  },
];

async function rpc(endpoint, method, params) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error.message || "RPC error");
    return payload.result;
  } finally {
    clearTimeout(timeout);
  }
}

async function readPoolFrom(endpoint) {
  const result = await rpc(endpoint, "getTokenAccountsByOwner", [
    REWARD_WALLET,
    { mint: MINT },
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  const accounts = Array.isArray(result?.value) ? result.value : [];
  let raw = 0n;
  let decimals = 6;
  for (const account of accounts) {
    const info = account?.account?.data?.parsed?.info;
    if (!info || info.mint !== MINT) continue;
    if (account.account.owner && account.account.owner !== TOKEN_2022_PROGRAM) continue;
    raw += BigInt(info.tokenAmount?.amount || "0");
    if (Number.isFinite(Number(info.tokenAmount?.decimals))) decimals = Number(info.tokenAmount.decimals);
  }
  const poolBalance = Number(raw) / 10 ** decimals;
  if (!Number.isFinite(poolBalance)) throw new Error("invalid balance");
  return { poolBalance, tokenAccounts: accounts.length, slot: result?.context?.slot ?? null };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }

  if (req.method && req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD, OPTIONS");
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const base = {
    wallet: REWARD_WALLET,
    solscanUrl: "https://solscan.io/account/" + REWARD_WALLET,
    poolTarget: 1000000,
    dailyCap: 50000,
    maxPerWallet: 12500,
    quests: QUESTS,
    rules: {
      oneWalletPerTelegramUser: true,
      oneTelegramUserPerWallet: true,
      uniqueProofLinks: true,
      payout: "daily evening batch",
    },
    bot: "https://t.me/ABOOfficialBot?start=quests",
    mint: MINT,
  };

  const errors = [];
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const { poolBalance, tokenAccounts, slot } = await readPoolFrom(endpoint);
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json({
        ...base,
        poolBalance,
        poolFundedPct: Math.min(100, (poolBalance / base.poolTarget) * 100),
        tokenAccounts,
        slot,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      errors.push(new URL(endpoint).host + ": " + (error?.message || "failed"));
    }
  }

  res.setHeader("Cache-Control", "no-store");
  return res.status(503).json({
    ...base,
    poolBalance: null,
    error: "Solana RPC unavailable",
    details: errors,
    updatedAt: new Date().toISOString(),
  });
}
