import { useEffect, useRef, useState } from "react";

// Keep the vault document separate from the provider UI while preserving navigation.
export default function VaultPanel({
  local,
  dark,
}: {
  local: boolean;
  dark: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const element = frame.current!;
    let observer: ResizeObserver | undefined;
    function loaded() {
      const doc = element.contentDocument;
      const vault = doc?.querySelector(".vault-root");
      if (!doc?.documentElement.classList.contains("embedded-vault") || !vault)
        return;
      observer?.disconnect();

      observer = new ResizeObserver(() => {
        element.style.height =
          Math.ceil(vault.getBoundingClientRect().height) + 2 + "px";
        setReady(true);
      });
      observer.observe(vault);
    }
    const timer = setTimeout(() => {
      if (!observer) fail(true);
    }, 15000);
    element.addEventListener("vault-ready", loaded);
    element.addEventListener("load", loaded);
    loaded();
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
      element.removeEventListener("vault-ready", loaded);
      element.removeEventListener("load", loaded);
    };
  }, []);
  useEffect(() => {
    frame.current?.contentWindow?.dispatchEvent(new Event("vault-theme"));
  }, [dark]);
  return (
    <>
      {!ready &&
        (failed ? (
          <p role="alert">
            Unable to load the vault.{" "}
            <a
              href={local ? "/vault?storage=local" : "/vault?storage=telegram"}
            >
              Open the standalone vault
            </a>
          </p>
        ) : (
          <p role="status">Opening secure vault...</p>
        ))}
      <iframe
        ref={frame}
        title="Secure vault"
        className="vault-panel"
        style={{ visibility: ready ? "visible" : "hidden" }}
        src={"/vault?storage=" + (local ? "local" : "telegram")}
      />
    </>
  );
}
