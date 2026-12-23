"use client";
import { useEffect, useState } from "react";
import { relay } from "../sharing";
export default function Status() {
  const [health, set] = useState("Checking services…");
  async function check() {
    try {
      const app = await fetch("/api/health", { cache: "no-store" });
      if (!app.ok) throw Error();
      const { relay: configured } = await app.json();
      const state =
        configured === "disabled"
          ? "disabled"
          : (await (await relay("available")).json()).state;
      set("App online · Sharing relay " + state);
    } catch {
      set("Could not reach the service. Check your connection and retry.");
    }
  }
  useEffect(() => {
    void check();
  }, []);
  return (
    <main>
      <a href="/">← VaultWoven</a>
      <h1>Service status</h1>
      <p role="status">{health}</p>
      <button onClick={check}>Check again</button>
      <p>
        This check uses no files or connected accounts. Check Telegram and
        Google access in Connections. The sharing relay accepts up to 4 MiB per
        encrypted copy and 64 MiB across active payloads. If full or
        unavailable, download directly or use your device’s share sheet.
      </p>
      <h2>Browser support</h2>
      <ul>
        <li>
          Chrome and Edge on desktop are the primary tested browsers. Folder
          access and installation depend on device permissions.
        </li>
        <li>
          Other modern browsers can try the file picker. Safari and iOS testing
          is pending. Large restores may require desktop Chrome or Edge.
        </li>
      </ul>
      <h2>When a backup stops</h2>
      <p>
        Reconnect, reopen VaultWoven in the same browser profile and check
        Transfers. Resume unfinished work or reselect the exact original when
        prompted. Scans and uploads need the tab open. Check Settings for a
        verification report before removing any originals.
      </p>
      <p>
        Private beta invites, when enabled, expire in this browser after eight
        hours. Ask your operator for a valid code. Public share recipients can
        open their links without an invite.
      </p>
      <a href="/help">Help</a> · <a href="/privacy">Privacy and deletion</a>
    </main>
  );
}
