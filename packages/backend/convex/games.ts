import { GameRuleError, applyCommand as applyGameCommand } from "@settersaga/game";
import type { GameCommand, GameState } from "@settersaga/game";
import { v } from "convex/values";

import { mutation } from "./_generated/server";
import { requireCurrentHexclaveUser } from "./hexclave/auth";
import { commandText, serializeCommand } from "./model/commands";
import { MAX_SEATS } from "./model/constants";
import { fail } from "./model/errors";
import {
  insertSystemEvent,
  pauseGameRecord,
  persistAppliedCommand,
  requireRoomGame,
} from "./model/gameRecords";
import { createRoomRecord, reconcileWaitingSeats, startRoomGame } from "./model/lobby";
import { validateClientActionId, validateGameSettings } from "./model/normalize";
import { requireActingHost } from "./model/presence";
import {
  listSeats,
  requireHumanSeat,
  requireHumanSeatFromList,
  requireRoom,
} from "./model/roomQueries";
import { humanActionDeadlineAt, resumeAutomatedActionSchedule } from "./model/scheduling";
import { parseGameState } from "./model/storage";
import type { GameDoc, ReadCtx } from "./model/types";
import {
  baseGameSettingsValidator,
  botDifficultyValidator,
  commandValidator,
} from "./model/validators";

const TRADE_ANSWERS: ReadonlySet<string> = new Set(["respond_trade", "counter_trade"]);
const CONCURRENT_ANSWER_COMMANDS: ReadonlyMap<GameCommand["kind"], ReadonlySet<string>> = new Map([
  ["discard", new Set(["discard"])],
  ["respond_trade", TRADE_ANSWERS],
  ["counter_trade", TRADE_ANSWERS],
  ["confirm_trade", TRADE_ANSWERS],
  ["cancel_trade", TRADE_ANSWERS],
]);

async function missedOnlyConcurrentAnswers(
  ctx: ReadCtx,
  game: GameDoc,
  command: GameCommand,
  expectedActionNumber: number,
): Promise<boolean> {
  const answersBeside = CONCURRENT_ANSWER_COMMANDS.get(command.kind);
  const gap = game.revision - expectedActionNumber;
  if (
    !answersBeside ||
    !Number.isSafeInteger(expectedActionNumber) ||
    expectedActionNumber < 0 ||
    gap < 1 ||
    gap >= MAX_SEATS
  ) {
    return false;
  }
  const missed = await ctx.db
    .query("gameActions")
    .withIndex("by_game_and_after_revision", (index) =>
      index.eq("gameId", game._id).gt("afterRevision", expectedActionNumber),
    )
    .take(gap + 1);
  return (
    missed.length === gap &&
    missed.every(
      (action, index) =>
        action.afterRevision === expectedActionNumber + index + 1 &&
        answersBeside.has(action.eventKind) &&
        (command.kind !== "confirm_trade" || action.actorSeatId !== command.partnerPlayerId),
    )
  );
}

export const createQuickGame = mutation({
  args: {
    botDifficulty: botDifficultyValidator,
    displayName: v.string(),
    settings: baseGameSettingsValidator,
  },
  returns: v.object({ code: v.string() }),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    validateGameSettings(args.settings);
    const { code, room, seat } = await createRoomRecord(
      ctx,
      user.id,
      args.displayName,
      args.settings,
      args.botDifficulty,
    );
    const seats = await reconcileWaitingSeats(
      ctx,
      room,
      args.settings,
      args.settings.maxPlayers - 1,
      [seat],
    );
    await startRoomGame(ctx, room, seats);
    return { code };
  },
});

const pauseControlArgs = {
  code: v.string(),
  expectedPauseNumber: v.optional(v.number()),
  sessionId: v.string(),
};

function requireCurrentPause(game: GameDoc, expectedPauseNumber?: number): void {
  if (expectedPauseNumber !== undefined && expectedPauseNumber !== (game.pauseNumber ?? 0)) {
    fail("STALE_ACTION_NUMBER", "The game has been paused again since this request was sent.");
  }
}

export const pauseGame = mutation({
  args: pauseControlArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    const seat = requireHumanSeatFromList(seats, user.id);
    const game = await requireRoomGame(ctx, room, args.sessionId);
    if (game.status === "paused") return null;
    if (game.status === "finished") fail("GAME_ALREADY_FINISHED", "Game has already finished.");
    requireCurrentPause(game, args.expectedPauseNumber);
    await requireActingHost(ctx, room, seats, seat, "Only the room host can pause the game.");

    await pauseGameRecord(ctx, game, {
      actorSeatId: seat._id,
      byHuman: true,
      text: `${seat.displayName} paused the game.`,
    });
    return null;
  },
});

export const resumeGame = mutation({
  args: pauseControlArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seats = await listSeats(ctx, room._id);
    const seat = requireHumanSeatFromList(seats, user.id);
    const game = await requireRoomGame(ctx, room, args.sessionId);
    if (game.status === "active") return null;
    if (game.status === "finished") fail("GAME_ALREADY_FINISHED", "Game has already finished.");
    requireCurrentPause(game, args.expectedPauseNumber);
    await requireActingHost(ctx, room, seats, seat, "Only the room host can resume the game.");

    const state = parseGameState(game.stateJson);
    const now = Date.now();
    const schedule = await resumeAutomatedActionSchedule(ctx, game, state, now);
    await Promise.all([
      ctx.db.patch("games", game._id, {
        ...schedule,
        lastHumanActionAt: now,
        pausedDiscardRemainingMs: undefined,
        pausedNextActionRemainingMs: undefined,
        pausedTurnDeadlineRemainingMs: undefined,
        status: "active",
      }),
      insertSystemEvent(ctx, game, {
        actorSeatId: seat._id,
        kind: "game_resumed",
        text: `${seat.displayName} resumed the game.`,
      }),
    ]);
    return null;
  },
});

export const applyCommand = mutation({
  args: {
    clientActionId: v.string(),
    code: v.string(),
    command: commandValidator,
    expectedActionNumber: v.number(),
    sessionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const room = await requireRoom(ctx, args.code);
    const seat = await requireHumanSeat(ctx, room._id, user.id);
    const game = await requireRoomGame(ctx, room, args.sessionId);
    validateClientActionId(args.clientActionId);
    const command: GameCommand = args.command;

    const existingAction = await ctx.db
      .query("gameActions")
      .withIndex("by_game_and_client_action_id", (index) =>
        index.eq("gameId", game._id).eq("clientActionId", args.clientActionId),
      )
      .unique();
    if (existingAction) {
      if (
        existingAction.actorSeatId !== seat._id ||
        existingAction.commandJson !== serializeCommand(command)
      ) {
        fail("CLIENT_ACTION_CONFLICT", "Client action ID was already used for another command.");
      }
      return null;
    }

    if (game.status === "paused") fail("GAME_PAUSED", "The game is paused.");
    if (game.status === "finished") fail("GAME_ALREADY_FINISHED", "Game has already finished.");
    if (
      args.expectedActionNumber !== game.revision &&
      !(await missedOnlyConcurrentAnswers(ctx, game, command, args.expectedActionNumber))
    ) {
      fail(
        "STALE_ACTION_NUMBER",
        `Expected action ${args.expectedActionNumber}, but the game is at action ${game.revision}.`,
      );
    }

    const state = parseGameState(game.stateJson);
    const deadlineAt = humanActionDeadlineAt(state, game);
    if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
      fail("STALE_ACTION_NUMBER", "Time ran out for this move.");
    }
    let nextState: GameState;
    try {
      nextState = applyGameCommand(state, seat._id, command);
    } catch (error) {
      if (error instanceof GameRuleError) fail(error.code, error.message);
      throw error;
    }

    await persistAppliedCommand(ctx, {
      actorSeatId: seat._id,
      clientActionId: args.clientActionId,
      command,
      game,
      jobConsumed: false,
      nextState,
      state,
      text: commandText(command, seat._id, state, nextState),
    });
    return null;
  },
});
