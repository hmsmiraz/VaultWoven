import { useEffect, useState } from "react";
import { latest, pathOf, original, all, put, forget } from "./engine";
import type { Item, Provider } from "./storage";
import { fmt } from "./queue";
import {
  prepare,
  max,
  relay,
  status,
  saveFile,
  type Link,
  type Info,
} from "./sharing";

type Managed = Link & { info: Info };
const address = (l: Link) =>
  location.origin + "/share?id=" + l.id + "#" + l.fragment;
export default function Shares({ p, items }: { p: Provider; items: Item[] }) {
  const [selected, set] = useState<Item[]>([]),
    [files, stage] = useState<File[]>([]),
    [links, update] = useState<Managed[]>([]);
  const [days, expiry] = useState(7),
    [cap, limit] = useState(0),
    [pass, password] = useState(""),
    [busy, lock] = useState(false),
    [message, say] = useState(""),
    [service, availability] = useState("checking");
  const [search, filter] = useState("");
  const prefix = p.key + "/shares";
  const size = selected.reduce((n, i) => n + i.size, 0);
  const wireSize =
    size +
    32 +
    new TextEncoder().encode(
      JSON.stringify(selected.map((i) => [i.name, i.size])),
    ).length;
  const canShare = !!files.length && !!navigator.canShare?.({ files });
  async function load() {
    const saved = await all<Link>("meta", prefix);
    const list: Managed[] = [];
    for (const link of saved)
      list.push({
        ...link,
        info: await status(link.id).catch(() => ({ state: "unavailable" })),
      });
    update(list);
  }
  useEffect(() => {
    void load();
  }, [p.key]);
  useEffect(() => {
    let active = true;
    relay("available", "", "", {
      size: String(wireSize),
    })
      .then((r) => r.json())
      .then((info) => {
        if (active) availability(info.state);
      })
      .catch(() => {
        if (active) availability("unavailable");
      });
    return () => {
      active = false;
    };
  }, [size, links, selected]);
  async function run(fn: () => Promise<string>) {
    lock(true);
    say("Working…");
    try {
      say(await fn());
    } catch {
      say(
        "Could not complete this request. Check your storage or relay and retry.",
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="sharing">
      <section>
        <b>Share a copy</b>
        <p>
          Select up to 100 ordinary files. Your Telegram account stays private.
          Anyone with the link and optional password can open the copy.
        </p>
        <input
          type="search"
          placeholder="Find a file"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <div className="choices">
          {latest(items)
            .filter((i) =>
              pathOf(i).toLowerCase().includes(search.toLowerCase()),
            )
            .map((i) => (
              <label key={i.id}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selected.some((f) => f.id === i.id)}
                  onChange={(e) => {
                    stage([]);
                    say("");
                    set(
                      e.target.checked
                        ? [...selected, i]
                        : selected.filter((f) => f.id !== i.id),
                    );
                  }}
                />
                {pathOf(i)} · {fmt(i.size)}
              </label>
            ))}
        </div>
        <p>
          {selected.length} selected · {fmt(size)} ·{" "}
          {selected.map(pathOf).join(", ")}
        </p>
        <button
          disabled={
            busy ||
            !selected.length ||
            selected.length > 100 ||
            size > 128 * 1024 * 1024
          }
          onClick={() =>
            run(async () => {
              const copies: File[] = [];
              for (const i of selected)
                copies.push(
                  new File([await original(p, i)], i.name, { type: i.mime }),
                );
              stage(copies);
              return "Verified copies ready. Choose how to share.";
            })
          }
        >
          Prepare files
        </button>
        {size > 128 * 1024 * 1024 && (
          <p>Over 128 MiB. Use folder restore in Library.</p>
        )}
        {files.length > 0 && (
          <>
            <h3>Direct transfer</h3>
            {canShare ? (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await navigator.share({ files });
                    return "Sent to the system share sheet.";
                  })
                }
              >
                System share
              </button>
            ) : (
              <p>
                System sharing unavailable for this browser or selection.
                {navigator.canShare &&
                  files
                    .filter((f) => !navigator.canShare({ files: [f] }))
                    .map(
                      (f) => f.name + " (" + (f.type || "unknown format") + ")",
                    )
                    .join(", ")}{" "}
                Download instead.
              </p>
            )}
            {files.map((f, i) => (
              <button key={i} onClick={() => saveFile(f)}>
                Download {f.name}
              </button>
            ))}
            <h3>Encrypted link</h3>
            <label>
              Expires in{" "}
              <select value={days} onChange={(e) => expiry(+e.target.value)}>
                {[1, 7, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
            </label>
            <label>
              Download limit (0 for none){" "}
              <input
                type="number"
                min={0}
                max={1000}
                value={cap}
                onChange={(e) => limit(+e.target.value)}
              />
            </label>
            <input
              aria-label="Optional password"
              type="password"
              placeholder="Optional password · 12+ characters"
              value={pass}
              onChange={(e) => password(e.target.value)}
            />
            <p>
              4 MiB encrypted limit per link. The shared relay holds up to 64
              MiB across 100 payloads.{" "}
              {location.hostname === "localhost" ||
              location.hostname === "127.0.0.1"
                ? "Local test links only work on this computer."
                : ""}{" "}
              Revoking cannot recall authorized copies.
            </p>
            {wireSize > max ? (
              <p>Too large for link sharing.</p>
            ) : (
              service !== "ready" && (
                <p>Relay {service}. Direct downloads remain available.</p>
              )
            )}
            <button
              disabled={
                busy ||
                service !== "ready" ||
                wireSize > max ||
                (!!pass && pass.length < 12) ||
                !Number.isInteger(cap) ||
                cap < 0 ||
                cap > 1000
              }
              onClick={() => {
                if (
                  confirm(
                    "Encrypt and upload " +
                      files.map((f) => f.name).join(", ") +
                      " (" +
                      fmt(size) +
                      ") for " +
                      days +
                      " days?",
                  )
                )
                  void run(async () => {
                    const { link, payload, auth, ownerHash } = await prepare(
                      files,
                      pass,
                    );
                    const key = prefix + "/" + link.id;
                    await put("meta", key, link);
                    const r = await relay(
                      "create",
                      link.id,
                      auth,
                      {
                        days: String(days),
                        cap: String(cap),
                        owner: ownerHash,
                      },
                      payload,
                    );
                    if (!r.ok) {
                      await forget("meta", key);
                      availability((await r.json()).state);
                      return "Link creation failed. Use direct transfer.";
                    }
                    password("");
                    stage([]);
                    set([]);
                    await load();
                    return "Link created. Send any password separately.";
                  });
              }}
            >
              Create link
            </button>
          </>
        )}
      </section>
      <p role="status">{message}</p>
      <h2>Links on this browser</h2>
      <p>
        Keep this browser profile to manage and revoke links. Clearing site data
        removes these controls.
      </p>
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            await load();
            return "Updated.";
          })
        }
      >
        Refresh links
      </button>
      {links.map((l) => (
        <article key={l.id}>
          <span>
            <strong>{l.label || "Shared files"}</strong>
            <br />
            {l.info.state} · {l.info.reads ?? 0} downloads{" "}
            {l.info.cap ? "of " + l.info.cap : ""}{" "}
            {l.info.expires
              ? " · Expires " + new Date(l.info.expires).toLocaleString()
              : ""}
            <br />
            {l.info.size ? fmt(l.info.size) : ""} ·{" "}
            {l.fragment.includes(".") ? "Password protected" : "Link access"}
          </span>
          {["expired", "missing", "revoked"].includes(l.info.state) && (
            <button
              onClick={() =>
                run(async () => {
                  await forget("meta", prefix + "/" + l.id);
                  await load();
                  return "Removed local link record.";
                })
              }
            >
              Forget
            </button>
          )}
          {l.info.state === "valid" && (
            <button
              onClick={() =>
                navigator.clipboard.writeText(address(l)).then(
                  () => say("Link copied."),
                  () => prompt("Copy link", address(l)),
                )
              }
            >
              Copy link
            </button>
          )}
          {["valid", "limited"].includes(l.info.state) && (
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("Revoke this link and purge its encrypted copy?"))
                  void run(async () => {
                    if (!(await relay("revoke", l.id, l.owner)).ok)
                      throw Error();
                    await load();
                    return "Revoked.";
                  });
              }}
            >
              Revoke
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
