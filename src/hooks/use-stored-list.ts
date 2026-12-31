"use client";

import * as React from "react";

const CHANGED = "jams-stored-list";
const read = (key: string) => (typeof window === "undefined" ? "[]" : (localStorage.getItem(key) ?? "[]"));

/** A list of ids kept on this device, shared by every component that names the same key. */
export function useStoredList(key: string): [string[], (next: string[]) => void] {
  const subscribe = React.useCallback((notify: () => void) => {
    window.addEventListener("storage", notify);
    window.addEventListener(CHANGED, notify);
    return () => {
      window.removeEventListener("storage", notify);
      window.removeEventListener(CHANGED, notify);
    };
  }, []);
  const raw = React.useSyncExternalStore(subscribe, () => read(key), () => "[]");
  const list = React.useMemo<string[]>(() => {
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  }, [raw]);
  const set = React.useCallback(
    (next: string[]) => {
      localStorage.setItem(key, JSON.stringify(next.slice(-200)));
      window.dispatchEvent(new Event(CHANGED));
    },
    [key]
  );
  return [list, set];
}
