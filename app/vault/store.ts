import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { hash, type Provider, type Item } from "../storage";
import {
  createKeys,
  encode,
  base64,
  open,
  parse,
  passwordWrap,
  root,
  seal,
  subkey,
  unbase,
  unwrap,
  type Wrap,
} from "./crypto";

export const chunkSize = 4 * 1024 * 1024;
type Header = { v: 1; id: string; revision: string; wrap: Wrap; index: string };
type Part = { id: string; sha: string };
export type Entry = {
  id: string;
  name: string;
  path: string;
  mime: string;
  modified: number;
  size: number;
  sha: string;
  parts: Part[];
};
export type Session = {
  p: Provider;
  header: Header;
  row: Item;
  key: CryptoKey;
  entries: Entry[];
  signal: AbortSignal;
};
export type Report = { entry: Entry; ok: boolean; reason: string };
type Progress = (s: string) => void;
const uuid = () => crypto.randomUUID();
const idOk = (id: string) =>
  typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
const sumOk = (s: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export class VaultError extends Error {}
const changed = () =>
  new VaultError(
    "The vault changed or is incomplete. Lock and reopen it before continuing.",
  );
const exclusive = <T>(p: Provider, fn: () => Promise<T>) =>
  navigator.locks.request("vw-sealed:" + p.key, fn);
function metadata(id: string, size: number, sha: string, index = false): Item {
  return {
    id,
    kind: index ? "vault-index" : "sealed",
    name: id + ".bin",
    mime: "application/octet-stream",
    v: 1,
    size,
    sha,
  };
}
async function readChecked(p: Provider, row: Item, signal: AbortSignal) {
  signal.throwIfAborted();
  if (row.size > 8388608 || row.size < 1) throw changed();
  const blob = await p.read(row);
  signal.throwIfAborted();
  if (blob.size !== row.size || (await hash(blob)) !== row.sha) throw changed();
  return new Uint8Array(await blob.arrayBuffer());
}
export async function discover(p: Provider) {
  const rows = await p.list(true);
  const indexes = rows.filter((r) => r.kind === "vault-index");
  if (indexes.length > 1 || (!indexes.length && rows.length)) throw changed();
  return { row: indexes[0] as Item | undefined, rows };
}
async function same(s: Session) {
  s.signal.throwIfAborted();
  const { row, rows } = await discover(s.p);
  if (!row || row.id !== s.row.id || row.sha !== s.row.sha) throw changed();
  s.signal.throwIfAborted();
  return rows;
}
function aad(h: Omit<Header, "index">, p: Provider) {
  return ["VW", 1, p.key, h.id, h.revision, "index", h.wrap];
}
async function write(
  p: Provider,
  signal: AbortSignal,
  key: CryptoKey,
  id: string,
  wrap: Wrap,
  entries: Entry[],
  old?: Item,
): Promise<Session> {
  const fields = { v: 1 as const, id, revision: uuid(), wrap };
  const fileList = encode(entries);
  let index: string;
  try {
    index = base64(
      await seal(await subkey(key, id, "manifest"), fileList, aad(fields, p)),
    );
  } finally {
    fileList.fill(0);
  }
  const header = { ...fields, index };
  const file = new File([encode(header)], id + ".bin", {
    type: "application/octet-stream",
  });
  if (file.size > 8388608)
    throw new VaultError("Vault index is full. No new files were committed.");
  const row = metadata(id, file.size, await hash(file), true);
  signal.throwIfAborted();
  if (old) {
    if (!p.replaceIndex) throw changed();
    await p.replaceIndex(old, file, row);
  } else await p.save(file, row);
  const current = await discover(p);
  if (!current.row || current.row.sha !== row.sha) throw changed();
  await readChecked(p, current.row, signal);
  signal.throwIfAborted();
  return { p, signal, key, header, row: current.row, entries };
}
export async function create(
  p: Provider,
  pass: string,
  code: string,
  signal: AbortSignal,
) {
  return exclusive(p, async () => {
    if ((await discover(p)).row) throw changed();
    const id = uuid();
    const { key, wrap } = await createKeys(id, pass, code);
    return write(p, signal, key, id, wrap, []);
  });
}
function validate(entries: Entry[]) {
  if (!Array.isArray(entries)) throw changed();
  const seen = new Set<string>();
  for (const e of entries) {
    if (
      !idOk(e.id) ||
      typeof e.name !== "string" ||
      typeof e.mime !== "string" ||
      typeof e.path !== "string" ||
      !sumOk(e.sha) ||
      !Number.isSafeInteger(e.size) ||
      e.size < 0 ||
      !Array.isArray(e.parts) ||
      e.parts.length !== Math.max(1, Math.ceil(e.size / chunkSize)) ||
      seen.has(e.id)
    )
      throw changed();
    seen.add(e.id);
    for (const part of e.parts) {
      if (!idOk(part.id) || !sumOk(part.sha) || seen.has(part.id))
        throw changed();
      seen.add(part.id);
    }
  }
}
async function readEntries(h: Header, key: CryptoKey, p: Provider) {
  const plain = await open(
    await subkey(key, h.id, "manifest"),
    unbase(h.index),
    aad(h, p),
  );
  try {
    const entries = parse(plain) as Entry[];
    validate(entries);
    return entries;
  } finally {
    plain.fill(0);
  }
}
export async function unlock(
  p: Provider,
  secret: string,
  signal: AbortSignal,
  resetTo?: string,
  useRecovery = resetTo !== undefined,
) {
  const { row } = await discover(p);
  if (!row) throw changed();
  const h = parse(await readChecked(p, row, signal)) as Header;
  if (h.v !== 1 || !idOk(h.id) || !idOk(h.revision) || h.id !== row.id)
    throw changed();
  const bytes = await unwrap(h.id, h.wrap, secret, useRecovery);
  try {
    const key = await root(bytes);
    const entries = await readEntries(h, key, p);
    const session = { p, header: h, key, row, entries, signal };
    signal.throwIfAborted();
    if (resetTo === undefined) return session;
    const wrap = { ...h.wrap, ...(await passwordWrap(bytes, h.id, resetTo)) };
    return await exclusive(p, async () => {
      await same(session);
      return write(p, signal, key, h.id, wrap, entries, row);
    });
  } finally {
    bytes.fill(0);
  }
}
const context = (s: Session, e: Entry, id: string, n: number) => [
  "VW",
  1,
  s.header.id,
  "part",
  e.id,
  id,
  n,
  Math.max(1, Math.ceil(e.size / chunkSize)),
  e.size,
];
async function* chunks(
  s: Session,
  e: Entry,
  rows: Map<string, Item>,
  progress: Progress,
) {
  const digest = sha256.create();
  let size = 0;
  for (const [n, part] of e.parts.entries()) {
    progress("Verifying part " + (n + 1) + " of " + e.parts.length);
    const row = rows.get(part.id);
    if (!row || row.kind !== "sealed")
      throw new VaultError("Missing encrypted part " + (n + 1));
    if (row.sha !== part.sha)
      throw new VaultError("Changed encrypted part " + (n + 1));
    const plain = await open(
      await subkey(s.key, s.header.id, "file:" + e.id + ":" + n),
      await readChecked(s.p, row, s.signal),
      context(s, e, part.id, n),
    );
    try {
      s.signal.throwIfAborted();
      digest.update(plain);
      size += plain.length;
      yield plain;
    } finally {
      plain.fill(0);
    }
  }
  if (size !== e.size || bytesToHex(digest.digest()) !== e.sha)
    throw new VaultError("Size or checksum mismatch");
}
const mapRows = (rows: Item[]) => new Map(rows.map((i) => [i.id, i]));
export async function add(
  s: Session,
  file: File,
  progress: Progress,
  importPath?: string,
  captured?: number,
) {
  return exclusive(s.p, async () => {
    await same(s);
    const e: Entry = {
      id: uuid(),
      name: file.name,
      path: importPath || file.webkitRelativePath || file.name,
      mime: file.type,
      modified: captured || file.lastModified,
      size: file.size,
      parts: [],
      sha: "",
    };
    const digest = sha256.create();
    const count = Math.max(1, Math.ceil(file.size / chunkSize));
    for (let n = 0; n < count; n++) {
      s.signal.throwIfAborted();
      progress("Encrypting and sending part " + (n + 1) + " of " + count);
      const id = uuid();
      const bytes = new Uint8Array(
        await file.slice(n * chunkSize, (n + 1) * chunkSize).arrayBuffer(),
      );
      let cipher: Uint8Array<ArrayBuffer>;
      try {
        digest.update(bytes);
        // A fresh HKDF subkey per file and part keeps nonce domains disjoint.
        cipher = await seal(
          await subkey(s.key, s.header.id, "file:" + e.id + ":" + n),
          bytes,
          context(s, e, id, n),
        );
      } finally {
        bytes.fill(0);
      }
      const sealed = new File([cipher], id + ".bin", {
        type: "application/octet-stream",
      });
      const row = metadata(id, sealed.size, await hash(sealed));
      s.signal.throwIfAborted();
      await s.p.save(sealed, row);
      e.parts.push({ id, sha: row.sha });
    }
    e.sha = bytesToHex(digest.digest());
    const rows = mapRows(await same(s));
    for await (const _ of chunks(s, e, rows, progress)) {
      /* Verify before publishing. */
    }
    await same(s);
    return write(
      s.p,
      s.signal,
      s.key,
      s.header.id,
      s.header.wrap,
      [e, ...s.entries],
      s.row,
    );
  });
}
export async function verify(s: Session, progress: Progress) {
  const rows = mapRows(await same(s));
  const remote = parse(await readChecked(s.p, s.row, s.signal));
  const entries = await readEntries(remote, s.key, s.p);
  const reports: Report[] = [];
  for (const [i, entry] of entries.entries()) {
    try {
      for await (const _ of chunks(s, entry, rows, (n) =>
        progress(i + 1 + " / " + entries.length + " · " + n),
      )) {
      }
      reports.push({
        entry,
        ok: true,
        reason: "Size, checksum and all parts verified",
      });
    } catch (e) {
      s.signal.throwIfAborted();
      reports.push({
        entry,
        ok: false,
        reason:
          e instanceof VaultError
            ? e.message
            : "Authentication, checksum or download failed",
      });
    }
  }
  const latest = mapRows(await same(s));
  for (const result of reports) {
    if (
      result.ok &&
      result.entry.parts.some((part) => {
        const row = latest.get(part.id);
        return (
          !row ||
          row.kind !== "sealed" ||
          row.sha !== part.sha ||
          row.size !== rows.get(part.id)?.size
        );
      })
    ) {
      result.ok = false;
      result.reason = "A part changed during verification. Keep your original.";
    }
  }
  return reports;
}
export async function restore(s: Session, e: Entry, progress: Progress) {
  if (e.size > 128 * 1024 * 1024)
    throw new VaultError("Use streaming restore in a desktop browser.");
  const parts: BlobPart[] = [];
  for await (const bytes of chunks(s, e, mapRows(await same(s)), progress))
    parts.push(new Blob([bytes]));
  s.signal.throwIfAborted();
  return new Blob(parts, { type: "application/octet-stream" });
}
export async function streamTo(
  s: Session,
  e: Entry,
  handle: FileSystemFileHandle,
  progress: Progress,
) {
  const out = await handle.createWritable();
  try {
    for await (const b of chunks(s, e, mapRows(await same(s)), progress))
      await out.write(b);
    s.signal.throwIfAborted();
    await out.close();
  } catch (err) {
    await out.abort().catch(() => {});
    throw err;
  }
}
