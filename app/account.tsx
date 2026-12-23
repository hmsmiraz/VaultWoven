import { useEffect, useRef, useState } from "react";
import type { Provider } from "./storage";

export default function Account({
  select,
  disabled,
}: {
  select: (p?: Provider) => void;
  disabled: boolean;
}) {
  const [step, set] = useState("start"),
    [qr, image] = useState(""),
    [message, say] = useState(""),
    [busy, lock] = useState(false);
  const phone = useRef(""),
    codeHash = useRef(""),
    abort = useRef<AbortController | null>(null);
  const [configured, configure] = useState(false);
  useEffect(() => {
    configure(Boolean(sessionStorage.vwId && sessionStorage.vwHash));
  }, []);
  const enabled =
    configured ||
    (process.env.NEXT_PUBLIC_TG_ENABLED === "true" &&
      process.env.NEXT_PUBLIC_TG_ID &&
      process.env.NEXT_PUBLIC_TG_HASH);
  async function run(action: string, value = "") {
    lock(true);
    say("");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const { connect, library } = await import("./telegram");
      const tg = connect();
      if (action === "logout") {
        select();
        await tg.logOut();
        sessionStorage.removeItem("vwId");
        sessionStorage.removeItem("vwHash");
        location.reload();
        return;
      }
      if (action === "library") {
        const p = await navigator.locks.request("vaultwoven-library", () =>
          library(true),
        );
        select(p);
        set("ready");
        return;
      }
      if (action === "start") {
        try {
          await tg.getMe();
        } catch (e) {
          if (!String(e).includes("AUTH_KEY_UNREGISTERED")) throw e;
          set("phone");
          return;
        }
      } else if (action === "qr") {
        const renderer = await import("qrcode");
        await tg.signInQr({
          abortSignal: controller.signal,
          onUrlUpdated: (url) => {
            renderer.toDataURL(url).then((src) => {
              if (!controller.signal.aborted) image(src);
            });
          },
        });
      } else if (action === "phone") {
        phone.current = value;
        const result = await tg.sendCode({ phone: value });
        if ("phoneCodeHash" in result) {
          codeHash.current = result.phoneCodeHash;
          set("code");
          return;
        }
      } else if (action === "code") {
        await tg.signIn({
          phone: phone.current,
          phoneCodeHash: codeHash.current,
          phoneCode: value,
        });
      } else if (action === "password") await tg.checkPassword(value);
      set("library");
    } catch (e) {
      const detail = String(e);
      if (controller.signal.aborted) return;
      if (action === "logout")
        say(
          "Sign-out failed. Terminate this session in Telegram Settings → Devices.",
        );
      else if (detail.includes("SESSION_PASSWORD_NEEDED")) set("password");
      else if (detail.includes("PHONE_CODE_EXPIRED")) {
        set("phone");
        say("Code expired. Request a new one.");
      } else if (detail.includes("INVALID"))
        say("Telegram rejected that entry. Check it and retry.");
      else if (detail.includes("FLOOD"))
        say("Telegram rate limit reached. Wait before retrying.");
      else if (action === "library")
        say(
          "Could not confirm one private, owner-only library. Check for duplicate channels and verify access.",
        );
      else say("Connection failed. Check Telegram and try again.");
    } finally {
      controller.abort();
      image("");
      lock(false);
    }
  }
  return (
    <section>
      <b>Telegram account</b>
      <p>
        VaultWoven uses the Telegram API. Your browser connects directly to
        Telegram. Cloud files are not end-to-end encrypted.
      </p>
      {!enabled ? (
        <details>
          <summary>Connect Telegram</summary>
          <p>
            App setup for this tab. Register an application at{" "}
            <a
              target="_blank"
              rel="noreferrer"
              href="https://my.telegram.org/apps"
            >
              my.telegram.org
            </a>{" "}
            and review the{" "}
            <a
              href="https://core.telegram.org/api/terms"
              target="_blank"
              rel="noreferrer"
            >
              API terms
            </a>{" "}
            before testing.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              sessionStorage.vwId = values.get("id");
              sessionStorage.vwHash = values.get("hash");
              configure(true);
              run("start");
            }}
          >
            <input
              name="id"
              placeholder="App API ID"
              required
              pattern="[1-9][0-9]*"
            />
            <input
              name="hash"
              type="password"
              autoComplete="off"
              required
              placeholder="App API hash"
              pattern="[a-fA-F0-9]{32}"
            />
            <button disabled={disabled}>Connect Telegram</button>
          </form>
        </details>
      ) : (
        <fieldset disabled={disabled || busy}>
          {step === "start" && (
            <button onClick={() => run("start")}>Connect Telegram</button>
          )}
          {["phone", "password", "code"].includes(step) && (
            <form
              key={step}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const v = String(new FormData(form).get("value"));
                form.reset();
                run(step, v);
              }}
            >
              <input
                required
                name="value"
                autoComplete="off"
                type={step === "password" ? "password" : "text"}
                placeholder={
                  step === "phone"
                    ? "Phone with country code"
                    : step === "code"
                      ? "Verification code"
                      : "Two-step password"
                }
              />
              <button>Continue</button>
            </form>
          )}
          {step === "phone" && (
            <button onClick={() => run("qr")}>Use QR code</button>
          )}
          {step === "code" && (
            <button onClick={() => set("phone")}>Change number</button>
          )}
          {step === "library" && (
            <>
              <p>
                Scan your chats for the private VaultWoven library and create a
                private, owner-only channel if missing.
              </p>
              <button onClick={() => run("library")}>
                Find or create private channel
              </button>
            </>
          )}
          {step === "ready" && <p>Connected · Private channel ready</p>}
          {["library", "ready"].includes(step) && (
            <button onClick={() => run("logout")}>Sign out of Telegram</button>
          )}
        </fieldset>
      )}
      {qr && (
        <>
          <p>Scan from Telegram → Settings → Devices</p>
          <img alt="Telegram login QR" src={qr} />
          <button onClick={() => abort.current?.abort()}>Cancel</button>
        </>
      )}
      <p role="status">{busy ? "Connecting…" : message}</p>
    </section>
  );
}
