import { v } from "convex/values";

import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { requireCurrentHexclaveUser } from "./hexclave/auth";
import { EVENT_HISTORY_LIMIT } from "./model/constants";
import { fail } from "./model/errors";
import { closeRoom, createRoomRecord, reconcileWaitingSeats, startRoomGame } from "./model/lobby";
import {
  normalizeChatMessage,
  normalizeDisplayName,
  uniqueDisplayName,
  validateGameSettings,
} from "./model/normalize";
import { clearPresence, findPresence, recordHeartbeat, requireActingHost } from "./model/presence";
import {
  canHostRemoveRoom,
  findHumanMembership,
  listSeats,
  nextOpenSeatIndex,
  otherHumans,
  requireCurrentSession,
  requireHost,
  requireHumanSeat,
  requireHumanSeatFromList,
  requireRoom,
  requireWaitingHost,
  roomSessionId,
} from "./model/roomQueries";
import { convertGameSeatToBot, releaseSeatToBot } from "./model/takeover";
import {
  baseGameSettingsValidator,
  botDifficultyValidator,
  chatMessageViewValidator,
  gameEventViewValidator,
  presenceViewValidator,
  roomSummaryValidator,
  roomViewValidator,
} from "./model/validators";
import { listLatestEvents, seatColor, toRoomView } from "./model/views";

const CHAT_HISTORY_LIMIT = 100;
const CHAT_COOLDOWN_MS = 700;
const RENAMED_SEAT_LIMIT = 50;

export const createRoom = mutation({
  args: {
    displayName: v.string(),
  },
  returns: v.object({ code: v.string() }),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const { code } = await createRoomRecord(ctx, user.id, args.displayName);
    return { code };
  },
});

export const claimLobbyHost = mutation({
  args: {
    code: v.string(),
    hostSeatId: v.string(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    if (room.status !== "waiting") fail("ROOM_STARTED", "Game has already started.");
    const seats = await listSeats(ctx, room._id);
    const seat = requireHumanSeatFromList(seats, user.id);
    requireCurrentSession(room, args.sessionId, seat);
    if (seat._id === room.hostSeatId) return null;
    if (args.hostSeatId !== room.hostSeatId) {
      fail("STALE_ROOM_SESSION", "The lobby already has a new host.");
    }
    await requireActingHost(ctx, room, seats, seat, "The lobby host is still here.");
    return null;
  },
});

function requireLobbyRevision(current: number | undefined, expected: number | undefined) {
  if (expected !== undefined && expected !== (current ?? 0)) {
    fail("STALE_LOBBY_SETTINGS", "The lobby settings or host have changed.");
  }
}

const lobbyConfigurationArgs = {
  botCount: v.number(),
  botDifficulty: botDifficultyValidator,
  code: v.string(),
  expectedLobbyRevision: v.optional(v.number()),
  sessionId: v.string(),
  settings: baseGameSettingsValidator,
};

export const updateLobbyConfiguration = mutation({
  args: lobbyConfigurationArgs,
  returns: v.number(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const { room, seat, seats } = await requireWaitingHost(
      ctx,
      args.code,
      user.id,
      "Only the room host can change lobby settings.",
    );
    requireCurrentSession(room, args.sessionId, seat);
    requireLobbyRevision(room.lobbyRevision, args.expectedLobbyRevision);
    validateGameSettings(args.settings);
    const lobbyRevision = (room.lobbyRevision ?? 0) + 1;
    await Promise.all([
      reconcileWaitingSeats(ctx, room, args.settings, args.botCount, seats),
      ctx.db.patch("rooms", room._id, {
        botDifficulty: args.botDifficulty,
        lobbyRevision,
        settings: args.settings,
        updatedAt: Date.now(),
      }),
    ]);
    return lobbyRevision;
  },
});

export const startGame = mutation({
  args: {
    ...lobbyConfigurationArgs,
    fillEmptySeatsWithBots: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    const seat = requireHumanSeatFromList(seats, user.id);
    requireHost(room, seat, "Only the room host can start the game.");
    if (room.status === "active") return null;
    requireCurrentSession(room, args.sessionId, seat);
    if (room.status === "finished") {
      fail("GAME_ALREADY_FINISHED", "Start a rematch to play again.");
    }

    const { botDifficulty, settings } = args;
    requireLobbyRevision(room.lobbyRevision, args.expectedLobbyRevision);
    validateGameSettings(settings);
    const botCount = args.fillEmptySeatsWithBots
      ? settings.maxPlayers - seats.filter((seat) => seat.kind === "human").length
      : args.botCount;
    const startingSeats = await reconcileWaitingSeats(ctx, room, settings, botCount, seats);
    await startRoomGame(ctx, { ...room, botDifficulty, settings }, startingSeats);
    return null;
  },
});

export const joinRoom = mutation({
  args: {
    code: v.string(),
    displayName: v.string(),
  },
  returns: v.object({ code: v.string(), rejoinable: v.boolean() }),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    if (seats.some((seat) => seat.authUserId === user.id)) {
      return { code: room.code, rejoinable: room.status !== "finished" };
    }
    if (room.kickedAuthUserIds.includes(user.id)) {
      fail("KICKED", "The host removed you from this room.");
    }
    if (room.status !== "waiting") fail("ROOM_STARTED", "Game has already started.");

    const displayName = normalizeDisplayName(args.displayName);
    const replacedBot =
      seats.length === room.settings.maxPlayers
        ? seats.filter((seat) => seat.kind === "bot").at(-1)
        : undefined;
    const seatIndex = replacedBot?.seatIndex ?? nextOpenSeatIndex(seats, room.settings.maxPlayers);
    if (replacedBot) await ctx.db.delete("seats", replacedBot._id);
    await ctx.db.insert("seats", {
      authUserId: user.id,
      displayName: uniqueDisplayName(
        displayName,
        seats.filter((seat) => seat !== replacedBot),
      ),
      kind: "human",
      roomId: room._id,
      seatIndex,
    });
    await ctx.db.patch("rooms", room._id, {
      ...(replacedBot ? { lobbyRevision: (room.lobbyRevision ?? 0) + 1 } : {}),
      updatedAt: Date.now(),
    });
    return { code: room.code, rejoinable: true };
  },
});

export const leaveRoom = mutation({
  args: {
    code: v.string(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return null;
    const { room, seat, seats } = membership;
    requireCurrentSession(room, args.sessionId, seat);
    const nextHost = otherHumans(seats, seat)[0];
    if (!nextHost) {
      await closeRoom(ctx, room);
      return null;
    }
    const isHost = seat._id === room.hostSeatId;

    if (room.status === "waiting") {
      await Promise.all([
        ctx.db.delete("seats", seat._id),
        clearPresence(ctx, room._id, user.id),
        ctx.db.patch("rooms", room._id, {
          ...(isHost
            ? { hostSeatId: nextHost._id, lobbyRevision: (room.lobbyRevision ?? 0) + 1 }
            : {}),
          updatedAt: Date.now(),
        }),
      ]);
      return null;
    }

    const handOverHost = isHost
      ? [ctx.db.patch("rooms", room._id, { hostSeatId: nextHost._id })]
      : [];
    if (room.status === "finished") {
      await Promise.all([releaseSeatToBot(ctx, room, seat, seats), ...handOverHost]);
      return null;
    }

    const hostText = isHost ? ` ${nextHost.displayName} is the host now.` : "";
    await Promise.all([
      convertGameSeatToBot(
        ctx,
        room,
        seat,
        seats,
        `${seat.displayName} left the game, so a bot is playing for them.${hostText}`,
      ),
      ...handOverHost,
    ]);
    return null;
  },
});

export const removeRoom = mutation({
  args: {
    code: v.string(),
    expectedLobbyRevision: v.optional(v.number()),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return null;
    const { room, seat, seats } = membership;
    requireHost(room, seat, "Only the host can remove this game.");
    requireCurrentSession(room, args.sessionId, seat);
    if (room.status === "waiting")
      requireLobbyRevision(room.lobbyRevision, args.expectedLobbyRevision);
    if (!canHostRemoveRoom(room, seats, seat)) {
      fail("ROOM_HAS_PLAYERS", "Other players are still in this game, so it can't be removed.");
    }
    await closeRoom(ctx, room);
    return null;
  },
});

export const replacePlayerWithBot = mutation({
  args: {
    code: v.string(),
    expectedLobbyRevision: v.optional(v.number()),
    sessionId: v.string(),
    targetSeatId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    const hostSeat = requireHumanSeatFromList(seats, user.id);
    requireHost(room, hostSeat, "Only the room host can replace a player with a bot.");
    requireCurrentSession(room, args.sessionId, hostSeat);
    if (room.status === "waiting")
      requireLobbyRevision(room.lobbyRevision, args.expectedLobbyRevision);

    const targetSeatId = ctx.db.normalizeId("seats", args.targetSeatId);
    const targetSeat = seats.find((seat) => seat._id === targetSeatId);
    if (!targetSeat) {
      fail("TARGET_SEAT_NOT_FOUND", "Target seat does not belong to this room.");
    }
    if (targetSeat._id === hostSeat._id) {
      fail("CANNOT_REPLACE_SELF", "The host cannot replace their own seat.");
    }
    if (targetSeat.kind !== "human") {
      fail("TARGET_NOT_HUMAN", "Target seat is not controlled by a human player.");
    }
    if (room.status === "finished") {
      fail("GAME_ALREADY_FINISHED", "A completed game cannot replace player control.");
    }

    if (room.status === "waiting") {
      await Promise.all([
        releaseSeatToBot(ctx, room, targetSeat, seats),
        ctx.db.patch("rooms", room._id, {
          kickedAuthUserIds: targetSeat.authUserId
            ? [...room.kickedAuthUserIds, targetSeat.authUserId]
            : room.kickedAuthUserIds,
          lobbyRevision: (room.lobbyRevision ?? 0) + 1,
          updatedAt: Date.now(),
        }),
      ]);
      return null;
    }

    await convertGameSeatToBot(
      ctx,
      room,
      targetSeat,
      seats,
      `${hostSeat.displayName} replaced ${targetSeat.displayName} with a bot.`,
    );
    return null;
  },
});

export const rematch = mutation({
  args: {
    code: v.string(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    const seat = requireHumanSeatFromList(seats, user.id);
    if (room.status === "waiting") return null;
    requireCurrentSession(room, args.sessionId, seat);
    if (room.status !== "finished") {
      fail("GAME_NOT_FINISHED", "A rematch can start once the game has finished.");
    }
    await requireActingHost(ctx, room, seats, seat, "Only the room host can start a rematch.");

    await Promise.all([
      ctx.db.patch("rooms", room._id, {
        gameId: undefined,
        lobbyNumber: (room.lobbyNumber ?? 0) + 1,
        status: "waiting",
        updatedAt: Date.now(),
      }),
      ...(room.gameId
        ? [ctx.scheduler.runAfter(0, internal.cleanup.purgeGame, { gameId: room.gameId })]
        : []),
    ]);
    return null;
  },
});

export const updateDisplayName = mutation({
  args: {
    code: v.optional(v.string()),
    displayName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const displayName = normalizeDisplayName(args.displayName);
    const seats = await ctx.db
      .query("seats")
      .withIndex("by_auth_user_id", (index) => index.eq("authUserId", user.id))
      .order("desc")
      .take(RENAMED_SEAT_LIMIT);
    if (args.code && seats.length === RENAMED_SEAT_LIMIT) {
      const current = await findHumanMembership(ctx, args.code, user.id);
      if (current && !seats.some((seat) => seat._id === current.seat._id)) {
        seats.push(current.seat);
      }
    }
    await Promise.all(
      seats.map(async (seat) => {
        const room = await ctx.db.get("rooms", seat.roomId);
        if (room?.status !== "waiting") return;
        const roomSeats = await listSeats(ctx, room._id);
        await ctx.db.patch("seats", seat._id, {
          displayName: uniqueDisplayName(
            displayName,
            roomSeats.filter((other) => other._id !== seat._id),
          ),
        });
      }),
    );
    return null;
  },
});

export const sendChatMessage = mutation({
  args: {
    body: v.string(),
    code: v.string(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seat = await requireHumanSeat(ctx, room._id, user.id);
    requireCurrentSession(room, args.sessionId, seat);
    const body = normalizeChatMessage(args.body);
    const lastMessage = await ctx.db
      .query("roomMessages")
      .withIndex("by_room_and_auth_user_id", (index) =>
        index.eq("roomId", room._id).eq("authUserId", user.id),
      )
      .order("desc")
      .first();
    if (lastMessage && Date.now() - lastMessage._creationTime < CHAT_COOLDOWN_MS) {
      fail("RATE_LIMITED", "You are sending messages too quickly.");
    }

    await ctx.db.insert("roomMessages", {
      authUserId: user.id,
      authorSeatId: seat._id,
      body,
      displayName: seat.displayName,
      roomId: room._id,
      seatIndex: seat.seatIndex,
    });
    return null;
  },
});

export const listChatMessages = query({
  args: {
    code: v.string(),
  },
  returns: v.array(chatMessageViewValidator),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return [];
    const messages = await ctx.db
      .query("roomMessages")
      .withIndex("by_room_id", (index) => index.eq("roomId", membership.room._id))
      .order("desc")
      .take(CHAT_HISTORY_LIMIT);
    return messages.reverse().map((message) => {
      const seatIndex =
        membership.seats.find(
          (seat) => seat._id === message.authorSeatId && seat.authUserId === message.authUserId,
        )?.seatIndex ?? message.seatIndex;
      return {
        body: message.body,
        displayName: message.displayName,
        id: message._id,
        isMine: message.authUserId === user.id,
        playerColor: seatColor(seatIndex),
        seatIndex,
        sentAt: message._creationTime,
      };
    });
  },
});

export const heartbeat = mutation({
  args: {
    code: v.string(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return null;
    const { room, seat, seats } = membership;
    requireCurrentSession(room, args.sessionId, seat);
    await recordHeartbeat(ctx, room._id, user.id, seats, Date.now());
    return null;
  },
});

export const listPresence = query({
  args: {
    code: v.string(),
  },
  returns: v.array(presenceViewValidator),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return [];
    const presence = await Promise.all(
      membership.seats.map(async (seat) => {
        if (seat.authUserId === undefined) return [];
        const seen = await findPresence(ctx, membership.room._id, seat.authUserId);
        return [{ lastSeenAt: seen?.lastSeenAt ?? seat._creationTime, seatIndex: seat.seatIndex }];
      }),
    );
    return presence.flat();
  },
});

export const listGameEvents = query({
  args: {
    code: v.string(),
  },
  returns: v.array(gameEventViewValidator),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership?.room.gameId) return [];
    return await listLatestEvents(ctx, membership.room.gameId, EVENT_HISTORY_LIMIT);
  },
});

export const getRoomSummary = query({
  args: {
    code: v.string(),
  },
  returns: v.union(v.null(), roomSummaryValidator),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return null;
    const { room, seat, seats } = membership;
    return {
      canRemove: seat._id === room.hostSeatId && canHostRemoveRoom(room, seats, seat),
      code: room.code,
      lobbyRevision: room.lobbyRevision ?? 0,
      sessionId: roomSessionId(room, seat),
      status: room.status,
    };
  },
});

export const getRoom = query({
  args: {
    code: v.string(),
  },
  returns: v.union(v.null(), roomViewValidator),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const membership = await findHumanMembership(ctx, args.code, user.id);
    if (!membership) return null;
    return await toRoomView(ctx, membership.room, membership.seat, membership.seats);
  },
});
