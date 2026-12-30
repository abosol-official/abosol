// ABO Official Bot — Community Quest & Reward ledger with anti-sybil rules.
// Zero dependencies. The ledger is a local JSON file shared with the payout script.

import fs from "node:fs";
import { loadLedger, saveLedger, normalizeLedger } from "./store.js";

export const CA = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
export const CHANNEL = "@ABOCommunity";
const DEFAULT_REWARD_POOL = "97BCg3ytT9KSJgrpjQjFFJHRVj5qWJXjGo7JnTkExZc8";
export const REWARD_POOL_FILE = "/workspace/abo-rewards/reward-pool.json";

export const DAILY_CAP = 50_000;
export const MAX_PER_WALLET = 12_500;

export const QUESTS = {
  telegram: { id: "telegram", reward: 2_500, title: "Join @ABOCommunity" },
  x_share: { id: "x_share", reward: 5_000, title: "Follow @ABOCommunityy & post about $ABO" },
  game: { id: "game", reward: 2_500, title: "Play $ABO Burn Runner & share your score" },
  vote: { id: "vote", reward: 2_500, title: "Vote for $ABO on CoinSniper / Coinvote / CoinMooner" },
};
export const QUEST_ORDER = ["telegram", "x_share", "game", "vote"];

// "Invite a friend" referral rewards. Stored on the referrer as quests.referral_1 ... quests.referral_5
// (one 1,000 ABO entry per valid referral), so each entry is paid and marked paid independently.
export const REFERRAL_REWARD = 1_000;
export const REFERRAL_MAX_VALID = 5;
export const REFERRAL_CAP = REFERRAL_REWARD * REFERRAL_MAX_VALID; // 5,000 ABO per referrer, separate from the 12,500 quest cap
export const REFERRAL_MAX_CREDITS_PER_DAY = 3; // rate limit: valid referrals credited per referrer per rolling 24h
export const BOT_USERNAME = "ABOOfficialBot";
const REFERRAL_KEY_RE = /^referral_[1-5]$/;

export function isReferralKey(key) {
  return REFERRAL_KEY_RE.test(String(key || ""));
}

export function referralKeysOf(user) {
  return Object.keys(user?.quests || {}).filter(isReferralKey).sort();
}

export function inviteLinkFor(telegramId) {
  return "https://t.me/" + BOT_USERNAME + "?start=ref_" + String(telegramId);
}

export function parseReferralPayload(payload) {
  const m = String(payload || "").trim().match(/^ref_(\d{1,20})$/);
  return m ? m[1] : null;
}

/** True when this Telegram id already appears in the ledger (user record or UI state). */
export function isKnownToLedger(telegramId) {
  const ledger = readLedger();
  const id = String(telegramId);
  return Boolean(ledger.users?.[id] || ledger.uiState?.[id]);
}
export const VOTE_SITES = ["coinsniper", "coinvote", "coinmooner"];

// Telegram user ID of the @ABOCommunity channel creator (ABO Team), used for review commands.
export const ADMIN_IDS = new Set(
  String(process.env.ABO_QUEST_ADMIN_IDS || "8945763686").split(",").map((s) => s.trim()).filter(Boolean),
);

export function rewardPoolAddress() {
  try {
    const data = JSON.parse(fs.readFileSync(REWARD_POOL_FILE, "utf8"));
    if (typeof data.address === "string" && isSolanaAddress(data.address)) return data.address;
  } catch {}
  return DEFAULT_REWARD_POOL;
}

/* ---------------- base58 / Solana address ---------------- */

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Decode(str) {
  if (typeof str !== "string" || !str.length) return null;
  const bytes = [0];
  for (const ch of str) {
    const value = B58.indexOf(ch);
    if (value < 0) return null;
    let carry = value;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let k = 0; k < str.length - 1 && str[k] === "1"; k++) bytes.push(0);
  return Uint8Array.from(bytes.reverse());
}

export function isSolanaAddress(str) {
  if (typeof str !== "string" || str.length < 32 || str.length > 44) return false;
  const decoded = base58Decode(str);
  return Boolean(decoded && decoded.length === 32);
}

/* ---------------- ledger storage (private GitHub repo, per invocation) ---------------- */

let memory = null;
let baseSha = null;
let baseText = null;
let sessionOpen = false;

function emptyLedger() {
  return normalizeLedger({
    version: 1,
    rewardPool: rewardPoolAddress(),
    limits: { dailyCapAbo: DAILY_CAP, maxPerWalletAbo: MAX_PER_WALLET },
    users: {},
    wallets: {},
    proofs: {},
    payouts: [],
    uiState: {},
    updatedAt: null,
  });
}

function serialize(ledger) {
  return JSON.stringify(ledger);
}

/** Load the live ledger from GitHub at the start of one webhook invocation. */
export async function beginLedgerSession() {
  const { ledger, sha } = await loadLedger();
  memory = normalizeLedger(ledger);
  if (!memory.rewardPool) memory.rewardPool = rewardPoolAddress();
  baseSha = sha;
  baseText = serialize(memory);
  sessionOpen = true;
  return memory;
}

export function readLedger() {
  if (!memory) {
    // Fallback for local tests without a session.
    memory = emptyLedger();
  }
  return memory;
}

export function writeLedger(ledger) {
  ledger.updatedAt = new Date().toISOString();
  if (!ledger.rewardPool) ledger.rewardPool = rewardPoolAddress();
  memory = ledger;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let chain = Promise.resolve();
// Serialize ledger mutations inside one invocation.
export async function withLedgerLock(fn) {
  const run = chain.then(() => fn());
  chain = run.catch(() => null);
  return run;
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function mergeSection(base, local, remote) {
  const out = { ...(remote || {}) };
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(local || {})]);
  for (const key of keys) {
    const before = JSON.stringify(base?.[key]);
    const after = JSON.stringify(local?.[key]);
    if (before === after) continue;
    if (local?.[key] === undefined) delete out[key];
    else out[key] = clone(local[key]);
  }
  return out;
}

// Three-way merge: apply only what this invocation changed on top of the latest remote ledger.
function mergeLedgers(base, local, remote) {
  const out = clone(remote);
  for (const section of ["users", "wallets", "proofs", "uiState"]) {
    out[section] = mergeSection(base[section], local[section], remote[section]);
  }
  const basePayouts = new Set((base.payouts || []).map((p) => JSON.stringify(p)));
  const remotePayouts = new Set((remote.payouts || []).map((p) => JSON.stringify(p)));
  out.payouts = [...(remote.payouts || [])];
  for (const p of local.payouts || []) {
    const key = JSON.stringify(p);
    if (!basePayouts.has(key) && !remotePayouts.has(key)) out.payouts.push(clone(p));
  }
  for (const key of Object.keys(local)) {
    if (["users", "wallets", "proofs", "uiState", "payouts", "updatedAt"].includes(key)) continue;
    if (key === "tournament" && local.tournament && remote.tournament && local.tournament.id === remote.tournament.id) {
      if (JSON.stringify(base.tournament) === JSON.stringify(local.tournament)) continue;
      const merged = { ...clone(remote.tournament) };
      for (const field of Object.keys(local.tournament)) {
        if (field === "registrations") continue;
        if (JSON.stringify(base.tournament?.[field]) !== JSON.stringify(local.tournament[field])) merged[field] = clone(local.tournament[field]);
      }
      merged.registrations = { ...clone(remote.tournament.registrations || {}) };
      for (const [id, entry] of Object.entries(local.tournament.registrations || {})) {
        const before = base.tournament?.registrations?.[id];
        if (JSON.stringify(before) === JSON.stringify(entry)) continue;
        if (merged.registrations[id]) {
          if (before) merged.registrations[id] = { ...merged.registrations[id], wallet: entry.wallet };
        } else {
          const added = clone(entry);
          const used = Object.values(merged.registrations).map((r) => Number(r.number) || 0);
          if (used.includes(Number(added.number))) added.number = Math.max(0, ...used) + 1;
          merged.registrations[id] = added;
        }
      }
      out.tournament = merged;
      continue;
    }
    if (JSON.stringify(base[key]) !== JSON.stringify(local[key])) out[key] = clone(local[key]);
  }
  return normalizeLedger(out);
}

/** Persist the ledger if this invocation changed it. Retries on SHA conflicts. */
export async function commitLedgerSession() {
  if (!sessionOpen || !memory) return { saved: false };
  sessionOpen = false;
  if (serialize(memory) === baseText) return { saved: false };
  let sha = baseSha;
  let toSave = memory;
  let base = JSON.parse(baseText);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const newSha = await saveLedger(toSave, sha);
      memory = toSave;
      baseSha = newSha;
      baseText = serialize(toSave);
      return { saved: true };
    } catch (error) {
      if (!error?.conflict) throw error;
      const latest = await loadLedger();
      toSave = mergeLedgers(base, toSave, latest.ledger);
      base = latest.ledger;
      sha = latest.sha;
      await sleep(120 * (attempt + 1));
    }
  }
  throw new Error("ledger save failed after retries");
}

/* ---------------- per-user UI state ---------------- */

export function getUiState(telegramId) {
  const ledger = readLedger();
  ledger.uiState ||= {};
  return ledger.uiState[String(telegramId)] || null;
}

export function putUiState(telegramId, state) {
  const ledger = readLedger();
  ledger.uiState ||= {};
  ledger.uiState[String(telegramId)] = state;
}

function getUser(ledger, from) {
  const id = String(from.id);
  let user = ledger.users[id];
  if (!user) {
    user = {
      telegramId: id,
      username: from.username || null,
      firstName: from.first_name || null,
      wallet: null,
      walletBoundAt: null,
      quests: {},
      createdAt: new Date().toISOString(),
    };
    ledger.users[id] = user;
  } else {
    if (from.username) user.username = from.username;
    if (from.first_name) user.firstName = from.first_name;
  }
  return user;
}

/* ---------------- proof parsing ---------------- */

export function normalizeXStatus(input) {
  if (typeof input !== "string") return null;
  let url = input.trim().replace(/^<|>$/g, "");
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const host = parsed.hostname.toLowerCase().replace(/^(www|mobile|m)\./, "");
  if (!["x.com", "twitter.com", "fxtwitter.com", "vxtwitter.com", "fixupx.com"].includes(host)) return null;
  const m = parsed.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})(?:\/|$)/);
  if (!m) return null;
  const handle = m[1].toLowerCase();
  if (["i", "home", "search", "intent"].includes(handle)) return null;
  return { key: "x:" + m[2], url: "https://x.com/" + m[1] + "/status/" + m[2], statusId: m[2], handle: m[1] };
}

/* ---------------- Telegram membership ---------------- */

export async function checkChannelMembership(token, userId) {
  if (!token) return { state: "unknown", reason: "no token" };
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/getChatMember", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: CHANNEL, user_id: Number(userId) }),
      signal: AbortSignal.timeout(6000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!payload?.ok) {
      const desc = String(payload?.description || "HTTP " + response.status);
      if (/PARTICIPANT_ID_INVALID|user not found/i.test(desc)) return { state: "not_member", reason: desc };
      return { state: "unknown", reason: desc };
    }
    const status = payload.result?.status;
    if (["creator", "administrator", "member"].includes(status)) return { state: "member", status };
    if (status === "restricted") return payload.result?.is_member ? { state: "member", status } : { state: "not_member", status };
    return { state: "not_member", status };
  } catch (error) {
    return { state: "unknown", reason: error?.message || "network error" };
  }
}

/* ---------------- totals ---------------- */

export function questAmount(entry) {
  return entry && Number.isFinite(Number(entry.reward)) ? Number(entry.reward) : 0;
}

export function userTotals(user) {
  let paid = 0, verifiedUnpaid = 0, pendingReview = 0;
  for (const id of [...QUEST_ORDER, ...referralKeysOf(user)]) {
    const q = user?.quests?.[id];
    if (!q) continue;
    const amt = questAmount(q) || (isReferralKey(id) ? REFERRAL_REWARD : QUESTS[id].reward);
    if (q.status === "paid") paid += amt;
    else if (q.status === "verified") verifiedUnpaid += amt;
    else if (q.status === "pending_review") pendingReview += amt;
  }
  return { paid, verifiedUnpaid, pendingReview, pending: verifiedUnpaid + pendingReview };
}

/* ---------------- actions ---------------- */

export async function bindWallet({ from, wallet, token }) {
  if (!isSolanaAddress(wallet)) return { ok: false, code: "invalid_wallet" };
  const membership = await checkChannelMembership(token, from.id);
  return withLedgerLock(() => {
    const ledger = readLedger();
    const user = getUser(ledger, from);
    const owner = ledger.wallets[wallet];
    if (owner && owner !== user.telegramId) return { ok: false, code: "wallet_taken" };
    if (user.wallet && user.wallet !== wallet) {
      const hasPaid = [...QUEST_ORDER, ...referralKeysOf(user)].some((id) => user.quests[id]?.status === "paid");
      if (hasPaid) return { ok: false, code: "wallet_locked", wallet: user.wallet };
      delete ledger.wallets[user.wallet];
    }
    user.wallet = wallet;
    user.walletBoundAt ||= new Date().toISOString();
    const tournamentEntry = ledger.tournament?.registrations?.[user.telegramId];
    if (tournamentEntry) tournamentEntry.wallet = wallet;
    ledger.wallets[wallet] = user.telegramId;

    const tg = user.quests.telegram;
    if (!tg || tg.status !== "paid") {
      if (membership.state === "member") {
        user.quests.telegram = {
          status: "verified", reward: QUESTS.telegram.reward, verifiedBy: "getChatMember",
          submittedAt: tg?.submittedAt || new Date().toISOString(), verifiedAt: new Date().toISOString(),
        };
      } else if (membership.state === "unknown") {
        user.quests.telegram = {
          status: "pending_review", reward: QUESTS.telegram.reward, note: "membership could not be checked automatically",
          submittedAt: tg?.submittedAt || new Date().toISOString(),
        };
      } else if (tg && tg.status !== "rejected") {
        // Was verified earlier but the user left the channel.
        user.quests.telegram = { ...tg, status: "rejected", note: "left @ABOCommunity" };
      }
    }
    writeLedger(ledger);
    return { ok: true, user: structuredClone(user), membership };
  });
}

export async function refreshTelegramQuest(user, token) {
  // Re-check membership for display; returns updated membership state.
  return checkChannelMembership(token, user.telegramId);
}

export async function submitQuest({ from, kind, proof, token }) {
  const questId = kind === "x" ? "x_share" : kind === "game" ? "game" : kind === "vote" ? "vote" : null;
  if (!questId) return { ok: false, code: "bad_kind" };

  let proofKey = null, proofValue = null, normalized = null;
  if (questId === "vote") {
    const site = String(proof || "").trim().toLowerCase().replace(/^www\./, "").replace(/\.(com|net|io)$/, "");
    if (!VOTE_SITES.includes(site)) return { ok: false, code: "bad_vote" };
    proofValue = site;
  } else {
    normalized = normalizeXStatus(proof);
    if (!normalized) return { ok: false, code: "bad_url" };
    proofKey = normalized.key;
    proofValue = normalized.url;
  }

  return withLedgerLock(() => {
    const ledger = readLedger();
    const user = getUser(ledger, from);
    if (!user.wallet) return { ok: false, code: "no_wallet" };
    const existing = user.quests[questId];
    if (existing && existing.status !== "rejected") return { ok: false, code: "already", status: existing.status };
    if (questId === "vote" && existing?.status === "rejected" && existing.proof === proofValue) {
      return { ok: false, code: "already", status: "rejected" };
    }
    if (proofKey) {
      const used = ledger.proofs[proofKey];
      if (used) return { ok: false, code: "proof_used", own: used.telegramId === user.telegramId };
      // Release a previously rejected proof of this user for this quest.
      if (existing?.proofKey && ledger.proofs[existing.proofKey]?.telegramId === user.telegramId) delete ledger.proofs[existing.proofKey];
      ledger.proofs[proofKey] = { telegramId: user.telegramId, quest: questId, at: new Date().toISOString() };
    }
    user.quests[questId] = {
      status: "pending_review",
      reward: QUESTS[questId].reward,
      proof: proofValue,
      proofKey,
      submittedAt: new Date().toISOString(),
    };
    writeLedger(ledger);
    return { ok: true, questId, proof: proofValue, user: structuredClone(user) };
  });
}

export function getUserSnapshot(telegramId) {
  const ledger = readLedger();
  const user = ledger.users[String(telegramId)];
  return user ? structuredClone(user) : null;
}

export async function recheckTelegramQuest(telegramId, token) {
  const membership = await checkChannelMembership(token, telegramId);
  return withLedgerLock(() => {
    const ledger = readLedger();
    const user = ledger.users[String(telegramId)];
    if (!user) return { membership, user: null };
    const tg = user.quests.telegram;
    if (user.wallet && (!tg || (tg.status !== "paid" && tg.status !== "verified"))) {
      if (membership.state === "member") {
        user.quests.telegram = { status: "verified", reward: QUESTS.telegram.reward, verifiedBy: "getChatMember", submittedAt: tg?.submittedAt || new Date().toISOString(), verifiedAt: new Date().toISOString() };
      }
    } else if (tg?.status === "verified" && membership.state === "not_member") {
      user.quests.telegram = { ...tg, status: "rejected", note: "left @ABOCommunity" };
    }
    writeLedger(ledger);
    return { membership, user: structuredClone(user) };
  });
}

/* ---------------- vote screenshot proofs ---------------- */

// Persist immediately, before confirming to the user, applying only the screenshot fields
// to the latest remote ledger so concurrent reviews or payouts are not overwritten.
export async function saveVoteScreenshot({ telegramId, fileId, kind = "photo", updateId = null }) {
  return withLedgerLock(async () => {
    const id = String(telegramId);
    if (!sessionOpen) {
      const ledger = readLedger();
      const vote = ledger.users?.[id]?.quests?.vote;
      if (vote?.status !== "pending_review") return { saved: false, reason: "not_pending" };
      vote.proofScreenshot = fileId;
      vote.proofScreenshotType = kind;
      vote.screenshotAt = new Date().toISOString();
      writeLedger(ledger);
      return { saved: true, site: vote.proof || "coinsniper", username: ledger.users[id].username || null };
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const latest = await loadLedger();
      const user = latest.ledger.users?.[id];
      const vote = user?.quests?.vote;
      const sync = (source, sha) => {
        const localChanged = memory && serialize(memory) !== baseText;
        const merged = localChanged && baseText
          ? mergeLedgers(JSON.parse(baseText), memory, source)
          : clone(source);
        memory = merged;
        baseSha = sha;
        baseText = serialize(source);
      };
      if (!vote || vote.status !== "pending_review") {
        sync(latest.ledger, latest.sha);
        return { saved: false, reason: "not_pending" };
      }
      if (updateId !== null && vote.screenshotUpdateId === updateId) {
        sync(latest.ledger, latest.sha);
        return { saved: true, duplicate: true, site: vote.proof || "coinsniper", username: user.username || null };
      }
      const now = new Date().toISOString();
      vote.proofScreenshot = fileId;
      vote.proofScreenshotType = kind;
      vote.screenshotAt = now;
      if (updateId !== null) vote.screenshotUpdateId = updateId;
      latest.ledger.updatedAt = now;
      try {
        const newSha = await saveLedger(latest.ledger, latest.sha, "Save vote screenshot");
        sync(latest.ledger, newSha);
        return { saved: true, site: vote.proof || "coinsniper", username: user.username || null };
      } catch (error) {
        if (!error?.conflict) throw error;
        await sleep(120 * (attempt + 1));
      }
    }
    throw new Error("ledger save failed after retries");
  });
}

/* ---------------- admin review ---------------- */

export function listPending() {
  const ledger = readLedger();
  const out = [];
  for (const user of Object.values(ledger.users)) {
    for (const id of QUEST_ORDER) {
      const q = user.quests?.[id];
      if (q && q.status === "pending_review") out.push({ telegramId: user.telegramId, username: user.username, wallet: user.wallet, quest: id, proof: q.proof || null, submittedAt: q.submittedAt });
    }
  }
  return out.sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)));
}

export async function reviewQuest({ telegramId, quest, approve }) {
  if (!QUEST_ORDER.includes(quest)) return { ok: false, code: "bad_quest" };
  return withLedgerLock(() => {
    const ledger = readLedger();
    const user = ledger.users[String(telegramId)];
    if (!user || !user.quests?.[quest]) return { ok: false, code: "not_found" };
    const q = user.quests[quest];
    if (q.status === "paid") return { ok: false, code: "paid" };
    if (approve) {
      if (!user.wallet) return { ok: false, code: "no_wallet" };
      q.status = "verified";
      q.verifiedAt = new Date().toISOString();
      q.verifiedBy = "ABO Team review";
      delete q.note;
    } else {
      q.status = "rejected";
      q.rejectedAt = new Date().toISOString();
      // Keep the proof reserved so a rejected X link cannot be resubmitted by anyone.
    }
    writeLedger(ledger);
    return { ok: true, user: structuredClone(user), quest: q };
  });
}

/* ---------------- invite a friend (referrals) ---------------- */

function activeReferralSlots(user) {
  return referralKeysOf(user)
    .map((key) => ({ key, entry: user.quests[key] }))
    .filter((s) => s.entry && (s.entry.status === "verified" || s.entry.status === "paid"));
}

function ensureUserRecord(ledger, telegramId) {
  const id = String(telegramId);
  if (!ledger.users[id]) {
    ledger.users[id] = {
      telegramId: id, username: null, firstName: null, wallet: null, walletBoundAt: null,
      quests: {}, createdAt: new Date().toISOString(),
    };
  }
  ledger.users[id].quests ||= {};
  return ledger.users[id];
}

/**
 * Record that a NEW user started the bot through someone's invite link.
 * knownBefore must be computed by the caller before any UI state is created for this update.
 */
export async function recordReferral({ from, referrerId, knownBefore }) {
  if (!from || from.is_bot) return { recorded: false, reason: "bot" };
  const hasName = Boolean(String(from.username || "").trim() || String(from.first_name || "").trim());
  if (!hasName) return { recorded: false, reason: "no_name" };
  const inviteeId = String(from.id);
  const ref = String(referrerId || "");
  if (!/^\d{1,20}$/.test(ref)) return { recorded: false, reason: "bad_ref" };
  if (ref === inviteeId) return { recorded: false, reason: "self" };
  if (knownBefore) return { recorded: false, reason: "not_new" };
  return withLedgerLock(() => {
    const ledger = readLedger();
    if (ledger.users[inviteeId]?.referredBy) return { recorded: false, reason: "already" };
    // A user record that already has a wallet or quests belongs to someone who used the bot before.
    const prior = ledger.users[inviteeId];
    if (prior && (prior.wallet || Object.keys(prior.quests || {}).length)) return { recorded: false, reason: "not_new" };
    const user = getUser(ledger, from);
    if (user.referredBy) return { recorded: false, reason: "already" };
    user.referredBy = ref;
    user.referredAt = new Date().toISOString();
    user.referralStatus = "pending";
    user.referralIsBot = Boolean(from.is_bot);
    writeLedger(ledger);
    return { recorded: true, referrerId: ref };
  });
}

function walletUsedByOther(ledger, invitee) {
  if (!invitee.wallet) return true;
  const owner = ledger.wallets?.[invitee.wallet];
  if (owner && String(owner) !== String(invitee.telegramId)) return true;
  for (const other of Object.values(ledger.users)) {
    if (String(other.telegramId) !== String(invitee.telegramId) && other.wallet === invitee.wallet) return true;
  }
  return false;
}

/**
 * Re-evaluate referrals.
 *  - referrerId: check everyone this referrer invited (used by the Invite friends screen)
 *  - inviteeId: check the referral of this invitee, if any (used after wallet binding / membership checks)
 * memberships: optional map inviteeId -> membership result, to avoid duplicate getChatMember calls.
 */
export async function evaluateReferrals({ referrerId = null, inviteeId = null, token, memberships = null } = {}) {
  const ledger0 = readLedger();
  const targets = new Set();
  if (inviteeId) {
    const inv = ledger0.users[String(inviteeId)];
    if (inv?.referredBy) targets.add(String(inv.referredBy));
  }
  if (referrerId) targets.add(String(referrerId));
  if (!targets.size) return { credited: [] };

  const checks = { ...(memberships || {}) };
  const toCheck = [];
  for (const ref of targets) {
    for (const u of Object.values(ledger0.users)) {
      if (String(u.referredBy) !== ref) continue;
      if (checks[u.telegramId]) continue;
      // Only spend a getChatMember call when the result can change something.
      if (u.referralStatus === "valid" || u.wallet) toCheck.push(String(u.telegramId));
    }
  }
  for (const id of toCheck.slice(0, 25)) {
    checks[id] = await checkChannelMembership(token, id);
  }

  return withLedgerLock(() => {
    const ledger = readLedger();
    const now = Date.now();
    const credited = [];
    let changed = false;
    for (const ref of targets) {
      const invitees = Object.values(ledger.users)
        .filter((u) => String(u.referredBy) === ref)
        .sort((a, b) => String(a.referredAt || "").localeCompare(String(b.referredAt || "")));
      if (!invitees.length) continue;
      const referrer = ensureUserRecord(ledger, ref);

      // Revoke unpaid credits whose invitee left the channel or no longer has a wallet.
      for (const inv of invitees) {
        if (inv.referralStatus !== "valid" || !inv.referralSlot) continue;
        const slot = referrer.quests[inv.referralSlot];
        if (!slot || slot.status === "paid") continue;
        const m = checks[inv.telegramId];
        const left = m && m.state === "not_member";
        if (left || !inv.wallet) {
          referrer.quests[inv.referralSlot] = { ...slot, status: "rejected", rejectedAt: new Date().toISOString(), note: left ? "invitee left @ABOCommunity" : "invitee wallet unlinked" };
          inv.referralStatus = "pending";
          changed = true;
        }
      }

      for (const inv of invitees) {
        if (inv.referralStatus === "valid") continue;
        if (inv.referralIsBot) continue;
        if (String(inv.telegramId) === ref) continue;
        if (!inv.wallet || walletUsedByOther(ledger, inv)) continue;
        const m = checks[inv.telegramId];
        if (!m || m.state !== "member") continue;
        const active = activeReferralSlots(referrer);
        if (active.length >= REFERRAL_MAX_VALID) break;
        const recent = active.filter((s) => {
          const t = Date.parse(s.entry.verifiedAt || "");
          return Number.isFinite(t) && now - t < 24 * 60 * 60 * 1000;
        }).length;
        if (recent >= REFERRAL_MAX_CREDITS_PER_DAY) break;
        let slotKey = null;
        for (let i = 1; i <= REFERRAL_MAX_VALID; i++) {
          const k = "referral_" + i;
          const e = referrer.quests[k];
          if (!e || e.status === "rejected") { slotKey = k; break; }
        }
        if (!slotKey) break;
        const iso = new Date().toISOString();
        referrer.quests[slotKey] = {
          status: "verified", reward: REFERRAL_REWARD, inviteeId: String(inv.telegramId),
          verifiedBy: "referral: getChatMember + wallet", verifiedAt: iso, submittedAt: inv.referredAt || iso,
        };
        inv.referralStatus = "valid";
        inv.referralSlot = slotKey;
        inv.referralValidAt = iso;
        credited.push({ referrerId: ref, inviteeId: String(inv.telegramId), slot: slotKey });
        changed = true;
      }
    }
    if (changed) writeLedger(ledger);
    return { credited };
  });
}

export function referralStats(referrerId) {
  const ledger = readLedger();
  const ref = String(referrerId);
  const referrer = ledger.users[ref];
  const active = referrer ? activeReferralSlots(referrer) : [];
  let pending = 0;
  for (const u of Object.values(ledger.users)) {
    if (String(u.referredBy) === ref && u.referralStatus !== "valid") pending++;
  }
  const sum = (list) => list.reduce((s, x) => s + (questAmount(x.entry) || REFERRAL_REWARD), 0);
  return {
    valid: active.length,
    pending,
    earned: sum(active),
    paid: sum(active.filter((s) => s.entry.status === "paid")),
    waiting: sum(active.filter((s) => s.entry.status === "verified")),
    max: REFERRAL_MAX_VALID,
    link: inviteLinkFor(ref),
    hasWallet: Boolean(referrer?.wallet),
  };
}

/* ---------------- free Burn Runner tournament pre-registration ---------------- */

export const TOURNAMENT_OWNER_ID = "8945763686";

export function emptyTournament() {
  return { id: "burn-runner-1", status: "registration", registrations: {} };
}

export function listTournamentRegistrations() {
  return Object.values(readLedger().tournament?.registrations || {})
    .map((entry) => ({ ...entry }))
    .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0)
      || String(a.registeredAt).localeCompare(String(b.registeredAt)));
}

export function getTournamentEntry(telegramId) {
  const regs = readLedger().tournament?.registrations || {};
  const id = String(telegramId);
  return Object.hasOwn(regs, id) ? structuredClone(regs[id]) : null;
}

export function isTournamentOpen() {
  const tournament = readLedger().tournament;
  return !tournament || tournament.status === "registration";
}

function addTournamentRegistration(ledger, from) {
  const id = String(from.id);
  const tournament = ledger.tournament || emptyTournament();
  const regs = tournament.registrations || {};
  if (Object.hasOwn(regs, id)) return { code: "already", registration: structuredClone(regs[id]) };
  if (tournament.status !== "registration") return { code: "closed" };
  const user = ledger.users?.[id];
  const wallet = user?.wallet;
  if (!wallet) return { code: "no_wallet" };
  const owner = ledger.wallets?.[wallet];
  const otherUser = Object.values(ledger.users || {}).some((u) => String(u.telegramId) !== id && u.wallet === wallet);
  const otherRegistration = Object.values(regs).some((r) => String(r.telegramId) !== id && r.wallet === wallet);
  if ((owner && String(owner) !== id) || otherUser || otherRegistration) return { code: "wallet_taken" };

  const now = new Date().toISOString();
  const number = Object.values(regs).reduce((max, r) => Math.max(max, Number(r.number) || 0), 0) + 1;
  const registration = {
    telegramId: id,
    username: from.username || user.username || null,
    wallet,
    registeredAt: now,
    number,
  };
  ledger.tournament = tournament;
  tournament.registrations = regs;
  regs[id] = registration;
  ledger.updatedAt = now;
  return { code: "registered", registration: structuredClone(registration) };
}

/** Save the registration to the latest ledger before the bot confirms it to the user. */
export async function registerTournament(from) {
  if (!from || from.id === undefined || from.is_bot) return { code: "closed" };
  return withLedgerLock(async () => {
    if (!sessionOpen) return addTournamentRegistration(readLedger(), from);
    for (let attempt = 0; attempt < 5; attempt++) {
      const latest = await loadLedger();
      const localChanged = memory && serialize(memory) !== baseText;
      const current = localChanged && baseText
        ? mergeLedgers(JSON.parse(baseText), memory, latest.ledger)
        : clone(latest.ledger);
      const result = addTournamentRegistration(current, from);
      if (result.code !== "registered") {
        memory = current;
        baseSha = latest.sha;
        baseText = serialize(latest.ledger);
        return result;
      }
      try {
        const newSha = await saveLedger(current, latest.sha, "Register Burn Runner tournament player");
        memory = current;
        baseSha = newSha;
        baseText = serialize(current);
        return result;
      } catch (error) {
        if (!error?.conflict) throw error;
        await sleep(120 * (attempt + 1));
      }
    }
    throw new Error("tournament registration failed after retries");
  });
}
