"use client";

import { api } from "@settersaga/backend/convex/_generated/api";
import { useConvex } from "convex/react";
import { useEffect, useState } from "react";

import { continuesEventLog, mergeEventLog } from "@/lib/game/event-log-history";
import type { RoomEventView } from "@/lib/game/types";

const NO_EVENTS: readonly RoomEventView[] = [];

interface EventLog {
  events: readonly RoomEventView[];
  source: readonly RoomEventView[];
  startId: string | undefined;
}

export function useGameEvents(
  code: string,
  latestEvents: readonly RoomEventView[] = NO_EVENTS,
): readonly RoomEventView[] {
  const convex = useConvex();
  const [log, setLog] = useState<EventLog>({
    events: latestEvents,
    source: latestEvents,
    startId: latestEvents[0]?.id,
  });

  let current = log;
  if (log.source !== latestEvents) {
    current = continuesEventLog(log.events, latestEvents)
      ? { ...log, events: mergeEventLog(log.events, latestEvents), source: latestEvents }
      : { events: latestEvents, source: latestEvents, startId: latestEvents[0]?.id };
    setLog(current);
  }

  const { startId } = current;
  useEffect(() => {
    if (startId === undefined) return;
    let cancelled = false;
    convex
      .query(api.rooms.listGameEvents, { code })
      .then((history) => {
        if (cancelled) return;
        setLog((latest) =>
          latest.startId === startId
            ? { ...latest, events: mergeEventLog(history, latest.events) }
            : latest,
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [code, convex, startId]);

  return current.events;
}
