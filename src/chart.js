import {
  createChart,
  AreaSeries,
  CandlestickSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
} from "lightweight-charts";

const REFRESH_MS = 60_000;
const CA_MINT = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";

// Primary path: read the public GeckoTerminal OHLCV endpoint directly from the visitor's
// browser (CORS enabled), plus DexScreener stats and live supply.
const GT_PATHS = { "5m": "minute?aggregate=5", "15m": "minute?aggregate=15", "1h": "hour?aggregate=1", "4h": "hour?aggregate=4" };
const GT_LABELS = { "5m": "5m", "15m": "15m", "1h": "1H", "4h": "4H" };
const POOL = "HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L";

async function fetchDirect(tf, signal) {
  const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${POOL}/ohlcv/${GT_PATHS[tf]}&limit=1000&currency=usd&token=base`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("geckoterminal unavailable");
  const payload = await response.json();
  const list = payload?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new Error("missing ohlcv");
  const byTime = new Map();
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [time, open, high, low, close, volume] = row.map(Number);
    if (![time, open, high, low, close].every(Number.isFinite)) continue;
    if (time <= 0 || open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    byTime.set(time, { time, open, high, low, close, volume: Number.isFinite(volume) && volume > 0 ? volume : 0 });
  }
  const raw = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (!raw.length) throw new Error("no candles");

  let supply = null;
  try {
    const r = await fetch("/api/supply", { signal, headers: { Accept: "application/json" } });
    if (r.ok) {
      const j = await r.json();
      if (Number.isFinite(j?.currentSupply) && j.currentSupply > 0) supply = j.currentSupply;
    }
  } catch {}
  let dex = null;
  try {
    const r = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${CA_MINT}`, { signal });
    if (r.ok) {
      const j = await r.json();
      const pairs = Array.isArray(j?.pairs) ? j.pairs : [];
      dex = pairs.find((x) => x?.pairAddress === POOL) || pairs[0] || null;
    }
  } catch {}
  const sup = supply ?? 1_000_000_000;
  const candles = raw.map((c) => ({
    ...c,
    mcapOpen: c.open * sup,
    mcapHigh: c.high * sup,
    mcapLow: c.low * sup,
    mcapClose: c.close * sup,
  }));
  const first = candles[0];
  const last = candles[candles.length - 1];
  const dexPrice = Number(dex?.priceUsd);
  const priceUsd = Number.isFinite(dexPrice) && dexPrice > 0 ? dexPrice : last.close;
  const dexMcap = Number(dex?.marketCap ?? dex?.fdv);
  const dexVol = Number(dex?.volume?.h24);
  return {
    timeframe: tf,
    timeframeLabel: GT_LABELS[tf],
    candles,
    circulatingSupply: sup,
    stats: {
      priceUsd,
      marketCapUsd: Number.isFinite(dexMcap) && dexMcap > 0 ? dexMcap : priceUsd * sup,
      volume24hUsd: Number.isFinite(dexVol) ? dexVol : null,
      timeframeChangePct: first.open > 0 ? ((last.close - first.open) / first.open) * 100 : null,
    },
  };
}

const UP = "#14f195";
const DOWN = "#ff5d73";

const card = document.getElementById("abo-chart-card");
const canvas = document.getElementById("cc-canvas");

const el = (id) => document.getElementById(id);
const priceEl = el("cc-price");
const changeEl = el("cc-change");
const mcapEl = el("cc-mcap");
const volEl = el("cc-vol");
const statusEl = el("cc-status");
const ro = {
  time: el("cc-ro-time"),
  o: el("cc-ro-o"),
  h: el("cc-ro-h"),
  l: el("cc-ro-l"),
  c: el("cc-ro-c"),
  mc: el("cc-ro-mc"),
  v: el("cc-ro-v"),
};

const state = {
  tf: "15m",
  style: "area",
  mode: "price",
  data: null,
  candles: [],
  supply: null,
  loaded: false,
  requestId: 0,
};

const SUBS = "₀₁₂₃₄₅₆₇₈₉";
function subscript(n) {
  return String(n).split("").map((d) => SUBS[Number(d)]).join("");
}

// Full sub-cent price, e.g. $0.000003080
function fmtPrice(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  if (n >= 0.0001) return "$" + n.toFixed(6);
  if (n === 0) return "$0";
  return "$" + n.toFixed(9).replace(/0+$/, "").replace(/\.$/, "");
}

// Compact axis label for sub-cent prices, e.g. 3.08e-6 (full price stays in the header/readout)
function fmtPriceAxis(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (n === 0) return "0";
  if (n >= 0.001) return fmtPrice(n).replace("$", "");
  return n.toExponential(2);
}

function fmtUsd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return "$" + (n / 1_000_000).toFixed(2) + "M";
  if (n >= 10_000) return "$" + (n / 1000).toFixed(1) + "K";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: 2 });
}

function fmtValue(value) {
  return state.mode === "mcap" ? fmtUsd(value) : fmtPrice(value);
}

function fmtAxis(value) {
  return state.mode === "mcap" ? fmtUsd(value) : fmtPriceAxis(value);
}

function fmtTick(ts, tickMarkType) {
  const d = new Date(ts * 1000);
  // 0 Year, 1 Month, 2 DayOfMonth, 3 Time, 4 TimeWithSeconds
  if (tickMarkType !== undefined && tickMarkType <= 2) {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function fmtTime(ts, withDate = true) {
  const d = new Date(ts * 1000);
  const opts = { hour: "2-digit", minute: "2-digit", hour12: false };
  if (withDate) Object.assign(opts, { month: "short", day: "numeric" });
  return d.toLocaleString("en-US", opts);
}

function fmtPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const sign = n > 0 ? "+" : "";
  return sign + n.toFixed(2) + "%";
}

let chart = null;
let mainSeries = null;
let volumeSeries = null;

function seriesValues(c) {
  if (state.mode === "mcap") {
    return { open: c.mcapOpen, high: c.mcapHigh, low: c.mcapLow, close: c.mcapClose };
  }
  return { open: c.open, high: c.high, low: c.low, close: c.close };
}

function priceFormatOptions() {
  return {
    type: "custom",
    minMove: state.mode === "mcap" ? 0.01 : 1e-10,
    formatter: (v) => fmtAxis(v),
  };
}

function autoScaleInfo() {
  const candles = state.candles;
  if (!candles.length) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const c of candles) {
    const v = seriesValues(c);
    if (state.style === "candles") {
      min = Math.min(min, v.low);
      max = Math.max(max, v.high);
    } else {
      min = Math.min(min, v.close);
      max = Math.max(max, v.close);
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const pad = (max - min) * 0.08 || max * 0.05;
  return { priceRange: { minValue: Math.max(0, min - pad), maxValue: max + pad } };
}

function buildMainSeries() {
  if (mainSeries) {
    chart.removeSeries(mainSeries);
    mainSeries = null;
  }
  if (state.style === "candles") {
    mainSeries = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderUpColor: UP,
      borderDownColor: DOWN,
      wickUpColor: "rgba(20, 241, 149, 0.9)",
      wickDownColor: "rgba(255, 93, 115, 0.9)",
      priceFormat: priceFormatOptions(),
      priceLineColor: "rgba(153, 69, 255, 0.7)",
      priceLineStyle: LineStyle.Dashed,
      autoscaleInfoProvider: () => autoScaleInfo(),
    });
  } else {
    mainSeries = chart.addSeries(AreaSeries, {
      lineColor: UP,
      topColor: "rgba(20, 241, 149, 0.34)",
      bottomColor: "rgba(20, 241, 149, 0.0)",
      lineWidth: 2,
      priceFormat: priceFormatOptions(),
      priceLineColor: "rgba(153, 69, 255, 0.7)",
      priceLineStyle: LineStyle.Dashed,
      crosshairMarkerRadius: 5,
      crosshairMarkerBorderColor: "#06080f",
      crosshairMarkerBackgroundColor: UP,
      autoscaleInfoProvider: () => autoScaleInfo(),
    });
  }
  mainSeries.priceScale().applyOptions({ scaleMargins: { top: 0.1, bottom: 0.24 } });
}

function applyData(fit) {
  if (!chart || !state.candles.length) return;
  const candles = state.candles;
  if (state.style === "candles") {
    mainSeries.setData(
      candles.map((c) => ({ time: c.time, ...seriesValues(c) })),
    );
  } else {
    mainSeries.setData(candles.map((c) => ({ time: c.time, value: seriesValues(c).close })));
  }
  volumeSeries.setData(
    candles.map((c) => ({
      time: c.time,
      value: c.volume,
      color: c.close >= c.open ? "rgba(20, 241, 149, 0.38)" : "rgba(255, 93, 115, 0.38)",
    })),
  );
  if (fit) chart.timeScale().fitContent();
  // Re-apply autoscaling after data is set so the range hugs the real candles.
  mainSeries.applyOptions({ autoscaleInfoProvider: () => autoScaleInfo() });
  const range = autoScaleInfo();
  if (range) {
    mainSeries.priceScale().setAutoScale(false);
    mainSeries.priceScale().setVisibleRange({ from: range.priceRange.minValue, to: range.priceRange.maxValue });
  }
  renderReadout(null);
}

function renderHeader() {
  const d = state.data;
  if (!d) return;
  const s = d.stats || {};
  priceEl.textContent = fmtPrice(s.priceUsd);
  mcapEl.textContent = fmtUsd(s.marketCapUsd);
  volEl.textContent = fmtUsd(s.volume24hUsd);
  const pct = fmtPct(s.timeframeChangePct);
  if (pct) {
    changeEl.hidden = false;
    changeEl.textContent = pct + " · " + d.timeframeLabel + " range";
    changeEl.title = "Change from the first " + d.timeframeLabel + " candle open to the latest close";
    const n = Number(s.timeframeChangePct);
    changeEl.classList.toggle("is-up", n >= 0);
    changeEl.classList.toggle("is-down", n < 0);
  } else {
    changeEl.hidden = true;
  }
}

function renderReadout(time) {
  const candles = state.candles;
  if (!candles.length) return;
  let c = candles[candles.length - 1];
  if (time !== null && time !== undefined) {
    const found = candles.find((x) => x.time === time);
    if (found) c = found;
  }
  const v = seriesValues(c);
  const up = c.close >= c.open;
  ro.time.textContent = fmtTime(c.time);
  ro.o.textContent = fmtValue(v.open);
  ro.h.textContent = fmtValue(v.high);
  ro.l.textContent = fmtValue(v.low);
  ro.c.textContent = fmtValue(v.close);
  ro.c.style.color = up ? UP : DOWN;
  ro.mc.textContent = fmtUsd(c.mcapClose);
  ro.v.textContent = fmtUsd(c.volume);
}

function setStatus(text) {
  if (!statusEl) return;
  if (text) {
    statusEl.textContent = text;
    statusEl.hidden = false;
  } else {
    statusEl.hidden = true;
  }
}

function initChart() {
  chart = createChart(canvas, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: "#8f9bb0",
      fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: "rgba(255, 255, 255, 0.035)" },
      horzLines: { color: "rgba(255, 255, 255, 0.055)" },
    },
    rightPriceScale: {
      borderColor: "rgba(255, 255, 255, 0.08)",
      entireTextOnly: true,
    },
    timeScale: {
      borderColor: "rgba(255, 255, 255, 0.08)",
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 2,
      minBarSpacing: 0.5,
      tickMarkFormatter: (time, tickMarkType) => fmtTick(time, tickMarkType),
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: "rgba(153, 69, 255, 0.55)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#2a1a4a" },
      horzLine: { color: "rgba(153, 69, 255, 0.55)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#2a1a4a" },
    },
    localization: {
      priceFormatter: (v) => fmtAxis(v),
      timeFormatter: (time) => fmtTime(time, true),
    },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
  });

  volumeSeries = chart.addSeries(HistogramSeries, {
    priceFormat: { type: "volume" },
    priceScaleId: "",
    lastValueVisible: false,
    priceLineVisible: false,
  });
  volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

  buildMainSeries();

  chart.subscribeCrosshairMove((param) => {
    if (!param || param.time === undefined || !param.point || param.point.x < 0) {
      renderReadout(null);
      return;
    }
    renderReadout(param.time);
  });
}

const CACHE_PREFIX = "abo-chart-cache-v1:";
const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

function validPayload(payload) {
  return (
    payload &&
    Array.isArray(payload.candles) &&
    payload.candles.some((c) => c && Number.isFinite(c.time) && Number.isFinite(c.close))
  );
}

function readCache(tf) {
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + tf);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    return validPayload(saved?.payload) ? saved.payload : null;
  } catch {
    return null;
  }
}

function writeCache(tf, payload) {
  try {
    window.localStorage.setItem(CACHE_PREFIX + tf, JSON.stringify({ at: Date.now(), payload }));
  } catch {}
}

async function fetchFromApi(tf, signal) {
  const response = await fetch("/api/ohlcv?tf=" + encodeURIComponent(tf), {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error("api unavailable");
  const payload = await response.json();
  if (!validPayload(payload)) throw new Error("api empty");
  return payload;
}

// Primary: the visitor's browser reads GeckoTerminal directly (CORS enabled), with DexScreener
// stats and live supply. Fallback: the site's /api/ohlcv function. Both are retried with backoff
// because GeckoTerminal occasionally answers HTTP 429 (no CORS header) under bursty traffic.
async function fetchChartData(tf, signal) {
  const directDelays = [0, 900, 2200, 4000];
  for (const delay of directDelays) {
    if (delay) await sleep(delay);
    try {
      const payload = await fetchDirect(tf, undefined);
      if (validPayload(payload)) return payload;
    } catch {}
  }
  for (const delay of [0, 1500]) {
    if (delay) await sleep(delay);
    try {
      return await fetchFromApi(tf, signal);
    } catch {}
  }
  try {
    const payload = await fetchDirect(tf, undefined);
    if (validPayload(payload)) return payload;
  } catch {}
  return null;
}

function showPayload(payload, fit) {
  const candles = payload.candles.filter((c) => c && Number.isFinite(c.time) && Number.isFinite(c.close));
  state.data = payload;
  state.candles = candles;
  state.supply = payload.circulatingSupply ?? null;
  state.loaded = true;
  setStatus(null);
  renderHeader();
  applyData(fit);
}

async function load(fit) {
  const id = ++state.requestId;
  const tf = state.tf;
  if (!state.loaded) {
    // Show the last real candles saved by this browser while fresh data loads.
    const cached = readCache(tf);
    if (cached) showPayload(cached, true);
    else setStatus("Loading live chart…");
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 25000);
  try {
    const payload = await fetchChartData(tf, controller.signal);
    if (id !== state.requestId) return;
    if (!payload) throw new Error("chart unavailable");
    writeCache(tf, payload);
    showPayload(payload, fit || !state.loaded);
  } catch {
    if (id !== state.requestId) return;
    if (!state.loaded) {
      const cached = readCache(tf);
      if (cached) showPayload(cached, true);
      else setStatus("Live chart data is unavailable right now. Open DexScreener or GeckoTerminal below.");
    }
  } finally {
    window.clearTimeout(timeout);
  }
}

function setActive(attr, value) {
  card.querySelectorAll(`.cc-pill[data-${attr}]`).forEach((btn) => {
    const active = btn.dataset[attr] === value;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function bindControls() {
  card.querySelectorAll(".cc-pill[data-tf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.tf === state.tf) return;
      state.tf = btn.dataset.tf;
      setActive("tf", state.tf);
      load(true);
    });
  });
  card.querySelectorAll(".cc-pill[data-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.style === state.style) return;
      state.style = btn.dataset.style;
      setActive("style", state.style);
      buildMainSeries();
      applyData(false);
    });
  });
  card.querySelectorAll(".cc-pill[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.mode === state.mode) return;
      state.mode = btn.dataset.mode;
      setActive("mode", state.mode);
      mainSeries.applyOptions({ priceFormat: priceFormatOptions() });
      applyData(false);
    });
  });
}

if (card && canvas) {
  initChart();
  bindControls();
  load(true);
  window.setInterval(() => {
    if (document.visibilityState === "visible") load(false);
  }, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load(false);
  });
}
