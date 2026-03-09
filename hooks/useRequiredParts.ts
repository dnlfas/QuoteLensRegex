"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/database";
import type { RequiredPart } from "@/types";

export function useRequiredParts() {
  return useLiveQuery(() => db.requiredParts.orderBy("mpn").toArray(), []);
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
