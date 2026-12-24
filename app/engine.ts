import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { openDB } from "idb";
import { hash, type Item, type Provider } from "./storage";

export const block = 8 * 1024 * 1024;
export const pathOf = (r: Item) => r.path || r.name;
export const dateOf = (r: Item) => r.captured || r.modified || r.created || 0;
export const uuid = () => crypto.randomUUID() as string;
export const db = () =>
  openDB("vw-ordinary-2", 1, {
    upgrade(d) {
      for (const s of ["cache", "queue", "sources", "meta", "files"])
        d.createObjectStore(s);
    },
  });
export async function put(s: string, k: string, v: unknown) {
  const d = await db();
  try {
    await d.put(s, v, k);
  } finally {
    d.close();
  }
}
export async function get<T>(s: string, k: string): Promise<T | undefined> {
  const d = await db();
  try {
    return await d.get(s, k);
  } finally {
    d.close();
  }
}
export async function all<T>(s: string, k: string): Promise<T[]> {
  const d = await db();
  try {
    return await d.getAll(s, IDBKeyRange.bound(k + "/", k + "/\uffff"));
  } finally {
    d.close();
  }
}
export async function forget(s: string, k: string) {
  const d = await db();
  try {
    await d.delete(s, k);
  } finally {
    d.close();
  }
}
export function latest(rows: Item[]) {
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (seen.has(pathOf(r))) return false;
    seen.add(pathOf(r));
    return !r.trashed;
  });
}
export async function snapshot(p: Provider, force = false) {
  const listed = await p.list();
  const originals = new Map(
    listed.filter((r) => !r.repairFor).map((r) => [r.id, r]),
  );
  const repaired = new Set<string>();
  const raw: Item[] = [];
  for (const row of listed) {
    const { physicalId: _ignored, ...r } = row;
    if (!r.repairFor) {
      raw.push(r);
      continue;
    }
    const old = originals.get(r.repairFor);
    if (
      repaired.has(r.repairFor) ||
      r.kind === "commit" ||
      r.kind === "purge" ||
      (old && (old.sha !== r.sha || old.size !== r.size || old.kind !== r.kind))
    )
      continue;
    repaired.add(r.repairFor);
    raw.push({ ...r, id: r.repairFor, physicalId: r.id });
  }
  for (let n = raw.length - 1; n >= 0; n--)
    if (repaired.has(raw[n].id) && !raw[n].physicalId) raw.splice(n, 1);
  const references = new Map<string, Item>();
  const objects = new Map(
    raw.filter((x) => x.kind !== "commit").map((x) => [x.id, x]),
  );
  const entries = new Map<string, Item>();
  const purged = new Set<string>();
  for (const marker of raw.filter((i) => i.kind === "purge")) {
    try {
      const blob = await p.read(marker);
      if ((await hash(blob)) !== marker.sha) throw Error("invalid");
      const markerData = JSON.parse(await blob.text());
      const blobGuard = new Map<string, string>(markerData.firstParts || []);
      for (const id of markerData.ids)
        if (
          typeof id === "string" &&
          !objects.has(id) &&
          (!blobGuard.has(id) || !objects.has(blobGuard.get(id)!))
        )
          purged.add(id);
    } catch {
      /* Missing data still fails closed during replay. */
    }
  }
  let warnings = 0;
  for (const r of raw.filter((r) => !r.kind))
    entries.set(r.id, {
      ...r,
      objectId: r.id,
      rev: 0,
      parts: undefined,
      verified: undefined,
      trashed: undefined,
    });
  // Immutable channel deltas. Never apply a partial transaction or replace a valid revision with a corrupt one.
  for (const m of raw.filter((r) => r.kind === "commit").reverse()) {
    const key = p.key + "/" + m.id + "/" + m.sha;
    try {
      let body = force ? undefined : await get<Blob>("cache", key);
      if (!body || (await hash(body)) !== m.sha) body = await p.read(m);
      if ((await hash(body)) !== m.sha) throw Error("manifest");
      const e = JSON.parse(await body.text());
      if (e.version !== 2 || !Array.isArray(e.entries)) throw Error("invalid");
      const changes: Item[] = [];
      for (const i of e.entries as Item[]) {
        if (purged.has(i.id)) continue;
        // A direct channel post may be removed or replaced outside VaultWoven.
        if (i.native && i.id?.startsWith("telegram-") && !objects.has(i.id))
          continue;
        if (
          !i.id ||
          !i.path ||
          !i.name ||
          !Array.isArray(i.parts) ||
          !i.parts.length ||
          !Number.isSafeInteger(i.size) ||
          !Number.isSafeInteger(i.rev)
        )
          throw Error("invalid");
        references.set(i.id, i);
        const parts = i.parts.map((part) => {
          const found = objects.get(part.id);
          if (!found || found.sha !== part.sha || found.size !== part.size)
            throw Error("missing part");
          return found;
        });
        if (parts.reduce((n, x) => n + x.size, 0) !== i.size)
          throw Error("size");
        const old = entries.get(i.id);
        if (
          (old?.rev || 0) + 1 !== i.rev ||
          (old && (old.sha !== i.sha || old.objectId !== parts[0].id))
        )
          throw Error("conflict");
        changes.push({
          ...i,
          native: parts[0].native,
          parts,
          objectId: parts[0].id,
          remote: parts[0].remote,
          preview: parts[0].preview,
          verified: undefined,
        });
      }
      for (const i of changes) entries.set(i.id, i);
      await put("cache", key, body).catch(() => {});
    } catch {
      warnings++;
    }
  }
  const items = Array.from(entries.values()).sort(
    (a, b) => (b.created || 0) - (a.created || 0),
  );
  const checks = new Map(
    (await all<{ sha: string; time: number }>("meta", p.key + "/checks")).map(
      (v) => [v.sha, v.time],
    ),
  );
  for (const i of items) i.verified = checks.get(i.sha);
  return {
    items,
    raw,
    warnings,
    references: [...references.values()],
    purged: [...purged],
  };
}
export async function* bytes(p: Provider, row: Item) {
  // Direct channel posts have no upload checksum. Pin the first complete read on this device.
  if (row.native && p.stream) {
    const key = p.key + "/native/" + row.native;
    const expected = await get<string>("cache", key);
    const digest = sha256.create();
    let length = 0;
    for await (const chunk of p.stream(row)) {
      length += chunk.length;
      digest.update(chunk);
      yield Uint8Array.from(chunk);
    }
    const actual = bytesToHex(digest.digest());
    if (length !== row.size || (expected && expected !== actual))
      throw Error("Checksum mismatch: " + row.name);
    await put("cache", key, actual);
    if (expected)
      await put("meta", p.key + "/checks/" + row.sha, {
        sha: row.sha,
        time: Date.now(),
      });
    return;
  }
  const digest = sha256.create();
  let length = 0;
  for (const part of row.parts || [row]) {
    const blob = await p.read(part);
    if (blob.size !== part.size || (await hash(blob)) !== part.sha)
      throw Error("Missing or corrupt part: " + row.name);
    const data = new Uint8Array(await blob.arrayBuffer());
    length += data.length;
    digest.update(data);
    yield data;
  }
  if (length !== row.size || bytesToHex(digest.digest()) !== row.sha)
    throw Error("Checksum mismatch: " + row.name);
  await put("meta", p.key + "/checks/" + row.sha, {
    sha: row.sha,
    time: Date.now(),
  });
}
export async function original(p: Provider, i: Item) {
  if (i.size > 128 * 1024 * 1024)
    throw Error("Use folder restore for large files.");
  const parts: BlobPart[] = [];
  for await (const b of bytes(p, i)) parts.push(b);
  return new Blob(parts, { type: "application/octet-stream" });
}
export async function locked<T>(p: Provider, task: () => Promise<T>) {
  if (!navigator.locks)
    throw Error("This browser cannot safely coordinate backup tabs.");
  return navigator.locks.request("vw-write-" + p.key, task);
}
async function commit(p: Provider, rows: Item[], id = uuid()) {
  const entries = rows.map((r) => ({
    ...r,
    verified: undefined,
    preview: undefined,
    parts: (r.parts || [r]).map(({ id, sha, size }) => ({ id, sha, size })),
  }));
  const file = new File(
    [JSON.stringify({ version: 2, entries })],
    "VaultWoven-index-" + id + ".json",
    { type: "application/json" },
  );
  if (file.size > block) throw Error("Select fewer files per change.");
  const meta: Item = {
    v: 1,
    kind: "commit",
    name: file.name,
    id,
    size: file.size,
    mime: file.type,
    sha: await hash(file),
  };
  await p.save(file, meta);
  if ((await hash(await p.read(meta))) !== meta.sha)
    throw Error("Index verification failed");
}
export async function edit(
  p: Provider,
  rows: Item[],
  change: (r: Item) => Item,
) {
  await locked(p, async () => {
    const fresh = await snapshot(p);
    if (fresh.warnings) throw Error("Resolve missing data before editing.");
    const changes = rows.map((i) => {
      const r = fresh.items.find((x) => x.id === i.id);
      if (!r || r.rev !== i.rev || r.sha !== i.sha)
        throw Error("Library changed. Reload before editing.");
      return { ...change(r), rev: (r.rev || 0) + 1 };
    });
    await commit(p, changes);
    const after = await snapshot(p);
    if (
      after.warnings ||
      changes.some(
        (c) =>
          !after.items.some(
            (i) =>
              i.id === c.id &&
              i.rev === c.rev &&
              i.path === c.path &&
              i.trashed === c.trashed,
          ),
      )
    )
      throw Error("Concurrent edit detected");
  });
}
export type Task = {
  id: string;
  path: string;
  origin: string;
  size: number;
  modified: number;
  captured?: number;
  related?: string;
  created: number;
  state: string;
  done: number;
  rate?: number;
  error?: string;
  sha?: string;
  handle?: FileSystemFileHandle;
  checkpoint?: Item[];
  complete?: number;
  retryAt?: number;
  remote?: number;
  reused?: boolean;
};
export type Control = { stop?: string };
export async function processTask(
  p: Provider,
  j: Task,
  control: Control,
  notify: (j: Task) => void,
  source?: {
    key: string;
    name: string;
    type: string;
    read: (start: number, end: number) => Promise<Blob>;
  },
) {
  const key = p.key + "/" + j.id;
  let started = performance.now();
  async function update(state: string, done = j.done) {
    if (state !== j.state) started = performance.now();
    Object.assign(j, {
      state,
      done,
      rate: Math.round(
        (done * 1000) / Math.max(50, performance.now() - started),
      ),
    });
    await put(source ? "meta" : "queue", source?.key ?? key, j);
    notify({ ...j });
  }
  function check() {
    if (control.stop) throw Error(control.stop);
  }
  j.error = undefined;
  try {
    const file = source
      ? {
          name: source.name,
          type: source.type,
          size: j.size,
          lastModified: j.modified,
        }
      : j.handle
        ? await j.handle.getFile()
        : await get<File>("files", key);
    if (!file || file.size !== j.size || file.lastModified !== j.modified)
      throw Error("Source missing");
    const read = (start: number) =>
      source
        ? source.read(start, Math.min(j.size, start + block))
        : Promise.resolve((file as File).slice(start, start + block));
    await update("Hashing", 0);
    const digest = sha256.create();
    for (let n = 0; n < file.size; n += block) {
      check();
      digest.update(new Uint8Array(await (await read(n)).arrayBuffer()));
      await update("Hashing", Math.min(file.size, n + block));
    }
    const sha = bytesToHex(digest.digest());
    if (j.sha && j.sha !== sha) throw Error("Source changed");
    j.sha = sha;
    await locked(p, async () => {
      check();
      const index = await snapshot(p);
      if (index.warnings)
        throw Error("Index incomplete. Rescan before uploading.");
      const existing =
        index.items.find((i) => i.id === j.id) ||
        latest(index.items).find((i) => pathOf(i) === j.path && i.sha === sha);
      if (!existing) {
        for (const media of index.items) {
          if (!media.native || media.trashed || media.size !== file.size)
            continue;
          const key = p.key + "/native/" + media.native;
          const prior = await get<string>("cache", key);
          if (prior && prior !== sha) continue;
          for await (const _chunk of bytes(p, media)) check();
          if ((await get<string>("cache", key)) === sha) {
            j.reused = true;
            j.remote = media.remote;
            return;
          }
        }
      }
      const match = index.items.find(
        (i) => i.sha === sha && i.size === file.size,
      );
      const item: Item = {
        id: j.id,
        v: 1,
        name: file.name,
        path: j.path,
        mime: file.type || "application/octet-stream",
        modified: j.modified,
        captured: j.captured,
        related: j.related,
        created: j.created,
        size: file.size,
        origin: j.origin,
        sha,
      };
      if (file instanceof File && item.mime.startsWith("image/"))
        try {
          const exif = await import("exifr");
          const data = await exif.parse(file, {
            pick: ["DateTimeOriginal", "OffsetTimeOriginal"],
            reviveValues: false,
          });
          if (data?.DateTimeOriginal) {
            const date = Date.parse(
              String(data.DateTimeOriginal).replace(
                /^(\d{4}):(\d\d):(\d\d) /,
                "$1-$2-$3T",
              ) + (data.OffsetTimeOriginal || ""),
            );
            if (Number.isFinite(date)) {
              item.captured ??= date;
              item.offset = data.OffsetTimeOriginal;
            }
          }
        } catch {}
      const segments = file.size > block || JSON.stringify(item).length > 880;
      const parts: Item[] = [];
      if (existing && existing.sha !== sha)
        throw Error("Conflicting file revision");
      if (!existing && !match) {
        for (let n = 0; n < Math.max(1, file.size); n += block) {
          check();
          const chunk = segments
            ? new File([await read(n)], "VW-" + j.id + "-" + n + ".part", {
                type: "application/octet-stream",
              })
            : source
              ? new File([await read(0)], source.name, {
                  type: source.type,
                  lastModified: j.modified,
                })
              : (file as File);
          const sum = await hash(chunk);
          const prior = j.checkpoint?.[parts.length];
          const part: Item = segments
            ? {
                v: 1,
                id: prior?.id || uuid(),
                sha: sum,
                kind: "part",
                name: chunk.name,
                size: chunk.size,
                mime: chunk.type,
              }
            : item;
          if (!file.size) throw Error("Empty files unsupported");
          j.checkpoint ??= [];
          j.checkpoint[parts.length] = part;
          await update("Uploading", n);
          const remote = index.raw.find((x) => x.id === part.id);
          if (remote && remote.sha !== sum) throw Error("Conflicting part");
          if (!remote) {
            const speed =
              typeof window === "undefined"
                ? 0
                : Number(localStorage.getItem("vw-speed"));
            if ([1, 4, 10].includes(speed)) {
              const until =
                Date.now() + (chunk.size * 1000) / (speed * 1048576);
              while (Date.now() < until) {
                check();
                await new Promise((resolve) =>
                  setTimeout(resolve, Math.min(200, until - Date.now())),
                );
              }
            }
            check();
            await p.save(chunk, part);
          }
          parts.push(remote || part);
          await update("Uploading", n + chunk.size);
        }
      }
      j.reused = Boolean(match || existing);
      j.remote = existing?.remote || match?.remote || parts[0]?.remote;
      const entry = existing || {
        ...item,
        parts: match?.parts || (match ? [match] : parts),
        rev: 1,
      };
      await update("Verifying", 0);
      let offset = 0;
      for await (const data of bytes(p, entry)) {
        check();
        offset += data.length;
        await update("Verifying", offset);
      }
      if (!existing && (match || segments)) {
        check();
        await commit(p, [entry], j.id);
      }
    });
    j.complete = Date.now();
    await update("Complete", j.size);
    if (!source) await forget("files", key).catch(() => {});
  } catch (e) {
    const reason =
      e instanceof Error &&
      /^(Source|Conflicting|Missing|Empty|Checksum|Index|This browser)/.test(
        e.message,
      )
        ? e.message
        : "Transfer failed";
    const state =
      control.stop ||
      (e instanceof DOMException && e.name === "NotAllowedError"
        ? "Permission needed"
        : reason === "Source missing" ||
            (e instanceof DOMException && e.name === "NotFoundError")
          ? "Source missing"
          : "Failed");
    j.error = reason.slice(0, 140);
    await update(state);
    if (state === "Cancelled") await forget("files", key);
    if (state === "Failed") throw e;
  }
}

export async function purgePhotos(p: Provider, rows: Item[]) {
  if (!p.deletePhotos) throw Error("Unsupported");
  const current = await snapshot(p, true);
  if (current.warnings) throw Error("Incomplete library");
  const originals = rows.flatMap((i) => {
    const live = current.items.find((x) => x.id === i.id);
    if (
      !live ||
      live.remote !== i.remote ||
      live.rev !== i.rev ||
      live.sha !== i.sha ||
      live.trashed
    )
      throw Error("Changed object");
    return (live.parts || [live]).map((part) => {
      const file = current.raw.find(
        (r) => r.id === part.id && r.remote === part.remote,
      );
      if (
        !file ||
        file.sha !== part.sha ||
        file.physicalId ||
        (file.kind && file.kind !== "part") ||
        current.items.some(
          (other) =>
            other.id !== i.id &&
            (other.parts || [other]).some((x) => x.remote === file.remote),
        )
      )
        throw Error("Shared or changed object");
      return file;
    });
  });
  if (
    !originals.length ||
    originals.length > 100 ||
    new Set(originals.map((x) => x.remote)).size !== originals.length
  )
    throw Error("Invalid selection");
  // A deletion intent is effective only once the original has actually disappeared.
  const changed = rows.filter((i) => i.rev);
  if (changed.length) {
    const f = new File(
      [
        JSON.stringify({
          ids: changed.map((i) => i.id),
          firstParts: changed.map((i) => [i.id, i.parts?.[0]?.id || i.id]),
        }),
      ],
      "VaultWoven-deletion.json",
      { type: "application/json" },
    );
    const meta: Item = {
      id: uuid(),
      name: f.name,
      size: f.size,
      sha: await hash(f),
      mime: f.type,
      v: 1,
      kind: "purge",
    };
    await p.save(f, meta);
    if ((await hash(await p.read(meta))) !== meta.sha)
      throw Error("Deletion checkpoint failed");
  }
  await p.deletePhotos(originals);
}
