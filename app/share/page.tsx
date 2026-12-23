"use client";
import { useEffect, useState } from "react";
import { status, receive, saveFile, type Info } from "../sharing";
export default function Recipient() {
  const [info, set] = useState<Info>({ state: "checking" }),
    [message, say] = useState(""),
    [files, show] = useState<File[]>([]),
    [busy, lock] = useState(false);
  const [link, init] = useState({ id: "", fragment: "" });
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id") || "",
      fragment = location.hash.slice(1);
    init({ id, fragment });
    if (!id || !fragment) {
      set({ state: "invalid" });
      return;
    }
    status(id)
      .then(set)
      .catch(() => set({ state: "unavailable" }));
  }, []);
  return (
    <div>
      <main className="sharing">
        <small>VAULTWOVEN · PRIVATE TRANSFER</small>
        <h1>Shared files</h1>
        <section>
          <b>
            {files.length
              ? "Ready to save"
              : info.state === "valid"
                ? "Encrypted link"
                : info.state === "limited"
                  ? "Download limit reached"
                  : "Link " + info.state}
          </b>
          {info.state === "valid" && !files.length && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const field = e.currentTarget.querySelector("input");
                const pass = field?.value || "";
                if (field) field.value = "";
                lock(true);
                say("Checking link…");
                try {
                  show(await receive(link.id, link.fragment, pass, say));
                  say(
                    "Decrypted locally. Only open files from trusted senders.",
                  );
                } catch (err) {
                  say(
                    err instanceof Error &&
                      /^(Incorrect|Download )/.test(err.message)
                      ? err.message
                      : "Could not verify this copy. Check the link and connection.",
                  );
                  if (
                    err instanceof Error &&
                    err.message.startsWith("Download ")
                  )
                    await status(link.id)
                      .then(set)
                      .catch(() => {});
                } finally {
                  lock(false);
                }
              }}
            >
              <p>
                {info.size?.toLocaleString()} encrypted bytes · Expires{" "}
                {new Date(info.expires!).toLocaleString()}
              </p>
              <p>
                No Telegram account required. Opening uses one download
                authorization, even if you do not save the files.
              </p>
              {link.fragment.includes(".") && (
                <input
                  disabled={busy}
                  aria-label="Share password"
                  placeholder="Share password"
                  type="password"
                  required
                />
              )}{" "}
              <button disabled={busy}>Open files</button>
            </form>
          )}
          <p role="status">{message}</p>
        </section>
        {files.map((f, i) => (
          <article key={i}>
            <span>
              {f.name} · {f.size.toLocaleString()} bytes
            </span>
            <button onClick={() => saveFile(f)}>Download</button>
          </article>
        ))}
      </main>
    </div>
  );
}
