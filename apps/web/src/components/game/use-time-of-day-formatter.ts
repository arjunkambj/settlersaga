"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

const UTC_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const LOCAL_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export function useTimeOfDayFormatter(): Intl.DateTimeFormat {
  return useHydrated() ? LOCAL_TIME_FORMATTER : UTC_TIME_FORMATTER;
}
