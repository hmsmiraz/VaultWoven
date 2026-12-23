// Only Web Crypto primitives. Header v1 fixes HKDF-SHA256 and AES-256-GCM with full tags.
const utf = new TextEncoder();
const decode = new TextDecoder("utf-8", { fatal: true });
export const encode = (v: unknown) => utf.encode(JSON.stringify(v));
export const parse = (b: Uint8Array) => JSON.parse(decode.decode(b));
export const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));
export function base64(b: Uint8Array) {
  let result = "";
  for (let i = 0; i < b.length; i += 0x6000)
    result += btoa(String.fromCharCode(...b.subarray(i, i + 0x6000)));
  return result;
}
export function unbase(s: string) {
  if (typeof s !== "string") throw Error("Invalid encoding");
  return Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
}
export function recoveryCode() {
  return base64(random(32))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
async function recovery(code: string) {
  const s = code.trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(s)) throw Error("Invalid key");
  const bytes = unbase(s.replace(/-/g, "+").replace(/_/g, "/") + "=");
  if (base64(bytes).slice(0, -1) !== s.replace(/-/g, "+").replace(/_/g, "/"))
    throw Error("Invalid key");
  try {
    return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    bytes.fill(0);
  }
}
export function strong(s: string) {
  return (
    s.trim().length >= 15 &&
    s.length <= 512 &&
    new Set(s).size >= 7 &&
    !/^(.{1,16})\1+$/i.test(s) &&
    !/(password|123456789|qwertyuiop)/i.test(s)
  );
}
type Kdf = { salt: string; rounds: number };
export type Wrap = { kdf: Kdf; password: string; recovery: string };
async function passwordKey(pass: string, kdf: Kdf) {
  if (
    !Number.isInteger(kdf.rounds) ||
    kdf.rounds < 600000 ||
    kdf.rounds > 3000000
  )
    throw Error("Invalid KDF");
  const salt = unbase(kdf.salt);
  if (salt.length !== 16) throw Error("Invalid KDF");
  const input = utf.encode(pass);
  try {
    const key = await crypto.subtle.importKey("raw", input, "PBKDF2", false, [
      "deriveKey",
    ]);
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", iterations: kdf.rounds, salt, hash: "SHA-256" },
      key,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    input.fill(0);
  }
}
async function calibrated() {
  const salt = base64(random(16));
  const t = performance.now();
  await passwordKey("calibration", { salt, rounds: 600000 });
  const ms = Math.max(1, performance.now() - t);
  return {
    salt: base64(random(16)),
    rounds: Math.max(600000, Math.min(3000000, Math.ceil((600000 * 400) / ms))),
  };
}
export async function seal(
  key: CryptoKey,
  plain: Uint8Array<ArrayBuffer>,
  context: unknown,
) {
  const iv = random(12);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encode(context), tagLength: 128 },
    key,
    plain,
  );
  const result = new Uint8Array(iv.length + ciphertext.byteLength);
  result.set(iv);
  result.set(new Uint8Array(ciphertext), 12);
  return result;
}
export async function open(
  key: CryptoKey,
  box: Uint8Array<ArrayBuffer>,
  context: unknown,
) {
  if (box.length < 28) throw Error("Invalid ciphertext");
  return new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: box.subarray(0, 12),
        additionalData: encode(context),
        tagLength: 128,
      },
      key,
      box.subarray(12),
    ),
  );
}
export async function root(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length !== 32) throw Error("Invalid master");
  return crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveKey"]);
}
export const subkey = (key: CryptoKey, id: string, domain: string) =>
  crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: utf.encode(id),
      info: encode(["vaultwoven", 1, domain]),
    },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
export async function passwordWrap(
  bytes: Uint8Array<ArrayBuffer>,
  id: string,
  pass: string,
) {
  if (!strong(pass)) throw Error("Weak passphrase");
  const kdf = await calibrated();
  const password = base64(
    await seal(await passwordKey(pass, kdf), bytes, [
      "VW",
      1,
      id,
      "passphrase",
      kdf,
    ]),
  );
  return { password, kdf };
}
export async function createKeys(id: string, pass: string, code: string) {
  const bytes = random(32);
  try {
    const wrap: Wrap = {
      ...(await passwordWrap(bytes, id, pass)),
      recovery: base64(
        await seal(await recovery(code), bytes, ["VW", 1, id, "recovery"]),
      ),
    };
    return { key: await root(bytes), wrap };
  } finally {
    bytes.fill(0);
  }
}
export async function unwrap(
  id: string,
  w: Wrap,
  secret: string,
  reset: boolean,
) {
  return reset
    ? open(await recovery(secret), unbase(w.recovery), [
        "VW",
        1,
        id,
        "recovery",
      ])
    : open(await passwordKey(secret, w.kdf), unbase(w.password), [
        "VW",
        1,
        id,
        "passphrase",
        w.kdf,
      ]);
}
