import { original } from "./engine";
import type { Item, Provider } from "./storage";

type Preview = { blob: Blob; small: boolean };

// Keep previews only for the lifetime of this connected provider. Downloads,
// restores and integrity checks always go through the original read path.
class PreviewCache {
  entries = new Map<string, Preview>();
  pending = new Map<string, Promise<Preview>>();
  size = 0;
  active = 0;
  waiting: Array<() => void> = [];
  remove(key: string) {
    this.size -= this.entries.get(key)?.blob.size || 0;
    this.entries.delete(key);
  }
  async run(key: string, load: () => Promise<Preview>) {
    if (this.active >= 3)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active++;
    try {
      const value = await load();
      this.entries.set(key, value);
      this.size += value.blob.size;
      while (this.size > 24 * 1024 * 1024 || this.entries.size > 180) {
        this.remove(this.entries.keys().next().value!);
      }
      return value;
    } finally {
      this.pending.delete(key);
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
const sessions = new WeakMap<Provider, PreviewCache>();
function identity(i: Item) {
  return JSON.stringify([
    i.id,
    i.sha,
    i.remote,
    i.size,
    i.mime,
    i.parts?.map((p) => p.remote),
  ]);
}
export function invalidatePreview(p: Provider, i: Item, small = false) {
  const cache = sessions.get(p);
  const key = identity(i);
  if (cache?.entries.get(key)?.small === small) cache.remove(key);
  if (!small) cache?.remove("full:" + key);
}
async function readOriginal(p: Provider, i: Item) {
  try {
    return await original(p, i);
  } catch (error) {
    if (
      !/network|timeout|timed out|fetch|disconnect|temporar|offline|connection|5\d\d\b/i.test(
        String(error),
      ) ||
      /FLOOD|rate limit/i.test(String(error))
    )
      throw error;
    await new Promise((resolve) => setTimeout(resolve, 600));
    return original(p, i);
  }
}
export function preview(p: Provider, i: Item, fullOnly = false) {
  let cache = sessions.get(p);
  if (!cache) {
    cache = new PreviewCache();
    sessions.set(p, cache);
  }
  const base = identity(i);
  const key =
    fullOnly || (!cache.entries.has(base) && cache.entries.has("full:" + base))
      ? "full:" + base
      : base;
  const hit = cache.entries.get(key);
  if (hit) {
    cache.entries.delete(key);
    cache.entries.set(key, hit);
    return Promise.resolve(hit);
  }
  const pending = cache.pending.get(key);
  if (pending) return pending;
  const task = cache.run(key, async () => {
    if (!fullOnly && p.thumbnail && i.mime?.startsWith("image/")) {
      const thumb = await p.thumbnail(i).catch(() => undefined);
      if (thumb?.size) return { blob: thumb, small: true };
    }
    return { blob: await readOriginal(p, i), small: false };
  });
  cache.pending.set(key, task);
  return task;
}
