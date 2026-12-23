"use client";

import { usePathname, useRouter } from "next/navigation";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * useState that survives leaving the screen and coming back (opening a film, switching tabs,
 * a trip to Letterboxd, even iOS reloading the home-screen app). Kept for this browser session only.
 */
export function useSticky<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const k = "pickture:" + key;
  const [v, setV] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = sessionStorage.getItem(k);
      return raw == null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode or full */
    }
  }, [k, v]);
  return [v, setV];
}

/**
 * Puts the page back where you left it. Call once the screen's content has rendered (ready = true);
 * it restores the saved position, then keeps saving it as you scroll.
 */
export function useScrollMemory(key: string, ready: boolean) {
  const k = "pickture:scroll:" + key;
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(k) || 0);
    } catch {
      /* ignore */
    }
    if (y > 0) {
      window.scrollTo(0, y);
      // images and late rows can grow the page after the first paint
      requestAnimationFrame(() => window.scrollTo(0, y));
      setTimeout(() => window.scrollTo(0, y), 120);
    }
  }, [ready, k]);
  useEffect(() => {
    if (!ready) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try {
          sessionStorage.setItem(k, String(Math.round(window.scrollY)));
        } catch {
          /* ignore */
        }
      }, 100);
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", save);
    };
  }, [ready, k]);
}

const DEPTH = "pickture:depth";

/** Counts in-app screens so a Back button knows whether there's somewhere in Pickture to go back to. */
export function NavTracker() {
  const path = usePathname();
  useEffect(() => {
    try {
      const n = Number(sessionStorage.getItem(DEPTH) || 0);
      sessionStorage.setItem(DEPTH, String(n + 1));
    } catch {
      /* ignore */
    }
  }, [path]);
  return null;
}

/** Back that never leaves Pickture: if the screen was opened directly (a shared link), go to `fallback` instead. */
export function useBack(fallback = "/tonight") {
  const router = useRouter();
  return useCallback(() => {
    let n = 0;
    try {
      n = Number(sessionStorage.getItem(DEPTH) || 0);
    } catch {
      /* ignore */
    }
    if (n > 1 && window.history.length > 1) router.back();
    else router.replace(fallback);
  }, [router, fallback]);
}
