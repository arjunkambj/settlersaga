import {
  BUILD_COSTS,
  DEVELOPMENT_CARD_COST,
  type PlayerGameView,
  type PrivatePlayerState,
  type ResourceInventory,
} from "@settersaga/game";
import checkIcon from "@iconify-icons/solar/check-circle-bold";
import { Icon } from "@iconify/react/offline";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

import { ACTION_ICON_ASSET_PATHS } from "@/constants/game/card-assets";
import type { BoardBuildMode } from "@/lib/game/board-canvas-model";
import type { SendCommand } from "@/lib/game/command-errors";
import {
  BUILD_PIECE_RULES,
  getBuildTileStatus,
  getDevelopmentCardTileStatus,
  type ActionTileStatus,
} from "@/lib/game/dock-actions";
import { formatInventory } from "@/lib/game/resources";

import { ActionTile, TileArt, type ActionTileState } from "./action-tile";
import { CostPips } from "./dock-resource";
import { TradeCenter } from "./trade-center";
import { DOCK_ROW_QUERY, useMediaQuery } from "./use-media-query";

const BUILD_PIECES_ID = "game-build-pieces";
const CALLOUT_DURATION_MS = 2_400;
const PLACING_LABEL = "Pick a spot";
const PAUSED_WORDS = "Game paused";

function lowerFirst(text: string): string {
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

function getTileView(
  panelLock: string | undefined,
  paused: boolean,
  status: ActionTileStatus,
  readyWords: string,
): { lockReason: string | null; state: ActionTileState; words: string } {
  const own = status.kind === "ready" ? readyWords : status.reason;
  const say = (...sentences: string[]) => lowerFirst(sentences.join(". "));
  if (panelLock) {
    return {
      lockReason: panelLock,
      state: { kind: "quiet" },
      words: status.kind === "ready" ? say(panelLock) : say(panelLock, own),
    };
  }
  if (paused) {
    return { lockReason: null, state: { kind: "quiet" }, words: say(PAUSED_WORDS, own) };
  }
  switch (status.kind) {
    case "ready":
      return { lockReason: null, state: { kind: "ready" }, words: say(own) };
    case "short":
      return { lockReason: status.reason, state: { kind: "short" }, words: say(own) };
    case "blocked":
      return {
        lockReason: status.reason,
        state: { kind: "locked", note: status.note },
        words: say(own),
      };
  }
}

const SETUP_STEPS = [
  { id: "settlement-1", label: "Settlement", piece: "settlement" },
  { id: "road-1", label: "Road", piece: "road" },
  { id: "settlement-2", label: "Settlement", piece: "settlement" },
  { id: "road-2", label: "Road", piece: "road" },
] as const;

function SetupSteps({ game }: { game: PlayerGameView }) {
  const viewerId = game.viewerPlayerId;
  const placed =
    game.board.buildings.filter((building) => building.playerId === viewerId).length +
    game.board.roads.filter((road) => road.playerId === viewerId).length;
  const isViewerTurn = game.activePlayerId === viewerId && game.legalActions.isRequiredActor;
  return (
    <div className="game-build-setup">
      <p className="game-build-setup-lead">
        <strong>Opening round</strong>
        <span>Everyone places two settlements, each with a road.</span>
      </p>
      <ol aria-label="Your opening pieces" className="game-setup-steps">
        {SETUP_STEPS.map((step, index) => {
          const state = index < placed ? "done" : index === placed && isViewerTurn ? "now" : "next";
          return (
            <li
              aria-current={state === "now" ? "step" : undefined}
              className="game-setup-step"
              data-step={state}
              key={step.id}
            >
              <span aria-hidden="true" className="game-setup-step-number">
                {state === "done" ? <Icon icon={checkIcon} /> : index + 1}
              </span>
              <Image
                alt=""
                className="game-setup-step-art"
                draggable={false}
                height={512}
                sizes="2.5rem"
                src={ACTION_ICON_ASSET_PATHS[step.piece]}
                width={512}
              />
              <span className="game-setup-step-label">{step.label}</span>
              <span className="sr-only">
                {state === "done" ? ", placed" : state === "now" ? ", place it now" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function isSetupPhase(game: PlayerGameView): boolean {
  return game.phase.kind === "setup_settlement" || game.phase.kind === "setup_road";
}

export function BuildActions({
  buildMode,
  game,
  isPaused,
  lockReason,
  me,
  onBuildMode,
  onCommand,
  onPausedAction,
  onTradeOpen,
  pending,
  tradeSuspended,
}: {
  buildMode: BoardBuildMode;
  game: PlayerGameView;
  isPaused: boolean;
  lockReason: string | undefined;
  me: PrivatePlayerState;
  onBuildMode(mode: BoardBuildMode): void;
  onCommand: SendCommand;
  onPausedAction(): void;
  onTradeOpen(): void;
  pending: boolean;
  tradeSuspended: boolean;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const dockRow = useMediaQuery(DOCK_ROW_QUERY);
  const [trayActionNumber, setTrayActionNumber] = useState<number | null>(null);
  const [tradeTurn, setTradeTurn] = useState<number | null>(null);
  const closeTrade = useCallback(() => setTradeTurn(null), []);
  const tradeLock = lockReason ?? (me.resourceCount === 0 ? "You need cards to trade" : undefined);
  if (
    tradeTurn !== null &&
    (tradeSuspended ||
      tradeTurn !== game.turnNumber ||
      game.tradeOffer !== null ||
      tradeLock !== undefined)
  ) {
    setTradeTurn(null);
  }
  const [callout, setCallout] = useState<{ id: number; reason: string } | null>(null);
  const piecesOpen = trayActionNumber === game.actionNumber;
  const closeTray = () => setTrayActionNumber(null);
  const explain = (reason: string) =>
    setCallout((current) => ({ id: (current?.id ?? 0) + 1, reason }));

  useEffect(() => {
    if (!callout) {
      return;
    }
    const timeoutId = window.setTimeout(() => setCallout(null), CALLOUT_DURATION_MS);
    return () => window.clearTimeout(timeoutId);
  }, [callout]);

  useEffect(() => {
    if (!piecesOpen) {
      return;
    }
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target)) {
        setTrayActionNumber(null);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [piecesOpen]);

  const setup = isSetupPhase(game);
  const rowLocked = !setup && (lockReason !== undefined || isPaused);
  const price = (cost: Readonly<ResourceInventory>) => <CostPips cost={cost} have={me.resources} />;
  const developmentCard = getTileView(
    lockReason,
    isPaused,
    getDevelopmentCardTileStatus(game, me),
    "Ready to buy",
  );
  const placementLock =
    lockReason ??
    (game.tradeOffer
      ? "Finish or cancel your trade before building"
      : pending
        ? "Wait for your move to finish"
        : undefined);
  const pieceViews = BUILD_PIECE_RULES.map((rule) => ({
    rule,
    view: getTileView(
      placementLock,
      isPaused,
      getBuildTileStatus(rule, game, me),
      "Ready to build",
    ),
  }));
  const readyRules = pieceViews
    .filter(({ view }) => view.state.kind === "ready")
    .map(({ rule }) => rule);
  const trayNote = piecesOpen && callout ? callout.reason : placementLock;

  const tradeTile = (
    <TradeCenter
      game={game}
      isOpen={tradeTurn !== null}
      isPaused={isPaused}
      key="trade"
      lockReason={tradeLock}
      me={me}
      onCloseComposer={closeTrade}
      onCommand={onCommand}
      onLockedPress={explain}
      onOpenComposer={() => {
        closeTray();
        onBuildMode(null);
        onTradeOpen();
        setTradeTurn(game.turnNumber);
      }}
      onPausedAction={onPausedAction}
      pending={pending}
    />
  );
  const developmentCardTile = (
    <ActionTile
      ariaLabel={`Dev card: ${developmentCard.words}. Costs ${formatInventory(
        DEVELOPMENT_CARD_COST,
      )}. ${game.developmentCardSupply} left in the deck`}
      art={<TileArt src={ACTION_ICON_ASSET_PATHS.developmentCard} />}
      cost={price(DEVELOPMENT_CARD_COST)}
      key="development-card"
      kind="development-card"
      lockReason={developmentCard.lockReason}
      onClick={() => {
        if (developmentCard.lockReason) {
          explain(developmentCard.lockReason);
        } else if (!pending) {
          void onCommand({ kind: "buy_development_card" }, "Development card bought.");
        }
      }}
      state={developmentCard.state}
      title="Dev card"
      tooltip={`Dev card: ${developmentCard.words}. ${game.developmentCardSupply} left in the deck`}
    />
  );
  const buildMenuTile = (
    <div className="game-build-menu-toggle" key="build-menu">
      <ActionTile
        activeLabel={PLACING_LABEL}
        ariaControls={BUILD_PIECES_ID}
        ariaExpanded={piecesOpen}
        ariaLabel={`Build a road, settlement or city${
          readyRules.length > 0
            ? `. Ready to build: ${readyRules.map((rule) => rule.label.toLowerCase()).join(", ")}`
            : placementLock
              ? `. ${placementLock}`
              : ""
        }`}
        art={<TileArt src={ACTION_ICON_ASSET_PATHS.build} />}
        kind="build-menu"
        onClick={() => setTrayActionNumber(piecesOpen ? null : game.actionNumber)}
        pressed={buildMode !== null}
        state={{ kind: readyRules.length > 0 ? "ready" : "quiet" }}
        title="Build"
      />
    </div>
  );
  const buildingTiles = (
    <div
      className="game-build-pieces"
      data-open={piecesOpen || undefined}
      id={BUILD_PIECES_ID}
      key="pieces"
    >
      {trayNote ? (
        <p aria-hidden="true" className="game-build-tray-note">
          {trayNote}
        </p>
      ) : null}
      {pieceViews.map(({ rule, view }) => {
        const active = buildMode === rule.piece;
        const cost = BUILD_COSTS[rule.piece];
        const left = me.piecesRemaining[rule.remaining];
        const words = active ? "pick a spot on the board, or press again to cancel" : view.words;
        return (
          <ActionTile
            activeLabel={PLACING_LABEL}
            ariaLabel={`${rule.label}: ${words}. Costs ${formatInventory(cost)}. ${left} left`}
            art={<TileArt src={ACTION_ICON_ASSET_PATHS[rule.piece]} />}
            cost={price(cost)}
            key={rule.piece}
            kind={rule.piece}
            lockReason={view.lockReason}
            onClick={() => {
              if (view.lockReason) {
                explain(view.lockReason);
                return;
              }
              if (isPaused) {
                onPausedAction();
                return;
              }
              closeTray();
              closeTrade();
              onBuildMode(active ? null : rule.piece);
            }}
            pressed={active}
            state={view.state}
            title={rule.label}
            tooltip={`${rule.label}: ${words}. ${left} left. Press ${rule.label.charAt(0)}`}
          />
        );
      })}
    </div>
  );

  return (
    <section
      aria-labelledby="building-actions-title"
      className="game-build-panel"
      data-locked={rowLocked || undefined}
      data-setup={setup || undefined}
      onKeyDown={(event) => {
        if (piecesOpen && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          closeTray();
        }
      }}
      ref={panelRef}
    >
      <h2 className="sr-only" id="building-actions-title">
        Build and trade
      </h2>
      {setup ? <SetupSteps game={game} /> : null}
      <div aria-hidden={setup || undefined} className="game-build-actions" inert={setup}>
        {dockRow
          ? [buildingTiles, developmentCardTile, tradeTile, buildMenuTile]
          : [tradeTile, developmentCardTile, buildMenuTile, buildingTiles]}
      </div>
      {callout && !piecesOpen ? (
        <p
          className="game-build-callout motion-safe:animate-game-pop"
          key={callout.id}
          role="status"
        >
          {callout.reason}
        </p>
      ) : null}
    </section>
  );
}
