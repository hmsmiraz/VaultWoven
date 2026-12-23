import { useState, useRef } from "react";
import { hash, record, type Provider, type Item } from "./storage";
const endpoint = "https://photospicker.googleapis.com/v1/";
type Pic = {
  mediaFile: { mimeType: string; filename: string; baseUrl: string };
};
type Google = {
  accounts: {
    oauth2: {
      initTokenClient(opts: {
        client_id: string;
        scope: string;
        callback: (r: { access_token?: string }) => void;
        error_callback: () => void;
      }): { requestAccessToken: () => void };
    };
  };
};
async function authorize(client_id: string) {
  const w = window as Window & { google?: Google };
  if (!w.google)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = () => resolve();
      script.onerror = reject;
      document.head.append(script);
    });
  return new Promise<string>((resolve, reject) =>
    w
      .google!.accounts.oauth2.initTokenClient({
        client_id,
        scope:
          "https://www.googleapis.com/auth/photospicker.mediaitems.readonly",
        callback: (r) => (r.access_token ? resolve(r.access_token) : reject()),
        error_callback: () => reject(),
      })
      .requestAccessToken(),
  );
}

export default function Photos({
  target,
  busy,
  lock,
  added,
}: {
  target?: Provider;
  busy: boolean;
  lock: (b: boolean) => void;
  added: (i: Item) => void;
}) {
  const [status, say] = useState(""),
    [link, show] = useState(""),
    [consent, allow] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const client = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  async function start(input: File[] | string) {
    if (!target || !consent || busy) return;
    const controller = new AbortController();
    stop.current = controller;
    const signal = controller.signal;
    let count = 0,
      skipped = 0,
      cleanup: (() => Promise<Response>) | undefined;
    lock(true);
    try {
      say("Preparing private channel…");
      const seen = new Set<string>();
      async function save(f: File) {
        signal.throwIfAborted();
        if (!f.type.startsWith("image/") || !f.size || f.size > 10485760) {
          skipped++;
          return;
        }
        const sha = await hash(f);
        if (seen.has(sha)) {
          skipped++;
          return;
        }
        const item: Item = {
          id: crypto.randomUUID(),
          name: f.name,
          size: f.size,
          mime: f.type,
          path:
            (typeof input === "string" ? "Google Photos/" : "Device Photos/") +
            f.name,
          sha,
          v: 1,
        };
        signal.throwIfAborted();
        await record(target!.key, item, "Pending");
        try {
          await target!.save(f, item);
        } catch (e) {
          await record(target!.key, item, "Interrupted");
          throw e;
        }
        seen.add(sha);
        added(item);
        count++;
        say(count + " uploaded · Keep this tab open");
        await record(target!.key, item, "Saved");
      }
      if (typeof input === "string") {
        say("Allow access in the Google window. Enable pop-ups if needed.");
        const token = await authorize(input);
        const headers = { Authorization: "Bearer " + token };
        async function get(path: string, method = "GET") {
          const r = await fetch(endpoint + path, {
            headers,
            method,
            signal,
            body: method === "POST" ? "{}" : undefined,
          });
          if (!r.ok) throw Error();
          return r.json();
        }
        const session = await get("sessions", "POST");
        const path = "sessions/" + encodeURIComponent(session.id);
        cleanup = () => fetch(endpoint + path, { headers, method: "DELETE" });
        const uri = new URL(session.pickerUri);
        if (uri.origin !== "https://photos.google.com") throw Error();
        show(uri.href);
        say(
          "Select photos in Google Photos and press Done. Keep this tab open.",
        );
        let current = session;
        const until =
          Date.now() +
          Math.min(
            600000,
            (parseFloat(session.pollingConfig?.timeoutIn) || 600) * 1000,
          );
        while (!current.mediaItemsSet) {
          if (Date.now() > until) throw Error();
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              Math.max(
                2000,
                1000 * parseFloat(current.pollingConfig?.pollInterval || "5s"),
              ),
            ),
          );
          current = await get(path);
        }
        show("");
        let next = "";
        do {
          const page = await get(
            "mediaItems?sessionId=" +
              encodeURIComponent(session.id) +
              (next ? "&pageToken=" + encodeURIComponent(next) : ""),
          );
          for (const { mediaFile: m } of (page.mediaItems || []) as Pic[]) {
            if (!m.mimeType.startsWith("image/")) {
              skipped++;
              continue;
            }
            const url = new URL(m.baseUrl + "=d");
            if (
              url.protocol !== "https:" ||
              !url.hostname.endsWith(".googleusercontent.com")
            )
              throw Error();
            const response = await fetch(url, { headers, signal });
            if (!response.ok) throw Error();
            if (Number(response.headers.get("content-length")) > 10485760) {
              await response.body?.cancel();
              skipped++;
              continue;
            }
            await save(
              new File([await response.blob()], m.filename, {
                type: m.mimeType,
              }),
            );
          }
          next = page.nextPageToken;
        } while (next);
      } else for (const f of input) await save(f);
      say(
        count +
          " uploaded · " +
          skipped +
          " skipped (duplicates in this batch, unsupported or over 10 MiB)",
      );
    } catch {
      say(
        (signal.aborted
          ? "Stopped. "
          : "Import interrupted. Check provider access, pop-ups and channel permissions. You can also select downloaded photos. ") +
          count +
          " uploaded.",
      );
    } finally {
      void cleanup?.().catch(() => {});
      show("");
      stop.current = null;
      lock(false);
      allow(false);
    }
  }
  return (
    <section>
      <b>Photo backup</b>
      <p>
        Keep this tab open. Only selected photos are copied. Up to 10 MiB per
        image.
      </p>
      {!target ? (
        <p>Connect Telegram and select its private channel first.</p>
      ) : (
        <label className="consent">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(e) => allow(e.target.checked)}
          />{" "}
          Automatically upload my selection to VaultWoven • Private photos on
          Telegram
        </label>
      )}
      <h3>Google Photos</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const id =
            client || String(new FormData(e.currentTarget).get("client"));
          localStorage.googleClient = id;
          void start(id);
        }}
      >
        {!client && (
          <details open>
            <summary>Google app setup</summary>
            <p>
              Enable Photos Picker API and register this browser origin in{" "}
              <a
                href="https://console.cloud.google.com/auth/clients"
                target="_blank"
                rel="noreferrer"
              >
                Google Cloud
              </a>
              .
            </p>
            <input
              required
              name="client"
              defaultValue={
                typeof window !== "undefined"
                  ? localStorage.googleClient || ""
                  : ""
              }
              placeholder="Web OAuth client ID"
              pattern="[a-zA-Z0-9\-]+\.apps\.googleusercontent\.com"
            />
          </details>
        )}
        <button disabled={!consent || busy || !target}>
          Connect Google Photos
        </button>
      </form>
      {link && (
        <p>
          <a href={link} target="_blank" rel="noreferrer">
            Choose photos in Google Photos ↗
          </a>
        </p>
      )}
      <h3>Apple Photos</h3>
      <p>
        <a
          href="https://www.icloud.com/photos/"
          target="_blank"
          rel="noreferrer"
        >
          Open iCloud Photos ↗
        </a>{" "}
        to sign in and download originals, or select photos directly from your
        device.
      </p>
      <label>
        Choose photos
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={!consent || busy || !target}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length) void start(files);
          }}
        />
      </label>
      <p role="status">{status}</p>
      {stop.current && (
        <button onClick={() => stop.current?.abort()}>
          Stop after current upload
        </button>
      )}
    </section>
  );
}
