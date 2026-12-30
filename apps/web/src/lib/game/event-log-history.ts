import { EVENT_HISTORY_LIMIT } from "@settersaga/backend/convex/model/constants";

import type { RoomEventView } from "@/lib/game/types";

export function continuesEventLog(
  log: readonly RoomEventView[],
  latest: readonly RoomEventView[],
): boolean {
  const newest = log.at(-1);
  return newest !== undefined && latest.some((event) => event.id === newest.id);
}

export function mergeEventLog(
  earlier: readonly RoomEventView[],
  later: readonly RoomEventView[],
): readonly RoomEventView[] {
  const laterIds = new Set(later.map((event) => event.id));
  return [...earlier.filter((event) => !laterIds.has(event.id)), ...later]
    .sort((left, right) => left.createdAt - right.createdAt)
    .slice(-EVENT_HISTORY_LIMIT);
}
