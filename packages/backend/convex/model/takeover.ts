import type { GameState } from "@settersaga/game";

import { insertSystemEvent, requireRoomGame } from "./gameRecords";
import { createBotDisplayName } from "./lobby";
import { clearPresence } from "./presence";
import { resumedRemainingMs, scheduleNextAutomatedAction } from "./scheduling";
import { parseGameState, serializeGameState } from "./storage";
import type { RoomDoc, SeatDoc, WriteCtx } from "./types";

export async function releaseSeatToBot(
  ctx: WriteCtx,
  room: RoomDoc,
  seat: SeatDoc,
  seats: readonly SeatDoc[],
): Promise<string> {
  const displayName = createBotDisplayName(room._id, seat.seatIndex, seats);
  await Promise.all([
    ctx.db.patch("seats", seat._id, {
      authUserId: undefined,
      displayName,
      isAway: undefined,
      kind: "bot",
    }),
    clearPresence(ctx, room._id, seat.authUserId),
  ]);
  return displayName;
}

export async function convertGameSeatToBot(
  ctx: WriteCtx,
  room: RoomDoc,
  seat: SeatDoc,
  seats: readonly SeatDoc[],
  text: string,
): Promise<void> {
  const game = await requireRoomGame(ctx, room);
  const state = parseGameState(game.stateJson);
  const displayName = await releaseSeatToBot(ctx, room, seat, seats);
  const nextState: GameState = {
    ...state,
    players: state.players.map((player) =>
      player.id === seat._id
        ? { ...player, botDifficulty: room.botDifficulty, displayName, isBot: true }
        : player,
    ),
  };
  const now = Date.now();
  const schedule =
    game.status === "paused"
      ? { pausedDiscardRemainingMs: resumedRemainingMs(game, state).discardRemainingMs }
      : await scheduleNextAutomatedAction(ctx, game, nextState, now, {
          discardDeadlineAt: game.discardDeadlineAt,
          jobConsumed: false,
          nextActionAt: game.nextActionAt,
          state,
          turnDeadlineAt: game.turnDeadlineAt,
        });
  await Promise.all([
    ctx.db.patch("games", game._id, {
      ...schedule,
      lastHumanActionAt: now,
      stateJson: serializeGameState(nextState),
    }),
    insertSystemEvent(ctx, game, { actorSeatId: seat._id, kind: "bot_control_started", text }),
  ]);
}
