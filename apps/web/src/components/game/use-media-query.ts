"use client";

import { useCallback, useSyncExternalStore } from "react";

export const DOCK_ROW_QUERY = "(min-width: 48rem) and (min-height: 32rem)";
export const DEVELOPMENT_ROOM_QUERY = "(min-width: 64rem) and (min-height: 32rem)";
export const RAIL_LAYOUT_QUERY = "(min-width: 80rem) and (min-height: 32rem)";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
