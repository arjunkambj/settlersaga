import {
  PLAYER_COLORS,
  toPlayerView,
  type GameCommand,
  type GameState,
  type PlayerColor,
} from "@settersaga/game";

import { commandTargetPlayerId } from "./commands";
import { RECENT_EVENT_LIMIT } from "./constants";
import { fail } from "./errors";
import { canHostRemoveRoom, roomSessionId } from "./roomQueries";
import { requiredAutomatedActor, resumedRemainingMs } from "./scheduling";
import { parseGameState } from "./storage";
import type { GameDoc, GameEventView, GameId, ReadCtx, RoomDoc, RoomView, SeatDoc } from "./types";

export function seatColor(seatIndex: number): PlayerColor {
  const color = PLAYER_COLORS[seatIndex];
  if (!color) fail("CORRUPT_GAME_STATE", `Seat ${seatIndex} has no player color.`);
  return color;
}

export async function listLatestEvents(
  ctx: ReadCtx,
  gameId: GameId,
  limit: number,
): Promise<GameEventView[]> {
  const events = await ctx.db
    .query("gameActions")
    .withIndex("by_game_and_after_revision", (index) => index.eq("gameId", gameId))
    .order("desc")
    .take(limit);
  return events.reverse().map((event) => {
    const targetPlayerId =
      event.eventKind === "confirm_trade" && event.commandJson
        ? commandTargetPlayerId(JSON.parse(event.commandJson) as GameCommand)
        : undefined;
    return {
      actorPlayerId: event.actorSeatId,
      createdAt: event._creationTime,
      id: event._id,
      kind: event.eventKind,
      ...(targetPlayerId ? { targetPlayerId } : {}),
      text: event.text,
    };
  });
}

function pausedClockMs(game: GameDoc, state: GameState): number | undefined {
  const { discardRemainingMs, turnDeadlineMs } = resumedRemainingMs(game, state);
  return discardRemainingMs ?? turnDeadlineMs;
}

export async function toRoomView(
  ctx: ReadCtx,
  room: RoomDoc,
  viewerSeat: SeatDoc,
  seats: readonly SeatDoc[],
): Promise<RoomView> {
  const isHost = viewerSeat._id === room.hostSeatId;
  const base: RoomView = {
    botDifficulty: room.botDifficulty,
    botThinking: false,
    canRemove: isHost && canHostRemoveRoom(room, seats, viewerSeat),
    code: room.code,
    events: [],
    isHost,
    isPaused: false,
    members: seats.map((member) => ({
      controller: member.kind === "bot" ? "bot" : "player",
      displayName: member.displayName,
      id: member._id,
      isAway: member.isAway ?? false,
      isViewer: member._id === viewerSeat._id,
      playerColor: seatColor(member.seatIndex),
      role: member._id === room.hostSeatId ? "host" : "player",
      seatIndex: member.seatIndex,
    })),
    sessionId: roomSessionId(room, viewerSeat),
    settings: room.settings,
    status: room.status,
  };
  if (!room.gameId) return base;

  const [game, events] = await Promise.all([
    ctx.db.get("games", room.gameId),
    listLatestEvents(ctx, room.gameId, RECENT_EVENT_LIMIT),
  ]);
  if (!game) fail("CORRUPT_GAME_STATE", "Room points to a missing game.");
  const state = parseGameState(game.stateJson);
  const isPaused = game.status === "paused";
  const actor = requiredAutomatedActor(state);
  const discardDeadlineAt =
    game.discardDeadlineAt ??
    (state.phase.kind === "discard" && actor?.isBot === false ? game.nextActionAt : undefined);
  const humanDeadlineAt = discardDeadlineAt ?? game.turnDeadlineAt;
  return {
    ...base,
    botThinking:
      game.status === "active" &&
      humanDeadlineAt === undefined &&
      actor?.isBot === true &&
      game.nextActionAt !== undefined,
    events,
    gameJson: JSON.stringify(toPlayerView(state, viewerSeat._id)),
    isPaused,
    nextActionAt: humanDeadlineAt ?? game.nextActionAt,
    pausedRemainingMs: isPaused ? pausedClockMs(game, state) : undefined,
  };
}
