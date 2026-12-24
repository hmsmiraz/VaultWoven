import { useEffect, useRef, useState } from "react";
import SignIn from "./sign-in";
import type { Provider } from "./storage";

export default function Account({
  select,
  disabled,
  landing = false,
  pending = "",
  onSetup,
  connected,
  beforeLogout,
}: {
  landing?: boolean;
  pending?: string;
  onSetup?: (name: string) => void;
  connected?: Provider;
  beforeLogout?: () => Promise<unknown>;
  select: (p?: Provider) => void;
  disabled: boolean;
}) {
  const [step, set] = useState(
      connected ? "ready" : landing ? "checking" : "start",
    ),
    [qr, image] = useState(""),
    [message, say] = useState(""),
    [busy, lock] = useState(false);
  const phone = useRef(""),
    codeHash = useRef(""),
    abort = useRef<AbortController | null>(null);
  const resumed = useRef(!!connected || !!pending);
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(connected?.accountName || "");
  useEffect(() => {
    if (!landing || location.hash) return;
    void run("check");
    const probe = abort.current;
    const timeout = window.setTimeout(() => {
      if (abort.current === probe) dismiss();
    }, 10000);
    return () => {
      clearTimeout(timeout);
      abort.current?.abort();
    };
  }, [landing]);
  useEffect(() => {
    sessionStorage.removeItem("vwId");
    sessionStorage.removeItem("vwHash");
    if (!landing && !resumed.current && localStorage.telegramPreferred) {
      resumed.current = true;
      void run("resume");
    }
  }, []);
  function dismiss() {
    abort.current?.abort();
    if (landing) {
      abort.current = null;
      set("phone");
      lock(false);
      say("");
    }
    image("");
    phone.current = "";
    codeHash.current = "";
    dialog.current?.close();
  }
  async function finishLogin(signal: AbortSignal) {
    const { connect, library } = await import("./telegram");
    const current = await connect().getMe();
    signal.throwIfAborted();
    if (localStorage.telegramPreferred) {
      try {
        const existing = await library(false);
        signal.throwIfAborted();
        if (
          sessionStorage.channelKey &&
          existing.key !== sessionStorage.channelKey
        )
          throw Error("channel changed");
        select(existing);
        return;
      } catch {
        signal.throwIfAborted();
      }
    }
    onSetup?.(current.displayName || current.username || "Telegram");
  }
  async function run(action: string, value = "") {
    abort.current?.abort();
    lock(true);
    say("");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const { connect, library } = await import("./telegram");
      controller.signal.throwIfAborted();
      const tg = connect();
      if (landing && ["check", "qr", "phone"].includes(action)) {
        try {
          await finishLogin(controller.signal);
          return;
        } catch (e) {
          if (!String(e).includes("AUTH_KEY_UNREGISTERED")) throw e;
        }
        controller.signal.throwIfAborted();
        if (action === "check") {
          set("phone");
          return;
        }
      }
      if (action === "logout" || action === "switch") {
        await beforeLogout?.();
        await tg.logOut();

        select();
        sessionStorage.removeItem("vwId");
        sessionStorage.removeItem("vwHash");
        set("start");
        setName("");
        dismiss();
        if (action === "switch") window.history.replaceState(null, "", "/");
        location.reload();
        return;
      }
      if (action === "resume") {
        await tg.getMe();
        const existing = await library(false);
        controller.signal.throwIfAborted();
        if (
          sessionStorage.channelKey &&
          existing.key !== sessionStorage.channelKey
        )
          throw Error("channel changed");
        setName(existing.accountName || "Telegram");
        select(existing);
        set("ready");
        return;
      }
      if (action === "library") {
        const p = await navigator.locks.request("vaultwoven-library", () =>
          library(true),
        );
        controller.signal.throwIfAborted();
        setName(p.accountName || "Telegram");
        select(p);
        dialog.current?.close();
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
        const renderer = (await import("qrcode")).default;
        await tg.signInQr({
          abortSignal: controller.signal,
          onUrlUpdated: (url) => {
            renderer
              .toDataURL(url, { width: 256, margin: 4 })
              .then((src) => {
                if (!controller.signal.aborted) image(src);
              })
              .catch(() => {
                say("QR rendering failed. Retry or use your phone number.");
                controller.abort();
              });
          },
        });
      } else if (action === "phone") {
        phone.current = value;
        const result = await tg.sendCode({
          phone: value,
          abortSignal: controller.signal,
        });
        controller.signal.throwIfAborted();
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
          abortSignal: controller.signal,
        });
      } else if (action === "password") await tg.checkPassword(value);
      controller.signal.throwIfAborted();
      if (landing) await finishLogin(controller.signal);
      else set("library");
    } catch (e) {
      const detail = String(e);
      if (controller.signal.aborted) return;
      if (action === "check") {
        set("phone");
        return;
      }
      if (detail.includes("unavailable"))
        say("Telegram is unavailable on this site. Try again later.");
      else if (action === "logout" || action === "switch")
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
      else if (action === "resume") {
        set("start");
        say(
          "Could not reconnect to the previous private channel. Connect Telegram again.",
        );
      } else if (action === "library")
        say(
          "Could not confirm one private, owner-only library. Check for duplicate channels and verify access.",
        );
      else if (action === "qr")
        say("QR login failed. Retry or sign in with your phone number.");
      else say("Connection failed. Check Telegram and try again.");
    } finally {
      controller.abort();
      if (abort.current === controller) {
        image("");
        lock(false);
        abort.current = null;
      }
    }
  }
  if (landing)
    return (
      <SignIn
        step={step}
        busy={busy}
        message={message}
        qr={qr}
        reset={dismiss}
        run={run}
      />
    );
  const ready = step === "ready";
  const setup = !!pending && !ready;
  const fields: Record<string, string> = {
    phone: "Phone with country code",
    code: "Verification code",
    password: "Two-step password",
  };
  function open() {
    dialog.current?.showModal();
    if (!ready) void run("start");
  }
  return (
    <>
      <div className="provider">
        <img src="/telegram.svg" alt="" />
        <div>
          <strong>Telegram</strong>
          <p>
            {ready
              ? name
              : setup
                ? "Signed in as " + pending
                : "Private backup destination"}
          </p>
          {setup && (
            <p>
              Allow VaultWoven to find or create your private, owner-only
              channel and a separate private backup index for media details?
              Ordinary Telegram backups are not end-to-end encrypted.
            </p>
          )}
          <em data-ok={ready}>
            {busy
              ? "Connecting…"
              : ready
                ? "Connected"
                : setup
                  ? "Setup required"
                  : "Not connected"}
          </em>
        </div>
        <div className="actions">
          {ready || setup ? (
            <>
              {setup ? (
                <button
                  disabled={busy || disabled}
                  onClick={() => run("library")}
                >
                  Find or create private channel
                </button>
              ) : (
                <button
                  disabled={busy || disabled}
                  onClick={() => run("resume")}
                >
                  Reconnect
                </button>
              )}
              <button
                className="outline"
                disabled={busy || disabled}
                onClick={() => {
                  if (
                    confirm(
                      "Disconnect this Telegram account and sign in with another? Your backups will stay in the current account.",
                    )
                  )
                    void run("switch");
                }}
              >
                Change account
              </button>
              <button
                className="outline"
                disabled={busy || disabled}
                onClick={() => run("logout")}
              >
                Disconnect
              </button>
            </>
          ) : (
            <button disabled={disabled || busy} onClick={open}>
              Connect Telegram
            </button>
          )}
        </div>
        {!dialog.current?.open && message && <p role="alert">{message}</p>}
      </div>
      <dialog
        ref={dialog}
        className="tg-dialog"
        aria-labelledby="tg-title"
        onCancel={(e) => {
          e.preventDefault();
          dismiss();
        }}
      >
        <img width="44" src="/telegram.svg" alt="" />
        <h2 id="tg-title">Connect Telegram</h2>
        {fields[step] && !qr && (
          <form
            key={step}
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const v = String(new FormData(f).get("value"));
              f.reset();
              void run(step, v);
            }}
          >
            <input
              name="value"
              required
              disabled={busy}
              type={
                step === "password"
                  ? "password"
                  : step === "phone"
                    ? "tel"
                    : "text"
              }
              autoComplete={step === "code" ? "one-time-code" : "off"}
              aria-label={fields[step]}
              placeholder={fields[step]}
            />
            <button disabled={busy}>Continue</button>
            {step === "phone" && (
              <button
                disabled={busy}
                type="button"
                className="outline"
                onClick={() => run("qr")}
              >
                Use QR code
              </button>
            )}
            {step === "code" && (
              <button
                disabled={busy}
                type="button"
                onClick={() => set("phone")}
              >
                Change number
              </button>
            )}
          </form>
        )}
        {qr && (
          <>
            <p>Scan from Telegram → Settings → Devices</p>
            <img alt="Telegram login QR" src={qr} />
            <button onClick={() => abort.current?.abort()}>
              Use phone instead
            </button>
          </>
        )}
        {step === "library" && (
          <>
            <p>
              Allow VaultWoven to find or create your private, owner-only
              channel and a separate private backup index for media details?
              Backups go directly to Telegram cloud storage and are not
              end-to-end encrypted.
            </p>
            <button disabled={busy} onClick={() => run("library")}>
              Find or create private channel
            </button>
            <button
              disabled={busy}
              className="outline"
              onClick={() => run("logout")}
            >
              Disconnect
            </button>
          </>
        )}
        <p role="status">{busy && !qr ? "Connecting…" : message}</p>
        <button className="outline" onClick={dismiss}>
          Cancel
        </button>
      </dialog>
    </>
  );
}
