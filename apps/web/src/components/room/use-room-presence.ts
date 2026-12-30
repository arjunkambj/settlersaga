"use client";

import { api } from "@settersaga/backend/convex/_generated/api";
import { PRESENCE_AWAY_AFTER_MS } from "@settersaga/backend/convex/model/constants";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo } from "react";

import type { RoomView } from "@/lib/game/types";

const HEARTBEAT_INTERVAL_MS = 15_000;

export function useRoomPresence(
  room: Pick<RoomView, "code" | "members" | "sessionId"> | null | undefined,
  isConnected: boolean,
): ReadonlySet<number> {
  const code = room?.code;
  const sessionId = room?.sessionId;
  const heartbeat = useMutation(api.rooms.heartbeat);
  const presence = useQuery(api.rooms.listPresence, code ? { code } : "skip");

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

  const latestSeenAt = Math.max(0, ...(presence ?? []).map(({ lastSeenAt }) => lastSeenAt));
  const otherHumanSeats = new Set(
    room?.members
      .filter((member) => member.controller === "player" && !member.isViewer)
      .map((member) => member.seatIndex),
  );
  const awayKey = (presence ?? [])
    .filter(
      ({ lastSeenAt, seatIndex }) =>
        otherHumanSeats.has(seatIndex) && latestSeenAt - lastSeenAt >= PRESENCE_AWAY_AFTER_MS,
    )
    .map(({ seatIndex }) => seatIndex)
    .sort((a, b) => a - b)
    .join(",");

  return useMemo(() => new Set(awayKey ? awayKey.split(",").map(Number) : []), [awayKey]);
}
