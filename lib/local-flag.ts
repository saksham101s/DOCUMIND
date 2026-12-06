"use client";

import { useSyncExternalStore } from "react";

const EVENT = "documind:local-flag";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

/** A boolean persisted in localStorage (false on the server). */
export function useLocalFlag(key: string): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key) === "1",
    () => false,
  );
  const set = (v: boolean) => {
    if (v) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(EVENT));
  };
  return [value, set];
}

export const DEMO_SEEN_KEY = "documind.demoSeen";
export const GET_STARTED_DISMISSED_KEY = "documind.getStartedDismissed";
