(() => {
  const isApp = document.body.dataset.shellPage === "app";
  const home = isApp ? "../" : "./";
  const app = isApp ? "./" : "./app/";

  // Logo: a "Z" for Zoada with a fixed-rate bar through its centre.
  // The whole glyph is centred on the 32×32 tile (bounding box x 9–23, y 9–23).
  const mark = (size) => `
    <svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="#e4e4e7"/>
      <path d="M10.5 10h11L10.5 22h11" fill="none" stroke="#18181b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12.5 16h7" fill="none" stroke="#18181b" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  const brand = (size) => `${mark(size)}<span class="brand-name">Zoada<span class="brand-sub"> Rates</span></span>`;
  const xUrl = "https://x.com/zoadaratesium";
  const xIcon = (size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z"/></svg>`;
  const chevron = '<svg class="ext" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 11l6-6M6 5h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const header = `
    <header class="header${isApp ? " header--terminal" : ""}">
      <div class="navbar">
        <a class="brand" href="${home}#top" aria-label="Zoada Rates home">${brand(30)}</a>
        <nav id="site-nav" class="bar-nav" aria-label="Main navigation">
          <a class="bar-link" href="${home}#markets">Markets</a>
          <a class="bar-link" href="${home}#clock">Hourly print</a>
          <a class="bar-link" href="${home}#mechanism">How it works</a>
          <a class="bar-link" href="${app}"${isApp ? ' aria-current="page"' : ""}>App</a>
        </nav>
        <div class="bar-end">
          <span class="pill-clock" title="Funding settles every hour, on the hour (UTC)"><span data-utc-clock>--:--:--</span> UTC</span>
          <a class="social-x" href="${xUrl}" target="_blank" rel="noreferrer" aria-label="Zoada on X (@zoadaratesium)" title="Follow @zoadaratesium on X">${xIcon(15)}</a>
          ${isApp
            ? '<div class="wallet-bar"><span class="wallet-network" id="wallet-network" hidden></span><button type="button" class="wallet-button" id="wallet-button" aria-haspopup="dialog">Connect wallet</button></div>'
            : `<a class="btn-light launch" href="${app}">Open app</a>`}
          <button class="menu-toggle" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="Open navigation"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h10M3 8h10M3 11h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
        </div>
      </div>
    </header>`;

  const footer = `
    <footer class="footer${isApp ? " terminal-footer" : ""}">
      <div class="tape" aria-hidden="true"><div class="tape-track" id="tape"></div></div>

      <div class="foot-wrap foot-top">
        <div class="footer-pitch">
          <p class="foot-kicker">On the hour, every hour</p>
          <p class="footer-big">Next print in <strong class="countdown footer-count">--:--</strong></p>
          <p class="footer-pulse" id="footer-pulse" aria-live="polite">Waiting for the next settlement…</p>
        </div>
        <nav class="foot-cols" aria-label="Footer">
          <div>
            <h5>Explore</h5>
            <a href="${home}#markets">Live markets</a>
            <a href="${home}#clock">Hourly print</a>
            <a href="${home}#mechanism">How it works</a>
          </div>
          <div>
            <h5>App</h5>
            <a href="${app}#overview">Overview</a>
            <a href="${app}#markets">Markets</a>
            <a href="${app}#calculator">Calculator</a>
            <a href="${app}#positions">Positions</a>
          </div>
          <div>
            <h5>Links</h5>
            <a href="https://hyperliquid.gitbook.io/hyperliquid-docs/trading/funding" target="_blank" rel="noreferrer">Funding docs ${chevron}</a>
            <a href="https://app.hyperliquid.xyz/" target="_blank" rel="noreferrer">Hyperliquid ${chevron}</a>
            <a href="${xUrl}" target="_blank" rel="noreferrer">${xIcon(13)} @zoadaratesium ${chevron}</a>
            <a href="#top">Back to top</a>
          </div>
        </nav>
      </div>

      <div class="footer-mark">
        <div class="mark-stage" data-speed="-.18">
          <canvas id="mark-canvas" aria-hidden="true"></canvas>
          <span class="mark-fallback" aria-hidden="true">Zoada</span>
        </div>
        <p class="mark-hint" aria-hidden="true"><span>Move over the letters</span><span>Click or tap to scatter</span></p>
      </div>

      <div class="foot-wrap foot-row">
        <a class="brand" href="${home}#top" aria-label="Zoada Rates home">${brand(34)}</a>
        <p>Hyperliquid funding, read by the hour. Live rates, hourly prints, and a fixed-versus-floating simulator for HYPE, BTC, and ETH.</p>
        <span class="foot-end">
          <span class="feed-status footer-status">Connecting to Hyperliquid…</span>
          <a class="to-top" href="#top" aria-label="Back to top"><span aria-hidden="true">↑</span></a>
        </span>
      </div>

      <div class="foot-wrap foot-legal">
        <span>Not investment advice. Funding data from the Hyperliquid public API.</span>
        <span><span id="utc-clock">--:--:--</span> UTC · All times UTC</span>
      </div>
    </footer>`;

  document.body.insertAdjacentHTML("afterbegin", header);
  document.body.insertAdjacentHTML("beforeend", footer);

  // Live UTC clock in the navbar pill (the footer clock is driven by each page's script).
  const navClock = document.querySelector("[data-utc-clock]");
  const tickClock = () => { navClock.textContent = new Date().toISOString().slice(11, 19); };
  tickClock();
  setInterval(tickClock, 1000);

  if (isApp) {
    const stage = document.querySelector(".mark-stage");
    const canvas = document.querySelector("#mark-canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    function drawAppWordmark() {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const text = document.createElement("canvas");
      text.width = Math.round(width);
      text.height = Math.round(height);
      const textCtx = text.getContext("2d", { willReadFrequently: true });
      let size = height * 1.08;
      textCtx.font = `700 ${size}px "Space Grotesk", Inter, sans-serif`;
      if ("letterSpacing" in textCtx) textCtx.letterSpacing = `${-size * .055}px`;
      size *= Math.min(1, width * .97 / textCtx.measureText("Zoada").width);
      textCtx.font = `700 ${size}px "Space Grotesk", Inter, sans-serif`;
      if ("letterSpacing" in textCtx) textCtx.letterSpacing = `${-size * .055}px`;
      textCtx.textAlign = "center";
      textCtx.textBaseline = "middle";
      textCtx.fillStyle = "#fff";
      textCtx.fillText("Zoada", width / 2, height * .53);
      const pixels = textCtx.getImageData(0, 0, text.width, text.height).data;
      ctx.fillStyle = "#a1a1aa";
      const step = width < 720 ? 5 : 7;
      ctx.beginPath();
      for (let row = 0, y = step / 2; y < height; row++, y += step) {
        for (let x = step / 2 + (row % 2 ? step / 2 : 0); x < width; x += step) {
          const alpha = pixels[(Math.floor(y) * text.width + Math.floor(x)) * 4 + 3] / 255;
          if (alpha < .08) continue;
          const radius = Math.sqrt(alpha) * step * .52;
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      document.querySelector(".footer").classList.add("has-mark");
    }
    document.fonts.ready.then(drawAppWordmark);
    new ResizeObserver(drawAppWordmark).observe(stage);
  }

  const menuButton = document.querySelector(".menu-toggle");
  const nav = document.querySelector("#site-nav");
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
  document.addEventListener("click", (event) => {
    if (nav.classList.contains("open") && !event.target.closest(".navbar")) setMenu(false);
  });
  let menuScrollStart = 0;
  menuButton.addEventListener("click", () => { menuScrollStart = window.scrollY; });
  window.addEventListener("scroll", () => {
    if (nav.classList.contains("open") && Math.abs(window.scrollY - menuScrollStart) > 40) setMenu(false);
  }, { passive: true });
})();
