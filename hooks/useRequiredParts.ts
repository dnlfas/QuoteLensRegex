"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/database";
import type { RequiredPart } from "@/types";

export function useRequiredParts() {
  return useLiveQuery(() => db.requiredParts.orderBy("id").toArray(), []);
}

export function useRequiredPart(id: number) {
  return useLiveQuery(() => db.requiredParts.get(id), [id]);
}

export async function addPart(part: Omit<RequiredPart, "id">): Promise<number> {
  return db.requiredParts.add(part);
}

export async function updatePart(
  id: number,
  changes: Partial<Omit<RequiredPart, "id">>
): Promise<void> {
  await db.requiredParts.update(id, changes);
}

export async function deletePart(id: number): Promise<void> {
  // Also delete associated quotes
  await db.quotes.where("partId").equals(id).delete();
  await db.requiredParts.delete(id);
}

export async function bulkImportParts(
  parts: Omit<RequiredPart, "id">[]
): Promise<void> {
  await db.requiredParts.bulkAdd(parts);
}

/** Upsert: update existing parts matched by MPN (uppercase), add the rest. */
export async function upsertParts(
  parts: Omit<RequiredPart, "id">[]
): Promise<{ updated: number; added: number }> {
  const existing = await db.requiredParts.toArray();
  const byMpn = new Map(existing.map((p) => [p.mpn.toUpperCase(), p]));
  let updated = 0;
  let added = 0;
  for (const part of parts) {
    const match = byMpn.get(part.mpn.toUpperCase());
    if (match?.id != null) {
      await db.requiredParts.update(match.id, part);
      updated++;
    } else {
      await db.requiredParts.add(part);
      added++;
    }
  }
  return { updated, added };
}
