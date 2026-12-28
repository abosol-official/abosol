
(function () {
  "use strict";
  var CA = "4XuSGx6tgKVkW2XNFQy15zbUg3AzgNVQKz1yRmgBpump";
  var POOL = "HaPw2UQon1ko2Q4MKSFvPTx4ut7aXm6BacSVPFshcz2L";
  var SITE = "https://abosol.vercel.app";
  var native = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  var API = native || location.protocol === "file:" ? SITE : "";
  var GT = { "5m": "minute?aggregate=5", "15m": "minute?aggregate=15", "1h": "hour?aggregate=1", "4h": "hour?aggregate=4" };
  var TFL = { "5m": "5m", "15m": "15m", "1h": "1H", "4h": "4H" };

  var T = {
    en: {
      gameTitle: "$ABO Burn Runner", gameSub: "Catch & burn $ABO, dodge RUG and FAKE HYPE.", play: "Play", back: "Back",
      gradKicker: "Pump.fun bonding curve", gradTitle: "PumpSwap Graduation Tracker", gradLive: "Live on-chain curve",
      gradLabel: "Bonding curve progress toward PumpSwap", gradSol: "Real SOL in bonding curve", mcap: "Market cap", price: "Price", vol: "24h volume",
      gradNote: "Share of the curve's initial 793,100,000 $ABO reserve that has been bought, read from the Pump.fun bonding curve on Solana. Graduates at 100% (about 85 SOL).",
      curveSolscan: "Bonding curve on Solscan", onCurve: "On bonding curve", graduated: "Graduated",
      chartTitle: "Live $ABO Chart", live: "Live", area: "Area", candles: "Candles", mcapMode: "MCap",
      chartLoading: "Loading live chart…", chartFail: "Chart data is unavailable right now. Pull to refresh or try again shortly.",
      chartSrc: "Live on-chain pool data via GeckoTerminal",
      kitHead: "Community Share & Proof Kit", kitSub: "Ready-to-share posts and downloadable cards. Copy, share on X, or save a PNG.",
      kIntro: "Built on Proof", kIntroT: "Intro, contract, and site", kBurn: "Live burn proof", kBurnT: "On-chain supply burns",
      kGrad: "Graduation", kGradT: "Pump.fun progress", kOpen: "Open source", kOpenT: "GitHub, Solscan, live chart",
      copy: "Copy Text", copied: "Copied", shareX: "Share on X", cards: "Download the cards.", download: "Download", share: "Share",
      vProof: "Built on Proof", vBurn: "Proof of Burn", vOpen: "Open Source", vLogo: "Official logo",
      listings: "Listings & verification", tgBot: "Telegram Info Bot", tgChannel: "Telegram Channel", gh: "Open-source code",
      saved: "Image saved", shared: "Shared"
    },
    tr: {
      gameTitle: "$ABO Burn Runner", gameSub: "$ABO yakala ve yak, RUG ve FAKE HYPE'tan kaç.", play: "Oyna", back: "Geri",
      gradKicker: "Pump.fun bonding curve", gradTitle: "PumpSwap Mezuniyet Takibi", gradLive: "Canlı on-chain curve",
      gradLabel: "PumpSwap'e doğru bonding curve ilerlemesi", gradSol: "Bonding curve'deki gerçek SOL", mcap: "Piyasa değeri", price: "Fiyat", vol: "24s hacim",
      gradNote: "Curve'ün başlangıçtaki 793.100.000 $ABO rezervinin satın alınan kısmı; Solana'daki Pump.fun bonding curve hesabından okunur. %100'de (yaklaşık 85 SOL) mezun olur.",
      curveSolscan: "Solscan'de bonding curve", onCurve: "Bonding curve'de", graduated: "Mezun oldu",
      chartTitle: "Canlı $ABO Grafiği", live: "Canlı", area: "Alan", candles: "Mum", mcapMode: "P. Değeri",
      chartLoading: "Canlı grafik yükleniyor…", chartFail: "Grafik verisi şu an alınamıyor. Birazdan tekrar deneyin.",
      chartSrc: "GeckoTerminal üzerinden canlı on-chain havuz verisi",
      kitHead: "Topluluk Paylaşım ve Proof Kiti", kitSub: "Paylaşıma hazır metinler ve indirilebilir kartlar. Kopyala, X'te paylaş veya PNG kaydet.",
      kIntro: "Built on Proof", kIntroT: "Tanıtım, kontrat ve site", kBurn: "Canlı yakım kanıtı", kBurnT: "On-chain arz yakımları",
      kGrad: "Mezuniyet", kGradT: "Pump.fun ilerlemesi", kOpen: "Açık kaynak", kOpenT: "GitHub, Solscan, canlı grafik",
      copy: "Metni Kopyala", copied: "Kopyalandı", shareX: "X'te Paylaş", cards: "Kartları indir.", download: "İndir", share: "Paylaş",
      vProof: "Built on Proof", vBurn: "Proof of Burn", vOpen: "Open Source", vLogo: "Resmî logo",
      listings: "Listelemeler ve doğrulama", tgBot: "Telegram Bilgi Botu", tgChannel: "Telegram Kanalı", gh: "Açık kaynak kod",
      saved: "Görsel kaydedildi", shared: "Paylaşıldı"
    }
  };
  function lang() { return document.documentElement.lang === "tr" ? "tr" : "en"; }
  function t(k) { return (T[lang()] && T[lang()][k]) || T.en[k] || k; }
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  var toastEl = document.getElementById("toast"), toastTimer = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.hidden = false;
    requestAnimationFrame(function () { toastEl.classList.add("is-visible"); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-visible"); setTimeout(function () { toastEl.hidden = true; }, 220); }, 2000);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    return Promise.resolve(fallback());
    function fallback() {
      try {
        var ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", "");
        ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
        var ok = document.execCommand("copy"); ta.remove(); return ok;
      } catch (e) { return false; }
    }
  }
  function getJSON(url, ms) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 12000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .finally(function () { clearTimeout(timer); });
  }
  function num(v) { var n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : null; }
  function fmtUsd(v, d) {
    if (v === null || v === undefined) return "—";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (v >= 1e3) return "$" + (v / 1e3).toFixed(2) + "K";
    return "$" + v.toFixed(d === undefined ? 2 : d);
  }
  function fmtPrice(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    if (v >= 1) return "$" + v.toFixed(4);
    if (v >= 0.0001) return "$" + v.toFixed(6);
    var s = v.toFixed(12).replace(/0+$/, "");
    return "$" + s;
  }
  function fmtCompact(v) {
    if (v === null || v === undefined) return "—";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
    return "$" + v.toFixed(2);
  }

  /* ---------- markup ---------- */
  var BLURBS = {
    intro: "$ABO — Built on Proof.\n\nFair-launched on Solana. Verified burns. Open on-chain transparency.\n\nCA: " + CA + "\nhttps://abosol.vercel.app",
    burn: "$ABO on-chain burn proof.\n\nPermanent Token-2022 burns, verifiable on Solscan.\n\nCA: " + CA + "\nhttps://solscan.io/token/" + CA + "\nhttps://abosol.vercel.app",
    grad: "$ABO Pump.fun graduation progress.\n\nThe bonding curve is live and verifiable on-chain.\n\nCA: " + CA + "\nhttps://abosol.vercel.app/#graduation",
    open: "$ABO is open source and verifiable.\n\nGitHub: https://github.com/abosol-official/abosol\nSolscan: https://solscan.io/token/" + CA + "\nLive chart: https://abosol.vercel.app/#chart\n\nMint authority and freeze authority: revoked."
  };
  function blurbCard(key, kicker, title) {
    return '<article class="glass kit-item"><p class="x-kicker" data-x="' + kicker + '"></p><h3 data-x="' + title + '"></h3>' +
      '<p class="kit-blurb" id="xk-' + key + '">' + esc(BLURBS[key]) + '</p>' +
      '<div class="kit-actions"><button type="button" class="btn btn-ghost" data-xcopy="xk-' + key + '" data-x="copy"></button>' +
      '<a class="btn btn-primary" target="_blank" rel="noopener noreferrer" href="https://x.com/intent/tweet?text=' + encodeURIComponent(BLURBS[key]) + '" data-x="shareX"></a></div></article>';
  }
  function visual(file, label, dl) {
    return '<figure class="glass kit-visual"><a href="' + file + '" target="_blank" rel="noopener"><img src="' + file + '" alt="$ABO ' + label + '" loading="lazy" width="1200" height="675" /></a>' +
      '<figcaption><span data-x="' + label + '"></span><div class="btn-row2"><a class="btn btn-ghost" href="' + file + '" download="' + dl + '" data-xdl="' + dl + '" data-x="download"></a>' +
      '<button type="button" class="btn btn-ghost" data-xshare="' + file + '" data-xname="' + dl + '" data-x="share"></button></div></figcaption></figure>';
  }
  function linkCard(href, ico, name, small, smallKey) {
    return '<a class="link-card glass" href="' + href + '" target="_blank" rel="noopener noreferrer"><span class="link-ico">' + ico + '</span>' +
      '<span class="link-text"><b>' + name + '</b><small' + (smallKey ? ' data-x="' + smallKey + '"' : '') + '>' + (small || "") + '</small></span><span class="chev">›</span></a>';
  }
  var GH_ICO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>';
  var TG_ICO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M21.7 3.3 2.9 10.6c-1 .4-1 1.1-.2 1.4l4.8 1.5 1.9 5.7c.2.6.1.9.8.9.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5zM8.1 13.2l10.9-6.9c.5-.3 1-.1.6.2l-8.9 8-.3 3.7-1.4-4.3-.9-.7z"/></svg>';

  function buildProof() {
    var tab = document.getElementById("tab-proof");
    if (!tab || document.getElementById("x-game-card")) return;
    var hero = tab.querySelector(".hero");
    var game = document.createElement("button");
    game.type = "button"; game.className = "game-card"; game.id = "x-game-card";
    game.innerHTML = '<span class="game-ico" aria-hidden="true">🔥</span><span class="game-text"><b data-x="gameTitle"></b><small data-x="gameSub"></small></span><span class="game-play" data-x="play"></span>';
    game.addEventListener("click", openGame);
    hero.insertAdjacentElement("afterend", game);

    var note = document.getElementById("market-note");
    var wrap = document.createElement("div");
    wrap.id = "x-proof-extra";
    wrap.innerHTML =
      '<article class="glass x-card" id="x-graduation">' +
        '<div class="x-head"><div><p class="x-kicker" data-x="gradKicker"></p><h2 class="x-title" data-x="gradTitle"></h2></div>' +
        '<span class="live-pill" id="xg-live"><span class="dot"></span><span data-x="gradLive"></span></span></div>' +
        '<div class="x-head" style="align-items:flex-end"><div class="grad-pct" id="xg-pct">—</div><span class="grad-status" id="xg-status" hidden></span></div>' +
        '<p class="x-sub" data-x="gradLabel" style="margin-top:0"></p>' +
        '<div class="grad-bar" id="xg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span class="grad-fill" id="xg-fill"></span></div>' +
        '<div class="grad-scale"><span>0%</span><span>PumpSwap · 100%</span></div>' +
        '<dl class="grad-stats">' +
          '<div><dt data-x="gradSol"></dt><dd id="xg-sol">—</dd></div>' +
          '<div><dt data-x="mcap"></dt><dd id="xg-mcap">—</dd></div>' +
          '<div><dt data-x="price"></dt><dd id="xg-price">—</dd></div>' +
          '<div><dt data-x="vol"></dt><dd id="xg-vol">—</dd></div>' +
        '</dl>' +
        '<p class="note" data-x="gradNote"></p>' +
        '<div class="btn-row"><a class="btn btn-ghost" href="https://solscan.io/account/' + POOL + '" target="_blank" rel="noopener noreferrer"><span data-x="curveSolscan"></span> ↗</a></div>' +
      '</article>' +
      '<div class="section-head"><h2 data-x="chartTitle"></h2><span class="live-pill"><span class="dot"></span><span data-x="live"></span></span></div>' +
      '<article class="glass x-card" id="x-chart" style="margin-top:0">' +
        '<div class="ch-price-row"><span class="ch-price" id="ch-price">—</span><span class="ch-change" id="ch-change" hidden></span></div>' +
        '<div class="ch-chips"><span class="ch-chip"><span data-x="mcap"></span> <b id="ch-mcap">—</b></span><span class="ch-chip"><span data-x="vol"></span> <b id="ch-vol">—</b></span><span class="ch-chip">$ABO / USD</span></div>' +
        '<div class="ch-controls">' +
          '<div class="ch-pills" role="group" aria-label="Timeframe">' +
            '<button type="button" class="ch-pill" data-tf="5m">5m</button><button type="button" class="ch-pill is-active" data-tf="15m" aria-pressed="true">15m</button>' +
            '<button type="button" class="ch-pill" data-tf="1h">1H</button><button type="button" class="ch-pill" data-tf="4h">4H</button></div>' +
          '<div class="ch-pills" role="group" aria-label="Style">' +
            '<button type="button" class="ch-pill is-active" data-style="area" aria-pressed="true" data-x="area"></button><button type="button" class="ch-pill" data-style="candles" aria-pressed="false" data-x="candles"></button></div>' +
          '<div class="ch-pills" role="group" aria-label="Scale">' +
            '<button type="button" class="ch-pill is-active" data-mode="price" aria-pressed="true" data-x="price"></button><button type="button" class="ch-pill" data-mode="mcap" aria-pressed="false" data-x="mcapMode"></button></div>' +
        '</div>' +
        '<div class="ch-readout" id="ch-readout"></div>' +
        '<div class="ch-wrap"><canvas id="ch-canvas" role="img" aria-label="Live $ABO price chart"></canvas><div class="ch-status" id="ch-status"></div></div>' +
        '<div class="ch-foot"><span data-x="chartSrc"></span><span><a href="https://dexscreener.com/solana/' + CA + '" target="_blank" rel="noopener noreferrer">DexScreener ↗</a> · <a href="https://www.geckoterminal.com/solana/pools/' + POOL + '" target="_blank" rel="noopener noreferrer">GeckoTerminal ↗</a></span></div>' +
      '</article>';
    note.insertAdjacentElement("afterend", wrap);
  }

  function buildCommunity() {
    var tab = document.getElementById("tab-community");
    if (!tab || document.getElementById("x-kit")) return;
    var links = tab.querySelector(".links");
    var extra = document.createElement("div");
    extra.className = "links"; extra.id = "x-links"; extra.style.marginTop = "8px";
    extra.innerHTML =
      linkCard("https://t.me/ABOOfficialBot", '<span class="tg" style="display:contents">' + TG_ICO + "</span>", "Telegram Info Bot", "@ABOOfficialBot") +
      linkCard("https://github.com/abosol-official/abosol", GH_ICO, "GitHub", "abosol-official/abosol") +
      linkCard("https://www.geckoterminal.com/solana/pools/" + POOL, "G", "GeckoTerminal", "Pool &amp; chart") +
      linkCard("https://rugcheck.xyz/tokens/" + CA, "R", "RugCheck", "Token safety report") +
      linkCard("https://coinsniper.net/coin/96211", "S", "CoinSniper", "Listing") +
      linkCard("https://coinvote.cc/coin/ABO", "V", "Coinvote", "Listing") +
      linkCard("https://coinmooner.com/coins/abo-abo", "M", "CoinMooner", "Listing");
    links.insertAdjacentElement("afterend", extra);
    // label existing telegram channel clearly
    var tg = links.querySelector('a[href="https://t.me/ABOCommunity"] b');
    if (tg) tg.textContent = "Telegram Channel";

    var kit = document.createElement("div");
    kit.id = "x-kit";
    kit.innerHTML =
      '<div class="section-head"><h2 data-x="kitHead"></h2></div><p class="note" data-x="kitSub" style="margin:-2px 2px 4px"></p>' +
      blurbCard("intro", "kIntro", "kIntroT") + blurbCard("burn", "kBurn", "kBurnT") + blurbCard("grad", "kGrad", "kGradT") + blurbCard("open", "kOpen", "kOpenT") +
      '<div class="section-head"><h2 data-x="cards"></h2></div>' +
      '<div class="kit-visuals">' +
        visual("./kit/abo-built-on-proof.png", "vProof", "abo-built-on-proof.png") +
        visual("./kit/abo-proof-of-burn.png", "vBurn", "abo-proof-of-burn.png") +
        visual("./kit/abo-open-source.png", "vOpen", "abo-open-source.png") +
        visual("./logo.jpg", "vLogo", "abo-logo.jpg") +
      "</div>";
    tab.appendChild(kit);
  }

  function buildOverlay() {
    if (document.getElementById("x-game-overlay")) return;
    var ov = document.createElement("div");
    ov.className = "game-overlay"; ov.id = "x-game-overlay"; ov.hidden = true;
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "$ABO Burn Runner");
    ov.innerHTML = '<div class="game-bar"><button type="button" id="x-game-back"><span aria-hidden="true">←</span> <span data-x="back"></span></button><b>$ABO Burn Runner</b></div>' +
      '<iframe id="x-game-frame" title="$ABO Burn Runner" allow="clipboard-write"></iframe>';
    document.body.appendChild(ov);
    document.getElementById("x-game-back").addEventListener("click", function () { closeGame(true); });
  }

  function applyI18n() {
    document.querySelectorAll("[data-x]").forEach(function (el) { el.textContent = t(el.getAttribute("data-x")); });
    var tg = document.querySelector('#tab-community .links a[href="https://t.me/ABOCommunity"] b');
    if (tg) tg.textContent = lang() === "tr" ? "Telegram Kanalı" : "Telegram Channel";
    if (chart.data) renderHead();
    if (grad.last) renderGrad(grad.last, grad.dex);
    renderRewards();
    var st = document.getElementById("rq-season-title");
    if (st) st.textContent = rt("season");
  }

  /* ---------- game overlay ---------- */
  var gameOpen = false;
  function openGame() {
    buildOverlay();
    var ov = document.getElementById("x-game-overlay"), fr = document.getElementById("x-game-frame");
    if (!fr.getAttribute("src")) fr.setAttribute("src", "./game/");
    ov.hidden = false; document.body.classList.add("game-open"); gameOpen = true;
    try { history.pushState({ aboGame: 1 }, ""); } catch (e) {}
    setTimeout(function () { document.getElementById("x-game-back").focus(); }, 50);
  }
  function closeGame(fromButton) {
    if (!gameOpen) return false;
    var ov = document.getElementById("x-game-overlay");
    ov.hidden = true; document.body.classList.remove("game-open"); gameOpen = false;
    if (fromButton && history.state && history.state.aboGame) { try { history.back(); } catch (e) {} }
    return true;
  }
  window.__aboCloseGame = function () { return closeGame(true); };
  window.addEventListener("popstate", function () { if (gameOpen) closeGame(false); });
  window.addEventListener("message", function (ev) {
    if (ev.data && ev.data.aboApp === "close-game") closeGame(true);
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && gameOpen) closeGame(true); });

  /* ---------- graduation ---------- */
  var grad = { last: null, dex: null };
  function dexPair(d) {
    var pairs = (d && (d.pairs || (d.pair ? [d.pair] : []))) || [];
    var best = null;
    pairs.forEach(function (p) { if (!best || ((p.liquidity && p.liquidity.usd) || 0) > ((best.liquidity && best.liquidity.usd) || 0)) best = p; });
    return best;
  }
  function renderGrad(g, dex) {
    var pct = num(g.progressPct);
    if (g.complete) pct = 100;
    if (pct !== null) {
      pct = Math.max(0, Math.min(100, pct));
      $("#xg-pct").textContent = pct.toFixed(2) + "%";
      $("#xg-fill").style.width = pct + "%";
      $("#xg-bar").setAttribute("aria-valuenow", pct.toFixed(2));
    }
    var st = $("#xg-status");
    st.hidden = false;
    st.textContent = g.complete ? t("graduated") : t("onCurve");
    st.classList.toggle("done", !!g.complete);
    var sol = num(g.realSolReserves);
    $("#xg-sol").textContent = sol === null ? "—" : sol.toFixed(2) + " SOL";
    var p = dexPair(dex);
    var mc = num(g.marketCapUsd) || (p && (num(p.marketCap) || num(p.fdv)));
    var pr = num(g.priceUsd) || (p && num(p.priceUsd));
    var vo = num(g.volume24hUsd) || (p && p.volume && num(p.volume.h24));
    if (!pr && chart.candles.length) pr = chart.candles[chart.candles.length - 1].close;
    if (!mc && pr) mc = pr * (chart.supply || 1e9);
    $("#xg-mcap").textContent = fmtUsd(mc || null);
    $("#xg-price").textContent = fmtPrice(pr || null);
    $("#xg-vol").textContent = fmtUsd(vo || null);
  }
  function loadGrad() {
    return Promise.all([
      getJSON(API + "/api/graduation").catch(function () { return null; }),
      getJSON("https://api.dexscreener.com/latest/dex/tokens/" + CA).catch(function () { return null; })
    ]).then(function (r) {
      if (r[1]) { grad.dex = r[1]; chart.dex = r[1]; }
      if (r[0] && num(r[0].progressPct) !== null) { grad.last = r[0]; renderGrad(r[0], grad.dex); }
      else if (!grad.last) { $("#xg-live").style.opacity = ".5"; }
      if (chart.data) renderHead();
    });
  }

  /* ---------- chart ---------- */
  var chart = { tf: "15m", style: "area", mode: "price", data: null, candles: [], supply: null, dex: null, hover: -1, loading: false };

  function normalizeGT(payload) {
    var list = payload && payload.data && payload.data.attributes && payload.data.attributes.ohlcv_list;
    if (!Array.isArray(list)) throw new Error("missing");
    var map = {};
    list.forEach(function (row) {
      if (!Array.isArray(row) || row.length < 6) return;
      var c = row.map(Number);
      if (![c[0], c[1], c[2], c[3], c[4]].every(isFinite) || c[0] <= 0 || c[1] <= 0 || c[4] <= 0) return;
      map[c[0]] = { time: c[0], open: c[1], high: c[2], low: c[3], close: c[4], volume: isFinite(c[5]) && c[5] > 0 ? c[5] : 0 };
    });
    var out = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.time - b.time; });
    if (!out.length) throw new Error("empty");
    return { candles: out };
  }
  function loadChart() {
    var tf = chart.tf;
    chart.loading = true;
    var st = $("#ch-status");
    if (!chart.candles.length) { st.hidden = false; st.textContent = t("chartLoading"); }
    var gtUrl = "https://api.geckoterminal.com/api/v2/networks/solana/pools/" + POOL + "/ohlcv/" + GT[tf] + "&limit=300&currency=usd&token=base";
    var supplyP = chart.supply ? Promise.resolve(chart.supply) : getJSON(API + "/api/supply").then(function (s) { return num(s && s.currentSupply); }).catch(function () { return null; });
    return getJSON(gtUrl).then(normalizeGT).catch(function () {
      return getJSON(API + "/api/ohlcv?tf=" + encodeURIComponent(tf)).then(function (p) {
        if (!p || !Array.isArray(p.candles) || !p.candles.length) throw new Error("empty");
        return p;
      });
    }).then(function (p) {
      return supplyP.then(function (sup) {
        if (tf !== chart.tf) return;
        chart.supply = sup || num(p.circulatingSupply) || chart.supply || 1e9;
        chart.data = p;
        chart.candles = p.candles.filter(function (c) { return c && isFinite(c.time) && isFinite(c.close); });
        chart.hover = -1;
        st.hidden = true;
        renderHead(); draw();
        if (grad.last) renderGrad(grad.last, grad.dex);
      });
    }).catch(function () {
      if (tf !== chart.tf) return;
      if (!chart.candles.length) { st.hidden = false; st.textContent = t("chartFail"); }
    }).then(function () { chart.loading = false; });
  }
  function val(c, k) {
    var v = c[k];
    return chart.mode === "mcap" ? v * (chart.supply || 1e9) : v;
  }
  function fmtV(v) { return chart.mode === "mcap" ? fmtCompact(v) : fmtPrice(v); }
  function renderHead() {
    var cs = chart.candles; if (!cs.length) return;
    var last = cs[cs.length - 1], first = cs[0];
    var p = dexPair(chart.dex);
    var price = (p && num(p.priceUsd)) || last.close;
    $("#ch-price").textContent = fmtPrice(price);
    var ch = first.open > 0 ? ((last.close - first.open) / first.open) * 100 : null;
    var ce = $("#ch-change");
    if (ch !== null) {
      ce.hidden = false;
      ce.textContent = (ch > 0 ? "+" : "") + ch.toFixed(2) + "% · " + TFL[chart.tf];
      ce.classList.toggle("up", ch >= 0); ce.classList.toggle("down", ch < 0);
    }
    var mc = (p && (num(p.marketCap) || num(p.fdv))) || price * (chart.supply || 1e9);
    $("#ch-mcap").textContent = fmtUsd(mc);
    $("#ch-vol").textContent = fmtUsd(p && p.volume ? num(p.volume.h24) : null);
    renderReadout(chart.hover >= 0 ? chart.hover : cs.length - 1);
  }
  function fmtTime(ts) {
    var d = new Date(ts * 1000);
    var loc = lang() === "tr" ? "tr-TR" : "en-US";
    return d.toLocaleString(loc, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Istanbul" });
  }
  function renderReadout(i) {
    var c = chart.candles[i]; if (!c) return;
    $("#ch-readout").innerHTML = '<span>' + esc(fmtTime(c.time)) + '</span><span><b>O</b> ' + fmtV(val(c, "open")) + '</span><span><b>H</b> ' + fmtV(val(c, "high")) +
      '</span><span><b>L</b> ' + fmtV(val(c, "low")) + '</span><span><b>C</b> ' + fmtV(val(c, "close")) + '</span><span><b>Vol</b> ' + fmtUsd(c.volume || 0) + "</span>";
  }
  function draw() {
    var cv = document.getElementById("ch-canvas"); if (!cv) return;
    var cs = chart.candles;
    var rect = cv.getBoundingClientRect();
    var W = Math.max(200, Math.floor(rect.width)), H = Math.max(160, Math.floor(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    var ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!cs.length) return;
    var padR = 62, padL = 6, padT = 10, padB = 22, volH = 38;
    var plotW = W - padL - padR, plotH = H - padT - padB - volH;
    var n = cs.length;
    var maxN = Math.max(20, Math.floor(plotW / (chart.style === "candles" ? 6 : 3)));
    var view = cs.slice(Math.max(0, n - maxN));
    var off = n - view.length;
    var hi = -Infinity, lo = Infinity, vmax = 0;
    view.forEach(function (c) { hi = Math.max(hi, val(c, "high")); lo = Math.min(lo, val(c, "low")); vmax = Math.max(vmax, c.volume || 0); });
    if (!isFinite(hi) || !isFinite(lo)) return;
    if (hi === lo) { hi *= 1.01; lo *= 0.99; }
    var pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
    var x = function (i) { return padL + (i + 0.5) * (plotW / view.length); };
    var y = function (v) { return padT + (1 - (v - lo) / (hi - lo)) * plotH; };

    ctx.font = "10px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var gv = lo + ((hi - lo) * g) / 4, gy = Math.round(y(gv)) + 0.5;
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(padL + plotW, gy); ctx.stroke();
      ctx.fillStyle = "#8b97a8"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(fmtV(gv), padL + plotW + 6, gy);
    }
    // volume
    var bw = Math.max(1, (plotW / view.length) * 0.7);
    view.forEach(function (c, i) {
      if (!vmax) return;
      var h = ((c.volume || 0) / vmax) * volH;
      ctx.fillStyle = c.close >= c.open ? "rgba(20,241,149,0.28)" : "rgba(255,93,115,0.28)";
      ctx.fillRect(x(i) - bw / 2, H - padB - h, bw, h);
    });
    if (chart.style === "candles") {
      var cw = Math.max(1.5, (plotW / view.length) * 0.66);
      view.forEach(function (c, i) {
        var up = c.close >= c.open;
        ctx.strokeStyle = up ? "#14f195" : "#ff5d73"; ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath(); ctx.moveTo(Math.round(x(i)) + 0.5, y(val(c, "high"))); ctx.lineTo(Math.round(x(i)) + 0.5, y(val(c, "low"))); ctx.stroke();
        var yo = y(val(c, "open")), yc = y(val(c, "close"));
        ctx.fillRect(x(i) - cw / 2, Math.min(yo, yc), cw, Math.max(1, Math.abs(yc - yo)));
      });
    } else {
      var grd = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grd.addColorStop(0, "rgba(20,241,149,0.35)"); grd.addColorStop(1, "rgba(153,69,255,0.02)");
      ctx.beginPath();
      view.forEach(function (c, i) { if (i === 0) ctx.moveTo(x(i), y(val(c, "close"))); else ctx.lineTo(x(i), y(val(c, "close"))); });
      ctx.lineTo(x(view.length - 1), padT + plotH); ctx.lineTo(x(0), padT + plotH); ctx.closePath();
      ctx.fillStyle = grd; ctx.fill();
      ctx.beginPath();
      view.forEach(function (c, i) { if (i === 0) ctx.moveTo(x(i), y(val(c, "close"))); else ctx.lineTo(x(i), y(val(c, "close"))); });
      ctx.strokeStyle = "#14f195"; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.stroke();
      var lx = x(view.length - 1), ly = y(val(view[view.length - 1], "close"));
      ctx.fillStyle = "#14f195"; ctx.beginPath(); ctx.arc(lx, ly, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    // time labels
    ctx.fillStyle = "#8b97a8"; ctx.textBaseline = "alphabetic";
    var ticks = Math.min(4, view.length);
    for (var k = 0; k < ticks; k++) {
      var idx = Math.round((k * (view.length - 1)) / Math.max(1, ticks - 1));
      var d = new Date(view[idx].time * 1000);
      var lbl = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
      if (chart.tf === "4h" || chart.tf === "1h") lbl = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }) + " " + lbl;
      ctx.textAlign = k === 0 ? "left" : k === ticks - 1 ? "right" : "center";
      ctx.fillText(lbl, k === 0 ? padL : k === ticks - 1 ? padL + plotW : x(idx), H - 6);
    }
    if (chart.hover >= off && chart.hover < n) {
      var hx = x(chart.hover - off), hc = cs[chart.hover];
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(hx, padT); ctx.lineTo(hx, H - padB); ctx.stroke();
      var hy = y(val(hc, "close"));
      ctx.beginPath(); ctx.moveTo(padL, hy); ctx.lineTo(padL + plotW, hy); ctx.stroke();
      ctx.setLineDash([]);
    }
    cv._geom = { padL: padL, plotW: plotW, len: view.length, off: off };
  }
  function bindChart() {
    var card = document.getElementById("x-chart"); if (!card) return;
    card.addEventListener("click", function (ev) {
      var b = ev.target.closest(".ch-pill"); if (!b) return;
      var group = b.parentElement;
      group.querySelectorAll(".ch-pill").forEach(function (p) { p.classList.toggle("is-active", p === b); p.setAttribute("aria-pressed", String(p === b)); });
      if (b.dataset.tf) { if (chart.tf !== b.dataset.tf) { chart.tf = b.dataset.tf; chart.candles = []; loadChart(); } }
      else if (b.dataset.style) { chart.style = b.dataset.style; draw(); }
      else if (b.dataset.mode) { chart.mode = b.dataset.mode; if (chart.candles.length) { renderHead(); draw(); } }
    });
    var cv = document.getElementById("ch-canvas");
    function hover(ev) {
      var gm = cv._geom; if (!gm || !chart.candles.length) return;
      var r = cv.getBoundingClientRect();
      var px = (ev.clientX !== undefined ? ev.clientX : ev.touches[0].clientX) - r.left;
      var i = Math.floor(((px - gm.padL) / gm.plotW) * gm.len);
      i = Math.max(0, Math.min(gm.len - 1, i)) + gm.off;
      chart.hover = i; renderReadout(i); draw();
    }
    cv.addEventListener("pointermove", hover);
    cv.addEventListener("pointerdown", hover);
    cv.addEventListener("pointerleave", function () { chart.hover = -1; if (chart.candles.length) { renderReadout(chart.candles.length - 1); draw(); } });
    window.addEventListener("resize", function () { draw(); });
  }

  /* ---------- kit actions ---------- */
  function bindKit() {
    document.addEventListener("click", function (ev) {
      var c = ev.target.closest("[data-xcopy]");
      if (c) {
        var el = document.getElementById(c.getAttribute("data-xcopy"));
        copyText(el ? el.textContent : "").then(function () { toast(t("copied")); });
        return;
      }
      var s = ev.target.closest("[data-xshare]");
      if (s) {
        ev.preventDefault();
        shareImage(s.getAttribute("data-xshare"), s.getAttribute("data-xname"));
        return;
      }
      var d = ev.target.closest("[data-xdl]");
      if (d && native) {
        // Android WebView ignores the download attribute; open the hosted file so it can be saved.
        ev.preventDefault();
        var name = d.getAttribute("data-xdl");
        window.open(name === "abo-logo.jpg" ? SITE + "/logo.jpg" : SITE + "/kit/" + name, "_blank", "noopener");
      }
    });
  }
  function shareImage(url, name) {
    fetch(url).then(function (r) { return r.blob(); }).then(function (blob) {
      var file = null;
      try { file = new File([blob], name, { type: blob.type || "image/png" }); } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file], title: "$ABO — Built on Proof." }).then(function () { toast(t("shared")); }, function () {});
      }
      if (native) { window.open(name === "abo-logo.jpg" ? SITE + "/logo.jpg" : SITE + "/kit/" + name, "_blank", "noopener"); return; }
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast(t("saved"));
    }).catch(function () { window.open(url, "_blank", "noopener"); });
  }


  /* ---------- Earn $ABO: Community Quests (Reward Pool) ---------- */
  var RQ = {
    en: {
      kicker: "Community rewards", title: "Earn $ABO — Community Quests",
      sub: "Complete community quests and receive real $ABO in your Solana wallet. Verified by @ABOOfficialBot, paid every evening.",
      pool: "Live Reward Pool", target: "/ 1,000,000 $ABO", wallet: "Transparent Reward Wallet", solscan: "View on Solscan",
      unavailable: "Unavailable",
      q1: "Join the Telegram channel", q1d: "Join @ABOCommunity, then link your wallet with /claim. Checked automatically.",
      q2: "Follow & post on X", q2d: "Follow @ABOCommunityy and post about $ABO with the CA, then send /submit x <post link>.",
      q3: "Play Burn Runner", q3d: "Play $ABO Burn Runner, share your score on X, then send /submit game <post link>.",
      q4: "Vote for $ABO", q4d: "Vote on CoinSniper, Coinvote or CoinMooner, then send /submit vote coinsniper.",
      rules: "Rules & payouts",
      r1: "Up to 12,500 ABO per wallet (all four quests).",
      r2: "1 Solana wallet per verified Telegram user, and 1 Telegram user per wallet.",
      r3: "Each X post link can be used only once.",
      r4: "X, game and vote proofs are reviewed by the ABO Team to filter bots.",
      r5: "Verified rewards are paid in one daily evening batch, max 50,000 ABO per day.",
      r6: "Only share your public wallet address. Never share a private key or seed phrase.",
      cta: "Claim on @ABOOfficialBot", season: "Season 1 Proof Points (XP)",
      playGame: "Play"
    },
    tr: {
      kicker: "Topluluk ödülleri", title: "$ABO Kazan — Topluluk Görevleri",
      sub: "Topluluk görevlerini tamamla ve gerçek $ABO\'yu Solana cüzdanına al. @ABOOfficialBot ile doğrulanır, her akşam ödenir.",
      pool: "Canlı Ödül Havuzu", target: "/ 1.000.000 $ABO", wallet: "Şeffaf Ödül Cüzdanı", solscan: "Solscan\'de gör",
      unavailable: "Alınamadı",
      q1: "Telegram kanalına katıl", q1d: "@ABOCommunity kanalına katıl, sonra /claim ile cüzdanını bağla. Otomatik kontrol edilir.",
      q2: "X\'te takip et ve paylaş", q2d: "@ABOCommunityy hesabını takip et, CA ile $ABO hakkında paylaşım yap, sonra /submit x <paylaşım linki> gönder.",
      q3: "Burn Runner oyna", q3d: "$ABO Burn Runner oyna, skorunu X\'te paylaş, sonra /submit game <paylaşım linki> gönder.",
      q4: "$ABO için oy ver", q4d: "CoinSniper, Coinvote veya CoinMooner\'da oy ver, sonra /submit vote coinsniper gönder.",
      rules: "Kurallar ve ödemeler",
      r1: "Cüzdan başına en fazla 12.500 ABO (dört görevin tamamı).",
      r2: "Doğrulanmış her Telegram kullanıcısına 1 Solana cüzdanı, her cüzdana 1 Telegram kullanıcısı.",
      r3: "Her X paylaşım linki yalnızca bir kez kullanılabilir.",
      r4: "Botları elemek için X, oyun ve oy kanıtları ABO Team tarafından incelenir.",
      r5: "Doğrulanan ödüller her akşam tek toplu ödemeyle gönderilir, günde en fazla 50.000 ABO.",
      r6: "Yalnızca herkese açık cüzdan adresini paylaş. Özel anahtarını veya kurtarma ifadeni asla paylaşma.",
      cta: "@ABOOfficialBot ile talep et", season: "Sezon 1 Proof Points (XP)",
      playGame: "Oyna"
    }
  };
  function rt(k) { return (RQ[lang()] && RQ[lang()][k]) || RQ.en[k] || k; }
  var rewards = { balance: null, failed: false };
  var REWARD_WALLET = "97BCg3ytT9KSJgrpjQjFFJHRVj5qWJXjGo7JnTkExZc8";

  function renderRewards() {
    var box = document.getElementById("rq-panel");
    if (!box) return;
    var locale = lang() === "tr" ? "tr-TR" : "en-US";
    var bal = rewards.balance === null ? (rewards.failed ? rt("unavailable") : "—") : rewards.balance.toLocaleString(locale, { maximumFractionDigits: 2 });
    var pct = rewards.balance === null ? 0 : Math.max(0, Math.min(100, (rewards.balance / 1000000) * 100));
    var quests = [
      ["1", "q1", "q1d", "2,500 ABO"], ["2", "q2", "q2d", "5,000 ABO"],
      ["3", "q3", "q3d", "2,500 ABO"], ["4", "q4", "q4d", "2,500 ABO"]
    ];
    var html = '<div class="rq-head"><p class="x-kicker">' + esc(rt("kicker")) + '</p><h2 class="rq-title">' + esc(rt("title")) + '</h2><p class="x-sub">' + esc(rt("sub")) + "</p></div>" +
      '<div class="rq-pool"><div class="rq-pool-row"><span class="rq-label"><span class="dot"></span>' + esc(rt("pool")) + '</span></div>' +
      '<p class="rq-balance">' + esc(bal) + " <small>" + esc(rt("target")) + "</small></p>" +
      '<div class="rq-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>' +
      '<p class="rq-wallet"><span>' + esc(rt("wallet")) + "</span><code>" + REWARD_WALLET + '</code><a href="https://solscan.io/account/' + REWARD_WALLET + '" target="_blank" rel="noopener noreferrer">' + esc(rt("solscan")) + "</a></p></div>" +
      '<div class="rq-list">' + quests.map(function (q) {
        var desc = esc(rt(q[2]));
        if (q[0] === "3") desc += ' <a href="' + SITE + '/game/" target="_blank" rel="noopener noreferrer">' + esc(rt("playGame")) + " →</a>";
        return '<div class="rq-item"><span class="rq-num" aria-hidden="true">' + q[0] + '</span><div class="rq-body"><b>' + esc(rt(q[1])) + "</b><p>" + desc + '</p></div><span class="rq-reward">' + q[3] + "</span></div>";
      }).join("") + "</div>" +
      '<div class="rq-rules"><b>' + esc(rt("rules")) + "</b><ul>" + ["r1", "r2", "r3", "r4", "r5", "r6"].map(function (k) { return "<li>" + esc(rt(k)) + "</li>"; }).join("") + "</ul></div>" +
      '<a class="btn btn-primary rq-cta" href="https://t.me/ABOOfficialBot?start=quests" target="_blank" rel="noopener noreferrer">' + esc(rt("cta")) + "</a>";
    box.innerHTML = html;
  }

  function buildRewards() {
    var tab = document.getElementById("tab-quests");
    if (!tab || document.getElementById("rq-panel")) return;
    var panel = document.createElement("article");
    panel.className = "glass rq-panel";
    panel.id = "rq-panel";
    var head = tab.querySelector(".page-head");
    if (head && head.nextSibling) tab.insertBefore(panel, head.nextSibling); else tab.appendChild(panel);
    var season = document.createElement("div");
    season.className = "section-head rq-season";
    season.innerHTML = '<h2 id="rq-season-title"></h2>';
    tab.insertBefore(season, panel.nextSibling);
    renderRewards();
    var st = document.getElementById("rq-season-title");
    if (st) st.textContent = rt("season");
  }

  function loadRewards() {
    return getJSON(API + "/api/rewards").then(function (d) {
      rewards.balance = num(d && d.poolBalance);
      rewards.failed = rewards.balance === null;
    }).catch(function () { rewards.failed = true; }).then(renderRewards);
  }

  /* ---------- boot ---------- */
  function refreshAll() { loadGrad(); loadChart(); loadRewards(); }
  function boot() {
    buildProof(); buildCommunity(); buildOverlay(); bindChart(); bindKit(); buildRewards(); applyI18n();
    new MutationObserver(applyI18n).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    refreshAll();
    setInterval(function () { if (!document.hidden && !gameOpen) refreshAll(); }, 60000);
    var rb = document.getElementById("refresh-btn");
    if (rb) rb.addEventListener("click", refreshAll);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshAll(); });
    window.__aboExtras = { chart: chart, grad: grad, refresh: refreshAll };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
