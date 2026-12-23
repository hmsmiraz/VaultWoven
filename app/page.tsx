"use client";
import { useEffect, useState } from "react";
import Photos from "./photos";
import Account from "./account";
import { local, hash, record, type Item, type Provider } from "./storage";

const pages = [
  "Overview",
  "Library",
  "Photos",
  "Transfers",
  "Sources",
  "Secure vault",
  "Shares",
  "Trash",
  "Settings",
];
export default function Home() {
  const [items, list] = useState<Item[]>([]),
    [file, pick] = useState<File>(),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  const [dark, theme] = useState(false),
    [page, go] = useState("Library");
  const [cloud, connect] = useState<Provider>(),
    [provider, useProvider] = useState<Provider | undefined>();
  const [jobs, history] = useState<(Item & { state: string })[]>([]);
  useEffect(() => {
    const navigate = () =>
      go(
        pages.find((p) => p.replace(" ", "-") === location.hash.slice(1)) ||
          "Library",
      );
    navigate();
    window.addEventListener("hashchange", navigate);
    theme(localStorage.theme === "dark");
    if (["127.0.0.1", "localhost"].includes(location.hostname))
      useProvider(local);
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    if (!provider) return;
    let active = true;
    provider
      .list()
      .then((data) => {
        if (active)
          list((current) => [
            ...current.filter((i) => !data.some((d) => d.id === i.id)),
            ...data,
          ]);
      })
      .catch(() => {
        if (active)
          say("Library unavailable. Check the connection and reload.");
      });
    return () => {
      active = false;
    };
  }, [provider]);
  function select(p?: Provider) {
    list([]);
    pick(undefined);
    say("");
    history([]);
    useProvider(p);
  }
  async function transfer(item?: Item) {
    if (!provider) return;
    lock(true);
    say("Checking file…");
    try {
      if (item) {
        const b = await provider.read(item);
        if (b.size !== item.size || (await hash(b)) !== item.sha)
          throw Error("Checksum mismatch");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = item.name.replace(/[\\/]/g, "_");
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        say("SHA-256 verified. Download started.");
      } else if (file) {
        const i: Item = {
          v: 1,
          id: crypto.randomUUID(),
          name: file.name,
          path: file.name,
          size: file.size,
          mime: file.type || "application/octet-stream",
          sha: await hash(file),
          source: 1,
        };
        await record(provider.key, i, "Pending");
        try {
          await provider.save(file, i);
        } catch (error) {
          await record(provider.key, i, "Interrupted");
          throw error;
        }
        pick(undefined);
        await record(provider.key, i, "Saved");
        list((previous) => [i, ...previous.filter((row) => row.id !== i.id)]);
        say("Saved. Download to verify the original.");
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
  const visible =
    page === "Photos"
      ? items.filter((i) => i.mime?.startsWith("image/"))
      : items;
  return (
    <div className={dark ? "dark" : ""}>
      <header>
        <img src="/icon.svg" width="40" alt="" />
        VaultWoven
        <span />
        <button
          onClick={() => {
            localStorage.theme = dark ? "light" : "dark";
            theme(!dark);
          }}
        >
          {dark ? "☀ Light" : "☾ Dark"}
        </button>
      </header>
      <nav>
        {pages.map((p) => (
          <a
            key={p}
            href={"#" + p.replace(" ", "-")}
            aria-current={page === p ? "page" : undefined}
          >
            {p}
          </a>
        ))}
      </nav>
      <main>
        <small>
          ● &nbsp;{" "}
          {provider === local
            ? "LOCAL PROTOTYPE"
            : provider
              ? "TELEGRAM CLOUD"
              : "SETUP"}
        </small>
        <h1>{page === "Library" ? "Your library" : page}</h1>
        {page === "Library" && (
          <p>
            <a href="#Sources">Connect Telegram and import photos →</a>
          </p>
        )}
        <div
          hidden={
            page !== "Sources" &&
            page !== "Settings" &&
            page !== "Overview" &&
            !!provider
          }
        >
          <Account
            disabled={busy}
            select={(p) => {
              connect(p);
              select(p);
              if (p) location.hash = "Sources";
            }}
          />
          <p>
            To revoke access, open Telegram → Settings → Devices and terminate
            the VaultWoven session.
          </p>
        </div>
        {page === "Overview" && (
          <p>
            {items.length} files · {items.reduce((n, i) => n + i.size, 0)}{" "}
            bytes. Open Library to choose a file and confirm its destination.
          </p>
        )}
        {page === "Library" && provider && (
          <section>
            <b>Back up a file</b>
            <p>
              {provider === local
                ? "This browser → Python → PostgreSQL on this computer"
                : "This browser → Telegram → VaultWoven • Private photos"}
            </p>
            <p>
              Use non-sensitive test files only. No vault encryption. Maximum 10
              MiB.
            </p>
            {cloud &&
              ["localhost", "127.0.0.1"].includes(location.hostname) && (
                <button
                  disabled={busy}
                  onClick={() => select(provider === local ? cloud : local)}
                >
                  Switch to {provider === local ? "Telegram" : "local storage"}
                </button>
              )}
            {file ? (
              <>
                <p>
                  {file.name} · {file.size} bytes
                </p>
                <button disabled={busy} onClick={() => transfer()}>
                  Confirm backup
                </button>{" "}
                <button disabled={busy} onClick={() => pick(undefined)}>
                  Cancel
                </button>
              </>
            ) : (
              <label>
                ＋ Choose file
                <input
                  type="file"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f && f.size > 10485760) return say("10 MiB maximum");
                    say("");
                    pick(f);
                  }}
                />
              </label>
            )}
          </section>
        )}
        <p role="status">{msg}</p>
        {["Library", "Photos"].includes(page) && provider && (
          <>
            <h2>Saved originals · {visible.length}</h2>
            {visible.map((i) => (
              <article key={i.remote || i.id}>
                <strong>{i.name}</strong>
                <span>{i.size} bytes</span>
                <button disabled={busy} onClick={() => transfer(i)}>
                  Download
                </button>
              </article>
            ))}
            {!visible.length && <p>No files to display.</p>}
          </>
        )}
        <div hidden={page !== "Sources"}>
          {cloud && provider === local && (
            <button disabled={busy} onClick={() => select(cloud)}>
              Use Telegram channel
            </button>
          )}
          <Photos
            key={provider?.key}
            target={provider === cloud ? cloud : undefined}
            busy={busy}
            lock={lock}
            added={(i) => list((rows) => [i, ...rows])}
          />
        </div>{" "}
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
        {["Secure vault", "Shares", "Trash"].includes(page) && (
          <p>
            This feature is planned for a later phase. Secure storage, sharing
            and deletion are disabled.
          </p>
        )}
        <footer>
          <a href="/privacy">Privacy</a> · <a href="/help">Help</a>
        </footer>
      </main>
    </div>
  );
}
