/* =========================================================
   Cleesyium Rates — Hyperliquid funding explorer
   ========================================================= */

const API = "https://api.hyperliquid.xyz/info";
const COINS = ["HYPE", "BTC", "ETH"];
const HOUR = 3600000;
const CTX_REFRESH_MS = 20000;
const DEMO_PRINT_MS = 4000;
const HISTORY_LIMIT = 168;
const useLiveFeed = new URLSearchParams(window.location.search).get("feed") === "live";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

// Sample funding history in percent per hour.
const SAMPLE = {
  HYPE: [.00103, .00108, .00105, .00116, .00112, .00103, .00108, .00110, .00124, .00135, .00140, .00131, .00135, .00124, .00119, .00113, .00119, .00125, .00133, .00130, .00122, .00118, .00124, .00125],
  BTC: [.00052, .00059, .00054, .00067, .00067, .00060, .00078, .00086, .00075, .00070, .00082, .00095, .00089, .00101, .00105, .00094, .00107, .00116, .00122, .00114, .00107, .00109, .00115, .00118],
  ETH: [.00104, .00099, .00118, .00107, .00110, .00095, .00091, .00081, .00088, .00078, .00071, .00061, .00064, .00056, .00065, .00070, .00059, .00064, .00076, .00071, .00085, .00078, .00088, .00082],
};

const DEMO_MARKETS = {
  HYPE: { mark: 32.7, oi: 410000000, spread: .00019 },
  BTC: { mark: 95480, oi: 2430000000, spread: .00021 },
  ETH: { mark: 3420, oi: 1320000000, spread: .00024 },
};

const state = {
  coin: "HYPE",
  range: 24,
  mode: useLiveFeed ? "connecting" : "demo", // demo | connecting | live | offline
  updatedAt: null,
  historyHour: null,
  nextDemoPrintAt: null,
  markets: {},
};

(function seedSample() {
  const base = Math.floor(Date.now() / HOUR) * HOUR;
  for (const coin of COINS) {
    const sample = SAMPLE[coin];
    const earlier = HISTORY_LIMIT - sample.length;
    const history = Array.from({ length: HISTORY_LIMIT }, (_, i) => ({
      t: base - (HISTORY_LIMIT - 1 - i) * HOUR,
      rate: i < earlier ? sample[i % sample.length] * (.94 + .06 * Math.cos(i / 12)) : sample[i - earlier],
    }));
    const { mark, oi } = DEMO_MARKETS[coin];
    const latest = history.at(-1).rate;
    const now = useLiveFeed ? latest : Math.round(latest * 100000 + 3) / 100000;
    state.markets[coin] = { history, now, mark: useLiveFeed ? null : mark, oi: useLiveFeed ? null : oi };
  }
})();

function advanceDemo() {
  for (const coin of COINS) {
    const market = state.markets[coin];
    const { mark, oi, spread } = DEMO_MARKETS[coin];
    const latest = market.history.at(-1);
    market.history.shift();
    market.history.push({ t: latest.t + HOUR, rate: market.now });

    const anchor = SAMPLE[coin].at(-1);
    const drift = (anchor - market.now) * .23;
    const change = Math.round((drift + (Math.random() * 2 - 1) * spread) * 100000);
    market.now = Math.round(market.now * 100000 + (change || 1)) / 100000;
    market.mark += (mark - market.mark) * .12 + mark * (Math.random() - .5) * .009;
    market.oi += (oi - market.oi) * .15 + oi * (Math.random() - .5) * .035;
  }
  renderAll();
  announcePrint();
}

/* ---------- Formatting ---------- */
const pct = (v, sign = true) => `${sign && v > 0 ? "+" : ""}${v.toFixed(5)}%`;
const annual = (v) => `${(v * 24 * 365).toFixed(2)}% annualised`;
const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const amountFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });
const price = (v) => (v == null ? "—" : `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 0 : v >= 10 ? 2 : 4 })}`);
const utcTime = (t) => new Date(t).toISOString().slice(11, 16);
const utcStamp = (t) => `${new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, ${utcTime(t)} UTC`;

function setText(el, text, flash = true) {
  if (!el || el.textContent === text) return;
  el.textContent = text;
  if (flash && (state.mode === "demo" || state.mode === "live") && !reducedMotion.matches) {
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }
}

const avg = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;

// Illustrative fixed quotes, built around the 24-hour average of settled prints.
function fixedQuote(coin, days) {
  const recent = state.markets[coin].history.slice(-24).map((p) => p.rate);
  const mean = avg(recent);
  const spread = Math.max(Math.abs(mean) * .08, .00003) * (1 + days / 30);
  return { pay: mean + spread, receive: mean - spread };
}

/* ---------- Live data ---------- */
async function info(body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function loadHistory() {
  const startTime = Date.now() - 7 * 24 * HOUR - HOUR / 2;
  const results = await Promise.all(COINS.map((coin) => info({ type: "fundingHistory", coin, startTime })));
  results.forEach((rows, i) => {
    const history = rows
      .map((row) => ({ t: Number(row.time), rate: Number(row.fundingRate) * 100 }))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.rate))
      .sort((a, b) => a.t - b.t)
      .slice(-HISTORY_LIMIT);
    if (history.length >= 2) state.markets[COINS[i]].history = history;
  });
  state.historyHour = Math.floor(Date.now() / HOUR);
}

async function loadContexts() {
  const [meta, contexts] = await info({ type: "metaAndAssetCtxs" });
  meta.universe.forEach((asset, i) => {
    const market = state.markets[asset.name];
    const ctx = contexts[i];
    if (!market || !ctx) return;
    const mark = Number(ctx.markPx);
    market.now = Number(ctx.funding) * 100;
    market.mark = Number.isFinite(mark) ? mark : null;
    market.oi = Number.isFinite(mark) ? Number(ctx.openInterest) * mark : null;
  });
  state.updatedAt = Date.now();
}

async function refresh(full) {
  const lastPrint = state.markets.HYPE.history.at(-1).t;
  const wasLive = state.mode === "live";
  try {
    await Promise.all([full ? loadHistory() : null, loadContexts()]);
    state.mode = "live";
  } catch (error) {
    if (state.mode !== "live") state.mode = "offline";
  }
  renderAll();
  if (wasLive && state.markets.HYPE.history.at(-1).t !== lastPrint) announcePrint();
}

// Lets decorative pieces (like the footer) react whenever a new hourly print settles.
function announcePrint() {
  document.dispatchEvent(new CustomEvent("funding:print"));
}

/* ---------- DOM ---------- */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const heroEl = $(".hero");
const graph = $("#market-chart");
const tooltip = $("#chart-tooltip");
const chartHours = $("#chart-hours");
const rateLabel = $("#selected-rate");
const boardCoin = $("#board-coin");
const cards = $$(".mcard");
const rangeButtons = $$(".chart-ranges button");
const strip = $("#strip");
const form = $("#quote-form");
const quoteNet = $("#quote-net");
const quoteDetail = $("#quote-detail");
const quoteMarket = $("#quote-market");

function renderStatus() {
  document.body.classList.toggle("is-live", state.mode === "live");
  document.body.classList.toggle("is-demo", state.mode === "demo");
  document.body.classList.toggle("is-offline", state.mode === "offline");
  let text = "Connecting to Hyperliquid…";
  if (state.mode === "demo") {
    text = `Simulated funding · Updates every ${DEMO_PRINT_MS / 1000}s`;
  } else if (state.mode === "live") {
    const seconds = Math.max(0, Math.round((Date.now() - state.updatedAt) / 1000));
    text = `Live · Hyperliquid · updated ${seconds < 5 ? "just now" : `${seconds}s ago`}`;
  } else if (state.mode === "offline") {
    text = "Sample data · live feed unavailable";
  }
  $$(".feed-status").forEach((el) => setText(el, text, false));
}

function renderTicker() {
  for (const coin of COINS) setText($(`[data-rate="${coin}"]`), pct(state.markets[coin].now));
}

function sparkPaths(values, w = 240, h = 70, pad = 8) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const pts = values.map((v, i) => [i * w / (values.length - 1), span ? pad + (1 - (v - min) / span) * (h - pad * 2) : h / 2]);
  const line = smoothPath(pts);
  return { line, area: `${line} L${w},${h} L0,${h} Z` };
}

function renderCards() {
  for (const card of cards) {
    const market = state.markets[card.dataset.market];
    setText($("[data-field=rate]", card), pct(market.now));
    setText($("[data-field=annual]", card), annual(market.now), false);
    setText($("[data-field=mark]", card), price(market.mark));
    setText($("[data-field=oi]", card), market.oi == null ? "—" : usdCompact.format(market.oi), false);
    const { line, area } = sparkPaths(market.history.slice(-24).map((p) => p.rate));
    $(".spark-line", card).setAttribute("d", line);
    $(".spark-area", card).setAttribute("d", area);
  }
}

function renderStrip() {
  const market = state.markets[state.coin];
  const settled = market.history.slice(-23);
  const nextHour = state.mode === "demo" ? settled.at(-1).t + HOUR : (Math.floor(Date.now() / HOUR) + 1) * HOUR;
  const cellsData = [...settled.map((p) => ({ ...p, pending: false })), { t: nextHour, rate: market.now, pending: true }];
  const maxAbs = Math.max(...cellsData.map((p) => Math.abs(p.rate))) || 1;
  if (strip.children.length !== cellsData.length) {
    strip.replaceChildren(...cellsData.map((_, i) => {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.setAttribute("role", "listitem");
      cell.tabIndex = 0;
      cell.style.setProperty("--bd", `${i * 35}ms`);
      cell.innerHTML = '<span class="cell-tip"></span><span class="bar"></span><small></small>';
      return cell;
    }));
  }
  cellsData.forEach((p, i) => {
    const cell = strip.children[i];
    const time = `${utcTime(p.t)} UTC${state.mode === "demo" ? " (simulated)" : ""}`;
    const label = p.pending ? `Predicted for ${time} · ${pct(p.rate)}` : `${time} · ${pct(p.rate)}`;
    cell.classList.toggle("pending", p.pending);
    cell.classList.toggle("neg", p.rate < 0);
    cell.style.setProperty("--h", (.08 + .92 * Math.abs(p.rate) / maxAbs).toFixed(3));
    cell.setAttribute("aria-label", label);
    cell.firstChild.textContent = label;
    cell.lastChild.textContent = p.pending ? "Now" : utcTime(p.t).slice(0, 2);
  });
  setText($("#clock-meta"), `${state.coin} · predicted ${pct(market.now)} / h`, false);
}

function renderQuote() {
  const { elements } = form;
  const amount = elements.notional.valueAsNumber;
  if (!elements.notional.validity.valid) {
    quoteNet.textContent = "—";
    quoteDetail.textContent = "Enter a notional from 1 to 1 billion USDC, with up to two decimal places.";
    return;
  }
  const coin = quoteMarket.value;
  const paysFixed = elements.side.value === "pay";
  const days = Number(elements.days.value);
  const floating = state.markets[coin].now;
  const quote = fixedQuote(coin, days);
  const fixed = paysFixed ? quote.pay : quote.receive;
  const difference = paysFixed ? floating - fixed : fixed - floating;
  const net = Math.round(amount * days * 24 * difference) / 100;
  const text = `${amountFormat.format(net)} USDC`;
  if (quoteNet.textContent !== text && !reducedMotion.matches && quoteNet.textContent !== "—") {
    quoteNet.animate([{ opacity: .2, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" });
  }
  quoteNet.textContent = text;
  quoteDetail.replaceChildren(`Fixed ${pct(fixed, false)} / h`, document.createElement("br"), `Floating ${pct(floating, false)} / h`);
}

function renderAll() {
  renderStatus();
  renderTicker();
  renderCards();
  updateChartLabels();
  drawMarket();
  renderStrip();
  renderQuote();
}

/* ---------- Countdown ---------- */
function tick() {
  const now = Date.now();
  if (state.mode === "demo" && now >= state.nextDemoPrintAt && document.visibilityState === "visible") {
    state.nextDemoPrintAt = now + DEMO_PRINT_MS;
    advanceDemo();
  }
  const nextPrint = state.mode === "demo" ? state.nextDemoPrintAt : (Math.floor(now / HOUR) + 1) * HOUR;
  const remaining = Math.max(0, Math.ceil((nextPrint - now) / 1000));
  const minutes = String(Math.floor(remaining / 60)).padStart(2, "0");
  const seconds = String(remaining % 60).padStart(2, "0");
  $$(".countdown").forEach((el) => { el.textContent = `${minutes}:${seconds}`; });
  if (state.mode === "live") renderStatus();
  // A new hour has settled: pull the fresh print once Hyperliquid has published it.
  if (state.mode === "live" && state.historyHour !== null && Math.floor(now / HOUR) !== state.historyHour && nextPrint - now < HOUR - 45000) {
    state.historyHour = Math.floor(now / HOUR);
    refresh(true);
  }
}

/* ---------- Navigation ---------- */
const menuButton = $(".menu-toggle");
const nav = $("#site-nav");
function setMenu(open) {
  nav.classList.toggle("open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}
menuButton.addEventListener("click", () => setMenu(menuButton.getAttribute("aria-expanded") !== "true"));
nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenu(false)));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav.classList.contains("open")) {
    setMenu(false);
    menuButton.focus();
  }
});

/* ---------- Chart ---------- */
let inspectedPoint = null;
let drawProgress = 1;
let drawAnimation = null;
const plotLeft = 80;
const plotRightPadding = 6;

const chartData = () => state.markets[state.coin].history.slice(-state.range);

function pointLabel(data, index) {
  if (index === data.length - 1) return "Latest";
  const hours = Math.round((data.at(-1).t - data[index].t) / HOUR);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

function updateChartLabels() {
  const data = chartData();
  setText(rateLabel, pct(data.at(-1).rate));
  boardCoin.textContent = state.coin;
  graph.setAttribute("aria-label", `${state.coin} funding history, last ${data.length} hourly prints`);
  graph.setAttribute("aria-valuemax", String(data.length - 1));
  const last = data.length - 1;
  chartHours.replaceChildren(...[0, Math.round(last / 2), last].map((index) => {
    const tickEl = document.createElement("span");
    tickEl.style.left = `${100 * index / last}%`;
    tickEl.textContent = pointLabel(data, index);
    return tickEl;
  }));
}

function drawMarket() {
  const data = chartData();
  const n = data.length;
  const values = data.map((p) => p.rate);
  const fixed = fixedQuote(state.coin, 7).pay;
  const index = Math.min(inspectedPoint ?? n - 1, n - 1);
  const label = `${utcStamp(data[index].t)}${state.mode === "demo" ? " (simulated)" : ""} · ${pct(data[index].rate)}`;
  graph.setAttribute("aria-valuenow", String(index));
  graph.setAttribute("aria-valuetext", `${label} per hour. Illustrative seven-day fixed rate ${pct(fixed, false)} per hour.`);
  tooltip.hidden = inspectedPoint === null;

  const width = graph.clientWidth;
  const height = graph.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  const pw = Math.round(width * scale);
  const ph = Math.round(height * scale);
  if (graph.width !== pw) graph.width = pw;
  if (graph.height !== ph) graph.height = ph;
  const ctx = graph.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const left = plotLeft;
  const top = 10;
  const right = width - plotRightPadding;
  const bottom = height - 8;
  let min = Math.min(...values, fixed);
  let max = Math.max(...values, fixed);
  const pad = (max - min) * .18 || .0002;
  min -= pad;
  max += pad;
  const x = (i) => left + i * (right - left) / Math.max(1, n - 1);
  const y = (v) => bottom - (v - min) * (bottom - top) / (max - min);

  ctx.font = "500 11px 'IBM Plex Mono', monospace";
  ctx.textBaseline = "middle";
  const decimals = max - min < .0003 ? 6 : 5;
  for (let row = 0; row <= 3; row++) {
    const value = max - row * (max - min) / 3;
    ctx.beginPath();
    ctx.strokeStyle = "#b9c2ea2e";
    ctx.lineWidth = 1;
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
    ctx.fillStyle = "#dde3f17a";
    ctx.fillText(`${value.toFixed(decimals)}%`, 0, y(value));
  }
  if (min < 0 && max > 0) {
    ctx.beginPath();
    ctx.strokeStyle = "#dde3f155";
    ctx.moveTo(left, y(0));
    ctx.lineTo(right, y(0));
    ctx.stroke();
  }

  const trace = new Path2D();
  trace.moveTo(x(0), y(values[0]));
  values.forEach((v, i) => { if (i) trace.lineTo(x(i), y(v)); });
  const area = new Path2D(trace);
  area.lineTo(right, bottom);
  area.lineTo(left, bottom);
  area.closePath();
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, "#dde3f140");
  gradient.addColorStop(1, "#dde3f100");

  ctx.save();
  if (drawProgress < 1) {
    ctx.beginPath();
    ctx.rect(0, 0, left + (right - left) * drawProgress, height);
    ctx.clip();
  }
  ctx.fillStyle = gradient;
  ctx.fill(area);
  ctx.strokeStyle = "#dde3f1";
  ctx.lineWidth = n > 60 ? 1.6 : 2.4;
  ctx.lineJoin = "round";
  ctx.stroke(trace);
  ctx.restore();

  ctx.beginPath();
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = "#8a94e6";
  ctx.lineWidth = 1.6;
  ctx.moveTo(left, y(fixed));
  ctx.lineTo(right, y(fixed));
  ctx.stroke();
  ctx.setLineDash([]);

  if (drawProgress < 1) return;
  const px = x(index);
  const py = y(values[index]);
  if (inspectedPoint !== null) {
    ctx.beginPath();
    ctx.strokeStyle = "#dde3f166";
    ctx.lineWidth = 1;
    ctx.moveTo(px, top);
    ctx.lineTo(px, bottom);
    ctx.stroke();
    if (tooltip.textContent !== label) tooltip.textContent = label;
    const tw = tooltip.offsetWidth;
    tooltip.style.left = `${Math.max(0, Math.min(width - tw, px - tw / 2))}px`;
    tooltip.style.top = py < 50 ? `${py + 12}px` : "4px";
  }
  ctx.beginPath();
  ctx.arc(px, py, inspectedPoint === null ? 4 : 5.5, 0, Math.PI * 2);
  ctx.fillStyle = "#dde3f1";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1b25a6";
  ctx.stroke();
}

function playChartDraw(duration) {
  if (drawAnimation) cancelAnimationFrame(drawAnimation);
  if (reducedMotion.matches) {
    drawProgress = 1;
    drawMarket();
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    drawProgress = 1 - Math.pow(1 - t, 3);
    drawMarket();
    drawAnimation = t < 1 ? requestAnimationFrame(step) : null;
  };
  drawProgress = 0;
  drawAnimation = requestAnimationFrame(step);
}

function inspectPoint(index) {
  const n = chartData().length;
  const bounded = index === null ? null : Math.max(0, Math.min(n - 1, index));
  if (bounded === inspectedPoint) return;
  inspectedPoint = bounded;
  drawMarket();
}
function inspectPointer(event) {
  const bounds = graph.getBoundingClientRect();
  const plotWidth = bounds.width - plotLeft - plotRightPadding;
  if (plotWidth > 0) inspectPoint(Math.round((event.clientX - bounds.left - plotLeft) * (chartData().length - 1) / plotWidth));
}
graph.addEventListener("pointerdown", inspectPointer);
graph.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") inspectPointer(e); });
graph.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") inspectPoint(null); });
graph.addEventListener("pointercancel", () => inspectPoint(null));
graph.addEventListener("focus", () => inspectPoint(inspectedPoint ?? chartData().length - 1));
graph.addEventListener("blur", () => inspectPoint(null));
graph.addEventListener("keydown", (event) => {
  const n = chartData().length;
  const current = inspectedPoint ?? n - 1;
  const targets = { Home: 0, End: n - 1, ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1 };
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  inspectPoint(targets[event.key]);
});

function selectCoin(coin, animate = true) {
  if (coin !== state.coin) {
    state.coin = coin;
    inspectedPoint = null;
    cards.forEach((card) => card.setAttribute("aria-pressed", String(card.dataset.market === coin)));
    updateChartLabels();
    renderStrip();
    if (animate) playChartDraw(700); else drawMarket();
  }
  quoteMarket.value = coin;
  renderQuote();
}
cards.forEach((card) => card.addEventListener("click", () => selectCoin(card.dataset.market)));
$$(".ticker-asset").forEach((link) => link.addEventListener("click", () => selectCoin(link.dataset.market)));
for (const button of rangeButtons) {
  button.addEventListener("click", () => {
    const next = Number(button.dataset.range);
    if (next === state.range) return;
    state.range = next;
    inspectedPoint = null;
    rangeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    updateChartLabels();
    playChartDraw(700);
  });
}
form.addEventListener("submit", (e) => e.preventDefault());
form.addEventListener("input", renderQuote);
new ResizeObserver(() => drawMarket()).observe(graph);

/* ---------- Shared path helper ---------- */
function smoothPath(points) {
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/* ---------- Fixed vs floating diagram ---------- */
(function buildDiagram() {
  const diagram = $("#diagram");
  if (!diagram) return;
  const points = [];
  for (let px = 0; px <= 1600; px += 40) points.push([px, 200 + 105 * Math.sin(px * .0052 + .5) + 38 * Math.sin(px * .017 + 1.2)]);
  const floating = smoothPath(points);
  $(".floating-line", diagram).setAttribute("d", floating);
  $$(".gap", diagram).forEach((p) => p.setAttribute("d", `${floating} L1600,200 L0,200 Z`));
})();

/* ---------- Live halftone bust ---------- */
(function halftone() {
  const canvas = $("canvas.field", heroEl);
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const img = new Image();
  img.src = "./classical-bust-halftone.jpg";

  let w = 0, h = 0, dpr = 1, cell = 8, cols = 0, rows = 0, levels = null;
  let running = false, visible = true, frame = null;
  const pointer = { x: -9999, y: -9999, sx: -9999, sy: -9999, active: false, strength: 0 };

  function measure() {
    const rect = canvas.getBoundingClientRect();
    w = rect.width;
    h = rect.height;
    if (!w || !h) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const mobile = w < 720;
    cell = mobile ? 6 : w > 1600 ? 9 : 8;
    cols = Math.ceil(w / cell) + 1;
    rows = Math.ceil(h / cell) + 1;
    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const o = off.getContext("2d", { willReadFrequently: true });
    // Cover-fit the bust: right-weighted on desktop, top band on mobile.
    const areaH = mobile ? rows * .58 : rows;
    const s = Math.max(cols / img.width, areaH / img.height);
    const dw = img.width * s;
    const dh = img.height * s;
    o.drawImage(img, (cols - dw) * (mobile ? .74 : .62), (areaH - dh) * (mobile ? .1 : .5), dw, dh);
    let data;
    try {
      data = o.getImageData(0, 0, cols, rows).data;
    } catch {
      return false; // tainted canvas (e.g. file://): keep the static image
    }
    levels = new Float32Array(cols * rows);
    for (let i = 0; i < levels.length; i++) {
      const lum = (.2126 * data[i * 4] + .7152 * data[i * 4 + 1] + .0722 * data[i * 4 + 2]) / 255;
      levels[i] = Math.min(1, Math.max(0, (lum - .2) / .62));
    }
    return true;
  }

  function draw(time) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const still = reducedMotion.matches;
    const t = still ? 0 : time / 1000;
    pointer.sx += (pointer.x - pointer.sx) * .14;
    pointer.sy += (pointer.y - pointer.sy) * .14;
    pointer.strength += ((pointer.active ? 1 : 0) - pointer.strength) * .06;
    const dissolve = Math.min(1, Math.max(0, window.scrollY / (h * .9)));
    const R = cell * .6;
    const sigma = 2 * 150 * 150;
    ctx.fillStyle = "#dde3f1";
    ctx.beginPath();
    for (let row = 0; row < rows; row++) {
      const py = row * cell;
      const shift = row % 2 ? cell / 2 : 0;
      for (let col = 0; col < cols; col++) {
        const v = levels[row * cols + col];
        const px = col * cell + shift;
        let glow = 0;
        let dx = 0, dy = 0;
        if (pointer.strength > .01) {
          dx = px - pointer.sx;
          dy = py - pointer.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 360000) glow = Math.exp(-d2 / sigma) * pointer.strength;
        }
        if (v < .03 && glow < .05) continue;
        const wave = still ? 0 : .13 * Math.sin(t * 1.2 + px * .011 - py * .007);
        // Dots dissolve from the darker tones first as the page scrolls.
        const fade = Math.min(1, Math.max(0, (v - dissolve * .85) * 2.2 + .25 * (1 - dissolve)));
        const r = (v * (1 + wave) * fade + glow * (.22 + .5 * v)) * R;
        if (r < .4) continue;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        const ox = glow ? (dx / dist) * glow * 9 : 0;
        const oy = glow ? (dy / dist) * glow * 9 : 0;
        ctx.moveTo(px + ox + r, py + oy);
        ctx.arc(px + ox, py + oy, r, 0, 6.2832);
      }
    }
    ctx.fill();
  }

  function loop(time) {
    frame = null;
    draw(time);
    if (running && visible && !reducedMotion.matches) frame = requestAnimationFrame(loop);
  }
  function start() {
    if (frame === null) frame = requestAnimationFrame(loop);
  }

  img.decode().then(() => {
    if (!measure()) return;
    running = true;
    heroEl.classList.add("has-field");
    start();
  }).catch(() => {});

  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    if (visible && running) start();
  }).observe(heroEl);

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (running && measure()) start(); }, 150);
  });
  window.addEventListener("scroll", () => { if (running && reducedMotion.matches) start(); }, { passive: true });
  reducedMotion.addEventListener("change", () => running && start());

  heroEl.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    if (!pointer.active) { pointer.sx = pointer.x; pointer.sy = pointer.y; }
    pointer.active = true;
  });
  heroEl.addEventListener("pointerleave", () => { pointer.active = false; });
})();

/* ---------- Text splitting & reveals ---------- */
for (const heading of $$("[data-split]")) {
  const inner = document.createElement("span");
  inner.append(...heading.childNodes);
  const mask = document.createElement("span");
  mask.className = "ln";
  mask.append(inner);
  heading.append(mask);
}
for (const group of $$("[data-stagger]")) {
  [...group.querySelectorAll(":scope > [data-reveal]")].forEach((child, i) => {
    if (!child.style.getPropertyValue("--d")) child.style.setProperty("--d", `${i * 120}ms`);
  });
}
// Reveals are checked by position on every scroll frame, so nothing can stay hidden.
let pendingReveals = $$("[data-reveal], [data-split]").filter((el) => !heroEl.contains(el));
let chartPending = !reducedMotion.matches;
if (chartPending) drawProgress = 0;

function checkReveals(vh) {
  if (pendingReveals.length) {
    pendingReveals = pendingReveals.filter((el) => {
      const rect = el.getBoundingClientRect();
      const inView = rect.top < vh * .9 && rect.bottom > 0;
      const passed = rect.bottom <= 0;
      if (inView || passed || reducedMotion.matches) el.classList.add("is-in");
      return !(inView || passed || reducedMotion.matches);
    });
  }
  if (chartPending) {
    const rect = graph.getBoundingClientRect();
    if (rect.top < vh * .8 && rect.bottom > 0) {
      chartPending = false;
      setTimeout(() => playChartDraw(1600), 300);
    } else if (rect.bottom <= 0) {
      chartPending = false;
      drawProgress = 1;
      drawMarket();
    }
  }
}
requestAnimationFrame(() => requestAnimationFrame(() => heroEl.classList.add("is-in")));

/* ---------- Footer: print tape, settlement pulse, halftone wordmark ---------- */
const footerFx = (function createFooterFx() {
  const footerEl = $(".footer");
  const tape = $("#tape");
  const pulseText = $("#footer-pulse");
  const clock = $("#utc-clock");
  const toTop = $(".to-top");
  const stage = $(".mark-stage");
  const canvas = $("#mark-canvas");
  const ctx = canvas.getContext("2d");
  const still = () => reducedMotion.matches;

  let visible = false;
  let frame = null;
  let lastTime = 0;

  /* Tape of recent prints: drifts left, speeds up with scrolling, stops on hover. */
  let tapeX = 0;
  let tapeSpeed = 40;
  let tapeHalf = 0;
  let tapeHover = false;
  let scrollBoost = 0;
  let lastScrollY = window.scrollY;

  function buildTape(fresh = false) {
    const simulated = state.mode === "demo" ? " sim" : "";
    let html = "";
    for (let back = 0; back < 8; back++) {
      for (const coin of COINS) {
        const history = state.markets[coin].history;
        const print = history[history.length - 1 - back];
        const prev = history[history.length - 2 - back];
        if (!print || !prev) continue;
        const up = print.rate >= prev.rate;
        html += `<span class="tape-item${fresh && back === 0 ? " fresh" : ""}"><b>${coin}</b><span>${utcTime(print.t)}${simulated}</span><strong>${pct(print.rate)}</strong><i class="${up ? "up" : "down"}">${up ? "▲" : "▼"}</i></span>`;
      }
    }
    tape.innerHTML = html + html;
    tapeHalf = tape.scrollWidth / 2;
    if (tapeHalf) tapeX %= tapeHalf;
  }
  tape.parentElement.addEventListener("pointerenter", () => { tapeHover = true; });
  tape.parentElement.addEventListener("pointerleave", () => { tapeHover = false; });

  function stepTape(dt) {
    scrollBoost *= Math.pow(.9, dt * 60);
    const target = tapeHover ? 0 : 42 + scrollBoost;
    tapeSpeed += (target - tapeSpeed) * Math.min(1, dt * 5);
    tapeX -= tapeSpeed * dt;
    if (tapeHalf && -tapeX >= tapeHalf) tapeX += tapeHalf;
    tape.style.transform = `translate3d(${tapeX.toFixed(1)}px, 0, 0)`;
  }

  /* Settlement announcement. */
  function announce() {
    const parts = COINS.map((coin) => `<b>${coin}</b> settled ${pct(state.markets[coin].history.at(-1).rate)}`);
    pulseText.innerHTML = parts.join(" · ");
    pulseText.classList.remove("flash");
    footerEl.classList.remove("printing");
    void pulseText.offsetWidth;
    if (!still()) {
      pulseText.classList.add("flash");
      footerEl.classList.add("printing");
    }
  }

  /* Halftone wordmark made of particles that spring back to their letters. */
  let w = 0;
  let h = 0;
  let dpr = 1;
  let count = 0;
  let hx, hy, px, py, vx, vy, base;
  const pointer = { x: -9999, y: -9999, active: false };
  const pulses = [];

  function measure() {
    w = stage.clientWidth;
    h = stage.clientHeight;
    if (!w || !h) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const text = document.createElement("canvas");
    text.width = Math.round(w);
    text.height = Math.round(h);
    const t = text.getContext("2d");
    let size = h * 1.08;
    t.font = `700 ${size}px "Space Grotesk", Inter, sans-serif`;
    if ("letterSpacing" in t) t.letterSpacing = `${-size * .055}px`;
    const fit = Math.min(1, (w * .97) / t.measureText("Cleesyium").width);
    size *= fit;
    t.font = `700 ${size}px "Space Grotesk", Inter, sans-serif`;
    if ("letterSpacing" in t) t.letterSpacing = `${-size * .055}px`;
    t.textAlign = "center";
    t.textBaseline = "middle";
    t.fillStyle = "#fff";
    t.fillText("Cleesyium", w / 2, h * .53);

    const cell = w < 720 ? 5 : w > 1500 ? 8 : 7;
    const cols = Math.ceil(w / cell);
    const rows = Math.ceil(h / cell);
    const grid = document.createElement("canvas");
    grid.width = cols;
    grid.height = rows;
    const g = grid.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    g.drawImage(text, 0, 0, cols, rows);
    const alpha = g.getImageData(0, 0, cols, rows).data;

    const homes = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = alpha[(row * cols + col) * 4 + 3] / 255;
        if (a < .08) continue;
        homes.push(col * cell + cell / 2 + (row % 2 ? cell / 2 : 0), row * cell + cell / 2, Math.sqrt(a) * cell * .52);
      }
    }
    count = homes.length / 3;
    hx = new Float32Array(count);
    hy = new Float32Array(count);
    px = new Float32Array(count);
    py = new Float32Array(count);
    vx = new Float32Array(count);
    vy = new Float32Array(count);
    base = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      hx[i] = px[i] = homes[i * 3];
      hy[i] = py[i] = homes[i * 3 + 1];
      base[i] = homes[i * 3 + 2];
    }
    footerEl.classList.add("has-mark");
    return true;
  }

  function drawMark(time, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const s = time / 1000;
    const f = Math.min(3, dt * 60);
    const reach = Math.max(90, w * .085);
    const reach2 = reach * reach;
    const damp = Math.pow(.84, f);
    const ringSpeed = w * .75;
    const active = pulses.filter((p) => (time - p.start) / 1000 * ringSpeed < w * 1.4);
    pulses.length = 0;
    pulses.push(...active);

    const cool = new Path2D();
    const hot = new Path2D();
    for (let i = 0; i < count; i++) {
      let x = px[i];
      let y = py[i];
      let ax = (hx[i] - x) * .05;
      let ay = (hy[i] - y) * .05;
      let heat = 0;
      if (pointer.active) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < reach2) {
          const d = Math.sqrt(d2) || 1;
          const near = 1 - d / reach;
          ax += (dx / d) * near * near * 7;
          ay += (dy / d) * near * near * 7;
          heat = near;
        }
      }
      vx[i] = (vx[i] + ax * f) * damp;
      vy[i] = (vy[i] + ay * f) * damp;
      x = px[i] += vx[i] * f;
      y = py[i] += vy[i] * f;

      for (const p of pulses) {
        const ring = (time - p.start) / 1000 * ringSpeed;
        const dist = Math.hypot(hx[i] - p.x, hy[i] - p.y);
        const band = (dist - ring) / 46;
        heat = Math.max(heat, Math.exp(-band * band));
      }
      const wave = 1 + .16 * Math.sin(s * 2.4 + hx[i] * .02 + hy[i] * .012);
      const speed = Math.abs(vx[i]) + Math.abs(vy[i]);
      const r = base[i] * wave * (1 + heat * .85) * Math.max(.55, 1 - speed * .03);
      const path = heat > .3 || speed > 2 ? hot : cool;
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, 6.2832);
    }
    ctx.fillStyle = "#aab4ec";
    ctx.fill(cool);
    ctx.fillStyle = "#ffffff";
    ctx.fill(hot);
  }

  function drawStatic() {
    if (!count) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#aab4ec";
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      ctx.moveTo(hx[i] + base[i], hy[i]);
      ctx.arc(hx[i], hy[i], base[i], 0, 6.2832);
    }
    ctx.fill();
  }

  function loop(time) {
    frame = null;
    const dt = lastTime ? Math.min(.05, (time - lastTime) / 1000) : 1 / 60;
    lastTime = time;
    stepTape(dt);
    if (count) drawMark(time, dt);
    if (visible && !still()) frame = requestAnimationFrame(loop);
    else lastTime = 0;
  }
  function start() {
    if (still()) { drawStatic(); return; }
    if (frame === null && visible) frame = requestAnimationFrame(loop);
  }

  function scatter(x, y) {
    if (still()) return;
    for (let i = 0; i < count; i++) {
      const dx = px[i] - x;
      const dy = py[i] - y;
      const d = Math.hypot(dx, dy) || 1;
      const kick = (16 + Math.random() * 16) * Math.exp(-d / (w * .4)) + Math.random() * 3;
      vx[i] += (dx / d) * kick;
      vy[i] += (dy / d) * kick - Math.random() * 5;
    }
    pulses.push({ x, y, start: performance.now() });
    start();
  }

  const local = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  canvas.addEventListener("pointermove", (event) => {
    [pointer.x, pointer.y] = local(event);
    pointer.active = true;
  });
  canvas.addEventListener("pointerleave", () => { pointer.active = false; });
  canvas.addEventListener("pointerdown", (event) => scatter(...local(event)));

  document.addEventListener("funding:print", () => {
    buildTape(true);
    announce();
    if (count && !still()) pulses.push({ x: 0, y: h / 2, start: performance.now() });
  });

  const fontReady = document.fonts?.load ? document.fonts.load('700 100px "Space Grotesk"').catch(() => {}) : Promise.resolve();
  fontReady.then(() => {
    measure();
    if (still()) drawStatic(); else start();
  });
  let resizeTimer;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!measure()) return;
      buildTape();
      if (still()) drawStatic(); else start();
    }, 150);
  }).observe(stage);

  const tickClock = () => { clock.textContent = new Date().toISOString().slice(11, 19); };
  tickClock();
  setInterval(tickClock, 1000);
  buildTape();

  return {
    onScroll(vh, sy) {
      const rect = footerEl.getBoundingClientRect();
      visible = rect.top < vh && rect.bottom > 0;
      scrollBoost = Math.min(700, scrollBoost + Math.abs(sy - lastScrollY) * 2.5);
      lastScrollY = sy;
      const max = document.documentElement.scrollHeight - vh;
      toTop.style.setProperty("--progress", max > 0 ? Math.min(1, sy / max).toFixed(3) : "0");
      if (visible) start();
    },
  };
})();

/* ---------- Scroll parallax ---------- */
const header = $(".header");
const heroCopy = $(".hero-copy");
const footer = $(".footer");
const diagramSvg = $("#diagram");
const speedItems = $$("[data-speed]").map((el) => ({
  el,
  speed: Number(el.dataset.speed),
  inHero: heroEl.contains(el),
  inFooter: footer.contains(el),
}));
let scrollFrame = null;

function updateScroll() {
  scrollFrame = null;
  const vh = window.innerHeight;
  const sy = window.scrollY;
  header.classList.toggle("scrolled", sy > 40);
  checkReveals(vh);
  footerFx.onScroll(vh, sy);
  if (reducedMotion.matches) {
    diagramSvg?.style.setProperty("--draw-rest", "0%");
    return;
  }
  const heroVisible = heroEl.getBoundingClientRect().bottom > 0;
  for (const item of speedItems) {
    let offset;
    if (item.inHero) {
      if (!heroVisible) continue;
      offset = sy * item.speed;
    } else if (item.inFooter) {
      offset = Math.max(0, footer.getBoundingClientRect().bottom - vh) * -item.speed;
    } else {
      const host = item.el.parentElement.getBoundingClientRect();
      if (host.bottom < -vh || host.top > vh * 2) continue;
      offset = (vh / 2 - (host.top + host.height / 2)) * item.speed;
    }
    item.el.style.setProperty("--py", `${offset.toFixed(1)}px`);
  }
  if (heroVisible) heroCopy.style.opacity = String(Math.max(0, 1 - sy / (vh * .8)));
  if (diagramSvg) {
    const box = diagramSvg.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, (vh * .92 - box.top) / (box.height + vh * .45)));
    diagramSvg.style.setProperty("--draw-rest", `${((1 - progress) * 100).toFixed(2)}%`);
  }
}
function scheduleScroll() {
  if (scrollFrame === null) scrollFrame = requestAnimationFrame(updateScroll);
}
window.addEventListener("scroll", scheduleScroll, { passive: true });
window.addEventListener("resize", scheduleScroll);
window.addEventListener("load", scheduleScroll);
reducedMotion.addEventListener("change", () => {
  speedItems.forEach(({ el }) => el.style.removeProperty("--py"));
  heroCopy.style.removeProperty("opacity");
  scheduleScroll();
});

/* ---------- Boot ---------- */
state.nextDemoPrintAt = Date.now() + DEMO_PRINT_MS;
renderAll();
updateScroll();
tick();
setInterval(tick, 1000);

if (useLiveFeed) {
  refresh(true);
  setInterval(() => {
    if (document.visibilityState === "visible" && state.mode !== "connecting") refresh(state.mode !== "live");
  }, CTX_REFRESH_MS);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (!useLiveFeed) tick();
  else if (state.updatedAt && Date.now() - state.updatedAt > CTX_REFRESH_MS) refresh(false);
});
