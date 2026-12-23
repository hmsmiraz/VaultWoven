"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CloudOff, Download, X, Info } from "lucide-react";
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}
export function Install() {
  const [prompt, offer] = useState<InstallEvent>();
  const [offline, set] = useState(false);
  useEffect(() => {
    const update = () => set(!navigator.onLine);
    function ready(e: Event) {
      e.preventDefault();
      offer(e as InstallEvent);
    }
    const installed = () => offer(undefined);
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
      {prompt && (
        <button
          onClick={async () => {
            offer(undefined);
            await prompt.prompt();
          }}
        >
          <Download size={16} /> Install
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
