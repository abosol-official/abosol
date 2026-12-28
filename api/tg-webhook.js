// ABO Official Bot — 24/7 Telegram webhook on Vercel.
// Required env: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, QUESTS_GH_TOKEN, QUESTS_GH_REPO.

import { handleUpdate } from "./_tg/handler.js";
import { ensureCache } from "./_tg/cache.js";
import { beginLedgerSession, commitLedgerSession } from "./_tg/quests.js";

export const config = { maxDuration: 30 };

function readSecretHeader(req) {
  const headers = req.headers || {};
  const value = headers["x-telegram-bot-api-secret-token"] || headers["X-Telegram-Bot-Api-Secret-Token"];
  return Array.isArray(value) ? value[0] : value;
}

async function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string" && req.body.length) {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  if (Buffer.isBuffer(req.body)) {
    try { return JSON.parse(req.body.toString("utf8")); } catch { return null; }
  }
  if (typeof req.on !== "function") return null;
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  if (!chunks.length) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return null; }
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

function safeError(error) {
  const text = String(error?.description || error?.message || "unknown");
  return text.replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[redacted]").slice(0, 200);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    send(res, 405, { ok: false, error: "Method Not Allowed" });
    return;
  }

  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  const got = readSecretHeader(req);
  if (!expected || !got || got !== expected) {
    send(res, 401, { ok: false, error: "Unauthorized" });
    return;
  }

  const update = await readBody(req);
  if (!update || typeof update !== "object") {
    send(res, 200, { ok: true });
    return;
  }

  // Load persistent ledger + warm market cache before handling, and save before responding
  // so Vercel does not freeze the function before the write finishes.
  try {
    await beginLedgerSession();
  } catch (error) {
    console.error("ABO Official Bot ledger load error:", safeError(error));
    // Non-200 makes Telegram retry this update later instead of dropping it.
    send(res, 500, { ok: false });
    return;
  }
  try {
    await ensureCache().catch(() => null);
    await handleUpdate(update, process.env.TELEGRAM_BOT_TOKEN);
    await commitLedgerSession();
  } catch (error) {
    console.error("ABO Official Bot webhook error:", safeError(error));
    // Still try to persist whatever succeeded before the failure.
    try { await commitLedgerSession(); } catch (saveError) {
      console.error("ABO Official Bot ledger save error:", safeError(saveError));
    }
  }

  send(res, 200, { ok: true });
}
