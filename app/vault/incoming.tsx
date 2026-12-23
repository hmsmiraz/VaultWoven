import { useEffect, useRef, useState } from "react";
import { hash } from "../storage";
import { add, type Session } from "./store";
export default function Incoming({
  session,
  update,
  progress,
  busy,
}: {
  session: Session;
  update: (s: Session) => void;
  progress: (s: string) => void;
  busy: (b: boolean) => void;
}) {
  const [pending, set] = useState(false);
  const port = useRef<MessagePort | null>(null);
  useEffect(() => {
    const nonce = new URLSearchParams(location.search).get("import");
    if (!nonce || !window.opener) return;
    function receive(e: MessageEvent) {
      if (
        e.origin !== location.origin ||
        e.source !== window.opener ||
        e.data?.nonce !== nonce ||
        !e.ports[0] ||
        port.current
      )
        return;
      port.current = e.ports[0];
      set(true);
    }
    window.addEventListener("message", receive);
    window.opener.postMessage({ nonce, key: session.p.key }, location.origin);
    return () => {
      window.removeEventListener("message", receive);
      port.current?.close();
    };
  }, [session.p.key]);
  if (!pending) return null;
  return (
    <button
      onClick={() => {
        const p = port.current!;
        let current = session;
        set(false);
        busy(true);
        progress("Waiting for selected files…");
        p.onmessage = async (e) => {
          if (e.data === "finish") {
            busy(false);
            progress("Import session ended. Review results in Connections.");
            return;
          }
          try {
            const { file, path, captured } = e.data;
            if (
              !(file instanceof File) ||
              typeof path !== "string" ||
              file.size > 128 * 1024 * 1024
            )
              throw Error();
            const sum = await hash(file);
            if (current.entries.some((row) => row.sha === sum)) {
              p.postMessage("duplicate");
              return;
            }
            current = await add(current, file, progress, path, captured);
            update(current);
            p.postMessage("saved");
          } catch {
            busy(false);
            progress("Transfer interrupted.");
            p.postMessage("error");
          }
        };
        p.postMessage("ready");
      }}
    >
      Accept encrypted import
    </button>
  );
}
