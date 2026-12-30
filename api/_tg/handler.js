// ABO Official Bot — shared command core.
// Zero dependencies. Native fetch (Node 18+).

import { handleQuestCommand } from "./quest-commands.js";
import { handleInteractiveUpdate } from "./ui.js";
import { telegramCall } from "./telegram.js";
import { getUiState } from "./quests.js";
import { t, isSupportedLang, DEFAULT_LANG } from "./i18n.js";

export const CA = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
export const BONDING_CURVE = "HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L";

export const LINKS = {
  website: "https://abosol.vercel.app",
  supply: "https://abosol.vercel.app/api/supply",
  graduation: "https://abosol.vercel.app/api/graduation",
  burns: "https://abosol.vercel.app/api/burns",
  dexscreener: "https://api.dexscreener.com/latest/dex/tokens/" + CA,
  geckoPool: "https://api.geckoterminal.com/api/v2/networks/solana/pools/" + BONDING_CURVE,
  solUsd: "https://api.coinbase.com/v2/prices/SOL-USD/spot",
  x: "https://x.com/ABOCommunityy",
  telegram: "https://t.me/ABOCommunity",
  github: "https://github.com/abosol-official/abosol",
  solscan: "https://solscan.io/token/" + CA,
  pumpfun: "https://pump.fun/coin/" + CA,
  dexscreenerPage: "https://dexscreener.com/solana/" + CA,
};

const INITIAL_SUPPLY = 1_000_000_000;
const TARGET_SOL_DEFAULT = 85;

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function link(href, label) {
  return '<a href="' + escapeHtml(href) + '">' + escapeHtml(label) + "</a>";
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatUsd(value, digits) {
  const n = num(value);
  if (n === null) return "Unavailable";
  if (digits !== undefined) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  if (Math.abs(n) > 0 && Math.abs(n) < 0.01) {
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 9 });
  }
  if (Math.abs(n) >= 1000) {
    return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatAmount(value, digits = 0) {
  const n = num(value);
  if (n === null) return "Unavailable";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatSol(value) {
  const n = num(value);
  if (n === null) return "Unavailable";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " SOL";
}

function formatPct(value, digits = 2) {
  const n = num(value);
  if (n === null) return "Unavailable";
  const sign = n > 0 ? "+" : "";
  return sign + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + "%";
}

function formatPlainPct(value, digits = 2) {
  const n = num(value);
  if (n === null) return "Unavailable";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + "%";
}

export function progressBar(pct, width = 10) {
  const n = num(pct);
  const clamped = n === null ? 0 : Math.max(0, Math.min(100, n));
  const filled = Math.round((clamped / 100) * width);
  return "▓".repeat(filled) + "░".repeat(width - filled);
}

async function fetchJson(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "ABOOfficialBot/1.0" },
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function pickDexPair(payload) {
  const pairs = Array.isArray(payload?.pairs) ? payload.pairs : [];
  if (!pairs.length) return null;
  const solana = pairs.filter((p) => p?.chainId === "solana");
  const list = solana.length ? solana : pairs;
  return list
    .slice()
    .sort((a, b) => (Number(b?.liquidity?.usd) || Number(b?.volume?.h24) || 0) - (Number(a?.liquidity?.usd) || Number(a?.volume?.h24) || 0))[0];
}

async function readDex() {
  try {
    const payload = await fetchJson(LINKS.dexscreener);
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
      chartUrl: typeof pair.url === "string" ? pair.url : LINKS.dexscreenerPage,
    };
  } catch {
    return null;
  }
}

async function readGecko() {
  try {
    const payload = await fetchJson(LINKS.geckoPool);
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
      chartUrl: LINKS.website,
    };
  } catch {
    return null;
  }
}

async function readCurvePrice() {
  try {
    const [grad, sol] = await Promise.all([
      fetchJson(LINKS.graduation),
      fetchJson(LINKS.solUsd),
    ]);
    const virtualSol = num(grad?.virtualSolReserves);
    const virtualToken = num(grad?.virtualTokenReserves);
    const solUsd = num(sol?.data?.amount);
    if (!virtualSol || !virtualToken || !solUsd) return null;
    const priceUsd = (virtualSol / virtualToken) * solUsd;
    let supply = INITIAL_SUPPLY;
    try {
      const s = await fetchJson(LINKS.supply);
      const current = num(s?.currentSupply);
      if (current && current > 0) supply = current;
    } catch {
      // keep initial supply
    }
    return {
      source: "Pump.fun bonding curve",
      priceUsd,
      marketCapUsd: priceUsd * supply,
      volume24hUsd: null,
      change24hPct: null,
      chartUrl: LINKS.website,
    };
  } catch {
    return null;
  }
}

export async function loadMarket() {
  const dex = await readDex();
  if (dex) return dex;
  const gecko = await readGecko();
  if (gecko) return gecko;
  return readCurvePrice();
}

export function renderStart() {
  return [
    "<b>$ABO — Built on Proof.</b>",
    "",
    "ABO Official Bot for the $ABO community.",
    "Live on-chain supply, burns, and Pump.fun graduation progress.",
    "",
    "<b>Commands</b>",
    "/price — Live price, market cap, 24h volume, 24h change",
    "/burn — Circulating supply and total burned $ABO",
    "/grad — Pump.fun → PumpSwap graduation progress",
    "/ca — Contract address",
    "/links — Official verified links",
    "/quests — Earn $ABO with Community Quests",
    "/claim &lt;wallet&gt; — Link your Solana wallet for quest rewards",
    "/submit &lt;x|game|vote&gt; &lt;proof&gt; — Submit quest proof",
    "/mystatus — Your quest progress and pending $ABO",
    "/help — Show this list",
    "",
    link(LINKS.website, "Website & live chart") + " · " + link(LINKS.telegram, "Telegram") + " · " + link(LINKS.x, "X"),
  ].join("\n");
}

export function renderCa() {
  return [
    "<b>$ABO Contract Address</b>",
    "",
    "<code>" + escapeHtml(CA) + "</code>",
    "",
    "Tap the address to copy.",
    "",
    link(LINKS.pumpfun, "Pump.fun") + " · " + link(LINKS.solscan, "Solscan"),
  ].join("\n");
}

export function renderLinks() {
  return [
    "<b>$ABO Official Links</b>",
    "",
    "Website: " + link(LINKS.website, "abosol.vercel.app"),
    "Live Chart: " + link(LINKS.website, "abosol.vercel.app"),
    "GitHub: " + link(LINKS.github, "abosol-official/abosol"),
    "X: " + link(LINKS.x, "@ABOCommunityy"),
    "Telegram: " + link(LINKS.telegram, "@ABOCommunity"),
    "Pump.fun: " + link(LINKS.pumpfun, "Pump.fun"),
    "Solscan: " + link(LINKS.solscan, "Solscan"),
    "DexScreener: " + link(LINKS.dexscreenerPage, "DexScreener"),
    "",
    "<b>CA</b>",
    "<code>" + escapeHtml(CA) + "</code>",
  ].join("\n");
}

export async function renderPrice() {
  const market = await loadMarket();
  if (!market) {
    return [
      "<b>$ABO Price</b>",
      "",
      "Live market data is temporarily unavailable. Please try again shortly.",
      "",
      "Live chart: " + link(LINKS.website, "abosol.vercel.app"),
    ].join("\n");
  }
  const lines = [
    "<b>$ABO Price</b>",
    "",
    "Price: <b>" + escapeHtml(formatUsd(market.priceUsd)) + "</b>",
    "Market Cap: <b>" + escapeHtml(formatUsd(market.marketCapUsd)) + "</b>",
    "24h Volume: <b>" + escapeHtml(market.volume24hUsd === null ? "Unavailable" : formatUsd(market.volume24hUsd, 2)) + "</b>",
    "24h Change: <b>" + escapeHtml(market.change24hPct === null ? "Unavailable" : formatPct(market.change24hPct)) + "</b>",
    "",
    "Live chart: " + link(LINKS.website, "abosol.vercel.app"),
  ];
  return lines.join("\n");
}

export async function renderBurn() {
  let supply;
  try {
    supply = await fetchJson(LINKS.supply);
  } catch {
    return [
      "<b>$ABO Burns</b>",
      "",
      "Live supply data is temporarily unavailable. Please try again shortly.",
      "",
      "Proof: " + link(LINKS.solscan, "Solscan"),
    ].join("\n");
  }

  let latestProof = null;
  try {
    const burns = await fetchJson(LINKS.burns);
    const list = Array.isArray(burns?.burns) ? burns.burns : [];
    const verified = list.find((b) => typeof b?.solscanUrl === "string" && b.solscanUrl.startsWith("https://solscan.io/tx/"));
    if (verified) latestProof = verified;
  } catch {
    latestProof = null;
  }

  const lines = [
    "<b>$ABO Burns</b>",
    "",
    "Circulating supply: <b>" + escapeHtml(formatAmount(supply.currentSupply, 0)) + " $ABO</b>",
    "Total burned: <b>" + escapeHtml(formatAmount(supply.burned, 0)) + " $ABO</b>",
    "Burned: <b>" + escapeHtml(formatPlainPct(supply.burnedPct, 2)) + "</b> of initial supply",
    "Initial supply: " + escapeHtml(formatAmount(supply.initialSupply ?? INITIAL_SUPPLY, 0)) + " $ABO",
    "",
    "Proof: " + link(LINKS.solscan, "Solscan token"),
  ];
  if (latestProof) {
    lines.push(
      "Latest burn: " +
        escapeHtml(formatAmount(latestProof.amount, 0)) +
        " $ABO · " +
        link(latestProof.solscanUrl, "Solscan transaction"),
    );
  }
  return lines.join("\n");
}

export async function renderGrad() {
  let grad;
  try {
    grad = await fetchJson(LINKS.graduation);
  } catch {
    return [
      "<b>$ABO Graduation</b>",
      "",
      "Live graduation data is temporarily unavailable. Please try again shortly.",
      "",
      link(LINKS.pumpfun, "Pump.fun"),
    ].join("\n");
  }

  const pct = num(grad.progressPct) ?? 0;
  const target = num(grad.targetSol) ?? TARGET_SOL_DEFAULT;
  const real = num(grad.realSolReserves);
  const remaining = num(grad.remainingSol);
  const complete = Boolean(grad.complete) || pct >= 100;

  let marketCap = num(grad.marketCapUsd);
  if (marketCap === null) {
    const market = await loadMarket();
    marketCap = market?.marketCapUsd ?? null;
  }

  const lines = [
    "<b>$ABO Graduation</b>",
    "Pump.fun → PumpSwap",
    "",
    "<code>" + escapeHtml(progressBar(complete ? 100 : pct)) + "</code> <b>" + escapeHtml(formatPlainPct(complete ? 100 : pct, 2)) + "</b>",
    "",
  ];

  if (complete) {
    lines.push("Status: <b>Graduated to PumpSwap</b>");
  } else {
    lines.push("Status: <b>On the bonding curve</b>");
  }

  lines.push(
    "Real SOL reserves: <b>" + escapeHtml(formatSol(real)) + "</b> / " + escapeHtml(formatSol(target)),
    "Remaining: <b>" + escapeHtml(formatSol(remaining)) + "</b>",
    "Market Cap: <b>" + escapeHtml(formatUsd(marketCap)) + "</b>",
    "",
    link(LINKS.pumpfun, "Pump.fun") + " · " + link(LINKS.website, "Live chart"),
  );
  return lines.join("\n");
}

export function renderWelcome(firstName) {
  const name = escapeHtml((firstName || "friend").trim() || "friend");
  return [
    "Welcome, <b>" + name + "</b>.",
    "",
    "<b>$ABO — Built on Proof.</b>",
    "Official community: " + link(LINKS.telegram, "@ABOCommunity"),
    "",
    "<b>CA</b>",
    "<code>" + escapeHtml(CA) + "</code>",
    "",
    link(LINKS.website, "Website") + " · " + link(LINKS.x, "X") + " · " + link(LINKS.pumpfun, "Pump.fun") + " · " + link(LINKS.solscan, "Solscan"),
    "",
    "Live data: /price · /burn · /grad",
  ].join("\n");
}

function commandOf(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;
  const first = trimmed.split(/\s+/)[0];
  const name = first.slice(1).split("@")[0].toLowerCase();
  return name || null;
}

export async function buildResponse(update) {
  const message = update?.message || update?.edited_message || null;
  if (!message || !message.chat) return null;

  const members = Array.isArray(message.new_chat_members) ? message.new_chat_members : [];
  if (members.length) {
    const humans = members.filter((m) => m && !m.is_bot);
    if (!humans.length) return null;
    const texts = humans.map((m) => renderWelcome(m.first_name));
    return {
      chatId: message.chat.id,
      text: texts.join("\n\n"),
      parseMode: "HTML",
      replyTo: message.message_id,
    };
  }

  const command = commandOf(message.text);
  if (!command) return null;

  if (command === "tournament") {
    const s = message.from ? getUiState(message.from.id) : null;
    const lang = s && s.langExplicit === true && isSupportedLang(s.lang) ? s.lang : DEFAULT_LANG;
    return {
      chatId: message.chat.id,
      text: [t(lang, "tournamentTitle"), "", t(lang, "tournamentIntro"), "", '<a href="https://t.me/ABOOfficialBot?start=tournament">@ABOOfficialBot</a>'].join("\n"),
      parseMode: "HTML",
      replyTo: message.message_id,
    };
  }
  if (command === "tcount") return null;

  const questReply = await handleQuestCommand(command, message, process.env.TELEGRAM_BOT_TOKEN);
  if (questReply) return questReply;

  let text = null;
  if (command === "start" || command === "help") text = renderStart();
  else if (command === "price") text = await renderPrice();
  else if (command === "burn") text = await renderBurn();
  else if (command === "grad") text = await renderGrad();
  else if (command === "ca") text = renderCa();
  else if (command === "links") text = renderLinks();
  else return null;

  return {
    chatId: message.chat.id,
    text,
    parseMode: "HTML",
    replyTo: message.message_id,
  };
}

export async function sendTelegram(token, reply) {
  if (!token || !reply) return { ok: false, skipped: true };
  try {
    await telegramCall(token, "sendMessage", {
      chat_id: reply.chatId,
      text: reply.text,
      parse_mode: reply.parseMode || "HTML",
      disable_web_page_preview: true,
      reply_to_message_id: reply.replyTo,
      allow_sending_without_reply: true,
    });
    return { ok: true, status: 200, description: null };
  } catch (error) {
    return { ok: false, status: error?.status || 0, description: error?.description || error?.message || null };
  }
}

export async function handleUpdate(update, token = process.env.TELEGRAM_BOT_TOKEN) {
  if (update?.callback_query || update?.message?.chat?.type === "private") {
    const interactive = await handleInteractiveUpdate(update, token);
    if (interactive) return interactive;
  }
  const reply = await buildResponse(update);
  if (!reply) return { handled: false };
  if (!token) return { handled: true, sent: false, reply };
  const sent = await sendTelegram(token, reply);
  return { handled: true, sent: sent.ok, reply, telegram: sent };
}

const ALLOWED_TAGS = new Set(["b", "i", "code", "a", "u", "s"]);

export function validateTelegramHtml(html) {
  const errors = [];
  const stack = [];
  const re = /<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g;
  let match;
  let last = 0;
  const textChunks = [];
  while ((match = re.exec(html))) {
    textChunks.push(html.slice(last, match.index));
    last = match.index + match[0].length;
    const raw = match[0];
    const tag = match[1].toLowerCase();
    const closing = raw.startsWith("</");
    if (!ALLOWED_TAGS.has(tag)) {
      errors.push("unsupported tag: " + tag);
      continue;
    }
    if (tag === "a" && !closing) {
      if (!/href="https:\/\/[^"]+"/.test(raw)) errors.push("bad link: " + raw);
    }
    if (closing) {
      const open = stack.pop();
      if (open !== tag) errors.push("mismatched close </" + tag + ">, expected " + (open || "none"));
    } else if (!raw.endsWith("/>")) {
      stack.push(tag);
    }
  }
  textChunks.push(html.slice(last));
  if (stack.length) errors.push("unclosed tags: " + stack.join(","));
  const text = textChunks.join("");
  if (/[<>]/.test(text)) errors.push("raw angle bracket in text");
  if (/&(?!amp;|lt;|gt;|quot;)/.test(text)) errors.push("unescaped ampersand");
  if (html.length > 4096) errors.push("message longer than 4096");
  return { ok: errors.length === 0, errors };
}
