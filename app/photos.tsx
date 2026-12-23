import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { hash, type Provider } from "./storage";
import { pick, Notice } from "./google";
import { appleBatch, googleBatch, limit, type Batch } from "./imports";

type Progress = {
  batch: Batch;
  index: number;
  duplicates: number;
  skipped: number;
  destination?: string;
};
export default function Photos({
  target,
  busy,
  lock,
  importFile,
}: {
  target?: Provider;
  busy: boolean;
  lock: (b: boolean) => void;
  importFile: (file: File, path: string, origin: string) => Promise<boolean>;
}) {
  const [queue, setQueue] = useState<Progress>(),
    [message, say] = useState(""),
    [link, show] = useState(""),
    [error, fail] = useState(false);
  const [active, setActive] = useState(""),
    [paused, pause] = useState(false),
    [approved, approve] = useState("");
  const [google, setGoogle] = useState("Not connected"),
    [apple, setApple] = useState("Ready to import");
  const input = useRef<HTMLInputElement>(null),
    stop = useRef<AbortController | null>(null),
    hold = useRef(false);
  const consent = !!target && target.key === approved;
  useEffect(() => {
    localStorage.removeItem("googleClient");
    approve("");
  }, [target]);
  function clear() {
    queue?.batch.close();
    setQueue(undefined);
    pause(false);
    fail(false);
    say("");
    approve("");
    if (queue?.batch.source === "Google Photos") setGoogle("Not connected");
    else setApple("Ready to import");
  }
  useEffect(() => {
    if (!queue?.batch.until || active) return;
    const id = setTimeout(
      () => {
        clear();
        say(
          "Google access expired. Reconnect and select your remaining files.",
        );
        fail(true);
      },
      Math.max(0, queue.batch.until - Date.now()),
    );
    return () => clearTimeout(id);
  }, [queue, active]);
  async function run(
    source: "Google Photos" | "Apple Photos" | "upload",
    files?: File[],
  ) {
    if (stop.current || busy) return;
    let progress = queue;
    const provider = progress?.batch.source || source;
    const status = provider === "Google Photos" ? setGoogle : setApple;
    const controller = new AbortController();
    const signal = controller.signal;
    stop.current = controller;
    hold.current = false;
    pause(false);
    fail(false);
    lock(true);
    setActive(provider);
    try {
      if (source !== "upload") {
        status(source === "Google Photos" ? "Connecting…" : "Reading files…");
        say(
          source === "Google Photos"
            ? "Select your Google account in the popup."
            : "Preparing your selection…",
        );
        const batch = files
          ? await appleBatch(files, signal)
          : googleBatch(
              await pick(signal, (url) => {
                show(url);
                if (url) status("Connected");
              }),
            );
        if (!batch.jobs.length) {
          batch.close();
          throw new Notice(
            "No supported items found. Select photos or videos up to 10 MiB each.",
          );
        }
        progress = { batch, index: 0, duplicates: 0, skipped: batch.skipped };
        setQueue(progress);
        status(source === "Google Photos" ? "Connected" : "Queued");
        if (!consent) {
          say("Selection queued. Confirm the destination to start backup.");
          return;
        }
      }
      if (!target || !progress)
        throw new Notice("Connect Telegram to start your backup.");
      const current = progress;
      if (current.destination && current.destination !== target.key)
        throw new Notice(
          "Reconnect the original channel or clear this selection.",
        );
      current.destination = target.key;
      const { batch } = current;
      setActive("upload");
      status("Backing up");
      say("Checking for duplicates…");
      const seen = new Set((await target.list()).map((i) => i.sha));
      for (; current.index < batch.jobs.length;) {
        signal.throwIfAborted();
        if (hold.current) {
          pause(true);
          status("Paused");
          say("Paused. Keep this tab open to resume.");
          return;
        }
        const job = batch.jobs[current.index];
        say("Backing up " + job.path);
        const f = await job.read(signal);
        if (!f || !f.size || f.size > limit) current.skipped++;
        else {
          const sha = await hash(f);
          signal.throwIfAborted();
          const reused = await importFile(
            f,
            batch.source + "/" + job.path,
            batch.source,
          );
          if (reused || seen.has(sha)) current.duplicates++;
          seen.add(sha);
        }
        current.index++;
        setQueue({ ...current });
      }
      batch.close();
      setQueue(undefined);
      approve("");
      status("Backup complete");
      say(
        current.index -
          current.duplicates -
          (current.skipped - batch.skipped) +
          " uploaded · " +
          current.duplicates +
          " duplicates · " +
          current.skipped +
          " skipped",
      );
    } catch (e) {
      if (signal.aborted) {
        say("Import cancelled.");
        status("Cancelled");
      } else {
        const reason =
          e instanceof Notice
            ? e.message
            : "Backup interrupted. Check your connection and channel, then retry.";
        say(reason);
        fail(true);
        status("Needs attention");
        if (reason.includes("expired")) {
          progress?.batch.close();
          setQueue(undefined);
          setGoogle("Expired");
        }
      }
    } finally {
      show("");
      stop.current = null;
      setActive("");
      lock(false);
    }
  }
  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onError={() => setGoogle("Sign-in unavailable")}
      />
      <div className="provider">
        <img src="/google-photos.png" alt="" />
        <div>
          <strong>Google Photos</strong>
          <p>Select photos and videos from your account</p>
          <em data-ok={google === "Connected" || google === "Backup complete"}>
            {google}
          </em>
        </div>
        <button disabled={busy || !!queue} onClick={() => run("Google Photos")}>
          Connect Google Photos
        </button>
      </div>
      <div className="provider">
        <img src="/apple-photos.png" alt="" />
        <div>
          <strong>Apple Photos</strong>
          <p>Choose photos, videos or an iCloud ZIP export</p>
          <em data-ok={apple === "Backup complete"}>{apple}</em>
        </div>
        <button
          className="outline"
          disabled={busy || !!queue}
          onClick={() => input.current?.click()}
        >
          Import from Apple Photos
        </button>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept="image/*,video/*,.heic,.heif,.mov,.zip"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length) void run("Apple Photos", files);
          }}
        />
      </div>
      <div className="backup-controls">
        {target && !queue && (
          <label className="consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(e) => approve(e.target.checked ? target.key : "")}
            />
            Send my next selection directly to my private Telegram channel
          </label>
        )}
        {link && (
          <p>
            Select your media and press Done.{" "}
            <a href={link} target="_blank" rel="noreferrer">
              Open Google Photos Picker ↗
            </a>
          </p>
        )}
        {queue && (
          <>
            <strong>
              {queue.batch.source} · {queue.batch.jobs.length - queue.index}{" "}
              queued
            </strong>
            <progress value={queue.index} max={queue.batch.jobs.length} />
            <p>
              {queue.index} of {queue.batch.jobs.length} processed ·{" "}
              {queue.duplicates} duplicates · {queue.skipped} skipped
            </p>
            {!target && (
              <p>
                Connect Telegram or switch to your Telegram library to upload.
              </p>
            )}
            {!busy && (
              <>
                <button disabled={!target} onClick={() => run("upload")}>
                  {paused
                    ? "Resume"
                    : error
                      ? "Retry"
                      : "Upload queue to Telegram"}
                </button>
                <button className="outline" onClick={clear}>
                  Clear queue
                </button>
              </>
            )}
          </>
        )}
        {active === "upload" ? (
          <button
            onClick={() => {
              hold.current = true;
              say("Pausing after this file…");
            }}
          >
            Pause
          </button>
        ) : (
          active && (
            <button className="outline" onClick={() => stop.current?.abort()}>
              Cancel import
            </button>
          )
        )}
        {message && <p role={error ? "alert" : "status"}>{message}</p>}
        <p>
          Keep this tab open during backup. Only selected items are copied, up
          to 10 MiB each. ZIP imports include available metadata files.
        </p>
      </div>
    </>
  );
}
