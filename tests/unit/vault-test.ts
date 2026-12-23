import assert from "node:assert/strict";
import { hash, isVault, type Item, type Provider } from "../../app/storage";
import {
  strong,
  recoveryCode,
  unbase,
  open,
  subkey,
} from "../../app/vault/crypto";
import {
  create,
  add,
  unlock,
  restore,
  verify,
  chunkSize,
} from "../../app/vault/store";
async function main() {
  Object.defineProperty(navigator, "locks", {
    value: { request: (_: string, fn: () => unknown) => fn() },
  });
  const map = new Map<string, { item: Item; file: File }>();
  const p: Provider = {
    key: "tg:test",
    async list(v = false) {
      return [...map.values()]
        .map((r) => r.item)
        .filter((i) => isVault(i) === v);
    },
    async read(i) {
      return map.get(i.id)!.file;
    },
    async save(file, item) {
      map.set(item.id, { file, item });
    },
    async replaceIndex(old, file, item) {
      assert.equal(old.sha, map.get(old.id)?.item.sha);
      await this.save(file, item);
    },
  };
  const pass = "Apricot canoe gentle compass",
    next = "Quiet violet lantern garden",
    code = recoveryCode();
  assert(!strong("aaaa"));
  const c = new AbortController();
  const start = await create(p, pass, code, c.signal);
  const input = new File(
    ["private phrase", new Uint8Array(chunkSize)],
    "confidential.png",
    { type: "image/png" },
  );
  const s = await add(start, input, () => {});
  const e = s.entries[0];
  assert.equal(e.parts.length, 2);
  assert.equal((await p.list()).length, 0);
  assert(s.header.wrap.kdf.rounds >= 600000);
  const ivs = [
    start.header.index,
    s.header.index,
    s.header.wrap.password,
    s.header.wrap.recovery,
  ].map((t) => unbase(t).slice(0, 12).join());
  for (const { item, file } of map.values()) {
    const data = new Uint8Array(await file.arrayBuffer());
    assert.equal(file.type, "application/octet-stream");
    assert.equal(file.name, item.id + ".bin");
    if (item.kind === "sealed") ivs.push(data.slice(0, 12).join());
    for (const word of [
      input.name,
      input.type,
      "private phrase",
      pass,
      code,
      e.sha,
    ]) {
      assert(!JSON.stringify(item).includes(word));
      assert(!Buffer.from(data).includes(word));
    }
  }
  assert.equal(new Set(ivs).size, ivs.length);
  await assert.rejects(add(start, input, () => {}));
  await assert.rejects(unlock(p, next, c.signal));
  await assert.rejects(unlock(p, recoveryCode(), c.signal, next));
  const revised = await unlock(
    p,
    pass,
    c.signal,
    "New iris lake melody north",
    false,
  );
  assert.equal(revised.header.wrap.recovery, s.header.wrap.recovery);
  await assert.rejects(unlock(p, pass, c.signal));
  const before = map.get(revised.row.id)!;
  const altered = new File(
    [JSON.stringify({ ...revised.header, revision: crypto.randomUUID() })],
    before.file.name,
  );
  map.set(revised.row.id, {
    item: { ...before.item, size: altered.size, sha: await hash(altered) },
    file: altered,
  });
  await assert.rejects(unlock(p, code, c.signal, next));
  map.set(revised.row.id, before);
  const fresh = await unlock(p, code, c.signal, next);
  await assert.rejects(unlock(p, pass, c.signal));
  const current = await unlock(p, next, c.signal);
  assert.equal(
    await hash(await restore(current, current.entries[0], () => {})),
    await hash(input),
  );
  assert((await verify(fresh, () => {}))[0].ok);
  const id = e.parts[1].id,
    part = map.get(id)!;
  map.delete(id);
  assert.match((await verify(current, () => {}))[0].reason, /Missing/);
  map.set(id, part);
  const bytes = new Uint8Array(await part.file.arrayBuffer());
  bytes[13] ^= 1;
  part.file = new File([bytes], part.file.name);
  assert(!(await verify(current, () => {}))[0].ok);
  await assert.rejects(restore(current, e, () => {}));
  const key = await subkey(
    current.key,
    current.header.id,
    "file:" + e.id + ":1",
  );
  await assert.rejects(
    open(key, bytes, [
      "VW",
      1,
      current.header.id,
      "part",
      e.id,
      id,
      1,
      2,
      e.size,
    ]),
  );
  c.abort();
  await assert.rejects(verify(current, () => {}));
  console.log(
    "Vault integrity, privacy, recovery, stale writes and abort passed",
  );
}
main();
