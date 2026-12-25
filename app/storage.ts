import { openDB } from "idb";
export type Item = {
  id: string;
  name: string;
  size: number;
  sha: string;
  mime: string;
  native?: string;
  remote?: number;
  repairFor?: string;
  physicalId?: string;
  preview?: number;
  modified?: number;
  created?: number;
  captured?: number;
  related?: string;
  offset?: string;
  origin?: string;
  trashed?: number;
  rev?: number;
  verified?: number;
  objectId?: string;
  parts?: Item[];
  kind?: "part" | "commit" | "purge";
  source?: number;
  path?: string;
  v?: number;
};
export interface Provider {
  key: string;
  accountName?: string;

  deletePhotos?(items: Item[], previewOnly?: boolean): Promise<void>;
  list(): Promise<Item[]>;
  save(file: File, item: Item): Promise<void>;
  thumbnail?(item: Item): Promise<Blob | undefined>;
  stream?(item: Item): AsyncIterable<Uint8Array>;
  read(item: Item): Promise<Blob>;
}
export async function record(key: string, item: Item, state: string) {
  const db = await openDB("vaultwoven", 1, {
    upgrade(db) {
      db.createObjectStore("jobs");
    },
  });
  await db.put("jobs", { ...item, key, state }, item.id);
  db.close();
}
export async function hash(blob: Blob) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await blob.arrayBuffer(),
  );
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
