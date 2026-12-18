/**
 * AKVERSE IPO INTELLIGENCE — read-only API logic for /api/ipo-intel.
 *
 * Reuses the existing IPO calendar (Nasdaq), NSE India issues, SEC EDGAR,
 * Yahoo Finance and GLEIF helpers from worker.js. Every response is read-only
 * (writes: 0). Values that a connected source does not publish stay null and
 * are labelled unavailable; nothing is estimated unless marked as an estimate.
 */
export function createIpoIntel(deps) {
  const {
    cachedJson,
    fetchJson,
    toNumber,
    ipoCalendar,
    ipoIndia,
    ipoPrice,
    nseIpoSubscription,
    ipoSubscriptionHistory,
    secTickerMap,
    cuProfile,
    cuOwnership,
    cuGlobalProfile,
    cuGlobalOwnership,
    cuSearch,
    cuFactRows,
    cuCoreTokens,
    currentUtcMonth,
    CU_UA,
    SEC_UA,
  } = deps;

  const STAGE_LABEL = {
    "recently-listed": "RECENTLY LISTED",
    listed: "LISTED",
    open: "OPEN",
    "closing-soon": "CLOSING SOON",
    upcoming: "UPCOMING",
    closed: "RECENTLY CLOSED",
    filed: "FILED",
    withdrawn: "WITHDRAWN",
  };
  const STAGE_PRIORITY = {
    listed: 8,
    "recently-listed": 8,
    closed: 7,
    withdrawn: 7,
    "closing-soon": 6,
    open: 6,
    upcoming: 5,
    filed: 4,
  };
  const STAGE_GROUPS = {
    upcoming: ["upcoming"],
    open: ["open"],
    "closing-soon": ["closing-soon"],
    closed: ["closed", "withdrawn"],
    "recently-listed": ["recently-listed"],
    listed: ["listed", "recently-listed"],
    filed: ["filed"],
    withdrawn: ["withdrawn"],
  };

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function monthShift(month, delta) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  function daysBetween(from, to) {
    if (!from || !to) return null;
    const a = Date.parse(`${from}T00:00:00Z`);
    const b = Date.parse(`${to}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86_400_000);
  }

  /** Adds the stage, market type and data-status labels to one stored deal. */
  function dealView(deal, month, fetchedAt) {
    const today = todayIso();
    const close = deal.closeDate || "";
    const listing = deal.pricedDate || "";
    let stage = "filed";
    if (deal.status === "withdrawn") stage = "withdrawn";
    else if (deal.countryIso === "IND") {
      if (close && close < today) stage = "closed";
      else if (deal.status === "open") {
        const left = daysBetween(today, close);
        stage = left != null && left >= 0 && left <= 3 ? "closing-soon" : "open";
      } else stage = "upcoming";
    } else if (deal.status === "listed") {
      const age = listing ? daysBetween(listing, today) : null;
      stage = age != null && age >= 0 && age <= 45 ? "recently-listed" : "listed";
    } else if (deal.status === "upcoming" || deal.status === "open") stage = deal.status;
    else stage = "filed";
    const historical = ["listed", "recently-listed", "closed", "withdrawn"].includes(stage);
    let low = deal.priceLow;
    let high = deal.priceHigh;
    if (low == null || high == null) {
      const band = String(deal.priceText || "").match(/\d+(?:\.\d+)?/g);
      const nums = band ? band.map(Number).filter((n) => Number.isFinite(n)) : [];
      if (nums.length) {
        low = nums[0];
        high = nums[nums.length - 1];
      }
    }
    const priceMid = low != null && high != null ? (low + high) / 2 : high ?? low ?? null;
    return {
      id: deal.id,
      name: deal.name,
      ticker: deal.ticker || "",
      exchange: deal.exchange || "",
      country: deal.country || "",
      countryIso: deal.countryIso || "",
      currency: deal.currency || "",
      status: deal.status,
      stage,
      stageLabel: STAGE_LABEL[stage] || String(stage || "").toUpperCase(),
      marketType: "Mainboard",
      industry: "",
      priceLow: low,
      priceHigh: high,
      priceMid,
      priceText: deal.priceText || "",
      shares: deal.shares,
      offerValue: deal.offerValue,
      offerValueEstimated: Boolean(deal.offerValueEstimated),
      issueType: deal.issueType || "",
      subscription: deal.subscription != null ? deal.subscription : null,
      openDate: deal.openDate || "",
      closeDate: close,
      listingDate: listing,
      expectedDate: deal.expectedDate || "",
      filedDate: deal.filedDate || "",
      withdrawDate: deal.withdrawDate || "",
      eventDate: deal.openDate || listing || deal.expectedDate || deal.filedDate || deal.withdrawDate || "",
      confirmed: Boolean(deal.confirmed),
      source: deal.source || "",
      sourceUrl: deal.sourceUrl || "",
      month: month || "",
      fetchedAt: fetchedAt || "",
      dataStatus: historical ? "historical" : "delayed",
      dataStatusLabel: historical
        ? "Historical record (provider dates shown)"
        : "Delayed snapshot from the provider feed (time shown is the last fetch)",
    };
  }

  /** Loads calendar months around today plus the NSE India feed, deduplicated by deal id. */
  async function gather(env, back = 2, ahead = 2) {
    const keys = [];
    for (let i = -back; i <= ahead; i++) keys.push(monthShift(currentUtcMonth(), i));
    const [months, india] = await Promise.all([
      Promise.all(keys.map((m) => ipoCalendar(m, false, env).catch(() => null))),
      ipoIndia(false, env).catch(() => null),
    ]);
    const byId = new Map();
    const sources = [];
    const add = (view) => {
      const prev = byId.get(view.id);
      if (!prev || STAGE_PRIORITY[view.stage] > STAGE_PRIORITY[prev.stage]) byId.set(view.id, view);
      else if (STAGE_PRIORITY[view.stage] === STAGE_PRIORITY[prev.stage] && String(view.fetchedAt) > String(prev.fetchedAt)) byId.set(view.id, view);
    };
    months.forEach((r, i) => {
      if (!r) return;
      sources.push({
        name: r.source || "Nasdaq IPO calendar",
        url: r.sourceUrl || "https://www.nasdaq.com/market-activity/ipos",
        period: keys[i],
        status: r.status || "unavailable",
        fetchedAt: r.fetchedAt || "",
      });
      if (r.status === "connected" && Array.isArray(r.deals)) {
        for (const d of r.deals) add(dealView(d, keys[i], r.fetchedAt));
      }
    });
    if (india) {
      sources.push({
        name: india.source || "NSE India",
        url: india.sourceUrl || "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
        period: "open and forthcoming issues",
        status: india.status || "unavailable",
        fetchedAt: india.fetchedAt || "",
      });
      if (india.status === "connected" && Array.isArray(india.deals)) {
        for (const d of india.deals) add(dealView(d, currentUtcMonth(), india.fetchedAt));
      }
    }
    return { deals: Array.from(byId.values()), sources };
  }

  function num(param) {
    const raw = String(param == null ? "" : param).trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async function radar(url, env) {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 80);
    const status = (url.searchParams.get("status") || "all").toLowerCase();
    const market = (url.searchParams.get("market") || "all").toLowerCase();
    const exchange = (url.searchParams.get("exchange") || "all").trim();
    const from = (url.searchParams.get("from") || "").trim();
    const to = (url.searchParams.get("to") || "").trim();
    const minSize = num(url.searchParams.get("minSize"));
    const maxSize = num(url.searchParams.get("maxSize"));
    const sort = (url.searchParams.get("sort") || "date-asc").toLowerCase();
    const page = Math.max(1, Math.floor(num(url.searchParams.get("page")) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(num(url.searchParams.get("pageSize")) || 20)));
    const { deals, sources } = await gather(env, 2, 2);
    const all = deals.map((d) => ({ ...d }));
    const notes = [
      "Coverage: US listings from the Nasdaq IPO calendar (NYSE, Nasdaq, NYSE American) and NSE India main-board issues that are open or forthcoming. Other markets and already listed Indian IPOs are not in these feeds.",
      "SME IPOs, industry labels, lot size and registrar are not published in the connected feeds. They are shown as unavailable, not estimated.",
      "Issue size uses the provider's reported offer value in the deal currency. A size filter compares that reported number across currencies.",
      "Open and upcoming rows are a provider snapshot (time shown). They are not a live streaming feed.",
    ];
    let rows = all;
    if (status !== "all") {
      const group = STAGE_GROUPS[status] || [status];
      rows = rows.filter((d) => group.includes(d.stage));
    }
    if (market === "sme") rows = [];
    else if (market === "mainboard" || market === "all") rows = rows.filter((d) => d.marketType === "Mainboard");
    if (exchange && exchange.toLowerCase() !== "all") {
      const ex = exchange.toLowerCase();
      rows = rows.filter((d) => String(d.exchange || "").toLowerCase().includes(ex));
    }
    if (q) {
      rows = rows.filter((d) =>
        [d.name, d.ticker, d.exchange, d.country, d.issueType, d.stageLabel].join(" ").toLowerCase().includes(q),
      );
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) rows = rows.filter((d) => d.eventDate && d.eventDate >= from);
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) rows = rows.filter((d) => d.eventDate && d.eventDate <= to);
    if (minSize != null) rows = rows.filter((d) => d.offerValue != null && d.offerValue >= minSize);
    if (maxSize != null) rows = rows.filter((d) => d.offerValue != null && d.offerValue <= maxSize);
    const cmp = {
      "date-asc": (a, b) => String(a.eventDate || "9999").localeCompare(String(b.eventDate || "9999")) || a.name.localeCompare(b.name),
      "date-desc": (a, b) => String(b.eventDate || "").localeCompare(String(a.eventDate || "")) || a.name.localeCompare(b.name),
      "size-desc": (a, b) => (b.offerValue || -1) - (a.offerValue || -1),
      "size-asc": (a, b) => (a.offerValue == null ? Infinity : a.offerValue) - (b.offerValue == null ? Infinity : b.offerValue),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    rows.sort(cmp[sort] || cmp["date-asc"]);
    const stats = { total: all.length, upcoming: 0, open: 0, closingSoon: 0, closed: 0, recentlyListed: 0, listed: 0, filed: 0, withdrawn: 0 };
    for (const d of all) {
      if (d.stage === "upcoming") stats.upcoming++;
      else if (d.stage === "open") stats.open++;
      else if (d.stage === "closing-soon") stats.closingSoon++;
      else if (d.stage === "closed") stats.closed++;
      else if (d.stage === "recently-listed") stats.recentlyListed++;
      else if (d.stage === "listed") stats.listed++;
      else if (d.stage === "filed") stats.filed++;
      else if (d.stage === "withdrawn") stats.withdrawn++;
    }
    const exchanges = Array.from(new Set(all.map((d) => d.exchange).filter(Boolean))).sort();
    const total = rows.length;
    const start = (page - 1) * pageSize;
    const items = rows.slice(start, start + pageSize);
    return {
      status: "connected",
      view: "radar",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      stats,
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      items,
      filters: { q, status, market, exchange, from, to, minSize, maxSize, sort },
      exchangeOptions: exchanges,
      sources,
      notes,
    };
  }

  async function search(url, env) {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    if (!q) return { status: "error", message: "q is required" };
    const { deals, sources } = await gather(env, 2, 2);
    const needle = q.toLowerCase();
    const tokens = cuCoreTokens(q);
    const scoreDeal = (d) => {
      const name = d.name.toLowerCase();
      let s = 0;
      if (name === needle) s += 100;
      if (name.startsWith(needle)) s += 50;
      if (name.includes(needle)) s += 30;
      if (d.ticker && d.ticker.toLowerCase() === needle) s += 80;
      if ([d.exchange, d.country, d.issueType].join(" ").toLowerCase().includes(needle)) s += 10;
      const rowTokens = cuCoreTokens(`${d.name} ${d.ticker}`);
      const overlap = tokens.filter((t) => rowTokens.includes(t)).length;
      s += overlap * 8;
      return s;
    };
    const dealHits = deals
      .map((d) => ({ d, score: scoreDeal(d) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.d.name.localeCompare(b.d.name))
      .slice(0, 20)
      .map((x) => x.d);
    let companies = [];
    let companyError = "";
    try {
      const res = await cuSearch(q, "");
      companies = (res.items || []).slice(0, 10).map((it) => ({
        kind: it.kind || "sec",
        name: it.name,
        ticker: it.ticker,
        symbol: it.symbol || "",
        cik: it.cik || "",
        exchange: it.exchange || "",
        source: it.source || "",
      }));
    } catch (err) {
      companyError = String((err && err.message) || err);
    }
    return {
      status: "connected",
      view: "search",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      query: q,
      deals: dealHits,
      companies,
      companyError,
      notCovered: [
        { field: "Industry search", note: "Industry labels are not published in the connected IPO feeds." },
        { field: "Investor search", note: "Anchor, promoter and institutional investor lists are not in the connected feeds." },
        { field: "Historical IPOs before the loaded calendar window", note: "Search covers the loaded calendar window (about two months back and two months ahead) plus current NSE issues." },
      ],
      sources,
      notes: ["Company matches come from Company Universe (SEC EDGAR and Yahoo Finance listings). Deal matches come from the stored IPO calendar and NSE issues."],
    };
  }

  async function findDeal(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(id)) return null;
    /* NSE ids only need the NSE feed; US ids only need the calendar window.
       This keeps each profile request well under the Worker subrequest limit. */
    if (String(id).startsWith("in-")) {
      const india = await ipoIndia(false, env).catch(() => null);
      if (india && india.status === "connected" && Array.isArray(india.deals)) {
        const d = india.deals.find((x) => x.id === id);
        if (d) return { deal: dealView(d, currentUtcMonth(), india.fetchedAt), month: currentUtcMonth() };
      }
      return null;
    }
    const keys = [];
    for (let i = -2; i <= 2; i++) keys.push(monthShift(currentUtcMonth(), i));
    const months = await Promise.all(keys.map((m) => ipoCalendar(m, false, env).catch(() => null)));
    for (let i = 0; i < keys.length; i++) {
      const r = months[i];
      if (!r || r.status !== "connected" || !Array.isArray(r.deals)) continue;
      const d = r.deals.find((x) => x.id === id);
      if (d) return { deal: dealView(d, keys[i], r.fetchedAt), month: keys[i] };
    }
    return null;
  }

  function annualSeries(rows) {
    const annual = rows
      .filter((r) => r.start && r.end)
      .map((r) => ({ ...r, days: (Date.parse(r.end) - Date.parse(r.start)) / 86_400_000 }))
      .filter((r) => r.days >= 300 && r.days <= 400);
    const fy = annual.filter((r) => r.fp === "FY");
    const pool = (fy.length ? fy : annual).sort(
      (a, b) => b.end.localeCompare(a.end) || String(b.filed || "").localeCompare(String(a.filed || "")),
    );
    const seen = new Map();
    for (const r of pool) if (!seen.has(r.end)) seen.set(r.end, r);
    return Array.from(seen.values()).slice(0, 5);
  }

  async function secHistory(cik) {
    return cachedJson(`ipo-intel:sec-hist:${cik}`, 12 * 3600_000, false, async () => {
      try {
        const raw = await fetchJson(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, 25000, { "user-agent": CU_UA });
        const facts = (raw && raw.facts) || {};
        const firstFlow = (tags) => {
          for (const tag of tags) {
            const hit = annualSeries(cuFactRows(facts, "us-gaap", tag));
            if (hit.length) return hit;
          }
          return [];
        };
        const revenue = firstFlow(["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet"]);
        const netIncome = firstFlow(["NetIncomeLoss", "ProfitLoss"]);
        const assets = annualSeries(cuFactRows(facts, "us-gaap", "Assets").map((r) => ({ ...r, start: r.end })));
        const equity = annualSeries(cuFactRows(facts, "us-gaap", "StockholdersEquity").map((r) => ({ ...r, start: r.end })));
        const map = new Map();
        const put = (rows, key) => {
          for (const r of rows) {
            if (!map.has(r.end)) map.set(r.end, { end: r.end, fy: r.fy ?? Number(r.end.slice(0, 4)) });
            map.get(r.end)[key] = r.val;
          }
        };
        put(revenue, "revenue");
        put(netIncome, "netIncome");
        put(assets, "totalAssets");
        put(equity, "stockholdersEquity");
        return Array.from(map.values()).sort((a, b) => b.end.localeCompare(a.end)).slice(0, 4);
      } catch {
        return [];
      }
    });
  }

  async function yahooHistory(symbol) {
    return cachedJson(`ipo-intel:yhist:${symbol}`, 12 * 3600_000, false, async () => {
      const types = ["annualOperatingRevenue", "annualTotalRevenue", "annualNetIncome", "annualNetIncomeCommonStockholders", "annualTotalAssets", "annualStockholdersEquity"];
      try {
        const url = `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?symbol=${encodeURIComponent(symbol)}&type=${types.join(",")}&period1=1356998400&period2=${Math.floor(Date.now() / 1000)}`;
        const payload = await fetchJson(url, 12000);
        const result = (payload && payload.timeseries && payload.timeseries.result) || [];
        const map = new Map();
        for (const item of result) {
          const type = item && item.meta && item.meta.type && item.meta.type[0];
          const rows = type && Array.isArray(item[type]) ? item[type] : [];
          for (const r of rows) {
            if (!r || !r.asOfDate || r.periodType === "TTM" || !r.reportedValue || typeof r.reportedValue.raw !== "number") continue;
            const key = r.asOfDate;
            if (!map.has(key)) map.set(key, { end: key, fy: Number(key.slice(0, 4)) || null });
            const row = map.get(key);
            if (type === "annualOperatingRevenue" || type === "annualTotalRevenue") row.revenue = row.revenue ?? r.reportedValue.raw;
            if (type === "annualNetIncome" || type === "annualNetIncomeCommonStockholders") row.netIncome = row.netIncome ?? r.reportedValue.raw;
            if (type === "annualTotalAssets") row.totalAssets = r.reportedValue.raw;
            if (type === "annualStockholdersEquity") row.stockholdersEquity = r.reportedValue.raw;
          }
        }
        return Array.from(map.values()).sort((a, b) => b.end.localeCompare(a.end)).slice(0, 4);
      } catch {
        return [];
      }
    });
  }

  async function edgarDocs(name) {
    const key = String(name || "").slice(0, 80);
    return cachedJson(`ipo-intel:edgar:${key}`, 6 * 3600_000, false, async () => {
      try {
        const forms = ["S-1", "S-1/A", "F-1", "F-1/A", "424B4", "424B3", "424B1", "10-K", "10-Q"];
        const raw = await fetchJson(
          `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${String(name).replace(/"/g, "")}"`)}&forms=${encodeURIComponent(forms.join(","))}`,
          12000,
          { "user-agent": CU_UA, accept: "application/json" },
        );
        const hits = (raw && raw.hits && raw.hits.hits) || [];
        const tokens = cuCoreTokens(name);
        const docs = [];
        for (const h of hits) {
          const s = h._source || {};
          if (String(s.file_type || s.form || "").startsWith("EX-")) continue;
          const dn = (s.display_names || []).join(" ");
          const c = cuCoreTokens(dn);
          if (tokens.length && !tokens.every((t) => c.includes(t))) continue;
          const [adsh, file] = String(h._id || "").split(":");
          const cik = (s.ciks && s.ciks[0]) || "";
          if (!adsh || !file || !cik) continue;
          docs.push({
            form: s.form || "",
            date: s.file_date || "",
            title: `${s.form || "Filing"} · ${dn}`.slice(0, 160),
            url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${adsh.replace(/-/g, "")}/${file}`,
          });
          if (docs.length >= 12) break;
        }
        return { status: "connected", source: "SEC EDGAR full-text search", sourceUrl: "https://www.sec.gov/edgar/search/", documents: docs };
      } catch (err) {
        return { status: "unavailable", source: "SEC EDGAR full-text search", sourceUrl: "https://www.sec.gov/edgar/search/", documents: [], message: String((err && err.message) || err) };
      }
    });
  }

  function valuation(deal, fin) {
    const issuePrice = deal.priceMid != null ? deal.priceMid : (deal.priceHigh ?? deal.priceLow ?? null);
    const shares = fin && fin.shares ? fin.shares.value : null;
    const currency = (fin && fin.currency) || deal.currency || "";
    const mcap = issuePrice != null && shares ? issuePrice * shares : null;
    const eps = fin && fin.epsDiluted ? fin.epsDiluted.value : null;
    const equity = fin && fin.stockholdersEquity ? fin.stockholdersEquity.value : null;
    const debt = fin && fin.totalLiabilities ? fin.totalLiabilities.value : null;
    const cash = fin && fin.cash ? fin.cash.value : null;
    const revenue = fin && fin.revenue ? fin.revenue.value : null;
    const pe = issuePrice != null && eps != null && eps > 0 ? issuePrice / eps : null;
    const pb = mcap != null && equity != null && equity > 0 ? mcap / equity : null;
    const ev = mcap != null && debt != null ? mcap + debt - (cash || 0) : null;
    const evSales = ev != null && revenue != null && revenue > 0 ? ev / revenue : null;
    return {
      currency,
      issuePrice: { value: issuePrice, basis: "Midpoint of the published price band (or the fixed price)" },
      issuePriceText: deal.priceText || "",
      issueMarketCap: mcap != null ? { value: mcap, basis: "Issue price × reported shares outstanding", estimate: true } : null,
      peAtIssue: eps != null && eps > 0 && pe != null
        ? { value: pe, basis: `Issue price ÷ latest annual diluted EPS (FY ${(fin.epsDiluted && fin.epsDiluted.fy) || "n/a"})` }
        : eps != null
          ? { value: null, note: "Not meaningful: reported diluted EPS is zero or negative." }
          : null,
      pbAtIssue: pb != null ? { value: pb, basis: "Issue market capitalisation ÷ latest reported shareholders' equity", estimate: true } : null,
      ev: ev != null ? { value: ev, basis: "Issue market capitalisation + total liabilities − cash", estimate: true } : null,
      evSales: evSales != null ? { value: evSales, basis: "Enterprise value ÷ latest annual revenue", estimate: true } : null,
      ebitdaMultiple: { value: null, note: "Not available: EBITDA is not published in the connected data feeds." },
      peerComparison: { available: false, note: "Peer valuation multiples are not published in the connected IPO feeds. Use Company Universe to inspect listed peers." },
      notes: [
        "All valuation figures use the issue price band and the latest reported annual figures. They are calculations, not official valuations.",
        "Listed market capitalisation across peers needs a peer set and industry data that the connected feeds do not publish.",
      ],
    };
  }

  async function performance(deal, ysym) {
    const un = (note) => ({ available: false, note, priceStatus: "unavailable" });
    if (!ysym) return un("No listing ticker is available for this IPO, so market prices cannot be loaded.");
    if (["upcoming", "open", "closing-soon", "filed", "withdrawn"].includes(deal.stage)) {
      return un("This IPO has not listed yet, so listing performance is not available.");
    }
    const px = await ipoPrice(ysym, deal.listingDate || "", false).catch(() => null);
    if (!px || px.status !== "connected" || !Array.isArray(px.series) || !px.series.length) {
      return un((px && px.message) || "No market price history was returned for this listing. It may not be trading on the connected source yet.");
    }
    const bars = px.series;
    const first = bars[0];
    const last = bars[bars.length - 1];
    const issuePrice = deal.priceMid != null ? deal.priceMid : (deal.priceHigh ?? deal.priceLow ?? null);
    const listingPrice = first.c;
    const current = px.regularMarketPrice != null ? px.regularMarketPrice : last.c;
    const pct = (a, b) => (a != null && b != null && a > 0 ? ((b - a) / a) * 100 : null);
    let benchmark = null;
    try {
      const idxSymbol = deal.countryIso === "IND" ? "^NSEI" : "^GSPC";
      const idx = await ipoPrice(idxSymbol, first.t, false);
      if (idx && idx.status === "connected" && Array.isArray(idx.series) && idx.series.length > 1) {
        const idxSeries = idx.series.filter((x) => x.t >= first.t);
        const pool = idxSeries.length > 1 ? idxSeries : idx.series;
        const a = pool[0];
        const b = pool[pool.length - 1];
        benchmark = {
          symbol: idxSymbol,
          name: idxSymbol === "^NSEI" ? "NIFTY 50" : "S&P 500",
          from: a.t,
          to: b.t,
          startClose: a.c,
          endClose: b.c,
          returnPct: pct(a.c, b.c),
          status: "delayed",
          source: "Yahoo Finance chart API (daily close data)",
          series: pool.map((x) => ({ t: x.t, c: x.c })),
        };
      }
    } catch {
      benchmark = null;
    }
    const round = (v, d = 4) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
    return {
      available: true,
      source: "Yahoo Finance chart API (daily close data)",
      sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(ysym)}`,
      priceStatus: "delayed",
      priceStatusLabel: "Daily market data from Yahoo Finance. It may be delayed and is not streaming live.",
      asOf: px.regularMarketTime || last.t,
      currency: px.currency || deal.currency || "",
      exchange: px.exchange || deal.exchange || "",
      issuePrice,
      issuePriceStatus: "official-published-band-midpoint",
      listingDate: first.t,
      listingOpen: first.o,
      listingPrice,
      listingHigh: first.h,
      listingLow: first.l,
      listingDayRange: first.h != null && first.l != null ? round(first.h - first.l) : null,
      listingGainAbs: listingPrice != null && issuePrice != null ? round(listingPrice - issuePrice) : null,
      listingGainPct: pct(issuePrice, listingPrice),
      currentPrice: current,
      currentDate: px.regularMarketTime ? String(px.regularMarketTime).slice(0, 10) : last.t,
      sinceListingAbs: current != null && issuePrice != null ? round(current - issuePrice) : null,
      sinceListingPct: pct(issuePrice, current),
      sinceListingPriceAbs: current != null && listingPrice != null ? round(current - listingPrice) : null,
      sinceListingPricePct: pct(listingPrice, current),
      listingDayHighPct: pct(issuePrice, first.h),
      listingDayLowPct: pct(issuePrice, first.l),
      benchmark,
      relativeToBenchmarkPct: benchmark && benchmark.returnPct != null ? (pct(issuePrice, current) != null ? pct(issuePrice, current) - benchmark.returnPct : null) : null,
      historyHigh: Math.max(...bars.map((b) => (b.h != null ? b.h : b.c))),
      historyLow: Math.min(...bars.map((b) => (b.l != null ? b.l : b.c))),
      priceKinds: {
        issuePrice: "Official issue price: midpoint of the published price band (or the fixed price). Not an exchange-traded price.",
        listingPrice: "Listing price: first daily close returned by the price source for the listing date. Delayed daily data, not the official exchange listing price.",
        listingHighLow: "Listing-day high and low: from the listing day's daily bar. Delayed daily data.",
        marketPrices: "Subsequent prices: daily closes from the price source. Historical and delayed, not streaming live.",
        benchmark: "Benchmark: daily index closes over the same dates, rebased to the issue price for chart comparison. Delayed daily data.",
      },
      series: bars.slice(-260).map((b) => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c })),
      notes: [
        "Listing price is the first daily close returned by Yahoo Finance for this symbol after the listing date, not the official exchange listing price.",
        "Issue price is the midpoint of the published price band. Returns are calculations from delayed daily data and are not investment advice.",
        "The benchmark line is the index rebased to the issue price at the listing date. It is shown only when the index series is available.",
      ],
    };
  }

  /** Builds the Subscription Intelligence block from NSE category-wise bid details and stored daily snapshots. */
  async function buildSubscription(deal, isIndia, env) {
    const subValue = deal.subscription != null && Number.isFinite(Number(deal.subscription)) ? Number(deal.subscription) : null;
    const fallbackCategories = ["Retail", "QIB", "NII", "Employee", "Shareholder"].map((name) => ({
      key: name.toLowerCase(),
      name,
      value: null,
      sharesOffered: null,
      sharesBid: null,
      note: isIndia ? "Not published for this issue in the NSE bid details." : "The Nasdaq IPO calendar does not publish subscription demand for US listings.",
    }));
    if (!isIndia) {
      return {
        available: false,
        total: subValue,
        unit: "times subscribed",
        status: subValue != null ? "delayed" : "unavailable",
        statusLabel: "The Nasdaq IPO calendar does not publish subscription demand for US listings.",
        source: deal.source,
        sourceUrl: deal.sourceUrl,
        fetchedAt: deal.fetchedAt,
        categories: fallbackCategories,
        consolidated: { available: false, total: null, categories: [] },
        history: [],
        historyNote: "Day-wise subscription history is not available for US listings.",
        comparisonNote: "Subscription comparison with other IPOs is shown in the Compare Lab when those IPOs also publish a subscription figure.",
      };
    }
    const ticker = String(deal.ticker || "").toUpperCase();
    let nse = null;
    if (ticker) {
      try {
        nse = await nseIpoSubscription(ticker);
      } catch {
        nse = null;
      }
    }
    const rawHistory = await ipoSubscriptionHistory(deal.id, env).catch(() => []);
    const history = rawHistory.map((h) => {
      const offset = deal.openDate ? daysBetween(deal.openDate, h.date) : null;
      return { ...h, day: offset != null && offset >= 0 ? offset + 1 : null };
    });
    const connected = nse && nse.status === "connected";
    const nseData = connected ? nse.nse || {} : {};
    const consData = connected ? nse.consolidated || {} : {};
    const total = nseData.total != null ? nseData.total : subValue;
    const categories = connected && Array.isArray(nseData.categories) && nseData.categories.length
      ? nseData.categories.map((c) => ({
          key: c.key,
          name: c.name,
          value: c.value,
          sharesOffered: c.sharesOffered,
          sharesBid: c.sharesBid,
          note: c.value != null ? "NSE bid details (NSE only)." : "Not published for this issue in the NSE bid details.",
        }))
      : fallbackCategories;
    const consCategories = connected && Array.isArray(consData.categories) && consData.categories.length
      ? consData.categories.map((c) => ({
          key: c.key,
          name: c.name,
          value: c.value,
          sharesOffered: c.sharesOffered,
          sharesBid: c.sharesBid,
          note: c.value != null ? "NSE + BSE consolidated bid details." : "Not published for this issue in the consolidated bid details.",
        }))
      : [];
    const available = total != null || categories.some((c) => c.value != null);
    const consolidatedAvailable = consData.total != null || consCategories.some((c) => c.value != null);
    const sourceUrl = (nse && nse.sourceUrl) || `https://www.nseindia.com/market-data/issue-information?series=EQ&symbol=${encodeURIComponent(ticker)}&type=Active`;
    const fetchedAt = (nse && nse.fetchedAt) || deal.fetchedAt;
    const historyNote = history.length
      ? `Daily snapshots recorded by the AKVERSE sync job from the NSE feed (latest snapshot per day, India time). NSE does not publish a day-wise history API, so days before ${history[0].date} are not shown.`
      : "No daily snapshots are stored yet for this issue. NSE does not publish a day-wise history API; the AKVERSE sync job records one snapshot per day while an issue is open, so daily demand appears after the first sync run.";
    return {
      available,
      total,
      unit: "times subscribed",
      status: available ? "delayed" : "unavailable",
      statusLabel: available
        ? "NSE category-wise bid details fetched at the time shown. This is a delayed snapshot, not a live stream."
        : (nse && nse.message) || "The NSE feed returned no subscription figure for this issue yet.",
      source: connected ? nse.source : "NSE India issue information (ipo-detail)",
      sourceUrl,
      fetchedAt,
      categories,
      consolidated: {
        available: consolidatedAvailable,
        total: consData.total != null ? consData.total : null,
        categories: consCategories,
      },
      history,
      openDate: deal.openDate || "",
      closeDate: deal.closeDate || "",
      historyNote,
      chartNote: "Day-wise values come only from stored NSE snapshots (one per day, India time). Missing days are gaps in the line, not interpolated values.",
      comparisonNote: "Subscription comparison with other IPOs is shown in the Compare Lab when those IPOs also publish a subscription figure.",
    };
  }

  async function profile(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(String(id || ""))) {
      return { status: "error", message: "id must be a valid IPO deal id" };
    }
    return cachedJson(`ipo-intel:profile:${id}`, 10 * 60_000, false, async () => {
      const found = await findDeal(id, env);
      if (!found) {
        return {
          status: "not-found",
          view: "profile",
          fetchedAt: new Date().toISOString(),
          writes: 0,
          message: "No IPO deal with this id is in the loaded calendar window or the NSE feed. It may be older than the loaded months.",
        };
      }
      const deal = found.deal;
      const isIndia = deal.countryIso === "IND";
      const ticker = String(deal.ticker || "").toUpperCase();
      const ysym = ticker ? (isIndia ? `${ticker}.NS` : ticker) : "";
      let sec = null;
      let cik = "";
      let yahoo = null;
      const companyRef = { kind: "", cik: "", symbol: ysym, name: deal.name };
      if (!isIndia && ticker) {
        try {
          const map = await secTickerMap();
          const hit = map && map[ticker];
          if (hit && hit.cik) {
            cik = hit.cik;
            sec = await cuProfile(cik);
            companyRef.kind = "sec";
            companyRef.cik = cik;
            companyRef.symbol = ticker;
            companyRef.name = (sec && sec.company && sec.company.name) || deal.name;
          }
        } catch {
          sec = null;
        }
      }
      if (!sec && ysym) {
        try {
          const g = await cuGlobalProfile(ysym);
          if (g && g.status === "connected") {
            yahoo = g;
            if (!companyRef.kind) {
              companyRef.kind = "global";
              companyRef.symbol = ysym;
              companyRef.name = (g.company && g.company.name) || deal.name;
            }
          }
        } catch {
          yahoo = null;
        }
      }
      const overviewSrc = (sec && sec.overview) || (yahoo && yahoo.overview) || null;
      const hq = overviewSrc && overviewSrc.headquarters ? overviewSrc.headquarters : null;
      const company = {
        name: companyRef.name || deal.name,
        legalName: (overviewSrc && overviewSrc.legalName) || deal.name,
        ticker,
        exchange: deal.exchange,
        country: deal.country,
        hq: hq ? [hq.street, hq.city, hq.region, hq.zip, hq.country].filter(Boolean).join(", ") : "",
        website: (overviewSrc && overviewSrc.website) || "",
        sector: (overviewSrc && overviewSrc.sicDescription) || "",
        description: (overviewSrc && overviewSrc.description) || "",
        entityType: (overviewSrc && (overviewSrc.entityType || overviewSrc.entityCategory)) || "",
        jurisdiction: (overviewSrc && overviewSrc.jurisdiction) || "",
        registry: yahoo && yahoo.company && yahoo.company.lei ? "GLEIF" : sec ? "SEC EDGAR" : "",
        lei: (yahoo && yahoo.company && yahoo.company.lei) || "",
        universe: companyRef,
        status: companyRef.kind ? "connected" : "not-found",
        note: companyRef.kind
          ? sec
            ? "Company record loaded from SEC EDGAR through Company Universe."
            : "Company record loaded from Yahoo Finance and GLEIF through Company Universe."
          : "No listed company record was found yet in SEC EDGAR or Yahoo Finance for this IPO. The company may not have a listing ticker in those sources.",
      };
      let fin = { available: false, error: "No connected source returned financial statements for this company.", source: "", currency: deal.currency || "", provider: "" };
      let history = [];
      const finSec = sec && sec.financials;
      const finYahoo = yahoo && yahoo.financials;
      if (finSec && finSec.available) {
        fin = { ...finSec, provider: "SEC EDGAR XBRL company facts" };
        if (cik) history = await secHistory(cik);
      } else if (finYahoo && finYahoo.available) {
        fin = { ...finYahoo, provider: "Yahoo Finance annual fundamentals" };
        if (ysym) history = await yahooHistory(ysym);
      } else {
        const why = (finSec && finSec.error) || (finYahoo && finYahoo.error) || "";
        fin = { ...fin, error: why || fin.error };
      }
      if (cik && !history.length) history = await secHistory(cik);
      if (!history.length && ysym && fin.provider !== "SEC EDGAR XBRL company facts") history = await yahooHistory(ysym);
      const val = valuation(deal, fin);

      /* ---------- subscription ---------- */
      const subscription = await buildSubscription(deal, isIndia, env);

      /* ---------- ownership (loaded separately in the Ownership tab) ---------- */
      const ownership = {
        available: false,
        deferred: true,
        entity: null,
        parents: [],
        children: [],
        childrenTotal: 0,
        matchedBy: "",
        percentagesPublished: false,
        shareholding: {
          available: false,
          note: "Promoter holding, public holding, pre-IPO investors, anchor investors, lock-in periods and pre/post-IPO shareholding are not in the connected data feeds.",
        },
        note: "Ownership control links load in the Ownership tab.",
      };
      /* ---------- listing performance (loaded separately in the Performance tab) ---------- */
      const perf = { available: false, deferred: true, priceStatus: "unavailable", note: "Listing performance loads in the Listing Performance tab." };

      /* ---------- documents and risk ---------- */
      const docs = [];
      let edgarStatus = "not-applicable";
      let edgarNote = "";
      if (isIndia) {
        docs.push(
          { group: "Official portals", form: "NSE", date: deal.closeDate || deal.openDate || "", title: "NSE current and forthcoming IPO issues", url: deal.sourceUrl || "https://www.nseindia.com/market-data/all-upcoming-issues-ipo", source: "NSE India" },
          { group: "Official portals", form: "BSE", date: "", title: "BSE public issues (DRHP, RHP and issue documents)", url: "https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx", source: "BSE India" },
          { group: "Official portals", form: "SEBI", date: "", title: "SEBI public issues filings", url: "https://www.sebi.gov.in/filings/public-issues.html", source: "SEBI" },
        );
        edgarStatus = "not-applicable";
        edgarNote = "DRHP, RHP and prospectus text are not included in the connected NSE feed. Use the official NSE, BSE and SEBI links to read the source documents.";
      } else {
        const ed = await edgarDocs(deal.name);
        edgarStatus = ed.status;
        edgarNote = ed.status === "connected"
          ? `${ed.documents.length} IPO-related document${ed.documents.length === 1 ? "" : "s"} found by SEC EDGAR full-text search. Registration statements (S-1/F-1) are the US equivalent of a DRHP; 424B prospectuses are the final prospectus.`
          : `SEC EDGAR full-text search failed: ${ed.message || "unavailable"}.`;
        for (const d of ed.documents) docs.push({ group: "SEC EDGAR document", ...d, source: "SEC EDGAR full-text search" });
        const seen = new Set(docs.map((d) => d.url));
        for (const f of ((sec && sec.filings) || []).slice(0, 8)) {
          if (seen.has(f.url)) continue;
          docs.push({ group: "SEC filing", form: f.form, date: f.date, title: f.title || f.form, url: f.url, source: "SEC EDGAR" });
          seen.add(f.url);
        }
      }
      const riskCategories = [
        ["business", "Business risks"],
        ["financial", "Financial risks"],
        ["litigation", "Legal proceedings and outstanding litigation"],
        ["regulatory", "Regulatory risks"],
        ["customer", "Customer concentration"],
        ["supplier", "Supplier concentration"],
        ["related-party", "Related-party transactions"],
        ["promoter", "Promoter-related concerns"],
        ["proceeds", "Use of IPO proceeds"],
        ["ofs", "Offer for sale (OFS) details"],
        ["competition", "Competitive threats"],
      ].map(([key, label]) => ({ key, label, status: "not_extracted", where: "DRHP / RHP / prospectus text" }));
      const flags = [];
      const pushFlag = (severity, label, evidence) => flags.push({ severity, label, evidence });
      if (fin.available) {
        const rev = fin.revenue && fin.revenue.value;
        const ni = fin.netIncome && fin.netIncome.value;
        const ta = fin.totalAssets && fin.totalAssets.value;
        const tl = fin.totalLiabilities && fin.totalLiabilities.value;
        const eq = fin.stockholdersEquity && fin.stockholdersEquity.value;
        if (ni != null && ni < 0) pushFlag("high", "Net loss in the latest annual period", `Net income ${fmtNum(ni)}${fin.currency ? " " + fin.currency : ""} (FY ${(fin.netIncome && fin.netIncome.fy) || "n/a"})`);
        if (tl != null && ta != null && ta > 0) {
          if (tl > ta) pushFlag("high", "Total liabilities exceed total assets", `Liabilities ${fmtNum(tl)} vs assets ${fmtNum(ta)} (${fin.currency})`);
          else if (tl / ta > 0.7) pushFlag("medium", "High leverage: liabilities are over 70% of assets", `Liabilities/assets = ${((tl / ta) * 100).toFixed(1)}%`);
        }
        if (eq != null && eq < 0) pushFlag("high", "Negative shareholders' equity", `Equity ${fmtNum(eq)} (${fin.currency})`);
        if (rev != null && rev > 0 && ni != null && ni / rev < 0.05) pushFlag("medium", "Thin or negative net margin", `Net margin ${((ni / rev) * 100).toFixed(1)}%`);
        const withRev = history.filter((h) => typeof h.revenue === "number");
        if (withRev.length >= 2 && withRev[0].revenue > 0) {
          const growth = ((withRev[1].revenue - withRev[0].revenue) / Math.abs(withRev[0].revenue)) * 100;
          if (growth < 0) pushFlag("medium", "Revenue declined year over year", `${withRev[0].fy}: ${fmtNum(withRev[0].revenue)} → ${withRev[1].fy}: ${fmtNum(withRev[1].revenue)}`);
        }
      } else {
        pushFlag("medium", "Financial statements were not available from the connected sources", fin.error || "No annual figures returned");
      }
      if (!deal.priceHigh || deal.priceLow == null) pushFlag("low", "Price band not announced in the connected feed", "Price band is not set for this deal yet.");
      if (deal.offerValueEstimated) pushFlag("low", "Issue size is an estimate", "NSE feed reports shares and price band only; the offer value is shares × band high.");
      const priceBandGap = !deal.priceHigh || deal.priceLow == null;
      const risk = {
        extracted: false,
        extractionNote: "Automatic extraction of risk paragraphs from DRHP/RHP/prospectus text is not connected yet. The categories below are a reading checklist linked to the official documents. The calculated indicators come only from the loaded data.",
        categories: riskCategories,
        calculatedIndicators: flags,
        useOfProceeds: deal.issueType && /fresh/i.test(deal.issueType)
          ? `The feed labels this issue as “${deal.issueType}”. The fresh-issue amount and the use of proceeds are not published in the connected feed. Read the RHP/prospectus.`
          : "Use of IPO proceeds is not published in the connected feed. Read the DRHP/RHP/prospectus.",
        ofs: deal.issueType
          ? `Issue type from the feed: ${deal.issueType}. The offer-for-sale amount is not split out in the connected feed.`
          : "Offer-for-sale details are not published in the connected feed. Read the DRHP/RHP/prospectus.",
        priceBandGap,
      };
      const score = scoreIpo({ deal, fin, history, val, risk, ownership });
      const sources = [
        { name: deal.source || "IPO calendar feed", url: deal.sourceUrl || "", status: "delayed", fetchedAt: deal.fetchedAt || "", role: "Issue details, dates and subscription" },
      ];
      if (sec) {
        sources.push({ name: "SEC EDGAR company submissions", url: `https://data.sec.gov/submissions/CIK${cik}.json`, status: "connected", fetchedAt: (sec.fetchedAt || ""), role: "Company profile and filings" });
        if (fin.provider === "SEC EDGAR XBRL company facts") sources.push({ name: "SEC EDGAR XBRL company facts", url: `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, status: "connected", fetchedAt: (sec.fetchedAt || ""), role: "Annual financial statements" });
      }
      if (yahoo) {
        sources.push({ name: "Yahoo Finance listing and annual fundamentals", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ysym)}`, status: "connected", fetchedAt: yahoo.fetchedAt || "", role: "Company listing, annual financials and price" });
      }
      if (!isIndia) sources.push({ name: "SEC EDGAR full-text search", url: "https://www.sec.gov/edgar/search/", status: edgarStatus === "connected" ? "connected" : "unavailable", fetchedAt: new Date().toISOString(), role: "DRHP/RHP equivalent documents" });
      if (isIndia && subscription.available) sources.push({ name: subscription.source, url: subscription.sourceUrl, status: "delayed", fetchedAt: subscription.fetchedAt || "", role: "Category-wise and daily subscription" });
      return {
        status: "connected",
        view: "profile",
        fetchedAt: new Date().toISOString(),
        writes: 0,
        deal,
        issue: {
          priceBand: deal.priceText || "Not announced",
          priceLow: deal.priceLow,
          priceHigh: deal.priceHigh,
          priceMid: deal.priceMid,
          issueSize: deal.offerValue,
          issueSizeEstimated: deal.offerValueEstimated,
          shares: deal.shares,
          lotSize: { value: null, note: "Lot size is not published in the connected feeds." },
          registrar: { value: "", note: "Registrar is not published in the connected feeds. Check the official issue documents." },
          freshVsOfs: deal.issueType
            ? { text: deal.issueType, note: "The feed reports the issue type label only. The fresh-issue and OFS amounts are not split out." }
            : { text: "", note: "Fresh issue versus offer-for-sale split is not published in the connected feed." },
          officialLinks: deal.sourceUrl ? [{ name: isIndia ? "NSE issue list" : "Nasdaq IPO calendar", url: deal.sourceUrl }] : [],
        },
        company,
        financials: fin,
        financialHistory: history,
        valuation: val,
        subscription,
        ownership,
        performance: perf,
        documents: { status: edgarStatus, note: edgarNote, items: docs },
        risk,
        score,
        sources: sources.filter((s) => s.url || s.name),
        notes: [
          "Data status labels: connected = a public source returned it in this request; delayed = provider snapshot or daily market data; historical = past event records; calculated = an AKVERSE calculation from loaded data; unavailable = not published by the connected sources.",
          "Nothing here is investment advice. Check the official DRHP/RHP/prospectus before any decision.",
        ],
      };
    });
  }

  /** Subscription Intelligence for one IPO (separate light request, fresh NSE snapshot). */
  async function subscriptionView(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(String(id || ""))) return { status: "error", message: "id must be a valid IPO deal id" };
    return cachedJson(`ipo-intel:sub:${id}`, 3 * 60_000, false, async () => {
      const found = await findDeal(id, env);
      if (!found) return { status: "not-found", view: "subscription", fetchedAt: new Date().toISOString(), writes: 0, message: "No IPO deal with this id is in the loaded calendar window or the NSE feed." };
      const deal = found.deal;
      const subscription = await buildSubscription(deal, deal.countryIso === "IND", env);
      const sources = subscription.available
        ? [{ name: subscription.source, url: subscription.sourceUrl, status: "delayed", fetchedAt: subscription.fetchedAt || "", role: "Category-wise and daily subscription" }]
        : [{ name: "NSE India issue information", url: subscription.sourceUrl || "https://www.nseindia.com/market-data/all-upcoming-issues-ipo", status: "unavailable", fetchedAt: new Date().toISOString(), role: "No subscription figure returned" }];
      return { status: "connected", view: "subscription", fetchedAt: new Date().toISOString(), writes: 0, id: deal.id, subscription, sources };
    });
  }

  /** Ownership control links for one IPO (separate request to stay under subrequest limits). */
  async function ownershipView(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(String(id || ""))) return { status: "error", message: "id must be a valid IPO deal id" };
    return cachedJson(`ipo-intel:ownership:${id}`, 30 * 60_000, false, async () => {
      const found = await findDeal(id, env);
      if (!found) return { status: "not-found", view: "ownership", fetchedAt: new Date().toISOString(), writes: 0, message: "No IPO deal with this id is in the loaded calendar window or the NSE feed." };
      const deal = found.deal;
      const isIndia = deal.countryIso === "IND";
      const ticker = String(deal.ticker || "").toUpperCase();
      const ysym = ticker ? (isIndia ? `${ticker}.NS` : ticker) : "";
      let ownEntity = null;
      if (!isIndia && ticker) {
        try {
          const map = await secTickerMap();
          const hit = map && map[ticker];
          if (hit && hit.cik) ownEntity = await cuOwnership(hit.cik).catch(() => null);
        } catch {
          ownEntity = null;
        }
      }
      if (!ownEntity && ysym) ownEntity = await cuGlobalOwnership(ysym).catch(() => null);
      const ownership = ownEntity && ownEntity.status === "connected" && ownEntity.entity
        ? {
            available: true,
            source: "GLEIF control records",
            sourceUrl: ownEntity.sourceUrl || (ownEntity.source && ownEntity.source.url) || "",
            fetchedAt: ownEntity.fetchedAt || "",
            matchedBy: ownEntity.matchedBy || "",
            entity: ownEntity.entity,
            parents: ownEntity.parents || [],
            children: (ownEntity.children || []).slice(0, 12),
            childrenTotal: ownEntity.childrenTotal || 0,
            percentagesPublished: false,
            shareholding: {
              available: false,
              note: "Promoter holding, public holding, pre-IPO investors, anchor investors, lock-in periods and pre/post-IPO shareholding are published in the RHP and exchange filings. They are not in the connected data feeds.",
            },
            note: "Control links come from GLEIF (parent and subsidiary relationships). GLEIF does not publish ownership percentages.",
          }
        : {
            available: false,
            entity: null,
            parents: [],
            children: [],
            childrenTotal: 0,
            matchedBy: "",
            percentagesPublished: false,
            shareholding: {
              available: false,
              note: "Promoter holding, public holding, pre-IPO investors, anchor investors, lock-in periods and pre/post-IPO shareholding are not in the connected data feeds.",
            },
            note: "No GLEIF entity match was found for this company, so control links are not shown.",
          };
      const sources = ownership.available
        ? [{ name: "GLEIF legal entity record and control links", url: ownership.sourceUrl || "https://search.gleif.org/", status: "connected", fetchedAt: ownership.fetchedAt || "", role: "Ownership control links" }]
        : [{ name: "GLEIF legal entity registry", url: "https://search.gleif.org/", status: "unavailable", fetchedAt: new Date().toISOString(), role: "No entity match returned" }];
      return { status: "connected", view: "ownership", fetchedAt: new Date().toISOString(), writes: 0, id: deal.id, ownership, sources };
    });
  }

  /** Listing performance for one IPO (separate request to stay under subrequest limits). */
  async function performanceView(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(String(id || ""))) return { status: "error", message: "id must be a valid IPO deal id" };
    return cachedJson(`ipo-intel:perf:${id}`, 10 * 60_000, false, async () => {
      const found = await findDeal(id, env);
      if (!found) return { status: "not-found", view: "performance", fetchedAt: new Date().toISOString(), writes: 0, message: "No IPO deal with this id is in the loaded calendar window or the NSE feed." };
      const deal = found.deal;
      const isIndia = deal.countryIso === "IND";
      const ticker = String(deal.ticker || "").toUpperCase();
      const ysym = ticker ? (isIndia ? `${ticker}.NS` : ticker) : "";
      const perf = await performance(deal, ysym);
      const sources = perf.available
        ? [{ name: "Yahoo Finance chart API", url: perf.sourceUrl || "", status: "delayed", fetchedAt: new Date().toISOString(), role: "Listing price history and benchmark" }]
        : [{ name: "Yahoo Finance chart API", url: ysym ? `https://finance.yahoo.com/quote/${encodeURIComponent(ysym)}` : "", status: "unavailable", fetchedAt: new Date().toISOString(), role: "No price history returned" }];
      return { status: "connected", view: "performance", fetchedAt: new Date().toISOString(), writes: 0, id: deal.id, performance: perf, sources };
    });
  }

  function fmtNum(v) {
    if (v == null || !Number.isFinite(Number(v))) return "—";
    return Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }

  // __PART2__
  function pctChange(cur, prev) {
    if (cur == null || prev == null || !Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
    return ((cur - prev) / Math.abs(prev)) * 100;
  }

  /** Transparent rule-based score. Only components with data are scored. */
  function scoreIpo({ fin, history, val, risk, ownership }) {
    const comps = [];
    const band = (x, bands) => {
      for (const [limit, sc] of bands) if (x <= limit) return sc;
      return bands[bands.length - 1][1];
    };
    const add = (key, label, scores, evidence, missing) => {
      const valid = scores.filter((s) => s != null && Number.isFinite(s));
      const score = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null;
      comps.push({
        key,
        label,
        score,
        max: 100,
        weight: 1,
        status: score == null ? "not_assessed" : "scored",
        evidence,
        missing: score == null ? missing : "",
      });
    };
    const rev = fin && fin.revenue ? fin.revenue.value : null;
    const ni = fin && fin.netIncome ? fin.netIncome.value : null;
    const gp = fin && fin.grossProfit ? fin.grossProfit.value : null;
    const oi = fin && fin.operatingIncome ? fin.operatingIncome.value : null;
    const ta = fin && fin.totalAssets ? fin.totalAssets.value : null;
    const tl = fin && fin.totalLiabilities ? fin.totalLiabilities.value : null;
    const eq = fin && fin.stockholdersEquity ? fin.stockholdersEquity.value : null;
    const cash = fin && fin.cash ? fin.cash.value : null;
    const fcf = fin && fin.freeCashFlow ? fin.freeCashFlow.value : null;
    const fy = (fin && fin.revenue && fin.revenue.fy) || (fin && fin.netIncome && fin.netIncome.fy) || "latest";

    /* 1. Financial strength (net margin + equity ratio) */
    const fsEv = [];
    const fsScores = [];
    if (rev != null && rev > 0 && ni != null) {
      const margin = (ni / rev) * 100;
      fsEv.push(`Net margin FY ${fy}: ${margin.toFixed(1)}% (net income ${fmtNum(ni)} ÷ revenue ${fmtNum(rev)})`);
      fsScores.push(band(-margin, [[-20, 20], [-10, 45], [-5, 60], [-0, 75], [100, 90]]));
      // Re-map margin thresholds: >=20% -> 90, >=10% -> 75, >=5% -> 60, >=0% -> 45, <0% -> 20
      fsScores[fsScores.length - 1] = margin >= 20 ? 90 : margin >= 10 ? 75 : margin >= 5 ? 60 : margin >= 0 ? 45 : 20;
    }
    if (ta != null && ta > 0 && eq != null) {
      const ratio = (eq / ta) * 100;
      fsEv.push(`Equity ratio: ${ratio.toFixed(1)}% (equity ${fmtNum(eq)} ÷ assets ${fmtNum(ta)})`);
      fsScores.push(ratio >= 50 ? 90 : ratio >= 30 ? 70 : ratio >= 15 ? 50 : ratio >= 0 ? 30 : 10);
    }
    add("financialStrength", "Financial strength", fsScores, fsEv, "No revenue, net income, assets or equity figures were returned by the connected sources.");

    /* 2. Business quality (gross margin or operating margin) */
    const bqEv = [];
    const bqScores = [];
    if (rev != null && rev > 0 && gp != null) {
      const gm = (gp / rev) * 100;
      bqEv.push(`Gross margin: ${gm.toFixed(1)}% (gross profit ${fmtNum(gp)} ÷ revenue ${fmtNum(rev)})`);
      bqScores.push(gm >= 40 ? 90 : gm >= 25 ? 75 : gm >= 15 ? 60 : gm >= 5 ? 45 : gm >= 0 ? 30 : 15);
    }
    if (rev != null && rev > 0 && oi != null) {
      const om = (oi / rev) * 100;
      bqEv.push(`Operating margin: ${om.toFixed(1)}% (operating income ${fmtNum(oi)} ÷ revenue ${fmtNum(rev)})`);
      bqScores.push(om >= 25 ? 90 : om >= 15 ? 75 : om >= 8 ? 60 : om >= 0 ? 45 : 20);
    }
    add("businessQuality", "Business quality", bqScores, bqEv, "Gross profit and operating income are not published in the connected data for this company.");

    /* 3. Revenue and profit growth */
    const grEv = [];
    const grScores = [];
    const revHist = (history || []).filter((h) => typeof h.revenue === "number");
    if (revHist.length >= 2) {
      const g = pctChange(revHist[0].revenue, revHist[1].revenue);
      if (g != null) {
        grEv.push(`Revenue growth ${revHist[1].fy} → ${revHist[0].fy}: ${g.toFixed(1)}% (${fmtNum(revHist[1].revenue)} → ${fmtNum(revHist[0].revenue)})`);
        grScores.push(g >= 30 ? 90 : g >= 15 ? 75 : g >= 5 ? 60 : g >= 0 ? 45 : 25);
      }
    }
    const niHist = (history || []).filter((h) => typeof h.netIncome === "number");
    if (niHist.length >= 2) {
      const g = pctChange(niHist[0].netIncome, niHist[1].netIncome);
      if (g != null) {
        grEv.push(`Net income growth ${niHist[1].fy} → ${niHist[0].fy}: ${g.toFixed(1)}% (${fmtNum(niHist[1].netIncome)} → ${fmtNum(niHist[0].netIncome)})`);
        grScores.push(g >= 30 ? 90 : g >= 15 ? 75 : g >= 5 ? 60 : g >= 0 ? 45 : 25);
      }
    }
    add("growth", "Revenue and profit growth", grScores, grEv, "At least two years of annual revenue or net income are needed. The connected source returned fewer years.");

    /* 4. Valuation */
    const valEv = [];
    const valScores = [];
    const pe = val && val.peAtIssue && val.peAtIssue.value;
    const pb = val && val.pbAtIssue && val.pbAtIssue.value;
    if (pe != null) {
      valEv.push(`P/E at issue price: ${pe.toFixed(1)}×`);
      valScores.push(pe <= 15 ? 85 : pe <= 25 ? 70 : pe <= 40 ? 50 : pe <= 60 ? 35 : 20);
    } else if (val && val.peAtIssue && val.peAtIssue.value === null) {
      valEv.push("P/E at issue: not meaningful (reported EPS is zero or negative)");
      valScores.push(20);
    }
    if (pb != null) {
      valEv.push(`P/B at issue price: ${pb.toFixed(2)}×`);
      valScores.push(pb <= 1 ? 85 : pb <= 3 ? 65 : pb <= 6 ? 45 : 25);
    }
    if (!valScores.length) valScores.push(null);
    add("valuation", "Valuation", valScores, valEv, "No EPS or book value was available to calculate an issue valuation multiple. Peer multiples are not in the connected feeds.");

    /* 5. Debt and cash flow */
    const dcEv = [];
    const dcScores = [];
    if (ta != null && ta > 0 && tl != null) {
      const lev = (tl / ta) * 100;
      dcEv.push(`Liabilities/assets: ${lev.toFixed(1)}% (liabilities ${fmtNum(tl)} ÷ assets ${fmtNum(ta)})`);
      dcScores.push(lev <= 30 ? 85 : lev <= 50 ? 70 : lev <= 70 ? 50 : lev <= 90 ? 30 : 15);
    }
    if (cash != null) dcEv.push(`Cash and equivalents: ${fmtNum(cash)} ${fin.currency || ""}`);
    if (fcf != null) {
      dcEv.push(`Operating cash flow proxy (free cash flow from source): ${fmtNum(fcf)} ${fin.currency || ""}`);
      dcScores.push(fcf > 0 ? 80 : 30);
    }
    add("debtCashFlow", "Debt and cash-flow position", dcScores, dcEv, "Balance sheet and cash-flow figures are not published in the connected sources for this company.");

    /* 6. Industry position — never guessed */
    add("industryPosition", "Industry position", [], [], "Industry, market share and competitive position are not published in the connected IPO feeds.");

    /* 7. Corporate governance — never guessed */
    add("governance", "Corporate governance", [], ownership && ownership.available ? ["GLEIF legal entity record matched; this confirms the registered entity only and is not a governance rating."] : [], "Board, auditor, promoter and governance records are not in the connected sources.");

    /* 8. Risk exposure from calculated indicators */
    const flags = (risk && risk.calculatedIndicators) || [];
    const riskScores = [];
    const riskEv = [];
    if (fin && fin.available) {
      let s = 100;
      for (const f of flags) {
        riskEv.push(`${f.severity.toUpperCase()}: ${f.label} — ${f.evidence}`);
        if (f.severity === "high") s -= 25;
        else if (f.severity === "medium") s -= 12;
        else if (f.severity === "low") s -= 5;
      }
      riskScores.push(Math.max(10, Math.min(100, s)));
    }
    add("riskExposure", "Risk exposure", riskScores, riskEv, "Risk exposure is scored only when financial data is available. DRHP/RHP risk text is not extracted yet.");

    const scored = comps.filter((c) => c.status === "scored");
    const overall = scored.length ? Math.round(scored.reduce((a, c) => a + c.score * c.weight, 0) / scored.reduce((a, c) => a + c.weight, 0)) : null;
    return {
      overall,
      scale: "0–100",
      completeness: Math.round((scored.length / comps.length) * 100),
      scoredComponents: scored.length,
      totalComponents: comps.length,
      components: comps,
      missing: comps.filter((c) => c.status !== "scored").map((c) => `${c.label}: ${c.missing}`),
      methodology: [
        "Eight components are defined. Each is scored 0–100 from explicit thresholds applied to loaded data only; equal weights are used.",
        "Financial strength: net margin (≥20% = 90, ≥10% = 75, ≥5% = 60, ≥0% = 45, below 0 = 20) and equity/assets (≥50% = 90, ≥30% = 70, ≥15% = 50, ≥0% = 30, negative = 10), averaged.",
        "Business quality: gross margin (≥40% = 90, ≥25% = 75, ≥15% = 60, ≥5% = 45, ≥0% = 30, negative = 15) and operating margin (≥25% = 90, ≥15% = 75, ≥8% = 60, ≥0% = 45, negative = 20), averaged.",
        "Growth: year-over-year revenue and net income change (≥30% = 90, ≥15% = 75, ≥5% = 60, ≥0% = 45, negative = 25), averaged when two years exist.",
        "Valuation: P/E at issue (≤15 = 85, ≤25 = 70, ≤40 = 50, ≤60 = 35, above 60 = 20, loss-making = 20) and P/B (≤1 = 85, ≤3 = 65, ≤6 = 45, above 6 = 25), averaged when calculable.",
        "Debt and cash flow: liabilities/assets (≤30% = 85, ≤50% = 70, ≤70% = 50, ≤90% = 30, above 90% = 15) and positive free cash flow (80) versus negative (30), averaged when present.",
        "Industry position and corporate governance are not scored because the connected sources do not publish the inputs.",
        "Risk exposure: starts at 100 and subtracts 25 for a high, 12 for a medium and 5 for a low calculated risk indicator. It is scored only when financial data is available.",
        "The overall score is the average of scored components. Data completeness is scored components ÷ 8.",
      ],
      disclaimer: "This score is a structured summary of the loaded data, not a prediction of listing gains or investment returns. Missing components are left unscored rather than estimated.",
    };
  }

  /** Retrieval-based analyst: answers from the loaded profile only, with citations. No generative model is connected. */
  function aiAnswer(p, question) {
    const q = String(question || "").trim();
    const ql = q.toLowerCase();
    const deal = p.deal;
    const fin = p.financials;
    const val = p.valuation;
    const cur = fin.currency || deal.currency || "";
    const money = (v) => (v == null ? "not available" : `${fmtNum(v)} ${cur}`.trim());
    const citations = [];
    const cite = (name, url, asOf) => {
      const key = `${name}|${url}`;
      if (!citations.some((c) => `${c.name}|${c.url}` === key)) citations.push({ name, url: url || "", asOf: asOf || "" });
    };
    for (const s of p.sources || []) cite(s.name, s.url, s.fetchedAt || s.status || "");
    const facts = [];
    const calcs = [];
    const interp = [];
    const assumptions = [];
    let answer = "";
    const has = (re) => re.test(ql);
    const priceLine = deal.priceText || "price band not announced";
    const issueSize = deal.offerValue != null ? `${fmtNum(deal.offerValue)} ${deal.currency || ""}${deal.offerValueEstimated ? " (estimated from shares × band high by the feed; labelled)" : ""}` : "not published in the connected feed";
    const fy = (fin.revenue && fin.revenue.fy) || (fin.netIncome && fin.netIncome.fy) || (fin.assets && fin.assets.fy) || "latest";
    if (has(/profit|loss|net income|earning|financially/)) {
      if (fin.available) {
        facts.push(`Net income FY ${fy}: ${money(fin.netIncome && fin.netIncome.value)} (${fin.provider}).`);
        facts.push(`Revenue FY ${fy}: ${money(fin.revenue && fin.revenue.value)}.`);
        if (fin.netIncome && fin.netIncome.value != null) {
          answer = fin.netIncome.value >= 0
            ? `${deal.name} reported a profit in FY ${fy}: net income was ${money(fin.netIncome.value)} on revenue of ${money(fin.revenue && fin.revenue.value)}. This is reported data from ${fin.provider}.`
            : `${deal.name} reported a net loss in FY ${fy}: net income was ${money(fin.netIncome.value)} on revenue of ${money(fin.revenue && fin.revenue.value)}. This is reported data from ${fin.provider}.`;
        } else {
          answer = `The connected source has financial statements for ${deal.name}, but no net income figure was returned.`;
        }
        cite(fin.provider || "Financial source", (p.sources || []).find((s) => /XBRL|fundamentals/i.test(s.name))?.url || "", fy);
      } else {
        answer = `No annual financial statements are available from the connected sources for ${deal.name}. ${fin.error || ""} The answer is not estimated.`;
      }
    } else if (has(/valuation|expensive|cheap|p\/e|pe ratio|price.to.book|multiple/)) {
      if (val) {
        const pe = val.peAtIssue;
        const pb = val.pbAtIssue;
        facts.push(`Issue price used: ${val.issuePrice && val.issuePrice.value != null ? `${fmtNum(val.issuePrice.value)} ${val.currency}` : "not available"} (${val.issuePrice && val.issuePrice.basis}).`);
        if (pe && pe.value != null) calcs.push(`P/E at issue price: ${pe.value.toFixed(1)}× — ${pe.basis}.`);
        else if (pe && pe.note) facts.push(`P/E at issue: ${pe.note}`);
        if (pb && pb.value != null) calcs.push(`P/B at issue price: ${pb.value.toFixed(2)}× — ${pb.basis} (estimate).`);
        if (val.evSales && val.evSales.value != null) calcs.push(`EV/Sales at issue: ${val.evSales.value.toFixed(2)}× — ${val.evSales.basis} (estimate).`);
        answer = `Issue valuation for ${deal.name}: ${pe && pe.value != null ? `P/E about ${pe.value.toFixed(1)}× at the issue price` : pe && pe.note ? "P/E is not meaningful because reported EPS is zero or negative" : "P/E is not available"}${pb && pb.value != null ? `, P/B about ${pb.value.toFixed(2)}×` : ""}. Peer multiples are not published in the connected feeds, so a relative peer comparison is not possible here. ` + (val.ebitdaMultiple && val.ebitdaMultiple.note ? val.ebitdaMultiple.note : "");
      } else answer = "Valuation could not be calculated because no issue price or financial inputs were available.";
    } else if (has(/risk|danger|concern|red flag|biggest/)) {
      const flags = (p.risk && p.risk.calculatedIndicators) || [];
      const cats = (p.risk && p.risk.categories) || [];
      if (flags.length) {
        for (const f of flags) facts.push(`${f.severity.toUpperCase()} · ${f.label} — ${f.evidence}`);
      }
      answer = `Calculated risk indicators for ${deal.name} (from loaded data, not from DRHP text): ` + (flags.length ? flags.map((f) => `${f.label} (${f.severity})`).join("; ") + ". " : "none calculated. ") + `Risk paragraphs (business, financial, litigation, regulatory, customer/supplier concentration, related-party, promoter, use of proceeds, OFS, competition — ${cats.length} categories) are listed as a checklist, but automatic extraction from the DRHP/RHP is not connected yet. Read the linked documents.`;
      if (flags.length) cite("Calculated from loaded financial data", (p.sources || [])[0]?.url || "", p.fetchedAt);
    } else if (has(/fresh issue|fresh|raise|raising|proceeds|ofs|offer for sale|money/)) {
      facts.push(`Issue type from feed: ${deal.issueType || "not published"}.`);
      facts.push(`Issue size: ${issueSize}.`);
      answer = `Issue type: ${p.issue.freshVsOfs.text || "not published in the connected feed"}. ${p.issue.freshVsOfs.note} ${p.risk.useOfProceeds}`;
      if (deal.issueType) cite(deal.source || "IPO feed", deal.sourceUrl || "", deal.fetchedAt);
    } else if (has(/anchor|institutional|investor|promoter|shareholding|lock.?in|ownership/)) {
      const own = p.ownership;
      facts.push(`GLEIF ownership control links: ${own.available ? `${own.parents.length} parent link(s), ${own.childrenTotal} direct subsidiary record(s)` : "no GLEIF match"}.`);
      answer = `Anchor investors, promoter holding and pre/post-IPO shareholding are not in the connected feeds. They are published in the RHP and exchange filings linked in Documents. ${own.available ? `From GLEIF, the legal entity ${own.entity.legalName} (LEI ${own.entity.lei}) has ${own.parents.length} parent link(s) and ${own.childrenTotal} direct subsidiary record(s); GLEIF does not publish ownership percentages.` : "No GLEIF control links were found for this company."} ${own.shareholding ? own.shareholding.note : ""}`;
    } else if (has(/rhp|drhp|prospectus|document|filing|s-1|annual report/)) {
      const items = (p.documents && p.documents.items) || [];
      for (const d of items.slice(0, 5)) facts.push(`${d.form || d.group}: ${d.title}${d.date ? ` (${d.date})` : ""} — ${d.url}`);
      answer = `${p.documents.note} ${items.length ? `Documents loaded: ${items.length}. The first few are listed in the facts with their links.` : "No documents were returned for this IPO."}`;
      if (items.length) cite(p.documents.items[0].source || "Official document", p.documents.items[0].url, p.documents.items[0].date || "");
    } else if (has(/compare|versus| vs /)) {
      answer = "Use the Compare Lab tab in this module. It compares up to four IPOs on issue size, price band, revenue, profit, margins, debt, valuation, subscription, fresh issue/OFS labels, calculated risk indicators and listing performance, with each value citing its source. Comparing two IPOs here would need both profiles loaded; the Compare Lab does that directly from the stored data.";
    } else if (has(/business model|what does|business|company do|about the company/)) {
      const c = p.company;
      facts.push(`Sector (SEC SIC): ${c.sector || "not published"}.`);
      facts.push(`Headquarters: ${c.hq || "not published in the connected data"}.`);
      answer = c.description
        ? `${c.name}: ${c.description.slice(0, 700)}${c.description.length > 700 ? "…" : ""} (business description from SEC EDGAR filings metadata).`
        : `${c.name} is an IPO issuer on ${deal.exchange || "the exchange"} (${deal.country || "country not published"}), raising funds at ${priceLine}. A full business model description is not in the connected feeds for this company. ${c.sector ? `SEC sector: ${c.sector}.` : ""} Read the DRHP/RHP/prospectus in Documents for the business model.`;
      if (c.description) cite("SEC EDGAR company profile", `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${c.universe.cik}&type=S-1`, "company record");
    } else if (has(/summar|statement|revenue|assets|liabilit|equity|cash|balance|debt|margin/)) {
      if (fin.available) {
        facts.push(`Revenue FY ${fy}: ${money(fin.revenue && fin.revenue.value)}.`);
        facts.push(`Net income FY ${fy}: ${money(fin.netIncome && fin.netIncome.value)}.`);
        facts.push(`Total assets: ${money(fin.totalAssets && fin.totalAssets.value)}; total liabilities: ${money(fin.totalLiabilities && fin.totalLiabilities.value)}; shareholders' equity: ${money(fin.stockholdersEquity && fin.stockholdersEquity.value)}.`);
        facts.push(`Cash and equivalents: ${money(fin.cash && fin.cash.value)}${fin.freeCashFlow && fin.freeCashFlow.value != null ? `; free cash flow: ${money(fin.freeCashFlow.value)}` : ""}.`);
        answer = `Financial summary for ${deal.name} from ${fin.provider}, reporting currency ${cur || "n/a"}, latest annual period FY ${fy}: revenue ${money(fin.revenue && fin.revenue.value)}, net income ${money(fin.netIncome && fin.netIncome.value)}, total assets ${money(fin.totalAssets && fin.totalAssets.value)}, total liabilities ${money(fin.totalLiabilities && fin.totalLiabilities.value)}, shareholders' equity ${money(fin.stockholdersEquity && fin.stockholdersEquity.value)}, cash ${money(fin.cash && fin.cash.value)}. Values not returned by the source are marked not available and are not estimated.`;
        cite(fin.provider || "Financial source", (p.sources || []).find((s) => /XBRL|fundamentals/i.test(s.name))?.url || "", `FY ${fy}`);
      } else {
        answer = `No financial statements are available from the connected sources for ${deal.name}. ${fin.error || ""}`;
      }
    } else if (has(/investigate|before.*decid|what should|checklist|due diligence/)) {
      answer = `Before deciding, check these items for ${deal.name}: (1) read the DRHP/RHP/prospectus risk factors and use of proceeds; (2) check the fresh issue versus OFS split and promoter dilution; (3) check the shareholding pattern, anchor investors and lock-in periods; (4) check the revenue, profit, margin, debt and cash-flow trend across years; (5) compare valuation multiples with listed peers; (6) check litigation, related-party transactions and customer/supplier concentration; (7) check subscription demand and listing terms. Items not in the connected feeds are marked unavailable and linked to the official documents.`;
    } else if (has(/subscription|subscribed|oversubscrib|qib|nii|retail|demand/)) {
      const s = p.subscription || {};
      if (s.available) {
        const catLine = (s.categories || []).filter((c) => c.value != null).map((c) => `${c.name} ${fmtNum(c.value)}×`).join(", ");
        const hist = s.history || [];
        facts.push(`Total subscription: ${fmtNum(s.total)}× (${s.source || "NSE India"}).`);
        if (catLine) facts.push(`Category-wise subscription: ${catLine}.`);
        if (s.consolidated && s.consolidated.available) facts.push(`Consolidated (NSE + BSE) total: ${fmtNum(s.consolidated.total)}×.`);
        if (hist.length) facts.push(`Daily snapshots: ${hist.map((h) => `${h.date} ${h.total != null ? `${fmtNum(h.total)}×` : "—"}`).join("; ")}.`);
        answer = `${deal.name} subscription demand: total ${fmtNum(s.total)}× (${s.statusLabel || "NSE snapshot"}). ${catLine ? `Category-wise: ${catLine}.` : "Category-wise figures were not returned for this issue."} ${hist.length ? `Daily snapshots recorded: ${hist.length} day(s), latest ${hist[hist.length - 1].date} at ${fmtNum(hist[hist.length - 1].total)}×.` : "No daily snapshots are stored yet."} ${s.historyNote || ""}`;
        cite(s.source || "NSE India", s.sourceUrl || "", s.fetchedAt || "");
      } else {
        answer = `No subscription demand is available from the connected sources for ${deal.name}. ${s.statusLabel || ""}`;
      }
    } else if (has(/simple|explain|what is|overview|this ipo|summary/)) {
      facts.push(`${deal.name} (${deal.ticker || "no ticker"}) — ${deal.exchange || "exchange not published"}, ${deal.country || ""}.`);
      facts.push(`Stage: ${deal.stageLabel}. Price band: ${priceLine}. Issue size: ${issueSize}.`);
      facts.push(`Dates: ${[deal.openDate && `opens ${deal.openDate}`, deal.closeDate && `closes ${deal.closeDate}`, deal.listingDate && `listed/priced ${deal.listingDate}`, deal.expectedDate && `expected ${deal.expectedDate}`].filter(Boolean).join("; ") || "not published in the connected feed"}.`);
      answer = `${deal.name} is ${deal.stageLabel === "LISTED" || deal.stageLabel === "RECENTLY LISTED" ? "a listed" : "an"} IPO on ${deal.exchange || "the exchange"} (${deal.country || "country not published"}). Status: ${deal.stageLabel}. Price band: ${priceLine}. Issue size: ${issueSize}. Financial statements: ${fin.available ? `available from ${fin.provider}` : "not available from the connected sources"}. ${p.subscription.available ? `Latest total subscription: ${p.subscription.total.toFixed(2)} times (NSE snapshot).${(p.subscription.categories || []).some((c) => c.value != null) ? ` Category-wise: ${(p.subscription.categories || []).filter((c) => c.value != null).map((c) => `${c.name} ${fmtNum(c.value)}×`).join(", ")}.` : ""}` : "No subscription figure is available."} ${p.performance.available && p.performance.currentPrice != null ? `Latest price ${fmtNum(p.performance.currentPrice)} ${p.performance.currency} (${p.performance.priceStatusLabel}).` : ""}`;
      cite(deal.source || "IPO feed", deal.sourceUrl || "", deal.fetchedAt);
    } else {
      answer = `I can answer from the loaded data for ${deal.name}: overview, profitability, financial summary, valuation, risks, fresh issue/OFS, anchor investors/shareholding, documents (RHP/S-1), and what to investigate. I do not use a generative model, so I only state facts, calculations and gaps from the connected sources. Try one of the suggested questions.`;
    }
    const missing = [];
    if (!fin.available) missing.push("Annual financial statements are not available from the connected sources.");
    if (!p.subscription.available) missing.push("Subscription demand is not published in the connected feed.");
    if (!p.ownership.available) missing.push("Ownership control links are not part of this analyst view; open the Ownership tab to load them.");
    if (!p.ownership.shareholding.available) missing.push("Promoter/shareholding pattern and anchor investors are not in the connected feeds.");
    if (!(p.risk.categories || []).every((c) => c.status === "extracted")) missing.push("DRHP/RHP risk extraction is not connected; only calculated indicators are shown.");
    if (!p.documents.items.some((d) => /S-1|F-1|424B|DRHP|RHP|prospectus/i.test(`${d.form} ${d.title}`))) missing.push("No DRHP/RHP/prospectus document link was returned for this IPO.");
    assumptions.push("Answers use only data loaded for this IPO at the time shown. Nothing is inferred about investors, subscription categories or documents that the connected sources do not publish.");
    if (val && val.issuePrice && val.issuePrice.value != null) assumptions.push("Issue price calculations use the midpoint of the published price band.");
    calcs.push(...(answer && /P\/E|P\/B|EV\/Sales/.test(answer) ? [] : []));
    if (val && val.issueMarketCap && val.issueMarketCap.value != null) calcs.push(`Issue market capitalisation: ${fmtNum(val.issueMarketCap.value)} ${val.currency} (${val.issueMarketCap.basis}; estimate).`);
    return {
      status: "connected",
      view: "ai",
      mode: "retrieval-based",
      modeLabel: "Retrieval-based analyst · no generative model connected",
      question: q,
      answer,
      facts,
      calculations: calcs,
      interpretation: interp,
      assumptions,
      citations,
      missing,
      disclaimer: "Answers are built by rules from the loaded source data. They are not official company or regulatory statements, not AI-generated opinion and not investment advice. Verify with the official documents.",
      fetchedAt: new Date().toISOString(),
      writes: 0,
    };
  }

  /* ---------------- IPO LIFECYCLE ---------------- */

  const MILESTONE_SEQUENCE = [
    ["announcement", "IPO announcement"],
    ["drhp", "DRHP filing"],
    ["regulatory", "Regulatory observation or approval"],
    ["rhp", "RHP filing"],
    ["priceBand", "Price band announcement"],
    ["open", "IPO opening"],
    ["subscription", "Subscription updates"],
    ["close", "IPO closing"],
    ["allotment", "Allotment finalisation"],
    ["refund", "Refund initiation"],
    ["demat", "Demat credit"],
    ["listing", "Exchange listing"],
  ];

  /**
   * Builds the 12 IPO lifecycle milestones for one deal from connected data only.
   * Milestones that the connected feeds do not publish stay "unavailable".
   * Every IPO does not follow an identical sequence, so progress counts verified
   * milestones only and never assumes order or fills missing dates.
   */
  function buildLifecycle(deal, ctx) {
    const today = todayIso();
    const isIndia = deal.countryIso === "IND";
    const sub = (ctx && ctx.subscription) || {};
    const subHistory = Array.isArray(sub.history) ? sub.history : [];
    const lastSnap = subHistory.length ? subHistory[subHistory.length - 1] : null;
    const updatedAt = (ctx && ctx.fetchedAt) || deal.fetchedAt || new Date().toISOString();
    const withdrawn = deal.status === "withdrawn" || deal.stage === "withdrawn";
    const listed = ["listed", "recently-listed"].includes(deal.stage);
    const feedSource = { name: deal.source || "IPO calendar feed", url: deal.sourceUrl || "" };
    const portal = isIndia
      ? { name: "SEBI public issues / BSE / NSE", url: "https://www.sebi.gov.in/filings/public-issues.html" }
      : { name: "SEC EDGAR filings", url: "https://www.sec.gov/edgar/search/" };
    const statusFor = (date, cancelled = false) => {
      if (cancelled) return "cancelled";
      if (!date) return "unavailable";
      return date <= today ? "completed" : "upcoming";
    };
    const items = {};
    const put = (key, fields) => {
      items[key] = { key, ...fields, updatedAt };
    };

    /* 1. Announcement */
    put("announcement", {
      date: null,
      dateType: "none",
      status: withdrawn ? "cancelled" : "unavailable",
      description: withdrawn
        ? "The connected feed marks this IPO as withdrawn. A first verified public announcement date is not published in the connected feeds."
        : "The first verified public announcement date is not published in the connected feeds. Look for exchange and company filings.",
      source: feedSource,
    });

    /* 2. DRHP filing (US: S-1/F-1 registration statement) */
    const drhpDate = isIndia ? "" : deal.filedDate || "";
    put("drhp", {
      date: drhpDate || null,
      dateType: drhpDate ? "actual" : "none",
      status: statusFor(drhpDate),
      description: isIndia
        ? "The DRHP filing date is not published in the NSE feed. Read the DRHP on the SEBI, BSE or NSE public-issue portals."
        : drhpDate
          ? "Registration statement (S-1/F-1) filed with the SEC. The Nasdaq IPO calendar reports this as the filed date. In the US, the S-1/F-1 is the DRHP equivalent."
          : "No filing date is published in the connected feed. Check SEC EDGAR for a registration statement (S-1/F-1).",
      source: isIndia
        ? { name: "SEBI public issues", url: "https://www.sebi.gov.in/filings/public-issues.html" }
        : { name: "SEC EDGAR company filings", url: "https://www.sec.gov/edgar/search/" },
    });

    /* 3. Regulatory observation or approval */
    put("regulatory", {
      date: null,
      dateType: "none",
      status: withdrawn ? "cancelled" : "unavailable",
      description: isIndia
        ? "SEBI observation or approval dates are not published in the connected NSE feed. Check SEBI public-issue filings and the RHP."
        : "SEC effectiveness or approval dates are not published in the connected feeds. Check SEC EDGAR for effectiveness notices.",
      source: portal,
    });

    /* 4. RHP filing (US: 424B prospectus found by SEC EDGAR full-text search) */
    const rhpDate = isIndia ? "" : (ctx && ctx.rhpDate) || "";
    const rhpDoc = (ctx && ctx.rhpDoc) || null;
    put("rhp", {
      date: rhpDate || null,
      dateType: rhpDate ? "actual" : "none",
      status: statusFor(rhpDate),
      description: isIndia
        ? "The RHP filing date is not published in the NSE feed. Read the RHP on the SEBI, BSE or NSE public-issue portals."
        : rhpDate
          ? `Earliest 424B prospectus filing found by SEC EDGAR full-text search (${rhpDate}). The 424B prospectus is the US equivalent of an RHP.`
          : "No 424B prospectus was found by SEC EDGAR full-text search for this company. The RHP-equivalent date stays unavailable.",
      source: rhpDoc && rhpDoc.url
        ? { name: `${rhpDoc.form || "424B"} prospectus · SEC EDGAR`, url: rhpDoc.url }
        : { name: "SEC EDGAR full-text search", url: "https://www.sec.gov/edgar/search/" },
    });

    /* 5. Price band announcement */
    const hasBand = deal.priceLow != null || deal.priceHigh != null || (deal.priceText && !/not\s+(yet\s+)?(set|announced)/i.test(String(deal.priceText)));
    put("priceBand", {
      date: null,
      dateType: "none",
      status: hasBand ? "completed" : withdrawn ? "cancelled" : "upcoming",
      description: hasBand
        ? `Published price band: ${deal.priceText || `${deal.priceLow ?? ""}–${deal.priceHigh ?? ""}`}. The band announcement date is not published in the connected feed, so only the band value is shown.`
        : "No price band is published in the connected feed yet. The announcement date stays unavailable.",
      source: feedSource,
    });

    /* 6. IPO opening */
    const openDate = deal.openDate || "";
    put("open", {
      date: openDate || null,
      dateType: openDate ? "actual" : "none",
      status: withdrawn && !openDate ? "cancelled" : statusFor(openDate),
      description: openDate
        ? `Issue opens for public subscription on ${openDate}.`
        : isIndia
          ? "The opening date is not published in the connected NSE feed for this issue."
          : "The Nasdaq IPO calendar does not publish the subscription opening date for this deal.",
      source: feedSource,
    });

    /* 7. Subscription updates */
    let subDate = "";
    let subStatus = "unavailable";
    let subDesc = "";
    if (sub.available && (lastSnap || sub.total != null)) {
      subDate = lastSnap ? lastSnap.date : String(sub.fetchedAt || updatedAt).slice(0, 10);
      subStatus = "completed";
      subDesc = `Latest total subscription: ${fmtNum(sub.total)}× (${sub.unit || "times subscribed"}). ` + (subHistory.length
        ? `${subHistory.length} daily snapshot${subHistory.length === 1 ? "" : "s"} stored; latest on ${lastSnap.date}. A new snapshot is kept for each day, so earlier days are not overwritten.`
        : "Only a current category-wise snapshot is available; no daily snapshots are stored yet.");
    } else if (openDate && today < openDate) {
      subStatus = "upcoming";
      subDesc = `Subscription updates start when the issue opens on ${openDate}.`;
    } else {
      subDesc = isIndia
        ? "No subscription snapshot was returned for this issue yet. NSE does not publish a day-wise history API; the sync job stores one snapshot per day while the issue is open."
        : "The Nasdaq IPO calendar does not publish subscription demand for US listings, so subscription updates stay unavailable.";
    }
    put("subscription", {
      date: subDate || null,
      dateType: subDate ? "actual" : "none",
      status: subStatus,
      description: subDesc,
      source: sub.sourceUrl ? { name: sub.source || "NSE India issue information", url: sub.sourceUrl } : (isIndia ? { name: "NSE India issue information (ipo-detail)", url: "https://www.nseindia.com/market-data/all-upcoming-issues-ipo" } : feedSource),
    });

    /* 8. IPO closing */
    const closeDate = deal.closeDate || "";
    put("close", {
      date: closeDate || null,
      dateType: closeDate ? "actual" : "none",
      status: withdrawn && !(closeDate && closeDate <= today) ? "cancelled" : statusFor(closeDate),
      description: closeDate
        ? `Issue closes for public subscription on ${closeDate}.`
        : isIndia
          ? "The closing date is not published in the connected NSE feed for this issue."
          : "The Nasdaq IPO calendar does not publish the subscription closing date for this deal.",
      source: feedSource,
    });

    /* 9–11. Allotment, refund and demat: not published in the connected feeds */
    put("allotment", {
      date: null,
      dateType: "none",
      status: withdrawn ? "cancelled" : "unavailable",
      description: isIndia
        ? "Allotment finalisation dates are not published in the connected NSE feed. Check the registrar, NSE/BSE notices and the RHP for the basis of allotment."
        : "Allotment finalisation is not published in the Nasdaq IPO calendar. Check the company's 424B prospectus and exchange notices.",
      source: isIndia
        ? { name: "BSE public issues / NSE issue information", url: "https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx" }
        : { name: "SEC EDGAR filings", url: "https://www.sec.gov/edgar/search/" },
    });
    put("refund", {
      date: null,
      dateType: "none",
      status: withdrawn ? "cancelled" : "unavailable",
      description: isIndia
        ? "Refund initiation dates are not published in the connected NSE feed. Refund timelines are set out in the RHP; check exchange and registrar notices."
        : "Refund initiation is not applicable to or not published for US listings in the connected feeds.",
      source: portal,
    });
    put("demat", {
      date: null,
      dateType: "none",
      status: withdrawn ? "cancelled" : "unavailable",
      description: isIndia
        ? "Demat credit dates are not published in the connected NSE feed. Check the registrar and depository notices."
        : "Demat credit (book-entry delivery) dates are not published in the Nasdaq IPO calendar. Check exchange and transfer-agent notices.",
      source: portal,
    });

    /* 12. Exchange listing */
    let listDate = "";
    let listType = "none";
    let listStatus = "unavailable";
    let listDesc = "";
    if (withdrawn) {
      listDate = deal.withdrawDate || "";
      listType = listDate ? "actual" : "none";
      listStatus = "cancelled";
      listDesc = listDate
        ? `IPO withdrawn on ${listDate} (withdraw date from the IPO feed). It did not list.`
        : "IPO withdrawn according to the IPO feed. It did not list.";
    } else if (listed && deal.listingDate) {
      listDate = deal.listingDate;
      listType = "actual";
      listStatus = deal.listingDate <= today ? "completed" : "upcoming";
      listDesc = `Shares listed on ${deal.exchange || "the exchange"} on ${deal.listingDate}. Listing date from the IPO feed.`;
    } else if (!isIndia && deal.expectedDate) {
      listDate = deal.expectedDate;
      listType = "scheduled";
      if (deal.expectedDate < today) {
        listStatus = "delayed";
        listDesc = `The expected pricing/listing date (${deal.expectedDate}) has passed and the deal is not marked listed in the connected feed. It may be delayed or already priced outside this snapshot.`;
      } else {
        listStatus = "upcoming";
        listDesc = `Expected pricing/listing date: ${deal.expectedDate} (scheduled, from the Nasdaq IPO calendar).`;
      }
    } else {
      listDesc = isIndia
        ? "The NSE feed does not publish the listing date for this issue. Check NSE/BSE listing notices and the RHP."
        : "No listing date is published in the connected feed yet.";
    }
    put("listing", {
      date: listDate || null,
      dateType: listType,
      status: listStatus,
      description: listDesc,
      source: feedSource,
    });

    const milestones = MILESTONE_SEQUENCE.map(([key, name], i) => {
      const m = items[key] || {};
      const date = m.date || null;
      const dateType = date ? m.dateType || "actual" : "none";
      return {
        order: i + 1,
        key,
        name,
        date,
        dateType,
        dateLabel: !date ? "Not published" : dateType === "scheduled" ? "Scheduled" : "Actual",
        status: m.status || "unavailable",
        description: m.description || "",
        source: m.source || feedSource,
        updatedAt: m.updatedAt || updatedAt,
      };
    });
    const completed = milestones.filter((m) => m.status === "completed");
    const lastCompleted = [...milestones].reverse().find((m) => m.status === "completed") || null;
    const counts = { completed: 0, upcoming: 0, delayed: 0, cancelled: 0, unavailable: 0 };
    for (const m of milestones) counts[m.status] = (counts[m.status] || 0) + 1;
    const progress = {
      total: milestones.length,
      completed: completed.length,
      percent: Math.round((completed.length / milestones.length) * 100),
      counts,
      currentStage: withdrawn ? null : lastCompleted ? { key: lastCompleted.key, name: lastCompleted.name, order: lastCompleted.order, date: lastCompleted.date } : null,
      currentStageLabel: withdrawn ? "Withdrawn" : lastCompleted ? lastCompleted.name : "Not started",
      outcome: withdrawn ? "cancelled" : counts.delayed ? "delayed" : "",
      note: "Every IPO does not follow an identical regulatory sequence. Progress counts only milestones verified from connected sources. Milestones that the sources do not publish stay unavailable and are not estimated.",
    };
    return {
      milestones,
      progress,
      sources: [
        { name: deal.source || "IPO calendar feed", url: deal.sourceUrl || "", status: deal.fetchedAt ? "delayed snapshot" : "unavailable", fetchedAt: deal.fetchedAt || "", role: "Issue dates and status" },
        ...(sub.available ? [{ name: sub.source || "NSE India issue information", url: sub.sourceUrl || "", status: "delayed snapshot", fetchedAt: sub.fetchedAt || "", role: "Subscription milestone" }] : []),
        ...(rhpDoc && rhpDoc.url ? [{ name: "SEC EDGAR full-text search", url: rhpDoc.url, status: "connected", fetchedAt: updatedAt, role: "424B prospectus (RHP equivalent)" }] : []),
      ].filter((s) => s.name),
      notes: [
        "Status labels: completed = the dated event has occurred; upcoming = a scheduled date is in the future; delayed = a scheduled date passed without the event in the feed; cancelled = the IPO was withdrawn; unavailable = the connected sources do not publish this milestone.",
        "Milestone dates come from the connected feeds (Nasdaq IPO calendar, NSE India, SEC EDGAR) at the timestamps shown. Dates for milestones not published by those feeds are not invented.",
        "DRHP/RHP are Indian filing names. Their US equivalents are the S-1/F-1 registration statement and the 424B prospectus.",
      ],
    };
  }

  /** Lifecycle view for one IPO (own light request). */
  async function lifecycleView(id, env) {
    if (!/^[A-Za-z0-9_.\-]{2,120}$/.test(String(id || ""))) return { status: "error", message: "id must be a valid IPO deal id" };
    return cachedJson(`ipo-intel:life:${id}`, 3 * 60_000, false, async () => {
      const found = await findDeal(id, env);
      if (!found) return { status: "not-found", view: "lifecycle", fetchedAt: new Date().toISOString(), writes: 0, message: "No IPO deal with this id is in the loaded calendar window or the NSE feed." };
      const deal = found.deal;
      const isIndia = deal.countryIso === "IND";
      const subscription = await buildSubscription(deal, isIndia, env);
      let rhpDate = "";
      let rhpDoc = null;
      if (!isIndia) {
        const ed = await edgarDocs(deal.name);
        const forms = (ed.documents || [])
          .filter((d) => /^424B/.test(String(d.form || "")) && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")))
          .sort((a, b) => String(a.date).localeCompare(String(b.date)));
        if (forms.length) {
          rhpDate = forms[0].date;
          rhpDoc = forms[0];
        }
      }
      const fetchedAt = new Date().toISOString();
      const lifecycle = buildLifecycle(deal, { fetchedAt, subscription, rhpDate, rhpDoc });
      return { status: "connected", view: "lifecycle", fetchedAt, writes: 0, id: deal.id, deal, lifecycle, sources: lifecycle.sources };
    });
  }

  /** Milestone calendar across all deals in the loaded window (month or date range). */
  async function calendar(url, env) {
    const month = (url.searchParams.get("month") || "").trim();
    const from = (url.searchParams.get("from") || "").trim();
    const to = (url.searchParams.get("to") || "").trim();
    const monthOk = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
    const fromOk = /^\d{4}-\d{2}-\d{2}$/.test(from);
    const toOk = /^\d{4}-\d{2}-\d{2}$/.test(to);
    if (!monthOk && !(fromOk && toOk)) {
      return { status: "error", message: "month (YYYY-MM) or from+to (YYYY-MM-DD) is required" };
    }
    const { deals, sources } = await gather(env, 2, 2);
    const today = todayIso();
    const events = [];
    const push = (d, date, type, label, status, extra = {}) => {
      if (!date) return;
      events.push({
        id: `${d.id}:${type}:${date}`,
        date,
        type,
        label,
        status,
        dealId: d.id,
        dealName: d.name,
        ticker: d.ticker || "",
        exchange: d.exchange || "",
        country: d.country || "",
        stage: d.stage,
        stageLabel: d.stageLabel,
        ...extra,
      });
    };
    for (const d of deals) {
      const withdrawn = d.status === "withdrawn";
      const sched = (date) => (date <= today ? "completed" : "scheduled");
      if (d.openDate) push(d, d.openDate, "opening", "IPO opens", withdrawn ? "cancelled" : sched(d.openDate));
      if (d.closeDate) push(d, d.closeDate, "closing", "IPO closes", withdrawn && d.closeDate > today ? "cancelled" : sched(d.closeDate));
      if (d.filedDate) push(d, d.filedDate, "filing", d.countryIso === "IND" ? "DRHP filing" : "Registration statement filed", d.filedDate <= today ? "completed" : "scheduled");
      if (d.withdrawDate) push(d, d.withdrawDate, "withdrawn", "IPO withdrawn", "cancelled");
      if (d.listingDate) push(d, d.listingDate, "listing", d.stage === "listed" || d.stage === "recently-listed" ? "Exchange listing" : "Listing / priced date", sched(d.listingDate));
      else if (!withdrawn && d.countryIso !== "IND" && d.expectedDate) {
        const late = d.expectedDate < today;
        push(d, d.expectedDate, "listing", late ? "Expected listing (date passed)" : "Expected listing", late ? "delayed" : "scheduled", { expected: true });
      }
    }
    const inRange = (e) => (monthOk ? e.date.startsWith(month) : e.date >= from && e.date <= to);
    const rows = events.filter(inRange).sort((a, b) => a.date.localeCompare(b.date) || a.dealName.localeCompare(b.dealName) || a.type.localeCompare(b.type));
    const counts = { opening: 0, closing: 0, filing: 0, listing: 0, withdrawn: 0 };
    for (const e of rows) counts[e.type] = (counts[e.type] || 0) + 1;
    return {
      status: "connected",
      view: "calendar",
      fetchedAt: new Date().toISOString(),
      writes: 0,
      month: monthOk ? month : "",
      from: fromOk ? from : "",
      to: toOk ? to : "",
      total: rows.length,
      counts,
      events: rows,
      unavailableTypes: [
        { type: "allotment", label: "Allotment finalisation", note: "Not published in the connected feeds (Nasdaq IPO calendar, NSE current issues). Check the registrar and exchange notices." },
        { type: "refund", label: "Refund initiation", note: "Not published in the connected feeds. Check the RHP and exchange notices." },
        { type: "demat", label: "Demat credit", note: "Not published in the connected feeds. Check the registrar and depository notices." },
      ],
      sources,
      notes: [
        "Calendar events are built from dated deal records in the loaded window (about two months back and two months ahead, plus open and forthcoming NSE issues).",
        "Opening, closing, filing, listing and withdrawal dates come from the feeds and keep the actual or scheduled status. Allotment, refund and demat dates are not published by the connected feeds and are never invented.",
        "Expected listing dates from the Nasdaq calendar are scheduled dates, not confirmed listing dates. Click an event to open the IPO profile.",
      ],
    };
  }

  async function request(url, env) {
    const view = (url.searchParams.get("view") || "radar").toLowerCase();
    try {
      if (view === "radar") return await radar(url, env);
      if (view === "search") return await search(url, env);
      if (view === "profile") {
        const id = (url.searchParams.get("id") || "").trim();
        if (!id) return { status: "error", message: "id is required" };
        return await profile(id, env);
      }
      if (view === "calendar") return await calendar(url, env);
      if (view === "ownership" || view === "performance" || view === "subscription" || view === "lifecycle") {
        const id = (url.searchParams.get("id") || "").trim();
        if (!id) return { status: "error", message: "id is required" };
        if (view === "ownership") return await ownershipView(id, env);
        if (view === "performance") return await performanceView(id, env);
        if (view === "lifecycle") return await lifecycleView(id, env);
        return await subscriptionView(id, env);
      }
      if (view === "ai") {
        const id = (url.searchParams.get("id") || "").trim();
        const q = (url.searchParams.get("q") || "").trim().slice(0, 300);
        if (!id) return { status: "error", message: "id is required" };
        if (!q) return { status: "error", message: "q is required" };
        const p = await profile(id, env);
        if (!p || p.status !== "connected") return p;
        const out = aiAnswer(p, q);
        out.deal = { id: p.deal.id, name: p.deal.name, ticker: p.deal.ticker, stageLabel: p.deal.stageLabel };
        return out;
      }
      return { status: "error", message: "Unknown IPO Intelligence view" };
    } catch (err) {
      return { status: "unavailable", view, message: String((err && err.message) || err), fetchedAt: new Date().toISOString(), writes: 0 };
    }
  }

  return { request };
}
