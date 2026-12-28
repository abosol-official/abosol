// ABO Official Bot — Telegram HTTP client with IPv4, timeouts and one fast retry.

import dns from "node:dns";

dns.setDefaultResultOrder("ipv4first");

try {
  const undici = await import("undici");
  if (undici?.Agent && undici?.setGlobalDispatcher) {
    undici.setGlobalDispatcher(new undici.Agent({
      connect: { family: 4, timeout: 5000 },
      keepAliveTimeout: 15_000,
      keepAliveMaxTimeout: 30_000,
      headersTimeout: 28_000,
      bodyTimeout: 28_000,
    }));
  }
} catch {
  // Native fetch still works without a custom dispatcher.
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function telegramCall(token, method, body, timeoutMs = 8000) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!payload?.ok) {
        const description = payload?.description || ("HTTP " + response.status);
        const err = new Error(method + " failed: " + description);
        err.description = description;
        err.status = response.status;
        // Do not retry logical Telegram errors except transient gateway failures.
        if (response.status >= 500 || /bad gateway|gateway timeout|too many requests/i.test(description)) {
          lastError = err;
          if (attempt < 2) { await sleep(200); continue; }
        }
        throw err;
      }
      return payload.result;
    } catch (error) {
      lastError = error;
      const transient = error?.name === "AbortError" || /fetch failed|network|ECONNRESET|ETIMEDOUT|socket/i.test(String(error?.cause?.code || error?.message || ""));
      if (attempt < 2 && transient) { await sleep(150); continue; }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error(method + " failed");
}
