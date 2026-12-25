"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CloudOff, Download, X, Info } from "lucide-react";
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}
export function Install() {
  const [prompt, offer] = useState<InstallEvent>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [feedback, notify] = useState("");
  async function install() {
    dialog.current?.close();
    if (!prompt) return;
    offer(undefined);
    try {
      await prompt.prompt();
    } catch {
      notify("Install from your browser menu or refresh and try again.");
    }
  }
  const [offline, set] = useState(false);
  useEffect(() => {
    const update = () => set(!navigator.onLine);
    function ready(e: Event) {
      e.preventDefault();
      offer(e as InstallEvent);
    }
    const installed = () => {
      dialog.current?.close();
      offer(undefined);
      notify("");
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return (
    <>
      {offline && (
        <div role="status" className="offline">
          <CloudOff size={18} />
          Offline. Keep this tab open and reconnect to resume queued transfers.
        </div>
      )}
      <dialog
        className="install-choice"
        ref={dialog}
        aria-labelledby="install-title"
      >
        <h2 id="install-title">Install VaultWoven</h2>
        <p>
          This is the local version. It only works while your local server is
          running.
        </p>
        <a
          href="https://vaultwoven.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open the live app
        </a>
        <p>
          Choose Install there to use VaultWoven without running localhost. Sign
          in there with the same Telegram account.
        </p>
        <button onClick={() => void install()}>Install local copy</button>{" "}
        <button onClick={() => dialog.current?.close()}>Cancel</button>
      </dialog>
      {feedback && <p role="status">{feedback}</p>}
      {prompt && (
        <button
          aria-label="Install"
          className="installApp"
          onClick={() => {
            if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname))
              dialog.current?.showModal();
            else void install();
          }}
        >
          <Download size={16} /> <span>Install</span>
        </button>
      )}
    </>
  );
}
export function Drawer({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
        <Info size={15} /> Details
      </button>
      <dialog
        className="drawer"
        aria-label={"File details for " + name}
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close();
        }}
      >
        <div>
          <button
            aria-label="Close details"
            onClick={() => ref.current?.close()}
          >
            <X size={20} />
          </button>
          <small>FILE DETAILS</small>
          <h2>{name}</h2>
          {children}
        </div>
      </dialog>
    </>
  );
}
