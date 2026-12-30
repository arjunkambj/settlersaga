import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { MAX_SEATS } from "./model/constants";
import { closeRoom } from "./model/lobby";
import type { GameId, RoomDoc, WriteCtx } from "./model/types";

const HOUR_MS = 60 * 60 * 1_000;
const WAITING_ROOM_IDLE_MS = 24 * HOUR_MS;
const PLAYED_ROOM_IDLE_MS = 7 * 24 * HOUR_MS;
const PURGE_BATCH_SIZE = 500;
const ROOM_SCAN_LIMIT = 100;

async function purgeGameDocuments(ctx: WriteCtx, gameId: GameId, budget: number): Promise<number> {
  const actions = await ctx.db
    .query("gameActions")
    .withIndex("by_game_and_after_revision", (index) => index.eq("gameId", gameId))
    .take(budget);
  await Promise.all(actions.map((action) => ctx.db.delete("gameActions", action._id)));
  const remaining = budget - actions.length;
  if (remaining === 0) return 0;
  await ctx.db.delete("games", gameId);
  return remaining - 1;
}

async function purgeRoomDocuments(ctx: WriteCtx, room: RoomDoc, budget: number): Promise<number> {
  if (room.status !== "closed") await closeRoom(ctx, room);
  let remaining = budget;
  const games = await ctx.db
    .query("games")
    .withIndex("by_room_id", (index) => index.eq("roomId", room._id))
    .take(remaining);
  for (const game of games) {
    remaining = await purgeGameDocuments(ctx, game._id, remaining);
    if (remaining === 0) return 0;
  }

  const messages = await ctx.db
    .query("roomMessages")
    .withIndex("by_room_id", (index) => index.eq("roomId", room._id))
    .take(remaining);
  await Promise.all(messages.map((message) => ctx.db.delete("roomMessages", message._id)));
  remaining -= messages.length;
  if (remaining === 0) return 0;

  const presence = await ctx.db
    .query("presence")
    .withIndex("by_room_and_auth_user_id", (index) => index.eq("roomId", room._id))
    .take(remaining);
  await Promise.all(presence.map((row) => ctx.db.delete("presence", row._id)));
  remaining -= presence.length;
  if (remaining === 0) return 0;

  const seats = await ctx.db
    .query("seats")
    .withIndex("by_room_and_seat_index", (index) => index.eq("roomId", room._id))
    .take(remaining);
  await Promise.all(seats.map((seat) => ctx.db.delete("seats", seat._id)));
  remaining -= seats.length;
  if (remaining === 0) return 0;
  await ctx.db.delete("rooms", room._id);
  return remaining - 1;
}

async function lastHumanGameActivityAt(ctx: WriteCtx, gameId: GameId): Promise<number> {
  const game = await ctx.db.get("games", gameId);
  if (!game) return 0;
  if (game.lastHumanActionAt !== undefined) return game.lastHumanActionAt;

  const latestLegacyEvent = await ctx.db
    .query("gameActions")
    .withIndex("by_game_and_after_revision", (index) => index.eq("gameId", gameId))
    .order("desc")
    .first();
  const lastHumanActionAt = latestLegacyEvent?._creationTime ?? game._creationTime;
  await ctx.db.patch("games", gameId, { lastHumanActionAt });
  return lastHumanActionAt;
}

async function lastActivityAt(ctx: WriteCtx, room: RoomDoc): Promise<number> {
  if (room.status === "closed") return room.updatedAt;
  const [presence, latestMessage, lastGameActivityAt] = await Promise.all([
    ctx.db
      .query("presence")
      .withIndex("by_room_and_auth_user_id", (index) => index.eq("roomId", room._id))
      .take(MAX_SEATS),
    ctx.db
      .query("roomMessages")
      .withIndex("by_room_id", (index) => index.eq("roomId", room._id))
      .order("desc")
      .first(),
    room.gameId ? lastHumanGameActivityAt(ctx, room.gameId) : 0,
  ]);
  return Math.max(
    room.updatedAt,
    latestMessage?._creationTime ?? 0,
    lastGameActivityAt,
    ...presence.map((row) => row.lastSeenAt),
  );
}

export const purgeStaleRooms = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const staleCutoffs = [
      ["closed", now],
      ["waiting", now - WAITING_ROOM_IDLE_MS],
      ["finished", now - PLAYED_ROOM_IDLE_MS],
      ["active", now - PLAYED_ROOM_IDLE_MS],
    ] as const;
    let budget = PURGE_BATCH_SIZE;
    for (const [status, cutoff] of staleCutoffs) {
      const rooms = await ctx.db
        .query("rooms")
        .withIndex("by_status_and_updated_at", (index) =>
          index.eq("status", status).lte("updatedAt", cutoff),
        )
        .take(ROOM_SCAN_LIMIT);
      for (const room of rooms) {
        const activeAt = await lastActivityAt(ctx, room);
        if (activeAt > cutoff) {
          await ctx.db.patch("rooms", room._id, { updatedAt: activeAt });
          continue;
        }
        budget = await purgeRoomDocuments(ctx, room, budget);
        if (budget === 0) break;
      }
      if (budget === 0 || rooms.length === ROOM_SCAN_LIMIT) {
        await ctx.scheduler.runAfter(0, internal.cleanup.purgeStaleRooms, {});
        return null;
      }
    }
    return null;
  },
});

export const purgeGame = internalMutation({
  args: {
    gameId: v.id("games"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("games", args.gameId))) return null;
    if ((await purgeGameDocuments(ctx, args.gameId, PURGE_BATCH_SIZE)) === 0) {
      await ctx.scheduler.runAfter(0, internal.cleanup.purgeGame, args);
    }
    return null;
  },
});
