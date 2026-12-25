import { useEffect, useRef, useState } from "react";
import { invalidatePreview, preview } from "./previews";
import { bytes } from "./engine";
import type { Item, Provider } from "./storage";

export default function Tile({
  item,
  provider,
  children,
  onView,
}: {
  item: Item;
  provider: Provider;
  children: React.ReactNode;
  onView?: () => void;
}) {
  const [src, setSrc] = useState(""),
    [attempt, retry] = useState(0),
    [small, isSmall] = useState(false),
    [failed, fail] = useState(false),
    [zoom, scale] = useState(1),
    [text, write] = useState(""),
    [open, view] = useState(false);
  const frame = useRef<HTMLButtonElement>(null),
    viewer = useRef<HTMLDialogElement>(null);
  const mime = (item.mime?.toLowerCase().split(";")[0].trim() || "").replace(
    /^image\/jpe?g$/,
    "image/jpeg",
  );
  const image =
    /^image\/(png|jpeg|gif|webp|avif|bmp|heic|heif|tiff|svg\+xml)$/.test(mime);
  const video = mime.startsWith("video/"),
    audio = mime.startsWith("audio/"),
    pdf = mime === "application/pdf",
    plain = /^(text\/(plain|csv|markdown)|application\/json)($|;)/.test(mime);
  const supported = image || video || audio || pdf || plain;
  const oversized = item.size > (plain ? 2 : 24) * 1024 * 1024;
  const streamable =
    video && oversized && !!item.parts && typeof MediaSource !== "undefined";
  useEffect(() => {
    setSrc("");
    fail(false);
    isSmall(false);
    if (!supported || oversized || !frame.current) return;
    let disposed = false,
      url = "";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        preview(provider, item, attempt > 0)
          .then(async ({ blob, small }) => {
            if (disposed) return;
            isSmall(small);
            if (plain) write(await blob.text());
            if (disposed) return;
            url = URL.createObjectURL(
              small
                ? blob
                : blob.slice(0, blob.size, plain ? "text/plain" : mime),
            );
            setSrc(url);
          })
          .catch(() => {
            if (!disposed) fail(true);
          });
      },
      { rootMargin: "100px" },
    );
    observer.observe(frame.current);
    return () => {
      disposed = true;
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [item, attempt, provider, supported, oversized, plain, mime]);
  function decodeFailed() {
    invalidatePreview(provider, item, small);
    if (small) retry((n) => n + 1);
    else fail(true);
  }
  return (
    <article className="tile">
      <button
        type="button"
        className="picture"
        ref={frame}
        disabled={!src && !streamable && !failed}
        aria-label={
          (streamable
            ? "Play video"
            : !supported || oversized
              ? "Download to view"
              : failed
                ? "Retry preview"
                : !src
                  ? "Loading…"
                  : image || video
                    ? "View"
                    : pdf
                      ? "Open PDF"
                      : plain
                        ? "Read text"
                        : "Play audio") +
          " " +
          item.name
        }
        onClick={() => {
          if (failed) {
            retry((n) => n + 1);
            return;
          }
          onView?.();
          view(true);
          viewer.current?.showModal();
        }}
      >
        {streamable ? (
          "Play video"
        ) : !supported || oversized ? (
          "Download to view"
        ) : failed ? (
          "Retry preview"
        ) : !src ? (
          "Loading…"
        ) : video ? (
          <video
            muted
            playsInline
            preload="metadata"
            src={src}
            onError={decodeFailed}
          />
        ) : image ? (
          <img alt={item.name} src={src} onError={decodeFailed} />
        ) : pdf ? (
          "Open PDF"
        ) : plain ? (
          "Read text"
        ) : (
          "Play audio"
        )}
        {video && src && <span className="play">▶</span>}
      </button>
      <div className="tileinfo">
        <strong title={item.name}>{item.name}</strong>
        <small>{item.size.toLocaleString()} bytes</small>
        <div className="tilebuttons">{children}</div>
      </div>
      <dialog
        ref={viewer}
        aria-label={"Preview " + item.name}
        className="viewer"
        onClick={(e) => {
          if (e.target === viewer.current) viewer.current?.close();
        }}
        onClose={() => {
          view(false);
          scale(1);
        }}
      >
        <div>
          <strong>{item.name}</strong>
          {image && (
            <button onClick={() => scale(zoom === 3 ? 1 : zoom + 1)}>
              Zoom {zoom}×
            </button>
          )}
          <button onClick={() => viewer.current?.close()}>Close</button>
        </div>
        {streamable && open && <Player item={item} provider={provider} />}
        {src &&
          open &&
          (video ? (
            <video controls playsInline src={src} />
          ) : image && small ? (
            <FullImage
              item={item}
              provider={provider}
              zoom={zoom}
              thumbnail={src}
            />
          ) : image ? (
            <div style={{ overflow: "auto", maxHeight: "75vh" }}>
              <img
                style={{ width: zoom * 100 + "%", maxHeight: zoom * 75 + "vh" }}
                alt={item.name}
                src={src}
              />
            </div>
          ) : audio ? (
            <audio controls src={src} />
          ) : plain ? (
            <pre style={{ whiteSpace: "pre-wrap" }}>{text}</pre>
          ) : pdf ? (
            <iframe
              sandbox=""
              title={item.name}
              src={src}
              width="100%"
              height="540"
            />
          ) : null)}
      </dialog>
    </article>
  );
}
function FullImage({
  item,
  provider,
  zoom,
  thumbnail,
}: {
  item: Item;
  provider: Provider;
  zoom: number;
  thumbnail: string;
}) {
  const [src, set] = useState("");
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let url = "",
      disposed = false;
    fail(false);
    set("");
    preview(provider, item, true)
      .then(({ blob }) => {
        if (disposed) return;
        url = URL.createObjectURL(blob.slice(0, blob.size, item.mime));
        set(url);
      })
      .catch(() => {
        if (!disposed) fail(true);
      });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [provider, item, attempt]);
  return (
    <div style={{ overflow: "auto", maxHeight: "75vh" }}>
      {error ? (
        <button onClick={() => retry((x) => x + 1)}>Retry original</button>
      ) : (
        !src && <p role="status">Loading original…</p>
      )}
      <img
        alt={item.name}
        src={error || !src ? thumbnail : src}
        onError={() => {
          invalidatePreview(provider, item);
          fail(true);
        }}
        style={{ width: zoom * 100 + "%", maxHeight: zoom * 75 + "vh" }}
      />
    </div>
  );
}
function Player({ item, provider }: { item: Item; provider: Provider }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [message, say] = useState("Checking the first video part…");
  useEffect(() => {
    const player = ref.current!;
    const media = new MediaSource();
    const url = URL.createObjectURL(media);
    let active = true;
    const fallback = () => {
      if (active)
        say(
          "Playback unavailable or a part failed verification. Restore the original to check the complete file.",
        );
    };
    player.onerror = fallback;
    media.addEventListener(
      "sourceopen",
      async () => {
        try {
          const mime = item.mime.includes("codecs=")
            ? item.mime
            : item.mime === "video/webm"
              ? 'video/webm; codecs="vp9,opus"'
              : 'video/mp4; codecs="avc1.42E01E,mp4a.40.2"';
          if (!MediaSource.isTypeSupported(mime)) throw Error();
          const source = media.addSourceBuffer(mime);
          const append = (work: () => void) =>
            new Promise<void>((resolve, reject) => {
              const cleanup = () => {
                source.removeEventListener("updateend", ok);
                source.removeEventListener("error", bad);
                source.removeEventListener("abort", bad);
              };
              function ok() {
                cleanup();
                resolve();
              }
              function bad() {
                cleanup();
                reject(Error());
              }
              source.addEventListener("updateend", ok);
              source.addEventListener("error", bad);
              source.addEventListener("abort", bad);
              work();
            });
          for await (const data of bytes(provider, item)) {
            if (!active) return;
            while (
              active &&
              source.buffered.length &&
              source.buffered.end(source.buffered.length - 1) >
                player.currentTime + 60
            )
              await new Promise((r) => setTimeout(r, 500));
            if (!active) return;
            if (player.currentTime > 40)
              await append(() => source.remove(0, player.currentTime - 30));
            await append(() => source.appendBuffer(data));
            say("Playing verified parts. Full-file verification is pending.");
          }
          if (active) {
            media.endOfStream();
            say("File checksum verified.");
          }
        } catch {
          fallback();
        }
      },
      { once: true },
    );
    player.src = url;
    return () => {
      active = false;
      player.onerror = null;
      player.removeAttribute("src");
      player.load();
      URL.revokeObjectURL(url);
    };
  }, [item, provider]);
  return (
    <>
      <video controls playsInline ref={ref} />
      <p>{message}</p>
    </>
  );
}
