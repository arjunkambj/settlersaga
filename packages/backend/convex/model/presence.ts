import { MAX_SEATS, PRESENCE_AWAY_AFTER_MS } from "./constants";
import { fail } from "./errors";
import type { ReadCtx, RoomDoc, RoomId, SeatDoc, WriteCtx } from "./types";

const PRESENCE_WRITE_INTERVAL_MS = 10_000;

export async function findPresence(ctx: ReadCtx, roomId: RoomId, authUserId: string) {
  return await ctx.db
    .query("presence")
    .withIndex("by_room_and_auth_user_id", (index) =>
      index.eq("roomId", roomId).eq("authUserId", authUserId),
    )
    .unique();
}

export async function recordHeartbeat(
  ctx: WriteCtx,
  roomId: RoomId,
  authUserId: string,
  seats: readonly SeatDoc[],
  now: number,
): Promise<void> {
  const presence = await ctx.db
    .query("presence")
    .withIndex("by_room_and_auth_user_id", (index) => index.eq("roomId", roomId))
    .take(MAX_SEATS);
  const own = presence.find((row) => row.authUserId === authUserId);
  if (!own) {
    await ctx.db.insert("presence", { authUserId, lastSeenAt: now, roomId });
  } else if (now - own.lastSeenAt >= PRESENCE_WRITE_INTERVAL_MS) {
    await ctx.db.patch("presence", own._id, { lastSeenAt: now });
  }

  const lastSeenByUserId = new Map(presence.map((row) => [row.authUserId, row.lastSeenAt]));
  await Promise.all(
    seats.flatMap((seat) => {
      const isAway =
        seat.authUserId !== undefined &&
        seat.authUserId !== authUserId &&
        now - (lastSeenByUserId.get(seat.authUserId) ?? seat._creationTime) >=
          PRESENCE_AWAY_AFTER_MS;
      return isAway === (seat.isAway ?? false) ? [] : [ctx.db.patch("seats", seat._id, { isAway })];
    }),
  );
}

export async function clearPresence(
  ctx: WriteCtx,
  roomId: RoomId,
  authUserId: string | undefined,
): Promise<void> {
  const presence = authUserId === undefined ? null : await findPresence(ctx, roomId, authUserId);
  if (presence) await ctx.db.delete("presence", presence._id);
}

export async function requireActingHost(
  ctx: WriteCtx,
  room: RoomDoc,
  seats: readonly SeatDoc[],
  seat: SeatDoc,
  message: string,
): Promise<void> {
  if (seat._id === room.hostSeatId) return;
  const host = seats.find((candidate) => candidate._id === room.hostSeatId);
  if (host?.authUserId === undefined || seat.authUserId === undefined) fail("NOT_HOST", message);
  const hostPresence = await findPresence(ctx, room._id, host.authUserId);
  const hostLastSeenAt = hostPresence?.lastSeenAt ?? host._creationTime;
  const now = Date.now();
  if (now - hostLastSeenAt < PRESENCE_AWAY_AFTER_MS) fail("HOST_PRESENT", message);
  await recordHeartbeat(ctx, room._id, seat.authUserId, seats, now);
  await ctx.db.patch("rooms", room._id, {
    hostSeatId: seat._id,
    ...(room.status === "waiting" ? { lobbyRevision: (room.lobbyRevision ?? 0) + 1 } : {}),
    updatedAt: now,
  });
}
