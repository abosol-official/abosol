// ABO Official Bot — persistent quest ledger on a private GitHub repository.
// Uses the GitHub Contents API with SHA optimistic concurrency.
// Env: QUESTS_GH_TOKEN, QUESTS_GH_REPO (e.g. abosol-official/abosol-quests-db).
// Never logs the token.

const FILE = "quests-ledger.json";
const BRANCH = "main";
const AUTHOR = { name: "ABO Team", email: "373539451+abosol-official@users.noreply.github.com" };

function repo() {
  return process.env.QUESTS_GH_REPO || "abosol-official/abosol-quests-db";
}

function headers() {
  const token = process.env.QUESTS_GH_TOKEN;
  if (!token) throw new Error("QUESTS_GH_TOKEN is not set");
  return {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ABOOfficialBot",
  };
}

function contentsUrl() {
  return "https://api.github.com/repos/" + repo() + "/contents/" + FILE;
}

export function normalizeLedger(data) {
  const ledger = data && typeof data === "object" ? data : {};
  ledger.version ||= 1;
  ledger.users ||= {};
  ledger.wallets ||= {};
  ledger.proofs ||= {};
  ledger.payouts ||= [];
  ledger.uiState ||= {};
  return ledger;
}

/** Load the ledger. Returns { ledger, sha }. sha is null when the file does not exist yet. */
export async function loadLedger() {
  const response = await fetch(contentsUrl() + "?ref=" + BRANCH + "&t=" + Date.now(), {
    headers: { ...headers(), "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) return { ledger: normalizeLedger({}), sha: null };
  if (!response.ok) throw new Error("ledger load failed: HTTP " + response.status);
  const data = await response.json();
  let text;
  if (data.encoding === "base64" && typeof data.content === "string" && data.content.length) {
    text = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
  } else if (data.download_url) {
    const raw = await fetch(data.download_url, { headers: headers(), signal: AbortSignal.timeout(8000) });
    text = await raw.text();
  } else {
    text = "{}";
  }
  return { ledger: normalizeLedger(JSON.parse(text)), sha: data.sha || null };
}

/**
 * Save the ledger. Pass the sha returned by loadLedger (null to create the file).
 * Throws an error with .conflict = true on 409/422 SHA mismatch.
 */
export async function saveLedger(ledger, sha, message = "Update quest ledger") {
  const body = {
    message,
    content: Buffer.from(JSON.stringify(ledger, null, 2) + "\n", "utf8").toString("base64"),
    branch: BRANCH,
    committer: AUTHOR,
    author: AUTHOR,
  };
  if (sha) body.sha = sha;
  const response = await fetch(contentsUrl(), {
    method: "PUT",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 409 || response.status === 422) {
    const err = new Error("ledger write conflict");
    err.conflict = true;
    throw err;
  }
  if (!response.ok) throw new Error("ledger save failed: HTTP " + response.status);
  const data = await response.json();
  return data?.content?.sha || null;
}
