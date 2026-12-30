"use client";

import type { BotDifficulty, PlayerGameView } from "@settersaga/game";
import closeIcon from "@iconify-icons/solar/close-circle-bold";
import { Icon } from "@iconify/react/offline";
import { useEffect, useRef, type KeyboardEvent, type Ref } from "react";

import { ChatPanel, type RoomChat } from "@/components/room/chat-panel";
import { Button } from "@/components/ui/button";
import type { RoomEventView } from "@/lib/game/types";

import { DiceStats } from "./dice-stats";
import { EventLog } from "./event-log";
import { GAME_SIDEBAR_ID } from "./game-header";
import { PlayerPanel } from "./player-panel";
import { ResourceBank } from "./resource-bank";

export type GameFeedTab = "chat" | "dice" | "log";

const SIDEBAR_TITLE_ID = "game-sidebar-title";

const FEED_TABS: readonly { id: GameFeedTab; label: string }[] = [
  { id: "log", label: "Log" },
  { id: "chat", label: "Chat" },
  { id: "dice", label: "Dice" },
];

export function GameSidebar({
  botDifficulty,
  chat,
  events,
  feedTab,
  game,
  hostSeatIndex,
  isHost,
  longestRoadByPlayerId,
  docked,
  offlineSeatIndexes,
  onClose,
  onFeedTabChange,
  onReplacePlayer,
  open,
  pendingReplacementId,
  sheetRootRef,
  unreadChatCount,
  viewerProfileImageUrl,
}: {
  botDifficulty: BotDifficulty;
  chat: RoomChat;
  events: readonly RoomEventView[];
  feedTab: GameFeedTab;
  game: PlayerGameView;
  hostSeatIndex: number | null;
  isHost: boolean;
  longestRoadByPlayerId: ReadonlyMap<string, number>;
  docked: boolean;
  offlineSeatIndexes: ReadonlySet<number>;
  onClose(): void;
  onFeedTabChange(tab: GameFeedTab): void;
  onReplacePlayer(playerId: string): void;
  open: boolean;
  pendingReplacementId: string | null;
  sheetRootRef: Ref<HTMLDivElement>;
  unreadChatCount: number;
  viewerProfileImageUrl: string | null;
}) {
  const asideRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (docked) {
      closeButtonRef.current?.focus();
    }
  }, [docked]);

  useEffect(() => {
    if (!docked) {
      return;
    }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      const target = event.target;
      if (
        event.key === "Escape" &&
        target instanceof Node &&
        (target === document.body || asideRef.current?.contains(target))
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [docked, onClose]);

  const moveTabFocus = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const index = FEED_TABS.findIndex(({ id }) => id === feedTab);
    const nextTab = FEED_TABS[(index + step + FEED_TABS.length) % FEED_TABS.length]!.id;
    onFeedTabChange(nextTab);
    document.getElementById(`game-feed-tab-${nextTab}`)?.focus();
  };

  return (
    <aside
      aria-labelledby={docked ? SIDEBAR_TITLE_ID : undefined}
      aria-label={docked ? undefined : "Crew & chat"}
      className="game-sidebar"
      data-open={open || undefined}
      id={GAME_SIDEBAR_ID}
      ref={asideRef}
    >
      <div className="game-sidebar-head">
        <h2 className="game-title m-0 text-xl" id={SIDEBAR_TITLE_ID}>
          Crew & chat
        </h2>
        <Button
          aria-label="Close"
          onClick={onClose}
          ref={closeButtonRef}
          size="game-md"
          variant="game-icon"
        >
          <Icon aria-hidden="true" icon={closeIcon} />
        </Button>
      </div>

      <PlayerPanel
        activePlayerId={game.phase.kind === "finished" ? null : game.activePlayerId}
        botDifficulty={botDifficulty}
        hostSeatIndex={hostSeatIndex}
        isHost={isHost}
        largestArmyPlayerId={game.largestArmyPlayerId}
        longestRoadByPlayerId={longestRoadByPlayerId}
        longestRoadPlayerId={game.longestRoadPlayerId}
        offlineSeatIndexes={offlineSeatIndexes}
        onReplacePlayer={onReplacePlayer}
        pendingReplacementId={pendingReplacementId}
        players={game.players}
        turnOrder={game.turnOrder}
        viewerProfileImageUrl={viewerProfileImageUrl}
        victoryTarget={game.settings.victoryPoints}
        winnerPlayerId={game.winnerPlayerId}
      />

      <ResourceBank bank={game.bank} developmentCardSupply={game.developmentCardSupply} />

      <div className="game-rail">
        <div className="game-sheet-root" ref={sheetRootRef} />
        <div className="game-feed game-panel">
          <div aria-label="Table feed" className="game-feed-tabs" role="tablist">
            {FEED_TABS.map((tab) => {
              const selected = feedTab === tab.id;
              const unread = tab.id === "chat" && !selected ? unreadChatCount : 0;
              return (
                <button
                  aria-controls={`game-feed-${tab.id}`}
                  aria-selected={selected}
                  className="game-feed-tab"
                  id={`game-feed-tab-${tab.id}`}
                  key={tab.id}
                  onClick={() => onFeedTabChange(tab.id)}
                  onKeyDown={moveTabFocus}
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  type="button"
                >
                  {tab.label}
                  {unread > 0 ? (
                    <span className="game-unread-badge">
                      {unread > 9 ? "9+" : unread}
                      <span className="sr-only"> unread</span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div
            aria-labelledby="game-feed-tab-log"
            className="game-feed-panel"
            hidden={feedTab !== "log"}
            id="game-feed-log"
            role="tabpanel"
          >
            <EventLog
              botDifficulty={botDifficulty}
              events={events}
              players={game.players}
              viewerPlayerId={game.viewerPlayerId}
              viewerProfileImageUrl={viewerProfileImageUrl}
            />
          </div>
          <div
            aria-labelledby="game-feed-tab-chat"
            className="game-feed-panel"
            hidden={feedTab !== "chat"}
            id="game-feed-chat"
            role="tabpanel"
          >
            <ChatPanel
              className="h-full"
              disabled={false}
              messages={chat.messages}
              onSend={chat.onSend}
            />
          </div>
          <div
            aria-labelledby="game-feed-tab-dice"
            className="game-feed-panel"
            hidden={feedTab !== "dice"}
            id="game-feed-dice"
            role="tabpanel"
          >
            <DiceStats counts={game.diceRollCounts} />
          </div>
        </div>
      </div>
    </aside>
  );
}
