/**
 * AKVERSE GLOBAL — HISTORICAL ECONOMIC EARTH.
 *
 * Reference catalog only: indicator definitions, units and explanations,
 * verified milestone links, and formatting helpers. Every value comes from the
 * World Bank API at runtime. Nothing here invents a number.
 */

export type HistCatId =
  | "growth"
  | "inflation"
  | "employment"
  | "fiscal"
  | "rates"
  | "trade"
  | "population"
  | "development";

export type HistFmt = "usd" | "usdconst" | "pct" | "people" | "number" | "index";

export type HistIndicator = {
  id: string;
  label: string;
  short: string;
  unit: string;
  fmt: HistFmt;
  note: string;
  derived?: boolean;
};

export type HistCategory = { id: HistCatId; label: string; indicators: HistIndicator[] };

export const HIST_START_YEAR = 1960;
export const HIST_END_YEAR = 2026;

export const HIST_CATEGORIES: HistCategory[] = [
  {
    id: "growth",
    label: "ECONOMIC GROWTH",
    indicators: [
      {
        id: "NY.GDP.MKTP.CD",
        label: "GDP, current US$",
        short: "GDP",
        unit: "current US$",
        fmt: "usd",
        note: "Nominal GDP in US dollars at current prices. Not adjusted for inflation, and not comparable over time without care.",
      },
      {
        id: "NY.GDP.MKTP.KD",
        label: "GDP, constant prices",
        short: "Real GDP",
        unit: "constant 2015 US$",
        fmt: "usdconst",
        note: "GDP at constant 2015 prices. This is the real measure used to read growth over time.",
      },
      {
        id: "NY.GDP.MKTP.KD.ZG",
        label: "Annual GDP growth",
        short: "GDP growth",
        unit: "% annual",
        fmt: "pct",
        note: "Annual percentage change in constant-price GDP. A negative value is a contraction.",
      },
      {
        id: "NY.GDP.PCAP.CD",
        label: "GDP per capita, current US$",
        short: "GDP / person",
        unit: "current US$ per person",
        fmt: "usd",
        note: "Nominal GDP divided by total population. It is an average, not a typical income.",
      },
      {
        id: "NY.GDP.PCAP.KD.ZG",
        label: "GDP per capita growth",
        short: "GDP / person growth",
        unit: "% annual",
        fmt: "pct",
        note: "Annual change in GDP per person at constant prices. Population growth is removed.",
      },
    ],
  },
  {
    id: "inflation",
    label: "INFLATION",
    indicators: [
      {
        id: "FP.CPI.TOTL.ZG",
        label: "Consumer price inflation",
        short: "CPI inflation",
        unit: "% annual",
        fmt: "pct",
        note: "Annual change in the consumer price index. A proxy for household price pressure.",
      },
      {
        id: "NY.GDP.DEFL.KD.ZG",
        label: "GDP deflator inflation",
        short: "Deflator",
        unit: "% annual",
        fmt: "pct",
        note: "Annual change in the price of all domestically produced output. Wider than the CPI basket.",
      },
    ],
  },
  {
    id: "employment",
    label: "EMPLOYMENT",
    indicators: [
      {
        id: "SL.UEM.TOTL.ZS",
        label: "Unemployment rate",
        short: "Unemployment",
        unit: "% of labour force",
        fmt: "pct",
        note: "ILO modelled estimate. The labour force is people who work or are actively looking for work.",
      },
      {
        id: "SL.TLF.CACT.ZS",
        label: "Labour-force participation",
        short: "Participation",
        unit: "% of population 15+",
        fmt: "pct",
        note: "Share of people aged 15 and over who work or are actively looking for work.",
      },
      {
        id: "SL.EMP.TOTL.SP.ZS",
        label: "Employment-to-population ratio",
        short: "Employment ratio",
        unit: "% of population 15+",
        fmt: "pct",
        note: "Share of people aged 15 and over who are employed. It falls when people leave the labour force too.",
      },
    ],
  },
  {
    id: "fiscal",
    label: "GOVERNMENT FINANCE",
    indicators: [
      {
        id: "GC.REV.XGRT.GD.ZS",
        label: "Government revenue",
        short: "Revenue",
        unit: "% of GDP",
        fmt: "pct",
        note: "Central government revenue as a share of GDP. Definitions differ between countries.",
      },
      {
        id: "GC.XPN.TOTL.GD.ZS",
        label: "Government expenditure",
        short: "Expenditure",
        unit: "% of GDP",
        fmt: "pct",
        note: "Central government expense as a share of GDP. It excludes some lending and financing items.",
      },
      {
        id: "GC.DOD.TOTL.GD.ZS",
        label: "Central government debt",
        short: "Debt",
        unit: "% of GDP",
        fmt: "pct",
        note: "Central government debt as a share of GDP. Coverage is not uniform across countries, so gaps are common.",
      },
    ],
  },
  {
    id: "rates",
    label: "INTEREST RATES",
    indicators: [
      {
        id: "FR.INR.LEND",
        label: "Lending rate",
        short: "Lending rate",
        unit: "% annual",
        fmt: "pct",
        note: "Bank lending rate reported to the World Bank. It is not always the central-bank policy rate.",
      },
      {
        id: "FR.INR.DPST",
        label: "Deposit rate",
        short: "Deposit rate",
        unit: "% annual",
        fmt: "pct",
        note: "Commercial bank deposit rate. Reporting starts later than 1960 for most countries.",
      },
      {
        id: "FR.INR.RINR",
        label: "Real interest rate",
        short: "Real rate",
        unit: "% annual",
        fmt: "pct",
        note: "Lending rate adjusted for inflation. A negative value means inflation is above the rate.",
      },
    ],
  },
  {
    id: "trade",
    label: "INTERNATIONAL TRADE",
    indicators: [
      {
        id: "NE.EXP.GNFS.CD",
        label: "Exports of goods and services",
        short: "Exports",
        unit: "current US$",
        fmt: "usd",
        note: "Value of exports in current US dollars, before adjustment for price changes.",
      },
      {
        id: "NE.IMP.GNFS.CD",
        label: "Imports of goods and services",
        short: "Imports",
        unit: "current US$",
        fmt: "usd",
        note: "Value of imports in current US dollars. It includes goods and services.",
      },
      {
        id: "DERIVED.TRADE.BALANCE",
        label: "Trade balance (derived)",
        short: "Trade balance",
        unit: "current US$ · exports − imports",
        fmt: "usd",
        note: "Computed here as exports minus imports. A deficit is a negative value. It is a derived figure, not a separate provider series.",
        derived: true,
      },
      {
        id: "NE.TRD.GNFS.ZS",
        label: "Trade as a share of GDP",
        short: "Trade / GDP",
        unit: "% of GDP",
        fmt: "pct",
        note: "Exports plus imports divided by GDP. It measures openness, not competitiveness.",
      },
    ],
  },
  {
    id: "population",
    label: "POPULATION",
    indicators: [
      {
        id: "SP.POP.TOTL",
        label: "Total population",
        short: "Population",
        unit: "people",
        fmt: "people",
        note: "Resident population. Historical estimates come from national and UN sources and are revised over time.",
      },
      {
        id: "SP.POP.GROW",
        label: "Population growth",
        short: "Population growth",
        unit: "% annual",
        fmt: "pct",
        note: "Annual change in resident population. Includes births, deaths and net migration.",
      },
      {
        id: "SP.URB.TOTL.IN.ZS",
        label: "Urban population",
        short: "Urban share",
        unit: "% of total population",
        fmt: "pct",
        note: "Share of people living in urban areas. National definitions of urban areas differ.",
      },
      {
        id: "SP.URB.TOTL",
        label: "Urban population",
        short: "Urban population",
        unit: "people",
        fmt: "people",
        note: "Number of people living in urban areas. The definition follows each national statistical office.",
      },
    ],
  },
  {
    id: "development",
    label: "DEVELOPMENT",
    indicators: [
      {
        id: "SI.POV.DDAY",
        label: "Poverty headcount, $2.15/day",
        short: "Poverty",
        unit: "% of population · 2017 PPP",
        fmt: "pct",
        note: "Share of people below the international poverty line. Observations are sparse, so the gaps matter.",
      },
      {
        id: "NY.GDP.PCAP.PP.CD",
        label: "GDP per capita, PPP",
        short: "GDP / person PPP",
        unit: "current international $",
        fmt: "usd",
        note: "GDP per person at purchasing power parity. It removes some price-level differences between countries.",
      },
      {
        id: "SE.SEC.ENRR",
        label: "Secondary school enrolment",
        short: "School enrolment",
        unit: "% gross",
        fmt: "pct",
        note: "Gross secondary enrolment. Values above 100% happen when older or repeating pupils are counted.",
      },
      {
        id: "HD.HCI.OVRL",
        label: "Human Capital Index",
        short: "Human capital",
        unit: "0–1 index",
        fmt: "index",
        note: "World Bank index of the human capital a child born today can expect. The series starts only in 2017.",
      },
      {
        id: "SP.DYN.LE00.IN",
        label: "Life expectancy at birth",
        short: "Life expectancy",
        unit: "years",
        fmt: "number",
        note: "Expected years of life at birth. It moves with health, income and conflict.",
      },
    ],
  },
];

export const HIST_INDICATORS: HistIndicator[] = HIST_CATEGORIES.flatMap((c) => c.indicators);
export const HIST_INDICATOR_MAP = new Map(HIST_INDICATORS.map((i) => [i.id, i]));

export const HEAT_INDICATORS: {
  id: string;
  label: string;
  mode: "div" | "seq";
  min: number;
  max: number;
  unit: string;
  note: string;
}[] = [
  {
    id: "NY.GDP.MKTP.KD.ZG",
    label: "GDP growth",
    mode: "div",
    min: -12,
    max: 12,
    unit: "% annual",
    note: "Green is growth, red is contraction. One year is not a trend.",
  },
  {
    id: "FP.CPI.TOTL.ZG",
    label: "Inflation",
    mode: "seq",
    min: 0,
    max: 25,
    unit: "% annual",
    note: "Higher consumer price inflation is shown in stronger amber and red. Deflation sits at the low end without implying it is good.",
  },
  {
    id: "NY.GDP.PCAP.CD",
    label: "GDP per capita",
    mode: "seq",
    min: 300,
    max: 90000,
    unit: "current US$",
    note: "Higher output per person is shown in brighter green. The scale is logarithmic, and it is not a welfare measure.",
  },
  {
    id: "SL.UEM.TOTL.ZS",
    label: "Unemployment",
    mode: "seq",
    min: 0,
    max: 30,
    unit: "% labour force",
    note: "Higher unemployment is shown in stronger red. Informal work can hide under-employment, so compare with care.",
  },
  {
    id: "SP.POP.GROW",
    label: "Population growth",
    mode: "div",
    min: -3,
    max: 5,
    unit: "% annual",
    note: "Growth and decline are shown on two sides of zero. It says nothing about living standards.",
  },
];

export function heatColor(
  def: { mode: "div" | "seq"; min: number; max: number },
  value: number | null | undefined,
): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (def.mode === "div") {
    const t = Math.max(-1, Math.min(1, value / Math.max(Math.abs(def.min), Math.abs(def.max))));
    if (t >= 0) return mix([0x14, 0x2b, 0x24], [0x00, 0xe6, 0x76], t);
    return mix([0x2b, 0x18, 0x18], [0xff, 0x5c, 0x5c], -t);
  }
  let t: number;
  if (def.max / Math.max(def.min, 1) > 50) {
    // log scales for wide ranges such as GDP per capita
    const lo = Math.log10(Math.max(def.min, 1));
    const hi = Math.log10(Math.max(def.max, 10));
    t = (Math.log10(Math.max(value, 1)) - lo) / (hi - lo);
  } else {
    t = (value - def.min) / (def.max - def.min);
  }
  t = Math.max(0, Math.min(1, t));
  return mix([0x9a, 0xa5, 0xab], [0xff, 0x8a, 0x3c], Math.min(1, t * 1.35));
}

function mix(a: number[], b: number[], t: number): string {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function fmtValue(value: number | null | undefined, fmt: HistFmt): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (fmt === "pct") {
    return `${sign}${abs.toLocaleString("en-US", { minimumFractionDigits: abs < 10 ? 2 : 1, maximumFractionDigits: abs < 10 ? 2 : 1 })}%`;
  }
  if (fmt === "usd" || fmt === "usdconst") {
    if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}k`;
    return `${sign}$${abs.toFixed(2)}`;
  }
  if (fmt === "people") {
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(0)}k`;
    return `${sign}${abs.toLocaleString("en-US")}`;
  }
  if (fmt === "index") return value.toFixed(3);
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtExact(value: number | null | undefined, fmt: HistFmt): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "No observation";
  if (fmt === "usd" || fmt === "usdconst" || fmt === "people") {
    return value.toLocaleString("en-US", { maximumFractionDigits: fmt === "people" ? 0 : 2 });
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function flag(iso2: string): string {
  if (!iso2 || iso2.length !== 2) return "🏳";
  const code = iso2.toUpperCase();
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/* Common alternative names, so search works for how people actually type. */
export const COUNTRY_ALIASES: Record<string, string[]> = {
  USA: ["United States", "United States of America", "US", "U.S.", "America"],
  GBR: ["United Kingdom", "UK", "U.K.", "Britain", "Great Britain", "England"],
  UAE: ["United Arab Emirates", "UAE", "Emirates"],
  KOR: ["South Korea", "Korea", "Republic of Korea"],
  PRK: ["North Korea", "DPRK"],
  RUS: ["Russia", "Russian Federation"],
  IRN: ["Iran", "Islamic Republic of Iran"],
  VNM: ["Vietnam", "Viet Nam"],
  LAO: ["Laos", "Lao PDR"],
  SYR: ["Syria", "Syrian Arab Republic"],
  EGY: ["Egypt", "Arab Republic of Egypt"],
  CZE: ["Czechia", "Czech Republic"],
  SVK: ["Slovakia", "Slovak Republic"],
  TUR: ["Turkey", "Türkiye"],
  DEU: ["Germany", "Deutschland"],
  NLD: ["Netherlands", "Holland"],
  CHE: ["Switzerland", "Schweiz", "Suisse"],
  ESP: ["Spain", "España"],
  BRA: ["Brazil", "Brasil"],
  MEX: ["Mexico", "México"],
  ARG: ["Argentina"],
  ZAF: ["South Africa", "RSA"],
  SAU: ["Saudi Arabia", "KSA"],
  IDN: ["Indonesia"],
  PHL: ["Philippines"],
  SGP: ["Singapore"],
  MMR: ["Myanmar", "Burma"],
  CIV: ["Côte d'Ivoire", "Ivory Coast", "Cote d'Ivoire"],
  COD: ["DR Congo", "Democratic Republic of the Congo", "Congo, Dem. Rep."],
  COG: ["Republic of the Congo", "Congo"],
  BHS: ["Bahamas", "The Bahamas"],
  GMB: ["Gambia", "The Gambia"],
  XKX: ["Kosovo"],
  TWN: ["Taiwan"],
  HKG: ["Hong Kong"],
  MAC: ["Macao", "Macau"],
  EUB: ["Euro area"],
};

/* ------------------------------------------------------------------ */
/* Verified economic milestones                                         */
/* ------------------------------------------------------------------ */

export type Milestone = {
  iso3: string;
  country: string;
  year: number;
  title: string;
  text: string;
  source: string;
  url: string;
};

export const MILESTONES: Milestone[] = [
  {
    iso3: "IND", country: "India", year: 1991,
    title: "Balance-of-payments crisis and liberalisation",
    text: "India devalued the rupee, pledged gold and began removing industrial licensing. The reforms opened trade and private investment.",
    source: "Reserve Bank of India", url: "https://www.rbi.org.in/",
  },
  {
    iso3: "IND", country: "India", year: 2016,
    title: "High-value banknotes withdrawn",
    text: "The RBI withdrew ₹500 and ₹1,000 notes from circulation. The stated aim was to reduce unaccounted cash; the short-run cash squeeze was severe.",
    source: "Reserve Bank of India", url: "https://www.rbi.org.in/",
  },
  {
    iso3: "IND", country: "India", year: 2017,
    title: "Goods and Services Tax introduced",
    text: "India replaced many indirect taxes with a single national GST. It changed how goods and services are taxed across states.",
    source: "GST Council", url: "https://gstcouncil.gov.in/",
  },
  {
    iso3: "USA", country: "United States", year: 1971,
    title: "Dollar link to gold suspended",
    text: "President Nixon ended the dollar's convertibility into gold. Major currencies moved to floating exchange rates over the following years.",
    source: "Federal Reserve History", url: "https://www.federalreservehistory.org/",
  },
  {
    iso3: "USA", country: "United States", year: 1980,
    title: "Volcker disinflation",
    text: "The Federal Reserve raised policy rates sharply to bring down double-digit inflation. Unemployment rose before inflation fell.",
    source: "Federal Reserve History", url: "https://www.federalreservehistory.org/essays/volcker-disinflation",
  },
  {
    iso3: "USA", country: "United States", year: 2008,
    title: "Global financial crisis",
    text: "Housing losses, bank failures and a credit freeze pushed the economy into a deep recession. The Federal Reserve cut rates to near zero.",
    source: "Federal Reserve History", url: "https://www.federalreservehistory.org/essays/great-recession",
  },
  {
    iso3: "CHN", country: "China", year: 1978,
    title: "Reform and opening begins",
    text: "China moved away from collective farming and opened special economic zones. Growth and trade expanded rapidly in the following decades.",
    source: "World Bank", url: "https://www.worldbank.org/en/country/china",
  },
  {
    iso3: "CHN", country: "China", year: 2001,
    title: "World Trade Organization accession",
    text: "China joined the WTO. Tariffs fell and exports grew fast, changing global manufacturing and trade patterns.",
    source: "World Trade Organization", url: "https://www.wto.org/english/thewto_e/countries_e/china_e.htm",
  },
  {
    iso3: "JPN", country: "Japan", year: 1985,
    title: "Plaza Accord",
    text: "Major economies agreed to let the dollar fall against the yen. A stronger yen and lower rates helped inflate asset prices.",
    source: "Bank of Japan", url: "https://www.boj.or.jp/en/",
  },
  {
    iso3: "JPN", country: "Japan", year: 1990,
    title: "Asset bubble peak",
    text: "Japanese stock and land prices peaked and then fell. Banks carried large bad loans, and growth slowed through the 1990s.",
    source: "Bank of Japan", url: "https://www.boj.or.jp/en/",
  },
  {
    iso3: "GBR", country: "United Kingdom", year: 1976,
    title: "IMF loan programme",
    text: "The UK borrowed from the IMF during a balance-of-payments crisis. The programme came with spending limits and policy conditions.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/GBR",
  },
  {
    iso3: "GBR", country: "United Kingdom", year: 1992,
    title: "Exit from the European exchange-rate mechanism",
    text: "Sterling left the ERM after heavy market pressure. The pound depreciated and the UK later set interest rates independently.",
    source: "Bank of England", url: "https://www.bankofengland.co.uk/",
  },
  {
    iso3: "GBR", country: "United Kingdom", year: 2016,
    title: "Referendum vote to leave the European Union",
    text: "The UK voted to leave the EU. Sterling fell and the exit terms were negotiated over the following years.",
    source: "Bank of England", url: "https://www.bankofengland.co.uk/",
  },
  {
    iso3: "DEU", country: "Germany", year: 1990,
    title: "German reunification",
    text: "East and West Germany united. Large transfers to the east and a construction boom shaped the following decade.",
    source: "Deutsche Bundesbank", url: "https://www.bundesbank.de/en",
  },
  {
    iso3: "DEU", country: "Germany", year: 1999,
    title: "Euro introduced",
    text: "Germany adopted the euro for accounting and electronic payments. Euro notes and coins followed in 2002.",
    source: "European Central Bank", url: "https://www.ecb.europa.eu/euro/html/index.en.html",
  },
  {
    iso3: "DEU", country: "Germany", year: 2003,
    title: "Labour-market reforms begin",
    text: "The Hartz reforms changed unemployment benefits and job placement. They are linked to a later fall in measured unemployment.",
    source: "OECD", url: "https://www.oecd.org/germany/",
  },
  {
    iso3: "FRA", country: "France", year: 1983,
    title: "Turn to fiscal restraint",
    text: "France kept the franc in the European Monetary System and shifted from expansion to spending restraint.",
    source: "Banque de France", url: "https://www.banque-france.fr/en",
  },
  {
    iso3: "FRA", country: "France", year: 1999,
    title: "Euro introduced",
    text: "France adopted the euro for accounting and electronic payments, alongside eleven other EU members.",
    source: "European Central Bank", url: "https://www.ecb.europa.eu/euro/html/index.en.html",
  },
  {
    iso3: "RUS", country: "Russia", year: 1992,
    title: "Price liberalisation",
    text: "Russia freed most prices and began mass privatisation. Inflation surged and output fell sharply in the early transition.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/RUS",
  },
  {
    iso3: "RUS", country: "Russia", year: 1998,
    title: "Financial crisis and default",
    text: "Russia defaulted on domestic debt and let the rouble fall. Banks and the government restructured their obligations.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/RUS",
  },
  {
    iso3: "BRA", country: "Brazil", year: 1994,
    title: "Real Plan",
    text: "Brazil introduced a new currency and ended hyperinflation. The plan combined fiscal steps with a pegged exchange rate.",
    source: "Banco Central do Brasil", url: "https://www.bcb.gov.br/en",
  },
  {
    iso3: "BRA", country: "Brazil", year: 2014,
    title: "Deep recession begins",
    text: "Brazil entered a long recession after a commodity boom ended. Fiscal problems and a political crisis deepened the downturn.",
    source: "World Bank", url: "https://www.worldbank.org/en/country/brazil",
  },
  {
    iso3: "ZAF", country: "South Africa", year: 1994,
    title: "First democratic election",
    text: "South Africa held its first election with universal suffrage. The new government inherited large inequality and sanctions-related damage.",
    source: "World Bank", url: "https://www.worldbank.org/en/country/southafrica",
  },
  {
    iso3: "KOR", country: "South Korea", year: 1997,
    title: "Asian financial crisis",
    text: "Korea borrowed from the IMF after the won fell and banks faced a foreign-currency squeeze. Reforms followed in banking and corporate governance.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/KOR",
  },
  {
    iso3: "SGP", country: "Singapore", year: 1965,
    title: "Independence",
    text: "Singapore separated from Malaysia and became independent. It built growth on trade, manufacturing and foreign investment.",
    source: "Singapore Department of Statistics", url: "https://www.singstat.gov.sg/",
  },
  {
    iso3: "IDN", country: "Indonesia", year: 1997,
    title: "Asian financial crisis",
    text: "The rupiah collapsed and Indonesia needed an IMF programme. Output fell and the political order changed in 1998.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/IDN",
  },
  {
    iso3: "MEX", country: "Mexico", year: 1994,
    title: "Peso crisis",
    text: "Mexico devalued the peso under pressure and faced a sudden stop in foreign capital. A rescue package followed.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/MEX",
  },
  {
    iso3: "ARG", country: "Argentina", year: 2001,
    title: "Currency board crisis",
    text: "Argentina defaulted on its debt and abandoned the peso's peg to the dollar. Output and incomes fell sharply.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Countries/ARG",
  },
  {
    iso3: "GLOBAL", country: "World", year: 1973,
    title: "First oil shock",
    text: "An Arab oil embargo and higher crude prices pushed inflation up and growth down in oil-importing countries.",
    source: "Federal Reserve History", url: "https://www.federalreservehistory.org/",
  },
  {
    iso3: "GLOBAL", country: "World", year: 1997,
    title: "Asian financial crisis",
    text: "Currency collapses spread across East Asia. Banks and firms with foreign-currency debt failed or restructured.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Publications",
  },
  {
    iso3: "GLOBAL", country: "World", year: 2008,
    title: "Global financial crisis",
    text: "A credit shock and falling demand produced the deepest global recession since the Second World War.",
    source: "Federal Reserve History", url: "https://www.federalreservehistory.org/essays/great-recession",
  },
  {
    iso3: "GLOBAL", country: "World", year: 2020,
    title: "COVID-19 recession",
    text: "The pandemic and lockdowns cut output and trade worldwide. Governments and central banks responded with large support measures.",
    source: "International Monetary Fund", url: "https://www.imf.org/en/Publications/WEO",
  },
];

export function milestonesFor(iso3: string | null): Milestone[] {
  return MILESTONES.filter((m) => (iso3 ? m.iso3 === iso3 : m.iso3 === "GLOBAL")).sort((a, b) => a.year - b.year);
}
