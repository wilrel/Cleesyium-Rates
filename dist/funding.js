const CleesyiumFunding = (() => {
  const coins = ["HYPE", "BTC", "ETH"];
  const hour = 3600000;
  const pollInterval = 20000;
  const historyLimit = 168;
  const endpoint = "https://api.hyperliquid.xyz/info";

  function number(value) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const pct = (value, sign = true) => value == null ? "—" : `${sign && value > 0 ? "+" : ""}${value.toFixed(5)}%`;
  const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

  async function info(body) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw new Error(`Hyperliquid returned HTTP ${response.status}`);
    return response.json();
  }

  async function latestHistory(coin, now) {
    const rows = await info({ type: "fundingHistory", coin, startTime: now - (historyLimit + 1) * hour, endTime: now });
    if (!Array.isArray(rows)) throw new Error("Invalid funding history");
    const entries = new Map();
    for (const row of rows) {
      const t = number(row?.time);
      const rate = number(row?.fundingRate);
      if (row?.coin === coin && Number.isSafeInteger(t) && t > 0 && t <= now && rate != null) entries.set(t, { t, rate: rate * 100 });
    }
    return [...entries.values()].sort((a, b) => a.t - b.t).slice(-historyLimit);
  }

  async function contexts() {
    const result = await info({ type: "metaAndAssetCtxs" });
    const universe = result?.[0]?.universe;
    const values = result?.[1];
    if (!Array.isArray(universe) || !Array.isArray(values)) throw new Error("Invalid market data");
    const models = new Map(universe.map((item, index) => [item.name, values[index]]));
    return Object.fromEntries(coins.map((coin) => {
      const ctx = models.get(coin);
      const funding = number(ctx?.funding);
      if (funding == null) throw new Error(`Funding unavailable for ${coin}`);
      const mark = number(ctx.markPx);
      const quantity = number(ctx.openInterest);
      return [coin, { now: funding * 100, mark, oi: mark == null || quantity == null ? null : mark * quantity }];
    }));
  }

  function createFeed(onChange) {
    const markets = Object.fromEntries(coins.map((coin) => [coin, { history: [], now: null, mark: null, oi: null }]));
    const feed = { markets, mode: "connecting", updatedAt: null, historyIssue: false, start };
    let pending = false;
    let latestHourRead = null;

    async function refresh() {
      if (pending) return;
      pending = true;
      const now = Date.now();
      const currentHour = Math.floor(now / hour) * hour;
      const eligibleHour = now - currentHour >= 45000 ? currentHour : currentHour - hour;
      const loadHistory = latestHourRead !== eligibleHour;
      try {
        const [marketResult, ...historyResults] = await Promise.allSettled([
          contexts(),
          ...loadHistory ? coins.map((coin) => latestHistory(coin, now)) : [],
        ]);
        if (marketResult.status === "fulfilled") {
          for (const coin of coins) Object.assign(markets[coin], marketResult.value[coin]);
          feed.updatedAt = Date.now();
          feed.mode = "live";
        } else {
          feed.mode = feed.updatedAt == null ? "offline" : "stale";
        }
        if (loadHistory) {
          feed.historyIssue = historyResults.map((result, index) => {
            const history = result.status === "fulfilled" ? result.value : [];
            if (history.length) markets[coins[index]].history = history;
            return !history.length || history.at(-1).t < eligibleHour;
          }).some(Boolean);
          if (!feed.historyIssue) latestHourRead = eligibleHour;
        }
      } finally {
        pending = false;
        onChange(feed);
      }
    }

    function start() {
      refresh();
      setInterval(() => { if (!document.hidden) refresh(); }, pollInterval);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    }

    return feed;
  }

  async function positions(address) {
    if (!/^0x[a-f0-9]{40}$/i.test(address)) throw new Error("Invalid public address");
    const result = await info({ type: "clearinghouseState", user: address });
    if (!Array.isArray(result?.assetPositions)) throw new Error("Invalid perpetuals positions response");
    return result.assetPositions.flatMap((row) => {
      const p = row?.position;
      const size = number(p?.szi);
      if (typeof p?.coin !== "string" || size == null || size === 0) return [];
      return [{
        coin: p.coin,
        size,
        entry: number(p.entryPx),
        value: number(p.positionValue),
        pnl: number(p.unrealizedPnl),
        funding: number(p.cumFunding?.sinceOpen),
      }];
    });
  }

  const nextHour = (now = Date.now()) => (Math.floor(now / hour) + 1) * hour;

  return { coins, hour, pollInterval, pct, mean, createFeed, positions, nextHour };
})();
