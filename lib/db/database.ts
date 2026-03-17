import Dexie, { type EntityTable } from "dexie";
import { normalizeSupplierName } from "@/lib/suppliers";
import type { RequiredPart, Quote, Setting, Project, ProjectSnapshot, PersistedMarketPrice } from "@/types";

export class QuoteLensDB extends Dexie {
  requiredParts!: EntityTable<RequiredPart, "id">;
  quotes!: EntityTable<Quote, "id">;
  settings!: EntityTable<Setting, "id">;
  projects!: EntityTable<Project, "id">;
  marketPrices!: EntityTable<PersistedMarketPrice, "id">;

  constructor() {
    super("QuoteLensDB");
    this.version(1).stores({
      requiredParts: "++id, mpn, mfg",
      quotes: "++id, partId, supplierName, mpn, landedCost, createdAt",
      settings: "++id, &key",
    });
    // v2: adds projects table
    this.version(2).stores({
      projects: "++id, name, createdAt",
    });
    // v3: persistent market price cache
    this.version(3).stores({
      marketPrices: "++id, &mpn, updatedAt",
    });
    // v4: (was arrow-function bug — no-op, kept for version continuity)
    this.version(4).stores({});
    // v5: normalize existing supplier names to known short names (fixed)
    this.version(5).stores({}).upgrade(async (tx) => {
      await tx.table('quotes').toCollection().modify(function (q) {
        const normalized = normalizeSupplierName(q.supplierName);
        if (normalized && normalized !== q.supplierName) this.supplierName = normalized;
      });
    });
    // v6: store market prices per source (DK + Mouser separate rows)
    // Drops &mpn unique index, adds [mpn+source] compound unique index
    this.version(6).stores({
      marketPrices: "++id, [mpn+source], updatedAt",
    }).upgrade(async (tx) => {
      // Clear old records — they lack reliable source tagging
      await tx.table("marketPrices").clear();
    });
    // v7: clear stale market prices cached via prefix-match (now using exact-match only)
    this.version(7).stores({}).upgrade(async (tx) => {
      await tx.table("marketPrices").clear();
    });
    // v8: fix quotes saved with qty=1 when the required part has a higher qty.
    // Recalculates landedCost using shippingCost / requiredPart.qty.
    this.version(8).stores({}).upgrade(async (tx) => {
      const parts = await tx.table("requiredParts").toArray();
      const partMap = new Map(parts.map((p: RequiredPart) => [p.id, p]));
      await tx.table("quotes").toCollection().modify(function (q: Quote) {
        if (q.qty !== 1) return;
        const part = partMap.get(q.partId);
        if (!part || part.qty <= 1) return;
        const shippingPerUnit = (q.shippingCost ?? 0) / part.qty;
        this.qty = part.qty;
        this.landedCost = q.unitPriceUsd + shippingPerUnit;
      });
    });
  }
}

// Singleton — safe because Dexie handles browser IndexedDB lifecycle
export const db = new QuoteLensDB();

// ─── Query Helpers ────────────────────────────────────────────────────────────

/** Get all quotes for a given part, sorted by landedCost asc (zero-price and duplicate-price quotes excluded) */
export async function getQuotesByPart(partId: number): Promise<Quote[]> {
  const all = await db.quotes.where("partId").equals(partId).sortBy("landedCost");
  const seen = new Set<string>();
  return all.filter((q) => {
    if (q.unitPriceUsd <= 0) return false;
    const key = `${q.supplierName}::${q.unitPriceUsd}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Best 3 quotes from 3 UNIQUE suppliers (diversity rule) */
export async function getBestQuotesForPart(partId: number): Promise<Quote[]> {
  const all = await getQuotesByPart(partId);
  const seen = new Set<string>();
  const best: Quote[] = [];
  for (const q of all) {
    if (!seen.has(q.supplierName)) {
      seen.add(q.supplierName);
      best.push(q);
      if (best.length === 3) break;
    }
  }
  return best;
}

/** Upsert a setting by key */
export async function upsertSetting(key: string, value: string): Promise<void> {
  const existing = await db.settings.where("key").equals(key).first();
  if (existing?.id != null) {
    await db.settings.update(existing.id, { value });
  } else {
    await db.settings.add({ key, value });
  }
}

/** Get a raw setting string value (or undefined) */
export async function getSetting(key: string): Promise<string | undefined> {
  const row = await db.settings.where("key").equals(key).first();
  return row?.value;
}

/** Parse a typed setting value */
export async function getSettingParsed<T>(key: string): Promise<T | undefined> {
  const raw = await getSetting(key);
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return raw as unknown as T;
  }
}

// ─── Market Price Helpers ─────────────────────────────────────────────────────

/** Persist a market price for an MPN+source pair (upsert by [mpn+source]) */
export async function upsertMarketPrice(mpn: string, unitPrice: number, source: string): Promise<void> {
  const mpnUpper = mpn.toUpperCase();
  const existing = await db.marketPrices.where("[mpn+source]").equals([mpnUpper, source]).first();
  const now = Date.now();
  if (existing?.id != null) {
    await db.marketPrices.update(existing.id, { unitPrice, updatedAt: now });
  } else {
    await db.marketPrices.add({ mpn: mpnUpper, unitPrice, source, updatedAt: now });
  }
}

/** Get a persisted market price for an MPN+source pair */
export async function getPersistedMarketPrice(mpn: string, source: string) {
  return db.marketPrices.where("[mpn+source]").equals([mpn.toUpperCase(), source]).first();
}

/** Delete any persisted market price for an MPN+source pair (e.g. when API returns not-found) */
export async function deleteMarketPrice(mpn: string, source: string): Promise<void> {
  await db.marketPrices.where("[mpn+source]").equals([mpn.toUpperCase(), source]).delete();
}

// ─── Project Helpers ──────────────────────────────────────────────────────────

/** Clear all parts and quotes (does not touch settings or projects) */
export async function clearAllData(): Promise<void> {
  await db.transaction("rw", db.requiredParts, db.quotes, async () => {
    await db.requiredParts.clear();
    await db.quotes.clear();
  });
}

/**
 * Save or update a project snapshot.
 * Pass `id` to overwrite an existing project, omit to create new.
 * Returns the project id.
 */
export async function saveProject(name: string, customerName: string, id?: number): Promise<number> {
  const parts = await db.requiredParts.toArray();
  const quotes = await db.quotes.toArray();
  const snapshot = JSON.stringify({ parts, quotes } satisfies ProjectSnapshot);
  const now = Date.now();

  if (id != null) {
    await db.projects.update(id, {
      name,
      customerName,
      updatedAt: now,
      partsCount: parts.length,
      quotesCount: quotes.length,
      snapshot,
    });
    return id;
  }
  return db.projects.add({
    name,
    customerName,
    createdAt: now,
    updatedAt: now,
    partsCount: parts.length,
    quotesCount: quotes.length,
    snapshot,
  });
}

/**
 * Load a project snapshot — clears current data and restores from snapshot.
 * Part IDs are remapped so quote→part references stay valid.
 */
export async function loadProject(projectId: number): Promise<void> {
  const project = await db.projects.get(projectId);
  if (!project) throw new Error("Project not found");

  const { parts, quotes } = JSON.parse(project.snapshot) as ProjectSnapshot;

  // Restore customer name into settings
  await upsertSetting("customerName", project.customerName ?? "");

  await db.transaction("rw", db.requiredParts, db.quotes, async () => {
    await db.requiredParts.clear();
    await db.quotes.clear();

    // Insert parts and map old id → new id
    const idMap = new Map<number, number>();
    for (const part of parts) {
      const oldId = part.id!;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _id, ...partData } = part;
      const newId = await db.requiredParts.add(partData);
      idMap.set(oldId, newId);
    }

    // Remap partId references and strip old ids
    const remapped = quotes.map(({ id: _id, ...q }) => ({
      ...q,
      partId: idMap.get(q.partId) ?? q.partId,
    }));
    if (remapped.length > 0) await db.quotes.bulkAdd(remapped);
  });

  // Normalize supplier names after restore
  const restored = await db.quotes.toArray();
  const toNorm = restored.filter((q) => {
    const n = normalizeSupplierName(q.supplierName);
    return n && n !== q.supplierName;
  });
  if (toNorm.length > 0) {
    await db.transaction("rw", db.quotes, async () => {
      for (const q of toNorm) {
        await db.quotes.update(q.id!, { supplierName: normalizeSupplierName(q.supplierName) });
      }
    });
  }
}
