import { useState, useEffect, useMemo } from "react";
import { Drawer } from "./shell";
import Tile from "./gallery";
import { edit, latest, pathOf, dateOf, get, put } from "./engine";
import { clean, restore } from "./restore";
import { fmt } from "./queue";
import type { Provider, Item } from "./storage";
type Props = {
  p: Provider;
  items: Item[];
  page: string;
  busy: boolean;
  lock: (v: boolean) => void;
  refresh: () => Promise<void>;
  download: (i: Item) => void;
  remove: (ids: number[]) => void;
  preview: (i: Item) => void;
};
function folderOf(item: Item) {
  const path = pathOf(item);
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}
function dayOf(item: Item) {
  const time = dateOf(item);
  if (!time) return "";
  const d = new Date(time);
  return String(
    d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(),
  );
}
const media = (i: Item) => /^(image|video)\//.test(i.mime);
const groups = [
  "All",
  "Images",
  "Videos",
  "Audio",
  "Documents",
  "Favorites",
  "Recent",
];
type Private = { tags?: string; fav?: boolean; viewed?: number };
export function Overview({
  items,
  provider,
  loading,
}: {
  items: Item[];
  provider?: Provider;
  loading: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(tick);
  }, []);
  const current = latest(items);
  const physical = new Map(items.map((i) => [i.sha, i.size]));
  const recent = current
    .filter(
      (i) =>
        i.mime?.startsWith("image/") &&
        i.created &&
        i.created > now - 72 * 3600000 &&
        i.created <= now,
    )
    .sort((a, b) => b.created! - a.created!);
  return (
    <>
      <div className="metrics overview-metrics">
        {[
          ["Files", current.length],
          [
            "Photos",
            current.filter((i) => i.mime?.startsWith("image/")).length,
          ],
          ["Logical size", fmt(current.reduce((n, i) => n + i.size, 0))],
          [
            "Stored content",
            fmt([...physical.values()].reduce((n, v) => n + v, 0)),
          ],
        ].map(([title, value]) => (
          <div key={title}>
            {title}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <h1 className="recent-title">Photos uploaded in the last 3 days</h1>
      {provider && recent.length ? (
        <div className="gallery">
          {recent.map((item) => (
            <Tile key={item.id} item={item} provider={provider}>
              {null}
            </Tile>
          ))}
        </div>
      ) : (
        !loading && <p>No photos uploaded in the last 3 days.</p>
      )}
    </>
  );
}
export default function Browse({
  p,
  items,
  page,
  busy,
  lock,
  refresh,
  download,
  remove,
  preview,
}: Props) {
  const [query, search] = useState(""),
    [filter, type] = useState(page === "Photos" ? "Images" : "All"),
    [order, sort] = useState("Newest"),
    [folder, enter] = useState(""),
    [date, when] = useState("");
  const [selected, mark] = useState<string[]>([]),
    [offset, move] = useState(0),
    [history, versions] = useState(false),
    [grid, toggle] = useState(true);
  const [policy, choose] = useState("rename"),
    [message, say] = useState(""),
    [days, retain] = useState(30),
    [meta, setMeta] = useState<Record<string, Private>>({});
  const key = p.key + "/private";
  useEffect(() => {
    get<Record<string, Private>>("meta", key).then((x) => setMeta(x || {}));
    retain(Number(localStorage.getItem(key)) || 30);
  }, [key]);
  const update = (i: Item, data: Private) => {
    const next = { ...meta, [i.id]: { ...meta[i.id], ...data } };
    setMeta(next);
    void put("meta", key, next);
  };
  const trash = page === "Trash",
    photos = page === "Photos";
  const base = useMemo(
    () =>
      trash
        ? items.filter((i) => i.trashed)
        : history
          ? items.filter((i) => !i.trashed)
          : latest(items),
    [items, history, trash],
  );
  const related = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const i of items) {
      const k = (i.related || pathOf(i)).replace(/\.[^.]+$/, "").toLowerCase();
      m.set(k, [...new Set([...(m.get(k) || []), i.name])]);
    }
    return m;
  }, [items]);
  const dirs = useMemo(() => {
    const paths = new Set<string>();
    for (const r of base) {
      let path = "";
      for (const part of pathOf(r).split("/").slice(0, -1)) {
        path += part + "/";
        paths.add(path);
      }
    }
    return [...paths].sort();
  }, [base]);
  const [groupBy, group] = useState("Date");
  const library = page === "Library";
  const matches = useMemo(
    () =>
      base
        .filter((i) => {
          if ((photos && !media(i)) || !pathOf(i).startsWith(folder))
            return false;
          if (
            query &&
            !(pathOf(i) + " " + (meta[i.id]?.tags || ""))
              .toLowerCase()
              .includes(query.toLowerCase())
          )
            return false;
          if (
            date &&
            (!dateOf(i) ||
              new Date(dateOf(i)).toLocaleDateString("sv-SE") !== date)
          )
            return false;
          return (
            filter === "All" ||
            (filter === "Recent" && meta[i.id]?.viewed) ||
            (filter === "Favorites" && meta[i.id]?.fav) ||
            (filter === "Images" && i.mime?.startsWith("image/")) ||
            (filter === "Videos" && i.mime?.startsWith("video/")) ||
            (filter === "Audio" && i.mime?.startsWith("audio/")) ||
            (filter === "Documents" &&
              !media(i) &&
              !i.mime?.startsWith("audio/"))
          );
        })
        .sort((a, b) =>
          filter === "Recent"
            ? (meta[b.id]?.viewed || 0) - (meta[a.id]?.viewed || 0)
            : order === "Name"
              ? a.name.localeCompare(b.name)
              : order === "Size"
                ? b.size - a.size
                : order === "Oldest"
                  ? dateOf(a) - dateOf(b)
                  : dateOf(b) - dateOf(a),
        ),
    [base, query, folder, date, order, filter, meta, photos],
  );
  useEffect(() => {
    move(0);
    mark([]);
  }, [query, folder, date, order, filter, history]);
  const filtered = useMemo(() => {
    if (!library) return matches;
    const buckets = new Map<string, Item[]>();
    for (const i of matches) {
      const key = groupBy === "Folder" ? folderOf(i) : dayOf(i);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(i);
      else buckets.set(key, [i]);
    }
    return [...buckets.keys()]
      .sort((a, b) =>
        groupBy === "Folder" || order === "Oldest"
          ? a.localeCompare(b)
          : b.localeCompare(a),
      )
      .flatMap((key) => buckets.get(key)!);
  }, [matches, library, groupBy, order]);
  const chosen = filtered.filter((i) => selected.includes(i.id));
  const canDelete = (i: Item) =>
    !!p.deletePhotos &&
    i.id === (i.objectId || i.id) &&
    !!i.remote &&
    i.mime?.startsWith("image/") &&
    !i.parts?.some((x) => x.kind === "part") &&
    items.filter((x) => x.remote === i.remote).length === 1;
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    say("Working…");
    try {
      await fn();
      mark([]);
      await refresh();
      say((s) => (s === "Working…" ? "Library updated." : s));
    } catch (e) {
      say(
        (e as Error).name === "AbortError"
          ? "Cancelled."
          : "Operation stopped. Check permissions, missing parts or conflicting changes before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  function change(rows: Item[], mode: string) {
    let path = "";
    if (mode === "move" || mode === "rename") {
      const value = prompt(
        mode === "move" ? "Destination folder" : "New relative path",
        mode === "rename" ? pathOf(rows[0]) : folder,
      );
      if (!value) return;
      path = clean(value);
    }
    void act(() =>
      edit(p, rows, (i) => {
        if (mode === "trash")
          return { ...i, trashed: Date.now(), path: pathOf(i) };
        if (mode === "restore")
          return { ...i, trashed: undefined, path: pathOf(i) };
        const destination = mode === "move" ? path + "/" + i.name : path;
        return { ...i, path: destination, name: destination.split("/").pop()! };
      }),
    );
  }
  const limit = 36;
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((filtered.length - 1) / limit) * limit),
  );
  const rows = filtered.slice(start, start + limit);
  const heading = (i: Item) =>
    dateOf(i)
      ? new Date(dateOf(i)).toLocaleDateString(undefined, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : "Date unknown";
  const groupHeading = (i: Item) =>
    groupBy === "Folder" ? folderOf(i) || "Top level" : heading(i);
  const exports = chosen.length ? chosen : filtered;
  return (
    <div className="browse">
      <div className="gallerybar">
        <h2>
          {trash ? "Trash" : photos ? "Gallery" : "Saved originals"} ·{" "}
          {filtered.length}
        </h2>
        {library && (
          <label>
            Group by{" "}
            <select
              aria-label="Group by"
              value={groupBy}
              onChange={(e) => {
                group(e.target.value);
                move(0);
              }}
            >
              <option>Date</option>
              <option>Folder</option>
            </select>
          </label>
        )}
        <button disabled={busy} onClick={() => act(refresh)}>
          Rescan storage
        </button>
        <button onClick={() => toggle(!grid)}>
          {grid ? "List view" : "Grid view"}
        </button>
      </div>
      {trash ? (
        <p>
          Keep for{" "}
          <input
            aria-label="Retention days"
            type="number"
            min="1"
            max="3650"
            value={days}
            onChange={(e) => {
              const d = Math.min(3650, Math.max(1, +e.target.value));
              retain(d);
              localStorage.setItem(key, String(d));
            }}
          />{" "}
          days. Expired entries stay until confirmed deletion.
        </p>
      ) : (
        <button aria-pressed={history} onClick={() => versions(!history)}>
          {history ? "Show latest" : "Show versions"}
        </button>
      )}
      <div className="tools">
        <input
          type="search"
          aria-label="Search files, folders or tags"
          placeholder="Search files, folders or tags"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Type"
          value={filter}
          onChange={(e) => type(e.target.value)}
        >
          {groups
            .filter((g) => !photos || !["Audio", "Documents"].includes(g))
            .map((g) => (
              <option key={g}>{g}</option>
            ))}
        </select>
        <input
          type="date"
          aria-label="Date"
          value={date}
          onChange={(e) => when(e.target.value)}
        />
        <select
          aria-label="Sort"
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          {["Newest", "Oldest", "Name", "Size"].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          value={folder}
          aria-label="Folder tree"
          onChange={(e) => enter(e.target.value)}
        >
          <option value="">All folders</option>
          {dirs.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </div>
      <div className="tools">
        <button onClick={() => enter("")}>All files</button>
        {folder
          .split("/")
          .filter(Boolean)
          .map((seg, n, a) => (
            <button
              key={n}
              onClick={() => enter(a.slice(0, n + 1).join("/") + "/")}
            >
              › {seg}
            </button>
          ))}
      </div>
      <div className="tools">
        <button
          onClick={() => mark(chosen.length ? [] : rows.map((i) => i.id))}
        >
          {chosen.length
            ? "Clear selection (" + chosen.length + ")"
            : "Select page"}
        </button>
        {chosen.length > 0 && (
          <>
            <button
              disabled={busy}
              onClick={() => change(chosen, trash ? "restore" : "trash")}
            >
              {trash ? "Restore selected" : "Move to trash"}
            </button>
            {!trash && (
              <button disabled={busy} onClick={() => change(chosen, "move")}>
                Move selected
              </button>
            )}
          </>
        )}
        {p.deletePhotos && (
          <button
            className="danger"
            disabled={
              busy ||
              !chosen.length ||
              chosen.length > 50 ||
              !chosen.every(canDelete)
            }
            onClick={() => remove(chosen.map((i) => i.remote!))}
          >
            Delete selected photos ({chosen.length})
          </button>
        )}
      </div>
      <div className="tools">
        <button
          disabled={busy || !exports.length}
          onClick={() => act(() => restore(p, exports, false, policy, say))}
        >
          {chosen.length ? "Export selected ZIP" : "Export filtered ZIP"}
        </button>
        {typeof window !== "undefined" && "showDirectoryPicker" in window && (
          <>
            <select
              aria-label="Existing files"
              value={policy}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="rename">Rename conflicts</option>
              <option value="skip">Skip existing</option>
              <option value="overwrite">Overwrite existing</option>
            </select>
            <button
              disabled={busy || !exports.length}
              onClick={() => act(() => restore(p, exports, true, policy, say))}
            >
              Restore to folder
            </button>
          </>
        )}
      </div>
      <p role="status">{message}</p>
      <div className={grid ? "gallery" : "gallery rows"}>
        {rows.map((i, n) => (
          <div className="cell" key={i.id}>
            {library &&
              (!n || groupHeading(i) !== groupHeading(rows[n - 1])) && (
                <h3>{groupHeading(i)}</h3>
              )}
            <Tile
              provider={p}
              item={i}
              onView={() => update(i, { viewed: Date.now() })}
            >
              <input
                type="checkbox"
                aria-label={"Select " + i.name}
                checked={selected.includes(i.id)}
                onChange={(e) =>
                  mark(
                    e.target.checked
                      ? [...selected, i.id]
                      : selected.filter((x) => x !== i.id),
                  )
                }
              />
              <button
                disabled={busy}
                onClick={() => {
                  update(i, { viewed: Date.now() });
                  download(i);
                }}
              >
                Download
              </button>
              <button
                aria-label="Favorite"
                onClick={() => update(i, { fav: !meta[i.id]?.fav })}
              >
                {meta[i.id]?.fav ? "★" : "☆"}
              </button>
              {canDelete(i) && (
                <button
                  disabled={busy}
                  className="danger"
                  onClick={() => remove([i.remote!])}
                >
                  Delete
                </button>
              )}
              {i.preview && (
                <button disabled={busy} onClick={() => preview(i)}>
                  Remove extra preview
                </button>
              )}

              <Drawer name={i.name}>
                <p>
                  {pathOf(i)} · {i.mime} · {heading(i)} {i.offset} ·{" "}
                  {i.origin || "File picker"} ·{" "}
                  {i.verified
                    ? "Verified " + new Date(i.verified).toLocaleString()
                    : "Not verified on this browser"}
                </p>
                <p>
                  Related files ·{" "}
                  {related
                    .get(
                      (i.related || pathOf(i))
                        .replace(/\.[^.]+$/, "")
                        .toLowerCase(),
                    )
                    ?.filter((n) => n !== i.name)
                    .join(", ") || "None"}
                </p>
                <button
                  onClick={() => {
                    const tags = prompt("Private tags", meta[i.id]?.tags);
                    if (tags !== null) update(i, { tags });
                  }}
                >
                  Tags {meta[i.id]?.tags}
                </button>
                {!trash && (
                  <button disabled={busy} onClick={() => change([i], "rename")}>
                    Rename
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => change([i], trash ? "restore" : "trash")}
                >
                  {trash ? "Restore" : "Move to trash"}
                </button>
              </Drawer>
              {i.trashed && (
                <span>
                  {Math.max(
                    0,
                    days - Math.floor((Date.now() - i.trashed) / 86400000),
                  )}{" "}
                  days left
                </span>
              )}
            </Tile>
          </div>
        ))}
      </div>
      {!filtered.length && (
        <p role="status">
          {!items.length
            ? "Your library is empty. Add files in Transfers."
            : "No matching files."}
        </p>
      )}
      {filtered.length > limit && (
        <div className="tools">
          <button disabled={!start} onClick={() => move(start - limit)}>
            Previous
          </button>
          {start + 1}–{start + rows.length} of {filtered.length}
          <button
            disabled={start + limit >= filtered.length}
            onClick={() => move(start + limit)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
