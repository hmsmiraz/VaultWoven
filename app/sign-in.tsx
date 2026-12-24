import { useState } from "react";
import {
  CloudUpload,
  HardDrive,
  ShieldCheck,
  QrCode,
  Smartphone,
  LoaderCircle,
} from "lucide-react";
import "./sign-in.css";

function Artwork() {
  return (
    <svg
      className="signin-art"
      viewBox="0 0 300 240"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g opacity=".48" strokeDasharray="2 5">
        <path d="M75 79q6 24 46 35M150 66v42M225 79q-6 24-46 35" />
        <ellipse cx="150" cy="214" rx="105" ry="10" />
      </g>
      <g opacity=".74">
        <rect x="48" y="28" width="51" height="42" rx="5" />
        <path d="m54 62 14-15 11 10 7-6 7 11" />
        <path d="M130 9h28l12 12v40h-40zM158 9v12h12m-33 14h25m-25 8h25m-25 8h15" />
        <rect x="201" y="29" width="52" height="38" rx="5" />
      </g>
      <g stroke="#A78BFA">
        <path d="m222 40 13 8-13 8zM30 122h9m-4.5-4.5v9M260 115h12m-6-6v12" />
      </g>
      <path d="M65 139q0-27 85-27t85 27H65zm0 7q0-7 7-7h156q7 0 7 7v58q0 8-8 8H73q-8 0-8-8zm45-34v100m80-100v100M65 166h170" />
      <g stroke="#F6BC55">
        <circle cx="84" cy="40" r="4" />
        <rect x="139" y="131" width="22" height="29" rx="4" fill="#241d50" />
        <circle cx="150" cy="144" r="3" />
        <path d="M150 147v4" />
      </g>
    </svg>
  );
}

export default function SignIn({
  step,
  busy,
  message,
  qr,
  reset,
  run,
}: {
  step: string;
  busy: boolean;
  message: string;
  qr: string;
  reset: () => void;
  run: (action: string, value?: string) => Promise<void>;
}) {
  const [scan, showScan] = useState(false);
  const [number, change] = useState("");

  const phone = step === "phone";
  const scanning = phone && scan;
  const normalized = number.replace(/[\s()-]/g, "");
  const valid = /^\+[1-9]\d{6,14}$/.test(normalized);
  function restart() {
    reset();
    showScan(false);
  }
  if (step === "checking")
    return (
      <main className="signin-loading" role="status">
        <img src="/icon.svg" width="44" height="44" alt="" />
        Opening VaultWoven...
      </main>
    );
  return (
    <main className="signin">
      <div className="signin-left">
        <div className="signin-logo">
          <img src="/icon.svg" width="38" height="38" alt="" />
          <div>
            VaultWoven<small>Private by design.</small>
          </div>
        </div>
        <div className="signin-card">
          <h1>Sign in with Telegram</h1>
          <p>
            Back up your files to a private channel in your own Telegram
            account.
          </p>
          {phone && (
            <div
              className="signin-switch"
              role="group"
              aria-label="Sign-in method"
            >
              <button
                aria-pressed={!scan}
                onClick={restart}
                disabled={!scan && busy}
              >
                <Smartphone size={16} />
                Phone number
              </button>
              <button
                aria-pressed={scan}
                disabled={busy && !scan}
                onClick={() => {
                  if (!scan) {
                    showScan(true);
                    void run("qr");
                  }
                }}
              >
                <QrCode size={16} />
                QR code
              </button>
            </div>
          )}
          {scanning ? (
            <div className="signin-qr">
              {qr ? (
                <>
                  <img
                    src={qr}
                    alt="Telegram login QR"
                    width="222"
                    height="222"
                  />
                  <p>
                    In Telegram on your phone, open{" "}
                    <b>Settings → Devices → Link Desktop Device</b> and scan
                    this code.
                  </p>
                </>
              ) : (
                !busy && (
                  <button className="signin-primary" onClick={() => run("qr")}>
                    Retry QR code
                  </button>
                )
              )}
            </div>
          ) : (
            <form
              key={step}
              onSubmit={(e) => {
                e.preventDefault();
                if (busy || (phone && !valid)) return;
                const form = e.currentTarget;
                const value = phone
                  ? normalized
                  : String(new FormData(form).get("value"));
                if (!phone) form.reset();
                void run(step, value);
              }}
            >
              <label htmlFor="signin-field">
                {phone
                  ? "Phone number"
                  : step === "code"
                    ? "Verification code"
                    : "Two-step password"}
              </label>
              <input
                id="signin-field"
                name="value"
                type={phone ? "tel" : step === "code" ? "text" : "password"}
                inputMode={step === "code" ? "numeric" : undefined}
                autoComplete={
                  phone
                    ? "tel"
                    : step === "code"
                      ? "one-time-code"
                      : "current-password"
                }
                required
                disabled={busy}
                {...(phone
                  ? {
                      value: number,
                      onChange: (e) => change(e.target.value),
                      placeholder: "+880",
                      maxLength: 24,
                    }
                  : {})}
                aria-describedby="signin-hint"
              />
              <p id="signin-hint">
                {phone
                  ? "Include your country code, e.g. +880 1XXX XXXXXX"
                  : step === "code"
                    ? "Enter the login code sent by Telegram."
                    : "Enter your Telegram two-step verification password."}
              </p>
              <button
                className="signin-primary"
                disabled={busy || (phone && !valid)}
              >
                {phone
                  ? "Send code"
                  : step === "code"
                    ? "Verify code"
                    : "Sign in"}
              </button>
              {!phone && (
                <button type="button" disabled={busy} onClick={restart}>
                  Start over
                </button>
              )}
            </form>
          )}
          {busy && !qr && (
            <p role="status">
              <LoaderCircle size={17} /> Connecting to Telegram…
            </p>
          )}
          {message && <p role="alert">{message}</p>}
        </div>
        <div className="signin-foot">
          VaultWoven is independent and not affiliated with Telegram.{" "}
          <a href="/privacy">Privacy</a>
        </div>
      </div>
      <aside aria-label="About VaultWoven">
        <Artwork />
        <ul>
          <li>
            <CloudUpload />
            <div>
              Keep original files, folder paths and available photo dates.
            </div>
          </li>
          <li>
            <HardDrive />
            <div>
              Backups go straight from your device to your private Telegram
              channel.
            </div>
          </li>
          <li>
            <ShieldCheck />
            <div>
              Your Telegram session stays in this browser. Disconnect anytime in
              Settings.
            </div>
          </li>
        </ul>
      </aside>
    </main>
  );
}
