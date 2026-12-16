/**
 * TARIFF INTELLIGENCE — reference data and pure helpers.
 *
 * Values in this file are either:
 *  - classification/reference metadata (HS codes, agreement texts, UI labels), or
 *  - pure calculations (duty scenarios, route widths, flags, filters).
 *
 * No trade value or tariff rate is invented here. Live observations come from
 * /api/tariff (World Bank WDI/WITS, UN Comtrade, US Federal Register).
 */

export type TariffMode = "network" | "exports" | "imports" | "tariff" | "bilateral" | "agreements";

export const TARIFF_MODES: { id: TariffMode; code: string; label: string; help: string }[] = [
  { id: "network", code: "A", label: "TRADE NETWORK", help: "Incoming imports and outgoing exports for the selected country." },
  { id: "exports", code: "B", label: "EXPORTS", help: "Outgoing export routes from the selected country." },
  { id: "imports", code: "C", label: "IMPORTS", help: "Incoming import routes into the selected country." },
  { id: "tariff", code: "D", label: "TARIFF MAP", help: "Country-level applied MFN tariff indicator for the selected year." },
  { id: "bilateral", code: "E", label: "BILATERAL TARIFFS", help: "Two-country relationship with each side's reported flows and tariff profiles." },
  { id: "agreements", code: "F", label: "TRADE AGREEMENTS", help: "Preferential agreements that list the selected country." },
];

export const TARIFF_YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];
export const TARIFF_DEFAULT_YEAR = 2021;

export const TARIFF_INDICATORS = [
  {
    id: "mfn_simple_average",
    label: "Simple average applied MFN tariff — all products",
    short: "MFN SIMPLE AVG",
    unit: "%",
    source: "World Bank WDI (TM.TAX.MRCH.WM.AR.ZS) · WITS / UNCTAD TRAINS",
    available: true,
    note: "Country-level simple average of applied most-favoured-nation ad valorem rates. It is not a product rate and not a bilateral preferential rate.",
  },
  {
    id: "trade_weighted",
    label: "Trade-weighted applied tariff",
    short: "TRADE-WEIGHTED",
    unit: "%",
    source: "WTO / WITS (not connected in this build)",
    available: false,
    note: "Unavailable: no keyless provider is connected for this metric. No value is estimated.",
  },
  {
    id: "agriculture",
    label: "Agricultural tariff average",
    short: "AGRICULTURE",
    unit: "%",
    source: "WTO / WITS (not connected in this build)",
    available: false,
    note: "Unavailable: no keyless provider is connected for this metric. No value is estimated.",
  },
  {
    id: "non_agriculture",
    label: "Non-agricultural tariff average",
    short: "NON-AGRICULTURE",
    unit: "%",
    source: "WTO / WITS (not connected in this build)",
    available: false,
    note: "Unavailable: no keyless provider is connected for this metric. No value is estimated.",
  },
] as const;

export const TARIFF_SOURCES = [
  { name: "World Bank WDI / WITS / UNCTAD TRAINS", url: "https://wits.worldbank.org/", use: "Country-level simple average applied MFN tariff" },
  { name: "UN Comtrade", url: "https://comtradeplus.un.org/", use: "Bilateral imports and exports by reporter" },
  { name: "US Federal Register", url: "https://www.federalregister.gov/", use: "United States trade and tariff notices" },
  { name: "World Trade Organization", url: "https://ttd.wto.org/", use: "Official tariff data starting point (not connected by API)" },
  { name: "UNCTAD TRAINS", url: "https://unctad.org/topic/trade-analysis/non-tariff-measures", use: "Official tariff and non-tariff measure starting point (not connected by API)" },
  { name: "Natural Earth", url: "https://www.naturalearthdata.com/", use: "1:50m country boundaries" },
];

export const TARIFF_LIMITATIONS = [
  "Bilateral trade flows use the UN Comtrade public preview endpoint. It can be rate-limited; results are cached and failures show an unavailable state.",
  "The connected tariff indicator is a country-level simple average applied MFN rate for all products. It is not a product-specific legal rate and not a bilateral preferential rate.",
  "Product-level tariff lines from WTO / WITS / TRAINS are not connected through a keyless API in this build. The product explorer reports this honestly.",
  "The policy monitor reads US Federal Register notices only. Published notices are not proof that a measure is in force. Check the official source and effective date.",
  "Trade agreement entries are a hand-checked reference list with official source links. They do not replace national tariff schedules or rules of origin.",
  "UN Comtrade reporter codes follow the current reference list. Economies without a current reporter code have no trade flow card.",
];

export type HsProduct = {
  hs: string;
  name: string;
  category: string;
  description: string;
  keywords: string[];
};

/** Common HS-6 products used for suggestions. Descriptions are short labels, not legal tariff text. */
export const HS_PRODUCTS: HsProduct[] = [
  { hs: "851713", name: "Smartphones", category: "Electronics", description: "Smartphones (HS 8517.13)", keywords: ["phone", "mobile", "smartphone", "telephone"] },
  { hs: "847130", name: "Portable computers", category: "Electronics", description: "Portable automatic data-processing machines, laptops (HS 8471.30)", keywords: ["laptop", "computer", "notebook"] },
  { hs: "854231", name: "Processors and controllers", category: "Electronics", description: "Electronic integrated circuits — processors and controllers (HS 8542.31)", keywords: ["chip", "semiconductor", "processor", "integrated circuit"] },
  { hs: "100630", name: "Rice, semi-milled or wholly milled", category: "Agriculture", description: "Semi-milled or wholly milled rice, whether or not polished or glazed (HS 1006.30)", keywords: ["rice", "grain", "food"] },
  { hs: "090111", name: "Coffee, not roasted", category: "Agriculture", description: "Coffee, not roasted or decaffeinated (HS 0901.11)", keywords: ["coffee", "beans"] },
  { hs: "120190", name: "Soybeans", category: "Agriculture", description: "Soya beans, whether or not broken, other than seed (HS 1201.90)", keywords: ["soy", "soya", "bean", "oilseed"] },
  { hs: "270900", name: "Crude petroleum oils", category: "Energy", description: "Petroleum oils and oils from bituminous minerals, crude (HS 2709.00)", keywords: ["crude", "oil", "petroleum", "energy"] },
  { hs: "271111", name: "Liquefied natural gas", category: "Energy", description: "Natural gas, liquefied (HS 2711.11)", keywords: ["lng", "gas", "natural gas", "energy"] },
  { hs: "720851", name: "Flat-rolled steel, hot-rolled", category: "Metals", description: "Flat-rolled iron or non-alloy steel, hot-rolled, not in coils, width 600 mm or more, thickness over 10 mm (HS 7208.51)", keywords: ["steel", "iron", "hot rolled", "metal"] },
  { hs: "721420", name: "Steel bars with deformations", category: "Metals", description: "Bars and rods of iron or non-alloy steel, with deformations from rolling (HS 7214.20)", keywords: ["steel", "rebar", "bar", "rod", "metal"] },
  { hs: "260112", name: "Iron ore agglomerates", category: "Minerals", description: "Iron ores and concentrates, agglomerated (HS 2601.12)", keywords: ["iron ore", "ore", "mineral"] },
  { hs: "710812", name: "Gold, unwrought", category: "Metals", description: "Gold, non-monetary, unwrought (HS 7108.12)", keywords: ["gold", "bullion", "metal"] },
  { hs: "870323", name: "Automobiles, 1500–3000 cc", category: "Automobiles", description: "Motor cars with spark-ignition engine over 1500 cc up to 3000 cc (HS 8703.23)", keywords: ["car", "automobile", "vehicle", "motor car"] },
  { hs: "870380", name: "Electric motor cars", category: "Automobiles", description: "Motor cars with only electric motor for propulsion (HS 8703.80)", keywords: ["electric", "ev", "car", "automobile", "vehicle"] },
  { hs: "610910", name: "Cotton T-shirts", category: "Textiles", description: "T-shirts, singlets and other vests, knitted or crocheted, of cotton (HS 6109.10)", keywords: ["tshirt", "t-shirt", "shirt", "apparel", "clothing"] },
  { hs: "520852", name: "Printed cotton fabrics", category: "Textiles", description: "Woven fabrics of cotton, 85% or more cotton, printed, plain weave (HS 5208.52)", keywords: ["fabric", "cotton", "cloth", "textile"] },
  { hs: "300490", name: "Packaged medicaments", category: "Pharmaceuticals", description: "Medicaments put up in measured doses or retail packing, other (HS 3004.90)", keywords: ["medicine", "drug", "pharma", "pharmaceutical", "tablet"] },
  { hs: "300215", name: "Immunological products", category: "Pharmaceuticals", description: "Immunological products, put up in measured doses or retail packing (HS 3002.15)", keywords: ["vaccine", "immunology", "pharma", "medicine"] },
];

export type TradeAgreement = {
  id: string;
  name: string;
  participants: string[];
  effective: string;
  note: string;
  coverage: string;
  sourceUrl: string;
};

/** Reference list with official/authoritative sources. Dates are entry-into-force dates where stated. */
export const TRADE_AGREEMENTS: TradeAgreement[] = [
  {
    id: "rcep",
    name: "Regional Comprehensive Economic Partnership (RCEP)",
    participants: ["AUS", "BRN", "KHM", "CHN", "IDN", "JPN", "KOR", "LAO", "MYS", "MMR", "NZL", "PHL", "SGP", "THA", "VNM"],
    effective: "2022-01-01",
    note: "Entered into force for the first ratifying members on 1 Jan 2022; dates differ by member.",
    coverage: "Goods, services, investment and rules of origin. Tariff schedules are country-specific.",
    sourceUrl: "https://rcepsec.org/",
  },
  {
    id: "usmca",
    name: "United States–Mexico–Canada Agreement (USMCA)",
    participants: ["USA", "MEX", "CAN"],
    effective: "2020-07-01",
    note: "Replaced NAFTA on 1 July 2020.",
    coverage: "Goods, services, investment, digital trade and rules of origin.",
    sourceUrl: "https://ustr.gov/trade-agreements/free-trade-agreements/united-states-mexico-canada-agreement",
  },
  {
    id: "cptpp",
    name: "Comprehensive and Progressive Agreement for Trans-Pacific Partnership (CPTPP)",
    participants: ["AUS", "BRN", "CAN", "CHL", "JPN", "MYS", "MEX", "NZL", "PER", "SGP", "VNM", "GBR"],
    effective: "2018-12-30",
    note: "Entered into force on 30 Dec 2018; the United Kingdom acceded on 24 Dec 2024. Dates differ by member.",
    coverage: "Goods, services and investment. Tariff elimination schedules differ by member and product.",
    sourceUrl: "https://www.mfat.govt.nz/en/trade/free-trade-agreements/free-trade-agreements-in-force/cptpp",
  },
  {
    id: "eu-japan",
    name: "EU–Japan Economic Partnership Agreement",
    participants: ["AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL", "ITA", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE", "JPN"],
    effective: "2019-02-01",
    note: "Entered into force on 1 Feb 2019.",
    coverage: "Goods, services, procurement and regulatory cooperation. Preferential rates need origin evidence.",
    sourceUrl: "https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/japan_en",
  },
  {
    id: "eu-singapore",
    name: "EU–Singapore Free Trade Agreement",
    participants: ["AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL", "ITA", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE", "SGP"],
    effective: "2019-11-21",
    note: "Entered into force on 21 Nov 2019.",
    coverage: "Goods, services, investment and procurement. Origin rules apply.",
    sourceUrl: "https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/singapore_en",
  },
  {
    id: "india-uae",
    name: "India–United Arab Emirates Comprehensive Economic Partnership Agreement (CEPA)",
    participants: ["IND", "ARE"],
    effective: "2022-05-01",
    note: "Entered into force on 1 May 2022.",
    coverage: "Goods, services and investment. Preferential tariff lines are defined in national schedules.",
    sourceUrl: "https://commerce.gov.in/trade-agreements/",
  },
  {
    id: "afcfta",
    name: "African Continental Free Trade Area (AfCFTA)",
    participants: ["DZA", "AGO", "BEN", "BWA", "BFA", "BDI", "CPV", "CMR", "CAF", "TCD", "COM", "COG", "COD", "CIV", "DJI", "EGY", "GNQ", "ERI", "SWZ", "ETH", "GAB", "GMB", "GHA", "GIN", "GNB", "KEN", "LSO", "LBR", "LBY", "MDG", "MWI", "MLI", "MRT", "MUS", "MAR", "MOZ", "NAM", "NER", "NGA", "RWA", "STP", "SEN", "SYC", "SLE", "SOM", "ZAF", "SSD", "SDN", "TZA", "TGO", "TUN", "UGA", "ZMB", "ZWE"],
    effective: "2019-05-30",
    note: "Agreement entered into force on 30 May 2019; guided trade started on 1 Jan 2021. Tariff schedules are phased and not uniform.",
    coverage: "Goods, services, investment, competition and digital trade protocols.",
    sourceUrl: "https://au.int/en/afcfta",
  },
  {
    id: "atiga",
    name: "ASEAN Trade in Goods Agreement (ATIGA)",
    participants: ["BRN", "KHM", "IDN", "LAO", "MYS", "MMR", "PHL", "SGP", "THA", "VNM"],
    effective: "2010-05-17",
    note: "Signed 26 Feb 2009; entered into force 17 May 2010.",
    coverage: "Tariff reduction and elimination among ASEAN members, with country-specific sensitivities.",
    sourceUrl: "https://asean.org/our-communities/economic-community/trade-in-goods/",
  },
  {
    id: "mercosur",
    name: "Mercosur",
    participants: ["ARG", "BRA", "PRY", "URY"],
    effective: "1995-01-01",
    note: "Customs union started on 1 Jan 1995 under the Treaty of Asunción (1991).",
    coverage: "Common external tariff with national exceptions and special regimes.",
    sourceUrl: "https://www.mercosur.int/",
  },
];

export type TariffCountryMeta = {
  iso3: string;
  iso2: string;
  name: string;
  region: string;
  income?: string;
  lat?: number | null;
  lon?: number | null;
  reporter?: number | null;
};

export type PartnerFlow = { iso3: string; name: string; value: number };

export function flagEmoji(iso2: string): string {
  const code = String(iso2 || "").toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "🏳";
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function fmtUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function fmtPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "Unavailable";
  return `${Number(value).toFixed(digits)}%`;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function shortName(name: string): string {
  return String(name || "")
    .replace("United States of America", "United States")
    .replace("United Kingdom of Great Britain and Northern Ireland", "United Kingdom")
    .replace("Russian Federation", "Russia")
    .replace("Korea, Rep.", "South Korea")
    .replace("Iran, Islamic Rep.", "Iran")
    .replace("Egypt, Arab Rep.", "Egypt")
    .replace("Congo, Dem. Rep.", "DR Congo")
    .replace("Congo, Rep.", "Congo")
    .replace("Viet Nam", "Vietnam")
    .replace("Türkiye", "Turkey");
}

export function searchProducts(query: string): HsProduct[] {
  const q = query.trim().toLowerCase();
  if (!q) return HS_PRODUCTS;
  return HS_PRODUCTS.filter(
    (p) =>
      p.hs.startsWith(q) ||
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.keywords.some((k) => k.includes(q)),
  );
}

export function productByHs(hs: string): HsProduct | undefined {
  return HS_PRODUCTS.find((p) => p.hs === hs);
}

export function productByQuery(query: string): HsProduct | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const exact =
    HS_PRODUCTS.find((p) => p.hs === q) ||
    HS_PRODUCTS.find((p) => p.name.toLowerCase() === q || p.keywords.includes(q));
  if (exact) return exact;
  const words = q.split(/\s+/).filter(Boolean);
  return (
    HS_PRODUCTS.find((p) => p.name.toLowerCase().includes(q)) ||
    HS_PRODUCTS.find((p) => {
      const hay = `${p.name} ${p.category} ${p.description} ${p.keywords.join(" ")}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
  );
}

/** Route stroke width derived only from actual trade value (never invented). */
export function routeWidth(value: number | null | undefined, maxValue: number): number {
  if (value === null || value === undefined || !Number.isFinite(Number(value)) || value <= 0) return 0.8;
  const max = Math.max(1, maxValue);
  const ratio = Math.max(0, Math.min(1, Number(value) / max));
  return 0.9 + Math.sqrt(ratio) * 4.2;
}

export function filterPartners(
  partners: PartnerFlow[],
  opts: { region?: string; partner?: string; minValue?: number; regionByIso?: Record<string, string> },
): PartnerFlow[] {
  const min = Number(opts.minValue) || 0;
  return partners.filter((p) => {
    if (p.value < min) return false;
    if (opts.partner && p.iso3 !== opts.partner) return false;
    if (opts.region && opts.regionByIso && opts.regionByIso[p.iso3] !== opts.region) return false;
    return true;
  });
}

export function agreementsFor(iso3: string): TradeAgreement[] {
  return TRADE_AGREEMENTS.filter((a) => a.participants.includes(iso3));
}

export function sharedAgreements(firstIso3: string, secondIso3: string): TradeAgreement[] {
  return TRADE_AGREEMENTS.filter((a) => a.participants.includes(firstIso3) && a.participants.includes(secondIso3));
}

export type DutyScenario = {
  customsValue: number;
  existingRate: number;
  hypotheticalRate: number;
  existingDuty: number;
  hypotheticalDuty: number;
  dutyDifference: number;
  dutyChangePct: number | null;
  deliveredCostExisting: number | null;
  deliveredCostHypothetical: number | null;
  deliveredCostDifference: number | null;
};

/**
 * Simple ad valorem scenario:
 *   customs duty = customs value × tariff rate
 * Landed cost includes duty plus optional freight/insurance/other costs.
 * This is a scenario, not a forecast.
 */
export function dutyScenario(
  customsValue: number,
  existingRatePct: number,
  hypotheticalRatePct: number,
  otherCosts?: number | null,
): DutyScenario | null {
  const value = Number(customsValue);
  const ex = Number(existingRatePct);
  const hy = Number(hypotheticalRatePct);
  if (!Number.isFinite(value) || value < 0) return null;
  if (!Number.isFinite(ex) || ex < 0 || !Number.isFinite(hy) || hy < 0) return null;
  const existingDuty = value * (ex / 100);
  const hypotheticalDuty = value * (hy / 100);
  const dutyDifference = hypotheticalDuty - existingDuty;
  const dutyChangePct = existingDuty > 0 ? (dutyDifference / existingDuty) * 100 : null;
  const other = otherCosts === undefined || otherCosts === null || !Number.isFinite(Number(otherCosts)) ? null : Math.max(0, Number(otherCosts));
  return {
    customsValue: value,
    existingRate: ex,
    hypotheticalRate: hy,
    existingDuty,
    hypotheticalDuty,
    dutyDifference,
    dutyChangePct,
    deliveredCostExisting: other === null ? null : value + existingDuty + other,
    deliveredCostHypothetical: other === null ? null : value + hypotheticalDuty + other,
    deliveredCostDifference: other === null ? null : hypotheticalDuty - existingDuty,
  };
}

export function tariffColor(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "#111518";
  const v = Math.max(0, Number(value));
  if (v < 2) return "#0b3b2a";
  if (v < 5) return "#0b5a3a";
  if (v < 8) return "#087a47";
  if (v < 12) return "#059b57";
  if (v < 18) return "#02c268";
  return "#00e676";
}

export function tariffLegendBins(): { label: string; color: string }[] {
  return [
    { label: "0–2%", color: tariffColor(1) },
    { label: "2–5%", color: tariffColor(3) },
    { label: "5–8%", color: tariffColor(6) },
    { label: "8–12%", color: tariffColor(10) },
    { label: "12–18%", color: tariffColor(15) },
    { label: "18%+", color: tariffColor(25) },
    { label: "No observation", color: tariffColor(null) },
  ];
}
