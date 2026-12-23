import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import type { Provider } from "./storage";
import { fmt } from "./queue";
import { pick, Notice, pickerApproved } from "./google";
import {
  exportBatch,
  googleBatch,
  type Batch,
  type Source,
  limit,
} from "./imports";
import { openVault } from "./vault-bridge";

type Progress = {
  batch: Batch;
  index: number;
  duplicates: number;
  skipped: number;
  destination?: string;
};
export default function Photos({
  transfers,
  target,
  busy,
  lock,
  importFile,
}: {
  transfers: boolean;
  target?: Provider;
  busy: boolean;
  lock: (b: boolean) => void;
  importFile: (
    file: File,
    path: string,
    origin: string,
    captured?: number,
    related?: string,
  ) => Promise<boolean>;
}) {
  const [queue, setQueue] = useState<Progress>(),
    [message, say] = useState(""),
    [link, show] = useState(""),
    [error, fail] = useState(false);
  const [active, setActive] = useState(""),
    [paused, pause] = useState(false),
    [encrypted, encrypt] = useState(false);
  const [google, setGoogle] = useState("Consent needed"),
    [apple, setApple] = useState("Ready");
  const [results, report] = useState<string[]>([]);
  const stop = useRef<AbortController | null>(null),
    hold = useRef(false);
  const log = useRef<string[]>([]);
  const [allowed, enable] = useState(false);
  useEffect(() => {
    enable(pickerApproved());
  }, []);
  const statusFor = (s: Source) =>
    s === "Apple Photos" ? setApple : setGoogle;
  const batch = queue?.batch;
  useEffect(() => {
    localStorage.removeItem("googleClient");
    return () => stop.current?.abort();
  }, []);
  useEffect(() => () => batch?.close(), [batch]);
  function clear() {
    if (batch)
      statusFor(batch.source)(
        batch.source === "Apple Photos" ? "Ready" : "Disconnected",
      );
    setQueue(undefined);
    pause(false);
    fail(false);
    say("");
    encrypt(false);
    report([]);
  }
  useEffect(() => {
    if (!batch?.until || active) return;
    const timer = setTimeout(
      () => {
        clear();
        say("Google access expired. Reconnect and select remaining items.");
        fail(true);
      },
      Math.max(0, batch.until - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [batch, active]);
  function result(text: string) {
    log.current.push(text);
    report([...log.current]);
  }
  async function run(source: Source | "upload", files?: File[]) {
    if (stop.current || busy) return;
    const controller = new AbortController(),
      signal = controller.signal;
    stop.current = controller;
    hold.current = false;
    pause(false);
    fail(false);
    lock(true);
    setActive(source);
    const status = statusFor(
      source === "upload" ? queue!.batch.source : source,
    );
    let bridge: ReturnType<typeof openVault> | undefined;
    try {
      if (source !== "upload") {
        log.current = [];
        report([]);
        status("Selecting");
        say(
          files
            ? "Inspecting export…"
            : "Select your Google account in the popup.",
        );
        const next =
          source === "Google Photos"
            ? await googleBatch(await pick(signal, show), signal, say)
            : await exportBatch(source, files!, signal);
        log.current = [...next.notes];
        report([...log.current]);
        if (!next.jobs.length) {
          next.close();
          throw new Notice("No supported items. Check the import report.");
        }
        setQueue({
          batch: next,
          index: 0,
          duplicates: 0,
          skipped: next.skipped,
        });
        status("Consent needed");
        say("Review the destination and files in Transfers before uploading.");
        return;
      }
      if (!target || !queue || !batch)
        throw new Notice("Connect Telegram first.");
      const destination = target.key + (encrypted ? "/vault" : "/library");
      if (queue.destination && queue.destination !== destination)
        throw new Notice(
          "Reconnect the original destination or clear the queue.",
        );
      queue.destination = destination;
      if (encrypted) {
        say(
          "Unlock the vault in the new tab and select Accept encrypted import. Keep both tabs open.",
        );
        bridge = openVault(target.key, signal);
        await bridge.ready;
      }
      status("Backing up");
      while (queue.index < batch.jobs.length) {
        signal.throwIfAborted();
        if (hold.current) {
          pause(true);
          status("Paused");
          say("Paused. Keep this tab open to resume.");
          return;
        }
        const job = batch.jobs[queue.index];
        say("Backing up " + job.path);
        const file = await job.read(signal);
        signal.throwIfAborted();
        if (!file || !file.size || file.size > limit) {
          queue.skipped++;
          result(job.path + " · empty or over 128 MiB");
        } else {
          const prefix = batch.source + "/";
          const duplicate = bridge
            ? await bridge.send(file, prefix + job.path, job.captured)
            : await importFile(
                file,
                prefix + job.path,
                batch.source,
                job.captured,
                job.related ? prefix + job.related : undefined,
              );
          if (duplicate) queue.duplicates++;
          result(job.path + (duplicate ? " · duplicate" : " · verified"));
        }
        queue.index++;
        setQueue({ ...queue });
      }
      setQueue(undefined);
      encrypt(false);
      status("Imported");
      say(
        queue.index -
          queue.duplicates -
          (queue.skipped - batch.skipped) +
          " uploaded · " +
          queue.duplicates +
          " duplicates · " +
          queue.skipped +
          " skipped",
      );
    } catch (e) {
      const reason = signal.aborted
        ? "Import cancelled."
        : e instanceof Notice
          ? e.message
          : "Backup interrupted. Check your connection and channel, then retry.";
      if (source === "upload" && queue)
        result(queue.batch.jobs[queue.index]?.path + " · interrupted");
      say(reason);
      fail(!signal.aborted);
      status(
        signal.aborted || reason.includes("cancelled")
          ? "Disconnected"
          : "Needs attention",
      );
      if (reason.includes("expired")) {
        setQueue(undefined);
        setGoogle("Disconnected");
      }
    } finally {
      bridge?.close();
      show("");
      stop.current = null;
      setActive("");
      lock(false);
    }
  }
  function chooser(
    source: "Apple Photos" | "Google Takeout",
    folder: boolean,
    title: string,
  ) {
    const id = source.replace(" ", "-") + (folder ? "-folder" : "-files");
    return (
      <>
        <button
          className="outline"
          disabled={busy || !!queue}
          onClick={() => document.getElementById(id)?.click()}
        >
          {title}
        </button>
        <input
          hidden
          id={id}
          type="file"
          multiple
          {...(folder
            ? { webkitdirectory: "" }
            : {
                accept:
                  source === "Apple Photos"
                    ? "image/*,video/*,.heic,.heif,.mov,.zip,.json,.xmp,.aae,.csv"
                    : ".zip",
              })}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length) void run(source, files);
          }}
        />
      </>
    );
  }
  return (
    <>
      {allowed && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onError={() => setGoogle("Unavailable")}
        />
      )}
      <div hidden={transfers}>
        <div className="provider">
          <img src="/google-photos.png" alt="" />
          <div>
            <strong>Google Photos</strong>
            <p>
              {allowed
                ? "Select up to 128 MiB for review in this tab or use an export."
                : "Direct selection awaits approval. Export Google Photos from "}
              {!allowed && (
                <a
                  href="https://takeout.google.com/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Takeout
                </a>
              )}
            </p>
            {allowed && (
              <p>
                <a
                  href="https://myaccount.google.com/connections"
                  target="_blank"
                  rel="noreferrer"
                >
                  Manage Google access
                </a>
              </p>
            )}
            <em data-ok={google === "Imported"}>
              {!allowed &&
              ["Consent needed", "Disconnected"].includes(google) &&
              queue?.batch.source !== "Google Takeout"
                ? "Export required"
                : google}
            </em>
          </div>
          <div className="actions import-actions">
            {allowed && (
              <button
                disabled={busy || !!queue}
                onClick={() => run("Google Photos")}
              >
                Connect Google Photos
              </button>
            )}
            {chooser("Google Takeout", false, "Import Takeout ZIP")}
            {chooser("Google Takeout", true, "Takeout folder")}
          </div>
        </div>
        <div className="provider">
          <img src="/apple-photos.png" alt="" />
          <div>
            <strong>Apple Photos</strong>
            <p>
              Select media or download unmodified originals from{" "}
              <a
                href="https://www.icloud.com/photos/"
                target="_blank"
                rel="noreferrer"
              >
                iCloud Photos
              </a>
              . Include sidecar files if available.
            </p>
            <em data-ok={apple === "Imported"}>{apple}</em>
          </div>
          <div className="actions import-actions">
            {chooser("Apple Photos", false, "Import from Apple Photos")}
            {chooser("Apple Photos", true, "Apple export folder")}
          </div>
        </div>
      </div>
      <div
        className="backup-controls"
        hidden={transfers && !queue && !active && !message && !results.length}
      >
        {link && (
          <p>
            Select your media and press Done.{" "}
            <a href={link} target="_blank" rel="noreferrer">
              Open Google Photos Picker ↗
            </a>
          </p>
        )}
        {queue && batch && (
          <>
            <strong>
              {batch.source} · {batch.jobs.length - queue.index} queued
            </strong>
            {!transfers && (
              <p>
                <a href="#Transfers">Review and upload in Transfers</a>
              </p>
            )}
            <div hidden={!transfers}>
              <progress
                aria-label="Import progress"
                value={queue.index}
                max={batch.jobs.length}
              />
              <p>
                {queue.index} of {batch.jobs.length} processed ·{" "}
                {queue.duplicates} duplicates · {queue.skipped} skipped ·{" "}
                {batch.jobs.some((j) => j.size === undefined)
                  ? "Google does not provide total size before download"
                  : fmt(batch.jobs.reduce((n, j) => n + (j.size || 0), 0))}
              </p>
              <details>
                <summary>Review selected files</summary>
                <ul>
                  {batch.jobs.map((j, i) => (
                    <li key={i}>
                      {j.path} {j.size !== undefined && fmt(j.size)}{" "}
                      {j.related && " · paired with " + j.related}{" "}
                      {j.captured &&
                        " · " + new Date(j.captured).toLocaleDateString()}
                    </li>
                  ))}
                </ul>
              </details>
              <p>
                {target
                  ? "Private Telegram channel · VaultWoven • Private photos · " +
                    (target.accountName || "Telegram")
                  : "Connect Telegram or switch to your Telegram library to upload."}
              </p>
              <label className="consent">
                Destination{" "}
                <select
                  aria-label="Import destination"
                  value={encrypted ? "vault" : "ordinary"}
                  disabled={busy || !!queue.destination}
                  onChange={(e) => encrypt(e.target.value === "vault")}
                >
                  <option value="ordinary">
                    Ordinary Library · unencrypted
                  </option>
                  <option value="vault">Secure vault · encrypted</option>
                </select>
              </label>
              {!busy && (
                <>
                  <button disabled={!target} onClick={() => run("upload")}>
                    {paused
                      ? "Resume import"
                      : error
                        ? "Retry import"
                        : encrypted
                          ? "Open vault to encrypt"
                          : "Upload queue to Telegram"}
                  </button>
                  {error && queue.index < batch.jobs.length && (
                    <button
                      onClick={() => {
                        result(
                          batch.jobs[queue.index].path + " · skipped by user",
                        );
                        setQueue({
                          ...queue,
                          index: queue.index + 1,
                          skipped: queue.skipped + 1,
                        });
                        fail(false);
                        say("Item skipped. Continue the remaining queue.");
                      }}
                    >
                      Skip this item
                    </button>
                  )}
                </>
              )}{" "}
            </div>{" "}
            {!busy && (
              <>
                <button className="outline" onClick={clear}>
                  Clear queue
                </button>
                {!transfers && batch.revoke && (
                  <button
                    onClick={async () => {
                      try {
                        lock(true);
                        await batch.revoke!();
                        clear();
                        say("Google disconnected. Originals unchanged.");
                      } catch {
                        say(
                          "Could not revoke access. Review your Google account permissions.",
                        );
                      } finally {
                        lock(false);
                      }
                    }}
                  >
                    Disconnect Google
                  </button>
                )}
              </>
            )}
          </>
        )}
        {active === "upload" ? (
          transfers ? (
            <button
              onClick={() => {
                hold.current = true;
                say("Pausing after this file…");
              }}
            >
              Pause import
            </button>
          ) : null
        ) : (
          active && (
            <button className="outline" onClick={() => stop.current?.abort()}>
              Cancel import
            </button>
          )
        )}
        {message && <p role={error ? "alert" : "status"}>{message}</p>}
        {results.length > 0 && (
          <details>
            <summary>Import report ({results.length})</summary>
            <ul>
              {results.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </details>
        )}
        <p hidden={transfers}>
          Only selected files are copied, up to 128 MiB each. Quality and
          metadata depend on the supplied files. Keep this tab open. No
          continuous sync or source deletion.
        </p>
      </div>
    </>
  );
}
