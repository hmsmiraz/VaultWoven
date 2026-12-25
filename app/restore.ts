import { bytes, pathOf } from "./engine";
import type { Item, Provider } from "./storage";
export const clean = (s: string) =>
  s
    .split(/[\\/]/)
    .map((n) =>
      n
        // oxlint-disable-next-line no-control-regex -- remove control bytes from exported paths
        .replace(/[<>:"|?*\x00-\x1f]/g, "_")
        .replace(/[. ]+$/, "")
        .trim()
        .slice(0, 180),
    )
    .filter(Boolean)
    .map((n) =>
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(n) ? "_" + n : n,
    )
    .join("/") || "file";
export const numbered = (name: string, i: number) =>
  name.replace(/(\.[^./]+)?$/, (suffix) => " (" + i + ")" + (suffix || ""));
async function exists(dir: FileSystemDirectoryHandle, name: string) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (e) {
    if ((e as Error).name === "NotFoundError") return false;
    throw e;
  }
}
export async function restore(
  p: Provider,
  items: Item[],
  directory: boolean,
  policy: string,
  progress: (s: string) => void,
  saveZip?: (data: Blob) => Promise<void>,
) {
  const w = window as any;
  const folder: FileSystemDirectoryHandle | undefined = directory
    ? await w.showDirectoryPicker({ mode: "readwrite" })
    : undefined;
  const file =
    folder || saveZip
      ? undefined
      : await w.showSaveFilePicker?.({ suggestedName: "VaultWoven.zip" });
  if (
    !folder &&
    !file &&
    items.reduce((n, i) => n + i.size, 0) > 256 * 1024 * 1024
  )
    throw Error(
      "Use a browser with streaming save support for this selection.",
    );
  const sink: FileSystemWritableFileStream | undefined =
    await file?.createWritable();
  const { ZipWriter, BlobWriter } = await import("@zip.js/zip.js");
  const writer = folder
    ? null
    : new ZipWriter(sink || new BlobWriter("application/zip"), {
        useWebWorkers: false,
        level: 0,
      });
  let count = 0,
    skipped = 0;
  const names = new Set<string>();
  try {
    for (const row of items) {
      const path = clean(pathOf(row));
      let done = 0;
      async function* stream() {
        for await (const chunk of bytes(p, row)) {
          done += chunk.length;
          progress(
            count +
              1 +
              " / " +
              items.length +
              " · " +
              path +
              " · " +
              done +
              " bytes",
          );
          yield chunk;
        }
      }
      if (folder) {
        let dir = folder;
        const bits = path.split("/");
        const base = bits.pop()!;
        for (const bit of bits)
          dir = await dir.getDirectoryHandle(bit, { create: true });
        let name = base;
        if (policy === "skip" && (await exists(dir, name))) {
          skipped++;
          continue;
        }
        if (policy === "rename")
          for (let n = 1; await exists(dir, name); n++)
            name = numbered(base, n);
        const existed = await exists(dir, name);
        const out = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable();
        try {
          for await (const chunk of stream()) await out.write(chunk);
          await out.close();
        } catch (e) {
          await out.abort().catch(() => {});
          if (!existed) await dir.removeEntry(name).catch(() => {});
          throw e;
        }
      } else {
        let name = path;
        for (let i = 1; names.has(name.toLowerCase()); i++)
          name = numbered(path, i);
        names.add(name.toLowerCase());
        const it = stream();
        await writer!.add(
          name,
          new ReadableStream({
            async pull(c) {
              const result = await it.next();
              if (result.done) c.close();
              else c.enqueue(result.value);
            },
          }),
          { lastModDate: row.modified ? new Date(row.modified) : undefined },
        );
      }
      count++;
    }
    if (writer) {
      const data = await writer.close();
      if (saveZip) await saveZip(data as Blob);
      else if (!sink) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data as Blob);
        a.download = "VaultWoven.zip";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      }
    }
    progress(count + " files verified and exported · " + skipped + " skipped");
  } catch (e) {
    await sink?.abort().catch(() => {});
    throw e;
  }
}
