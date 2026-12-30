import { getRequiredPlayerIds } from "@settersaga/game";
import type { BaseGameSettings, GameState } from "@settersaga/game";

import { internal } from "../_generated/api";
import type { GameDoc, WriteCtx } from "./types";

export const BOT_ACTION_DELAY_MS = 950;

export interface AutomatedActor {
  isBot: boolean;
  playerId: string;
}

interface HumanDeadline {
  actorPlayerId: string;
  deadlineAt: number;
  turnId: string;
}

interface SchedulingContext {
  discardDeadlineAt?: number;
  previousHumanDeadline?: HumanDeadline;
  turnDeadlineAt?: number;
  turnId?: string;
}

interface ScheduleTimes {
  discardDeadlineAt?: number;
  nextActionAt?: number;
  turnDeadlineAt?: number;
}

interface GameSchedule extends ScheduleTimes {
  automationJobId?: GameDoc["automationJobId"];
  automationToken: number;
}

interface PreviousSchedule extends ScheduleTimes {
  state: GameState;
  jobConsumed: boolean;
}

type AutomationGame = Pick<GameDoc, "_id" | "automationJobId" | "automationToken" | "nextActionAt">;
type PausedClocks = Pick<
  GameDoc,
  "pausedDiscardRemainingMs" | "pausedNextActionRemainingMs" | "pausedTurnDeadlineRemainingMs"
>;

export function logicalTurnId(state: GameState): string {
  if (state.phase.kind === "setup_settlement" || state.phase.kind === "setup_road") {
    return `setup:${state.phase.setupIndex}`;
  }
  return `turn:${state.turnNumber}:${state.activePlayerId}`;
}

export function requiredAutomatedActor(
  state: GameState,
  turnExpired = false,
): AutomatedActor | null {
  if (turnExpired && state.phase.kind === "build_and_trade") return activeTurnOwner(state);
  const requiredPlayerIds = getRequiredPlayerIds(state);
  const playersById = new Map(state.players.map((player) => [player.id, player]));
  const playerId =
    requiredPlayerIds.find((requiredPlayerId) => playersById.get(requiredPlayerId)?.isBot) ??
    requiredPlayerIds[0];
  const player = playerId ? playersById.get(playerId) : undefined;
  return player ? { isBot: player.isBot, playerId: player.id } : null;
}

function activeTurnOwner(state: GameState): AutomatedActor | null {
  if (state.phase.kind === "finished") return null;
  const player = state.players.find((candidate) => candidate.id === state.activePlayerId);
  return player ? { isBot: player.isBot, playerId: player.id } : null;
}

function hasTimedHumanDiscard(state: GameState): boolean {
  return (
    state.phase.kind === "discard" &&
    state.settings.turnTimerSeconds > 0 &&
    state.phase.pending.some(({ playerId }) =>
      state.players.some((player) => player.id === playerId && !player.isBot),
    )
  );
}

function sharedDiscardDeadlineAt(
  times: ScheduleTimes,
  actor: AutomatedActor | null,
): number | undefined {
  return times.discardDeadlineAt ?? (actor?.isBot === false ? times.nextActionAt : undefined);
}

export function humanActionDeadlineAt(
  state: GameState,
  times: ScheduleTimes,
  actor?: AutomatedActor | null,
): number | undefined {
  if (!hasTimedHumanDiscard(state)) return times.turnDeadlineAt;
  return sharedDiscardDeadlineAt(times, actor ?? requiredAutomatedActor(state));
}

export function nextTurnDeadlineAt(
  activePlayer: AutomatedActor | null,
  settings: BaseGameSettings,
  now: number,
  turnId: string,
  previous?: HumanDeadline,
): number | undefined {
  if (!activePlayer || activePlayer.isBot || settings.turnTimerSeconds === 0) {
    return undefined;
  }
  return previous?.actorPlayerId === activePlayer.playerId && previous.turnId === turnId
    ? previous.deadlineAt
    : now + settings.turnTimerSeconds * 1_000;
}

export function nextScheduledActionAt(
  actor: AutomatedActor | null,
  settings: BaseGameSettings,
  now: number,
  context: SchedulingContext = {},
): number | undefined {
  if (!actor) {
    return undefined;
  }
  if (actor.isBot) {
    return Math.min(
      now + BOT_ACTION_DELAY_MS,
      context.turnDeadlineAt ?? Infinity,
      context.discardDeadlineAt ?? Infinity,
    );
  }
  if (settings.turnTimerSeconds === 0) {
    return undefined;
  }
  const deadline = context.discardDeadlineAt ?? context.turnDeadlineAt;
  if (deadline !== undefined) return deadline;
  return context.previousHumanDeadline?.actorPlayerId === actor.playerId &&
    context.previousHumanDeadline.turnId === context.turnId
    ? context.previousHumanDeadline.deadlineAt
    : now + settings.turnTimerSeconds * 1_000;
}

export function planNextSchedule(
  state: GameState,
  now: number,
  previous?: PreviousSchedule,
): ScheduleTimes & { keepsPendingJob: boolean } {
  const actor = requiredAutomatedActor(state);
  const turnId = logicalTurnId(state);
  const before = previous && {
    ...previous,
    actor: requiredAutomatedActor(previous.state),
    turnId: logicalTurnId(previous.state),
  };
  const turnDeadlineAt = nextTurnDeadlineAt(
    activeTurnOwner(state),
    state.settings,
    now,
    turnId,
    before?.turnDeadlineAt === undefined
      ? undefined
      : {
          actorPlayerId: before.state.activePlayerId,
          deadlineAt: before.turnDeadlineAt,
          turnId: before.turnId,
        },
  );
  const previousDiscardDeadlineAt =
    before?.state.phase.kind === "discard"
      ? sharedDiscardDeadlineAt(before, before.actor)
      : undefined;
  const discardDeadlineAt = hasTimedHumanDiscard(state)
    ? (previousDiscardDeadlineAt ?? now + state.settings.turnTimerSeconds * 1_000)
    : undefined;
  const nextActionAt = nextScheduledActionAt(actor, state.settings, now, {
    discardDeadlineAt,
    previousHumanDeadline:
      before?.actor && !before.actor.isBot && before.nextActionAt !== undefined
        ? {
            actorPlayerId: before.actor.playerId,
            deadlineAt: before.nextActionAt,
            turnId: before.turnId,
          }
        : undefined,
    turnDeadlineAt,
    turnId,
  });
  const keepsPendingJob =
    before !== undefined &&
    !before.jobConsumed &&
    before.nextActionAt === nextActionAt &&
    before.actor?.playerId === actor?.playerId &&
    (before.state.actionNumber === state.actionNumber ||
      (actor?.isBot === false && before.turnId === turnId));
  return { discardDeadlineAt, keepsPendingJob, nextActionAt, turnDeadlineAt };
}

export function resumedRemainingMs(
  game: PausedClocks,
  state: GameState,
): { discardRemainingMs?: number; nextActionMs?: number; turnDeadlineMs?: number } {
  const activePlayer = activeTurnOwner(state);
  const actor = requiredAutomatedActor(state);
  const turnDeadlineMs =
    activePlayer && !activePlayer.isBot ? game.pausedTurnDeadlineRemainingMs : undefined;
  const discardRemainingMs = hasTimedHumanDiscard(state)
    ? (game.pausedDiscardRemainingMs ??
      (actor?.isBot ? state.settings.turnTimerSeconds * 1_000 : game.pausedNextActionRemainingMs))
    : undefined;
  const nextActionMs = actor?.isBot
    ? Math.min(BOT_ACTION_DELAY_MS, turnDeadlineMs ?? Infinity, discardRemainingMs ?? Infinity)
    : (discardRemainingMs ?? game.pausedNextActionRemainingMs);
  return { discardRemainingMs, nextActionMs, turnDeadlineMs };
}

export function resumedScheduleTimes(
  game: PausedClocks,
  state: GameState,
  now: number,
): ScheduleTimes {
  const { discardRemainingMs, nextActionMs, turnDeadlineMs } = resumedRemainingMs(game, state);
  const fromNow = (remainingMs: number | undefined) =>
    remainingMs === undefined ? undefined : now + remainingMs;
  return {
    discardDeadlineAt: fromNow(discardRemainingMs),
    nextActionAt: fromNow(nextActionMs),
    turnDeadlineAt: fromNow(turnDeadlineMs),
  };
}

async function replaceAutomationJob(
  ctx: WriteCtx,
  game: AutomationGame,
  times: ScheduleTimes,
  { jobConsumed }: { jobConsumed: boolean },
): Promise<GameSchedule> {
  const automationToken = game.automationToken + 1;
  if (!jobConsumed && game.automationJobId && game.nextActionAt !== undefined) {
    await ctx.scheduler.cancel(game.automationJobId);
  }
  const automationJobId =
    times.nextActionAt === undefined
      ? undefined
      : await ctx.scheduler.runAt(times.nextActionAt, internal.automation.runAutomatedAction, {
          automationToken,
          gameId: game._id,
        });
  return { ...times, automationJobId, automationToken };
}

export async function scheduleNextAutomatedAction(
  ctx: WriteCtx,
  game: AutomationGame,
  state: GameState,
  now: number,
  previous?: PreviousSchedule,
): Promise<GameSchedule> {
  const { keepsPendingJob, ...times } = planNextSchedule(state, now, previous);
  return keepsPendingJob
    ? { ...times, automationJobId: game.automationJobId, automationToken: game.automationToken }
    : await replaceAutomationJob(ctx, game, times, {
        jobConsumed: previous?.jobConsumed ?? false,
      });
}

export async function resumeAutomatedActionSchedule(
  ctx: WriteCtx,
  game: AutomationGame & PausedClocks,
  state: GameState,
  now: number,
): Promise<GameSchedule> {
  return await replaceAutomationJob(ctx, game, resumedScheduleTimes(game, state, now), {
    jobConsumed: false,
  });
}
