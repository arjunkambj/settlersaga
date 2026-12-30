"use client";

import { api } from "@settersaga/backend/convex/_generated/api";
import type { BotDifficulty } from "@settersaga/game";
import { useConvex, useMutation, useQuery_experimental as useQuery } from "convex/react";
import { useState } from "react";

import { useAppSession } from "@/components/app/app-session-context";
import { BackgroundMusic } from "@/components/audio/background-music";
import { HomeScreen, type RejoinRoom } from "@/components/home/home-screen";
import type { PendingAction } from "@/lib/app/pending-action";
import { QUICK_MATCH_SETTINGS } from "@/lib/app/quick-match";

export function HomePageContent({
  initialJoinCode,
  initialJoinOpen,
}: {
  initialJoinCode?: string;
  initialJoinOpen?: boolean;
}) {
  const {
    audioSettings,
    displayName,
    enterRoom,
    error,
    pendingAction,
    runAction,
    session,
    setError,
    updateSession,
  } = useAppSession();
  const convex = useConvex();
  const joinRoom = useMutation(api.rooms.joinRoom);
  const createRoom = useMutation(api.rooms.createRoom);
  const createQuickGame = useMutation(api.games.createQuickGame);
  const removeRoom = useMutation(api.rooms.removeRoom);

  const activeRoom = useQuery({
    args: session?.activeCode ? { code: session.activeCode } : "skip",
    query: api.rooms.getRoomSummary,
  });
  const rejoinRoom: RejoinRoom | null =
    activeRoom.status === "success" &&
    (activeRoom.data?.status === "waiting" || activeRoom.data?.status === "active")
      ? {
          canRemove: activeRoom.data.canRemove,
          code: activeRoom.data.code,
          sessionId: activeRoom.data.sessionId,
          status: activeRoom.data.status,
        }
      : null;

  const [entering, setEntering] = useState<{
    action: Exclude<PendingAction, null>;
    rejoinRoom: RejoinRoom | null;
  } | null>(null);

  const enterFrom = (action: Exclude<PendingAction, null>, code: string) => {
    setEntering({ action, rejoinRoom });
    convex.prewarmQuery({ args: { code }, query: api.rooms.getRoom });
    enterRoom(code);
  };

  const handleQuickPlay = async (botDifficulty: BotDifficulty) => {
    const result = await runAction("quick", () =>
      createQuickGame({
        botDifficulty,
        displayName,
        settings: QUICK_MATCH_SETTINGS,
      }),
    );
    if (result) enterFrom("quick", result.code);
  };

  const handleCreateRoom = async () => {
    const result = await runAction("create", () => createRoom({ displayName }));
    if (result) enterFrom("create", result.code);
  };

  const handleJoinRoom = async (code: string) => {
    const result = await runAction("join", () => joinRoom({ code, displayName }));
    if (result) enterFrom("join", result.code);
  };

  const handleRemoveRoom = async ({ code, sessionId }: RejoinRoom) => {
    await removeRoom({ code, sessionId });
    updateSession(({ activeCode, ...current }) =>
      activeCode === code ? current : { ...current, activeCode },
    );
  };

  return (
    <>
      <BackgroundMusic src="/music/main-lobby-music.mp3" volume={audioSettings.lobbyMusicVolume} />
      <HomeScreen
        error={error}
        initialJoinCode={initialJoinCode}
        initialJoinOpen={initialJoinOpen}
        key={initialJoinCode}
        onCreateRoom={handleCreateRoom}
        onDismissError={() => setError("")}
        onJoinRoom={handleJoinRoom}
        onQuickPlay={handleQuickPlay}
        onRemoveRoom={handleRemoveRoom}
        pendingAction={entering?.action ?? pendingAction}
        rejoinRoom={entering ? entering.rejoinRoom : rejoinRoom}
      />
    </>
  );
}
