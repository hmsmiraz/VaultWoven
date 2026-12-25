import { useLayoutEffect, useRef, useState } from "react";
import {
  Menu,
  Star,
  PanelLeft,
  Search,
  Bell,
  CircleHelp,
  ChevronsUpDown,
  Download,
  Sun,
  Moon,
  X,
  LayoutDashboard,
  FolderOpen,
  Images,
  ArrowLeftRight,
  CloudUpload,
  Trash2,
  Settings,
} from "lucide-react";
import "./navigation.css";
import "./overview.css";
import { latest, pathOf } from "./engine";
import type { Item } from "./storage";

const destinations = {
  Overview: LayoutDashboard,
  Library: FolderOpen,
  Photos: Images,
  Favorites: Star,
  Transfers: ArrowLeftRight,
  Backup: CloudUpload,
  Trash: Trash2,
  Settings,
};
export function Navigation({
  page,
  go,
  account,
  items,
  download,
}: {
  page: string;
  account?: string;
  items: Item[];
  download: (item: Item) => void;
  go?: (name: string) => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [query, search] = useState(""),
    [activity, setActivity] = useState(false),
    [visible, show] = useState(false);
  function reveal(log: boolean) {
    search("");
    setActivity(log);
    show(true);
    panel.current?.showModal();
  }
  useLayoutEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        reveal(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useLayoutEffect(() => {
    if (visible && !activity) panel.current?.querySelector("input")?.focus();
  }, [visible, activity]);
  const results = visible
    ? latest(items)
        .filter((i) => pathOf(i).toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .slice(0, 20)
    : [];
  const ref = useRef<HTMLDialogElement>(null);
  const [hidden, hide] = useState(false);
  const [open, setOpen] = useState(false);
  const home = useRef<HTMLButtonElement>(null);
  const motion = useRef<Animation | null>(null);
  const previous = useRef(page);
  useLayoutEffect(() => {
    if (previous.current === page) return;
    previous.current = page;
    const main = home.current?.closest("header")?.nextElementSibling;
    if (!(main instanceof HTMLElement)) return;
    if (go) main.scrollTop = 0;
    else window.scrollTo(0, 0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = main.animate(
      [
        { opacity: 0.4, transform: "translateX(-12px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 210, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    return () => animation.cancel();
  }, [page, !!go]);
  function openMenu() {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    delete dialog.dataset.closing;
    motion.current?.cancel();
    motion.current = null;
    dialog.showModal();
    setOpen(true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      motion.current = dialog.animate(
        [{ transform: "translateX(-100%)" }, { transform: "translateX(0)" }],
        { duration: 260, easing: "cubic-bezier(.22,.85,.32,1)", fill: "both" },
      );
    }
  }
  function dismiss() {
    const dialog = ref.current;
    if (!dialog?.open || dialog.dataset.closing) return;
    const animation = motion.current;
    if (!animation || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.close();
      return;
    }
    dialog.dataset.closing = "true";
    animation.onfinish = () => dialog.close();
    animation.playbackRate = -1.5;
    animation.play();
  }
  function visit(name: string) {
    if (ref.current?.dataset.closing) return;
    dismiss();
    if (go) go(name);
    else location.hash = name;
  }
  const links = (
    <nav aria-label="Main">
      {Object.entries(destinations)
        .filter(([name]) => name !== (go ? "Transfers" : "Backup"))
        .map(([name, Icon]) => (
          <a
            href={"#" + name}
            key={name}
            aria-label={name}
            title={name}
            aria-current={page === name ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              visit(name);
            }}
          >
            <Icon size={19} />
            <span>{name}</span>
          </a>
        ))}
    </nav>
  );
  return (
    <>
      {!go ? (
        <button
          className="menuTrigger"
          aria-label={hidden ? "Open menu" : "Hide menu"}
          title={hidden ? "Open menu" : "Hide menu"}
          aria-controls="mainMenu"
          aria-expanded={!hidden}
          onClick={() => hide(!hidden)}
        >
          <PanelLeft size={20} />
        </button>
      ) : (
        <button
          className="menuTrigger"
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mainMenu"
          onClick={openMenu}
        >
          <Menu />
        </button>
      )}
      <button
        ref={home}
        className="homeLogo"
        aria-label="VaultWoven home"
        onClick={() => visit("Overview")}
      >
        <img src="/icon.svg" width="32" alt="" />
        {!go && <span>VaultWoven</span>}
      </button>
      <button
        className="ovSearch"
        title="Search files and photos"
        onClick={() => reveal(false)}
      >
        <Search size={18} />
        <span>Search files and photos</span>
        <kbd>Ctrl K</kbd>
      </button>
      {!go && (
        <button
          className="ovBell"
          aria-label="Recent backup activity"
          onClick={() => reveal(true)}
        >
          <Bell size={20} />
        </button>
      )}
      <dialog
        ref={panel}
        className="ovDialog"
        aria-label={activity ? "Recent backup activity" : "Library search"}
        onClose={() => show(false)}
      >
        <button aria-label="Close" onClick={() => panel.current?.close()}>
          <X />
        </button>
        <h2>
          {activity ? "Recent backup activity" : "Search files and photos"}
        </h2>
        {!activity && (
          <input
            type="search"
            aria-label="Search backups"
            placeholder="File or folder name"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {results.length ? (
          results.map((i) => (
            <button
              key={i.id}
              className="ovFile"
              title="Download"
              onClick={() => {
                panel.current?.close();
                download(i);
              }}
            >
              <span>{pathOf(i)}</span>
              {i.created ? new Date(i.created).toLocaleDateString() : ""}
              <Download size={16} />
            </button>
          ))
        ) : (
          <p>{query ? "No matches" : "No backups yet"}</p>
        )}
      </dialog>
      {!go ? (
        <aside
          inert={hidden}
          className="mainMenu docked"
          id="mainMenu"
          aria-label="Main menu"
        >
          <div>
            {links}
            <a className="ovHelp" href="/help">
              <CircleHelp size={19} />
              <span>Help &amp; support</span>
            </a>
            <button
              className="ovAccount"
              title="Account settings"
              onClick={() => visit("Settings")}
            >
              <b aria-hidden>{account?.[0] || "V"}</b>
              <span>
                {account || "Connect Telegram"}
                <small>{account ? "Private channel" : "Settings"}</small>
              </span>
              <ChevronsUpDown size={16} />
            </button>
          </div>
        </aside>
      ) : (
        <dialog
          className="mainMenu"
          id="mainMenu"
          aria-label="Main menu"
          ref={ref}
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
          onClose={(e) => {
            if (e.currentTarget.open) return;
            delete e.currentTarget.dataset.closing;
            motion.current?.cancel();
            motion.current = null;
            setOpen(false);
          }}
          onClick={(e) => {
            if (e.target === ref.current) dismiss();
          }}
        >
          <div>
            <div className="menuTitle">
              <img src="/icon.svg" width="32" alt="" />
              VaultWoven
              <button aria-label="Close menu" onClick={dismiss}>
                <X />
              </button>
            </div>
            {links}
          </div>
        </dialog>
      )}
    </>
  );
}
export function Support({ native = false }: { native?: boolean }) {
  const base = native ? "https://vaultwoven.vercel.app" : "";
  return (
    <footer className="support">
      {["Privacy", "Help", "Service status"].map((name, i) => (
        <a
          key={name}
          href={base + ["/privacy", "/help", "/status"][i]}
          target={native ? "_blank" : undefined}
          rel="noopener noreferrer"
        >
          {name}
        </a>
      ))}
    </footer>
  );
}

export function ThemeButton({
  dark,
  theme,
}: {
  dark: boolean;
  theme: (dark: boolean) => void;
}) {
  return (
    <button
      className="themeButton"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        theme(!dark);
        try {
          localStorage.theme = dark ? "light" : "dark";
        } catch {
          /* Keep this session's theme. */
        }
      }}
    >
      {dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
    </button>
  );
}
