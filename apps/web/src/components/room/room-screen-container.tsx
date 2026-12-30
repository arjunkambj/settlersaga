"use client";

import { api } from "@settersaga/backend/convex/_generated/api";
import { useConvex, useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { useAppSession } from "@/components/app/app-session-context";
import { BackgroundMusic } from "@/components/audio/background-music";
import { GameScreen } from "@/components/game/game-screen";
import { LobbyScreen } from "@/components/lobby/lobby-screen";
import { ConnectionBanner } from "@/components/room/connection-banner";
import { useGameEvents } from "@/components/room/use-game-events";
import { useRoomPresence } from "@/components/room/use-room-presence";
import { FullPageStatus } from "@/components/ui/full-page-status";
import { NoticeScreen } from "@/components/ui/notice-screen";
import { toActionableError } from "@/lib/app/action-errors";
import { parsePlayerView } from "@/lib/game/types";
import type { LobbySettingsValue } from "@/lib/lobby/lobby-settings-model";
import { isRoomCode, normalizeRoomCode, type PlayerSession } from "@/lib/session";

export function RoomScreenContainer({ roomCode }: { roomCode: string }) {
  const { session } = useAppSession();
  if (!session) return <FullPageStatus label="Joining the game…" />;
  const normalizedCode = normalizeRoomCode(roomCode);
  return (
    <RoomSession key={`${session.userId}:${normalizedCode}`} normalizedCode={normalizedCode} />
  );
}

function RoomSession({ normalizedCode }: { normalizedCode: string }) {
  const {
    audioSettings,
    displayName,
    error,
    exitRoomLocally,
    pendingAction,
    profileImageUrl,
    runAction,
    updateSession,
  } = useAppSession();

  const applyGameCommand = useMutation(api.games.applyCommand);
  const claimLobbyHost = useMutation(api.rooms.claimLobbyHost);
  const joinRoomMutation = useMutation(api.rooms.joinRoom);
  const leaveRoomMutation = useMutation(api.rooms.leaveRoom);
  const pauseGame = useMutation(api.games.pauseGame);
  const rematch = useMutation(api.rooms.rematch);
  const removeRoomMutation = useMutation(api.rooms.removeRoom);
  const replacePlayerWithBot = useMutation(api.rooms.replacePlayerWithBot);
  const resumeGame = useMutation(api.games.resumeGame);
  const sendChatMessage = useMutation(api.rooms.sendChatMessage);
  const updateLobbyConfiguration = useMutation(api.rooms.updateLobbyConfiguration);
  const startGame = useMutation(api.rooms.startGame);

  const room = useQuery(
    api.rooms.getRoom,
    isRoomCode(normalizedCode) ? { code: normalizedCode } : "skip",
  );
  const chatMessages = useQuery(
    api.rooms.listChatMessages,
    room ? { code: normalizedCode } : "skip",
  );
  const events = useGameEvents(normalizedCode, room?.events);
  const isWebSocketConnected = useIsWebSocketConnected();
  const offlineSeatIndexes = useRoomPresence(room, isWebSocketConnected);
  const gameJson = room?.gameJson;
  const game = useMemo(() => parsePlayerView(gameJson), [gameJson]);

  const [joinError, setJoinError] = useState<string | null>(null);
  const [roomClosed, setRoomClosed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const hadRoomRef = useRef(false);
  const joinAttemptRef = useRef<ReturnType<typeof joinRoomMutation> | null>(null);

  const roomStatus = room?.status;
  useEffect(() => {
    if (roomStatus === undefined) return;
    updateSession((current) =>
      roomStatus === "finished"
        ? forgetRoom(current, normalizedCode)
        : current.activeCode === normalizedCode
          ? current
          : { ...current, activeCode: normalizedCode },
    );
  }, [normalizedCode, roomStatus, updateSession]);

  useEffect(() => {
    if (room) {
      hadRoomRef.current = true;
      return;
    }
    if (room === null && hadRoomRef.current && !leaving) {
      setRoomClosed(true);
      updateSession((current) => forgetRoom(current, normalizedCode));
    }
  }, [leaving, normalizedCode, room, updateSession]);

  useEffect(() => {
    if (!isRoomCode(normalizedCode) || room !== null) return;
    if (hadRoomRef.current) return;
    joinAttemptRef.current ??= joinRoomMutation({ code: normalizedCode, displayName });
    let cancelled = false;
    joinAttemptRef.current.catch((cause: unknown) => {
      if (cancelled) return;
      setJoinError(toActionableError(cause));
      updateSession((current) => forgetRoom(current, normalizedCode));
    });
    return () => {
      cancelled = true;
    };
  }, [displayName, joinRoomMutation, normalizedCode, room, updateSession]);

  if (!isRoomCode(normalizedCode)) {
    return (
      <NoticeScreen
        actionLabel="Go home"
        message="That game code doesn't look right. Check the link and try again."
        onAction={() => exitRoomLocally(normalizedCode)}
        title="That code won't work"
      />
    );
  }

  if (room === undefined) {
    return <FullPageStatus label="Joining the game…" />;
  }

  if (room === null) {
    if (leaving) {
      return <FullPageStatus label="Leaving the game…" />;
    }
    if (roomClosed) {
      return (
        <NoticeScreen
          actionLabel="Go home"
          message="The host removed you, or the game closed."
          onAction={() => exitRoomLocally(normalizedCode)}
          title="You're out of this game"
        />
      );
    }
    if (joinError === null) {
      return <FullPageStatus label="Joining the game…" />;
    }
    return (
      <NoticeScreen
        actionLabel="Go home"
        message={joinError}
        onAction={() => exitRoomLocally(normalizedCode)}
        title="Couldn't join"
      />
    );
  }

  const { sessionId, lobbyRevision = 0 } = room;
  const leaveRoom = async () => {
    setLeaving(true);
    try {
      await leaveRoomMutation({ code: normalizedCode, sessionId });
    } catch (cause) {
      setLeaving(false);
      throw cause;
    }
    exitRoomLocally(normalizedCode);
  };

  const removeRoom = async () => {
    setLeaving(true);
    try {
      await removeRoomMutation({
        code: normalizedCode,
        expectedLobbyRevision: lobbyRevision,
        sessionId,
      });
    } catch (cause) {
      setLeaving(false);
      throw cause;
    }
    exitRoomLocally(normalizedCode);
  };

  const replacePlayer = async (targetSeatId: string) => {
    await replacePlayerWithBot({
      code: normalizedCode,
      expectedLobbyRevision: lobbyRevision,
      sessionId,
      targetSeatId,
    });
  };

  const saveLobbySettings = (
    { botCount, botDifficulty, settings }: LobbySettingsValue,
    expectedLobbyRevision: number,
  ) =>
    updateLobbyConfiguration({
      botCount,
      botDifficulty,
      code: normalizedCode,
      expectedLobbyRevision,
      sessionId,
      settings,
    });

  const chat = {
    loaded: chatMessages !== undefined,
    messages: chatMessages ?? [],
    onSend: async (body: string) => {
      await sendChatMessage({ body, code: normalizedCode, sessionId });
    },
  };

  if (room.status === "waiting") {
    return (
      <>
        <BackgroundMusic
          src="/music/main-lobby-music.mp3"
          volume={audioSettings.lobbyMusicVolume}
        />
        <ConnectionBanner />
        <LobbyScreen
          key={sessionId}
          chat={chat}
          error={error}
          isConnected={isWebSocketConnected}
          offlineSeatIndexes={offlineSeatIndexes}
          onLeave={leaveRoom}
          onRemoveRoom={removeRoom}
          onReplacePlayer={replacePlayer}
          onSaveSettings={(value, revision) =>
            runAction("settings", () => saveLobbySettings(value, revision))
          }
          onStart={(option, expectedLobbyRevision) =>
            runAction("start", () =>
              startGame({
                ...option.value,
                code: normalizedCode,
                expectedLobbyRevision,
                fillEmptySeatsWithBots: option.kind === "fill",
                sessionId,
              }),
            )
          }
          onTakeOverHost={(hostSeatId) =>
            runAction("takeover", () =>
              claimLobbyHost({ code: normalizedCode, hostSeatId, sessionId }),
            )
          }
          pendingAction={pendingAction}
          room={room}
        />
      </>
    );
  }

  if (!game) {
    return (
      <NoticeScreen
        actionLabel="Leave game"
        confirmation={{
          confirmLabel: "Leave game",
          description:
            "A bot takes your seat, and you can't come back to it. If no players are left, the game closes.",
          title: "Leave this game?",
        }}
        message="We couldn't load this game. Refresh the page, or leave and start a new one."
        onAction={leaveRoom}
        title="Game didn't load"
      />
    );
  }

  return (
    <>
      <ConnectionBanner />
      <GameScreen
        key={sessionId}
        audioSettings={audioSettings}
        botDifficulty={room.botDifficulty}
        botThinking={room.botThinking}
        chat={chat}
        events={events}
        game={game}
        hostSeatIndex={room.members.find((member) => member.role === "host")?.seatIndex ?? null}
        humanCount={room.members.filter((member) => member.controller === "player").length}
        isConnected={isWebSocketConnected}
        isHost={room.isHost}
        isPaused={room.isPaused}
        nextActionAt={room.nextActionAt}
        offlineSeatIndexes={offlineSeatIndexes}
        onCommand={async (command) => {
          await applyGameCommand({
            clientActionId: globalThis.crypto.randomUUID(),
            code: normalizedCode,
            command,
            expectedActionNumber: game.actionNumber,
            sessionId,
          });
        }}
        onLeave={leaveRoom}
        onPauseChange={async (shouldPause) => {
          await (shouldPause ? pauseGame : resumeGame)({
            code: normalizedCode,
            expectedPauseNumber: room.pauseNumber ?? 0,
            sessionId,
          });
        }}
        onRematch={async () => {
          await rematch({ code: normalizedCode, sessionId });
        }}
        onReplacePlayer={replacePlayer}
        pausedRemainingMs={room.pausedRemainingMs}
        viewerProfileImageUrl={profileImageUrl}
      />
    </>
  );
}

function useIsWebSocketConnected(): boolean {
  const convex = useConvex();
  return useSyncExternalStore(
    (onChange) => convex.subscribeToConnectionState(onChange),
    () => convex.connectionState().isWebSocketConnected,
    () => true,
  );
}

function forgetRoom(session: PlayerSession, code: string): PlayerSession {
  if (session.activeCode !== code) return session;
  const { activeCode: _activeCode, ...rest } = session;
  return rest;
}
