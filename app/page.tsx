"use client";
import { useEffect, useState, useRef } from "react";
import { Install } from "./shell";
import {
  LayoutDashboard,
  FolderOpen,
  Images,
  ArrowLeftRight,
  Trash2,
  Settings,
} from "lucide-react";
import FileDrop from "./file-drop";
import Inbox from "./inbox";
import Maintenance from "./maintenance";
import { remember, removed } from "./health";
import Browse, { Overview } from "./browse";
import { useQueue } from "./queue";
import { original, snapshot, locked, purgePhotos } from "./engine";
import Photos from "./photos";
import Account from "./account";
import { record, type Item, type Provider } from "./storage";

const icons = [
  LayoutDashboard,
  FolderOpen,
  Images,
  ArrowLeftRight,
  Trash2,
  Settings,
];
const pages = [
  "Overview",
  "Library",
  "Photos",
  "Transfers",
  "Trash",
  "Settings",
];
export default function Home() {
  const [items, list] = useState<Item[]>([]),
    [file, pick] = useState<File>(),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  const [dark, theme] = useState(false),
    [page, go] = useState("Sign in");
  const [pendingAccount, setup] = useState("");
  const [provider, setProvider] = useState<Provider | undefined>();
  const [jobs, history] = useState<(Item & { state: string })[]>([]);
  useEffect(() => {
    const navigate = () => {
      if (!location.hash && provider) {
        location.replace("#Overview");
        return;
      }

      if (["#Sources", "#Connections"].includes(location.hash)) {
        window.history.replaceState(null, "", "#Settings");
      }
      go(
        pages.find((p) => p.replace(" ", "-") === location.hash.slice(1)) ||
          (location.hash ? "Library" : "Sign in"),
      );
    };
    navigate();
    window.addEventListener("hashchange", navigate);
    theme(localStorage.theme === "dark");

    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    return () => window.removeEventListener("hashchange", navigate);
  }, [provider]);
  const reads = useRef(0);
  const [warning, warn] = useState("");
  const [refreshing, spin] = useState(false);
  async function refresh(force = true) {
    if (!provider) return;
    const seq = ++reads.current;
    spin(true);
    try {
      const data = await snapshot(provider, force);
      if (seq !== reads.current) return;
      await remember(provider, data).catch(() => {});
      if (seq !== reads.current) return;
      list(data.items);
      warn(
        data.warnings
          ? data.warnings +
              " invalid or conflicting checkpoints. Showing last valid revisions."
          : "",
      );
    } catch {
      if (seq === reads.current)
        warn("Library unavailable. Check the connection and rescan.");
    } finally {
      if (seq === reads.current) spin(false);
    }
  }
  useEffect(() => {
    void refresh(false);
    if (!provider) return;
    let last = Date.now();
    function sync() {
      if (
        document.visibilityState === "visible" &&
        Date.now() - last >= 15000
      ) {
        last = Date.now();
        void refresh(false);
      }
    }
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [provider]);
  useEffect(() => {
    window.scrollTo(0, 0);
    const active = document.querySelector("nav [aria-current]");
    const nav = active?.parentElement;
    if (!nav || !active) return;
    const reveal = () =>
      active.scrollIntoView({ block: "nearest", inline: "center" });
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [page]);
  const queue = useQueue(provider, () => refresh(false));
  function select(p?: Provider) {
    ++reads.current;
    warn("");
    spin(false);
    list([]);
    pick(undefined);
    say("");
    history([]);
    setProvider(p);
  }
  async function transfer(item?: Item) {
    if (!provider) return;
    lock(true);
    say("Checking file…");
    try {
      if (item) {
        if (item.size > 128 * 1024 * 1024) {
          say("Use Restore to folder or Export selected ZIP for large files.");
          return;
        }
        const b = await original(provider, item);

        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = item.name.replace(/[\\/]/g, "_");
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        say(
          item.native
            ? "Telegram download started."
            : "SHA-256 verified. Download started.",
        );
      } else if (file) {
        const job = await queue.add([file]);
        if (job?.state !== "Complete") {
          say("Transfer interrupted. Check Transfers to retry.");
          return;
        }
        pick(undefined);
        say(
          job.reused
            ? "Existing Telegram content verified. No duplicate uploaded."
            : "Telegram confirmed message #" +
                job.remote +
                ". SHA-256 verified.",
        );
      }
    } catch (e) {
      say(
        String(e).includes("Checksum")
          ? "Checksum mismatch. Download stopped."
          : String(e).includes("FLOOD")
            ? "Rate limited. Wait before retrying."
            : "Transfer interrupted. Refresh and check the library before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  async function removePreview(i: Item) {
    if (
      !provider?.deletePhotos ||
      !i.preview ||
      busy ||
      !window.confirm(
        "Remove only the separate Telegram preview for " +
          i.name +
          "? The original file will stay in your channel.",
      )
    )
      return;
    lock(true);
    try {
      await provider.deletePhotos([i], true);
      list((rows) =>
        rows.map((r) =>
          r.remote === i.remote ? { ...r, preview: undefined } : r,
        ),
      );
      say("Extra preview removed. Original kept.");
    } catch {
      say("Could not confirm the preview. Refresh and check the channel.");
    } finally {
      lock(false);
    }
  }
  async function removePhotos(ids: number[]) {
    if (!provider?.deletePhotos || busy) return;
    const photos = items.filter((i) => i.remote && ids.includes(i.remote));
    if (!photos.length || photos.length !== ids.length) return;
    if (
      !window.confirm(
        "Permanently delete " +
          photos.length +
          " selected photo(s), including their original files and linked previews, from the private Telegram channel? This cannot be undone. Google and device originals stay intact.\n\n" +
          photos.map((i) => i.name).join("\n"),
      )
    )
      return;
    lock(true);
    try {
      await locked(provider, async () => {
        await purgePhotos(provider, photos);
        await removed(provider, photos).catch(() => {});
      });
      list((rows) => rows.filter((i) => !ids.includes(i.remote!)));

      say("Deleted " + photos.length + " photo(s) from Telegram.");
      await Promise.allSettled(
        photos.map((i) => record(provider.key, i, "Deleted")),
      );
    } catch {
      say(
        "Deletion could not be confirmed. Refresh and check the channel before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  function chooseAccount(p?: Provider) {
    const entering = !!pendingAccount || !location.hash;
    setup("");
    if (p) {
      sessionStorage.channelKey = p.key;
      localStorage.telegramPreferred = "yes";
    } else {
      sessionStorage.removeItem("channelKey");
      localStorage.removeItem("telegramPreferred");
    }

    select(p);

    if (p && entering) location.replace("#Overview");
  }
  if (page === "Sign in" && !provider)
    return (
      <Account
        landing
        onSetup={(name) => {
          setup(name);
          location.replace("#Settings");
        }}
        disabled={busy || queue.running}
        select={chooseAccount}
      />
    );
  return (
    <div className={dark ? "workspace dark" : "workspace"}>
      <a
        href="#workspace"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("workspace")?.focus();
        }}
      >
        Skip to content
      </a>
      <header>
        <img src="/icon.svg" width="40" alt="" />
        <strong className="wordmark">VaultWoven</strong>
        <strong className="context">{page}</strong>
        <span />
        <Install />
        <button
          onClick={() => {
            localStorage.theme = dark ? "light" : "dark";
            theme(!dark);
          }}
        >
          {dark ? "☀ Light" : "☾ Dark"}
        </button>
      </header>
      <nav aria-label="Main">
        <div className="brand">
          <img src="/icon.svg" width="36" height="36" alt="" />
          VaultWoven
        </div>
        {pages.map((p, n) => {
          const Icon = icons[n];
          return (
            <a
              key={p}
              href={"#" + p.replace(" ", "-")}
              aria-current={page === p ? "page" : undefined}
            >
              <Icon size={19} aria-hidden="true" />
              {p}
            </a>
          );
        })}
      </nav>
      <main id="workspace" tabIndex={-1}>
        {page !== "Overview" && (
          <>
            <small>
              ● &nbsp;
              {provider ? "TELEGRAM CLOUD" : "SETUP"}
            </small>
            <h1>{page === "Library" ? "Your library" : page}</h1>
          </>
        )}
        {!provider &&
          ["Library", "Photos", "Transfers", "Trash"].includes(page) && (
            <p>
              Open <a href="#Settings">account settings</a> to connect Telegram.
            </p>
          )}
        <div
          className="connections"
          hidden={page !== "Settings" && page !== "Transfers"}
        >
          <div hidden={page !== "Settings"}>
            <Account
              disabled={busy || queue.running}
              pending={pendingAccount}
              connected={provider}
              select={chooseAccount}
            />
          </div>
          <Photos
            transfers={page === "Transfers"}
            target={provider}
            busy={busy || queue.running}
            lock={lock}
            importFile={queue.importFile}
          />
        </div>
        <FileDrop
          key={"drop:" + (provider?.key || "setup")}
          page={page}
          disabled={busy || queue.running}
          destination={provider ? "Telegram" : undefined}

          add={queue.add}
        />
        {provider && page !== "Overview" && (
          <Maintenance
            key={"maintenance:" + provider.key}
            p={provider}
            items={items}
            busy={busy || queue.running}
            lock={lock}
            settings={page === "Settings"}
            refresh={refresh}
            parallel={queue.parallel}
            workers={queue.changeWorkers}
          />
        )}
        <div hidden={page !== "Transfers"}>
          <Inbox
            add={queue.add}
            disabled={!provider || busy || queue.running}
            destination={"Telegram"}
          />
        </div>
        {warning && <p role="alert">{warning}</p>}
        {refreshing && (
          <p role="status">Reading and checking the remote library…</p>
        )}
        {page === "Overview" && (
          <Overview
            items={items}
            provider={provider}
            loading={refreshing || !!warning}
          />
        )}
        {page === "Transfers" && provider && (
          <section id="single-backup">
            <b>Back up a file</b>
            <p>Destination: your private Telegram channel</p>
            <p>
              Telegram cloud backups are not end-to-end encrypted. Large files
              use verified 8 MiB parts.
            </p>

            {file ? (
              <>
                <p>
                  {file.name} · {file.size} bytes
                </p>
                <button
                  disabled={busy || queue.running}
                  onClick={() => transfer()}
                >
                  Send to Telegram
                </button>{" "}
                <button
                  disabled={busy || queue.running}
                  onClick={() => pick(undefined)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <label>
                ＋ Choose file
                <input
                  type="file"
                  disabled={busy || queue.running}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";

                    say("");
                    pick(f);
                  }}
                />
              </label>
            )}
          </section>
        )}
        {["Photos", "Library", "Trash", "Transfers"].includes(page) && (
          <p role="status">{msg}</p>
        )}
        {provider && ["Library", "Photos", "Trash"].includes(page) && (
          <Browse
            key={"browse:" + page + ":" + provider.key}
            p={provider}
            page={page}
            items={items}
            refresh={refresh}
            lock={lock}
            busy={busy || queue.running}
            download={transfer}
            remove={removePhotos}
            preview={removePreview}
          />
        )}
        {page === "Transfers" && provider && (
          <fieldset className="transfer-queue" disabled={busy}>
            {queue.transfers}
          </fieldset>
        )}{" "}
        {page === "Transfers" && (
          <>
            <button
              disabled={!provider}
              onClick={async () => {
                const { openDB } = await import("idb");
                const db = await openDB("vaultwoven", 1, {
                  upgrade(db) {
                    db.createObjectStore("jobs");
                  },
                });
                history(
                  (await db.getAll("jobs")).filter(
                    (j) => j.key === provider?.key,
                  ),
                );
                db.close();
              }}
            >
              Load transfer history
            </button>
            {jobs.map((j) => (
              <article key={j.id}>
                {j.name} · {j.state}
              </article>
            ))}
          </>
        )}
        {page !== "Overview" && (
          <footer>
            <a href="/privacy">Privacy</a> · <a href="/help">Help</a> ·{" "}
            <a href="/status">Service status</a>
          </footer>
        )}
      </main>
    </div>
  );
}
