import { openDB } from "idb";
export type Item = {
  id: string;
  name: string;
  size: number;
  sha: string;
  mime: string;
  remote?: number;
  preview?: number;
  modified?: number;
  created?: number;
  captured?: number;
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
  read(item: Item): Promise<Blob>;
}
async function api(path = "", body?: File) {
  const r = await fetch("http://127.0.0.1:8100/files" + path, {
    headers: { "X-Vault": "local" },
    method: body ? "PUT" : "GET",
    body,
  });
  if (!r.ok) throw Error("Local request failed (" + r.status + ")");
  return r;
}
export const local: Provider = {
  key: "local",
  async list() {
    const rows: Item[] = await (await api()).json();
    return rows.map((row) => {
      if (row.name?.startsWith("VW2:"))
        try {
          const meta = JSON.parse(row.name.slice(4));
          if (meta.id === row.id && meta.sha === row.sha)
            return { ...meta, size: row.size };
        } catch {}
      return row;
    });
  },
  async save(file, i) {
    const r = await api(
      "/" + i.id + "?name=" + encodeURIComponent("VW2:" + JSON.stringify(i)),
      file,
    );
    if ((await r.json()).sha !== i.sha) throw Error("Checksum mismatch");
  },
  async read(i) {
    return (await api("/" + i.id)).blob();
  },
};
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
