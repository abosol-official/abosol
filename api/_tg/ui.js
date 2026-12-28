// ABO Official Bot — inline-button dashboard, wallet binding and quest flows.

import {
  CA, CHANNEL, QUESTS, QUEST_ORDER, DAILY_CAP, MAX_PER_WALLET, ADMIN_IDS,
  bindWallet, submitQuest, getUserSnapshot, recheckTelegramQuest, listPending, reviewQuest,
  rewardPoolAddress, userTotals, isSolanaAddress, normalizeXStatus,
  getUiState, putUiState,
} from "./quests.js";
import { escapeHtml, progressBar } from "./handler.js";
import { snapshot } from "./cache.js";
import { telegramCall } from "./telegram.js";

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
    const code = String(from.language_code || "").toLowerCase();
    const lang = !code || code.startsWith("tr") ? "tr" : "en";
    s = { lang, awaiting: null, screen: "home", langLocked: false };
    putUiState(id, s);
  } else {
    s.lang = s.lang === "en" ? "en" : "tr";
    if (s.awaiting === undefined) s.awaiting = null;
    s.screen ||= "home";
  }
  return s;
}

function fmt(n, lang) {
  const value = Number(n || 0);
  return value.toLocaleString(lang === "tr" ? "tr-TR" : "en-US");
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
  if (!q) return lang === "tr" ? "⬜ Yapılmadı" : "⬜ Not done";
  if (q.status === "verified" || q.status === "paid") return lang === "tr" ? "✅ Onaylandı" : "✅ Approved";
  if (q.status === "pending_review") return lang === "tr" ? "⏳ İncelemede" : "⏳ In review";
  if (q.status === "rejected") return lang === "tr" ? "❌ Onaylanmadı" : "❌ Not approved";
  return lang === "tr" ? "⬜ Yapılmadı" : "⬜ Not done";
}

function poolLines(lang) {
  const data = snapshot();
  const pool = rewardPoolAddress() || data.rewards?.wallet || null;
  const lines = [];
  if (pool) {
    lines.push((lang === "tr" ? "Ödül havuzu: " : "Reward pool: ") + '<a href="https://solscan.io/account/' + escapeHtml(pool) + '">' + escapeHtml(shortWallet(pool)) + "</a>");
  }
  const bal = data.rewards?.poolBalance;
  const tokenBal = bal && typeof bal === "object" ? (bal.abo ?? bal.token ?? bal.amount) : bal;
  if (tokenBal !== undefined && tokenBal !== null && Number.isFinite(Number(tokenBal))) {
    lines.push((lang === "tr" ? "Havuz bakiyesi: " : "Pool balance: ") + "<b>" + escapeHtml(fmt(tokenBal, lang)) + " ABO</b>");
  }
  return lines;
}

function backRow(lang) {
  return [{ text: lang === "tr" ? "⬅️ Ana Menü" : "⬅️ Main Menu", callback_data: "m:home" }];
}

function homeKeyboard(user, lang) {
  const walletBtn = user?.wallet
    ? (lang === "tr" ? "👛 Cüzdanım: " : "👛 My wallet: ") + shortWallet(user.wallet)
    : (lang === "tr" ? "👛 Cüzdan Bağla" : "👛 Link Wallet");
  return {
    inline_keyboard: [
      [{ text: walletBtn, callback_data: "m:wallet" }],
      [
        { text: lang === "tr" ? "📋 Görevler (" + fmt(MAX_PER_WALLET, lang) + " ABO)" : "📋 Quests (" + fmt(MAX_PER_WALLET, lang) + " ABO)", callback_data: "m:quests" },
        { text: lang === "tr" ? "💰 Durumum" : "💰 My Status", callback_data: "m:status" },
      ],
      [
        { text: lang === "tr" ? "📊 Fiyat" : "📊 Price", callback_data: "m:price" },
        { text: lang === "tr" ? "🔥 Yakım" : "🔥 Burn", callback_data: "m:burn" },
        { text: lang === "tr" ? "📈 Mezuniyet" : "📈 Graduation", callback_data: "m:grad" },
      ],
      [
        { text: "🎮 Burn Runner", url: GAME_URL },
        { text: lang === "tr" ? "🌐 Site" : "🌐 Website", url: SITE_URL },
      ],
      [{ text: "🇹🇷 Türkçe / 🇬🇧 English", callback_data: "m:lang" }],
    ],
  };
}

function homeText(user, lang, name) {
  const hello = escapeHtml((name || "").trim() || (lang === "tr" ? "dostum" : "friend"));
  const wallet = user?.wallet
    ? "<code>" + escapeHtml(user.wallet) + "</code>"
    : (lang === "tr" ? "<i>bağlı değil</i>" : "<i>not linked</i>");
  const lines = lang === "tr"
    ? [
        "<b>$ABO — Built on Proof.</b>",
        "",
        "Merhaba <b>" + hello + "</b>! Görevleri butonlarla yap, cüzdanını komut yazmadan bağla.",
        "",
        "Cüzdan: " + wallet,
        "Görev ödülü: cüzdan başına en fazla <b>" + fmt(MAX_PER_WALLET, lang) + " ABO</b>",
        "Ödeme: her akşam tek toplu dağıtım, günlük tavan <b>" + fmt(DAILY_CAP, lang) + " ABO</b>",
      ]
    : [
        "<b>$ABO — Built on Proof.</b>",
        "",
        "Hi <b>" + hello + "</b>! Complete quests with buttons and link your wallet without typing commands.",
        "",
        "Wallet: " + wallet,
        "Quest rewards: up to <b>" + fmt(MAX_PER_WALLET, lang) + " ABO</b> per wallet",
        "Payout: one daily evening batch, daily cap <b>" + fmt(DAILY_CAP, lang) + " ABO</b>",
      ];
  lines.push(...poolLines(lang));
  lines.push("", "<b>CA</b>", "<code>" + escapeHtml(CA) + "</code>");
  return lines.join("\n");
}

function questsText(user, lang) {
  const lines = lang === "tr"
    ? ["<b>📋 Görevler</b>", "", "Bir göreve dokun. Cüzdan bağlı değilse önce cüzdanını bağla.", ""]
    : ["<b>📋 Quests</b>", "", "Tap a quest. Link your wallet first if it is not linked yet.", ""];
  const titles = lang === "tr"
    ? { telegram: "Telegram kanalı", x_share: "X paylaşımı", game: "Burn Runner", vote: "Dizin oylaması" }
    : { telegram: "Telegram channel", x_share: "X share", game: "Burn Runner", vote: "Directory vote" };
  for (const id of QUEST_ORDER) {
    lines.push("• " + titles[id] + " (+" + fmt(QUESTS[id].reward, lang) + " ABO): " + statusMark(user, id, lang));
  }
  lines.push("", lang === "tr"
    ? "Kurallar: 1 Telegram = 1 cüzdan · her X linki bir kez · X, oyun ve oy kanıtları ABO Team incelemesinden sonra ödenir."
    : "Rules: 1 Telegram = 1 wallet · each X link once · X, game and vote proofs are paid after ABO Team review.");
  return lines.join("\n");
}

function questsKeyboard(lang) {
  return {
    inline_keyboard: [
      [{ text: (lang === "tr" ? "📢 Telegram Kanalı" : "📢 Telegram Channel") + " (+" + fmt(QUESTS.telegram.reward, lang) + " ABO)", callback_data: "q:tg" }],
      [{ text: (lang === "tr" ? "🐦 X Paylaşımı" : "🐦 X Share") + " (+" + fmt(QUESTS.x_share.reward, lang) + " ABO)", callback_data: "q:x" }],
      [{ text: "🎮 Burn Runner (+" + fmt(QUESTS.game.reward, lang) + " ABO)", callback_data: "q:game" }],
      [{ text: (lang === "tr" ? "🗳️ Dizin Oylaması" : "🗳️ Directory Vote") + " (+" + fmt(QUESTS.vote.reward, lang) + " ABO)", callback_data: "q:vote" }],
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
  const unavailable = lang === "tr" ? "Canlı fiyat şu an yok. Biraz sonra tekrar dene." : "Live price is temporarily unavailable. Try again shortly.";
  if (!market) {
    return { text: "<b>" + (lang === "tr" ? "📊 $ABO Fiyat" : "📊 $ABO Price") + "</b>\n\n" + unavailable, keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const vol = market.volume24hUsd === null || market.volume24hUsd === undefined ? (lang === "tr" ? "Yok" : "Unavailable") : formatUsd(market.volume24hUsd, 2);
  const ch = market.change24hPct === null || market.change24hPct === undefined ? (lang === "tr" ? "Yok" : "Unavailable") : ((market.change24hPct > 0 ? "+" : "") + Number(market.change24hPct).toFixed(2) + "%");
  const lines = lang === "tr"
    ? ["<b>📊 $ABO Fiyat</b>", "", "Fiyat: <b>" + escapeHtml(formatUsd(market.priceUsd) || "Yok") + "</b>", "Piyasa değeri: <b>" + escapeHtml(formatUsd(market.marketCapUsd) || "Yok") + "</b>", "24s hacim: <b>" + escapeHtml(vol) + "</b>", "24s değişim: <b>" + escapeHtml(ch) + "</b>", "", '<a href="' + SITE_URL + '">Canlı grafik</a>']
    : ["<b>📊 $ABO Price</b>", "", "Price: <b>" + escapeHtml(formatUsd(market.priceUsd) || "Unavailable") + "</b>", "Market cap: <b>" + escapeHtml(formatUsd(market.marketCapUsd) || "Unavailable") + "</b>", "24h volume: <b>" + escapeHtml(vol) + "</b>", "24h change: <b>" + escapeHtml(ch) + "</b>", "", '<a href="' + SITE_URL + '">Live chart</a>'];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function burnView(lang) {
  const data = snapshot();
  const supply = data.supply;
  if (!supply) {
    return { text: "<b>" + (lang === "tr" ? "🔥 $ABO Yakım" : "🔥 $ABO Burns") + "</b>\n\n" + (lang === "tr" ? "Canlı arz verisi şu an yok." : "Live supply data is temporarily unavailable."), keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const list = Array.isArray(data.burns?.burns) ? data.burns.burns : [];
  const latest = list.find((b) => typeof b?.solscanUrl === "string" && b.solscanUrl.startsWith("https://solscan.io/tx/"));
  const amount = (v) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const lines = lang === "tr"
    ? ["<b>🔥 $ABO Yakım</b>", "", "Dolaşımdaki arz: <b>" + amount(supply.currentSupply) + " $ABO</b>", "Toplam yakılan: <b>" + amount(supply.burned) + " $ABO</b>", "Yakım oranı: <b>" + Number(supply.burnedPct || 0).toFixed(2) + "%</b>", ""]
    : ["<b>🔥 $ABO Burns</b>", "", "Circulating supply: <b>" + amount(supply.currentSupply) + " $ABO</b>", "Total burned: <b>" + amount(supply.burned) + " $ABO</b>", "Burned: <b>" + Number(supply.burnedPct || 0).toFixed(2) + "%</b>", ""];
  if (latest) {
    lines.push((lang === "tr" ? "Son yakım: " : "Latest burn: ") + amount(latest.amount) + ' $ABO · <a href="' + escapeHtml(latest.solscanUrl) + '">Solscan</a>');
  }
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function gradView(lang) {
  const grad = snapshot().graduation;
  if (!grad) {
    return { text: "<b>" + (lang === "tr" ? "📈 $ABO Mezuniyet" : "📈 $ABO Graduation") + "</b>\n\n" + (lang === "tr" ? "Canlı mezuniyet verisi şu an yok." : "Live graduation data is temporarily unavailable."), keyboard: { inline_keyboard: [backRow(lang)] } };
  }
  const pct = num(grad.progressPct) ?? 0;
  const complete = Boolean(grad.complete) || pct >= 100;
  const shown = complete ? 100 : pct;
  const lines = lang === "tr"
    ? ["<b>📈 $ABO Mezuniyet</b>", "Pump.fun → PumpSwap", "", "<code>" + progressBar(shown) + "</code> <b>" + shown.toFixed(2) + "%</b>", "", complete ? "Durum: <b>PumpSwap'e mezun oldu</b>" : "Durum: <b>Bonding curve üzerinde</b>", "Gerçek SOL: <b>" + Number(grad.realSolReserves || 0).toFixed(2) + " SOL</b> / " + Number(grad.targetSol || 85).toFixed(2) + " SOL", "Kalan: <b>" + Number(grad.remainingSol || 0).toFixed(2) + " SOL</b>"]
    : ["<b>📈 $ABO Graduation</b>", "Pump.fun → PumpSwap", "", "<code>" + progressBar(shown) + "</code> <b>" + shown.toFixed(2) + "%</b>", "", complete ? "Status: <b>Graduated to PumpSwap</b>" : "Status: <b>On the bonding curve</b>", "Real SOL reserves: <b>" + Number(grad.realSolReserves || 0).toFixed(2) + " SOL</b> / " + Number(grad.targetSol || 85).toFixed(2) + " SOL", "Remaining: <b>" + Number(grad.remainingSol || 0).toFixed(2) + " SOL</b>"];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

async function statusView(from, token, lang) {
  let user = getUserSnapshot(from.id);
  if (user?.wallet) {
    const refreshed = await recheckTelegramQuest(from.id, token);
    if (refreshed?.user) user = refreshed.user;
  }
  if (!user) {
    const text = lang === "tr"
      ? "<b>💰 Durumum</b>\n\nHenüz başlamadın. Cüzdanını bağlamak için <b>👛 Cüzdan Bağla</b> butonuna dokun veya Solana adresini buraya yapıştır."
      : "<b>💰 My Status</b>\n\nYou have not started yet. Tap <b>👛 Link Wallet</b> or paste your Solana address here.";
    return { text, keyboard: { inline_keyboard: [[{ text: lang === "tr" ? "👛 Cüzdan Bağla" : "👛 Link Wallet", callback_data: "m:wallet" }], backRow(lang)] } };
  }
  const totals = userTotals(user);
  const titles = lang === "tr"
    ? { telegram: "Telegram", x_share: "X paylaşımı", game: "Burn Runner", vote: "Oylama" }
    : { telegram: "Telegram", x_share: "X share", game: "Burn Runner", vote: "Vote" };
  const lines = [
    lang === "tr" ? "<b>💰 Durumum</b>" : "<b>💰 My Status</b>",
    "",
    (lang === "tr" ? "Cüzdan: " : "Wallet: ") + (user.wallet ? "<code>" + escapeHtml(user.wallet) + "</code>" : (lang === "tr" ? "<i>bağlı değil</i>" : "<i>not linked</i>")),
    "",
    ...QUEST_ORDER.map((id) => "• " + titles[id] + " (" + fmt(QUESTS[id].reward, lang) + " ABO): " + statusMark(user, id, lang)),
    "",
    (lang === "tr" ? "Onaylı, ödeme bekleyen: " : "Verified, waiting for payout: ") + "<b>" + fmt(totals.verifiedUnpaid, lang) + " ABO</b>",
    (lang === "tr" ? "İncelemede: " : "In review: ") + "<b>" + fmt(totals.pendingReview, lang) + " ABO</b>",
    (lang === "tr" ? "Ödenen: " : "Paid: ") + "<b>" + fmt(totals.paid, lang) + " ABO</b>",
  ];
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function walletPrompt(lang, user) {
  const lines = lang === "tr"
    ? ["<b>👛 Cüzdan Bağla</b>", "", "Solana cüzdan adresini direkt buraya yapıştırıp gönder (örnek: Phantom adresin).", "", "Sadece <b>açık</b> adresini gönder. Özel anahtar veya kurtarma ifadesi paylaşma."]
    : ["<b>👛 Link Wallet</b>", "", "Paste your Solana wallet address here and send it (for example your Phantom address).", "", "Send only your <b>public</b> address. Never share a private key or seed phrase."];
  if (user?.wallet) {
    lines.splice(2, 0, (lang === "tr" ? "Şu an bağlı: " : "Currently linked: ") + "<code>" + escapeHtml(user.wallet) + "</code>", "");
  }
  return { text: lines.join("\n"), keyboard: { inline_keyboard: [backRow(lang)] } };
}

function bindResultText(result, wallet, lang) {
  if (!result.ok) {
    if (result.code === "invalid_wallet") return lang === "tr" ? "❌ Bu geçerli bir Solana cüzdan adresi değil. Phantom adresini kontrol edip tekrar yapıştır." : "❌ That is not a valid Solana wallet address. Check it and paste it again.";
    if (result.code === "wallet_taken") return lang === "tr" ? "❌ Bu cüzdan başka bir Telegram hesabına bağlı. Her cüzdan yalnızca bir Telegram hesabı tarafından kullanılabilir." : "❌ This wallet is already linked to another Telegram account.";
    if (result.code === "wallet_locked") return lang === "tr" ? "❌ Hesabın daha önce <code>" + escapeHtml(result.wallet) + "</code> adresine ödeme aldığı için cüzdan değiştirilemez." : "❌ This account already received a payout to <code>" + escapeHtml(result.wallet) + "</code>, so the wallet cannot be changed.";
    return lang === "tr" ? "❌ Cüzdan bağlanamadı. Biraz sonra tekrar dene." : "❌ Could not link the wallet. Please try again shortly.";
  }
  const tg = result.user.quests.telegram;
  const lines = [
    lang === "tr" ? "<b>✅ Cüzdan bağlandı</b>" : "<b>✅ Wallet linked</b>",
    "<code>" + escapeHtml(wallet) + "</code>",
    "",
  ];
  if (result.membership.state === "member" && tg?.status !== "paid") {
    lines.push(lang === "tr"
      ? "✅ Telegram görevi: " + CHANNEL + " üyesisin — <b>" + fmt(QUESTS.telegram.reward, lang) + " ABO</b> onaylandı."
      : "✅ Telegram quest: you are a member of " + CHANNEL + " — <b>" + fmt(QUESTS.telegram.reward, lang) + " ABO</b> verified.");
  } else if (tg?.status === "paid") {
    lines.push(lang === "tr" ? "💸 Telegram görevi: zaten ödendi." : "💸 Telegram quest: already paid.");
  } else if (result.membership.state === "unknown") {
    lines.push(lang === "tr" ? "⏳ Telegram görevi: üyelik otomatik kontrol edilemedi, ABO Team incelemesinde." : "⏳ Telegram quest: membership could not be checked automatically, pending ABO Team review.");
  } else {
    lines.push(lang === "tr"
      ? "❌ Telegram görevi: henüz " + CHANNEL + " üyesi değilsin. Katıl, sonra Görevler'den tekrar kontrol et."
      : "❌ Telegram quest: you are not a member of " + CHANNEL + " yet. Join, then check again from Quests.");
  }
  lines.push("", lang === "tr" ? "Sıradaki görevler için <b>📋 Görevler</b> butonunu kullan." : "Use <b>📋 Quests</b> for the next quests.");
  return lines.join("\n");
}

function submitResultText(result, kind, lang) {
  if (!result.ok) {
    if (result.code === "no_wallet") return lang === "tr" ? "Önce Solana cüzdanını bağla. Adresi buraya yapıştırman yeterli." : "Link your Solana wallet first. Just paste the address here.";
    if (result.code === "bad_url") return lang === "tr" ? "❌ Geçerli bir X gönderi linki gönder. Örnek: <code>https://x.com/yourname/status/1234567890</code>" : "❌ Send a valid X post link, for example <code>https://x.com/yourname/status/1234567890</code>.";
    if (result.code === "bad_vote") return lang === "tr" ? "❌ CoinSniper, Coinvote veya CoinMooner seç." : "❌ Choose CoinSniper, Coinvote or CoinMooner.";
    if (result.code === "proof_used") return result.own
      ? (lang === "tr" ? "❌ Bu X linkini zaten kullandın. Her link yalnızca bir kez kullanılabilir." : "❌ You already used this X post link. Each link can be used only once.")
      : (lang === "tr" ? "❌ Bu X linki daha önce gönderildi. Her link yalnızca bir kez kullanılabilir." : "❌ This X post link was already submitted. Each link can be used only once.");
    if (result.code === "already") {
      if (result.status === "rejected") return lang === "tr" ? "Bu görev onaylanmadı. Farklı bir kanıt gönderebilirsin." : "This quest was not approved. You can submit a different proof.";
      return lang === "tr" ? "Bu görevi zaten gönderdin. Durumunu 💰 Durumum'dan görebilirsin." : "You already submitted this quest. Check 💰 My Status.";
    }
    return lang === "tr" ? "Gönderim alınamadı." : "Could not accept the submission.";
  }
  const q = QUESTS[result.questId];
  return [
    lang === "tr" ? "<b>⏳ Gönderim alındı</b>" : "<b>⏳ Submission received</b>",
    escapeHtml(q.title) + " — <b>" + fmt(q.reward, lang) + " ABO</b>",
    (lang === "tr" ? "Kanıt: " : "Proof: ") + escapeHtml(result.proof),
    "",
    lang === "tr" ? "Durum: ABO Team incelemesinde. Onaylanınca akşam toplu ödemesinde cüzdanına gider." : "Status: pending ABO Team review. Once verified, it is paid in the daily evening payout.",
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

async function renderScreen(screen, from, token, lang) {
  const user = currentUser(from);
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
  return { text: homeText(user, lang, from.first_name), keyboard: homeKeyboard(user, lang) };
}

async function telegramQuestView(from, token, lang, recheck) {
  let user = currentUser(from);
  if (recheck && user?.wallet) {
    const refreshed = await recheckTelegramQuest(from.id, token);
    if (refreshed?.user) user = refreshed.user;
  }
  const tg = user?.quests?.telegram;
  const joined = tg?.status === "verified" || tg?.status === "paid";
  const lines = [
    lang === "tr" ? "<b>📢 Telegram Kanalı</b>" : "<b>📢 Telegram Channel</b>",
    "",
    CHANNEL + " — <b>" + fmt(QUESTS.telegram.reward, lang) + " ABO</b>",
    (lang === "tr" ? "Durum: " : "Status: ") + statusMark(user, "telegram", lang),
    "",
  ];
  if (!user?.wallet) lines.push(lang === "tr" ? "Önce cüzdanını bağla. Üyelik, cüzdan bağlanınca otomatik kontrol edilir." : "Link your wallet first. Membership is checked automatically when the wallet is linked.");
  else if (joined) lines.push(lang === "tr" ? "Üyeliğin doğrulandı." : "Your membership is verified.");
  else lines.push(lang === "tr" ? "Kanala katıl, sonra <b>🔄 Tekrar Kontrol Et</b> butonuna dokun." : "Join the channel, then tap <b>🔄 Check Again</b>.");
  const rows = [];
  if (!joined) rows.push([{ text: lang === "tr" ? "📢 @ABOCommunity'ye Katıl" : "📢 Join @ABOCommunity", url: CHANNEL_URL }]);
  rows.push([{ text: lang === "tr" ? "🔄 Tekrar Kontrol Et" : "🔄 Check Again", callback_data: "q:tgcheck" }]);
  if (!user?.wallet) rows.push([{ text: lang === "tr" ? "👛 Cüzdan Bağla" : "👛 Link Wallet", callback_data: "m:wallet" }]);
  rows.push([{ text: lang === "tr" ? "⬅️ Görevler" : "⬅️ Quests", callback_data: "m:quests" }]);
  rows.push(backRow(lang));
  return { text: lines.join("\n"), keyboard: { inline_keyboard: rows } };
}

function xQuestView(lang) {
  const text = lang === "tr"
    ? ["<b>🐦 X Paylaşımı</b>", "", "@ABOCommunityy hesabını takip et ve $ABO hakkında, CA'yı içeren bir gönderi paylaş:", "<code>" + escapeHtml(CA) + "</code>", "", "Sonra X gönderi linkini direkt buraya yapıştır. Komut yazmana gerek yok.", "", "<b>+" + fmt(QUESTS.x_share.reward, lang) + " ABO</b>"].join("\n")
    : ["<b>🐦 X Share</b>", "", "Follow @ABOCommunityy and post about $ABO including the CA:", "<code>" + escapeHtml(CA) + "</code>", "", "Then paste your X post link here. No command needed.", "", "<b>+" + fmt(QUESTS.x_share.reward, lang) + " ABO</b>"].join("\n");
  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: lang === "tr" ? "🐦 @ABOCommunityy'yi Aç" : "🐦 Open @ABOCommunityy", url: X_URL }],
        [{ text: lang === "tr" ? "⬅️ Görevler" : "⬅️ Quests", callback_data: "m:quests" }],
        backRow(lang),
      ],
    },
  };
}

function gameQuestView(lang) {
  const text = lang === "tr"
    ? ["<b>🎮 Burn Runner</b>", "", "Oyunu oyna ve skorunu X'te paylaş.", "Sonra <b>📤 Skor Linki Gönder</b> butonuna dokun ve X skor linkini buraya yapıştır.", "", "<b>+" + fmt(QUESTS.game.reward, lang) + " ABO</b>"].join("\n")
    : ["<b>🎮 Burn Runner</b>", "", "Play the game and share your score on X.", "Then tap <b>📤 Send Score Link</b> and paste the X score link here.", "", "<b>+" + fmt(QUESTS.game.reward, lang) + " ABO</b>"].join("\n");
  return {
    text,
    keyboard: {
      inline_keyboard: [
        [{ text: lang === "tr" ? "🎮 Oyunu Aç" : "🎮 Play", url: GAME_URL }],
        [{ text: lang === "tr" ? "📤 Skor Linki Gönder" : "📤 Send Score Link", callback_data: "q:gamepaste" }],
        [{ text: lang === "tr" ? "⬅️ Görevler" : "⬅️ Quests", callback_data: "m:quests" }],
        backRow(lang),
      ],
    },
  };
}

function voteQuestView(from, lang) {
  const user = currentUser(from);
  const text = [
    lang === "tr" ? "<b>🗳️ Dizin Oylaması</b>" : "<b>🗳️ Directory Vote</b>",
    "",
    lang === "tr" ? "Sitelerden birinde $ABO için oy ver, sonra aynı sitenin <b>✅ Oyladım</b> butonuna dokun. Yazmana gerek yok." : "Vote for $ABO on one of the sites, then tap that site's <b>✅ I voted</b> button. No typing needed.",
    "",
    (lang === "tr" ? "Durum: " : "Status: ") + statusMark(user, "vote", lang),
    "<b>+" + fmt(QUESTS.vote.reward, lang) + " ABO</b>",
  ].join("\n");
  const rows = [];
  for (const site of ["coinsniper", "coinvote", "coinmooner"]) {
    rows.push([
      { text: "🗳️ " + VOTE_LABELS[site], url: VOTE_URLS[site] },
      { text: (lang === "tr" ? "✅ Oyladım · " : "✅ I voted · ") + VOTE_LABELS[site], callback_data: "v:" + site },
    ]);
  }
  rows.push([{ text: lang === "tr" ? "⬅️ Görevler" : "⬅️ Quests", callback_data: "m:quests" }]);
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
  const text = bindResultText(result, wallet, lang);
  const user = currentUser(from);
  const keyboard = homeKeyboard(user, lang);
  await show(token, chatId, messageId, text, keyboard);
  return result;
}

async function handlePrivateText(message, token) {
  const from = message.from;
  const chatId = message.chat.id;
  const text = message.text || "";
  const s = sessionOf(from);
  const lang = s.lang;
  const command = commandOf(text);

  if (command === "start" || command === "menu" || command === "quests" || command === "help") {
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
      await send(token, chatId, lang === "tr" ? "❌ Bu geçerli bir Solana cüzdan adresi değil. Phantom adresini yapıştırıp tekrar gönder." : "❌ That is not a valid Solana wallet address. Paste your Phantom address and send it again.", { inline_keyboard: [backRow(lang)] });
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
    await send(token, chatId, lang === "tr"
      ? "Cüzdanın zaten bağlı: <code>" + escapeHtml(user.wallet) + "</code>\nDeğiştirmek için <b>👛 Cüzdanım</b> butonuna dokunup yeni adresi gönder."
      : "Your wallet is already linked: <code>" + escapeHtml(user.wallet) + "</code>\nTo change it, tap <b>👛 My wallet</b> and send the new address.", homeKeyboard(user, lang));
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
    await send(token, chatId, lang === "tr"
      ? "Bu bir X linki. Hangi görev için olduğunu seç:"
      : "This is an X link. Choose which quest it is for:", {
      inline_keyboard: [
        [{ text: lang === "tr" ? "🐦 X Paylaşımı" : "🐦 X Share", callback_data: "q:x" }],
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
  let lang = s.lang;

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
    s.lang = s.lang === "tr" ? "en" : "tr";
    s.langLocked = true;
    lang = s.lang;
    const view = await renderScreen(s.screen || "home", from, token, lang);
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
    const ask = lang === "tr" ? "\n\nX skor linkini şimdi buraya yapıştır." : "\n\nPaste your X score link here now.";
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
  if (typeof message.text !== "string") return null;
  return handlePrivateText(message, token);
}

export function resetSessionsForTests() {
  // UI state is stored in the ledger; tests reset it by resetting the ledger.
}
