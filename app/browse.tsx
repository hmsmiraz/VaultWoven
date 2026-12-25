import { useNotice } from "./feedback";
import {
  Search,
  SlidersHorizontal,
  ArrowDownWideNarrow,
  SquareCheckBig,
  LayoutGrid,
  List,
  Ellipsis,
  Plus,
  RefreshCw,
  X,
  Download,
  Trash2,
  Images,
  FolderOpen,
} from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { Drawer } from "./shell";
import Tile from "./gallery";
import { edit, latest, pathOf, dateOf, get, put } from "./engine";
import { clean, restore } from "./restore";

import type { Provider, Item } from "./storage";
type Props = {
  p: Provider;
  items: Item[];
  page: string;
  busy: boolean;
  lock: (v: boolean) => void;
  refresh: () => Promise<void | boolean>;
  download: (i: Item) => void;
  remove: (ids: number[]) => void;
  add?: () => void;
  saveZip?: (data: Blob) => Promise<void>;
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
export { Overview } from "./overview";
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
  add,
  saveZip,
}: Props) {
  const [panel, show] = useState(""),
    [selecting, select] = useState(false);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") show("");
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as Element)?.closest("input,select,textarea,dialog")
      ) {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>(".gallerySearch input")
          ?.focus();
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);
  const [query, search] = useState(""),
    [filter, type] = useState("All"),
    [order, sort] = useState("Newest"),
    [folder, enter] = useState(""),
    [date, when] = useState("");
  const [selected, mark] = useState<string[]>([]),
    [offset, move] = useState(0),
    [history, versions] = useState(false),
    [grid, toggle] = useState(true);
  const [policy, choose] = useState("rename"),
    [, say] = useNotice(),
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
    void put("meta", key, next)
      .then(() => {
        if (data.fav !== undefined)
          say(data.fav ? "Added to Favorites." : "Removed from Favorites.");
      })
      .catch(() => say("Could not save preferences on this device."));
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
          if (page === "Favorites" && !meta[i.id]?.fav) return false;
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
            : order === "Reverse"
              ? b.name.localeCompare(a.name)
              : order === "Name"
                ? a.name.localeCompare(b.name)
                : order === "Size"
                  ? b.size - a.size
                  : order === "Oldest"
                    ? dateOf(a) - dateOf(b)
                    : dateOf(b) - dateOf(a),
        ),
    [base, query, folder, date, order, filter, meta, photos, page],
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
    !trash &&
    !!p.deletePhotos &&
    i.id === (i.objectId || i.id) &&
    !!i.remote &&
    (!!saveZip || i.mime?.startsWith("image/")) &&
    !i.parts?.some((x) => x.kind === "part") &&
    items.filter((x) => x.remote === i.remote).length === 1;
  async function act(fn?: () => Promise<void>) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await fn?.();
      mark([]);
      if ((await refresh()) === false) return;
      say((s) => (!s ? "Library updated." : s));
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
      <div className="galleryHead">
        <div>
          <h1>{page}</h1>
          <span>
            {trash ? "Trash" : photos ? "Gallery" : "Saved originals"} ·{" "}
            {filtered.length}
          </span>
        </div>
        <button
          aria-label="Rescan storage"
          title="Rescan storage"
          disabled={busy}
          onClick={() => act()}
        >
          <RefreshCw />
          <span>Rescan storage</span>
        </button>
        {!trash && (
          <button
            className="violetAction"
            disabled={busy}
            onClick={
              add ||
              (() => {
                location.hash = "Transfers";
              })
            }
          >
            <Plus />
            {photos ? "Add photos" : "Add files"}
          </button>
        )}
      </div>
      <div className="galleryTools">
        <div className="gallerySearch">
          <Search />
          <input
            type="search"
            aria-label="Search files, folders or tags"
            placeholder={
              photos
                ? "Search photos, folders or tags"
                : "Search files, folders or tags"
            }
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query ? (
            <button aria-label="Clear search" onClick={() => search("")}>
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <button
          aria-label="Filters"
          aria-expanded={panel === "filters"}
          onClick={() => show(panel === "filters" ? "" : "filters")}
        >
          <SlidersHorizontal />
          <span>Filters</span>
          {[folder, date, filter !== "All", history].filter(Boolean).length ||
            ""}
        </button>
        <label className="gallerySort" title={"Sort by " + order}>
          <ArrowDownWideNarrow />
          <select
            aria-label="Sort"
            value={order}
            onChange={(e) => sort(e.target.value)}
          >
            {Object.entries({
              Newest: "Newest first",
              Oldest: "Oldest first",
              Name: "Name A-Z",
              Reverse: "Name Z-A",
              Size: "Largest first",
            }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button
          className="selectionToggle"
          aria-label={selecting ? "Cancel selection" : "Select"}
          disabled={!filtered.length && !selecting}
          aria-pressed={selecting}
          onClick={() => {
            show("");
            select(!selecting);
            mark([]);
          }}
        >
          {selecting ? <X /> : <SquareCheckBig />}
          <span>{selecting ? "Cancel" : "Select"}</span>
        </button>
        <div className="viewSwitch">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              aria-label={v ? "Grid view" : "List view"}
              aria-pressed={grid === v}
              onClick={() => toggle(v)}
            >
              {v ? <LayoutGrid /> : <List />}
            </button>
          ))}
        </div>
        <button
          aria-label="More actions"
          aria-expanded={panel === "more"}
          onClick={() => show(panel === "more" ? "" : "more")}
        >
          <Ellipsis />
        </button>
      </div>
      {panel === "filters" && (
        <div className="actionPanel">
          <label>
            Type{" "}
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
          </label>
          <label>
            Date
            <input
              type="date"
              aria-label="Date"
              value={date}
              onChange={(e) => when(e.target.value)}
            />
          </label>
          <label>
            Folder{" "}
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
          </label>{" "}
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
          <button
            onClick={() => {
              type("All");
              when("");
              enter("");
              versions(false);
            }}
          >
            Clear filters
          </button>
          <button className="violetAction" onClick={() => show("")}>
            Done
          </button>
        </div>
      )}
      {panel === "more" && (
        <div className="actionPanel">
          <button
            disabled={!rows.length}
            onClick={() => {
              select(true);
              mark(rows.map((i) => i.id));
              show("");
            }}
          >
            Select page
          </button>
          {trash ? (
            <>
              {" "}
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
            </>
          ) : (
            <button aria-pressed={history} onClick={() => versions(!history)}>
              {history ? "Show latest" : "Show versions"}
            </button>
          )}
          <button
            disabled={busy || !exports.length}
            onClick={() =>
              act(() => restore(p, exports, false, policy, say, saveZip))
            }
          >
            {chosen.length ? "Export selected ZIP" : "Export filtered ZIP"}
          </button>
          {!saveZip &&
            typeof window !== "undefined" &&
            "showDirectoryPicker" in window && (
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
                  onClick={() =>
                    act(() => restore(p, exports, true, policy, say))
                  }
                >
                  Restore to folder
                </button>
              </>
            )}
        </div>
      )}
      {(folder || date || filter !== "All" || history) && (
        <div className="chips">
          {folder && (
            <button onClick={() => enter("")}>
              {folder}
              <X />
            </button>
          )}
          {date && (
            <button onClick={() => when("")}>
              {date}
              <X />
            </button>
          )}
          {filter !== "All" && (
            <button onClick={() => type("All")}>
              {filter}
              <X />
            </button>
          )}
          {history && (
            <button onClick={() => versions(false)}>
              All versions
              <X />
            </button>
          )}
        </div>
      )}
      {selecting && (
        <div className="actionPanel">
          <strong>{chosen.length} selected</strong>
          <button
            disabled={!rows.length}
            onClick={() => mark(chosen.length ? [] : rows.map((i) => i.id))}
          >
            {chosen.length ? "Deselect all" : "Select page"}
          </button>{" "}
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
          {!trash && p.deletePhotos && (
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
              Delete selected {saveZip && library ? "files" : "photos"} (
              {chosen.length})
            </button>
          )}
          {chosen.length > 0 && panel !== "more" && (
            <button
              disabled={busy}
              onClick={() =>
                act(() => restore(p, exports, false, policy, say, saveZip))
              }
            >
              <Download />
              Export selected ZIP
            </button>
          )}
        </div>
      )}

      <div className={grid ? "gallery" : "gallery rows"}>
        {rows.map((i, n) => (
          <div className="cell" key={i.id}>
            {library &&
              (!n || groupHeading(i) !== groupHeading(rows[n - 1])) && (
                <h3>{groupHeading(i)}</h3>
              )}
            <Tile
              collection={filtered}
              provider={p}
              item={i}
              onView={(viewed) => update(viewed, { viewed: Date.now() })}
            >
              {selecting && (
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
              )}
              <button
                aria-label="Download"
                title="Download"
                disabled={busy}
                onClick={() => {
                  update(i, { viewed: Date.now() });
                  download(i);
                }}
              >
                <Download size={17} />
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
                  aria-label="Delete"
                  title="Delete"
                  className="danger"
                  onClick={() => remove([i.remote!])}
                >
                  <Trash2 size={17} />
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
        <div className="galleryEmpty" role="status">
          {photos ? <Images /> : <FolderOpen />}
          <h2>
            {trash && !base.length
              ? "Trash is empty"
              : !items.length
                ? "Your library is empty"
                : "No matching files."}
          </h2>
          {query || filter !== "All" || folder || date ? (
            <button
              onClick={() => {
                search("");
                type("All");
                when("");
                enter("");
              }}
            >
              Clear search and filters
            </button>
          ) : (
            !trash && (
              <p>
                Use {photos ? "Add photos" : "Add files"} to start a backup in{" "}
                {add ? "your private channel" : "Transfers"}.
              </p>
            )
          )}
        </div>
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
