import {
  random,
  seal,
  open,
  encode,
  base64,
  unbase,
  subkey,
  recoveryCode,
} from "./vault/crypto";
import { bytesToHex } from "@noble/hashes/utils.js";
const root = (b: Uint8Array<ArrayBuffer>) => {
  if (b.length !== 32) throw Error();
  return crypto.subtle.importKey("raw", b, "HKDF", false, [
    "deriveBits",
    "deriveKey",
  ]);
};
export const max = 4194304;
export type Link = {
  id: string;
  fragment: string;
  owner: string;
  label?: string;
};
export type Info = {
  state: string;
  reads?: number;
  cap?: number;
  expires?: string;
  size?: number;
};
export async function relay(
  action: string,
  id = "",
  secret = "",
  extra: Record<string, string> = {},
  body?: Blob,
) {
  const headers: Record<string, string> = {
    "x-vw-action": action,
    "x-vw-id": id,
    "x-vw-secret": secret,
  };
  for (const [k, v] of Object.entries(extra)) headers["x-vw-" + k] = v;
  return fetch("/api/relay", {
    method: "POST",
    headers,
    body,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
}
export const status = async (id: string): Promise<Info> =>
  (await relay("status", id)).json();
const sha = async (v: string) =>
  bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)),
    ),
  );
async function proof(key: CryptoKey, id: string) {
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: encode(id),
          info: encode("vw-share-authorization-v1"),
        },
        key,
        256,
      ),
    ),
  );
}
async function wrapping(pass: string, salt: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, hash: "SHA-256", iterations: 600000 },
    k,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function prepare(files: File[], pass: string) {
  const id = crypto.randomUUID(),
    owner = recoveryCode(),
    secret = random(32),
    salt = random(16);
  const key = await root(secret);
  const fragment = pass
    ? base64(salt) +
      "." +
      base64(
        await seal(await wrapping(pass, salt), secret, [
          "share",
          1,
          id,
          "wrap",
        ]),
      )
    : base64(secret);
  secret.fill(0);
  const names = encode(files.map((f) => [f.name, f.size]));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, names.length);
  const data = new Blob([length, names, ...files]);
  if (!files.length || data.size + 28 > max) throw Error();
  const payload = new Blob([
    await seal(
      await subkey(key, id, "share-data"),
      new Uint8Array(await data.arrayBuffer()),
      ["share", 1, id],
    ),
  ]);
  return {
    link: {
      id,
      fragment,
      owner,
      label:
        files.length === 1
          ? files[0].name
          : files[0].name + " + " + (files.length - 1) + " more",
    },
    payload,
    auth: await sha(await proof(key, id)),
    ownerHash: await sha(owner),
  };
}
export async function receive(
  id: string,
  fragment: string,
  pass: string,
  progress: (s: string) => void,
) {
  const parts = fragment.split(".");
  let key: CryptoKey;
  try {
    const raw =
      parts.length === 1
        ? unbase(parts[0])
        : await open(await wrapping(pass, unbase(parts[0])), unbase(parts[1]), [
            "share",
            1,
            id,
            "wrap",
          ]);
    key = await root(raw);
    raw.fill(0);
  } catch {
    throw Error("Incorrect password or damaged link.");
  }
  progress("Downloading encrypted copy…");
  const r = await relay("download", id, await proof(key, id));
  if (!r.ok) throw Error("Download " + (await r.json()).state);
  progress("Decrypting on this device…");
  const data = await open(
    await subkey(key, id, "share-data"),
    new Uint8Array(await r.arrayBuffer()),
    ["share", 1, id],
  );
  const len = new DataView(data.buffer).getUint32(0);
  const entries = JSON.parse(
    new TextDecoder().decode(data.subarray(4, len + 4)),
  );
  if (!Array.isArray(entries) || entries.length > 100) throw Error();
  let offset = len + 4;
  const files = entries.map(([name, size]) => {
    if (
      typeof name !== "string" ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size + offset > data.length
    )
      throw Error();
    const file = new File([data.subarray(offset, offset + size)], name, {
      type: "application/octet-stream",
    });
    offset += size;
    return file;
  });
  if (offset !== data.length) throw Error();
  return files;
}
export function saveFile(f: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(f);
  const name = f.name
    .replace(/[^\p{L}\p{N} ._()-]/gu, "_")
    .replace(/^[. ]+/, "")
    .slice(0, 180);
  a.download = /\.(jpg|jpeg|png|gif|webp|txt|pdf|mp4|mov|mp3|zip|json)$/i.test(
    name,
  )
    ? name
    : name + ".bin";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
