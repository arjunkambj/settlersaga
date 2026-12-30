import {
  applyCommand,
  assertGameState,
  chooseAutomatedCommand,
  chooseFallbackCommand,
} from "@settersaga/game";
import type { GameCommand, GameState } from "@settersaga/game";
import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { commandText } from "./model/commands";
import { fail } from "./model/errors";
import { pauseGameRecord, persistAppliedCommand } from "./model/gameRecords";
import { requiredAutomatedActor } from "./model/scheduling";
import { parseGameState } from "./model/storage";
import type { GameDoc } from "./model/types";

const SOLO_GAME_ABANDONED_AFTER_MS = 5 * 60_000;

type CommandChooser = (state: GameState, playerId: string) => GameCommand;

const MOVE_CHOOSERS: readonly CommandChooser[] = [chooseAutomatedCommand, chooseFallbackCommand];

export function chooseAutomatedMove(
  state: GameState,
  playerId: string,
  choosers = MOVE_CHOOSERS,
): { command: GameCommand; nextState: GameState } | null {
  for (const choose of choosers) {
    try {
      const command = choose(state, playerId);
      const nextState = applyCommand(state, playerId, command);
      assertGameState(nextState);
      return { command, nextState };
    } catch (error) {
      console.error(`Automated move for ${playerId} failed`, error);
    }
  }
  return null;
}

function isAbandonedSoloGame(game: GameDoc, state: GameState, now: number): boolean {
  return (
    game.lastHumanActionAt !== undefined &&
    now - game.lastHumanActionAt > SOLO_GAME_ABANDONED_AFTER_MS &&
    state.players.filter((player) => !player.isBot).length === 1
  );
}

export const runAutomatedAction = internalMutation({
  args: {
    automationToken: v.number(),
    gameId: v.id("games"),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const game = await ctx.db.get("games", args.gameId);
    if (!game || game.status !== "active" || game.automationToken !== args.automationToken) {
      return null;
    }
    const state = parseGameState(game.stateJson);
    const turnExpired = game.turnDeadlineAt !== undefined && Date.now() >= game.turnDeadlineAt;
    const actor = requiredAutomatedActor(state, turnExpired);
    if (!actor) return null;

    const actorSeatId = ctx.db.normalizeId("seats", actor.playerId);
    const actorSeat = actorSeatId ? await ctx.db.get("seats", actorSeatId) : null;
    if (!actorSeat || actorSeat.roomId !== game.roomId) {
      fail("CORRUPT_GAME_STATE", "Automated actor does not own a room seat.");
    }

    if (!actor.isBot && isAbandonedSoloGame(game, state, Date.now())) {
      await pauseGameRecord(ctx, game, {
        actorSeatId: actorSeat._id,
        text: `${actorSeat.displayName} stepped away, so the game paused.`,
      });
      return null;
    }

    const move = chooseAutomatedMove(state, actor.playerId);
    if (!move) {
      if (actor.isBot) {
        await pauseGameRecord(ctx, game, {
          actorSeatId: actorSeat._id,
          text: `${actorSeat.displayName} couldn't make a move, so the game paused.`,
        });
      } else {
        await ctx.db.patch("games", game._id, {
          discardDeadlineAt: undefined,
          nextActionAt: undefined,
          turnDeadlineAt: state.phase.kind === "discard" ? game.turnDeadlineAt : undefined,
        });
      }
      return null;
    }

    const actionText = commandText(move.command, actor.playerId, state, move.nextState);
    await persistAppliedCommand(ctx, {
      actorSeatId: actorSeat._id,
      command: move.command,
      game,
      jobConsumed: true,
      nextState: move.nextState,
      state,
      text: actor.isBot ? actionText : `${actorSeat.displayName} timed out. ${actionText}`,
    });
    return null;
  },
});
