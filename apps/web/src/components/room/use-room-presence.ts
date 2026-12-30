"use client";

import { api } from "@settersaga/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { useEffect, useMemo } from "react";

import type { RoomView } from "@/lib/game/types";

const HEARTBEAT_INTERVAL_MS = 15_000;

export function useRoomPresence(
  room: Pick<RoomView, "code" | "members" | "sessionId" | "status"> | null | undefined,
  isConnected: boolean,
): ReadonlySet<number> {
  const heartbeat = useMutation(api.rooms.heartbeat);
  const otherHumans =
    room?.members.filter((member) => member.controller === "player" && !member.isViewer) ?? [];
  const needsPresence = room?.status === "waiting" || otherHumans.length > 0;
  const code = needsPresence ? room?.code : undefined;
  const sessionId = room?.sessionId;

  useEffect(() => {
    if (!code || !sessionId || !isConnected) return;
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      heartbeat({ code, sessionId }).catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, HEARTBEAT_INTERVAL_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [code, heartbeat, isConnected, sessionId]);

  const awayKey = otherHumans
    .filter((member) => member.isAway)
    .map((member) => member.seatIndex)
    .join(",");

  return useMemo(() => new Set(awayKey ? awayKey.split(",").map(Number) : []), [awayKey]);
}
