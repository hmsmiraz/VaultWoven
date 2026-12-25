import { useNotice } from "./feedback";
import { useState, useEffect } from "react";

const valid = (s: string) =>
  typeof s === "string" &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) &&
  s.length <= 254;

export default function GoogleSources({
  channel,
  disabled,
  select,
}: {
  channel: string;
  disabled: boolean;
  select: (folder: string) => void;
}) {
  const key = "vw.google.sources." + channel;
  const [accounts, set] = useState<string[]>([]);
  const [current, choose] = useState("");
  const [email, input] = useState("");
  const [, warn] = useNotice(true);
  const [, confirmSave] = useNotice();
  useEffect(() => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(list)) set(list.filter(valid));
    } catch {
      warn("Saved accounts unavailable. You can still import files.");
    }
  }, [key]);
  function save(next: string[], value: string) {
    set(next);
    choose(value);
    input("");
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn("");
      confirmSave("Google account shortcuts updated.");
    } catch {
      warn("Browser storage unavailable. Changes apply to this session only.");
    }
  }
  useEffect(() => {
    let active = true;
    select("");
    if (current)
      void crypto.subtle
        .digest("SHA-256", new TextEncoder().encode(channel + "|" + current))
        .then((hash) => {
          if (active)
            select(
              "Account-" +
                Array.from(new Uint8Array(hash, 0, 6), (b) =>
                  b.toString(16).padStart(2, "0"),
                ).join(""),
            );
        });
    return () => {
      active = false;
    };
  }, [channel, current, select]);
  return (
    <div className="googleSources">
      <a
        href="https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Ftakeout.google.com%2F"
        target="_blank"
        rel="noreferrer"
      >
        Choose or add a Google account
      </a>
      <details>
        <summary>Save account shortcuts ({accounts.length})</summary>
        <p>
          Emails stay on this device until removed and are sent to Google when
          opening an export. These shortcuts don’t grant access. Check the
          account in Google before exporting.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = email.trim().toLowerCase();
            if (!valid(value)) {
              warn("Enter a valid email address.");
              return;
            }
            save([...new Set([...accounts, value])], value);
          }}
        >
          <input
            type="email"
            required
            maxLength={254}
            aria-label="Google account email"
            placeholder="name@gmail.com"
            value={email}
            disabled={disabled}
            onChange={(e) => input(e.target.value)}
          />
          <button disabled={disabled}>Save shortcut</button>
        </form>
      </details>

      {!!accounts.length && (
        <>
          <select
            aria-label="Google account"
            disabled={disabled}
            value={current}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">No account folder</option>
            {accounts.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          {current && (
            <>
              <a
                href={
                  "https://takeout.google.com/?authuser=" +
                  encodeURIComponent(current)
                }
                target="_blank"
                rel="noreferrer"
              >
                Open Takeout for this account
              </a>
              <button
                disabled={disabled}
                onClick={() =>
                  save(
                    accounts.filter((a) => a !== current),
                    "",
                  )
                }
              >
                Remove shortcut
              </button>
              <p>
                Selected Google imports go into a separate numbered folder.
                Confirm the files belong to this account.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
