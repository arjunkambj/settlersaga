"use client";

import type {
  BotDifficulty,
  GameCommand,
  PlayableDevelopmentCardType,
  PlayerGameView,
} from "@settersaga/game";
import closeIcon from "@iconify-icons/solar/close-circle-bold";
import pauseIcon from "@iconify-icons/solar/pause-bold";
import { Icon } from "@iconify/react/offline";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useOptionalAppSession } from "@/components/app/app-session-context";
import { PlayerSettingsDialog } from "@/components/app/player-settings-dialog";
import { GameAudio } from "@/components/audio/game-audio";
import { useUnreadChatCount, type RoomChat } from "@/components/room/chat-panel";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { toActionableError } from "@/lib/app/action-errors";
import type { AudioSettings } from "@/lib/audio-settings";
import {
  resolveBoardTargetMode,
  type BoardBuildMode,
  type BoardTargetMode,
} from "@/lib/game/board-canvas-model";
import {
  GAME_PAUSED_REJECTION,
  getCommandErrorMessage,
  isShownBesideControl,
  toCommandRejection,
  type SendCommand,
} from "@/lib/game/command-errors";
import { getDockPhaseCopy, summarizeLatestMove } from "@/lib/game/dock-actions";
import { getPhaseCopy, phaseTitleText } from "@/lib/game/dock-phase-copy";
import type { RoomEventView } from "@/lib/game/types";
import { getLongestRoadLengths, getViewerAndActivePlayer } from "@/lib/game/view";

import { CardFlightProvider } from "./card-flight-context";
import { CardFlightLayer } from "./card-flight-layer";
import { CommandDock } from "./command-dock";
import { DevelopmentCardSheet, type DevelopmentCardChoice } from "./development-card-sheet";
import { DiscardPanel } from "./discard-panel";
import { GameBoard, type BoardScreenPoints } from "./game-board";
import { GameHeader } from "./game-header";
import { GameHelpDialog } from "./game-help-dialog";
import { GameSidebar, type GameFeedTab } from "./game-sidebar";
import { HandDockProvider } from "./hand-dock";
import { PlayerStrip } from "./player-strip";
import { PortraitSourcesProvider } from "./portrait-sources-context";
import { ResourceHand } from "./resource-hand";
import { ActiveTradeOffer } from "./trade-center";
import { TurnCard } from "./turn-card";
import { TurnClock } from "./turn-control";
import { useAttentionTitle, type AttentionRequest } from "./use-attention-title";
import { useGameShortcuts } from "./use-game-shortcuts";
import { RAIL_LAYOUT_QUERY, useMediaQuery } from "./use-media-query";
import { useRollOutcome } from "./use-roll-outcome";
import { WinOverlay } from "./win-overlay";

type GameConfirmation =
  | { kind: "leave" }
  | { displayName: string; kind: "replace"; playerId: string };

const ERROR_TOAST_DURATION_MS = 6_000;
const PAUSED_NOTICE_DURATION_MS = 3_000;

export function GameScreen({
  audioSettings,
  botDifficulty,
  botThinking,
  chat,
  events,
  game,
  hostSeatIndex,
  humanCount = game.players.filter((player) => !player.isBot).length,
  isConnected = true,
  isHost,
  isPaused,
  nextActionAt,
  offlineSeatIndexes,
  onCommand,
  onLeave,
  onPauseChange,
  onRematch,
  onReplacePlayer,
  pausedRemainingMs,
  viewerProfileImageUrl,
}: {
  audioSettings: AudioSettings;
  botDifficulty: BotDifficulty;
  botThinking: boolean;
  chat: RoomChat;
  events: readonly RoomEventView[];
  game: PlayerGameView;
  hostSeatIndex: number | null;
  humanCount?: number;
  isConnected?: boolean;
  isHost: boolean;
  isPaused: boolean;
  nextActionAt?: number;
  offlineSeatIndexes: ReadonlySet<number>;
  onCommand(command: GameCommand): Promise<void>;
  onLeave(): Promise<void>;
  onPauseChange(shouldPause: boolean): Promise<void>;
  onRematch(): Promise<void>;
  onReplacePlayer(playerId: string): Promise<void>;
  pausedRemainingMs?: number;
  viewerProfileImageUrl: string | null;
}) {
  const { activePlayer, me } = getViewerAndActivePlayer(game);
  const rollOutcome = useRollOutcome(game, me);
  const [buildSelection, setBuildSelection] = useState<{
    actionNumber: number;
    mode: BoardBuildMode;
  } | null>(null);
  const buildMode = buildSelection?.actionNumber === game.actionNumber ? buildSelection.mode : null;
  const [pendingCommand, setPendingCommand] = useState<GameCommand["kind"] | null>(null);
  const [pendingReplacementId, setPendingReplacementId] = useState<string | null>(null);
  const [pauseChangePending, setPauseChangePending] = useState(false);
  const [confirmation, setConfirmation] = useState<GameConfirmation | null>(null);
  const [confirmationError, setConfirmationError] = useState("");
  const [developmentSelection, setDevelopmentSelection] = useState<{
    card: DevelopmentCardChoice;
    turnNumber: number;
  } | null>(null);
  const developmentCardChoice =
    developmentSelection?.turnNumber === game.turnNumber &&
    game.legalActions.playableDevelopmentCards.includes(developmentSelection.card)
      ? developmentSelection.card
      : null;
  if (developmentSelection && !developmentCardChoice) {
    setDevelopmentSelection(null);
  }
  const [confirming, setConfirming] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [resultsHidden, setResultsHidden] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [feedTab, setFeedTab] = useState<GameFeedTab>("log");
  const [stackSheetRoot, setStackSheetRoot] = useState<HTMLDivElement | null>(null);
  const [railSheetRoot, setRailSheetRoot] = useState<HTMLDivElement | null>(null);
  const [notesRoot, setNotesRoot] = useState<HTMLDivElement | null>(null);
  const hasRail = useMediaQuery(RAIL_LAYOUT_QUERY);
  const session = useOptionalAppSession();
  const settingsAudio = session?.audioSettings ?? audioSettings;
  const settingsDisplayName = session?.displayName || me.displayName;
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState("");
  const [pausedNoticeVisible, setPausedNoticeVisible] = useState(false);
  const commandInFlightRef = useRef(false);
  const confirmationInFlightRef = useRef(false);
  const boardScreenPointsRef = useRef<BoardScreenPoints>(null);
  const drawerToggleRef = useRef<HTMLButtonElement>(null);
  const phaseHeadingRef = useRef<HTMLHeadingElement>(null);
  const pauseChangeInFlightRef = useRef(false);
  const pausedNoticeTimerRef = useRef<number | null>(null);
  const replacementInFlightRef = useRef(false);
  const longestRoadByPlayerId = useMemo(() => getLongestRoadLengths(game), [game]);
  const pending = pendingCommand !== null;
  const isGameOver = game.phase.kind === "finished";
  const showResults = isGameOver && !resultsHidden;
  const canActAsHost = isHost || (hostSeatIndex !== null && offlineSeatIndexes.has(hostSeatIndex));
  const isLastHuman = humanCount === 1;
  const leaveDescription = isLastHuman
    ? "You’re the last one here, so the game closes."
    : isGameOver
      ? "A bot takes your seat for the next game."
      : "A bot takes your seat, and you can't come back to it.";
  const drawerIsDocked = drawerOpen && !hasRail;
  const isInTradeOffer =
    game.legalActions.canRespondToTrade || game.tradeOffer?.proposerPlayerId === me.id;
  const chatVisible = !showResults && feedTab === "chat" && (hasRail || drawerOpen);
  const unreadChatCount = useUnreadChatCount(chat, chatVisible);

  const showPausedNotice = useCallback(() => {
    setError("");
    setPausedNoticeVisible(true);
    if (pausedNoticeTimerRef.current !== null) {
      window.clearTimeout(pausedNoticeTimerRef.current);
    }
    pausedNoticeTimerRef.current = window.setTimeout(() => {
      pausedNoticeTimerRef.current = null;
      setPausedNoticeVisible(false);
    }, PAUSED_NOTICE_DURATION_MS);
  }, []);

  const restorePlacementFocus = useCallback((mode: BoardTargetMode) => {
    if (document.activeElement?.closest(".game-dock-sheet")) return;
    const buildAction = document.querySelector<HTMLButtonElement>(
      `[data-game-footer] [data-action-kind="${mode}"]`,
    );

    if (buildAction && !buildAction.disabled && buildAction.checkVisibility()) {
      buildAction.focus();
      return;
    }

    phaseHeadingRef.current?.focus();
  }, []);

  useEffect(
    () => () => {
      if (pausedNoticeTimerRef.current !== null) {
        window.clearTimeout(pausedNoticeTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!error) {
      return;
    }
    const timeoutId = window.setTimeout(() => setError(""), ERROR_TOAST_DURATION_MS);
    return () => window.clearTimeout(timeoutId);
  }, [error]);

  const closeDrawer = useCallback(() => {
    flushSync(() => setDrawerOpen(false));
    drawerToggleRef.current?.focus();
  }, []);

  const closeCardChoice = useCallback(() => setDevelopmentSelection(null), []);

  const sendCommand: SendCommand = async (command, successMessage) => {
    if (isPaused) {
      showPausedNotice();
      return GAME_PAUSED_REJECTION;
    }
    if (!acquireSingleFlight(commandInFlightRef)) {
      return { code: undefined, message: "" };
    }
    setPendingCommand(command.kind);
    setError("");
    setAnnouncement("");
    try {
      await onCommand(command);
      setAnnouncement(successMessage);
      setBuildSelection(null);
      return null;
    } catch (cause) {
      const rejection = toCommandRejection(cause);
      if (rejection.code === "GAME_PAUSED") {
        showPausedNotice();
      } else if (!isShownBesideControl(rejection)) {
        setError(rejection.message);
      }
      return rejection;
    } finally {
      commandInFlightRef.current = false;
      setPendingCommand(null);
    }
  };

  const playDevelopmentCard = (card: PlayableDevelopmentCardType) => {
    if (isPaused) {
      showPausedNotice();
      return;
    }
    switch (card) {
      case "knight":
        void sendCommand({ kind: "play_knight" }, "Knight played.");
        return;
      case "road-building":
        void sendCommand({ kind: "play_road_building" }, "Road Building played.");
        return;
      case "monopoly":
      case "year-of-plenty":
        setDevelopmentSelection({ card, turnNumber: game.turnNumber });
        return;
    }
  };

  const replaceWithBot = async (playerId: string) => {
    if (!acquireSingleFlight(replacementInFlightRef)) {
      return;
    }
    setPendingReplacementId(playerId);
    setError("");
    try {
      await onReplacePlayer(playerId);
      setAnnouncement("A bot took over that seat.");
    } finally {
      replacementInFlightRef.current = false;
      setPendingReplacementId(null);
    }
  };

  const requestConfirmation = (nextConfirmation: GameConfirmation) => {
    setConfirmationError("");
    setConfirmation(nextConfirmation);
  };

  const requestBotReplacement = (playerId: string) => {
    const player = game.players.find((candidate) => candidate.id === playerId);
    if (!player) {
      return;
    }

    requestConfirmation({ displayName: player.displayName, kind: "replace", playerId });
  };

  const changePauseState = async (shouldPause: boolean) => {
    if (!acquireSingleFlight(pauseChangeInFlightRef)) {
      return;
    }
    setPauseChangePending(true);
    setError("");
    try {
      await onPauseChange(shouldPause);
      setAnnouncement(shouldPause ? "Game paused." : "Game resumed.");
    } catch (cause) {
      setError(getCommandErrorMessage(cause));
    } finally {
      pauseChangeInFlightRef.current = false;
      setPauseChangePending(false);
    }
  };

  const isViewerTurn = activePlayer.id === me.id;
  useGameShortcuts();
  useAttentionTitle(isPaused || !isConnected ? null : getAttentionRequest(game, isViewerTurn));
  const phaseCopy = getDockPhaseCopy(game, getPhaseCopy(game), rollOutcome);
  const latestEvent = events.at(-1)?.text;
  const latestMove = rollOutcome ? null : summarizeLatestMove(events.at(-1), game.players);
  const phaseLiveMessage = [
    phaseTitleText(phaseCopy.title),
    phaseCopy.detail,
    latestEvent ? `Latest move: ${latestEvent}` : null,
  ]
    .filter((part) => part !== null)
    .map((part) => (/[.!?…]$/.test(part) ? part : `${part}.`))
    .join(" ");
  const boardTargetMode = resolveBoardTargetMode(game, buildMode);
  const placementLabel =
    buildMode !== null && boardTargetMode === buildMode && !PHASE_PLACEMENTS.has(game.phase.kind)
      ? getPlacementLabel(buildMode)
      : null;
  const canBuildFromMap =
    isViewerTurn &&
    isConnected &&
    !isPaused &&
    game.phase.kind === "build_and_trade" &&
    game.tradeOffer === null;
  const changeBuildMode = (mode: BoardBuildMode) => {
    if (isPaused) {
      showPausedNotice();
      return;
    }
    setBuildSelection({ actionNumber: game.actionNumber, mode });
  };

  const runConfirmedAction = async () => {
    if (!confirmation || !acquireSingleFlight(confirmationInFlightRef)) {
      return;
    }
    setConfirming(true);
    setConfirmationError("");
    try {
      if (confirmation.kind === "leave") {
        await onLeave();
      } else {
        await replaceWithBot(confirmation.playerId);
      }
      setConfirmation(null);
    } catch (cause) {
      setConfirmationError(
        confirmation.kind === "leave"
          ? toActionableError(cause)
          : "We couldn't hand that seat to a bot. Try again.",
      );
    } finally {
      confirmationInFlightRef.current = false;
      setConfirming(false);
    }
  };

  const screen = (
    <main className="game-shell" id="main-content">
      <GameAudio
        actionNumber={game.actionNumber}
        activePlayerId={game.activePlayerId}
        events={events}
        isConnected={isConnected}
        isPaused={isPaused}
        isRequiredActor={game.legalActions.isRequiredActor}
        phaseKind={game.phase.kind}
        soundEffectsVolume={settingsAudio.soundEffectsVolume}
        tradeOffer={game.tradeOffer}
        viewerPlayerId={me.id}
        viewerResources={me.resources}
        winnerPlayerId={game.winnerPlayerId}
      />
      <div className="contents" inert={showResults}>
        <HandDockProvider
          sheetClock={
            game.legalActions.discardCount === null && !isGameOver ? (
              <TurnClock
                botThinking={botThinking}
                clockKind="turn"
                durationMs={game.settings.turnTimerSeconds * 1_000}
                isPaused={isPaused}
                nextActionAt={nextActionAt}
                pausedRemainingMs={pausedRemainingMs}
              />
            ) : null
          }
          sheetRoot={hasRail ? railSheetRoot : stackSheetRoot}
        >
          <GameHeader
            canPause={canActAsHost && !isGameOver}
            drawerOpen={drawerOpen}
            drawerToggleRef={drawerToggleRef}
            game={game}
            isHelpOpen={isHelpOpen}
            isPaused={isPaused}
            onLeave={() => requestConfirmation({ kind: "leave" })}
            onOpenHelp={() => setIsHelpOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onPauseChange={(shouldPause) => void changePauseState(shouldPause)}
            onDrawerChange={setDrawerOpen}
            pauseChangePending={pauseChangePending}
            unreadChatCount={unreadChatCount}
          />

          <PlayerStrip
            activePlayerId={isGameOver ? null : game.activePlayerId}
            botDifficulty={botDifficulty}
            largestArmyPlayerId={game.largestArmyPlayerId}
            longestRoadPlayerId={game.longestRoadPlayerId}
            offlineSeatIndexes={offlineSeatIndexes}
            players={game.players}
            turnOrder={game.turnOrder}
            victoryTarget={game.settings.victoryPoints}
            viewerProfileImageUrl={viewerProfileImageUrl}
          />

          <GameBoard
            buildMode={buildMode}
            canBuildFromMap={canBuildFromMap}
            game={game}
            longestRoadByPlayerId={longestRoadByPlayerId}
            notesRoot={notesRoot}
            onCancelBuildMode={() => setBuildSelection(null)}
            onCommand={sendCommand}
            onPlacementExit={restorePlacementFocus}
            pending={pending}
            screenPointsRef={boardScreenPointsRef}
          />

          <div className="game-sheet-root" ref={setStackSheetRoot} />

          <div className="game-notes" ref={setNotesRoot}>
            {pausedNoticeVisible && isPaused ? (
              <p className="game-toast" role="status">
                <Icon aria-hidden="true" className="size-5 shrink-0" icon={pauseIcon} />
                {canActAsHost
                  ? "The game is paused. Choose Resume game to continue."
                  : "The game is paused. The host can resume it."}
              </p>
            ) : null}
            {error ? (
              <div className="game-toast game-toast--error" role="alert">
                <span>{error}</span>
                <Button
                  aria-label="Dismiss"
                  className="shrink-0"
                  onClick={() => setError("")}
                  size="game-md"
                  variant="game-icon"
                >
                  <Icon aria-hidden="true" icon={closeIcon} />
                </Button>
              </div>
            ) : null}
          </div>

          <footer className="game-footer" data-game-footer>
            <TurnCard
              botThinking={botThinking}
              canResume={canActAsHost}
              game={game}
              isPaused={isPaused}
              latestMove={latestMove}
              me={me}
              onCancelPlacement={() => setBuildSelection(null)}
              phaseCopy={phaseCopy}
              phaseHeadingRef={phaseHeadingRef}
              placementLabel={placementLabel}
            />
            <ResourceHand
              actionNumber={game.actionNumber}
              isViewerTurn={isViewerTurn}
              me={me}
              onPlayDevelopmentCard={playDevelopmentCard}
              pending={pending}
              playableDevelopmentCards={game.legalActions.playableDevelopmentCards}
            />

            <CommandDock
              botThinking={botThinking}
              buildMode={buildMode}
              game={game}
              isPaused={isPaused}
              me={me}
              nextActionAt={nextActionAt}
              onBuildMode={changeBuildMode}
              onCommand={sendCommand}
              onPausedAction={showPausedNotice}
              onShowResults={resultsHidden ? () => setResultsHidden(false) : undefined}
              onTradeOpen={closeCardChoice}
              pausedRemainingMs={pausedRemainingMs}
              pending={pending}
              tradeSuspended={developmentCardChoice !== null}
            />
          </footer>
          {game.tradeOffer && (!drawerIsDocked || isInTradeOffer) ? (
            <ActiveTradeOffer
              disabled={pending}
              game={game}
              isPaused={isPaused}
              me={me}
              onCommand={sendCommand}
              onPausedAction={showPausedNotice}
            />
          ) : null}
          {game.legalActions.discardCount === null ? null : (
            <DiscardPanel
              autoDiscardAt={botThinking ? undefined : nextActionAt}
              count={game.legalActions.discardCount}
              hasTurnTimer={game.settings.turnTimerSeconds > 0}
              isPaused={isPaused}
              key={game.turnNumber}
              me={me}
              onCommand={sendCommand}
              pausedRemainingMs={pausedRemainingMs}
              pending={pending}
            />
          )}
          {developmentCardChoice ? (
            <DevelopmentCardSheet
              bank={game.bank}
              card={developmentCardChoice}
              key={developmentCardChoice}
              onClose={closeCardChoice}
              onPlay={async (command, message) => {
                const rejection = await sendCommand(command, message);
                if (!rejection) {
                  closeCardChoice();
                }
                return rejection;
              }}
              pending={pending}
            />
          ) : null}

          <GameSidebar
            botDifficulty={botDifficulty}
            chat={chat}
            events={events}
            feedTab={feedTab}
            game={game}
            hostSeatIndex={hostSeatIndex}
            isHost={isHost}
            longestRoadByPlayerId={longestRoadByPlayerId}
            docked={drawerIsDocked}
            offlineSeatIndexes={offlineSeatIndexes}
            onClose={closeDrawer}
            onFeedTabChange={setFeedTab}
            onReplacePlayer={requestBotReplacement}
            open={drawerOpen}
            pendingReplacementId={pendingReplacementId}
            sheetRootRef={setRailSheetRoot}
            unreadChatCount={unreadChatCount}
            viewerProfileImageUrl={viewerProfileImageUrl}
          />
        </HandDockProvider>
      </div>

      <CardFlightLayer isConnected={isConnected} screenPointsRef={boardScreenPointsRef} />

      {isHelpOpen ? (
        <GameHelpDialog onClose={() => setIsHelpOpen(false)} settings={game.settings} />
      ) : null}

      <PlayerSettingsDialog
        audioSettings={settingsAudio}
        displayName={settingsDisplayName}
        isPending={session?.pendingAction != null}
        onAudioSettingsChange={session?.onAudioSettingsChange}
        onDisplayNameChange={session?.onDisplayNameChange}
        onOpenChange={setIsSettingsOpen}
        open={isSettingsOpen}
      />

      {confirmation ? (
        <ConfirmationDialog
          busy={confirming || pendingReplacementId !== null}
          confirmLabel={confirmation.kind === "leave" ? "Leave game" : "Hand to a bot"}
          description={
            confirmation.kind === "leave"
              ? leaveDescription
              : `${confirmation.displayName} loses this seat right away, and a bot finishes the game for them.`
          }
          error={confirmationError}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void runConfirmedAction()}
          title={
            confirmation.kind === "leave"
              ? "Leave this game?"
              : `Replace ${confirmation.displayName}?`
          }
        />
      ) : null}

      <div aria-atomic="true" aria-live="polite" className="sr-only">
        {phaseLiveMessage}
      </div>
      <div aria-atomic="true" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {showResults ? (
        <WinOverlay
          botDifficulty={botDifficulty}
          canRematch={canActAsHost}
          game={game}
          hostSeatIndex={hostSeatIndex}
          leaveDescription={leaveDescription}
          longestRoadByPlayerId={longestRoadByPlayerId}
          offlineSeatIndexes={offlineSeatIndexes}
          onLeave={onLeave}
          onRematch={onRematch}
          onViewBoard={() => setResultsHidden(true)}
          viewerProfileImageUrl={viewerProfileImageUrl}
        />
      ) : null}
    </main>
  );

  return (
    <PortraitSourcesProvider value={{ botDifficulty, viewerProfileImageUrl }}>
      <CardFlightProvider events={events} game={game} isConnected={isConnected}>
        {screen}
      </CardFlightProvider>
    </PortraitSourcesProvider>
  );
}

function acquireSingleFlight(lock: { current: boolean }): boolean {
  if (lock.current) {
    return false;
  }

  lock.current = true;
  return true;
}

const PHASE_PLACEMENTS: ReadonlySet<PlayerGameView["phase"]["kind"]> = new Set([
  "move_robber",
  "road_building",
  "setup_road",
  "setup_settlement",
]);

function getPlacementLabel(piece: NonNullable<BoardBuildMode>): string {
  switch (piece) {
    case "city":
      return "Pick a settlement to upgrade";
    case "settlement":
      return "Pick a spot for your settlement";
    case "road":
      return "Pick a spot for your road";
  }
}

function getAttentionRequest(game: PlayerGameView, isViewerTurn: boolean): AttentionRequest | null {
  const legal = game.legalActions;
  if (game.phase.kind === "finished") {
    return null;
  }
  if (legal.canRespondToTrade && game.tradeOffer) {
    return { key: `trade:${game.tradeOffer.offerActionNumber}`, title: "Trade offer" };
  }
  if (legal.discardCount !== null) {
    return { key: `discard:${game.turnNumber}`, title: "Discard cards" };
  }
  if (isViewerTurn && legal.isRequiredActor) {
    return { key: `turn:${game.turnNumber}:${game.activePlayerId}`, title: "Your turn" };
  }
  return null;
}
