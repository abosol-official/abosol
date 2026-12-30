import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles.css";

const CA = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
const DEX_URL = `https://api.dexscreener.com/latest/dex/tokens/${CA}`;

const toast = document.getElementById("toast");
const menuToggle = document.querySelector(".menu-toggle");
const mobileNav = document.getElementById("mobile-nav");
const copyButtons = document.querySelectorAll("[data-copy-ca]");
const marketGrid = document.getElementById("market-grid");
const marketSource = document.getElementById("market-source");
const marketNote = document.getElementById("market-note");

let toastTimer = 0;
let copyResetTimer = 0;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => {
      toast.hidden = true;
    }, 220);
  }, 2200);
}

function copyCaFallback() {
  const field = document.createElement("textarea");
  field.value = CA;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  return copied;
}

async function copyCa() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(CA);
      return true;
    }
  } catch {
    // Some browsers expose the Clipboard API but deny writes.
  }

  try {
    return copyCaFallback();
  } catch {
    return false;
  }
}

function setCopiedState(copied) {
  copyButtons.forEach((button) => {
    button.classList.toggle("is-copied", copied);
    button.textContent = copied ? "Copied" : "Copy CA";
  });
}

copyButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const ok = await copyCa();
    if (!ok) {
      showToast("Copy failed");
      return;
    }
    setCopiedState(true);
    showToast("CA copied");
    window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => setCopiedState(false), 2200);
  });
});

function closeMenu() {
  if (!menuToggle || !mobileNav) return;
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open menu");
  mobileNav.hidden = true;
  document.body.classList.remove("menu-open");
}

function openMenu() {
  if (!menuToggle || !mobileNav) return;
  menuToggle.setAttribute("aria-expanded", "true");
  menuToggle.setAttribute("aria-label", "Close menu");
  mobileNav.hidden = false;
  document.body.classList.add("menu-open");
}

menuToggle?.addEventListener("click", () => {
  const expanded = menuToggle.getAttribute("aria-expanded") === "true";
  if (expanded) closeMenu();
  else openMenu();
});

mobileNav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", closeMenu);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenu();
});

window.addEventListener("resize", () => {
  if (window.innerWidth >= 860) closeMenu();
});

function toFiniteNumber(value) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatPrice(value) {
  const number = toFiniteNumber(value);
  if (number === null || number < 0) return null;
  if (number >= 1) {
    return number.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 4,
    });
  }
  if (number >= 0.0001) return `$${number.toFixed(6)}`;
  return `$${number.toPrecision(4)}`;
}

function formatUsd(value) {
  const number = toFiniteNumber(value);
  if (number === null || number < 0) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: number >= 10000 ? "compact" : "standard",
    maximumFractionDigits: number >= 10000 ? 2 : 0,
  }).format(number);
}

function pickPair(pairs) {
  if (!Array.isArray(pairs)) return null;
  const solanaPairs = pairs.filter((pair) => pair && pair.chainId === "solana");
  if (!solanaPairs.length) return null;
  return solanaPairs
    .slice()
    .sort((a, b) => (toFiniteNumber(b?.volume?.h24) || 0) - (toFiniteNumber(a?.volume?.h24) || 0))[0];
}

function renderMarket(items, source, note) {
  if (!marketGrid || !marketSource || !marketNote) return;
  marketGrid.replaceChildren();
  items.forEach((item) => {
    const wrap = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = item.label;
    dd.textContent = item.value;
    wrap.append(dt, dd);
    marketGrid.append(wrap);
  });
  marketSource.textContent = source;
  marketNote.textContent = note;
}

async function loadMarket() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(DEX_URL, { signal: controller.signal });
    if (!response.ok) throw new Error("market unavailable");
    const payload = await response.json();
    const pair = pickPair(payload?.pairs);
    const price = formatPrice(pair?.priceUsd);
    const marketCap = formatUsd(pair?.marketCap ?? pair?.fdv);
    const volume = formatUsd(pair?.volume?.h24);
    if (!price || !marketCap || !volume) throw new Error("incomplete market data");
    renderMarket(
      [
        { label: "Price", value: price },
        { label: "Market cap", value: marketCap },
        { label: "24h volume", value: volume },
      ],
      "Live from DexScreener",
      "Figures update from DexScreener and can change quickly. Verify on-chain before you trade.",
    );
  } catch {
    renderMarket(
      [
        { label: "Supply burned", value: (liveBurned === null ? "12,053,123" : formatWhole(liveBurned)) + " $ABO" },
        { label: "Token standard", value: "Solana SPL" },
        { label: "Launch", value: "Fair Launch" },
      ],
      "Verified facts",
      "Live market data is unavailable right now. The figures above are verified project facts.",
    );
    const burnedCell = marketGrid?.querySelector("div:first-child dd");
    if (burnedCell) burnedCell.setAttribute("data-supply", "burned-abo");
  } finally {
    window.clearTimeout(timeout);
  }
}

loadMarket();

const SUPPLY_URL = "/api/supply";
const SUPPLY_REFRESH_MS = 60_000;
const INITIAL_SUPPLY = 1_000_000_000;
const supplyBadge = document.getElementById("supply-live-badge");
const supplyBar = document.querySelector(".supply-bar");
const burnedFill = document.getElementById("supply-burned-fill");

let liveBurned = null;

function formatWhole(value) {
  return Math.round(value).toLocaleString("en-US");
}

function formatPct(value) {
  return value.toFixed(2) + "%";
}

function setSupplyText(key, text) {
  document.querySelectorAll('[data-supply="' + key + '"]').forEach((node) => {
    node.textContent = text;
  });
}

function applySupply(data) {
  const currentSupply = toFiniteNumber(data?.currentSupply);
  const burned = toFiniteNumber(data?.burned);
  if (currentSupply === null || burned === null || currentSupply < 0 || burned < 0) return false;
  if (data.mint && data.mint !== CA) return false;

  const initial = toFiniteNumber(data.initialSupply) || INITIAL_SUPPLY;
  const burnedPct = toFiniteNumber(data.burnedPct) ?? (burned / initial) * 100;
  const remainingPct = toFiniteNumber(data.remainingPct) ?? (currentSupply / initial) * 100;

  liveBurned = burned;
  setSupplyText("burned", formatWhole(burned));
  setSupplyText("burned-abo", formatWhole(burned) + " $ABO");
  setSupplyText("remaining", formatWhole(currentSupply));
  setSupplyText("burned-pct", formatPct(burnedPct));
  setSupplyText("remaining-pct", formatPct(remainingPct));

  if (burnedFill) {
    burnedFill.style.width = Math.min(100, Math.max(0, burnedPct)) + "%";
    burnedFill.style.minWidth = burned > 0 ? "12px" : "0";
  }
  if (supplyBar) {
    supplyBar.setAttribute(
      "aria-label",
      "Initial supply " + formatWhole(initial) + " ABO. Permanently burned " + formatWhole(burned) +
        " ABO, " + burnedPct.toFixed(2) + " percent. Remaining circulating supply " +
        formatWhole(currentSupply) + " ABO, " + remainingPct.toFixed(2) + " percent.",
    );
  }
  setKitBlurb(
    "kit-blurb-burn",
    "$ABO on-chain burn proof.\n\n" +
      formatWhole(burned) + " ABO permanently burned (" + burnedPct.toFixed(2) + "% of the " +
      formatWhole(initial) + " initial supply).\n\n" +
      "Permanent Token-2022 burns, verifiable on Solscan.\n\n" +
      "CA: " + CA + "\n" +
      "https://solscan.io/token/" + CA + "\n" +
      "https://abosol.vercel.app",
  );

  if (supplyBadge) {
    supplyBadge.classList.remove("is-fallback");
    supplyBadge.classList.add("is-live");
    const updated = data.updatedAt ? new Date(data.updatedAt) : null;
    supplyBadge.title =
      "Live on-chain supply, auto-updated from Solana" +
      (updated && !Number.isNaN(updated.getTime()) ? " · " + updated.toLocaleTimeString("en-US") : "");
  }
  return true;
}

async function loadSupply() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(SUPPLY_URL, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("supply unavailable");
    const payload = await response.json();
    if (!applySupply(payload)) throw new Error("invalid supply payload");
  } catch {
    // Keep the last verified figures already shown on the page.
    if (liveBurned === null && supplyBadge) supplyBadge.classList.add("is-fallback");
  } finally {
    window.clearTimeout(timeout);
  }
}

loadSupply();
window.setInterval(loadSupply, SUPPLY_REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadSupply();
});

const BURNS_URL = "/api/burns";
const BURNS_REFRESH_MS = 60_000;
const burnList = document.getElementById("burn-list");
const burnEventsNote = document.getElementById("burn-events-note");

function formatBurnAmount(value) {
  const rounded = Math.round(value * 100) / 100;
  const fractional = Math.abs(rounded - Math.round(rounded)) > 0.0001;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: fractional ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function formatBurnDate(burn) {
  const raw = typeof burn?.date === "string" ? burn.date : "";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + "T00:00:00Z" : raw;
  const date = iso ? new Date(iso) : burn?.blockTime ? new Date(burn.blockTime * 1000) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function safeSolscanUrl(burn) {
  const signature = typeof burn?.signature === "string" ? burn.signature : "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) return null;
  return "https://solscan.io/tx/" + signature;
}

function renderBurns(burns) {
  if (!burnList) return;
  const fragment = document.createDocumentFragment();
  burns.forEach((burn) => {
    const li = document.createElement("li");
    const amount = document.createElement("strong");
    amount.textContent = formatBurnAmount(burn.amount) + " $ABO";

    const meta = document.createElement("span");
    meta.className = "burn-meta";
    const date = document.createElement("span");
    date.className = "burn-date";
    date.textContent = formatBurnDate(burn);
    meta.append(date);

    const wallet = typeof burn.authority === "string" ? burn.authority : "";
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) {
      const who = document.createElement("a");
      who.className = "burn-link burn-wallet";
      who.href = "https://solscan.io/account/" + wallet;
      who.target = "_blank";
      who.rel = "noopener noreferrer";
      who.textContent = "Wallet " + wallet.slice(0, 4) + "…" + wallet.slice(-4);
      who.title = wallet;
      who.setAttribute("aria-label", "Burner wallet " + wallet + " on Solscan");
      meta.append(who);
    }

    const url = safeSolscanUrl(burn);
    if (burn.source === "on-chain" || url) {
      const badge = document.createElement("span");
      badge.className = "burn-verified";
      badge.textContent = "Verified on-chain";
      meta.append(badge);
    }
    if (url) {
      const link = document.createElement("a");
      link.className = "burn-link";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Solscan \u2197";
      link.setAttribute("aria-label", "View this burn on Solscan");
      meta.append(link);
    }
    li.append(amount, meta);
    fragment.append(li);
  });
  burnList.replaceChildren(fragment);

  if (burnEventsNote) {
    const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    const count = words[burns.length] || String(burns.length);
    burnEventsNote.textContent =
      "Permanently burned across " + count + (burns.length === 1 ? " event." : " events.");
  }
}

async function loadBurns() {
  if (!burnList) return;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(BURNS_URL, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("burns unavailable");
    const payload = await response.json();
    if (payload?.mint && payload.mint !== CA) throw new Error("unexpected mint");
    const burns = Array.isArray(payload?.burns)
      ? payload.burns.filter((burn) => {
          const amount = toFiniteNumber(burn?.amount);
          return amount !== null && amount > 0;
        })
      : [];
    // Never replace the static verified history with an empty list.
    if (!burns.length) return;
    renderBurns(burns);
  } catch {
    // Keep the verified burn history already shown on the page.
  } finally {
    window.clearTimeout(timeout);
  }
}

loadBurns();
window.setInterval(loadBurns, BURNS_REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadBurns();
});

const GRADUATION_URL = "/api/graduation";
const GRADUATION_REFRESH_MS = 60_000;
const graduationBadge = document.getElementById("graduation-live-badge");
const graduationLiveLabel = document.getElementById("graduation-live-label");
const graduationStatus = document.getElementById("graduation-status");
const graduationPct = document.getElementById("graduation-pct");
const graduationProgressLabel = document.getElementById("graduation-progress-label");
const graduationBar = document.getElementById("graduation-bar");
const graduationFill = document.getElementById("graduation-fill");
const graduationSol = document.getElementById("graduation-sol");
const graduationMcap = document.getElementById("graduation-mcap");
const graduationPrice = document.getElementById("graduation-price");
const graduationVolume = document.getElementById("graduation-volume");
const graduationSolscan = document.getElementById("graduation-solscan");

let graduationLoaded = false;

function formatSol(value) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + " SOL";
}

function formatUsdPrecise(value) {
  const number = toFiniteNumber(value);
  if (number === null || number < 0) return null;
  if (number > 0 && number < 1) return formatPrice(number);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: number >= 100000 ? "compact" : "standard",
    maximumFractionDigits: number >= 100000 ? 2 : number < 100 ? 2 : 0,
  }).format(number);
}

function applyGraduation(data) {
  if (!data || (data.mint && data.mint !== CA)) return false;
  const progress = toFiniteNumber(data.progressPct);
  const realSol = toFiniteNumber(data.realSolReserves);
  const targetSol = toFiniteNumber(data.targetSol);
  if (progress === null || realSol === null || targetSol === null) return false;
  const complete = data.complete === true;
  const pct = Math.min(100, Math.max(0, complete ? 100 : progress));

  setKitBlurb(
    "kit-blurb-grad",
    complete
      ? "$ABO has graduated from Pump.fun to PumpSwap.\n\nBonding curve progress: 100%.\n\nCA: " + CA + "\nhttps://abosol.vercel.app/#graduation"
      : "$ABO Pump.fun graduation progress: " + pct.toFixed(2) + "%.\n\nThe bonding curve is live and verifiable on-chain.\n\nCA: " + CA + "\nhttps://abosol.vercel.app/#graduation",
  );

  if (graduationPct) graduationPct.textContent = pct.toFixed(2) + "%";
  if (graduationFill) graduationFill.style.width = pct + "%";
  if (graduationBar) {
    graduationBar.setAttribute("aria-valuenow", pct.toFixed(2));
    graduationBar.setAttribute(
      "aria-valuetext",
      pct.toFixed(2) + "% of the Pump.fun bonding curve completed",
    );
  }
  if (graduationSol) graduationSol.textContent = formatSol(realSol) + " / " + formatSol(targetSol) + " target";

  const marketCap = formatUsdPrecise(data.marketCapUsd);
  const price = formatPrice(data.priceUsd);
  const volume = formatUsdPrecise(data.volume24hUsd);
  if (graduationMcap) graduationMcap.textContent = marketCap || "Unavailable";
  if (graduationPrice) graduationPrice.textContent = price || "Unavailable";
  if (graduationVolume) graduationVolume.textContent = volume || "Unavailable";

  if (graduationSolscan && typeof data.bondingCurveAddress === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(data.bondingCurveAddress)) {
    graduationSolscan.href = "https://solscan.io/account/" + data.bondingCurveAddress;
  }

  if (graduationStatus) {
    graduationStatus.hidden = false;
    graduationStatus.classList.toggle("is-graduated", complete);
    graduationStatus.textContent = complete ? "Graduated to PumpSwap" : "On Pump.fun bonding curve";
  }
  if (graduationProgressLabel) {
    graduationProgressLabel.textContent = complete
      ? "Bonding curve complete. $ABO has graduated to PumpSwap."
      : "Bonding curve progress toward PumpSwap";
  }
  if (graduationBadge) {
    graduationBadge.classList.remove("is-fallback");
    graduationBadge.classList.add("is-live");
    const updated = data.updatedAt ? new Date(data.updatedAt) : null;
    graduationBadge.title =
      "Live on-chain bonding curve, auto-updated from Solana" +
      (updated && !Number.isNaN(updated.getTime()) ? " · " + updated.toLocaleTimeString("en-US") : "");
  }
  if (graduationLiveLabel) graduationLiveLabel.textContent = "Live on-chain curve";
  graduationLoaded = true;
  return true;
}

async function loadGraduation() {
  if (!graduationBar) return;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(GRADUATION_URL, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("graduation unavailable");
    const payload = await response.json();
    if (!applyGraduation(payload)) throw new Error("invalid graduation payload");
  } catch {
    // Keep the last live figures. Before the first successful load, show no numbers at all.
    if (!graduationLoaded) {
      if (graduationBadge) graduationBadge.classList.add("is-fallback");
      if (graduationLiveLabel) graduationLiveLabel.textContent = "Curve data unavailable";
    }
  } finally {
    window.clearTimeout(timeout);
  }
}

loadGraduation();
window.setInterval(loadGraduation, GRADUATION_REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadGraduation();
});

import "./chart.js";

const kitCopyButtons = document.querySelectorAll("[data-kit-copy]");

function kitText(id) {
  const node = document.getElementById(id);
  return node ? node.textContent.replace(/\n{3,}/g, "\n\n").trim() : "";
}

function syncKitShare(id) {
  const link = document.querySelector('[data-kit-share="' + id + '"]');
  const text = kitText(id);
  if (!link || !text) return;
  link.href = "https://x.com/intent/tweet?text=" + encodeURIComponent(text);
}

function setKitBlurb(id, text) {
  const node = document.getElementById(id);
  if (!node) return;
  node.textContent = text;
  syncKitShare(id);
}

async function copyKitText(value) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Clipboard API can be present but denied.
  }
  try {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  } catch {
    return false;
  }
}

kitCopyButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const id = button.getAttribute("data-kit-copy");
    const ok = await copyKitText(kitText(id));
    if (!ok) {
      showToast("Copy failed");
      return;
    }
    const original = "Copy Text";
    button.classList.add("is-copied");
    button.textContent = "Copied!";
    showToast("Text copied");
    window.setTimeout(() => {
      button.classList.remove("is-copied");
      button.textContent = original;
    }, 1800);
  });
});

["kit-blurb-intro", "kit-blurb-burn", "kit-blurb-grad", "kit-blurb-open"].forEach(syncKitShare);
