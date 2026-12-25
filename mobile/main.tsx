import Photos from "../app/photos";
import { useQueue } from "../app/queue";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  Images,
  Folder,
  CloudUpload,
  Settings,
  RefreshCw,
  ArrowDownToLine,
  Check,
  Plus,
  ChevronRight,
  CloudCheck,
  ShieldCheck,
  ImagePlus,
} from "lucide-react";
import "../app/style.css";
import "../app/workspace.css";
import Account from "../app/account";
import Tile from "../app/gallery";
import {
  locked,
  purgePhotos,
  latest,
  snapshot,
  bytes,
  pathOf,
} from "../app/engine";
import type { Item, Provider } from "../app/storage";
import {
  ios,
  startPhotoChecks,
  phone,
  type Preferences,
  type Status,
} from "./worker";
import "./phone.css";
const tabs = ["Photos", "Files", "Backup", "Settings"];
const icons = [Images, Folder, CloudUpload, Settings];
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
}: {
  account: Provider;
  info: Status;
  reload: () => void;
  wifiOnly: boolean;
}) {
  const [draft, set] = useState<Preferences>(() => ({
    ...defaults,
    ...(info.key === account.key ? info : {}),
    key: account.key,
  }));
  const [rows, albums] = useState<
    { id: string; title: string; count: number }[]
  >([]);
  const [error, say] = useState("");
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
            className="line"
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
            <h2>Photo access</h2>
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
                    {row.title}
                    <small>{row.count}</small>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="box">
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
            <button
              disabled={busy || info.access === "None" || !draft.albums.length}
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
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function App() {
  const [p, select] = useState<Provider>(),
    [pending, setup] = useState(""),
    [tab, go] = useState(0);
  const [items, set] = useState<Item[]>([]),
    [state, status] = useState<Status>(),
    [notice, say] = useState(""),
    [busy, lock] = useState(false);
  const [limit, more] = useState(36),
    [term, search] = useState("");
  const [dark, theme] = useState(localStorage.theme !== "light");
  useEffect(() => {
    void phone.appearance({ dark: !p || dark }).catch(() => {});
  }, [dark, p]);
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
  const imports = useQueue(p, refresh, network);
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
  function reload() {
    void phone
      .status()
      .then((s) => status({ ...defaults, ...s }))
      .catch(() => say("Device backup service unavailable."));
  }
  async function refresh() {
    if (!p) return;
    const n = ++seq.current;
    try {
      const data = await snapshot(p);
      if (seq.current === n) {
        set(latest(data.items));
        say(
          data.warnings
            ? "Some backup records need a review in the web app."
            : "",
        );
      }
    } catch (err) {
      if (
        seq.current === n &&
        err instanceof Error &&
        /unsafe|index|Changed media/i.test(err.message)
      ) {
        say(
          "Telegram channel or backup index changed. Check the owner, channel privacy and backup index before retrying.",
        );
        return;
      }
      if (seq.current === n)
        say(
          "Cannot read Telegram. Check your connection and private channel, then tap refresh.",
        );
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
  const [picking, pick] = useState(false),
    [ids, mark] = useState<string[]>([]);
  function resetSelection() {
    mark([]);
    pick(false);
  }
  useEffect(() => {
    resetSelection();
  }, [tab, term, p?.key]);
  function toggle(id: string) {
    mark((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }
  async function remove(selected: Item[]) {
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
      resetSelection();
      set((prev) => prev.filter((i) => !ids.includes(i.id)));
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
    select(provider);
    setup("");
    if (provider) {
      localStorage.telegramPreferred = "yes";
      sessionStorage.channelKey = provider.key;
      go(0);
    } else {
      localStorage.removeItem("telegramPreferred");
      sessionStorage.removeItem("channelKey");
    }
  }
  async function save(i: Item) {
    if (!p || busy) return;
    lock(true);
    say("Saving file…");
    try {
      let written = 0;
      let pending: string | undefined;
      for await (const piece of bytes(p, i)) {
        for (let x = 0; x < piece.length; x += 393216) {
          if (pending !== undefined)
            await phone.save({
              name: i.name,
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
        name: i.name,
        data: pending,
        first: written === 0,
        last: true,
      });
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
  useEffect(() => {
    document.querySelector("main")?.scrollTo(0, 0);
  }, [tab]);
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
      reload();
    } catch {
      say("Could not save network settings. Please retry.");
    } finally {
      setSavingWifi(false);
    }
  }
  const info =
    state?.key === p?.key
      ? state
      : state
        ? { ...state, ...defaults, done: 0, total: 0, status: "Off" }
        : undefined;
  const Summary = tab === 0 ? "button" : "div";
  const rows = items.filter(
    (i) =>
      (tab === 1 || /^(image|video)\//.test(i.mime)) &&
      (!tab || pathOf(i).toLowerCase().includes(term.toLowerCase())),
  );
  const selected = rows.filter((i) => ids.includes(i.id));
  return (
    <div className={"phone " + (ios ? "ios " : "") + (dark ? "dark" : "")}>
      <header>
        <img alt="" width="30" src="/icon.svg" />
        VaultWoven
        <span />
        {p && (
          <button
            className="round"
            aria-label="Refresh"
            onClick={() => {
              say("Refreshing…");
              void refresh();
              reload();
            }}
          >
            <RefreshCw />
          </button>
        )}
      </header>
      <main>
        <h1>{p ? tabs[tab] : "Your channel"}</h1>
        {notice && <p role="status">{notice}</p>}
        {!p ? (
          account
        ) : (
          <>
            {info && (tab === 0 || tab === 2) && (
              <Summary
                className="summary"
                onClick={tab === 0 ? () => go(2) : undefined}
              >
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
                {tab === 0 && <ChevronRight />}
              </Summary>
            )}
            {tab < 2 && (
              <>
                {tab === 1 && (
                  <input
                    className="search"
                    type="search"
                    placeholder="Find a file or folder"
                    aria-label="Search files"
                    value={term}
                    onChange={(e) => search(e.target.value)}
                  />
                )}
                <div className="pickBar">
                  <span>
                    {picking
                      ? selected.length + " selected"
                      : rows.length + (tab ? " files" : " photos and videos")}
                  </span>
                  <button
                    className="soft"
                    disabled={busy || (!rows.length && !picking)}
                    onClick={() => (picking ? resetSelection() : pick(true))}
                  >
                    {picking ? "Cancel" : "Select"}
                  </button>
                  {picking && (
                    <>
                      <button
                        className="soft"
                        disabled={busy}
                        onClick={() =>
                          mark(
                            selected.length === rows.length
                              ? []
                              : rows.map((i) => i.id),
                          )
                        }
                      >
                        {selected.length === rows.length
                          ? "Clear all"
                          : "Select all"}
                      </button>
                      <button
                        className="removePicked"
                        disabled={
                          busy ||
                          !selected.length ||
                          selected.length !== ids.length
                        }
                        onClick={() => remove(selected)}
                      >
                        Delete ({selected.length})
                      </button>
                    </>
                  )}
                </div>
                {!rows.length && (
                  <div className="empty">
                    <Images />
                    <h2>{term ? "No matching files" : "Nothing here yet"}</h2>
                    <p>
                      Back up an album or add media to your private Telegram
                      channel.
                    </p>
                    <button onClick={() => go(2)}>
                      <Plus /> Choose albums
                    </button>
                  </div>
                )}
                <div className={tab ? "files" : "tiles"}>
                  {rows.slice(0, limit).map((i) =>
                    tab ? (
                      <button
                        className="line"
                        key={i.id}
                        aria-pressed={picking ? ids.includes(i.id) : undefined}
                        onClick={() => (picking ? toggle(i.id) : save(i))}
                        disabled={busy}
                      >
                        {pathOf(i)}
                        {picking ? (
                          <span aria-hidden>
                            {ids.includes(i.id) ? "\u2611" : "\u2610"}
                          </span>
                        ) : (
                          <ArrowDownToLine />
                        )}
                      </button>
                    ) : (
                      <Tile key={i.id} provider={p} item={i}>
                        {picking ? (
                          <button
                            className="pickTile"
                            aria-label={"Select " + i.name}
                            aria-pressed={ids.includes(i.id)}
                            disabled={busy}
                            onClick={() => toggle(i.id)}
                          >
                            <span>{ids.includes(i.id) && <Check />}</span>
                          </button>
                        ) : (
                          <button
                            aria-label={"Download " + i.name}
                            disabled={busy}
                            onClick={() => save(i)}
                          >
                            <ArrowDownToLine />
                          </button>
                        )}
                      </Tile>
                    ),
                  )}
                </div>
                {rows.length > limit && (
                  <button className="soft" onClick={() => more(limit + 36)}>
                    Show more
                  </button>
                )}
              </>
            )}
            {tab === 3 && <div className="box">{account}</div>}
            <div className="connections phoneImports" hidden={tab < 2}>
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
                wifiOnly={wifiOnly}
                account={p}
                info={info}
                reload={reload}
              />
            )}
            {tab === 3 && (
              <>
                <div className="box">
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
                  <label>
                    Dark theme
                    <input
                      type="checkbox"
                      role="switch"
                      checked={dark}
                      onChange={() => {
                        localStorage.theme = dark ? "light" : "dark";
                        theme(!dark);
                      }}
                    />
                  </label>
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
      {p && (
        <nav aria-label="Main">
          {tabs.map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={name}
                aria-current={i === tab ? "page" : undefined}
                onClick={() => {
                  go(i);
                  search("");
                  more(36);
                  window.scrollTo(0, 0);
                }}
              >
                <Icon />
                {name}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
