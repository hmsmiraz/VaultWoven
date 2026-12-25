import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CloudUpload,
  FolderPlus,
  Info,
  X,
  Download,
} from "lucide-react";
import { latest, pathOf } from "./engine";
import type { Item, Provider } from "./storage";
import { fmt } from "./queue";
import Tile from "./gallery";
import { clean } from "./restore";

export function Overview({
  items,
  provider,
  loading,
  disabled,
  upload,
  download,
  go,
}: {
  items: Item[];
  provider?: Provider;
  loading: boolean;
  disabled: boolean;
  upload: (files: File[], folder: string) => void;
  download: (i: Item) => void;
  go?: (page: string) => void;
}) {
  const [now, setNow] = useState(Date.now),
    [days, period] = useState(3),
    [folder, name] = useState(""),
    [mode, setMode] = useState("");
  const picker = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  function visit(page: string) {
    if (go) go(page);
    else location.hash = page;
  }
  function connect(src: string) {
    visit("Settings");
    const img = document.querySelector<HTMLImageElement>(
      'img[src="/' + src + '"]',
    );
    const card = img?.closest<HTMLElement>(".provider");
    setTimeout(() => {
      card?.scrollIntoView({ block: "center" });
      card
        ?.querySelector<HTMLElement>("button")
        ?.focus({ preventScroll: true });
    }, 250);
  }
  function choose(kind: string) {
    if (!provider) return visit("Settings");
    if (kind === "files") {
      name("");
      picker.current?.click();
      return;
    }
    name("");
    setMode(kind);
    dialog.current?.showModal();
  }
  const current = latest(items).sort(
    (a, b) => (b.created || 0) - (a.created || 0),
  );
  const photos = current.filter((i) => i.mime?.startsWith("image/"));
  const recent = photos.filter(
    (i) => i.created && i.created > now - days * 86400000 && i.created <= now,
  );
  const stats = [
    ["Files", current.length, "Library"],
    ["Photos", photos.length, "Photos"],
    [
      "Logical size",
      fmt(current.reduce((n, i) => n + i.size, 0)),
      "Total size of the latest files in your library.",
    ],
    [
      "Stored content",
      fmt(
        [...new Map(items.map((i) => [i.sha, i.size])).values()].reduce(
          (a, b) => a + b,
          0,
        ),
      ),
      "Size of unique content across all versions, counting matching files once.",
    ],
  ] as const;
  const actions = (
    <div className="ovActions">
      <button disabled={disabled} onClick={() => choose("files")}>
        <CloudUpload />
        Upload files
      </button>
      <button disabled={disabled} onClick={() => choose("New folder")}>
        <FolderPlus />
        New folder
      </button>
    </div>
  );
  return (
    <div className="overview">
      <input
        hidden
        multiple
        type="file"
        ref={picker}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length) upload(files, folder ? folder + "/" : "");
        }}
      />
      <div className="ovHeading">
        <h1>Overview</h1>
        <time>
          <CalendarDays />
          {new Date(now).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </time>
      </div>
      <div className="metrics">
        {stats.map(([title, value, action], i) => (
          <div key={title}>
            <button
              onClick={() => {
                if (i < 2) visit(action);
                else {
                  setMode(title);
                  dialog.current?.showModal();
                }
              }}
            >
              {title} {i > 1 && <Info size={15} />}
              <strong>{value}</strong>
              <img src={"/stat" + i + ".svg"} alt="" />
            </button>
          </div>
        ))}
      </div>
      {current.length ? (
        <>
          {actions}
          <div className="ovHeading">
            <h2>Recent photos</h2>
            <select
              className="vwSelect"
              aria-label="Recent photo period"
              value={days}
              onChange={(e) => period(Number(e.target.value))}
            >
              {[3, 7, 30].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
            <button onClick={() => visit("Photos")}>View all</button>
          </div>
          {provider && recent.length ? (
            <div className="gallery">
              {recent.slice(0, 8).map((item) => (
                <Tile
                  collection={recent.slice(0, 8)}
                  key={item.id}
                  item={item}
                  provider={provider}
                >
                  <button
                    aria-label={"Download " + item.name}
                    onClick={() => download(item)}
                  >
                    <Download size={18} />
                  </button>
                </Tile>
              ))}
            </div>
          ) : (
            <p>No photos uploaded in the last {days} days.</p>
          )}
          <div className="ovHeading">
            <h2>Recent files</h2>
            <button onClick={() => visit("Library")}>View library</button>
          </div>
          {current.slice(0, 5).map((i) => (
            <button
              className="ovFile"
              key={i.id}
              onClick={() => download(i)}
              title="Download"
            >
              <span>{pathOf(i)}</span>
              {fmt(i.size)}
              <Download size={17} />
            </button>
          ))}
        </>
      ) : (
        !loading && (
          <div
            className="ovHero"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!provider) visit("Settings");
              else if (!disabled && e.dataTransfer.files.length)
                upload(Array.from(e.dataTransfer.files), "");
            }}
          >
            <img className="ovArt" alt="" src="/overview-folder.png" />
            <h2>Add your first files</h2>
            <p>Drag and drop files here, or choose them from your device.</p>
            {actions}
          </div>
        )
      )}
      <h2>Import from</h2>
      <div className="ovImports">
        {[
          ["Telegram", "telegram.svg", provider ? "Manage" : "Connect"],
          ["Google Photos", "google-photos.png", "Connect"],
          ["Apple Photos", "apple-photos.png", "Import"],
        ].map(([title, src, label]) => (
          <button key={title} onClick={() => connect(src)}>
            <img alt="" src={"/" + src} />
            {title}
            <b>{label}</b>
          </button>
        ))}
      </div>
      <dialog ref={dialog} className="ovDialog" aria-label={mode}>
        <button aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <h2>{mode}</h2>
        {mode === "New folder" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              dialog.current?.close();
              picker.current?.click();
            }}
          >
            <p>Choose files to create this folder in Library.</p>
            <input
              placeholder="Folder name"
              aria-label="Folder name"
              required
              value={folder}
              maxLength={80}
              onChange={(e) => name(e.target.value)}
            />
            <button
              disabled={
                !folder.trim() ||
                folder.includes("/") ||
                clean(folder) !== folder
              }
            >
              Choose files
            </button>
          </form>
        ) : (
          <p>{stats.find(([t]) => t === mode)?.[2]}</p>
        )}
      </dialog>
    </div>
  );
}
