import { Notice, pick } from "./google";
export const limit = 10 * 1024 * 1024;
export type Job = {
  path: string;
  read: (signal: AbortSignal) => Promise<File | undefined>;
};
export type Batch = {
  source: "Google Photos" | "Apple Photos";
  jobs: Job[];
  close: () => void;
  until?: number;
  skipped: number;
};
export function googleBatch(p: Awaited<ReturnType<typeof pick>>): Batch {
  return {
    source: "Google Photos",
    until: p.until,
    close: p.close,
    skipped: 0,
    jobs: p.items.map((m) => ({
      path: m.filename,
      read: (s) => p.download(m, s),
    })),
  };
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
  aae: "application/xml",
  csv: "text/csv",
  xmp: "application/rdf+xml",
  json: "application/json",
};
function mime(name: string) {
  return formats[name.split(".").pop()!.toLowerCase()];
}
export async function appleBatch(
  files: File[],
  signal: AbortSignal,
): Promise<Batch> {
  const jobs: Job[] = [],
    cleanups: (() => void)[] = [];
  let skipped = 0;
  const close = () => cleanups.splice(0).forEach((f) => f());
  try {
    for (const file of files) {
      signal.throwIfAborted();
      if (!/\.zip$/i.test(file.name)) {
        const type = file.type || mime(file.name);
        if (!/^(image|video)\//.test(type) || file.size > limit) {
          skipped++;
          continue;
        }
        jobs.push({
          path: file.name,
          read: async () =>
            file.type
              ? file
              : new File([file], file.name, {
                  type,
                  lastModified: file.lastModified,
                }),
        });
        continue;
      }
      const { ZipReader, BlobReader } = await import("@zip.js/zip.js");
      const reader = new ZipReader(new BlobReader(file), {
        useWebWorkers: false,
      });
      cleanups.push(() => {
        void reader.close().catch(() => {});
      });
      for await (const entry of reader.getEntriesGenerator()) {
        signal.throwIfAborted();
        if (entry.directory || !("getData" in entry)) continue;
        const extract = entry.getData.bind(entry);
        const path = entry.filename.replaceAll("\\", "/");
        const name = path.split("/").pop()!;
        if (path.startsWith("__MACOSX/") || name.startsWith(".")) continue;
        if (entry.encrypted)
          throw new Notice(
            "Unzip password-protected exports on your device before importing.",
          );
        const type = mime(name);
        if (
          !type ||
          path.startsWith("/") ||
          path.split("/").includes("..") ||
          entry.uncompressedSize > limit
        ) {
          skipped++;
          continue;
        }
        jobs.push({
          path,
          async read(signal) {
            let size = 0;
            const parts: BlobPart[] = [];
            const sink = new WritableStream<Uint8Array>({
              write(chunk) {
                size += chunk.length;
                if (size > limit)
                  throw new Notice("Archive entry exceeds the file limit.");
                parts.push(Uint8Array.from(chunk));
              },
            });
            await extract(sink, { signal, checkSignature: true });
            return new File(parts, name, {
              type,
              lastModified: entry.lastModDate.getTime(),
            });
          },
        });
      }
    }
    return { source: "Apple Photos", jobs, close, skipped };
  } catch (e) {
    close();
    if (e instanceof Notice) throw e;
    throw new Notice(
      "Could not read this ZIP. Try extracting the export on your device.",
    );
  }
}
