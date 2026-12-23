import { useEffect, useState } from "react";
import { forget, pathOf } from "./engine";
import type { Provider, Item } from "./storage";
import { type Audit, type Finding, trail, scanHealth, repair } from "./health";
import { saveFile } from "./sharing";
import { fmt } from "./queue";
export default function Maintenance({
  p,
  items,
  settings,
  busy,
  lock,
  refresh,
  parallel,
  workers,
}: {
  p: Provider;
  items: Item[];
  settings: boolean;
  busy: boolean;
  lock: (b: boolean) => void;
  refresh: () => Promise<void>;
  parallel: number;
  workers: (n: number) => void;
}) {
  const [audit, history] = useState<Audit[]>([]),
    [issues, report] = useState<Finding[]>([]),
    [msg, say] = useState(""),
    [due, setDue] = useState(false),
    [remind, toggle] = useState(true);
  const key = p.key + "/private";
  const [speed, pace] = useState(0),
    [days, retain] = useState(30);
  function update() {
    void trail(p)
      .then((rows) => {
        history(rows);
        const last = rows.find((a) => a.action === "Scan");
        const needed = !last || Date.now() - last.at > 604800000;
        setDue(needed);
        if (
          needed &&
          document.visibilityState === "visible" &&
          localStorage.getItem("vw-remind") !== "no" &&
          localStorage.getItem("vw-notify") === "yes" &&
          "Notification" in window &&
          Notification.permission === "granted" &&
          Date.now() - Number(localStorage.getItem("vw-notified")) > 604800000
        ) {
          navigator.serviceWorker?.ready
            .then((r) =>
              r.showNotification("VaultWoven", {
                body: "Your weekly backup check is due.",
                tag: "backup-check",
              }),
            )
            .then(() => localStorage.setItem("vw-notified", String(Date.now())))
            .catch(() => {});
        }
      })
      .catch(() => say("Local history unavailable."));
  }
  useEffect(() => {
    pace(Number(localStorage.getItem("vw-speed")) || 0);
    retain(Number(localStorage.getItem(key)) || 30);
    toggle(localStorage.getItem("vw-remind") !== "no");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [key]);
  async function check(source?: File, row?: Item) {
    lock(true);
    try {
      if (source && row) {
        say("Checking original before repair…");
        await repair(p, row, source, say);
        await refresh();
      }
      const r = await scanHealth(p, say);
      report(r.issues);
      say(
        r.issues.length +
          " file issues · " +
          r.warnings +
          " index warnings. " +
          (r.warnings ? "Keep originals and review checkpoints." : ""),
      );
    } catch {
      say(
        source
          ? "Repair could not be verified. Choose the exact original and check storage."
          : "Scan incomplete. Check your connection.",
      );
    } finally {
      update();
      lock(false);
    }
  }
  const last = audit.find((a) => a.action === "Scan");
  if (!settings)
    return due && remind ? (
      <aside className="maintenance">
        <p className="due">
          Weekly backup check due. <a href="#Settings">Review backup health</a>
        </p>
      </aside>
    ) : null;
  const size = items.reduce((n, i) => n + i.size, 0);
  const unique = new Map(
    items.flatMap((i) => (i.parts || [i]).map((r) => [r.id, r.size] as const)),
  );
  return (
    <div className="maintenance">
      <h2>Backup health</h2>
      <p>
        {p.accountName || "Local database"} · {items.length} ordinary files and
        versions · {fmt(size)} logical ·{" "}
        {fmt([...unique.values()].reduce((a, b) => a + b, 0))} referenced
        storage
      </p>
      <p>
        {due
          ? "Weekly check due."
          : last
            ? "Last check " + new Date(last.at).toLocaleString()
            : ""}{" "}
        Scans read all ordinary backups and may use significant data.{" "}
        <a
          href={"/vault?storage=" + (p.key === "local" ? "local" : "telegram")}
        >
          Verify encrypted files inside Secure vault
        </a>
        .
      </p>
      <button disabled={busy} onClick={() => check()}>
        Check all backups
      </button>
      <p role="status">{msg}</p>
      {issues.map(({ row, reason }) => (
        <article key={row.id}>
          <span>
            {pathOf(row)} · {reason}
          </span>
          <label>
            Repair from original
            <input
              disabled={busy}
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (
                  file &&
                  confirm(
                    "Verify this original and upload matching replacement parts for " +
                      pathOf(row) +
                      "?",
                  )
                )
                  void check(file, row);
              }}
            />
          </label>
        </article>
      ))}
      <details>
        <summary>Review history</summary>
        {audit.map((a) => (
          <p key={a.at}>
            {new Date(a.at).toLocaleString()} · {a.action} · {a.checked} checked
            · {a.failed} issues
          </p>
        ))}
      </details>
      <h2>Preferences</h2>
      <p>Language · English. Use the header to switch themes.</p>
      <label>
        Parallel jobs{" "}
        <select
          disabled={busy}
          value={parallel}
          onChange={(e) => workers(+e.target.value)}
        >
          {[1, 2, 3].map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      </label>
      <label>
        Ordinary upload pacing{" "}
        <select
          disabled={busy}
          value={speed}
          onChange={(e) => {
            pace(+e.target.value);
            localStorage.setItem("vw-speed", e.target.value);
          }}
        >
          <option value="0">Unlimited</option>
          {[1, 4, 10].map((i) => (
            <option key={i} value={i}>
              {i} MiB/s
            </option>
          ))}
        </select>
      </label>
      <label>
        Trash reminder in days{" "}
        <input
          type="number"
          min={1}
          max={3650}
          value={days}
          onChange={(e) => {
            const n = Math.min(3650, Math.max(1, +e.target.value));
            retain(n);
            localStorage.setItem(key, String(n));
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={remind}
          onChange={(e) => {
            toggle(e.target.checked);
            localStorage.setItem("vw-remind", e.target.checked ? "yes" : "no");
          }}
        />{" "}
        Weekly in-app reminder
      </label>
      <button
        onClick={async () => {
          if (!("Notification" in window)) {
            say("Notifications unavailable.");
            return;
          }
          const allow = (await Notification.requestPermission()) === "granted";
          localStorage.setItem("vw-notify", allow ? "yes" : "no");
          say(
            allow
              ? "Foreground notifications enabled."
              : "Notifications blocked.",
          );
        }}
      >
        Enable device reminders
      </button>
      <button
        onClick={() => {
          localStorage.removeItem("vw-notify");
          say("Device reminders off.");
        }}
      >
        Disable device reminders
      </button>
      <h2>Privacy and diagnostics</h2>
      <p>
        Secure vault locks after five idle minutes. Open the locked vault to
        change its passphrase or use your recovery key. Review active links in{" "}
        <a href="#Shares">Manage links</a> before clearing browser data.
      </p>
      <p>
        The ordinary manifest includes paths and checksums. Diagnostics contain
        only counts and review times.
      </p>
      <button
        onClick={() => {
          if (confirm("Export unencrypted ordinary file metadata?"))
            saveFile(
              new File([JSON.stringify(items)], "VaultWoven-manifest.json"),
            );
        }}
      >
        Export manifest
      </button>
      <button
        onClick={() =>
          saveFile(
            new File(
              [JSON.stringify({ files: items.length, size, audit })],
              "VaultWoven-diagnostics.json",
            ),
          )
        }
      >
        Export diagnostics
      </button>
      <button
        disabled={busy}
        onClick={async () => {
          if (
            confirm(
              "Clear tags, favorites and recently viewed history on this browser?",
            )
          ) {
            await forget("meta", key);
            say("Private library preferences cleared.");
          }
        }}
      >
        Clear private labels and history
      </button>
    </div>
  );
}
