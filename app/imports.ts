import { Notice, type pick } from "./google";
export const limit = 128 * 1024 * 1024;
export type Job = {
  path: string;
  size?: number;
  captured?: number;
  related?: string;
  read: (signal: AbortSignal) => Promise<File | undefined>;
};
export type Source = "Apple Photos" | "Google Takeout" | "Google Photos";
export type Batch = {
  source: Source;
  jobs: Job[];
  notes: string[];
  skipped: number;
  close: () => void;
  until?: number;
  revoke?: () => Promise<void>;
};
export async function googleBatch(
  p: Awaited<ReturnType<typeof pick>>,
  signal: AbortSignal,
  say: (text: string) => void,
): Promise<Batch> {
  const batch: Batch = {
    source: "Google Photos",
    until: p.until,
    close: p.close,
    revoke: p.revoke,
    skipped: 0,
    notes: [],
    jobs: [],
  };
  // Picker metadata omits size. Stage a bounded selection in memory for review.
  let total = 0;
  try {
    for (const [i, m] of p.items.entries()) {
      signal.throwIfAborted();
      say(
        "Preparing Google selection " +
          (i + 1) +
          " of " +
          p.items.length +
          " in this tab…",
      );
      if (!safe(m.filename)) {
        batch.notes.push("Skipped unsafe filename");
        batch.skipped++;
        continue;
      }
      if (total >= limit) {
        batch.notes.push(m.filename + " · select in another batch");
        batch.skipped++;
        continue;
      }
      try {
        const file = await p.download(m, signal);
        if (!file?.size || total + file.size > limit) {
          batch.skipped++;
          batch.notes.push(
            m.filename + " · empty or exceeds 128 MiB selection limit",
          );
          continue;
        }
        total += file.size;
        batch.jobs.push({
          path: m.filename,
          size: file.size,
          captured: m.captured,
          read: async () => file,
        });
      } catch (e) {
        signal.throwIfAborted();
        if (
          e instanceof Notice &&
          /expired|denied|rate limit/.test(e.message)
        ) {
          if (!batch.jobs.length || e.message.includes("expired")) throw e;
          batch.notes.push(e.message);
          for (const missing of p.items.slice(i)) {
            batch.skipped++;
            batch.notes.push(missing.filename + " · not downloaded");
          }
          break;
        }
        batch.notes.push(m.filename + " · could not download, select again");
        batch.skipped++;
      }
    }
    return batch;
  } catch (e) {
    p.close();
    throw e;
  }
}
const formats: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  webp: "image/webp",
  gif: "image/gif",
  tif: "image/tiff",
  tiff: "image/tiff",
  dng: "image/x-adobe-dng",
  mov: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  webm: "video/webm",
  avi: "video/x-msvideo",
  mpg: "video/mpeg",
  "3gp": "video/3gpp",
  aae: "application/xml",
  csv: "text/csv",
  xmp: "application/rdf+xml",
  json: "application/json",
};
function typeFor(path: string) {
  const ext = path.split(".").pop()!.toLowerCase();
  return Object.hasOwn(formats, ext) ? formats[ext] : undefined;
}
function safe(path: string) {
  return (
    path.length <= 1024 &&
    // oxlint-disable-next-line no-control-regex -- reject control bytes in archive paths
    !/[:\u0000-\u001f\u007f]/.test(path) &&
    path
      .split("/")
      .every(
        (x) => x && !x.startsWith(".") && x !== "__MACOSX" && !/[. ]$/.test(x),
      )
  );
}
function date(value: unknown) {
  const n = Number(value) * 1000;
  return Number.isFinite(n) && n > 0 && n < 8640000000000000 ? n : undefined;
}
async function associate(batch: Batch, signal: AbortSignal) {
  const media = new Map<string, Job[]>();
  for (const j of batch.jobs) {
    if (!/^(image|video)\//.test(typeFor(j.path) || "")) continue;
    const path = j.path.toLowerCase();
    for (const k of [path, path.replace(/\.[^.]+$/, "")]) {
      const list = media.get(k) || [];
      list.push(j);
      media.set(k, list);
    }
  }
  let budget = 32 * 1024 * 1024;
  for (const j of batch.jobs) {
    if (!/\.(json|aae|xmp)$/i.test(j.path)) continue;
    signal.throwIfAborted();
    const dir = j.path.slice(0, j.path.lastIndexOf("/") + 1);
    let match = j.path
      .replace(/(?:\.supplemental-metadata)?\.(json|aae|xmp)$/i, "")
      .toLowerCase();
    let captured: number | undefined;
    if (/\.json$/i.test(j.path) && j.size! <= Math.min(1024 * 1024, budget)) {
      budget -= j.size!;
      try {
        const meta = JSON.parse(await (await j.read(signal))!.text());
        if (
          typeof meta.title === "string" &&
          !meta.title.includes("/") &&
          !media.has(match)
        )
          match = (dir + meta.title).toLowerCase();
        captured =
          date(meta.photoTakenTime?.timestamp) ??
          date(meta.creationTime?.timestamp);
      } catch {
        signal.throwIfAborted();
        batch.notes.push(j.path + " · unreadable metadata");
      }
    }
    const found = media.get(match);
    if (found && found.length > 1 && /\.aae$/i.test(j.path)) {
      const stills = found.filter((f) => typeFor(f.path)?.startsWith("image/"));
      if (stills.length === 1) {
        j.related = stills[0].path;
        continue;
      }
    }
    if (found?.length === 1) {
      j.related = found[0].path;
      if (captured) found[0].captured = captured;
    } else if (!/\/metadata\.json$/i.test("/" + j.path))
      batch.notes.push(j.path + " · missing or ambiguous matching media");
  }
}
export async function exportBatch(
  source: Exclude<Source, "Google Photos">,
  files: File[],
  signal: AbortSignal,
): Promise<Batch> {
  const cleanups: (() => void)[] = [];
  const batch: Batch = {
    source,
    jobs: [],
    notes: [],
    skipped: 0,
    close: () => cleanups.splice(0).forEach((f) => f()),
  };
  let count = 0,
    total = 0;
  function skip(path: string, reason: string) {
    batch.skipped++;
    batch.notes.push(path.slice(0, 220) + " · " + reason);
  }
  function accept(path: string, size: number) {
    if (!safe(path)) {
      skip(path, "unsafe or hidden path");
      return false;
    }
    if (!typeFor(path)) {
      skip(path, "unsupported format");
      return false;
    }
    if (!Number.isSafeInteger(size) || size <= 0 || size > limit) {
      skip(path, "empty or over 128 MiB");
      return false;
    }
    total += size;
    if (total > 32 * 1024 ** 3)
      throw new Notice("Select a smaller export, up to 32 GiB per batch.");
    return true;
  }
  function checkCount() {
    if (++count > 20000)
      throw new Notice("Select fewer than 20,000 entries per batch.");
  }
  try {
    for (const file of files) {
      signal.throwIfAborted();
      if (!/\.zip$/i.test(file.name)) {
        checkCount();
        const path = file.webkitRelativePath || file.name;
        if (accept(path, file.size))
          batch.jobs.push({
            path,
            size: file.size,
            read: async () =>
              new File([file], file.name, {
                type: typeFor(path),
                lastModified: file.lastModified,
              }),
          });
        continue;
      }
      const { ZipReader, BlobReader } = await import("@zip.js/zip.js");
      const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
      cleanups.push(() => void zip.close().catch(() => {}));
      for await (const entry of zip.getEntriesGenerator()) {
        checkCount();
        signal.throwIfAborted();
        if (entry.directory || !("getData" in entry)) continue;
        const path = entry.filename.replaceAll("\\", "/"),
          size = entry.uncompressedSize;
        if (
          entry.encrypted ||
          (entry.unixMode !== undefined && (entry.unixMode & 0xf000) === 0xa000)
        ) {
          skip(path, "encrypted or symbolic link");
          continue;
        }
        if (size > Math.max(1, entry.compressedSize) * 200) {
          skip(path, "unsafe compression ratio");
          continue;
        }
        if (!accept(path, size)) continue;
        const extract = entry.getData.bind(entry);
        batch.jobs.push({
          path,
          size,
          async read(signal) {
            let written = 0;
            const chunks: Blob[] = [];
            const sink = new WritableStream<Uint8Array>({
              write(bytes) {
                signal.throwIfAborted();
                written += bytes.byteLength;
                if (written > size || written > limit)
                  throw new Notice("Unexpected expanded file size.");
                chunks.push(new Blob([Uint8Array.from(bytes)]));
              },
            });
            await extract(sink, { signal, checkSignature: true });
            if (written !== size) throw new Notice("Incomplete archive entry.");
            return new File(chunks, path.split("/").pop()!, {
              type: typeFor(path),
              lastModified: entry.lastModDate.getTime(),
            });
          },
        });
      }
    }
    await associate(batch, signal);
    return batch;
  } catch (e) {
    batch.close();
    signal.throwIfAborted();
    if (e instanceof Notice) throw e;
    if (e instanceof Error && e.message === "Unsafe filename")
      throw new Notice("Unsafe archive path. This ZIP was rejected.");
    throw new Notice("Could not inspect this ZIP. Try an extracted folder.");
  }
}
