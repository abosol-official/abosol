// ABO Official Bot — quest command replies (Community Quests & $ABO rewards).

import {
  CA, CHANNEL, QUESTS, QUEST_ORDER, DAILY_CAP, MAX_PER_WALLET, ADMIN_IDS,
  bindWallet, submitQuest, getUserSnapshot, recheckTelegramQuest, listPending, reviewQuest,
  rewardPoolAddress, userTotals, isSolanaAddress,
} from "./quests.js";
import { escapeHtml } from "./handler.js";

const BOT_LINK = "https://t.me/ABOOfficialBot?start=quests";

function fmt(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function poolLine() {
  const pool = rewardPoolAddress();
  if (!pool) return "Reward Pool: <i>coming soon</i>";
  return 'Reward Pool: <a href="https://solscan.io/account/' + pool + '">' + escapeHtml(pool) + "</a>";
}

function argsOf(text) {
  return String(text || "").trim().split(/\s+/).slice(1);
}

export function renderQuests() {
  return [
    "<b>🎯 Earn $ABO — Community Quests</b>",
    "",
    "Complete quests and receive real <b>$ABO</b> in your Solana wallet.",
    "",
    "<b>1. Telegram</b> — <b>" + fmt(QUESTS.telegram.reward) + " ABO</b>",
    "Join " + CHANNEL + ", then send /claim. Membership is checked automatically.",
    "",
    "<b>2. X share</b> — <b>" + fmt(QUESTS.x_share.reward) + " ABO</b>",
    "Follow @ABOCommunityy and post about $ABO including the CA:",
    "<code>" + CA + "</code>",
    "Then send: <code>/submit x https://x.com/yourname/status/123...</code>",
    "",
    "<b>3. Burn Runner</b> — <b>" + fmt(QUESTS.game.reward) + " ABO</b>",
    'Play <a href="https://abosol.vercel.app/game/">$ABO Burn Runner</a> and share your score on X.',
    "Then send: <code>/submit game https://x.com/yourname/status/123...</code>",
    "",
    "<b>4. Vote</b> — <b>" + fmt(QUESTS.vote.reward) + " ABO</b>",
    "Vote for $ABO on CoinSniper, Coinvote or CoinMooner.",
    "Then send: <code>/submit vote coinsniper</code> (or coinvote / coinmooner)",
    "",
    "<b>How to claim</b>",
    "1. <code>/claim YOUR_SOLANA_WALLET</code>",
    "2. Complete quests and submit proof with /submit",
    "3. Track progress with /mystatus",
    "",
    "<b>Rules</b>",
    "• 1 Solana wallet per Telegram account, and 1 Telegram account per wallet",
    "• Each X post link can be used only once",
    "• Up to <b>" + fmt(MAX_PER_WALLET) + " ABO</b> per wallet",
    "• X, game and vote proofs are reviewed by the ABO Team before payout",
    "• Payouts are sent in one daily evening batch, max <b>" + fmt(DAILY_CAP) + " ABO</b> per day",
    "",
    poolLine(),
    'Quests page: <a href="https://abosol.vercel.app/#quests">abosol.vercel.app/#quests</a>',
  ].join("\n");
}

const STATUS_LABEL = {
  verified: "✅ verified — queued for payout",
  pending_review: "🕒 pending review",
  paid: "💸 paid",
  rejected: "❌ not approved",
};

function questStatusLine(user, id) {
  const q = user?.quests?.[id];
  const label = q ? (STATUS_LABEL[q.status] || escapeHtml(q.status)) : "— not done yet";
  const extra = q?.status === "paid" && q.tx ? ' · <a href="https://solscan.io/tx/' + escapeHtml(q.tx) + '">tx</a>' : "";
  return "• " + escapeHtml(QUESTS[id].title) + " (" + fmt(QUESTS[id].reward) + " ABO): " + label + extra;
}

export async function handleQuestCommand(command, message, token) {
  const from = message.from;
  const chat = message.chat;
  const text = message.text || "";
  const reply = (body) => ({ chatId: chat.id, text: body, parseMode: "HTML", replyTo: message.message_id });

  const questCommands = new Set(["quests", "claim", "submit", "mystatus", "qpending", "qapprove", "qreject"]);
  let startQuests = false;
  if (command === "start") {
    const payload = argsOf(text)[0] || "";
    startQuests = payload.toLowerCase() === "quests";
    if (!startQuests) return null;
  } else if (!questCommands.has(command)) {
    return null;
  }

  if (!from || from.is_bot) return null;

  if (chat.type !== "private") {
    return reply('🎯 Quest commands work in a private chat with me. Open <a href="' + BOT_LINK + '">@ABOOfficialBot</a> and send /quests.');
  }

  if (command === "quests" || startQuests) return reply(renderQuests());

  if (command === "claim") {
    const wallet = (argsOf(text)[0] || "").trim();
    if (!wallet) {
      return reply([
        "<b>Claim your quest rewards</b>",
        "",
        "Send your Solana wallet address:",
        "<code>/claim YOUR_SOLANA_WALLET</code>",
        "",
        "Only send your <b>public</b> address. Never share a private key or seed phrase.",
      ].join("\n"));
    }
    const result = await bindWallet({ from, wallet, token });
    if (!result.ok) {
      if (result.code === "invalid_wallet") return reply("❌ That is not a valid Solana wallet address. Check it and send <code>/claim YOUR_SOLANA_WALLET</code> again.");
      if (result.code === "wallet_taken") return reply("❌ This wallet is already linked to another Telegram account. Each wallet can be used by only one Telegram account.");
      if (result.code === "wallet_locked") return reply("❌ Your account already received a payout to <code>" + escapeHtml(result.wallet) + "</code>, so the wallet can no longer be changed.");
      return reply("❌ Could not link the wallet. Please try again shortly.");
    }
    const lines = [
      "<b>✅ Wallet linked</b>",
      "<code>" + escapeHtml(wallet) + "</code>",
      "",
    ];
    const tg = result.user.quests.telegram;
    if (result.membership.state === "member" && tg?.status !== "paid") {
      lines.push("✅ Telegram quest: you are a member of " + CHANNEL + " — <b>" + fmt(QUESTS.telegram.reward) + " ABO</b> verified.");
    } else if (tg?.status === "paid") {
      lines.push("💸 Telegram quest: already paid.");
    } else if (result.membership.state === "unknown") {
      lines.push("🕒 Telegram quest: membership could not be checked automatically, so it is pending ABO Team review.");
    } else {
      lines.push("❌ Telegram quest: you are not a member of " + CHANNEL + " yet.", 'Join <a href="https://t.me/ABOCommunity">' + CHANNEL + "</a> and send /claim again with the same wallet.");
    }
    lines.push(
      "",
      "<b>Next steps</b>",
      "• <code>/submit x &lt;X post link&gt;</code> — " + fmt(QUESTS.x_share.reward) + " ABO",
      "• <code>/submit game &lt;X post link&gt;</code> — " + fmt(QUESTS.game.reward) + " ABO",
      "• <code>/submit vote coinsniper|coinvote|coinmooner</code> — " + fmt(QUESTS.vote.reward) + " ABO",
      "• /mystatus — see your progress",
      "",
      "Verified rewards are sent to your wallet in the daily evening payout.",
    );
    return reply(lines.join("\n"));
  }

  if (command === "submit") {
    const parts = argsOf(text);
    const kind = (parts[0] || "").toLowerCase();
    const proof = parts.slice(1).join(" ").trim();
    const usage = [
      "<b>Submit a quest</b>",
      "",
      "<code>/submit x https://x.com/yourname/status/123...</code>",
      "<code>/submit game https://x.com/yourname/status/123...</code>",
      "<code>/submit vote coinsniper</code> (or coinvote / coinmooner)",
      "",
      "Link your wallet first with <code>/claim YOUR_SOLANA_WALLET</code>.",
    ].join("\n");
    if (!kind) return reply(usage);
    if (!["x", "game", "vote"].includes(kind)) {
      if (kind === "telegram" || kind === "tg") return reply("The Telegram quest is checked automatically when you send <code>/claim YOUR_SOLANA_WALLET</code>.");
      return reply(usage);
    }
    if (!proof) return reply(usage);
    const result = await submitQuest({ from, kind, proof, token });
    if (!result.ok) {
      if (result.code === "no_wallet") return reply("First link your Solana wallet with <code>/claim YOUR_SOLANA_WALLET</code>, then submit again.");
      if (result.code === "bad_url") return reply("❌ Please send a valid X post link, for example <code>https://x.com/yourname/status/1234567890</code>.");
      if (result.code === "bad_vote") return reply("❌ Please choose one of: <code>coinsniper</code>, <code>coinvote</code>, <code>coinmooner</code>.");
      if (result.code === "proof_used") return reply(result.own ? "❌ You already used this X post link for a quest. Each link can be used only once." : "❌ This X post link was already submitted. Each link can be used only once.");
      if (result.code === "already") {
        const label = STATUS_LABEL[result.status] || escapeHtml(result.status);
        if (result.status === "rejected") return reply("This quest was not approved" + (kind === "vote" ? " for that site." : ". You can submit a different X post link."));
        return reply("You already submitted this quest: " + label + ". See /mystatus.");
      }
      return reply(usage);
    }
    const q = QUESTS[result.questId];
    return reply([
      "<b>🕒 Submission received</b>",
      escapeHtml(q.title) + " — <b>" + fmt(q.reward) + " ABO</b>",
      "Proof: " + escapeHtml(result.proof),
      "",
      "Status: pending ABO Team review. Once verified, it is paid in the daily evening payout.",
      "See /mystatus for your progress.",
    ].join("\n"));
  }

  if (command === "mystatus") {
    const snap = getUserSnapshot(from.id);
    if (!snap) {
      return reply(["You have not started yet.", "", "Send <code>/claim YOUR_SOLANA_WALLET</code> to begin.", "", "See all quests: /quests"].join("\n"));
    }
    const { user } = snap.wallet ? await recheckTelegramQuest(from.id, token) : { user: snap };
    const totals = userTotals(user);
    const lines = [
      "<b>🎯 Your $ABO quest status</b>",
      "",
      "Wallet: " + (user.wallet ? "<code>" + escapeHtml(user.wallet) + "</code>" : "<i>not linked — send /claim YOUR_SOLANA_WALLET</i>"),
      "",
      ...QUEST_ORDER.map((id) => questStatusLine(user, id)),
      "",
      "Verified, waiting for payout: <b>" + fmt(totals.verifiedUnpaid) + " ABO</b>",
      "Pending review: <b>" + fmt(totals.pendingReview) + " ABO</b>",
      "Total pending: <b>" + fmt(totals.pending) + " ABO</b>",
      "Already paid: <b>" + fmt(totals.paid) + " ABO</b>",
      "",
      "Payouts: one batch every evening. Max " + fmt(MAX_PER_WALLET) + " ABO per wallet, " + fmt(DAILY_CAP) + " ABO per day across all users.",
      poolLine(),
    ];
    return reply(lines.join("\n"));
  }

  // Admin review commands (ABO Team only). Hidden from /help for other users.
  if (!ADMIN_IDS.has(String(from.id))) return null;

  if (command === "qpending") {
    const pending = listPending();
    if (!pending.length) return reply("No quest submissions are pending review.");
    const lines = ["<b>Pending quest reviews (" + pending.length + ")</b>", ""];
    for (const p of pending.slice(0, 40)) {
      lines.push("• <code>" + escapeHtml(p.telegramId) + "</code> " + escapeHtml(p.quest) + " — " + escapeHtml(p.proof || "membership") + (p.username ? " (@" + escapeHtml(p.username) + ")" : ""));
    }
    lines.push("", "Approve: <code>/qapprove TELEGRAM_ID quest</code>", "Reject: <code>/qreject TELEGRAM_ID quest</code>", "quest = telegram | x_share | game | vote");
    return reply(lines.join("\n"));
  }

  if (command === "qapprove" || command === "qreject") {
    const [id, quest] = argsOf(text);
    if (!id || !quest) return reply("Usage: <code>/" + command + " TELEGRAM_ID telegram|x_share|game|vote</code>");
    const result = await reviewQuest({ telegramId: id, quest: quest.toLowerCase(), approve: command === "qapprove" });
    if (!result.ok) return reply("Could not update: " + escapeHtml(result.code));
    return reply((command === "qapprove" ? "✅ Approved " : "❌ Rejected ") + escapeHtml(quest) + " for <code>" + escapeHtml(id) + "</code>.");
  }

  return null;
}

export { isSolanaAddress };
