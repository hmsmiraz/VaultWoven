import { useEffect, useRef, useState } from "react";
import GoogleSources from "./google-sources";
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

type Progress = {
  batch: Batch;
  index: number;
  duplicates: number;
  skipped: number;
  folder?: string;
  destination?: string;
};
export default function Photos({
  review,
  network,
  transfers,
  target,
  busy,
  lock,
  importFile,
}: {
  network?: () => Promise<string>;
  review?: () => void;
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
  const [pending, schedule] = useState(false);
  const [queue, setQueue] = useState<Progress>(),
    [message, say] = useState(""),
    [link, show] = useState(""),
    [error, fail] = useState(false);
  const [active, setActive] = useState(""),
    [paused, pause] = useState(false);
  const [google, setGoogle] = useState("Consent needed"),
    [apple, setApple] = useState("Ready");
  const [results, report] = useState<string[]>([]);
  const stop = useRef<AbortController | null>(null),
    hold = useRef(false);
  const log = useRef<string[]>([]);
  const [folder, selectFolder] = useState("");
  const [allowed, enable] = useState(false);
  useEffect(() => {
    if (!review && pickerApproved()) {
      enable(true);
      if (
        !document.querySelector(
          'script[src="https://accounts.google.com/gsi/client"]',
        )
      ) {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.onerror = () => setGoogle("Unavailable");
        document.head.append(script);
      }
    }
  }, []);
  useEffect(() => {
    if (!target) selectFolder("");
  }, [target]);
  const statusFor = (s: Source) =>
    s === "Apple Photos" ? setApple : setGoogle;
  const batch = queue?.batch;
  useEffect(() => {
    localStorage.removeItem("googleClient");
    return () => stop.current?.abort();
  }, []);
  useEffect(() => () => batch?.close(), [batch]);
  useEffect(() => {
    if (queue?.destination && queue.destination !== target?.key + "/library") {
      clear();
      say("Selection cleared after changing Telegram accounts.");
    }
  }, [target?.key, queue?.destination]);
  function clear() {
    schedule(false);
    if (batch)
      statusFor(batch.source)(
        batch.source === "Apple Photos" ? "Ready" : "Disconnected",
      );
    setQueue(undefined);
    pause(false);
    fail(false);
    say("");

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
  useEffect(() => {
    if (
      !pending ||
      busy ||
      !queue ||
      !target ||
      queue.destination !== target.key + "/library"
    )
      return;
    const timer = setTimeout(() => {
      schedule(false);
      void run("upload");
    }, 250);
    return () => clearTimeout(timer);
  }, [pending, busy, queue, target]);
  async function run(source: Source | "upload", files?: File[]) {
    if (stop.current || busy) return;
    schedule(false);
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
          folder: source === "Google Takeout" ? folder : "",
          destination: target ? target.key + "/library" : undefined,
          index: 0,
          duplicates: 0,
          skipped: next.skipped,
        });
        if (network && review && target && source !== "Apple Photos") {
          status("Queued");
          say("Preparing Google import...");
          review();
          schedule(true);
          return;
        }
        status("Consent needed");
        say("Review the destination and files before uploading.");
        return;
      }
      if (!target || !queue || !batch)
        throw new Notice("Connect Telegram first.");
      const destination = target.key + "/library";
      if (queue.destination && queue.destination !== destination)
        throw new Notice(
          "Reconnect the original destination or clear the queue.",
        );
      queue.destination = destination;

      status("Backing up");
      while (queue.index < batch.jobs.length) {
        signal.throwIfAborted();
        if (hold.current) {
          pause(true);
          status("Paused");
          say("Paused. Keep this tab open to resume.");
          return;
        }
        if (network) {
          let blocked = await network();
          while (blocked) {
            status("Waiting");
            say(
              blocked +
                ". Keep the app open to resume automatically. Change Wi-Fi only in Settings.",
            );
            await new Promise((resolve) => setTimeout(resolve, 1500));
            signal.throwIfAborted();
            if (hold.current) break;
            blocked = await network();
          }
          if (hold.current) continue;
          status("Backing up");
        }
        const job = batch.jobs[queue.index];
        say("Backing up " + job.path);
        const file = await job.read(signal);
        signal.throwIfAborted();
        if (!file || !file.size || file.size > limit) {
          queue.skipped++;
          result(job.path + " · empty or over 128 MiB");
        } else {
          if (network && (hold.current || (await network()))) continue;
          signal.throwIfAborted();
          const prefix =
            batch.source + "/" + (queue.folder ? queue.folder + "/" : "");
          const duplicate = await importFile(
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
          : e instanceof Error && e.message === "Transfer interrupted"
            ? "Telegram could not verify this file. Refresh the private channel and retry the import."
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
    media = false,
  ) {
    const id = media
      ? "google-media"
      : source.replace(" ", "-") + (folder ? "-folder" : "-files");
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
                  media || source === "Apple Photos"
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
      <div hidden={transfers}>
        <div className="provider">
          <img src="/google-photos.png" alt="" />
          <div>
            <strong>Google Photos</strong>
            <p>
              {allowed
                ? "Select up to 128 MiB for review in this tab or use an export."
                : "Select downloaded media or export your library with "}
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
            {network && target && (
              <p>
                Selected Google files start uploading automatically to{" "}
                {target.accountName || "your account"} in Telegram. For a whole
                album or library, select it in Takeout and import each ZIP.
              </p>
            )}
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
            {target && (
              <GoogleSources
                key={target.key}
                channel={target.key}
                disabled={busy || !!queue}
                select={selectFolder}
              />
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
            {chooser(
              "Google Takeout",
              false,
              "Choose Google photos and videos",
              true,
            )}
            {chooser("Google Takeout", false, "Import Takeout ZIP")}
            {!review && chooser("Google Takeout", true, "Takeout folder")}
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
            {!review && chooser("Apple Photos", true, "Apple export folder")}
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
              {batch.source} {queue.folder} · {batch.jobs.length - queue.index}{" "}
              queued
            </strong>
            {!transfers && (
              <p>
                {review ? (
                  <button onClick={review}>Review in Backup</button>
                ) : (
                  <a href="#Transfers">Review and upload in Transfers</a>
                )}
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
                  : "Connect Telegram to upload."}
              </p>
              {!busy && (
                <div className="importButtons">
                  <button disabled={!target} onClick={() => run("upload")}>
                    {paused
                      ? "Resume import"
                      : error
                        ? "Retry import"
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
                </div>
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
