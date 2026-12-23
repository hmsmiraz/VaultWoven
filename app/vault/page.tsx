"use client";
import { useState, useEffect, useRef } from "react";
import { ShieldCheck } from "lucide-react";
import { local, type Provider } from "../storage";
import { strong, recoveryCode } from "./crypto";
import {
  discover,
  create,
  unlock,
  add,
  verify,
  restore,
  streamTo,
  VaultError,
  type Session,
  type Entry,
  type Report,
} from "./store";
import Incoming from "./incoming";
import "./vault.css";

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function safeName(name: string) {
  const safe = name
    .replace(/[^\p{L}\p{N} ._()-]/gu, "_")
    .replace(/^[. ]+/, "")
    .slice(-180);
  return /\.(png|jpe?g|gif|webp|heic|mp4|mov|mp3|wav|txt|pdf|webm)$/i.test(safe)
    ? safe
    : safe + ".bin";
}
export default function Vault() {
  const [generation, reset] = useState(0);
  useEffect(() => {
    if (!window.frameElement?.classList.contains("vault-panel")) return;
    document.documentElement.classList.add("embedded-vault");
    window.frameElement.dispatchEvent(new Event("vault-ready"));
    return () => document.documentElement.classList.remove("embedded-vault");
  }, []);
  return (
    <div className="vault-root">
      <VaultSession key={generation} lock={() => reset((n) => n + 1)} />
    </div>
  );
}
function VaultSession({ lock }: { lock: () => void }) {
  const [provider, setProvider] = useState<Provider>();
  const [session, setSession] = useState<Session>();
  const [mode, setMode] = useState<
    "loading" | "new" | "confirm" | "locked" | "change" | "recover"
  >("loading");
  const [code, setCode] = useState("");
  const [share, setShare] = useState("");
  const [status, setStatus] = useState("Checking storage…");
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report[]>([]);
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    document.body.hidden = false;
    const c = new AbortController();
    controller.current = c;
    function theme() {
      setDark(localStorage.theme === "dark");
    }
    theme();
    window.addEventListener("vault-theme", theme);
    let timer: number,
      deadline = Date.now() + 300000;
    function stop() {
      c.abort();
      lock();
    }
    function checkTime() {
      if (Date.now() >= deadline) stop();
    }
    function reset() {
      if (Date.now() >= deadline) return stop();
      deadline = Date.now() + 300000;
      clearTimeout(timer);
      timer = window.setTimeout(stop, 300000);
    }
    function changed(e: StorageEvent) {
      if (e.key === "vw-vault-lock" || e.key === null) stop();
    }
    function hide() {
      c.abort();
      document.body.hidden = true;
    }
    function show(e: PageTransitionEvent) {
      if (e.persisted) {
        lock();
      }
    }
    const events = ["pointerdown", "keydown", "scroll", "input"];
    events.forEach((n) => window.addEventListener(n, reset));
    document.addEventListener("visibilitychange", checkTime);
    window.addEventListener("storage", changed);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    reset();
    async function init() {
      const choice = new URLSearchParams(location.search).get("storage");
      const offline =
        choice === "local" || (!choice && !localStorage.telegramPreferred);
      let p: Provider;
      if (offline && ["localhost", "127.0.0.1"].includes(location.hostname))
        p = local;
      else {
        if (!sessionStorage.channelKey) throw Error();
        p = await (await import("../telegram")).library(false);
        if (p.key !== sessionStorage.channelKey) throw Error();
      }
      const { row } = await discover(p);
      if (c.signal.aborted) return;
      setProvider(p);
      setMode(row ? "locked" : "new");
      setStatus("");
    }
    init().catch((e) => {
      if (!c.signal.aborted) {
        setStatus("");
        setError(
          e instanceof VaultError
            ? e.message
            : "Storage unavailable. Check the local service or reconnect Telegram in Settings.",
        );
      }
    });
    return () => {
      c.abort();
      clearTimeout(timer);
      events.forEach((n) => window.removeEventListener(n, reset));
      document.removeEventListener("visibilitychange", checkTime);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("vault-theme", theme);
    };
  }, []);
  async function run(
    action: () => Promise<string>,
    fallback = "Could not verify this operation. Check storage and reopen the vault.",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setReport([]);
    setShare("");
    setStatus("Working…");
    try {
      setStatus(await action());
    } catch (e) {
      setStatus("");
      setError(
        e instanceof VaultError
          ? e.message
          : e instanceof DOMException && e.name === "AbortError"
            ? "Cancelled."
            : fallback,
      );
    } finally {
      setBusy(false);
    }
  }
  function backup(files: File[]) {
    if (
      !session ||
      !files.length ||
      !confirm("Encrypt and back up " + files.length + " files to this vault?")
    )
      return;
    let current = session;
    void run(async () => {
      for (const [i, f] of files.entries()) {
        current = await add(current, f, (n) =>
          setStatus(i + 1 + " / " + files.length + " · " + n),
        );
        setSession(current);
      }
      return "Backup verified. Local originals were left in place.";
    });
  }
  function exportFile(e: Entry, encrypted: boolean) {
    if (
      !session ||
      !confirm(
        encrypted
          ? "Create an encrypted ZIP with a separate sharing password?"
          : "Save a decrypted copy of " +
              e.name +
              " outside the vault? Anyone with access to that copy can read it.",
      )
    )
      return;
    void run(async () => {
      const name = safeName(e.name);
      if (encrypted && e.size > 32 * 1024 * 1024)
        throw new VaultError("Encrypted shares are limited to 32 MiB.");
      if (e.size > 128 * 1024 * 1024) {
        const picker = (
          window as Window & {
            showSaveFilePicker?: (options: {
              suggestedName: string;
            }) => Promise<FileSystemFileHandle>;
          }
        ).showSaveFilePicker;
        if (!picker)
          throw new VaultError(
            "Open in desktop Chrome or Edge to save this large file.",
          );
        await streamTo(
          session,
          e,
          await picker.call(window, { suggestedName: name }),
          setStatus,
        );
      } else {
        const blob = await restore(session, e, setStatus);
        if (encrypted) {
          const { ZipWriter, BlobWriter, BlobReader } =
            await import("@zip.js/zip.js");
          const secret = recoveryCode();
          const zip = new ZipWriter(new BlobWriter(), {
            useWebWorkers: false,
            level: 0,
          });
          await zip.add("shared-file.bin", new BlobReader(blob), {
            password: secret,
            encryptionStrength: 3,
            zipCrypto: false,
          });
          const archive = await zip.close();
          session.signal.throwIfAborted();
          download(archive, "VaultWoven.zip");
          setShare(secret);
          return "Send the ZIP and password separately. Use an AES-compatible extractor and rename shared-file.bin after extraction.";
        }
        session.signal.throwIfAborted();
        download(blob, name);
      }
      return "Verified decrypted copy exported. Unrecognized file types get a .bin suffix.";
    });
  }
  return (
    <div className={dark ? "dark vault" : "vault"}>
      <header>
        <a href="/#Library">← VaultWoven</a>
        <span />
        {(session || code) && (
          <button
            onClick={() => {
              controller.current?.abort();
              lock();
            }}
          >
            Lock now
          </button>
        )}
      </header>
      <main>
        <small>
          {provider === local
            ? "LOCAL STORAGE"
            : provider
              ? "TELEGRAM · " + provider.accountName
              : "VAULTWOVEN"}
        </small>
        <h1>Secure vault</h1>
        {provider && !session && (
          <section>
            <h2 className="vault-heading">
              <ShieldCheck aria-hidden="true" size={26} />
              {
                {
                  loading: "",
                  new: "Create a vault",
                  confirm: "Confirm recovery",
                  locked: "Vault locked",
                  change: "Change passphrase",
                  recover: "Reset your passphrase",
                }[mode]
              }
            </h2>
            <p>
              VaultWoven encrypts files in this browser before uploading them.
              Files already in your Library remain unchanged.
            </p>
            {mode === "new" && !code && (
              <p className="key-note">
                Store your recovery key separately from your passphrase. Losing
                both means losing access to your files.
              </p>
            )}
            {mode === "new" ? (
              code ? (
                <>
                  <p>
                    Save this one-time key somewhere safe. You’ll need to enter
                    it on the next screen.
                  </p>
                  <code>{code}</code>
                  <button
                    onClick={() =>
                      download(new Blob([code]), "VaultWoven-recovery.txt")
                    }
                  >
                    Save recovery key
                  </button>{" "}
                  <button onClick={() => setMode("confirm")}>I saved it</button>
                </>
              ) : (
                <button onClick={() => setCode(recoveryCode())}>
                  Generate recovery key
                </button>
              )
            ) : (
              <form
                key={mode}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const pass = (
                    form.elements.namedItem("pass") as HTMLInputElement
                  ).value;
                  const secret = (
                    form.elements.namedItem("key") as HTMLInputElement | null
                  )?.value;
                  const repeat = (
                    form.elements.namedItem("repeat") as HTMLInputElement | null
                  )?.value;
                  void run(
                    async () => {
                      if (
                        mode !== "locked" &&
                        (!strong(pass) || repeat !== pass)
                      )
                        throw new VaultError(
                          "Use a longer, less predictable passphrase and enter it twice identically.",
                        );
                      if (mode === "confirm" && secret !== code)
                        throw new VaultError("The saved key does not match.");
                      const signal = controller.current!.signal;
                      const next =
                        mode === "confirm"
                          ? await create(provider, pass, code, signal)
                          : await unlock(
                              provider,
                              secret ?? pass,
                              signal,
                              mode === "recover" || mode === "change"
                                ? pass
                                : undefined,
                              mode === "recover",
                            );
                      form.reset();
                      setCode("");
                      setSession(next);
                      if (mode === "recover" || mode === "change")
                        localStorage.setItem(
                          "vw-vault-lock",
                          crypto.randomUUID(),
                        );
                      return "Vault unlocked. Locks after five minutes of inactivity.";
                    },
                    mode === "confirm"
                      ? "Creation could not be verified. Reopen the vault and keep your saved key."
                      : "Unable to unlock. Check your passphrase or recovery key and the integrity of the vault.",
                  );
                }}
              >
                {mode !== "locked" && (
                  <>
                    <label>
                      {mode === "change"
                        ? "Current passphrase"
                        : "Saved recovery key"}
                      <input
                        id="key"
                        type="password"
                        autoComplete="off"
                        required
                      />
                    </label>
                    <p>
                      Choose at least 15 characters with 7 distinct characters.
                      Use several unrelated words.
                    </p>
                  </>
                )}
                <label>
                  {mode === "locked" ? "Passphrase" : "New passphrase"}
                  <input
                    id="pass"
                    type="password"
                    autoComplete={
                      mode === "locked" ? "current-password" : "new-password"
                    }
                    required
                  />
                </label>
                {mode !== "locked" && (
                  <label>
                    Repeat passphrase
                    <input
                      id="repeat"
                      type="password"
                      autoComplete="new-password"
                      required
                    />
                  </label>
                )}
                <button disabled={busy}>
                  {mode === "locked"
                    ? "Unlock"
                    : mode === "confirm"
                      ? "Create vault"
                      : mode === "change"
                        ? "Change and unlock"
                        : "Reset and unlock"}
                </button>{" "}
                {mode !== "confirm" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setMode(mode === "locked" ? "recover" : "locked");
                    }}
                  >
                    {mode === "locked" ? "Use recovery key" : "Back"}
                  </button>
                )}
                {mode === "locked" && (
                  <>
                    {" "}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setMode("change");
                      }}
                    >
                      Change passphrase
                    </button>
                  </>
                )}
              </form>
            )}
          </section>
        )}
        {session && (
          <section>
            <b>Encrypted backups</b>
            <p>
              Keep this page open and active until verification finishes. Upload
              from one device at a time.
            </p>
            <Incoming
              session={session}
              update={(s) => {
                setReport([]);
                setSession(s);
              }}
              progress={setStatus}
              busy={setBusy}
            />
            <fieldset disabled={busy}>
              {["Add files", "Add folder"].map((title, i) => (
                <label key={title}>
                  {title}
                  <input
                    type="file"
                    multiple
                    {...(i ? { webkitdirectory: "" } : {})}
                    onChange={(e) => {
                      backup(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </label>
              ))}
              <button
                disabled={!session.entries.length}
                onClick={() =>
                  run(async () => {
                    const results = await verify(session, setStatus);
                    setReport(results);
                    return results.every((r) => r.ok)
                      ? "All files verified at " +
                          new Date().toLocaleTimeString() +
                          "."
                      : "Verification failed. Keep all originals.";
                  })
                }
              >
                Verify backup
              </button>
            </fieldset>
          </section>
        )}
        <p role="status">{status}</p>
        {error && <p role="alert">{error}</p>}
        {share && (
          <>
            <code>{share}</code>
            <button onClick={() => setShare("")}>Hide sharing password</button>
          </>
        )}
        {report.length > 0 && report.every((r) => r.ok) && (
          <p>
            This report covers the stored versions only. Before manual cleanup,
            restore and compare each file to its current original. Keep changed
            or uncertain files and a second backup. VaultWoven never deletes
            local files.
          </p>
        )}
        {session?.entries.map((e, i) => (
          <article key={e.id}>
            <span>
              <strong>{e.path}</strong>
              <br />
              {e.size.toLocaleString()} bytes · {e.parts.length} parts
              <br />
              {report[i] && (
                <strong role={report[i].ok ? undefined : "alert"}>
                  {report[i].reason}
                </strong>
              )}
            </span>
            <button disabled={busy} onClick={() => exportFile(e, false)}>
              Download decrypted copy
            </button>
            {e.size <= 32 * 1024 * 1024 && (
              <button disabled={busy} onClick={() => exportFile(e, true)}>
                Encrypted ZIP
              </button>
            )}
          </article>
        ))}
        <footer>
          <a href="/#Settings">Settings</a> · <a href="/help">Help</a>
        </footer>
      </main>
    </div>
  );
}
