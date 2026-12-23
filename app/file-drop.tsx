import { UploadCloud } from "lucide-react";
import { useRef, useState } from "react";
import { fmt } from "./queue";

export default function FileDrop({
  page,
  disabled,
  destination,
  add,
}: {
  page: string;
  disabled: boolean;
  destination?: string;
  add: (files: File[]) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, select] = useState<File[]>([]);
  const [dragging, drag] = useState(false);
  const [sending, send] = useState(false);
  const [message, say] = useState("");
  const settings = page === "Settings";
  if (!settings && page !== "Transfers") return null;
  const busy = disabled || sending;
  function choose(next: File[]) {
    if (busy || !next.length) return;
    select(next);
    say("");
  }
  async function submit() {
    if (!files.length || busy || !destination) return;
    if (settings) {
      location.hash = "Transfers";
      return;
    }
    send(true);
    try {
      const task = await add(files);
      if (task) {
        select([]);
        say("Check the backup queue below for results.");
      } else say("Could not queue files. Review Transfers before retrying.");
    } finally {
      send(false);
    }
  }
  return (
    <div className="file-drop">
      <h2>Attach files</h2>
      <input
        hidden
        multiple
        type="file"
        ref={input}
        id="many"
        disabled={busy || !destination}
        onChange={(e) => {
          choose(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className="drop"
        data-dragging={dragging}
        aria-disabled={busy || !destination}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          drag(!!destination && !busy);
        }}
        onDragLeave={() => drag(false)}
        onDrop={(e) => {
          e.preventDefault();
          drag(false);
          if (destination) choose(Array.from(e.dataTransfer.files));
        }}
      >
        <UploadCloud size={36} aria-hidden="true" />
        <strong>Drag and drop files here</strong>or
        <span>Browse files</span>
      </button>
      <p>
        {destination
          ? "Ordinary backup to " + destination + " without vault encryption."
          : "Connect Telegram to select files."}
      </p>
      {files.length > 0 && (
        <>
          <ul>
            {files.map((f, i) => (
              <li key={i}>
                {f.name} ({fmt(f.size)})
              </li>
            ))}
          </ul>
          <button
            disabled={busy}
            onClick={() => {
              select([]);
              say("");
            }}
          >
            Clear selection
          </button>
        </>
      )}
      <button
        className="submit-files"
        disabled={busy || !files.length || !destination}
        onClick={submit}
      >
        {sending
          ? "Uploading..."
          : settings
            ? "Continue to Transfers"
            : "Upload"}
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
