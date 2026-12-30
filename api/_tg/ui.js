// ABO Official Bot — inline-button dashboard, wallet binding and quest flows.

import {
  CA, CHANNEL, QUESTS, QUEST_ORDER, DAILY_CAP, MAX_PER_WALLET, ADMIN_IDS,
  bindWallet, submitQuest, getUserSnapshot, recheckTelegramQuest, listPending, reviewQuest,
  rewardPoolAddress, userTotals, isSolanaAddress, normalizeXStatus,
  getUiState, putUiState,
  registerTournament, getTournamentEntry, listTournamentRegistrations, isTournamentOpen, TOURNAMENT_OWNER_ID,
  REFERRAL_REWARD, REFERRAL_MAX_VALID, REFERRAL_CAP,
  isKnownToLedger, parseReferralPayload, recordReferral, evaluateReferrals, referralStats, referralKeysOf,
} from "./quests.js";
import { escapeHtml, progressBar } from "./handler.js";
import { snapshot } from "./cache.js";
import { telegramCall } from "./telegram.js";
import { handleVoteScreenshot } from "./vote-screenshot.js";
import { t, LANGS, LANG_NAMES, isSupportedLang, localeOf, DEFAULT_LANG } from "./i18n.js";

const GAME_URL = "https://abosol.vercel.app/game/";
const SITE_URL = "https://abosol.vercel.app";
const X_URL = "https://x.com/ABOCommunityy";
const CHANNEL_URL = "https://t.me/ABOCommunity";
const VOTE_URLS = {
  coinsniper: "https://coinsniper.net/coin/96211",
  coinvote: "https://coinvote.cc/coin/ABO",
  coinmooner: "https://coinmooner.com/coins/abo-abo",
};
const VOTE_LABELS = { coinsniper: "CoinSniper", coinvote: "Coinvote", coinmooner: "CoinMooner" };

// Per-user UI state lives in the ledger (uiState[userId]) so button flows survive across serverless invocations.
function sessionOf(from) {
  const id = String(from.id);
  let s = getUiState(id);
  if (!s) {
    // No language is stored until the user explicitly picks one; the default is English.
    s = { awaiting: null, screen: "home" };
    putUiState(id, s);
  } else {
    if (s.awaiting === undefined) s.awaiting = null;
    s.screen ||= "home";
  }
  return s;
}

// Only a language the user explicitly chose (langExplicit === true) is honoured.
// Older auto-saved values (from Telegram language_code or the old TR/EN toggle) fall back to English.
function langOf(s) {
  if (s && s.langExplicit === true && isSupportedLang(s.lang)) return s.lang;
  return DEFAULT_LANG;
}

function fmt(n, lang) {
  const value = Number(n || 0);
  return value.toLocaleString(localeOf(lang));
}

function shortWallet(wallet) {
  if (!wallet) return "";
  if (wallet.length <= 10) return wallet;
  return wallet.slice(0, 4) + "..." + wallet.slice(-4);
}

function extractWallet(text) {
  if (typeof text !== "string") return null;
  const cleaned = text.replace(/[\u200b-\u200d\ufeff]/g, "").trim().replace(/^[\s`'"<]+|[\s`'">]+$/g, "");
  if (isSolanaAddress(cleaned)) return cleaned;
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return null;
  const hits = parts.map((p) => p.replace(/^[\s`'"<]+|[\s`'">.,;]+$/g, "")).filter((p) => isSolanaAddress(p));
  return hits.length === 1 ? hits[0] : null;
}

function isAdmin(from) {
  if (!from) return false;
  return ADMIN_IDS.has(String(from.id));
}

function statusMark(user, id, lang) {
  const q = user?.quests?.[id];
  if (!q) return t(lang, "stNotDone");
  if (q.status === "verified" || q.status === "paid") return t(lang, "stApproved");
  if (q.status === "pending_review") return t(lang, "stReview");
  if (q.status === "rejected") return t(lang, "stRejected");
  return t(lang, "stNotDone");
}

function poolLines(lang) {
  const data = snapshot();
  const pool = rewardPoolAddress() || data.rewards?.wallet || null;
  const lines = [];
  if (pool) {
    lines.push(t(lang, "rewardPool") + '<a href="https://solscan.io/account/' + escapeHtml(pool) + '">' + escapeHtml(shortWallet(pool)) + "</a>");
  }
  const bal = data.rewards?.poolBalance;
  const tokenBal = bal && typeof bal === "object" ? (bal.abo ?? bal.token ?? bal.amount) : bal;
  if (tokenBal !== undefined && tokenBal !== null && Number.isFinite(Number(tokenBal))) {
    lines.push(t(lang, "poolBalance") + "<b>" + escapeHtml(fmt(tokenBal, lang)) + " ABO</b>");
  }
  return lines;
}

function backRow(lang) {
  return [{ text: t(lang, "mainMenu"), callback_data: "m:home" }];
}

function homeKeyboard(user, lang) {
  const walletBtn = user?.wallet
    ? t(lang, "myWallet") + shortWallet(user.wallet)
    : t(lang, "linkWallet");
  return {
    inline_keyboard: [
      [{ text: walletBtn, callback_data: "m:wallet" }],
      [
        { text: t(lang, "questsBtn", { max: fmt(MAX_PER_WALLET, lang) }), callback_data: "m:quests" },
        { text: t(lang, "myStatus"), callback_data: "m:status" },
      ],
      [{ text: t(lang, "tournamentBtn"), callback_data: "m:tournament" }],
      [
        { text: t(lang, "priceBtn"), callback_data: "m:price" },
        { text: t(lang, "burnBtn"), callback_data: "m:burn" },
        { text: t(lang, "gradBtn"), callback_data: "m:grad" },
      ],
      [
        { text: "🎮 Burn Runner", url: GAME_URL },
        { text: t(lang, "website"), url: SITE_URL },
      ],
      [{ text: t(lang, "inviteBtn", { reward: fmt(REFERRAL_CAP, lang) }), callback_data: "m:invite" }],
      [{ text: t(lang, "langButton"), callback_data: "m:lang" }],
    ],
  };
}

function homeText(user, lang, name) {
  const hello = escapeHtml((name || "").trim() || t(lang, "friend"));
  const wallet = user?.wallet
    ? "<code>" + escapeHtml(user.wallet) + "</code>"
    : t(lang, "notLinked");
  const lines = [
    "<b>$ABO — Built on Proof.</b>",
    "",
    t(lang, "homeHello", { name: hello }),
    "",
    t(lang, "walletLabel") + wallet,
    t(lang, "homeRewards", { max: fmt(MAX_PER_WALLET, lang) }),
    t(lang, "homePayout", { cap: fmt(DAILY_CAP, lang) }),
  ];
  lines.push(...poolLines(lang));
  lines.push("", "<b>CA</b>", "<code>" + escapeHtml(CA) + "</code>");
  return lines.join("\n");
}

function questsText(user, lang) {
  const lines = [t(lang, "questsTitle"), "", t(lang, "questsIntro"), ""];
  const titles = { telegram: t(lang, "qTelegram"), x_share: t(lang, "qX"), game: t(lang, "qGame"), vote: t(lang, "qVote") };
  for (const id of QUEST_ORDER) {
    lines.push("• " + titles[id] + " (+" + fmt(QUESTS[id].reward, lang) + " ABO): " + statusMark(user, id, lang));
  }
  const ref = referralStats(user?.telegramId || "");
  lines.push("• " + t(lang, "qInvite") + " (+" + fmt(REFERRAL_REWARD, lang) + " ABO, " + t(lang, "inviteMaxShort", { max: fmt(REFERRAL_CAP, lang) }) + "): " + t(lang, "inviteCountShort", { valid: ref.valid, max: REFERRAL_MAX_VALID }));
  lines.push("", t(lang, "questsRules"));
  return lines.join("\n");
}

function questsKeyboard(lang) {
  return {
    inline_keyboard: [
      [{ text: t(lang, "btnTelegram") + " (+" + fmt(QUESTS.telegram.reward, lang) + " ABO)", callback_data: "q:tg" }],
      [{ text: t(lang, "btnX") + " (+" + fmt(QUESTS.x_share.reward, lang) + " ABO)", callback_data: "q:x" }],
      [{ text: "🎮 Burn Runner (+" + fmt(QUESTS.game.reward, lang) + " ABO)", callback_data: "q:game" }],
      [{ text: t(lang, "btnVote") + " (+" + fmt(QUESTS.vote.reward, lang) + " ABO)", callback_data: "q:vote" }],
      [{ text: t(lang, "inviteBtn", { reward: fmt(REFERRAL_CAP, lang) }), callback_data: "m:invite" }],
      backRow(lang),
    ],
  };
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatUsd(value, digits) {
  const n = num(value);
  if (n === null) return null;
  if (digits !== undefined) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (Math.abs(n) > 0 && Math.abs(n) < 0.01) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 6, maximumFractionDigits: 9 });
  if (Math.abs(n) >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function priceView(lang) {
  const market = snapshot().market;
  const unavailable = t(lang, "priceUnavailable");
  if (!market) {
    return { text: t(lang, "priceTitle") + "\n\n" + unavailable, keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const na = t(lang, "unavailable");
  const vol = market.volume24hUsd === null || market.volume24hUsd === undefined ? na : formatUsd(market.volume24hUsd, 2);
  const ch = market.change24hPct === null || market.change24hPct === undefined ? na : ((market.change24hPct > 0 ? "+" : "") + Number(market.change24hPct).toFixed(2) + "%");
  const lines = [
    t(lang, "priceTitle"),
    "",
    t(lang, "priceLabel") + "<b>" + escapeHtml(formatUsd(market.priceUsd) || na) + "</b>",
    t(lang, "mcapLabel") + "<b>" + escapeHtml(formatUsd(market.marketCapUsd) || na) + "</b>",
    t(lang, "volLabel") + "<b>" + escapeHtml(vol) + "</b>",
    t(lang, "changeLabel") + "<b>" + escapeHtml(ch) + "</b>",
    "",
    '<a href="' + SITE_URL + '">' + escapeHtml(t(lang, "liveChart")) + "</a>",
  ];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function burnView(lang) {
  const data = snapshot();
  const supply = data.supply;
  if (!supply) {
    return { text: t(lang, "burnTitle") + "\n\n" + t(lang, "supplyUnavailable"), keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const list = Array.isArray(data.burns?.burns) ? data.burns.burns : [];
  const latest = list.find((b) => typeof b?.solscanUrl === "string" && b.solscanUrl.startsWith("https://solscan.io/tx/"));
  const amount = (v) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const lines = [
    t(lang, "burnTitle"),
    "",
    t(lang, "circulating") + "<b>" + amount(supply.currentSupply) + " $ABO</b>",
    t(lang, "totalBurned") + "<b>" + amount(supply.burned) + " $ABO</b>",
    t(lang, "burnedPct") + "<b>" + Number(supply.burnedPct || 0).toFixed(2) + "%</b>",
    "",
  ];
  if (latest) {
    lines.push(t(lang, "latestBurn") + amount(latest.amount) + ' $ABO · <a href="' + escapeHtml(latest.solscanUrl) + '">Solscan</a>');
  }
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function gradView(lang) {
  const grad = snapshot().graduation;
  if (!grad) {
    return { text: t(lang, "gradTitle") + "\n\n" + t(lang, "gradUnavailable"), keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const pct = num(grad.progressPct) ?? 0;
  const complete = Boolean(grad.complete) || pct >= 100;
  const shown = complete ? 100 : pct;
  const lines = [
    t(lang, "gradTitle"),
    "Pump.fun → PumpSwap",
    "",
    "<code>" + progressBar(shown) + "</code> <b>" + shown.toFixed(2) + "%</b>",
    "",
    complete ? t(lang, "gradDone") : t(lang, "gradCurve"),
    t(lang, "realSol") + "<b>" + Number(grad.realSolReserves || 0).toFixed(2) + " SOL</b> / " + Number(grad.targetSol || 85).toFixed(2) + " SOL",
    t(lang, "remaining") + "<b>" + Number(grad.remainingSol || 0).toFixed(2) + " SOL</b>",
  ];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

async function statusView(from, token, lang) {
  let user = getUserSnapshot(from.id);
  if (user?.wallet) {
    const refreshed = await recheckTelegramQuest(from.id, token);
    if (refreshed?.user) user = refreshed.user;
  }
  if (user?.referredBy) {
    try {
      await evaluateReferrals({ inviteeId: String(from.id), token });
      user = getUserSnapshot(from.id) || user;
    } catch {}
  }
  if (!user) {
    const text = t(lang, "statusTitle") + "\n\n" + t(lang, "statusNotStarted");
    return { text, keyboard: { inline_keyboard: [[{ text: t(lang, "linkWallet"), callback_data: "m:wallet" }], backRow(lang)] } };
  }
  const totals = userTotals(user);
  const titles = { telegram: t(lang, "sTelegram"), x_share: t(lang, "sX"), game: t(lang, "sGame"), vote: t(lang, "sVote") };
  const lines = [
    t(lang, "statusTitle"),
    "",
    t(lang, "walletLabel") + (user.wallet ? "<code>" + escapeHtml(user.wallet) + "</code>" : t(lang, "notLinked")),
    "",
    ...QUEST_ORDER.map((id) => "• " + titles[id] + " (" + fmt(QUESTS[id].reward, lang) + " ABO): " + statusMark(user, id, lang)),
    referralStatusLine(user, lang),
    "",
    t(lang, "verifiedWaiting") + "<b>" + fmt(totals.verifiedUnpaid, lang) + " ABO</b>",
    t(lang, "inReview") + "<b>" + fmt(totals.pendingReview, lang) + " ABO</b>",
    t(lang, "paid") + "<b>" + fmt(totals.paid, lang) + " ABO</b>",
  ];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function referralStatusLine(user, lang) {
  const keys = referralKeysOf(user);
  const active = keys.filter((k) => ["verified", "paid"].includes(user.quests[k]?.status));
  const paid = keys.filter((k) => user.quests[k]?.status === "paid").length;
  const amount = active.reduce((s, k) => s + Number(user.quests[k]?.reward || REFERRAL_REWARD), 0);
  return "• " + t(lang, "sInvite") + " (" + t(lang, "inviteCountShort", { valid: active.length, max: REFERRAL_MAX_VALID }) + "): <b>" + fmt(amount, lang) + " ABO</b>"
    + (paid ? " · " + t(lang, "paid") + "<b>" + fmt(paid * REFERRAL_REWARD, lang) + " ABO</b>" : "");
}

async function inviteView(from, token, lang) {
  // Re-check pending invitees (membership + wallet) before showing the counts.
  try { await evaluateReferrals({ referrerId: String(from.id), token }); } catch {}
  const stats = referralStats(from.id);
  const link = stats.link;
  const shareText = t(lang, "inviteShareText");
  const shareUrl = "https://t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(shareText);
  const lines = [
    t(lang, "inviteTitle"),
    "",
    t(lang, "inviteBody", { reward: fmt(REFERRAL_REWARD, lang), max: REFERRAL_MAX_VALID, cap: fmt(REFERRAL_CAP, lang) }),
    "",
    t(lang, "inviteLinkLabel"),
    "<code>" + escapeHtml(link) + "</code>",
    "",
    t(lang, "inviteSteps", { channel: CHANNEL }),
    "",
    t(lang, "inviteValid") + "<b>" + stats.valid + " / " + REFERRAL_MAX_VALID + "</b>",
    t(lang, "invitePending") + "<b>" + stats.pending + "</b>",
    t(lang, "inviteEarned") + "<b>" + fmt(stats.earned, lang) + " ABO</b>" + (stats.paid ? " (" + t(lang, "paid") + fmt(stats.paid, lang) + " ABO)" : ""),
    "",
    t(lang, "inviteRules", { cap: fmt(REFERRAL_CAP, lang), daily: fmt(DAILY_CAP, lang) }),
  ];
  if (!stats.hasWallet) lines.push("", t(lang, "inviteNeedWallet"));
  const rows = [
    [{ text: t(lang, "inviteShare"), url: shareUrl }],
    [{ text: t(lang, "inviteRefresh"), callback_data: "m:invite" }],
  ];
  if (!stats.hasWallet) rows.push([{ text: t(lang, "linkWallet"), callback_data: "m:wallet" }]);
  rows.push(backRow(lang));
  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

function walletPrompt(lang, user) {
  const lines = [t(lang, "walletTitle"), "", t(lang, "walletPaste"), "", t(lang, "walletPublicOnly")];
  if (user?.wallet) {
    lines.splice(2, 0, t(lang, "currentlyLinked") + "<code>" + escapeHtml(user.wallet) + "</code>", "");
  }
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function bindResultText(result, wallet, lang) {
  if (!result.ok) {
    if (result.code === "invalid_wallet") return t(lang, "errInvalidWallet");
    if (result.code === "wallet_taken") return t(lang, "errWalletTaken");
    if (result.code === "wallet_locked") return t(lang, "errWalletLocked", { wallet: escapeHtml(result.wallet) });
    return t(lang, "errWalletFailed");
  }
  const tg = result.user.quests.telegram;
  const lines = [
    t(lang, "walletLinked"),
    "<code>" + escapeHtml(wallet) + "</code>",
    "",
  ];
  if (result.membership.state === "member" && tg?.status !== "paid") {
    lines.push(t(lang, "tgMember", { channel: CHANNEL, reward: fmt(QUESTS.telegram.reward, lang) }));
  } else if (tg?.status === "paid") {
    lines.push(t(lang, "tgPaid"));
  } else if (result.membership.state === "unknown") {
    lines.push(t(lang, "tgUnknown"));
  } else {
    lines.push(t(lang, "tgNotMember", { channel: CHANNEL }));
  }
  lines.push("", t(lang, "nextQuests"));
  return lines.join("\n");
}

function submitResultText(result, kind, lang) {
  if (!result.ok) {
    if (result.code === "no_wallet") return t(lang, "errNoWallet");
    if (result.code === "bad_url") return t(lang, "errBadUrl");
    if (result.code === "bad_vote") return t(lang, "errBadVote");
    if (result.code === "proof_used") return result.own
      ? t(lang, "errProofOwn")
      : t(lang, "errProofUsed");
    if (result.code === "already") {
      if (result.status === "rejected") return t(lang, "errAlreadyRejected");
      return t(lang, "errAlready");
    }
    return t(lang, "errSubmitFailed");
  }
  const q = QUESTS[result.questId];
  return [
    t(lang, "submissionReceived"),
    escapeHtml(questTitle(result.questId, lang, q.title)) + " — <b>" + fmt(q.reward, lang) + " ABO</b>",
    t(lang, "proofLabel") + escapeHtml(result.proof),
    "",
    t(lang, "submissionStatus"),
  ].join("\n");
}

async function send(token, chatId, text, keyboard, extra = {}) {
  return telegramCall(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: keyboard || undefined,
    ...extra,
  });
}

async function edit(token, chatId, messageId, text, keyboard) {
  try {
    return await telegramCall(token, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: keyboard || undefined,
    });
  } catch (error) {
    if (/message is not modified/i.test(String(error?.description || error?.message || ""))) return null;
    return send(token, chatId, text, keyboard);
  }
}

async function show(token, chatId, messageId, text, keyboard) {
  if (messageId) return edit(token, chatId, messageId, text, keyboard);
  return send(token, chatId, text, keyboard);
}

function currentUser(from) {
  return getUserSnapshot(from.id);
}

function questTitle(id, lang, fallback) {
  const keys = { telegram: "titleTelegram", x_share: "titleX", game: "titleGame", vote: "titleVote" };
  return keys[id] ? t(lang, keys[id]) : fallback;
}

function languageView(lang) {
  const mark = (code) => (code === lang ? "✓ " : "") + LANG_NAMES[code];
  const rows = [];
  for (let i = 0; i < LANGS.length; i += 2) {
    rows.push(LANGS.slice(i, i + 2).map((code) => ({ text: mark(code), callback_data: "lang:" + code })));
  }
  rows.push([{ text: t(lang, "back"), callback_data: "m:home" }]);
  return { text: t(lang, "langTitle") + "\n\n" + t(lang, "langIntro"), keyboard: { inline_keyboard: rows } };
}

function tournamentNav(lang) {
  return [[{ text: t(lang, "tournamentBtn"), callback_data: "m:tournament" }], backRow(lang)];
}

function tournamentView(from, lang) {
  const user = currentUser(from);
  const entry = getTournamentEntry(from.id);
  const lines = [t(lang, "tournamentTitle"), "", t(lang, "tournamentIntro")];
  const rows = [];
  if (entry) {
    lines.push("", t(lang, "tournamentAlready", { number: escapeHtml(entry.number) }));
  } else if (!isTournamentOpen()) {
    lines.push("", t(lang, "tournamentClosed"));
  } else {
    if (!user?.wallet) {
      lines.push("", t(lang, "tournamentNeedWallet"));
      rows.push([{ text: t(lang, "linkWallet"), callback_data: "t:wallet" }]);
    }
    rows.push([{ text: t(lang, "tournamentRegister"), callback_data: "t:register" }]);
  }
  rows.push(backRow(lang));
  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

async function tournamentRegisterView(from, lang) {
  let result;
  try {
    result = await registerTournament(from);
  } catch (error) {
    console.error("ABO Official Bot tournament registration error:", String(error?.message || "unknown").slice(0, 200));
    result = { code: "error" };
  }
  if (result.code === "registered") {
    const time = new Date(result.registration.registeredAt).toISOString().slice(0, 16).replace("T", " ") + " UTC";
    return {
      text: t(lang, "tournamentSuccess", { number: escapeHtml(result.registration.number), time }),
      keyboard: { inline_keyboard: [backRow(lang)] },
    };
  }
  if (result.code === "already") {
    return {
      text: t(lang, "tournamentAlready", { number: escapeHtml(result.registration.number) }),
      keyboard: { inline_keyboard: [backRow(lang)] },
    };
  }
  if (result.code === "no_wallet") {
    return {
      text: t(lang, "tournamentNeedWallet"),
      keyboard: { inline_keyboard: [[{ text: t(lang, "linkWallet"), callback_data: "t:wallet" }], ...tournamentNav(lang)] },
    };
  }
  const text = result.code === "closed" ? t(lang, "tournamentClosed")
    : result.code === "wallet_taken" ? t(lang, "errWalletTaken")
    : t(lang, "tournamentError");
  return { text, keyboard: { inline_keyboard: tournamentNav(lang) } };
}

async function sendTournamentCount(token, chatId) {
  const entries = listTournamentRegistrations();
  let chunk = "<b>🏆 Burn Runner Tournament — registrations: " + entries.length + "</b>\n";
  for (const entry of entries) {
    const who = entry.username ? "@" + escapeHtml(entry.username) : "(no username) <code>" + escapeHtml(entry.telegramId) + "</code>";
    const line = "#" + escapeHtml(entry.number) + " " + who;
    if (chunk.length + line.length + 1 > 3500) {
      await send(token, chatId, chunk);
      chunk = "";
    }
    chunk += "\n" + line;
  }
  await send(token, chatId, chunk);
}

async function renderScreen(screen, from, token, lang) {
  const user = currentUser(from);
  if (screen === "tournament") return tournamentView(from, lang);
  if (screen === "quests") return { text: questsText(user, lang), keyboard: questsKeyboard(lang) };
  if (screen === "status") return statusView(from, token, lang);
  if (screen === "price") return priceView(lang);
  if (screen === "burn") return burnView(lang);
  if (screen === "grad") return gradView(lang);
  if (screen === "wallet") return walletPrompt(lang, user);
  if (screen === "tg") return telegramQuestView(from, token, lang, false);
  if (screen === "x") return xQuestView(lang);
  if (screen === "game") return gameQuestView(lang);
  if (screen === "vote") return voteQuestView(from, lang);
  if (screen === "lang") return languageView(lang);
  if (screen === "invite") return inviteView(from, token, lang);
  return { text: homeText(user, lang, from.first_name), keyboard: homeKeyboard(user, lang) };
}

async function telegramQuestView(from, token, lang, recheck) {
  let user = currentUser(from);
  if (recheck && user?.wallet) {
    const refreshed = await recheckTelegramQuest(from.id, token);
    if (refreshed?.user) user = refreshed.user;
    try { await evaluateReferrals({ inviteeId: String(from.id), token, memberships: refreshed?.membership ? { [String(from.id)]: refreshed.membership } : null }); } catch {}
  }
  const tg = user?.quests?.telegram;
  const joined = tg?.status === "verified" || tg?.status === "paid";
  const lines = [
    t(lang, "tgQuestTitle"),
    "",
    CHANNEL + " — <b>" + fmt(QUESTS.telegram.reward, lang) + " ABO</b>",
    t(lang, "statusLabel") + statusMark(user, "telegram", lang),
    "",
  ];
  if (!user?.wallet) lines.push(t(lang, "tgLinkFirst"));
  else if (joined) lines.push(t(lang, "tgVerified"));
  else lines.push(t(lang, "tgJoinCheck"));
  const rows = [];
  if (!joined) rows.push([{ text: t(lang, "joinChannel"), url: CHANNEL_URL }]);
  rows.push([{ text: t(lang, "checkAgain"), callback_data: "q:tgcheck" }]);
  if (!user?.wallet) rows.push([{ text: t(lang, "linkWallet"), callback_data: "m:wallet" }]);
  rows.push([{ text: t(lang, "questsBack"), callback_data: "m:quests" }]);
  rows.push(backRow(lang));
  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

function xQuestView(lang) {
  const text = [t(lang, "xQuestTitle"), "", t(lang, "xQuestBody"), "<code>" + escapeHtml(CA) + "</code>", "", t(lang, "xQuestPaste"), "", "<b>+" + fmt(QUESTS.x_share.reward, lang) + " ABO</b>"].join("\n");
  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: t(lang, "openX"), url: X_URL }],
        [{ text: t(lang, "questsBack"), callback_data: "m:quests" }],
        backRow(lang),
      ],
    },
  };
}

function gameQuestView(lang) {
  const text = ["<b>🎮 Burn Runner</b>", "", t(lang, "gameBody"), t(lang, "gamePaste"), "", "<b>+" + fmt(QUESTS.game.reward, lang) + " ABO</b>"].join("\n");
  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: t(lang, "play"), url: GAME_URL }],
        [{ text: t(lang, "sendScore"), callback_data: "q:gamepaste" }],
        [{ text: t(lang, "questsBack"), callback_data: "m:quests" }],
        backRow(lang),
      ],
    },
  };
}

function voteQuestView(from, lang) {
  const user = currentUser(from);
  const text = [
    t(lang, "voteQuestTitle"),
    "",
    t(lang, "voteBody"),
    "",
    t(lang, "statusLabel") + statusMark(user, "vote", lang),
    "<b>+" + fmt(QUESTS.vote.reward, lang) + " ABO</b>",
  ].join("\n");
  const rows = [];
  for (const site of ["coinsniper", "coinvote", "coinmooner"]) {
    rows.push([
      { text: "🗳️ " + VOTE_LABELS[site], url: VOTE_URLS[site] },
      { text: t(lang, "iVoted") + VOTE_LABELS[site], callback_data: "v:" + site },
    ]);
  }
  rows.push([{ text: t(lang, "questsBack"), callback_data: "m:quests" }]);
  rows.push(backRow(lang));
  return { text, keyboard: { inline_keyboard: rows } };
}

function commandOf(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;
  const first = trimmed.split(/\s+/)[0];
  const name = first.slice(1).split("@")[0].toLowerCase();
  return name || null;
}

function argsOf(text) {
  return String(text || "").trim().split(/\s+/).slice(1);
}

async function bindAndReply(token, chatId, from, wallet, lang, messageId) {
  const result = await bindWallet({ from, wallet, token });
  if (result.ok) {
    const memberships = result.membership ? { [String(from.id)]: result.membership } : null;
    try { await evaluateReferrals({ inviteeId: String(from.id), token, memberships }); } catch {}
  }
  const text = bindResultText(result, wallet, lang);
  const user = currentUser(from);
  const keyboard = homeKeyboard(user, lang);
  const s = sessionOf(from);
  if (result.ok && s.returnTo === "tournament") {
    delete s.returnTo;
    keyboard.inline_keyboard.unshift([{ text: t(lang, "tournamentBtn"), callback_data: "m:tournament" }]);
  }
  await show(token, chatId, messageId, text, keyboard);
  return result;
}

async function handlePrivateText(message, token) {
  const from = message.from;
  const chatId = message.chat.id;
  const text = message.text || "";
  // Decide "new to the ledger" before sessionOf() creates UI state for this user.
  const knownBefore = isKnownToLedger(from.id);
  const s = sessionOf(from);
  const lang = langOf(s);
  const command = commandOf(text);

  if (command === "tcount") {
    if (!isAdmin(from) || String(from.id) !== TOURNAMENT_OWNER_ID) return { handled: false };
    await sendTournamentCount(token, chatId);
    return { handled: true };
  }

  if (command === "tournament" || (command === "start" && (argsOf(text)[0] || "").toLowerCase() === "tournament")) {
    s.awaiting = null;
    delete s.returnTo;
    s.screen = "tournament";
    const view = tournamentView(from, lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "lang" || command === "language") {
    s.screen = "lang";
    const view = languageView(lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "invite") {
    s.awaiting = null;
    s.screen = "invite";
    const view = await inviteView(from, token, lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "start" || command === "menu" || command === "quests" || command === "help") {
    if (command === "start") {
      const referrerId = parseReferralPayload(argsOf(text)[0]);
      if (referrerId) {
        try { await recordReferral({ from, referrerId, knownBefore }); } catch {}
      }
    }
    s.awaiting = null;
    s.screen = command === "quests" ? "quests" : "home";
    const view = await renderScreen(s.screen, from, token, lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "price" || command === "burn" || command === "grad" || command === "mystatus") {
    s.screen = command === "mystatus" ? "status" : command;
    const view = await renderScreen(s.screen, from, token, lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "ca" || command === "links") {
    s.screen = "home";
    const view = await renderScreen("home", from, token, lang);
    await send(token, chatId, view.text, view.keyboard);
    return { handled: true };
  }

  if (command === "claim") {
    const wallet = (argsOf(text)[0] || "").trim();
    if (!wallet) {
      s.awaiting = "wallet";
      s.screen = "wallet";
      const view = walletPrompt(lang, currentUser(from));
      await send(token, chatId, view.text, view.keyboard);
      return { handled: true };
    }
    s.awaiting = null;
    await bindAndReply(token, chatId, from, wallet, lang);
    return { handled: true };
  }

  if (command === "submit") {
    const parts = argsOf(text);
    const kind = (parts[0] || "").toLowerCase();
    const proof = parts.slice(1).join(" ").trim();
    if (!["x", "game", "vote"].includes(kind) || !proof) {
      s.screen = "quests";
      const view = await renderScreen("quests", from, token, lang);
      await send(token, chatId, view.text, view.keyboard);
      return { handled: true };
    }
    const result = await submitQuest({ from, kind, proof, token });
    s.awaiting = null;
    await send(token, chatId, submitResultText(result, kind, lang), questsKeyboard(lang));
    return { handled: true };
  }

  if (command === "qpending" || command === "qapprove" || command === "qreject") {
    if (!isAdmin(from)) return { handled: false };
    if (command === "qpending") {
      await sendPending(token, chatId, lang);
      return { handled: true };
    }
    const [id, quest] = argsOf(text);
    if (!id || !quest) {
      await send(token, chatId, "Usage: <code>/" + command + " TELEGRAM_ID telegram|x_share|game|vote</code>");
      return { handled: true };
    }
    const result = await reviewQuest({ telegramId: id, quest: quest.toLowerCase(), approve: command === "qapprove" });
    const body = result.ok
      ? ((command === "qapprove" ? "✅ Approved " : "❌ Rejected ") + escapeHtml(quest) + " for <code>" + escapeHtml(id) + "</code>.")
      : ("Could not update: " + escapeHtml(result.code));
    await send(token, chatId, body);
    return { handled: true };
  }

  if (command) return { handled: false };

  const wallet = extractWallet(text);
  const user = currentUser(from);

  if (s.awaiting === "wallet") {
    if (!wallet) {
      await send(token, chatId, t(lang, "errInvalidWalletRetry"), { inline_keyboard: [backRow(lang)] });
      return { handled: true };
    }
    s.awaiting = null;
    await bindAndReply(token, chatId, from, wallet, lang);
    return { handled: true };
  }

  if (wallet && !user?.wallet) {
    s.awaiting = null;
    await bindAndReply(token, chatId, from, wallet, lang);
    return { handled: true };
  }
  if (wallet && user?.wallet === wallet) {
    await bindAndReply(token, chatId, from, wallet, lang);
    return { handled: true };
  }
  if (wallet && user?.wallet && user.wallet !== wallet) {
    await send(token, chatId, t(lang, "walletAlready", { wallet: escapeHtml(user.wallet) }), homeKeyboard(user, lang));
    return { handled: true };
  }

  if (s.awaiting === "x_share" || s.awaiting === "game") {
    const kind = s.awaiting === "game" ? "game" : "x";
    const result = await submitQuest({ from, kind, proof: text.trim(), token });
    if (result.ok || result.code !== "bad_url") s.awaiting = null;
    await send(token, chatId, submitResultText(result, kind, lang), questsKeyboard(lang));
    return { handled: true };
  }

  // A pasted X link without a chosen quest: if it looks like a status URL, ask which quest.
  if (normalizeXStatus(text.trim())) {
    await send(token, chatId, t(lang, "xLinkChoose"), {
      inline_keyboard: [
        [{ text: t(lang, "btnX"), callback_data: "q:x" }],
        [{ text: "🎮 Burn Runner", callback_data: "q:gamepaste" }],
        backRow(lang),
      ],
    });
    return { handled: true };
  }

  s.screen = "home";
  const view = await renderScreen("home", from, token, lang);
  await send(token, chatId, view.text, view.keyboard);
  return { handled: true };
}

async function sendPending(token, chatId, lang) {
  const pending = listPending();
  if (!pending.length) {
    await send(token, chatId, lang === "tr" ? "İnceleme bekleyen görev yok." : "No quest submissions are pending review.");
    return;
  }
  await send(token, chatId, (lang === "tr" ? "<b>İnceleme bekleyenler (" : "<b>Pending reviews (") + pending.length + ")</b>");
  for (const p of pending.slice(0, 20)) {
    const text = [
      "<b>" + escapeHtml(p.quest) + "</b>",
      "Telegram: <code>" + escapeHtml(p.telegramId) + "</code>" + (p.username ? " @" + escapeHtml(p.username) : ""),
      "Wallet: " + (p.wallet ? "<code>" + escapeHtml(p.wallet) + "</code>" : "—"),
      "Proof: " + escapeHtml(p.proof || "membership"),
    ].join("\n");
    await send(token, chatId, text, {
      inline_keyboard: [[
        { text: "✅ Onayla", callback_data: "a:ok:" + p.telegramId + ":" + p.quest },
        { text: "❌ Reddet", callback_data: "a:no:" + p.telegramId + ":" + p.quest },
      ]],
    });
  }
}

async function handleCallback(query, token) {
  const from = query.from;
  const data = String(query.data || "");
  const message = query.message;
  const chatId = message?.chat?.id;
  const messageId = message?.message_id;
  // Answer immediately so the button spinner disappears.
  const answer = telegramCall(token, "answerCallbackQuery", { callback_query_id: query.id }).catch(() => null);

  if (!from || from.is_bot || !chatId) {
    await answer;
    return { handled: false };
  }
  if (message?.chat?.type && message.chat.type !== "private") {
    await answer;
    return { handled: true };
  }

  const s = sessionOf(from);
  let lang = langOf(s);

  if (data.startsWith("a:")) {
    await answer;
    if (!isAdmin(from)) return { handled: true };
    const [, action, telegramId, quest] = data.split(":");
    const result = await reviewQuest({ telegramId, quest, approve: action === "ok" });
    const body = result.ok
      ? ((action === "ok" ? "✅ Onaylandı / Approved " : "❌ Reddedildi / Rejected ") + escapeHtml(quest) + " · <code>" + escapeHtml(telegramId) + "</code>")
      : ("Could not update: " + escapeHtml(result.code));
    await edit(token, chatId, messageId, body, { inline_keyboard: [] });
    return { handled: true };
  }

  if (data === "m:lang") {
    s.screen = "lang";
    const view = languageView(lang);
    await answer;
    await show(token, chatId, messageId, view.text, view.keyboard);
    return { handled: true };
  }

  if (data.startsWith("lang:")) {
    const picked = data.slice(5);
    if (isSupportedLang(picked)) {
      s.lang = picked;
      s.langExplicit = true;
      lang = picked;
    }
    s.screen = "home";
    const view = await renderScreen("home", from, token, lang);
    await answer;
    await show(token, chatId, messageId, view.text, view.keyboard);
    return { handled: true };
  }

  if (data === "t:wallet") {
    s.awaiting = "wallet";
    s.screen = "wallet";
    s.returnTo = "tournament";
    const view = walletPrompt(lang, currentUser(from));
    await answer;
    await show(token, chatId, messageId, view.text, { inline_keyboard: tournamentNav(lang) });
    return { handled: true };
  }
  if (data === "m:tournament" || data === "t:register") {
    s.awaiting = null;
    delete s.returnTo;
    s.screen = "tournament";
    const view = data === "t:register" ? await tournamentRegisterView(from, lang) : tournamentView(from, lang);
    await answer;
    await show(token, chatId, messageId, view.text, view.keyboard);
    return { handled: true };
  }

  const map = {
    "m:home": "home",
    "m:quests": "quests",
    "m:status": "status",
    "m:price": "price",
    "m:burn": "burn",
    "m:grad": "grad",
    "m:wallet": "wallet",
    "m:invite": "invite",
    "q:tg": "tg",
    "q:x": "x",
    "q:game": "game",
    "q:vote": "vote",
  };

  if (data === "m:wallet") {
    s.awaiting = "wallet";
    s.screen = "wallet";
  } else if (data === "q:x") {
    s.awaiting = "x_share";
    s.screen = "x";
  } else if (data === "q:gamepaste") {
    s.awaiting = "game";
    s.screen = "game";
  } else if (data === "m:home" || data === "m:quests") {
    s.awaiting = null;
  }

  if (data === "q:tgcheck") {
    s.screen = "tg";
    const view = await telegramQuestView(from, token, lang, true);
    await answer;
    await show(token, chatId, messageId, view.text, view.keyboard);
    return { handled: true };
  }

  if (data === "q:gamepaste") {
    const view = gameQuestView(lang);
    const ask = "\n\n" + t(lang, "pasteScoreNow");
    await answer;
    await show(token, chatId, messageId, view.text + ask, view.keyboard);
    return { handled: true };
  }

  if (data.startsWith("v:")) {
    const site = data.slice(2);
    const result = await submitQuest({ from, kind: "vote", proof: site, token });
    s.screen = "vote";
    const view = voteQuestView(from, lang);
    await answer;
    await show(token, chatId, messageId, submitResultText(result, "vote", lang) + "\n\n" + view.text, view.keyboard);
    return { handled: true };
  }

  if (map[data]) {
    s.screen = map[data];
    const view = await renderScreen(s.screen, from, token, lang);
    await answer;
    await show(token, chatId, messageId, view.text, view.keyboard);
    return { handled: true };
  }

  await answer;
  return { handled: false };
}

export async function handleInteractiveUpdate(update, token) {
  if (update?.callback_query) return handleCallback(update.callback_query, token);
  const message = update?.message;
  if (!message || !message.chat) return null;
  if (message.chat.type !== "private") return null;
  if (!message.from || message.from.is_bot) return null;
  const screenshot = await handleVoteScreenshot(update, token);
  if (screenshot) return screenshot;
  if (typeof message.text !== "string") return null;
  return handlePrivateText(message, token);
}

export function resetSessionsForTests() {
  // UI state is stored in the ledger; tests reset it by resetting the ledger.
}
