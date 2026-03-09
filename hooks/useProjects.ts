"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/database";

export function useProjects() {
  return useLiveQuery(
    () => db.projects.toArray().then((ps) => ps.sort((a, b) => b.updatedAt - a.updatedAt)),
    []
  ) ?? [];
}
