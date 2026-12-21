"use client";

import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Platform = "ios" | "android" | "desktop";

let deferred: Prompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as Prompt;
    listeners.forEach((f) => f());
  });
}

const KEY = "pickture-install-dismissed";

export function useInstall() {
  const [state, setState] = useState<{ ready: boolean; standalone: boolean; platform: Platform; iosOther: boolean; canPrompt: boolean }>({
    ready: false,
    standalone: false,
    platform: "desktop",
    iosOther: false,
    canPrompt: false,
  });
  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const platform: Platform = ios ? "ios" : /Android/.test(ua) ? "android" : "desktop";
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const update = () =>
      setState({ ready: true, standalone, platform, iosOther: ios && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua), canPrompt: !!deferred });
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);
  async function prompt() {
    if (!deferred) return false;
    await deferred.prompt();
    deferred = null;
    return true;
  }
  return { ...state, prompt };
}

function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: "-2px" }} aria-label="Share">
      <path d="M12 3v12M7.5 7.5L12 3l4.5 4.5" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

export function InstallSteps({ platform, iosOther }: { platform: Platform; iosOther: boolean }) {
  const steps: React.ReactNode[] =
    platform === "ios"
      ? [
          <>Tap <b>Share</b> <ShareIcon />. {iosOther ? "In Chrome it's at the top right; in other browsers look in the menu." : "In Safari it's at the bottom, or inside the ⋯ menu. In Brave, tap ⋯ then Share."}</>,
          <>Scroll down and tap <b>Add to Home Screen</b></>,
          <>Leave <b>Open as Web App</b> on and tap <b>Add</b></>,
        ]
      : platform === "android"
        ? [<>Tap the <b>⋮</b> menu at the top right of your browser</>, <>Tap <b>Add to Home screen</b> or <b>Install app</b></>, <>Tap <b>Install</b> or <b>Add</b></>]
        : [
            <>In Chrome or Edge, click the <b>install icon</b> at the right end of the address bar</>,
            <>In Safari on a Mac, choose <b>File › Add to Dock</b></>,
            <>Pickture opens in its own window from then on</>,
          ];
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={i}>
          <b className="n">{i + 1}</b>
          <p>{s}</p>
        </li>
      ))}
    </ol>
  );
}

export function InstallSheet({ onClose }: { onClose: () => void }) {
  const info = useInstall();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Pickture to your home screen"
      onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(20,20,18,.45)", zIndex: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="stack"
        style={{ background: "var(--bg)", width: "100%", maxWidth: 520, borderRadius: "20px 20px 0 0", padding: "22px 20px calc(24px + env(safe-area-inset-bottom))", gap: 16 }}
      >
        <div className="between">
          <h2 style={{ fontSize: 20 }}>{info.platform === "desktop" ? "Install Pickture" : "Add to Home Screen"}</h2>
          <button onClick={onClose} aria-label="Close" style={{ background: "none", border: 0, fontSize: 22, color: "var(--mute)", cursor: "pointer", padding: 4 }}>×</button>
        </div>
        <p className="muted small">Pickture then opens full screen from its own icon, like a normal app.</p>
        {info.canPrompt ? (
          <button className="btn" onClick={async () => (await info.prompt()) && onClose()}>Install Pickture</button>
        ) : (
          <InstallSteps platform={info.platform} iosOther={info.iosOther} />
        )}
      </div>
    </div>
  );
}

/** Dismissible nudge for phone users who opened Pickture in a browser tab. */
export function InstallBanner() {
  const info = useInstall();
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === "1");
    } catch {
      setHidden(false);
    }
  }, []);
  if (!info.ready || info.standalone || info.platform === "desktop" || hidden) return null;
  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode */
    }
  }
  return (
    <>
      <div className="banner">
        <span>Add Pickture to your home screen to open it like an app.</span>
        <span className="row" style={{ gap: 6 }}>
          <button className="btn small secondary" style={{ whiteSpace: "nowrap", padding: "0 14px" }} onClick={() => setOpen(true)}>Show me</button>
          <button onClick={dismiss} aria-label="Dismiss" style={{ background: "none", border: 0, fontSize: 20, color: "var(--accent-ink)", cursor: "pointer", padding: "0 4px" }}>×</button>
        </span>
      </div>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** Always-available entry on the You page (hidden once installed). */
export function InstallRow() {
  const info = useInstall();
  const [open, setOpen] = useState(false);
  if (!info.ready || info.standalone) return null;
  return (
    <>
      <div className="card pad between">
        <div>
          <p style={{ fontWeight: 600 }}>{info.platform === "desktop" ? "Install Pickture" : "Add to Home Screen"}</p>
          <p className="small muted">Open Pickture from its own icon</p>
        </div>
        <button className="btn secondary small" onClick={() => setOpen(true)}>How</button>
      </div>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  );
}
