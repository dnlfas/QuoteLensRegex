// ─── Database Entity Types ────────────────────────────────────────────────────

export type PartCondition = "New" | "Refurbished" | "Unknown";
export type Currency = "USD" | "EUR" | "CNY" | "GBP" | "JPY" | "HKD";

export interface RequiredPart {
  id?: number;
  mpn: string;
  mfg: string;
  qty: number;
  description?: string;
  weightKg?: number;
  datasheetUrl?: string;
}

export interface Quote {
  id?: number;
  partId: number;
  supplierName: string;
  mpn: string;
  originalMpn: string;
  qty: number;
  unitPrice: number;
  currency: Currency;
  unitPriceUsd: number;
  condition: PartCondition;
  dateCode?: string;
  leadTime?: string;
  comments?: string;
  shippingCost?: number;
  dutyPercent?: number;
  landedCost: number;
  supplierCountry?: string;
  createdAt: number;
}

export interface Setting {
  id?: number;
  key: string;
  value: string;
}

// ─── AI Extraction Types ──────────────────────────────────────────────────────

export interface ExtractedLineItem {
  mpn: string;
  mfg?: string;
  qty?: number;
  unitPrice?: number;
  currency: Currency;
  condition: PartCondition;
  dateCode?: string;
  leadTime?: string;
  comments?: string;
}

export interface ExtractionResult {
  supplierName?: string;
  supplierCountry?: string;
  items: ExtractedLineItem[];
}

// ─── Fuzzy Matching Types ─────────────────────────────────────────────────────

export interface FuseMatchResult {
  requiredPart: RequiredPart;
  score: number;
  isExact: boolean;
}

// ─── Landed Cost Engine Types ─────────────────────────────────────────────────

export interface DhlZoneRate {
  weightKg: number;
  zones: Record<string, number>;
}

export interface LandedCostInput {
  unitPriceUsd: number;
  qty: number;
  totalShippingUsd: number;
  dutyPercent: number;
}

export interface LandedCostBreakdown {
  unitPriceUsd: number;
  shippingPerUnit: number;
  dutyAmount: number;
  landedCost: number;
}

// ─── Dashboard / UI Types ─────────────────────────────────────────────────────

export interface BestQuoteSlot {
  rank: 1 | 2 | 3;
  quote: Quote;
}

export interface PartRowData {
  part: RequiredPart;
  bestQuotes: BestQuoteSlot[];
  allQuotes: Quote[];
  nexarData?: NexarPartData;
}

export interface FilterState {
  conditions: PartCondition[];
  maxLeadTimeDays: number | null;
  maxLandedCost: number | null;
  minLandedCost: number | null;
  supplierSearch: string;
}

// ─── Nexar / Market Intel Types ───────────────────────────────────────────────

export interface NexarPartData {
  mpn: string;
  medianPrice?: number;
  totalStock?: number;
  manufacturer?: string;
  imageUrl?: string;
  datasheetUrl?: string;
  bestAuthPrice?: number;
  bestAuthDistributor?: string;
  bestAuthStock?: number;
  lastFetched: number;
}

// ─── Digi-Key Types ───────────────────────────────────────────────────────────

export interface DigiKeyPartData {
  mpn: string;
  manufacturer?: string;
  unitPrice?: number;
  bestPriceAtQty?: number;
  quantityAvailable?: number;
  productUrl?: string;
  datasheetUrl?: string;
  digiKeyPartNumber?: string;
  lastFetched: number;
}

// ─── Mouser Types ─────────────────────────────────────────────────────────────

export interface MouserPartData {
  mpn: string;
  manufacturer?: string;
  unitPrice?: number;
  bestPriceAtQty?: number;
  quantityAvailable?: number;
  productUrl?: string;
  datasheetUrl?: string;
  mouserPartNumber?: string;
  weightKg?: number;
  lastFetched: number;
}

/** Normalised market price entry used for Excel export */
export interface MarketPrice {
  unitPrice: number;
  source: string; // e.g. "Digi-Key", "Digi-Key International", "Arrow", "TrustedParts"
  url?: string;   // optional hyperlink (e.g. web search URL)
}

/** Persisted market price record stored in IndexedDB */
export interface PersistedMarketPrice {
  id?: number;
  mpn: string;       // uppercase, unique
  unitPrice: number;
  source: string;
  updatedAt: number; // epoch ms
}

// ─── Projects ─────────────────────────────────────────────────────────────────

export interface ProjectSnapshot {
  parts: RequiredPart[];
  quotes: Quote[];
}

export interface Project {
  id?: number;
  name: string;
  customerName?: string;
  createdAt: number;
  updatedAt: number;
  partsCount: number;
  quotesCount: number;
  snapshot: string; // JSON of ProjectSnapshot
}

// ─── Settings Keys ────────────────────────────────────────────────────────────

export type SettingKey =
  | "defaultDutyPercent"
  | "defaultShippingUsd"
  | "dhlPricelist"
  | "defaultDhlZone"
  | "defaultWeightKg"
  | "countryZoneMap"
  | "customerName";

// ─── Export Types ─────────────────────────────────────────────────────────────

export interface ExportRequest {
  partIds?: number[];
}

// ─── Preview Row (shown in ExtractionPreview before saving) ──────────────────

export interface PreviewRow {
  extracted: ExtractedLineItem;
  supplierName: string;
  matchedPart: RequiredPart | null;
  matchScore: number | null;
  isExactMatch: boolean;
  unitPriceUsd: number;
  landedCost: number;
  shippingPerUnit: number;
  dutyAmount: number;
  // user-editable overrides
  overrideUnitPrice?: number; // manual price entry when AI couldn't extract it
  overrideMpn?: string;
  overrideCondition?: PartCondition;
  overrideDateCode?: string;
  overrideLeadTime?: string;
  overrideComments?: string;
  skip?: boolean;
}
