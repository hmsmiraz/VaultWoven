import { Capacitor, registerPlugin } from "@capacitor/core";
import { library } from "../app/telegram";
import { processTask, get, uuid, type Task, type Control } from "../app/engine";
import type { Provider } from "../app/storage";

export const ios = Capacitor.getPlatform() === "ios";
export type Preferences = {
  enabled: boolean;
  wifi: boolean;
  charging: boolean;
  battery: boolean;
  videos: boolean;
  albums: string[];
  key: string;
};
export type Status = Preferences & {
  online: boolean;
  onWifi: boolean;
  access: string;
  status: string;
  done: number;
  total: number;
  notifications: boolean;
};
type Source = {
  token: string;
  key: string;
  fingerprint: string;
  name: string;
  album: string;
  mime: string;
  size: number;
  modified: number;
  captured: number;
};
export const phone = registerPlugin<{
  next(options: { key: string }): Promise<{ source?: Source } | undefined>;
  finish(options: { token: string; ok: boolean }): Promise<void>;
  appearance(options: { dark: boolean }): Promise<void>;
  status(): Promise<Status>;
  access(): Promise<Status>;
  alerts(): Promise<Status>;
  albums(): Promise<{ rows: { id: string; title: string; count: number }[] }>;
  configure(options: Preferences): Promise<Status>;
  pause(): Promise<Status>;
  scan(): Promise<void>;
  read(options: {
    token: string;
    offset: number;
    length: number;
  }): Promise<{ data: string }>;
  save(options: {
    name: string;
    data: string;
    first: boolean;
    last: boolean;
  }): Promise<void>;
}>("GalleryBackup");
declare global {
  interface Window {
    VWSource?: { read(token: string, offset: number, length: number): string };
    vwStart: (s: Source) => void;
    vwCancel: (token: string) => void;
    vwResult: string;
  }
}
let active = "",
  control: Control = {},
  remote: Provider | undefined;
window.vwResult = "idle";
window.vwCancel = (token) => {
  if (active === token) control.stop = "Paused";
};
window.vwStart = async (s) => {
  if (active) return;
  active = s.token;
  control = {};
  window.vwResult = active + ":starting";
  try {
    const p = remote?.key === s.key ? remote : (remote = await library(false));
    if (p.key !== s.key || !localStorage.telegramPreferred)
      throw Error("account");
    const jobKey = p.key + "/camera/" + s.fingerprint;
    const job = (await get<Task>("meta", jobKey)) ?? {
      id: uuid(),
      path: s.album + "/" + s.name,
      origin: ios ? "iOS" : "Android",
      size: s.size,
      modified: s.modified,
      captured: s.captured || undefined,
      created: Date.now(),
      state: "Queued",
      done: 0,
    };
    if (job.state !== "Complete")
      await processTask(
        p,
        job,
        control,
        (j) => {
          window.vwResult =
            active +
            ":" +
            j.state +
            " " +
            Math.floor((100 * j.done) / j.size) +
            "%";
        },
        {
          key: jobKey,
          name: s.name,
          type: s.mime,
          async read(start, end) {
            const pieces: ArrayBuffer[] = [];
            for (let offset = start; offset < end; offset += 393216) {
              if (control.stop) throw Error("Paused");
              const length = Math.min(393216, end - offset);
              const data = window.VWSource
                ? window.VWSource.read(s.token, offset, length)
                : (await phone.read({ token: s.token, offset, length })).data;
              const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
              if (bytes.length !== length) throw Error("Source changed");
              pieces.push(bytes.buffer);
            }
            return new Blob(pieces);
          },
        },
      );
    if (String(job.state) !== "Complete") throw Error("Incomplete");
    window.vwResult = active + ":ok";
    window.dispatchEvent(new Event("backedup"));
  } catch {
    remote = undefined;
    window.vwResult = active + ":failed";
  } finally {
    active = "";
  }
};

export function startPhotoChecks(key: string) {
  let stopped = false,
    timer: number | undefined,
    token = "";
  async function tick() {
    try {
      if (stopped || document.hidden || active) return;
      const job = await phone.next({ key });
      if (!job?.source) return;
      const source = job.source;
      token = source.token;
      try {
        if (!stopped && source.key === key) await window.vwStart(source);
      } finally {
        await phone.finish({ token, ok: window.vwResult === token + ":ok" });
        token = "";
      }
    } catch {
      if (!stopped) window.dispatchEvent(new Event("backupUnavailable"));
    } finally {
      if (!stopped) timer = window.setTimeout(tick, 2500);
    }
  }
  void tick();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    if (token) window.vwCancel(token);
  };
}
