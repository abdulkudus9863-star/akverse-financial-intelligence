import { TREND_SNIPER_CODE } from "./sniperSource";

/**
 * Content architecture.
 * All copy, strategies, indicators and journal entries live here, apart from
 * presentation. New items can be added without touching the 3D scene or UI.
 */

export type SectionId =
  | "home"
  | "journey"
  | "strategy"
  | "indicators"
  | "market"
  | "journal"
  | "about"
  | "global"
  | "tariff-intelligence"
  | "company-universe"
  | "ipo-intelligence"
  | "capital-flow-universe";

export const SECTIONS: { id: SectionId; label: string; index: string; title: string; camera: string }[] = [
  { id: "home", label: "Home", index: "00", title: "Trading Studio", camera: "STUDIO" },
  { id: "journey", label: "Journey", index: "01", title: "Trading Journey", camera: "CORRIDOR" },
  { id: "strategy", label: "Strategy Lab", index: "02", title: "Strategy Lab", camera: "LAB" },
  { id: "indicators", label: "Indicators", index: "03", title: "Indicator Lab", camera: "RESEARCH" },
  { id: "market", label: "Market Studio", index: "04", title: "Market Studio", camera: "TERMINAL" },
  { id: "journal", label: "Journal", index: "05", title: "Research Journal", camera: "ARCHIVE" },
  { id: "global", label: "Global", index: "06", title: "AKVERSE Global", camera: "ORBIT" },
  { id: "tariff-intelligence", label: "Tariff Intelligence", index: "07", title: "Tariff Intelligence", camera: "ORBIT" },
  { id: "company-universe", label: "Company Universe", index: "08", title: "AKVERSE Company Universe", camera: "ORBIT" },
  { id: "ipo-intelligence", label: "IPO Intelligence", index: "09", title: "AKVERSE IPO Intelligence", camera: "ORBIT" },
  { id: "capital-flow-universe", label: "Capital Flow Universe", index: "10", title: "AKVERSE Global Capital Flow Universe", camera: "ORBIT" },
  { id: "about", label: "About", index: "11", title: "About", camera: "STUDIO" },
];

export const COMPANY_UNIVERSE = {
  name: "AKVERSE COMPANY UNIVERSE",
  tagline: "The connected intelligence of global business.",
  intro:
    "A global corporate intelligence ecosystem for company search, corporate relationships, financial research, subsidiaries, ownership analysis and AI-assisted research.",
  note:
    "The Company Universe workspace shows live SEC EDGAR records for US-listed companies, global company listings with prices and annual reported financials from Yahoo Finance, and GLEIF legal entity records with ownership and subsidiary links. SEC comparison and SEC filings cover SEC registrants; non-SEC global companies show Yahoo Finance annual figures and a GLEIF registry profile when data is available, and missing fields are marked not reported. Full-text filing search, corporate events and AI research are not connected yet and are marked coming soon.",
  features: [
    { title: "Global Company Discovery", desc: "Search and browse companies across markets and regions." },
    { title: "Detailed Company Profiles", desc: "One structured view of a company's business, leadership and financial position." },
    { title: "Corporate Relationship Graph", desc: "Explore how companies connect through ownership, supply and partnerships." },
    { title: "Ownership & Subsidiary Explorer", desc: "Trace parent companies, subsidiaries and ownership layers." },
    { title: "Global Company & Industry Explorer", desc: "Compare industries, sectors and regional footprints." },
    { title: "Financial Intelligence & Comparison", desc: "Review reported financials and compare companies side by side." },
    { title: "Document & Filing Intelligence", desc: "Search annual reports, filings and official disclosures." },
    { title: "Corporate Events Timeline", desc: "Follow results, deals, leadership changes and other events." },
    { title: "AI Research Assistant", desc: "Ask company questions and receive answers with cited sources." },
    { title: "Advanced AI Analyst", desc: "Build deeper comparisons and research reports with citations." },
    { title: "Private Research Workspace", desc: "Save notes, sources and company lists in one private place." },
    { title: "Company Watchlists & Alerts", desc: "Track selected companies and receive change alerts." },
  ],
};

export const HERO = {
  title: ["AKVERSE", "TRADING"],
  lines: ["BEYOND THE CHARTS.", "BUILDING THE EDGE."],
  quote:
    "Documenting my journey through market analysis, strategy engineering, experimentation and continuous improvement.",
};

/* ------------------------------------------------------------------ */
/* Strategy Lab                                                        */
/* ------------------------------------------------------------------ */

export const STRATEGY_CODE = String.raw`//@version=5
// ─────────────────────────────────────────────────────────────
//  AK QUANT EDGE V2.2
//  Instrument : BTCUSDT
//  Timeframe  : 1H (higher-timeframe filter on 4H)
//  Author     : AKVERSE TRADING
//  Note       : Research build. No performance is claimed.
// ─────────────────────────────────────────────────────────────
strategy("AK QUANT EDGE V2.2", overlay=true,
     initial_capital     = 10000,
     default_qty_type    = strategy.percent_of_equity,
     default_qty_value   = 10,
     commission_type     = strategy.commission.percent,
     commission_value    = 0.04,
     slippage            = 2)

// ── Inputs ───────────────────────────────────────────────────
fastLen   = input.int(21,  "Fast EMA",         minval = 2)
slowLen   = input.int(55,  "Slow EMA",         minval = 5)
trendLen  = input.int(200, "Trend EMA",        minval = 20)
atrLen    = input.int(14,  "ATR Length",       minval = 2)
atrMult   = input.float(2.0, "ATR Stop",       step = 0.1)
rrTarget  = input.float(2.5, "Reward / Risk",  step = 0.1)
useHTF    = input.bool(true, "Use 4H trend filter")

// ── Core series ──────────────────────────────────────────────
fastEma  = ta.ema(close, fastLen)
slowEma  = ta.ema(close, slowLen)
trendEma = ta.ema(close, trendLen)
atr      = ta.atr(atrLen)

htfTrend = request.security(syminfo.tickerid, "240", ta.ema(close, 55),
             lookahead = barmerge.lookahead_off)

// ── Market structure (swing based) ───────────────────────────
swingHigh = ta.pivothigh(high, 8, 8)
swingLow  = ta.pivotlow(low, 8, 8)

var float lastSwingHigh = na
var float lastSwingLow  = na
if not na(swingHigh)
    lastSwingHigh := swingHigh
if not na(swingLow)
    lastSwingLow := swingLow

higherHigh = not na(lastSwingHigh) and high > lastSwingHigh
lowerLow   = not na(lastSwingLow)  and low  < lastSwingLow

// ── Regime filter ────────────────────────────────────────────
bullRegime = close > trendEma and fastEma > slowEma
bearRegime = close < trendEma and fastEma < slowEma
htfBull    = not useHTF or close > htfTrend
htfBear    = not useHTF or close < htfTrend

// ── Entry logic ──────────────────────────────────────────────
longTrigger  = ta.crossover(fastEma, slowEma)  and bullRegime and htfBull
shortTrigger = ta.crossunder(fastEma, slowEma) and bearRegime and htfBear

if longTrigger
    strategy.entry("LONG", strategy.long)
if shortTrigger
    strategy.entry("SHORT", strategy.short)

// ── Risk model ───────────────────────────────────────────────
var float stopPrice   = na
var float targetPrice = na

if strategy.position_size > 0
    stopPrice   := strategy.position_avg_price - atr * atrMult
    targetPrice := strategy.position_avg_price + atr * atrMult * rrTarget
if strategy.position_size < 0
    stopPrice   := strategy.position_avg_price + atr * atrMult
    targetPrice := strategy.position_avg_price - atr * atrMult * rrTarget

if strategy.position_size != 0
    strategy.exit("EXIT", stop = stopPrice, limit = targetPrice)

// ── Visuals ──────────────────────────────────────────────────
plot(fastEma,  "Fast EMA",  color.new(color.teal,   0), 2)
plot(slowEma,  "Slow EMA",  color.new(color.silver, 20), 1)
plot(trendEma, "Trend EMA", color.new(color.gray,   40), 2)
plotshape(longTrigger,  "Long",  shape.triangleup,   location.belowbar, color.teal, size = size.tiny)
plotshape(shortTrigger, "Short", shape.triangledown, location.abovebar, color.red,  size = size.tiny)`;

export const STRATEGY = {
  id: "ak-quant-edge",
  name: "AK QUANT EDGE",
  version: "V2.2",
  instrument: "BTCUSDT",
  timeframe: "1H · 4H filter",
  status: "Research build",
  validation: "Awaiting independent backtest validation.",
  summary:
    "A trend-following research strategy. It combines a fast and slow EMA cross with a long-term trend filter, a higher-timeframe bias and an ATR-based stop. The goal is to test whether structure and volatility filters improve a simple crossover.",
  longLogic: [
    "Fast EMA (21) crosses above slow EMA (55).",
    "Price trades above the 200 EMA.",
    "4H close is above its 55 EMA when the higher-timeframe filter is enabled.",
  ],
  shortLogic: [
    "Fast EMA (21) crosses below slow EMA (55).",
    "Price trades below the 200 EMA.",
    "4H close is below its 55 EMA when the higher-timeframe filter is enabled.",
  ],
  exitLogic: [
    "Hard stop at 2.0 × ATR(14) from the average entry price.",
    "Limit target at 2.5 × risk distance.",
    "The opposite crossover closes the current position on the next signal.",
  ],
  risk:
    "10% of equity per position, 0.04% commission and 2 ticks of slippage in the test harness. No leverage model is assumed. These are research inputs, not recommendations.",
  notes:
    "V2.2 adds the market-structure flags and the optional 4H filter. The strategy is still in research. No verified out-of-sample report exists yet, so no return, win rate or drawdown figure appears on this site.",
  explanations: [
    {
      q: "Why an EMA cross?",
      a: "A crossover is simple, transparent and easy to reproduce. It gives a baseline. Filters can then be tested one at a time against that baseline.",
    },
    {
      q: "Why a higher-timeframe filter?",
      a: "Lower-timeframe signals often fight the larger trend. The 4H EMA bias is an attempt to trade only with the dominant direction.",
    },
    {
      q: "Why ATR for the stop?",
      a: "A fixed pip stop ignores volatility. ATR scales the stop with recent range, so the same rule can travel across market conditions.",
    },
    {
      q: "Why is no performance shown?",
      a: "A backtest that has not been independently reproduced is not evidence. No return, win rate or drawdown figure is shown until a verified report is published.",
    },
  ],
  versions: [
    { v: "V2.2", note: "Higher-timeframe filter, structure flags, ATR exit module.", state: "current" },
    { v: "V2.1", note: "Split entry and exit modules. Added commission model.", state: "archived" },
    { v: "V2.0", note: "Rewritten in Pine v5. EMA cross baseline.", state: "archived" },
    { v: "V1.x", note: "Early indicator experiments. Superseded.", state: "archived" },
  ],
  flow: ["REGIME", "SIGNAL", "RISK", "EXIT"],
};

/* ------------------------------------------------------------------ */
/* Indicator Lab                                                       */
/* ------------------------------------------------------------------ */

export type IndicatorStatus = "research" | "experimental" | "planned";

export const INDICATORS: {
  id: string;
  name: string;
  version: string;
  status: IndicatorStatus;
  desc: string;
  notes: string;
  preview: "trend" | "ema" | "atr" | "structure";
  category?: string;
  language?: string;
  image?: string;
  imageTag?: string;
  code?: string;
}[] = [
  {
    id: "ak-trend-sniper",
    name: "AK Trend Sniper",
    version: "v0.9",
    status: "research",
    category: "Trend Following / Multi-Timeframe Analysis",
    language: "Pine Script v5",
    image: "/ak-trend-sniper.jpg",
    desc: "EMA-stack trend follower with ATR risk levels, ADX strength and 15m / 1H / 4H / 1D alignment. Research build, not an execution bot.",
    notes:
      "Research indicator. Trade tracking is an on-chart simulation, not a broker position. Performance comes from a historical Deeepr AI backtest on BTCUSDT 15m, not live trading.",
    preview: "trend",
    code: TREND_SNIPER_CODE,
  },
  {
    id: "ema-stack",
    name: "EMA Stack Study",
    version: "v0.4",
    status: "experimental",
    desc: "Tests whether ordered EMA stacks (8 / 21 / 55 / 200) describe trend quality better than a single cross.",
    notes:
      "Open question: stack order adds lag. The background and the BULL / BEAR labels only change on a new full alignment, so the first signal of a move often arrives late.",
    preview: "ema",
    image: "/ema-stack-preview.jpg",
    imageTag: "ILLUSTRATIVE PREVIEW",
    code: String.raw`//@version=5
indicator("AK - EMA STACK STUDY", overlay=true, max_labels_count=100)

// Inputs
fastLen = input.int(8, "EMA 1", minval=1)
midLen  = input.int(21, "EMA 2", minval=1)
slowLen = input.int(55, "EMA 3", minval=1)
longLen = input.int(200, "EMA 4", minval=1)
showBg  = input.bool(true, "Show trend background")
showSignals = input.bool(true, "Show alignment signals")

// EMA calculations
ema1 = ta.ema(close, fastLen)
ema2 = ta.ema(close, midLen)
ema3 = ta.ema(close, slowLen)
ema4 = ta.ema(close, longLen)

// Alignment
bullish = ema1 > ema2 and ema2 > ema3 and ema3 > ema4
bearish = ema1 < ema2 and ema2 < ema3 and ema3 < ema4

bullStart = bullish and not bullish[1]
bearStart = bearish and not bearish[1]

// Plots
p1 = plot(ema1, "EMA 8", color=color.lime, linewidth=2)
p2 = plot(ema2, "EMA 21", color=color.aqua)
p3 = plot(ema3, "EMA 55", color=color.orange)
p4 = plot(ema4, "EMA 200", color=color.red, linewidth=2)

bgcolor(showBg ? bullish ? color.new(color.green, 90) : bearish ? color.new(color.red, 90) : na : na)

plotshape(showSignals and bullStart, title="Bullish Stack", style=shape.labelup, location=location.belowbar, color=color.green, text="BULL", textcolor=color.white, size=size.tiny)
plotshape(showSignals and bearStart, title="Bearish Stack", style=shape.labeldown, location=location.abovebar, color=color.red, text="BEAR", textcolor=color.white, size=size.tiny)

// Status dashboard
var table dash = table.new(position.top_right, 2, 2, border_width=1)

if barstate.islast
    table.cell(dash, 0, 0, "EMA STACK", text_color=color.white, bgcolor=color.black)
    table.cell(dash, 1, 0, "STATUS", text_color=color.white, bgcolor=color.black)
    table.cell(dash, 0, 1, "8 / 21 / 55 / 200", text_color=color.silver, bgcolor=color.black)
    table.cell(dash, 1, 1, bullish ? "BULLISH" : bearish ? "BEARISH" : "MIXED", text_color=bullish ? color.lime : bearish ? color.red : color.orange, bgcolor=color.black)

alertcondition(bullStart, "Bullish EMA Alignment", "AK EMA Stack: Bullish alignment")
alertcondition(bearStart, "Bearish EMA Alignment", "AK EMA Stack: Bearish alignment")`,
  },
  {
    id: "atr-volatility",
    name: "ATR Volatility Tool",
    version: "v0.6",
    status: "research",
    desc: "Normalises ATR as a percentage of price and compares it with its own average. Used to size stops and skip dead regimes.",
    notes: "Used as a filter inside AK QUANT EDGE V2.2. Threshold tuning is still manual.",
    preview: "atr",
    code: String.raw`//@version=5
indicator("ATR Volatility Tool")
len    = input.int(14, "ATR Length")
avgLen = input.int(50, "Average Length")

atrPct  = ta.atr(len) / close * 100
atrAvg  = ta.sma(atrPct, avgLen)
expanding = atrPct > atrAvg

plot(atrPct, "ATR %", color.teal)
plot(atrAvg, "ATR % average", color.gray)
hline(0)
bgcolor(expanding ? color.new(color.teal, 92) : na)`,
  },
  {
    id: "market-structure",
    name: "Market Structure Map",
    version: "v0.3",
    status: "experimental",
    desc: "Marks swing highs and lows and labels higher-high / lower-low breaks. An attempt to visualise structure objectively.",
    notes: "Pivot length is the hard part: short pivots add noise, long pivots arrive late.",
    preview: "structure",
    code: String.raw`//@version=5
indicator("Market Structure Map", overlay = true)
len = input.int(8, "Pivot Length")

ph = ta.pivothigh(high, len, len)
pl = ta.pivotlow(low, len, len)

plotshape(not na(ph), "Swing high", shape.labeldown, location.abovebar,
     color.red, text = "HH", textcolor = color.white, size = size.tiny)
plotshape(not na(pl), "Swing low", shape.labelup, location.belowbar,
     color.teal, text = "LL", textcolor = color.white, size = size.tiny)`,
  },
  {
    id: "session-range",
    name: "Session Range Study",
    version: "v0.1",
    status: "planned",
    desc: "Planned experiment on session highs and lows for BTC and gold. Needs a reliable gold feed before it can be validated.",
    notes: "Not started. Listed here so the research queue is visible.",
    preview: "structure",
  },
];

/* ------------------------------------------------------------------ */
/* AK Trend Sniper — published backtest report                         */
/* Figures are copied from the supplied Deeepr AI report.             */
/* ------------------------------------------------------------------ */

export type SniperMetric = { label: string; value: string; tone?: "up" | "down" };

export type SniperBacktest = {
  category: "BACKTESTED";
  source: string;
  instrument: string;
  timeframe: string;
  execution: string;
  headline: SniperMetric[];
  groups: { title: string; items: SniperMetric[] }[];
  comparison: SniperMetric[];
  validation: string;
  limits: string[];
};

export const SNIPER_BACKTEST: SniperBacktest = {
  category: "BACKTESTED",
  source: "Deeepr AI",
  instrument: "BTCUSDT",
  timeframe: "15 minutes",
  execution: "Backtest, not live trading",
  headline: [
    { label: "Strategy return", value: "+7.3%", tone: "up" },
    { label: "Initial balance", value: "$10,000" },
    { label: "Final balance", value: "$10,726", tone: "up" },
  ],
  groups: [
    {
      title: "Trade statistics",
      items: [
        { label: "Total trades", value: "20" },
        { label: "Closed trades", value: "19" },
        { label: "Wins", value: "14" },
        { label: "Losses", value: "5" },
        { label: "Open trades", value: "1" },
        { label: "Win rate (platform reported)", value: "75%" },
        { label: "Profit factor", value: "1.97" },
        { label: "Maximum drawdown", value: "−2.9%", tone: "down" },
      ],
    },
    {
      title: "Trade quality",
      items: [
        { label: "Average win", value: "+0.98%", tone: "up" },
        { label: "Average loss", value: "−1.50%", tone: "down" },
        { label: "Expectancy per trade", value: "+0.36%", tone: "up" },
        { label: "Sharpe ratio", value: "1.47" },
        { label: "Largest win", value: "+1.00%", tone: "up" },
        { label: "Largest loss", value: "−1.50%", tone: "down" },
      ],
    },
  ],
  comparison: [
    { label: "Strategy return", value: "+7.3%", tone: "up" },
    { label: "BTC buy-and-hold", value: "−0.9%", tone: "down" },
    { label: "Outperformance", value: "+8.2 percentage points", tone: "up" },
  ],
  validation:
    "The report shows 14 wins from 19 closed trades. That is 73.7%. The platform shows 75%. Both figures are kept as supplied: 75% is shown as the platform-reported win rate and is not recalculated here.",
  limits: [
    "No equity-curve data was supplied, so no equity chart is drawn.",
    "No individual trade records or timestamps were supplied, so no trade table is shown.",
    "These are historical backtest results from Deeepr AI. They are not live trading and are not independently verified.",
    "Backtested results do not guarantee future returns.",
  ],
};

/* ------------------------------------------------------------------ */
/* Trading Journey                                                     */
/* ------------------------------------------------------------------ */

export const JOURNEY = [
  {
    n: "01",
    title: "The Beginning",
    sub: "Charts, price action, first principles",
    body:
      "Where it started: learning what a financial market is, how a candle is built and why price moves. Most of this stage was reading, watching and drawing on charts until the noise began to look structured.",
    learn: ["Financial markets", "Candlestick charts", "Price action", "Technical analysis"],
    note: "No dates are claimed. This is a sequence of learning stages, not a record of results.",
  },
  {
    n: "02",
    title: "Technical Development",
    sub: "Structure, volatility and risk",
    body:
      "Adding tools to the first observations: moving averages, market structure, volatility and position sizing. The main lesson was that risk management matters more than entry precision.",
    learn: ["Moving averages", "Market structure", "Volatility", "Risk management", "Technical indicators"],
    note: "Every indicator here is used as a question, not as an answer.",
  },
  {
    n: "03",
    title: "Strategy Engineering",
    sub: "From opinions to rules",
    body:
      "Moving from visual ideas to written rules. Learning Pine Script, defining entries and exits precisely, and accepting that a rule you cannot code is often a rule you have not finished thinking through.",
    learn: ["Pine Script", "Trading logic", "Indicator development", "Systematic trading"],
    note: "The first versions of AK QUANT EDGE were written in this stage.",
  },
  {
    n: "04",
    title: "Quantitative Research",
    sub: "Testing instead of assuming",
    body:
      "Testing ideas on BTCUSDT and gold-related research, using multiple timeframes and simple backtest harnesses. The work shifted from 'does this look good?' to 'is this measurable, and does it survive a different sample?'",
    learn: ["BTCUSDT research", "Gold-related research", "Multi-timeframe analysis", "Strategy optimisation", "Backtesting"],
    note: "Results are only published when a report can be reproduced. Until then, the lab stays empty.",
  },
  {
    n: "05",
    title: "Continuous Development",
    sub: "The work that does not end",
    body:
      "Building better risk models, cleaner tools and new experiments. The current focus is on reproducible research, honest measurement and reducing the gap between an idea and a testable system.",
    learn: ["New strategies", "Improved risk models", "Quantitative experiments", "Better analytical tools"],
    note: "This stage is active. The journal records what changes.",
  },
];

/* ------------------------------------------------------------------ */
/* Journal                                                             */
/* ------------------------------------------------------------------ */

export const JOURNAL = [
  {
    id: "ema-lag",
    kind: "Research note",
    date: "Undated",
    title: "EMA stacks lag more than they look",
    sub: "Why a four-EMA stack can feel slow on 1H BTC",
    tags: ["indicators", "trend"],
    body:
      "A clean 8/21/55/200 stack looks convincing on a chart because the eye reads the history, not the delay. When I scored the stack over a rolling window, the signal arrived after much of the move had already printed. The next test is a partial stack score that allows one pair to disagree. This is an observation, not a validated result.",
  },
  {
    id: "atr-stop",
    kind: "Experiment",
    date: "Undated",
    title: "ATR stops versus fixed stops",
    sub: "Volatility-scaled exits in the V2.2 harness",
    tags: ["risk", "volatility"],
    body:
      "The ATR stop adapts, but it also changes the reward/risk geometry on every trade. With a 2.5R target, quiet regimes produce very tight stops and frequent exits. I am testing whether a minimum stop distance in price terms is needed. No conclusion yet.",
  },
  {
    id: "structure-subjective",
    kind: "Mistake",
    date: "Undated",
    title: "I marked structure by eye",
    sub: "A lesson in hidden subjectivity",
    tags: ["structure", "process"],
    body:
      "I labelled swing highs and lows manually and felt confident about the trend. When I rebuilt the labels with a fixed pivot length, many of my 'obvious' breaks disappeared. Manual structure is still useful for context, but it cannot be part of a testable rule unless the pivot rule is written down.",
  },
  {
    id: "htf-filter",
    kind: "Experiment",
    date: "Undated",
    title: "Adding a 4H bias filter",
    sub: "Fewer signals, different distribution",
    tags: ["multi-timeframe", "strategy"],
    body:
      "The 4H EMA filter removed a large share of 1H signals. That is expected. The open question is whether the removed trades were noise or simply a different opportunity set. Without out-of-sample data, I will not describe the change as an improvement.",
  },
  {
    id: "gold-data",
    kind: "Market condition",
    date: "Undated",
    title: "Gold needs its own data source",
    sub: "Crypto feeds are not a proxy for XAUUSD",
    tags: ["data", "gold"],
    body:
      "BTC and XAUUSD do not share a data source, a session calendar or a microstructure. I keep the gold workspace separate and mark it as disconnected until a licensed feed is connected. Treating a crypto chart as gold would be a category error.",
  },
  {
    id: "record-honestly",
    kind: "Lesson",
    date: "Undated",
    title: "Record the losses, not only the ideas",
    sub: "Why this journal exists",
    tags: ["process"],
    body:
      "An idea that fails is still information. This archive keeps failed experiments next to promising ones so the record stays honest. Private trading data and account details are never published here.",
  },
];

/* ------------------------------------------------------------------ */
/* About                                                               */
/* ------------------------------------------------------------------ */

export const ABOUT = {
  heading: "THE PERSON BEHIND THE CHARTS.",
  body: [
    "I'm Abdul Kudus, an independent learner exploring the financial markets, systematic trading and programming.",
    "My journey is focused on understanding how markets behave, developing trading systems, testing ideas and learning from both successful and unsuccessful experiments.",
    "AKVERSE TRADING is where I document that process.",
  ],
  interests: [
    "Financial markets",
    "Algorithmic trading",
    "Pine Script",
    "Python programming",
    "Quantitative research",
    "Technology",
  ],
};

export const FOOTER_NOTE =
  "Independent research. Nothing on this site is financial advice or a record of achieved performance.";
