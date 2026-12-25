import { useNotice } from "./feedback";
import { useEffect, useRef, useState } from "react";
import {
  all,
  forget,
  put,
  uuid,
  processTask,
  type Control,
  type Task,
} from "./engine";
import type { Provider } from "./storage";
type Folder = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemHandle>;
  queryPermission(): Promise<string>;
  requestPermission(): Promise<string>;
};
type Source = {
  id: string;
  name: string;
  handle: Folder;
  state: string;
  last?: number;
};
type Entry = {
  captured?: number;
  related?: string;
  file: File;
  path: string;
  handle?: FileSystemFileHandle;
};
export const fmt = (n: number) =>
  n >= 1048576
    ? (n / 1048576).toFixed(1) + " MiB"
    : n >= 1024
      ? (n / 1024).toFixed(1) + " KiB"
      : n + " B";
export function useQueue(
  p: Provider | undefined,
  refresh: () => Promise<void>,
  network?: () => Promise<string>,
) {
  const [jobs, set] = useState<Task[]>([]),
    [sources, show] = useState<Source[]>([]),
    [message, say] = useNotice(),
    [running, run] = useState(false),
    [parallel, workers] = useState(1);
  const queueStop = useRef(false);
  const controls = useRef(new Map<string, Control>()),
    active = useRef(false),
    version = useRef(0);
  const report = (j: Task) =>
    set((prev) => [j, ...prev.filter((x) => x.id !== j.id)]);
  async function submit(entries: Entry[], origin: string, skip = false) {
    if (!p) return;
    const previous = await all<Task>("queue", p.key);
    const byPath = new Map(
      previous.sort((a, b) => a.created - b.created).map((j) => [j.path, j]),
    );
    const staged: Task[] = [];
    for (const { file, path, handle, captured, related } of entries) {
      const old = byPath.get(path);
      const same =
        old && old.size === file.size && old.modified === file.lastModified;
      if (
        skip &&
        same &&
        [
          "Complete",
          "Paused",
          "Cancelled",
          "Retrying",
          "Uploading",
          "Verifying",
          "Hashing",
          "Queued",
        ].includes(old.state)
      )
        continue;
      const j: Task =
        same && !["Complete", "Cancelled"].includes(old.state)
          ? { ...old, state: "Queued", handle }
          : {
              id: uuid(),
              path,
              handle,
              state: "Queued",
              origin,
              size: file.size,
              modified: file.lastModified,
              created: Date.now(),
              done: 0,
            };
      if (captured) j.captured = captured;
      if (related) j.related = related;
      const key = p.key + "/" + j.id;
      if (!handle) await put("files", key, file);
      await put("queue", key, j);
      staged.push(j);
    }
    const ids = new Set(staged.map((j) => j.id));
    set((old) => [...staged, ...old.filter((i) => !ids.has(i.id))]);
    return staged;
  }
  async function pump(todo: Task[], silent = false) {
    if (!p || active.current || !todo.length) return;
    const epoch = version.current;
    queueStop.current = false;
    active.current = true;
    run(true);
    try {
      await navigator.locks.request(
        "vw-leader-" + p.key,
        { ifAvailable: true },
        async (leader) => {
          if (!leader) {
            say("Another tab is uploading. Resume here once it finishes.");
            return;
          }
          const tasks = [...todo];
          async function worker() {
            while (
              tasks.length &&
              !queueStop.current &&
              version.current === epoch
            ) {
              const job = tasks.shift()!;
              const flag: Control = {};
              controls.current.set(job.id, flag);
              try {
                while (!flag.stop && job.retryAt && Date.now() < job.retryAt)
                  await new Promise((r) => setTimeout(r, 300));
                for (let attempt = 0; attempt < 4; attempt++) {
                  try {
                    if (network && (await network())) break;
                    const destination: Provider = network
                      ? {
                          ...p!,
                          async save(file, item) {
                            if (await network())
                              throw Error("Uploads suspended");
                            return p!.save(file, item);
                          },
                        }
                      : p!;
                    await processTask(destination, job, flag, (j) => {
                      if (version.current === epoch) report(j);
                    });
                    break;
                  } catch (e) {
                    const text = String(e);
                    const wait = Number(
                      text.match(/FLOOD_WAIT_?(\d+)/i)?.[1] ||
                        (e as { seconds?: number }).seconds ||
                        0,
                    );
                    if (
                      (!wait &&
                        !/timeout|network|fetch|offline|temporar|\b5\d\d\b|429/i.test(
                          text,
                        )) ||
                      attempt === 3
                    )
                      break;
                    job.retryAt =
                      Date.now() +
                      Math.max(wait * 1000, 1000 * 2 ** attempt) +
                      Math.random() * 800;
                    job.state = "Retrying";
                    report({ ...job });
                    await put("queue", p!.key + "/" + job.id, job);
                    while (!flag.stop && Date.now() < job.retryAt)
                      await new Promise((r) => setTimeout(r, 300));
                  }
                }
              } finally {
                controls.current.delete(job.id);
              }
            }
          }
          await Promise.all(Array.from({ length: parallel }, worker));
          if (queueStop.current)
            for (const job of tasks) await stop(job, "Paused");
          if (epoch === version.current) {
            await refresh();
            if (!silent) {
              const completed = todo.filter(
                (j) => j.state === "Complete",
              ).length;
              say(
                completed === todo.length
                  ? "Backup complete. " + completed + " verified."
                  : completed +
                      " of " +
                      todo.length +
                      " verified. Check Transfers for remaining files.",
              );
            }
          }
        },
      );
    } catch {
      say("Transfer stopped. Check browser storage and network access.");
    } finally {
      active.current = false;
      run(false);
    }
  }
  async function scan(s: Source, explicit = false) {
    if (!p) return;
    const key = p.key + "/" + s.id;
    const source = { ...s };
    const save = async () => {
      await put("sources", key, source);
      show((prev) => [source, ...prev.filter((x) => x.id !== s.id)]);
    };
    try {
      const permission = await (explicit
        ? s.handle.requestPermission()
        : s.handle.queryPermission());
      if (permission !== "granted") {
        source.state = "Permission needed";
        await save();
        return;
      }
      source.state = "Scanning";
      await save();
      const entries: Entry[] = [];
      async function walk(dir: Folder, prefix: string) {
        for await (const child of dir.values()) {
          const path = prefix + "/" + child.name;
          if (child.kind === "directory") await walk(child as Folder, path);
          else {
            const handle = child as FileSystemFileHandle;
            entries.push({ path, handle, file: await handle.getFile() });
          }
        }
      }
      await walk(s.handle, s.name);
      const tasks = await submit(entries, s.id, true);
      source.state = "Ready";
      source.last = Date.now();
      await save();
      say((tasks?.length || 0) + " changed files queued from " + s.name);
      return tasks;
    } catch (e) {
      source.state =
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Permission needed"
          : "Source missing";
      await save();
    }
  }
  useEffect(() => {
    workers(Number(localStorage.getItem("vw-workers")) || 1);
    const epoch = ++version.current;
    set([]);
    show([]);
    say("");
    if (!p) return;
    async function load() {
      const folders = await all<Source>("sources", p!.key);
      if (epoch !== version.current) return;
      show(folders);
      if (!active.current)
        for (const s of folders) {
          if (epoch !== version.current) return;
          await scan(s);
        }
      if (epoch !== version.current) return;
      const tasks = await all<Task>("queue", p!.key);
      set(tasks);
      await pump(
        tasks.filter((j) =>
          ["Queued", "Hashing", "Uploading", "Verifying", "Retrying"].includes(
            j.state,
          ),
        ),
      );
    }
    const start = () =>
      void load().catch(() =>
        say("Unable to open stored sources. Check browser permissions."),
      );
    start();
    window.addEventListener("online", start);
    return () => {
      version.current++;
      window.removeEventListener("online", start);
      controls.current.forEach((c) => (c.stop = "Paused"));
    };
  }, [p]);
  async function add(files: File[], origin = "File picker", folder = "") {
    if (!p || !files.length || active.current) return;
    try {
      const tasks = await submit(
        files.map((file) => ({
          file,
          path: folder + (file.webkitRelativePath || file.name),
        })),
        origin,
      );
      say("Queued " + files.length + " files. Open Transfers for progress.");
      await pump(tasks || []);
      return tasks?.[0];
    } catch {
      say("Unable to stage this selection. Check available browser storage.");
    }
  }
  async function folder() {
    if (!p) return;
    try {
      const h = (await (window as any).showDirectoryPicker({
        mode: "read",
      })) as Folder;
      if (
        !confirm(
          "Back up " +
            h.name +
            " and scan it whenever VaultWoven opens with access?",
        )
      )
        return;
      const same = await Promise.all(
        sources.map((s) => s.handle.isSameEntry(h)),
      );
      const found = sources[same.indexOf(true)];
      const name = sources.some((s) => s.name === h.name)
        ? h.name + "-" + uuid().slice(0, 5)
        : h.name;
      await pump(
        (await scan(
          found || { id: uuid(), name, handle: h, state: "Scanning" },
          true,
        )) || [],
      );
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        say("Folder access unavailable. Use Browse files.");
    }
  }
  async function stop(j: Task, state: string) {
    if (!p) return;
    const flag = controls.current.get(j.id);
    if (flag) {
      flag.stop = state;
      return;
    }
    const v = { ...j, state };
    await put("queue", p.key + "/" + j.id, v);
    report(v);
    if (state === "Cancelled") await forget("files", p.key + "/" + j.id);
  }
  async function importFile(
    file: File,
    path: string,
    origin: string,
    captured?: number,
    related?: string,
  ) {
    if (!p || active.current) throw Error("Busy");
    const tasks = await submit([{ file, path, captured, related }], origin);
    if (!tasks?.length) throw Error("Storage full");
    await pump(tasks, true);
    if (tasks[0].state !== "Complete") throw Error("Transfer interrupted");
    return tasks[0].reused || false;
  }
  const pending = jobs.filter(
    (j) => !["Complete", "Cancelled"].includes(j.state),
  );
  const total = jobs.reduce((n, j) => n + j.size, 0);
  const done = jobs.reduce((n, j) => n + j.done, 0);
  const overview = (
    <div className="metrics">
      <p>
        Pending {pending.length} · Failed{" "}
        {jobs.filter((j) => j.state === "Failed").length}
      </p>
      {sources.map((s) => (
        <p key={s.id}>
          {s.name} · {s.state} ·{" "}
          {s.last ? new Date(s.last).toLocaleString() : "No successful scan"}
        </p>
      ))}
    </div>
  );
  const tools = (
    <div className="tools">
      <p className="capabilities">
        Keep VaultWoven open during transfers. Reopen Transfers to resume
        pending jobs.{" "}
        {typeof window !== "undefined" && "showDirectoryPicker" in window
          ? "Folder access may need permission again."
          : "Use the file picker if folder access is unavailable."}
      </p>
      <button
        disabled={running}
        onClick={() =>
          "showDirectoryPicker" in window
            ? folder()
            : document.getElementById("folders")?.click()
        }
      >
        Add folder
      </button>
      <input
        hidden
        id="folders"
        type="file"
        multiple
        {...{ webkitdirectory: "" }}
        onChange={(e) => {
          void add(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />

      <p>
        Keep this tab open. Folder scans run on open and reconnect with read
        permission. Closing the tab stops syncing.
      </p>
      {sources.map((s) => (
        <article key={s.id}>
          {s.name} · {s.state}
          <button
            disabled={running}
            onClick={async () => pump((await scan(s, true)) || [])}
          >
            Sync now
          </button>
          <button
            disabled={running}
            onClick={async () => {
              for (const j of jobs.filter((j) => j.origin === s.id)) {
                const key = p!.key + "/" + j.id;
                const next = {
                  ...j,
                  handle: undefined,
                  state: j.complete ? "Complete" : "Cancelled",
                };
                await put("queue", key, next);
                report(next);
              }
              await forget("sources", p!.key + "/" + s.id);
              show((rows) => rows.filter((x) => x.id !== s.id));
            }}
          >
            Forget folder
          </button>
        </article>
      ))}
    </div>
  );
  async function reselect(j: Task, file?: File) {
    if (!file || !p) return;
    if (file.size !== j.size || file.name !== j.path.split("/").pop()) {
      say("Choose the original file with matching name and size.");
      return;
    }
    const k = p.key + "/" + j.id;
    await put("files", k, file);
    await pump([{ ...j, handle: undefined, modified: file.lastModified }]);
  }
  const transfers = (
    <>
      <h2>Backup queue</h2>
      {running ? (
        <button
          onClick={() => {
            queueStop.current = true;
            controls.current.forEach((c) => (c.stop = "Paused"));
          }}
        >
          Pause queue
        </button>
      ) : (
        pending.length > 0 && (
          <button onClick={() => pump(pending)}>Resume queue</button>
        )
      )}
      {overview}
      {tools}
      <div className="transferSummary">
        <div>
          {fmt(done)} / {fmt(total)}
        </div>
        <label>
          Parallel jobs
          <select
            className="vwSelect"
            disabled={running}
            aria-label="Parallel jobs"
            value={parallel}
            onChange={(e) => changeWorkers(Number(e.target.value))}
          >
            <option>1</option>
            <option>2</option>
            <option>3</option>
          </select>
        </label>
      </div>
      <progress aria-label="Transfer progress" value={done} max={total || 1} />
      {jobs.map((j) => (
        <article key={j.id}>
          <strong>{j.path}</strong>
          <span>
            {j.state} · {fmt(j.done)} / {fmt(j.size)}{" "}
            {controls.current.has(j.id) && fmt(j.rate || 0) + "/s"} {j.error}
          </span>
          {pending.includes(j) && (
            <>
              {["Source missing", "Permission needed", "Failed"].includes(
                j.state,
              ) && (
                <label>
                  Re-select file
                  <input
                    type="file"
                    disabled={running}
                    onChange={(e) => void reselect(j, e.target.files?.[0])}
                  />
                </label>
              )}
              {controls.current.has(j.id) ? (
                <button onClick={() => stop(j, "Paused")}>Pause</button>
              ) : (
                <button disabled={running} onClick={() => pump([j])}>
                  {j.state === "Paused" ? "Resume" : "Retry"}
                </button>
              )}
              <button
                disabled={running && !controls.current.has(j.id)}
                onClick={() => stop(j, "Cancelled")}
              >
                Cancel
              </button>
            </>
          )}
        </article>
      ))}
    </>
  );
  function changeWorkers(n: number) {
    workers(n);
    localStorage.setItem("vw-workers", String(n));
  }
  return {
    parallel,
    changeWorkers,
    running,
    add,
    importFile,
    tools,
    transfers,
    overview,
    message,
  };
}
