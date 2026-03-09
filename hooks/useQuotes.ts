"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db, getBestQuotesForPart, getQuotesByPart } from "@/lib/db/database";
import type { Quote } from "@/types";

export function useQuotesForPart(partId: number | undefined) {
  return useLiveQuery(
    () => (partId != null ? getQuotesByPart(partId) : Promise.resolve([])),
    [partId]
  );
}

export function useBestQuotesForPart(partId: number | undefined) {
  return useLiveQuery(
    () => (partId != null ? getBestQuotesForPart(partId) : Promise.resolve([])),
    [partId]
  );
}

export function useAllQuotes() {
  return useLiveQuery(() => db.quotes.orderBy("createdAt").reverse().toArray(), []);
}

export async function saveQuote(quote: Omit<Quote, "id">): Promise<number> {
  return db.quotes.add(quote);
}

export async function bulkSaveQuotes(
  quotes: Omit<Quote, "id">[]
): Promise<void> {
  await db.quotes.bulkAdd(quotes);
}

export async function updateQuote(
  id: number,
  changes: Partial<Omit<Quote, "id">>
): Promise<void> {
  await db.quotes.update(id, changes);
}

export async function deleteQuote(id: number): Promise<void> {
  await db.quotes.delete(id);
}

export async function deleteQuotesForPart(partId: number): Promise<void> {
  await db.quotes.where("partId").equals(partId).delete();
}
