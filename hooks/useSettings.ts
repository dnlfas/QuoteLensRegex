"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db, upsertSetting, getSettingParsed } from "@/lib/db/database";
import type { SettingKey } from "@/types";

export function useSetting(key: SettingKey): string | undefined {
  return useLiveQuery(
    () => db.settings.where("key").equals(key).first().then((r) => r?.value),
    [key]
  );
}

export function useSettingParsed<T>(key: SettingKey): T | undefined {
  return useLiveQuery(async () => {
    return getSettingParsed<T>(key);
  }, [key]);
}

export async function saveSetting(key: SettingKey, value: unknown): Promise<void> {
  await upsertSetting(key, JSON.stringify(value));
}

export async function readSetting<T>(key: SettingKey): Promise<T | undefined> {
  return getSettingParsed<T>(key);
}
