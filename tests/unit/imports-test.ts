import assert from "node:assert/strict";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";
import { exportBatch } from "../../app/imports";
import { pickerApproved } from "../../app/google";
async function test() {
  const z = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  const path = "Takeout/Google Photos/Family/pic.jpg";
  for (const [name, text] of [
    [path, "unchanged image"],
    [
      path + ".supplemental-metadata.json",
      JSON.stringify({ photoTakenTime: { timestamp: "1610000000" } }),
    ],
    ["Family/song.exe", "unsupported"],
    ["compressed.jpg", "0".repeat(1000000)],
    ["orphan.jpg.json", "{}"],
  ])
    await z.add(name, new TextReader(text));
  const file = new File([Uint8Array.from(await z.close())], "takeout.zip");
  const signal = new AbortController().signal;
  const danger = new ZipWriter(new Uint8ArrayWriter(), {
    useWebWorkers: false,
  });
  await danger.add("../danger.jpg", new TextReader("blocked"));
  const badFile = new File(
    [Uint8Array.from(await danger.close())],
    "unsafe.zip",
  );
  await assert.rejects(
    exportBatch("Google Takeout", [badFile], signal),
    /unsafe|inspect/i,
  );
  const batch = await exportBatch("Google Takeout", [file], signal);
  assert.equal(batch.skipped, 2);
  assert.equal(batch.jobs.length, 3);
  assert.equal(batch.jobs[0].captured, 1610000000000);
  assert.equal(batch.jobs[1].related, path);
  assert.equal(
    await (await batch.jobs[0].read(signal))?.text(),
    "unchanged image",
  );
  assert(batch.notes.some((n) => n.includes("orphan")));
  batch.close();
  const apple = await exportBatch(
    "Apple Photos",
    ["pic.heic", "pic.aae", "pic.mov"].map((n) => {
      const f = new File([n], n, { lastModified: 1700000000000 });
      Object.defineProperty(f, "webkitRelativePath", { value: "album/" + n });
      return f;
    }),
    signal,
  );
  assert.equal(apple.jobs.length, 3);
  assert.equal(apple.jobs[1].related, "album/pic.heic");
  assert.equal(apple.jobs[0].path, "album/pic.heic");
  assert.equal((await apple.jobs[0].read(signal))?.lastModified, 1700000000000);
  assert.equal(await (await apple.jobs[1].read(signal))?.text(), "pic.aae");
  apple.close();
  if (!process.env.NEXT_PUBLIC_GOOGLE_PICKER_APPROVED)
    assert(!pickerApproved());
  console.log(
    "Export safety, album paths, metadata, unchanged original bytes and review gate passed",
  );
}
test();
