import type { PlayerGameView, PrivatePlayerState } from "@settersaga/game";
import cupIcon from "@iconify-icons/solar/cup-star-bold";
import { Icon } from "@iconify/react/offline";

import { Button } from "@/components/ui/button";
import type { BoardBuildMode } from "@/lib/game/board-canvas-model";
import type { SendCommand } from "@/lib/game/command-errors";
import { getActionDockLockReason } from "@/lib/game/dock-actions";

import { BuildActions } from "./build-actions";
import { StealChooser } from "./steal-chooser";
import { TurnClock, TurnControl } from "./turn-control";

export function CommandDock({
  botThinking,
  buildMode,
  game,
  isPaused,
  me,
  nextActionAt,
  onBuildMode,
  onCommand,
  onPausedAction,
  onShowResults,
  onTradeOpen,
  pausedRemainingMs,
  pending,
  tradeSuspended,
}: {
  botThinking: boolean;
  buildMode: BoardBuildMode;
  game: PlayerGameView;
  isPaused: boolean;
  me: PrivatePlayerState;
  nextActionAt?: number;
  onBuildMode(mode: BoardBuildMode): void;
  onCommand: SendCommand;
  onPausedAction(): void;
  onShowResults?: () => void;
  onTradeOpen(): void;
  pausedRemainingMs?: number;
  pending: boolean;
  tradeSuspended: boolean;
}) {
  const legal = game.legalActions;
  const phase = game.phase;

  if (phase.kind === "finished") {
    return onShowResults ? (
      <div className="game-turn-slot" data-finished>
        <Button autoFocus onClick={onShowResults} size="game-lg" variant="game-gold">
          <Icon aria-hidden="true" icon={cupIcon} />
          Show results
        </Button>
      </div>
    ) : null;
  }

  const choosingVictim =
    legal.isRequiredActor && legal.discardCount === null && phase.kind === "steal";
  const showsClock = legal.discardCount === null;
  const waitingForDiscards =
    phase.kind === "discard" &&
    phase.pending.some(({ playerId }) =>
      game.players.some((player) => player.id === playerId && !player.isBot),
    );

  return (
    <>
      {choosingVictim ? (
        <StealChooser game={game} onCommand={onCommand} pending={pending} />
      ) : (
        <BuildActions
          buildMode={buildMode}
          game={game}
          isPaused={isPaused}
          lockReason={getActionDockLockReason(game)}
          me={me}
          onBuildMode={onBuildMode}
          onCommand={onCommand}
          onPausedAction={onPausedAction}
          onTradeOpen={onTradeOpen}
          pending={pending}
          tradeSuspended={tradeSuspended}
        />
      )}
      <div className="game-turn-slot">
        {showsClock ? (
          <TurnClock
            botThinking={botThinking}
            clockKind={waitingForDiscards ? "discard" : "turn"}
            durationMs={game.settings.turnTimerSeconds * 1_000}
            isPaused={isPaused}
            nextActionAt={nextActionAt}
            pausedRemainingMs={pausedRemainingMs}
          />
        ) : null}
        <TurnControl
          game={game}
          isPaused={isPaused}
          onCommand={onCommand}
          onPausedAction={onPausedAction}
          pending={pending}
        />
      </div>
    </>
  );
}
