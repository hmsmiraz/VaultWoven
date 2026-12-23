import {
  snapshot,
  locked,
  bytes,
  block,
  get,
  put,
  uuid,
  pathOf,
} from "./engine";
import { hash, type Provider, type Item } from "./storage";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

type View = Awaited<ReturnType<typeof snapshot>>;
export type Finding = { row: Item; reason: string };
export type Audit = {
  at: number;
  checked: number;
  failed: number;
  action: string;
};
const prefix = (p: Provider) => p.key + "/health/";
export async function remember(p: Provider, v: View) {
  const key = prefix(p) + "inventory";
  const seen = new Map(
    ((await get<Item[]>("meta", key)) || []).map((i) => [i.id, i]),
  );
  for (const i of [...v.references, ...v.items]) {
    const prior = seen.get(i.id);
    if (!prior || prior.sha === i.sha) seen.set(i.id, i);
  }
  for (const id of v.purged) seen.delete(id);
  await put("meta", key, [...seen.values()]);
  return [...seen.values()];
}
export async function removed(p: Provider, items: Item[]) {
  const key = prefix(p) + "inventory";
  const ids = new Set(items.map((i) => i.id));
  await put(
    "meta",
    key,
    ((await get<Item[]>("meta", key)) || []).filter((i) => !ids.has(i.id)),
  );
}
export async function trail(p: Provider) {
  return (await get<Audit[]>("meta", prefix(p) + "audit")) || [];
}
async function log(
  p: Provider,
  action: string,
  checked: number,
  failed: number,
) {
  const record = { action, at: Date.now(), checked, failed };
  await put(
    "meta",
    prefix(p) + "audit",
    [record, ...(await trail(p))].slice(0, 60),
  );
}
export async function scanHealth(p: Provider, progress: (s: string) => void) {
  const view = await snapshot(p, true);
  const rows = await remember(p, view);
  const live = new Map(view.items.map((i) => [i.id, i]));
  const issues: Finding[] = [];
  for (const [n, row] of rows.entries()) {
    progress("Checking " + (n + 1) + " of " + rows.length);
    const current = live.get(row.id);
    if (!current || current.sha !== row.sha) {
      issues.push({ row, reason: "Missing or changed reference" });
      continue;
    }
    try {
      for await (const _ of bytes(p, current)) {
      }
    } catch {
      issues.push({ row, reason: "Unreadable or checksum mismatch" });
    }
  }
  await log(p, "Scan", rows.length, issues.length + view.warnings);
  return { issues, warnings: view.warnings };
}
export async function repair(
  p: Provider,
  row: Item,
  file: File,
  progress: (s: string) => void,
) {
  if (file.size !== row.size) throw Error("Source mismatch");
  const digest = sha256.create();
  for (let n = 0; n < file.size; n += block)
    digest.update(new Uint8Array(await file.slice(n, n + block).arrayBuffer()));
  if (bytesToHex(digest.digest()) !== row.sha) throw Error("Source mismatch");
  return locked(p, async () => {
    const v = await snapshot(p, true);
    if (v.purged.includes(row.id)) throw Error("Removed");
    const parts = row.parts || [row];
    const byId = new Map(v.raw.map((part) => [part.id, part]));
    let offset = 0;
    const jobs: { f: File; meta: Item }[] = [];
    for (const part of parts) {
      const piece = file.slice(offset, offset + part.size);
      offset += part.size;
      if ((await hash(piece)) !== part.sha) throw Error("Part mismatch");
      const old = byId.get(part.id);
      if (old) {
        if (
          old.sha !== part.sha ||
          old.size !== part.size ||
          old.kind === "commit" ||
          old.kind === "purge"
        )
          throw Error("Changed");
        if ((await hash(await p.read(old))) === part.sha) continue;
      }
      const segmented =
        parts.length > 1 ||
        (part.id !== row.id && old?.kind === "part") ||
        part.kind === "part";
      const id = uuid(),
        name = segmented ? "VW-" + id + ".part" : row.name,
        mime = segmented ? "application/octet-stream" : row.mime;
      const meta: Item = {
        v: 1,
        id,
        repairFor: part.id,
        sha: part.sha,
        size: part.size,
        name,
        mime,
        ...(segmented
          ? { kind: "part" }
          : {
              path: pathOf(row),
              created: row.created,
              modified: row.modified,
            }),
      };
      jobs.push({ f: new File([piece], name, { type: mime }), meta });
    }
    if (offset !== file.size) throw Error();
    for (const [n, job] of jobs.entries()) {
      progress("Repairing " + (n + 1) + " of " + jobs.length);
      await p.save(job.f, job.meta);
      if ((await hash(await p.read(job.meta))) !== job.meta.sha) throw Error();
    }
    const next = (await snapshot(p, true)).items.find((i) => i.id === row.id);
    if (!next || next.sha !== row.sha) throw Error();
    for await (const _ of bytes(p, next)) {
    }
    await log(p, "Verified repair", 1, 0);
  });
}
