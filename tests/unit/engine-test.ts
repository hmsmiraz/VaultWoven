import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import {
  put,
  get,
  processTask,
  edit,
  block,
  uuid,
  snapshot,
  original,
  latest,
  db,
} from "../../app/engine";
import { clean } from "../../app/restore";
import type { Item, Provider } from "../../app/storage";
import type { Task } from "../../app/engine";
async function test() {
  if (!navigator.locks)
    Object.defineProperty(navigator, "locks", {
      value: { request: (_: string, f: () => unknown) => f() },
    });
  const saved = new Map<string, { row: Item; file: File }>();
  const p: Provider = {
    key: "demo",
    async save(file, row) {
      assert(!saved.has(row.id));
      saved.set(row.id, { row: structuredClone(row), file });
    },
    async list() {
      return [...saved.values()].reverse().map((o) => structuredClone(o.row));
    },
    async read(i) {
      return saved.get(i.physicalId || i.id)!.file;
    },
  };
  async function stage(path: string, body: BlobPart) {
    const file = new File([body], path.split("/").pop()!);
    const j: Task = {
      id: uuid(),
      path,
      size: file.size,
      created: Date.now(),
      modified: file.lastModified,
      origin: "test",
      done: 0,
      state: "Queued",
    };
    await put("files", "demo/" + j.id, file);
    return j;
  }
  // Android supplies file slices on demand and persists only progress.
  const camera = new File([new Uint8Array(block + 7).fill(42)], "clip.mp4", {
    type: "video/mp4",
  });
  const task: Task = {
    id: uuid(),
    path: "Camera/clip.mp4",
    origin: "Android",
    size: camera.size,
    modified: camera.lastModified,
    created: Date.now(),
    state: "Queued",
    done: 0,
  };
  const source = {
    key: "demo/camera/1",
    name: camera.name,
    type: camera.type,
    async read(start: number, end: number) {
      assert(end - start <= block);
      return camera.slice(start, end);
    },
  };
  const pause = { stop: "" };
  await processTask(
    p,
    task,
    pause,
    (r) => {
      if (r.state === "Uploading" && r.done === block) pause.stop = "Paused";
    },
    source,
  );
  const pending = (await get<Task>("meta", source.key))!;
  assert.equal(pending.state, "Paused");
  assert.equal(await get("files", "demo/" + task.id), undefined);
  await processTask(p, pending, {}, () => {}, source);
  assert.equal(pending.state, "Complete");
  const again = { ...task, id: uuid(), checkpoint: undefined };
  await processTask(p, again, {}, () => {}, {
    ...source,
    key: "demo/camera/2",
  });
  assert.equal(again.reused, true);
  assert.equal(saved.size, 3);
  saved.clear();
  console.log(
    "Android source, bounded reads, pause, resume and duplicate skip passed",
  );
  const data = new Uint8Array(block + 17).fill(99);
  const j = await stage("first/file.png", data);
  const control = { stop: "" };
  await processTask(p, j, control, (r) => {
    if (r.state === "Uploading" && r.done === block) control.stop = "Paused";
  });
  assert.equal(saved.size, 1);
  assert.equal((await snapshot(p)).items.length, 0);
  const next = await get<Task>("queue", "demo/" + j.id);
  await processTask(p, next!, {}, () => {});
  assert.equal(saved.size, 3);
  for (const folder of ["second", "third"])
    await processTask(p, await stage(folder + "/file.png", data), {}, () => {});
  assert.equal(saved.size, 5);
  const d = await db();
  await d.clear("cache");
  d.close();
  let result = await snapshot(p);
  assert.equal(result.warnings, 0);
  assert.equal(result.items.length, 3);
  assert.deepEqual(
    new Uint8Array(await (await original(p, result.items[1])).arrayBuffer()),
    data,
  );
  await processTask(p, await stage("first/file.png", "changed"), {}, () => {});
  result = await snapshot(p);
  assert.equal(result.items.length, 4);
  assert.equal(latest(result.items).length, 3);
  const changed = result.items[0];
  await edit(p, [changed], (r) => ({ ...r, trashed: Date.now() }));
  assert.equal(latest((await snapshot(p)).items).length, 2);
  const trashed = (await snapshot(p)).items[0];
  await edit(p, [trashed], (r) => ({ ...r, trashed: undefined }));
  assert.equal(latest((await snapshot(p)).items).length, 3);
  const last = [...saved.values()].at(-1)!;
  const goodLast = last.file;
  last.file = new File(["bad"], "bad");
  const fallback = await snapshot(p, true);
  assert.equal(fallback.warnings, 1);
  assert(fallback.items[0].trashed);
  const part = [...saved.values()][0];
  const goodPart = part.file;
  part.file = new File(["bad"], "bad");
  await assert.rejects(original(p, result.items[1]), /corrupt/);
  last.file = goodLast;
  part.file = goodPart;
  const { scanHealth, repair, remember } = await import("../../app/health");
  await remember(p, result);
  const lost = result.items[1].parts![1].id;
  saved.delete(lost);
  const scan = await scanHealth(p, () => {});
  assert.equal(scan.issues.length, 3);
  const count = saved.size;
  await assert.rejects(
    repair(
      p,
      scan.issues[0].row,
      new File([new Uint8Array(data.length)], "file.png"),
      () => {},
    ),
  );
  assert.equal(saved.size, count);
  await repair(p, scan.issues[0].row, new File([data], "file.png"), () => {});
  assert.equal(saved.size, count + 1);
  assert.equal((await scanHealth(p, () => {})).issues.length, 0);
  saved.delete(changed.id);
  const missing = await scanHealth(p, () => {});
  assert.equal(missing.issues.length, 1);
  await repair(p, changed, new File(["changed"], "file.png"), () => {});
  assert.equal((await scanHealth(p, () => {})).issues.length, 0);
  console.log(
    "Missing multipart and standalone objects, rejected wrong original, verified repair passed",
  );
  assert.equal(clean("../../a/../x.png"), "a/x.png");
  console.log(
    "Interrupted multipart resume, deduplication, versions, empty cache, trash restore, corruption and path safety passed",
  );
}
test();
