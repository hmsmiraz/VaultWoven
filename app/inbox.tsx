import { useEffect, useState, useRef } from "react";
export default function Inbox({
  add,
  disabled,
  destination,
}: {
  add: (files: File[]) => Promise<unknown>;
  disabled: boolean;
  destination: string;
}) {
  const [files, set] = useState<File[]>(),
    requested = useRef(false);
  useEffect(() => {
    const token = new URLSearchParams(location.search).get("inbox");
    if (!token || requested.current) return;
    requested.current = true;
    history.replaceState(history.state, "", "/#Transfers");
    window.dispatchEvent(new Event("hashchange"));
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => set(e.data);
    if (!navigator.serviceWorker?.controller) set([]);
    else
      navigator.serviceWorker.controller.postMessage(
        { action: "claim-files", token },
        [channel.port2],
      );
  }, []);
  if (!files) return null;
  return (
    <section>
      <b>
        {files.length ? "Files received" : "Share expired. Select files again."}
      </b>
      {files.map((f, i) => (
        <p key={i}>
          {f.name} · {f.size} bytes
        </p>
      ))}
      {!!files.length && (
        <button
          disabled={disabled}
          onClick={() => {
            if (
              confirm(
                "Back up these files to the ordinary " +
                  destination +
                  " library without vault encryption?",
              )
            ) {
              void add(files);
              set(undefined);
            }
          }}
        >
          Back up to {destination}
        </button>
      )}{" "}
      <button onClick={() => set(undefined)}>Dismiss</button>
    </section>
  );
}
