"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
  type SetStateAction,
} from "react";
import { CircleAlert, Info, X } from "lucide-react";
import "./feedback.css";

type Notice = { source: string; text: string; alert: boolean };
const Notify = createContext<(notice: Notice) => void>(() => {});

export function useNotice(alert = false) {
  const publish = useContext(Notify);
  const source = useId();
  const [value, set] = useState({ text: "" });
  const say = useCallback(
    (next: SetStateAction<string>) =>
      set((old) => ({
        text: typeof next === "function" ? next(old.text) : next,
      })),
    [],
  );
  useEffect(() => {
    publish({ source, text: value.text, alert });
  }, [value, source, alert, publish]);
  return [value.text, say] as const;
}

function Toast({
  notice,
  close,
}: {
  notice: Notice;
  close: (notice: Notice) => void;
}) {
  const [paused, pause] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => close(notice), notice.alert ? 9500 : 5500);
    return () => clearTimeout(timer);
  }, [notice, paused, close]);
  const Icon = notice.alert ? CircleAlert : Info;
  return (
    <div
      className="vwToast"
      data-error={notice.alert}
      onMouseEnter={() => pause(true)}
      onMouseLeave={() => pause(false)}
      onFocus={() => pause(true)}
      onBlur={() => pause(false)}
    >
      <Icon size={21} aria-hidden />
      <div role={notice.alert ? "alert" : "status"}>{notice.text}</div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => close(notice)}
      >
        <X size={18} />
      </button>
    </div>
  );
}

export function Feedback({
  children,
  native = false,
}: {
  children: ReactNode;
  native?: boolean;
}) {
  const [notices, set] = useState<Notice[]>([]);
  const publish = useCallback(
    (n: Notice) =>
      set((old) => {
        const rest = old.filter((x) => x.source !== n.source);
        if (!n.text) return rest.length === old.length ? old : rest;
        return [...rest, n].slice(-3);
      }),
    [],
  );
  const close = useCallback(
    (n: Notice) => set((old) => old.filter((x) => x !== n)),
    [],
  );
  return (
    <Notify.Provider value={publish}>
      {children}
      {notices.length > 0 && (
        <aside
          aria-label="Notifications"
          className={"vwNotifications" + (native ? " native" : "")}
        >
          {notices.map((n) => (
            <Toast key={n.source} notice={n} close={close} />
          ))}
        </aside>
      )}
    </Notify.Provider>
  );
}

export function Loading({
  active = true,
  label = "Loading VaultWoven",
  immediate = false,
}: {
  active?: boolean;
  label?: string;
  immediate?: boolean;
}) {
  const [visible, show] = useState(immediate);
  const [compact, minimize] = useState(false);
  useEffect(() => {
    if (!active) {
      show(false);
      minimize(false);
      return;
    }
    const timer = setTimeout(() => show(true), 220);
    const longWait = setTimeout(() => minimize(true), 8000);
    return () => {
      clearTimeout(timer);
      clearTimeout(longWait);
    };
  }, [active]);
  if (!active || !visible) return null;
  return (
    <div
      className={compact ? "vwLoading compact" : "vwLoading"}
      role="status"
      aria-label={label}
    >
      <div>
        <img width="56" height="56" alt="" src="/icon.svg" />
      </div>
    </div>
  );
}
