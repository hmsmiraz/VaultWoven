import { useNotice, Feedback, Loading } from "../app/feedback";
import Photos from "../app/photos";
import { useQueue } from "../app/queue";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  RefreshCw,
  Check,
  ChevronRight,
  CloudCheck,
  ShieldCheck,
  ImagePlus,
} from "lucide-react";
import "../app/style.css";
import "../app/workspace.css";
import Account from "../app/account";
import Browse, { Overview } from "../app/browse";
import { Navigation, Support, ThemeButton } from "../app/navigation";
import { locked, purgePhotos, snapshot, bytes, pathOf } from "../app/engine";
import type { Item, Provider } from "../app/storage";
import {
  ios,
  startPhotoChecks,
  phone,
  type Preferences,
  type Status,
} from "./worker";
import "./phone.css";
const tabs = [
  "Photos",
  "Library",
  "Backup",
  "Settings",
  "Overview",
  "Trash",
  "Favorites",
];
const defaults = {
  enabled: false,
  albums: [],
  videos: false,
  wifi: true,
  battery: true,
  charging: false,
  key: "",
};
function Backup({
  account,
  info,
  reload,
  wifiOnly,
  networkControl,
  savingWifi,
}: {
  account: Provider;
  info: Status;
  reload: () => void;
  wifiOnly: boolean;
  networkControl: React.ReactNode;
  savingWifi: boolean;
}) {
  const [draft, set] = useState<Preferences>(() => ({
    ...defaults,
    ...(info.key === account.key ? info : {}),
    key: account.key,
  }));
  const [rows, albums] = useState<
    { id: string; title: string; count: number }[]
  >([]);
  const [, say] = useNotice(true);
  const [busy, lock] = useState(false);
  const [edit, show] = useState(!info.enabled);
  async function run(action: () => Promise<unknown>) {
    lock(true);
    say("");
    try {
      await action();
      reload();
    } catch {
      say(
        "Could not apply this change. Check photo permissions and try again.",
      );
    } finally {
      lock(false);
    }
  }
  async function list() {
    albums((await phone.albums()).rows);
  }
  useEffect(() => {
    if (info.access !== "None") void run(list);
  }, [info.access]);
  function toggle(id: string) {
    set({
      ...draft,
      albums: draft.albums.includes(id)
        ? draft.albums.filter((x) => x !== id)
        : id === "*"
          ? ["*"]
          : [...draft.albums.filter((x) => x !== "*"), id],
    });
  }
  return (
    <>
      <div className="box">
        <h2>Automatic backup</h2>
        <p>
          {info.enabled ? "Backing up" : "Back up"}{" "}
          {draft.videos ? "photos and videos" : "photos"} to{" "}
          {account.accountName}’s private Telegram channel.
        </p>
        {info.enabled && (
          <div className="pair">
            <button disabled={busy} onClick={() => run(() => phone.scan())}>
              Check now
            </button>
            <button
              disabled={busy}
              className="soft"
              onClick={() =>
                run(async () => {
                  await phone.pause();
                  show(true);
                })
              }
            >
              Pause
            </button>
          </div>
        )}
        {info.enabled && (
          <button
            className="line backupPreferences"
            aria-expanded={edit}
            onClick={() => show(!edit)}
          >
            Backup preferences <ChevronRight />
          </button>
        )}
      </div>
      {edit && (
        <>
          <div className="box">
            <h2>1. Photo access</h2>
            <p>
              {info.access === "None"
                ? "Choose what your device can share with VaultWoven."
                : info.access === "Selected"
                  ? "Limited access. New photos outside your selection won’t be copied."
                  : info.access + " · " + rows.length + " albums available"}
            </p>
            <button
              disabled={busy}
              className="soft"
              onClick={() =>
                run(async () => {
                  const res = await phone.access();
                  if (res.access !== "None") await list();
                  else
                    say(
                      "Access denied. Allow photos and videos in system settings.",
                    );
                })
              }
            >
              <ImagePlus />{" "}
              {info.access === "None"
                ? "Choose photos and videos"
                : "Review access"}
            </button>
            {info.access !== "None" && (
              <>
                {" "}
                <h2 className="albumStep">2. Choose albums</h2>
                <p aria-live="polite">
                  {draft.albums.includes("*")
                    ? "All accessible albums selected"
                    : draft.albums.length
                      ? draft.albums.length + " selected"
                      : "Select at least one album to continue."}
                </p>
                <div className="albums">
                  {[
                    {
                      id: "*",
                      title: "All accessible albums",
                      count: rows.reduce((n, r) => n + r.count, 0),
                    },
                    ...rows,
                  ].map((row) => (
                    <label key={row.id}>
                      <input
                        type="checkbox"
                        checked={draft.albums.includes(row.id)}
                        onChange={() => toggle(row.id)}
                      />
                      <span>{row.title}</span>
                      <small>{row.count}</small>
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="box">
            <h2>3. Backup options</h2>
            {networkControl}
            {(["videos", "charging", "battery"] as const).map((k, i) => (
              <label key={k}>
                {
                  [
                    "Include videos",

                    "Only while charging",
                    "Pause on low battery",
                  ][i]
                }
                <input
                  type="checkbox"
                  role="switch"
                  checked={draft[k]}
                  onChange={() => set({ ...draft, [k]: !draft[k] })}
                />
              </label>
            ))}
            <p>
              Telegram cloud channels are not end-to-end encrypted.{" "}
              {ios
                ? "Keep VaultWoven open for uploads. iOS can schedule checks and notify you when more files are ready. iCloud originals may need to download first."
                : "Android schedules checks and may delay uploads."}
            </p>
            <p>
              {info.access === "None"
                ? "Allow photo access to choose albums."
                : !draft.albums.length
                  ? "Choose an album above to enable backup."
                  : "Ready to back up " +
                    (draft.videos ? "photos and videos" : "photos") +
                    (wifiOnly ? " on Wi-Fi." : " on Wi-Fi or mobile data.")}
            </p>
            <button
              disabled={
                busy ||
                savingWifi ||
                info.access === "None" ||
                !draft.albums.length
              }
              onClick={() =>
                run(async () => {
                  await phone.configure({
                    ...draft,
                    wifi: wifiOnly,
                    enabled: true,
                  });
                  show(false);
                })
              }
            >
              <Check />
              {info.enabled ? "Save preferences" : "Enable automatic backup"}
            </button>
          </div>
        </>
      )}
      {!info.notifications && (
        <button className="line" onClick={() => run(() => phone.alerts())}>
          Allow backup notifications <ChevronRight />
        </button>
      )}
    </>
  );
}
function App() {
  const [p, select] = useState<Provider>(),
    [pending, setup] = useState(""),
    [tab, setTab] = useState(4);
  const main = useRef<HTMLElement>(null);
  const history = useRef<{ tab: number; scroll: number }[]>([]);
  const restoreScroll = useRef(0);
  function go(next: number) {
    if (next === tab || next < 0) return;
    history.current.push({ tab, scroll: main.current?.scrollTop || 0 });
    restoreScroll.current = 0;
    setTab(next);
  }
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = restoreScroll.current;
  }, [tab]);
  function back() {
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    if (dialog) {
      if (dialog.dispatchEvent(new Event("cancel", { cancelable: true })))
        dialog.close();
      return true;
    }
    const panel = main.current?.querySelector<HTMLButtonElement>(
      ".galleryTools button[aria-expanded=true], .galleryTools button[aria-pressed=true].selectionToggle",
    );
    if (panel) {
      panel.click();
      return true;
    }
    const details = Array.from(
      main.current?.querySelectorAll("details[open]") || [],
    )
      .reverse()
      .find((el) => el.getClientRects().length);
    if (details instanceof HTMLDetailsElement) {
      details.open = false;
      return true;
    }
    const preferences = main.current?.querySelector<HTMLButtonElement>(
      ".backupPreferences[aria-expanded=true]",
    );
    if (preferences) {
      preferences.click();
      return true;
    }
    const previous = history.current.pop();
    if (!previous) return false;
    restoreScroll.current = previous.scroll;
    setTab(previous.tab);
    return true;
  }
  useEffect(() => {
    function handleBack(event: Event) {
      if (back()) event.preventDefault();
    }
    window.addEventListener("vaultwoven:back", handleBack);
    return () => window.removeEventListener("vaultwoven:back", handleBack);
  }, []);
  const [items, set] = useState<Item[]>([]),
    [state, status] = useState<Status>(),
    [, say] = useNotice(),
    [busy, lock] = useState(false);

  const [dark, theme] = useState(localStorage.theme !== "light");
  useEffect(() => {
    void phone.appearance({ dark: !p || dark }).catch(() => {});
  }, [dark, p]);
  const manual = useRef<HTMLInputElement>(null);
  const [savingWifi, setSavingWifi] = useState(false);
  const wifiKey = "wifiOnly." + p?.key;
  function onlyWifi(current?: Status) {
    if (current && current.key === p?.key && current.enabled)
      return current.wifi;
    const saved = localStorage.getItem(wifiKey);
    return saved === null
      ? current?.key !== p?.key || current?.wifi !== false
      : saved === "true";
  }
  const wifiOnly = onlyWifi(state);
  async function network() {
    const current = await phone.status();
    if (!current.online) return "Waiting for a network";
    return onlyWifi(current) && !current.onWifi ? "Waiting for Wi-Fi" : "";
  }
  const imports = useQueue(
    p,
    async () => {
      await refresh(false);
    },
    network,
  );
  useEffect(() => {
    if (!ios || !p || state?.key !== p.key || !state.enabled) return;
    const failed = () =>
      say("Photo checks interrupted. Open Backup to review access.");
    window.addEventListener("backupUnavailable", failed);
    const stop = startPhotoChecks(p.key);
    return () => {
      stop();
      window.removeEventListener("backupUnavailable", failed);
    };
  }, [p, state?.enabled, state?.key]);
  const seq = useRef(0);
  const [reading, read] = useState(false);
  function reload() {
    void phone
      .status()
      .then((s) => status({ ...defaults, ...s }))
      .catch(() => say("Device backup service unavailable."));
  }
  const [readError, warn] = useNotice(true);
  async function refresh(foreground = true) {
    warn("");
    if (!p) return;
    const n = ++seq.current;
    read(foreground);
    if (foreground) say("");
    try {
      const data = await snapshot(p);
      if (seq.current === n) {
        set(data.items);
        if (data.warnings)
          warn("Some backup records need a review in the web app.");
      }
      return !data.warnings && seq.current === n;
    } catch (err) {
      if (
        seq.current === n &&
        err instanceof Error &&
        /unsafe|index|Changed media/i.test(err.message)
      ) {
        warn(
          "Telegram channel or backup index changed. Check the owner, channel privacy and backup index before retrying.",
        );
        return false;
      }
      if (seq.current === n)
        warn(
          "Cannot read Telegram. Check your connection and private channel, then tap refresh.",
        );
      return false;
    } finally {
      if (seq.current === n) read(false);
    }
  }
  useEffect(() => {
    if (!p) return;
    reload();
    void refresh();
    const timer = setInterval(reload, 4000);
    function resume() {
      if (!document.hidden) {
        reload();
        void refresh();
      }
    }
    window.addEventListener("backedup", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(timer);
      window.removeEventListener("backedup", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [p]);

  async function upload(files: File[], folder = "") {
    if (!p || busy || imports.running || !files.length) return;
    if (
      !confirm(
        "Back up " +
          files.length +
          " selected file(s) to " +
          p.accountName +
          "'s private Telegram channel?",
      )
    )
      return;
    lock(true);
    let done = 0;
    try {
      for (const file of files) {
        const blocked = await network();
        if (blocked) {
          say(blocked + ". Select the remaining files again when connected.");
          return;
        }
        say("Backing up " + (done + 1) + " of " + files.length);
        await imports.importFile(file, folder + file.name, "File picker");
        done++;
      }
      say(done + " files checked and backed up.");
    } catch {
      say(
        done +
          " verified. Check storage and Telegram, then select the remaining files again.",
      );
    } finally {
      lock(false);
    }
  }
  async function remove(ids: number[]) {
    const selected = items.filter((i) => i.remote && ids.includes(i.remote));
    if (!p || busy || !selected.length || selected.length !== ids.length)
      return;
    if (
      !window.confirm(
        "Permanently delete " +
          selected.length +
          " backup(s) from your private Telegram channel? Device originals stay on your phone. This cannot be undone.\n\n" +
          selected.slice(0, 8).map(pathOf).join("\n") +
          (selected.length > 8
            ? "\nAnd " + (selected.length - 8) + " more"
            : ""),
      )
    )
      return;
    lock(true);
    say("Deleting from Telegram...");
    try {
      await locked(p, () => purgePhotos(p, selected));

      set((prev) => prev.filter((i) => !ids.includes(i.remote!)));
      await refresh();
      say("Deleted " + selected.length + " from Telegram.");
    } catch {
      await refresh();
      say(
        "Could not confirm deletion. Check Telegram and refresh. Shared or changed files are protected. Try a smaller selection.",
      );
    } finally {
      lock(false);
    }
  }
  function choose(provider?: Provider) {
    ++seq.current;
    warn("");
    read(false);
    say("");
    history.current = [];
    restoreScroll.current = 0;
    setTab(4);
    select(provider);
    setup("");
    if (provider) {
      localStorage.telegramPreferred = "yes";
      sessionStorage.channelKey = provider.key;
    } else {
      localStorage.removeItem("telegramPreferred");
      sessionStorage.removeItem("channelKey");
    }
  }
  async function write(name: string, parts: AsyncIterable<Uint8Array>) {
    let written = 0;
    let pending: string | undefined;
    for await (const piece of parts) {
      for (let x = 0; x < piece.length; x += 393216) {
        if (pending !== undefined)
          await phone.save({
            name,
            data: pending,
            first: written++ === 0,
            last: false,
          });
        let str = "";
        for (let o = x; o < Math.min(x + 393216, piece.length); o += 8192)
          str += String.fromCharCode(...piece.subarray(o, o + 8192));
        pending = btoa(str);
      }
    }
    if (!pending) throw Error();
    await phone.save({
      name,
      data: pending,
      first: written === 0,
      last: true,
    });
  }
  async function save(i: Item) {
    if (!p || busy) return;
    lock(true);
    say("Saving file...");
    try {
      await write(i.name, bytes(p, i));
      say(ios ? "Saved to Files." : "Saved to Downloads.");
    } catch {
      say(
        ios
          ? "Export cancelled or unavailable."
          : "Could not save the original. Check storage and connection.",
      );
    } finally {
      lock(false);
    }
  }

  if (!p && !pending)
    return (
      <div
        onClick={(e) => {
          if ((e.target as Element).closest('a[href="/privacy"]')) {
            e.preventDefault();
            document.querySelector<HTMLDialogElement>("#privacy")?.showModal();
          }
        }}
      >
        <Account landing select={choose} disabled={false} onSetup={setup} />
        <dialog id="privacy">
          <h2>Privacy</h2>
          <p>
            Sign in directly with Telegram. Your session stays in this app. Your
            files and recovery index go to your private Telegram channels. Cloud
            channels are not end-to-end encrypted.
          </p>
          <p>
            Automatic backup only starts after you approve albums. Pause it in
            Backup, revoke photo access in system settings or disconnect in
            Settings. Clearing app data removes local preferences and progress.
            It leaves Telegram messages intact.
          </p>
          <form method="dialog">
            <button>Close</button>
          </form>
        </dialog>
      </div>
    );
  const account = (
    <Account
      key={p?.key || "setup"}
      connected={p}
      pending={pending}
      select={choose}
      disabled={busy}
      beforeLogout={() => phone.pause()}
    />
  );

  async function changeWifi(wifi: boolean) {
    if (!state || !p) return;
    setSavingWifi(true);
    try {
      if (state.key === p.key && state.enabled) {
        const { key, albums, charging, battery, videos } = state;
        const updated = await phone.configure({
          key,
          albums,
          charging,
          battery,
          videos,
          enabled: true,
          wifi,
        });
        status(updated);
      }
      localStorage.setItem(wifiKey, String(wifi));
      say(wifi ? "Wi-Fi only enabled." : "Mobile data allowed for backups.");
      reload();
    } catch {
      say("Could not save network settings. Please retry.");
    } finally {
      setSavingWifi(false);
    }
  }
  const networkControl = (
    <>
      {" "}
      <label>
        Wi-Fi only
        <input
          type="checkbox"
          role="switch"
          checked={wifiOnly}
          disabled={!state || savingWifi}
          onChange={(e) => void changeWifi(e.target.checked)}
        />
      </label>
      <p>
        {wifiOnly
          ? "Uploads wait for Wi-Fi."
          : "Uploads can use mobile data. Data charges may apply."}
      </p>
    </>
  );
  const info =
    state?.key === p?.key
      ? state
      : state
        ? { ...state, ...defaults, done: 0, total: 0, status: "Off" }
        : undefined;

  return (
    <div className={"phone " + (ios ? "ios " : "") + (dark ? "dark" : "")}>
      <Loading
        active={
          reading ||
          savingWifi ||
          (busy && !imports.running && tab !== 2 && tab !== 3)
        }
        label={reading ? "Loading library" : "Working"}
      />
      <header>
        {p ? (
          <Navigation
            items={items}
            account={p.accountName}
            download={save}
            page={tabs[tab]}
            go={(name) => go(tabs.indexOf(name))}
          />
        ) : (
          "VaultWoven"
        )}
        <span />
        {p && [2, 3, 4].includes(tab) && (
          <button
            className="round"
            aria-label="Refresh"
            onClick={() => {
              void refresh().then((ok) => {
                if (ok) say("Library updated.");
              });
              reload();
            }}
          >
            <RefreshCw />
          </button>
        )}
        <ThemeButton dark={dark} theme={theme} />
      </header>
      <main ref={main}>
        {(!p || tab === 2 || tab === 3) && (
          <h1>{p ? tabs[tab] : "Your channel"}</h1>
        )}

        {!p ? (
          account
        ) : (
          <>
            {info && tab === 2 && (
              <div className="summary">
                <CloudCheck />
                <div>
                  <strong>
                    {info.enabled
                      ? info.status
                      : info.status === "Paused"
                        ? "Automatic backup paused"
                        : "Set up automatic backup"}
                  </strong>
                  <p>
                    {info.enabled
                      ? info.done +
                        " of " +
                        info.total +
                        " items · " +
                        (info.wifi ? "Wi-Fi only" : "Any network")
                      : "Choose the albums to copy to Telegram"}
                  </p>
                  {info.enabled && info.total > info.done && (
                    <progress max={info.total} value={info.done} />
                  )}
                </div>
              </div>
            )}
            {tab === 4 && (
              <Overview
                go={(name) => go(tabs.indexOf(name))}
                disabled={busy || imports.running}
                download={save}
                upload={upload}
                items={items}
                provider={p}
                loading={reading || !!readError}
              />
            )}
            <input
              hidden
              ref={manual}
              type="file"
              multiple
              accept={tab === 0 ? "image/*,video/*" : undefined}
              onChange={(event) => {
                const files = Array.from(event.target.files || []);
                event.target.value = "";
                void upload(files);
              }}
            />
            {(tab < 2 || tab >= 5) && (
              <Browse
                key={p.key + tab}
                page={tabs[tab]}
                items={items}
                p={p}
                refresh={refresh}
                busy={busy || imports.running}
                lock={lock}
                download={save}
                remove={remove}
                add={() => manual.current?.click()}
                saveZip={async (blob) => {
                  async function* chunks() {
                    for (let i = 0; i < blob.size; i += 393216)
                      yield new Uint8Array(
                        await blob.slice(i, i + 393216).arrayBuffer(),
                      );
                  }
                  await write("VaultWoven.zip", chunks());
                }}
                preview={async (item) => {
                  if (
                    !p.deletePhotos ||
                    !confirm(
                      "Remove the separate preview and keep the original?",
                    )
                  )
                    return;
                  lock(true);
                  try {
                    await p.deletePhotos([item], true);
                    await refresh();
                  } catch {
                    say("Preview removal failed. Refresh and try again.");
                  } finally {
                    lock(false);
                  }
                }}
              />
            )}
            {tab === 3 && <div className="box">{account}</div>}
            <div
              className="connections phoneImports"
              hidden={tab !== 2 && tab !== 3}
            >
              {" "}
              <Photos
                key={p.key}
                review={() => go(2)}
                network={network}
                transfers={tab === 2}
                target={p}
                busy={busy || imports.running}
                lock={lock}
                importFile={imports.importFile}
              />{" "}
              {tab === 2 && (
                <button className="line" onClick={() => go(3)}>
                  Import Google or Apple Photos <ChevronRight />
                </button>
              )}
            </div>
            {tab === 2 && info && (
              <Backup
                networkControl={networkControl}
                savingWifi={savingWifi}
                wifiOnly={wifiOnly}
                account={p}
                info={info}
                reload={reload}
              />
            )}
            {tab === 3 && (
              <>
                <div className="box">
                  {networkControl}
                  <button className="line" onClick={() => go(2)}>
                    Gallery permissions <ChevronRight />
                  </button>
                </div>
                <p>
                  <ShieldCheck /> Backups go directly to your own private
                  Telegram channel. Transfer history and session data stay on
                  this device.
                </p>
              </>
            )}
          </>
        )}
      </main>
      {p && tab === 3 && <Support native />}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <Feedback native>
    <App />
  </Feedback>,
);
