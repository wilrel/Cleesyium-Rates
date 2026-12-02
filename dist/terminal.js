(() => {
  "use strict";

  const { coins, hour, pollInterval, pct, mean, createFeed, positions, nextHour } = CleesyiumFunding;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const plotLeft = 72;
  const plotRight = 7;
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const quantity = new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 });
  const timestamp = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const money = (value) => value == null ? "—" : dollars.format(value);
  const usdc = (value) => value == null ? "—" : signed.format(value) + " USDC";
  const feed = createFeed(updateMarket);

  const marketButtons = $$("[data-coin]");
  const rangeButtons = $$("[data-range]");
  const ticker = Object.fromEntries(coins.map((coin) => [coin, $("[data-ticker=" + coin + "]")]));
  const chart = $("#funding-chart");
  const tooltip = $("#chart-tip");
  const curveDays = $("#curve-days");
  const curvePlot = $("#curve-plot");
  const railLinks = $$(".rail nav a[href^='#']");
  const positionSummary = $("#position-summary");
  const positionsEmpty = $("#positions-empty");
  const positionsTable = $("#positions-table");
  const positionRows = $("#position-rows");
  const positionMessage = $("#position-message");
  const positionConnect = $("#position-connect");
  const impactMarket = $("#impact-market");
  const impactSize = $("#impact-size");
  const impactResult = $("#impact-result");
  const impactLive = $("#impact-live");
  const impactCurrency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "always", maximumFractionDigits: 2 });

  let coin = "HYPE";
  let range = 24;
  let prints = [];
  let rates = [];
  let weeklyRate = null;
  let inspected = null;
  let address = null;
  let positionRequest = null;
  let lastPositions = null;

  function trailing(days) {
    const history = feed.markets[coin].history;
    const end = history.at(-1)?.t;
    return history.filter(({ t }) => t > end - days * 24 * hour).map(({ rate }) => rate);
  }
  function setTone(element, value) {
    element.dataset.tone = value > 0 ? "gain" : value < 0 ? "loss" : "flat";
  }

  function estimateFunding(notional, size, rate) {
    if (notional == null || size == null || rate == null || !Number.isFinite(notional) || !Number.isFinite(size) || !Number.isFinite(rate)) return null;
    return -Math.sign(size) * Math.abs(notional) * rate / 100;
  }

  function updateImpact() {
    const impactCoin = impactMarket.value;
    const market = feed.markets[impactCoin];
    const rate = market?.now;
    const side = document.querySelector('input[name="impact-side"]:checked')?.value;
    const size = Number(impactSize.value);
    const signedSize = side === "short" ? -size : size;
    const result = Number.isFinite(size) && size > 0 ? estimateFunding(size, signedSize, rate) : null;
    impactLive.textContent = rate == null ? "Rate unavailable" : `${impactCoin} · ${pct(rate)} / h`;
    impactLive.dataset.mode = feed.mode;
    impactResult.textContent = result == null || !Number.isFinite(size) || size <= 0 ? "—" : result === 0 ? "No estimated payment" : `${result > 0 ? "Receive" : "Pay"} ${impactCurrency.format(Math.abs(result))}`;
    impactResult.dataset.tone = result > 0 ? "gain" : result < 0 ? "loss" : "flat";
  }

  function renderFooterTape() {
    const tape = $("#tape");
    const signature = coins.map((asset) => feed.markets[asset].history.slice(-8).map(({ t, rate }) => `${t}:${rate}`).join(",")).join("|");
    if (tape.dataset.signature === signature) return;
    const entries = [];
    for (const asset of coins) {
      const history = feed.markets[asset].history.slice(-8).reverse();
      history.forEach((print, index) => {
        const previous = history[index + 1];
        const up = !previous || print.rate >= previous.rate;
        const item = document.createElement("span");
        item.className = "tape-item" + (index === 0 ? " fresh" : "");
        const time = document.createElement("span");
        time.textContent = timestamp.format(print.t) + " UTC";
        const name = document.createElement("b");
        name.textContent = asset;
        const value = document.createElement("strong");
        value.textContent = pct(print.rate);
        const trend = document.createElement("i");
        trend.className = up ? "up" : "down";
        trend.setAttribute("aria-hidden", "true");
        trend.textContent = up ? "▲" : "▼";
        item.append(name, time, value, trend);
        entries.push(item);
      });
    }
    if (!entries.length) return;
    tape.classList.add("terminal-tape-track");
    tape.dataset.signature = signature;
    tape.replaceChildren(...entries, ...entries.map((item) => item.cloneNode(true)));
  }

  function pointLabel(index) {
    const hours = Math.round((prints.at(-1).t - prints[index].t) / hour);
    return hours ? `${hours}h ago` : "Latest";
  }

  function drawChart() {
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    if (!width || !height) return;
    const scale = window.devicePixelRatio || 1;
    const scaledWidth = Math.round(width * scale);
    const scaledHeight = Math.round(height * scale);
    if (chart.width !== scaledWidth) chart.width = scaledWidth;
    if (chart.height !== scaledHeight) chart.height = scaledHeight;
    const ctx = chart.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    tooltip.hidden = inspected === null || !rates.length;
    if (!rates.length) return;

    const left = plotLeft;
    const right = width - plotRight;
    const top = 13;
    const bottom = height - 11;
    const low = Math.min(...rates, weeklyRate) - .000035;
    const high = Math.max(...rates, weeklyRate) + .000035;
    const xFor = (index) => left + index * (right - left) / Math.max(1, rates.length - 1);
    const yFor = (rate) => bottom - (rate - low) / (high - low) * (bottom - top);

    ctx.font = "11px monospace";
    ctx.textBaseline = "middle";
    for (let row = 0; row < 5; row++) {
      const rate = high - (high - low) * row / 4;
      const y = yFor(rate);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.strokeStyle = "#7180bb3e";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#abb6db";
      ctx.fillText(pct(rate, false), 0, y);
    }

    const line = new Path2D();
    line.moveTo(left, yFor(rates[0]));
    for (let index = 1; index < rates.length; index++) line.lineTo(xFor(index), yFor(rates[index]));
    const fill = new Path2D(line);
    fill.lineTo(right, bottom);
    fill.lineTo(left, bottom);
    fill.closePath();
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, "#7998ff66");
    gradient.addColorStop(1, "#7998ff04");
    ctx.fillStyle = gradient;
    ctx.fill(fill);
    ctx.strokeStyle = "#a6b8ff";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.stroke(line);

    const averageY = yFor(weeklyRate);
    ctx.beginPath();
    ctx.setLineDash([5, 4]);
    ctx.moveTo(left, averageY);
    ctx.lineTo(right, averageY);
    ctx.strokeStyle = "#a0f5d7";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    const index = Math.min(inspected ?? rates.length - 1, rates.length - 1);
    const x = xFor(index);
    const y = yFor(rates[index]);
    const label = `${timestamp.format(prints[index].t)} UTC · ${pct(rates[index])}`;
    chart.setAttribute("aria-valuenow", String(index));
    chart.setAttribute("aria-valuetext", label + " per hour");
    tooltip.hidden = inspected === null;
    if (inspected !== null) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.strokeStyle = "#b6c5ff80";
      ctx.stroke();
      tooltip.textContent = label;
      tooltip.style.left = `${Math.max(0, Math.min(width - tooltip.offsetWidth, x - tooltip.offsetWidth / 2))}px`;
      tooltip.style.top = y < 48 ? `${y + 10}px` : "4px";
    }

    ctx.beginPath();
    ctx.arc(x, y, inspected === null ? 3 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#e5ebff";
    ctx.fill();
  }

  function updateMarket() {
    const market = feed.markets[coin];
    prints = market.history.slice(-range);
    rates = prints.map(({ rate }) => rate);
    weeklyRate = mean(trailing(7));
    for (const asset of coins) {
      const rate = feed.markets[asset].now;
      ticker[asset].textContent = pct(rate);
      setTone(ticker[asset], rate);
    }
    const labels = {
      connecting: "Connecting to Hyperliquid…",
      live: feed.historyIssue ? "Live · Hyperliquid · history delayed" : "Live · Hyperliquid",
      stale: "Hyperliquid · last available data",
      offline: "Hyperliquid feed unavailable",
    };
    $("#feed-status").textContent = labels[feed.mode];
    $(".footer-status").textContent = labels[feed.mode];
    $("#feed-status").parentElement.dataset.mode = feed.mode;
    $("#chart-title").textContent = coin + " funding";
    $("#latest-rate").textContent = pct(rates.at(-1));
    $("#average-rate").textContent = pct(mean(trailing(1)));
    $("#weekly-rate").textContent = pct(weeklyRate);
    $("#history-start").textContent = rates.length ? pointLabel(0) : "";
    $("#chart-instructions").textContent = rates.length ? "Hover, tap, or use arrow keys to inspect." : "Funding history appears when Hyperliquid returns data.";
    chart.setAttribute("aria-label", coin + " hourly funding history");
    chart.setAttribute("aria-valuemax", String(Math.max(0, rates.length - 1)));
    if (!rates.length) {
      chart.setAttribute("aria-valuenow", "0");
      chart.setAttribute("aria-valuetext", "Funding history unavailable");
    }
    $("#ticket-market").textContent = coin + " perpetual · Hyperliquid";
    $("#estimated-rate").textContent = pct(market.now);
    $("#mark-price").textContent = money(market.mark);
    $("#open-interest").textContent = money(market.oi);
    const link = $("#trade-link");
    link.href = "https://app.hyperliquid.xyz/trade/" + coin;
    link.textContent = "Trade " + coin + " on Hyperliquid";
    updateImpact();
    if (lastPositions) renderPositions();
    renderFooterTape();
    const footerPulse = $("#footer-pulse");
    footerPulse.textContent = feed.mode === "live"
      ? "Live Hyperliquid prints for HYPE, BTC, and ETH · Updated every 20 seconds"
      : feed.mode === "stale" ? "Showing the last available Hyperliquid rates · Reconnecting automatically"
        : feed.mode === "offline" ? "Hyperliquid rates unavailable · Reconnecting automatically"
          : "Connecting to Hyperliquid live rates…";
    drawChart();
    updateHistory();
  }

  function drawHistory() {
    const width = curvePlot.clientWidth;
    const height = curvePlot.clientHeight;
    if (!width || !height) return;
    const scale = window.devicePixelRatio || 1;
    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    if (curvePlot.width !== pixelsWide) curvePlot.width = pixelsWide;
    if (curvePlot.height !== pixelsHigh) curvePlot.height = pixelsHigh;
    const ctx = curvePlot.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!rates.length) return;
    const values = Array.from({ length: 7 }, (_, i) => mean(trailing(i + 1)));
    const spacing = (width - 8) / 6;
    const min = Math.min(...values) - .00001;
    const max = Math.max(...values) + .00001;
    const x = (index) => 4 + index * spacing;
    const y = (value) => height - 9 - (value - min) * (height - 18) / (max - min);
    ctx.strokeStyle = "#a6b8ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x(0), y(values[0]));
    values.slice(1).forEach((value, index) => ctx.lineTo(x(index + 1), y(value)));
    ctx.stroke();
    const selected = Number(curveDays.value) - 1;
    ctx.beginPath();
    ctx.arc(x(selected), y(values[selected]), 4, 0, Math.PI * 2);
    ctx.fillStyle = "#a0f5d7";
    ctx.fill();
  }

  function updateHistory() {
    const days = Number(curveDays.value);
    const values = trailing(days);
    const average = mean(values);
    $("#curve-market").textContent = coin + " · Trailing hourly averages";
    $("#curve-maturity").textContent = days + (days === 1 ? " day" : " days");
    $("#curve-average").textContent = pct(average);
    $("#curve-total").textContent = pct(average == null ? null : average * values.length);
    drawHistory();
  }

  function renderPositions() {
    const rows = lastPositions ?? [];
    positionsTable.hidden = !rows.length;
    positionsEmpty.hidden = !!rows.length;
    positionConnect.hidden = !!address;
    positionSummary.textContent = "Hyperliquid main perpetuals exchange" + (lastPositions ? " · " + rows.length + " open" : "");
    positionsEmpty.textContent = !address ? "Connect a wallet to view its open perpetual positions."
      : lastPositions ? "This address has no open perpetual positions on Hyperliquid’s main exchange."
        : "Waiting for Hyperliquid positions…";
    positionRows.replaceChildren(...rows.map((item) => {
      const row = document.createElement("tr");
      const rate = feed.markets[item.coin]?.now;
      const nextFunding = estimateFunding(item.value, item.size, rate);
      const values = [item.coin, item.size > 0 ? "Long" : "Short", quantity.format(Math.abs(item.size)), money(item.entry), money(item.value), usdc(item.pnl), usdc(item.funding), nextFunding == null ? "—" : usdc(nextFunding)];
      values.forEach((value, index) => {
        const cell = row.appendChild(document.createElement("td"));
        cell.textContent = value;
        if (index >= 2) cell.className = "numeric";
        if (index === 5) setTone(cell, item.pnl);
        if (index === 7 && nextFunding != null) setTone(cell, nextFunding);
      });
      return row;
    }));
  }

  async function refreshPositions() {
    if (!address || positionRequest) return;
    const request = positions(address);
    positionRequest = request;
    try {
      const rows = await request;
      if (positionRequest !== request) return;
      lastPositions = rows;
      positionMessage.textContent = "";
      renderPositions();
    } catch {
      if (positionRequest !== request) return;
      if (lastPositions) positionMessage.textContent = "Positions update unavailable. Showing last available data.";
      else positionsEmpty.textContent = "Hyperliquid positions are unavailable. Retrying automatically.";
    } finally {
      if (positionRequest === request) positionRequest = null;
    }
  }

  function refreshClock() {
    const now = Date.now();
    const remaining = Math.max(0, Math.ceil((nextHour(now) - now) / 1000));
    const pad = (value) => String(value).padStart(2, "0");
    const countdown = pad(Math.floor(remaining / 60)) + ":" + pad(remaining % 60);
    $("#next-print").textContent = countdown;
    $(".footer-count").textContent = countdown;
    $("#utc-clock").textContent = new Date(now).toISOString().slice(11, 19);
  }
  function inspect(index) {
    const next = index === null ? null : Math.max(0, Math.min(rates.length - 1, index));
    if (next === inspected) return;
    inspected = next;
    drawChart();
  }

  function inspectPointer(event) {
    const { left, width } = chart.getBoundingClientRect();
    const fraction = (event.clientX - left - plotLeft) / (width - plotLeft - plotRight);
    if (Number.isFinite(fraction)) inspect(Math.round(fraction * (rates.length - 1)));
  }

  for (const button of marketButtons) {
    button.addEventListener("click", () => {
      coin = button.dataset.coin;
      inspected = null;
      marketButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      updateMarket();
    });
  }
  for (const button of rangeButtons) {
    button.addEventListener("click", () => {
      range = Number(button.dataset.range);
      inspected = null;
      rangeButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      updateMarket();
    });
  }

  chart.addEventListener("pointerdown", inspectPointer);
  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") inspectPointer(event);
  });
  chart.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") inspect(null);
  });
  chart.addEventListener("focus", () => inspect(inspected ?? rates.length - 1));
  chart.addEventListener("blur", () => inspect(null));
  chart.addEventListener("keydown", (event) => {
    const index = inspected ?? rates.length - 1;
    const targets = { Home: 0, End: rates.length - 1, ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    inspect(targets[event.key]);
  });

  curveDays.addEventListener("input", updateHistory);
  impactMarket.addEventListener("change", updateImpact);
  impactSize.addEventListener("input", updateImpact);
  document.querySelectorAll('input[name="impact-side"]').forEach((input) => input.addEventListener("change", updateImpact));
  positionConnect.addEventListener("click", () => $("#wallet-button").click());
  window.addEventListener("cleesyium:wallet", (event) => {
    address = event.detail?.address ?? null;
    lastPositions = null;
    positionRequest = null;
    positionMessage.textContent = "";
    renderPositions();
    refreshPositions();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshPositions();
  });
  function highlightSection() {
    const requested = window.location.hash || "#overview";
    railLinks.forEach((link) => {
      if (link.hash === requested) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  const atmosphere = $(".terminal-atmosphere");
  const header = $(".header--terminal");
  const toTop = $(".terminal-footer .to-top");
  const pointerMotion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let atmosphereFrame = null;

  function updateAtmosphere() {
    atmosphereFrame = null;
    const offset = Math.min(Math.max(0, window.scrollY * .18), window.innerHeight * .09);
    atmosphere.style.setProperty("--ambient-scroll", `${offset}px`);
    header.classList.toggle("scrolled", window.scrollY > 40);
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    toTop.style.setProperty("--progress", String(Math.min(1, Math.max(0, window.scrollY / scrollable))));
  }

  function scheduleAtmosphere() {
    if (atmosphereFrame === null) atmosphereFrame = requestAnimationFrame(updateAtmosphere);
  }

  document.addEventListener("pointermove", (event) => {
    if (!pointerMotion.matches || event.pointerType === "touch") return;
    atmosphere.style.setProperty("--ambient-x", `${(event.clientX / window.innerWidth - .5) * -38}px`);
    atmosphere.style.setProperty("--ambient-y", `${(event.clientY / window.innerHeight - .5) * window.innerHeight * -.04}px`);
  });

  function resetPointerMotion() {
    atmosphere.style.removeProperty("--ambient-x");
    atmosphere.style.removeProperty("--ambient-y");
  }

  document.documentElement.addEventListener("pointerleave", resetPointerMotion);
  pointerMotion.addEventListener("change", resetPointerMotion);
  window.addEventListener("scroll", scheduleAtmosphere, { passive: true });
  window.addEventListener("resize", scheduleAtmosphere);
  updateAtmosphere();

  window.addEventListener("hashchange", highlightSection);
  highlightSection();
  updateMarket();
  renderPositions();
  refreshClock();
  new ResizeObserver(drawChart).observe(chart);
  new ResizeObserver(drawHistory).observe(curvePlot);
  setInterval(refreshClock, 1000);
  setInterval(() => { if (!document.hidden) refreshPositions(); }, pollInterval);
  feed.start();
})();
