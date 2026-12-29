// ABO Official Bot — screenshot proofs for pending vote quests.
import { getUiState, readLedger, saveVoteScreenshot } from "./quests.js";
import { telegramCall } from "./telegram.js";
import { isSupportedLang } from "./i18n.js";

const OWNER_ID = 8945763686;

function languageOf(id) {
  const s = getUiState(id);
  return s && s.langExplicit === true && isSupportedLang(s.lang) ? s.lang : "en";
}

export function imageOf(message) {
  if (Array.isArray(message?.photo) && message.photo.length) {
    const photos = message.photo.filter((p) => p && typeof p.file_id === "string" && p.file_id);
    if (!photos.length) return null;
    const largest = photos.reduce((best, p) => {
      const area = (Number(p.width) || 0) * (Number(p.height) || 0);
      const bestArea = (Number(best.width) || 0) * (Number(best.height) || 0);
      if (area > bestArea) return p;
      if (area === bestArea && (Number(p.file_size) || 0) >= (Number(best.file_size) || 0)) return p;
      return best;
    });
    return { fileId: largest.file_id, kind: "photo" };
  }
  const doc = message?.document;
  if (doc && typeof doc.file_id === "string" && doc.file_id &&
      typeof doc.mime_type === "string" && doc.mime_type.toLowerCase().startsWith("image/")) {
    return { fileId: doc.file_id, kind: "document" };
  }
  return null;
}

/** Returns null for every update that is not a private image message. */
export async function handleVoteScreenshot(update, token) {
  const message = update?.message;
  if (!message || message.chat?.type !== "private" || !message.from || message.from.is_bot) return null;
  if (typeof message.text === "string") return null;
  const image = imageOf(message);
  if (!image) return null;

  const from = message.from;
  const id = String(from.id);
  const lang = languageOf(id);
  const tr = lang === "tr";
  const reply = (text, extra = {}) => telegramCall(token, "sendMessage", { chat_id: message.chat.id, text, ...extra });

  const noPending = async () => {
    await reply(
      tr
        ? "Fotoğraflar yalnızca oylama kanıtı olarak kullanılır. Oylama göreviniz inceleme bekliyorsa ekran görüntüsü gönderebilirsiniz. Görevler menüsü için /quests komutunu kullanın."
        : "Photos are only used as vote proofs. You can send a screenshot when your voting quest is pending review. Open the quests menu with /quests.",
      { reply_markup: { inline_keyboard: [[{ text: tr ? "📋 Görevler" : "📋 Quests", callback_data: "m:quests" }]] } },
    );
    return { handled: true, screenshot: false };
  };

  if (!token) return { handled: true, sent: false };
  if (readLedger().users?.[id]?.quests?.vote?.status !== "pending_review") return noPending();

  let result;
  try {
    result = await saveVoteScreenshot({
      telegramId: id,
      fileId: image.fileId,
      kind: image.kind,
      updateId: typeof update.update_id === "number" ? update.update_id : null,
    });
  } catch (error) {
    console.error("ABO Official Bot screenshot save error:", String(error?.message || "unknown").replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[redacted]").slice(0, 200));
    await reply(
      tr
        ? "Ekran görüntüsü kaydedilemedi. Lütfen biraz sonra tekrar gönderin."
        : "Your screenshot could not be saved. Please send it again in a moment.",
    );
    return { handled: true, screenshot: false };
  }
  if (!result.saved) return noPending();
  if (result.duplicate) return { handled: true, screenshot: true, duplicate: true };

  const username = from.username || result.username;
  const caption = "Vote proof — " + (username ? "@" + username : "no username") + " (" + id + ") — site: " + result.site;
  try {
    await telegramCall(token, "copyMessage", {
      chat_id: OWNER_ID,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
      caption,
    });
  } catch (error) {
    console.error("ABO Official Bot screenshot owner notification failed:", error?.status || "network error");
  }

  await reply(
    tr
      ? "✅ Ekran görüntüsü alındı. Oyunuzu doğrulayacağız ve doğrulanan oyların ödülünü bir sonraki günlük ödül dağıtımında (22:00 TRT) göndereceğiz."
      : "✅ Screenshot received. We'll verify your vote and pay verified votes in the next daily reward distribution (22:00 TRT).",
  );
  return { handled: true, screenshot: true };
}
