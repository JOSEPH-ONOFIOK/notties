"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Unread announcements, counted on this device: ids newer than the last one the player opened
 * (localStorage "nt_ann_seen"). Marking them seen updates every badge on the page at once.
 */
const KEY = "nt_ann_seen";
const EVT = "nt-ann-seen";

const read = () => {
  try {
    return Number(localStorage.getItem(KEY) || 0);
  } catch {
    return 0;
  }
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};

export function markAnnouncementsSeen(latest: number) {
  try {
    if (latest > read()) localStorage.setItem(KEY, String(latest));
  } catch {}
  window.dispatchEvent(new Event(EVT));
}

/** How many of these announcement ids the player hasn't opened yet (0 on the server). */
export function useAnnUnread(ids: number[]) {
  const seen = useSyncExternalStore(subscribe, read, () => Number.MAX_SAFE_INTEGER);
  const latest = ids.length ? Math.max(...ids) : 0;
  const markSeen = useCallback(() => markAnnouncementsSeen(latest), [latest]);
  return { unread: ids.filter((id) => id > seen).length, markSeen };
}

export const unreadLabel = (n: number) => `+${n > 99 ? 99 : n}`;
