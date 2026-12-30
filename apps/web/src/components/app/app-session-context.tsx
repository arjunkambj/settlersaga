"use client";

import type { CurrentUser } from "@hexclave/js";
import { api } from "@settersaga/backend/convex/_generated/api";
import { useConvex, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { AuthScreen, RestrictedAccountScreen } from "@/components/auth/auth-screen";
import { MusicHost } from "@/components/audio/background-music";
import { FullPageStatus } from "@/components/ui/full-page-status";
import { NoticeScreen } from "@/components/ui/notice-screen";
import { getHexclaveClientApp } from "@/hexclave/client";
import { toActionableError } from "@/lib/app/action-errors";
import { cleanDisplayName } from "@/lib/app/display-name";
import type { PendingAction } from "@/lib/app/pending-action";
import {
  DEFAULT_AUDIO_SETTINGS,
  readAudioSettings,
  writeAudioSettings,
  type AudioSettings,
} from "@/lib/audio-settings";
import {
  browserStorage,
  hasPlayerSession,
  loadPlayerSession,
  type PlayerSession,
  updatePlayerSession,
} from "@/lib/session";

type AuthClaims = Pick<
  CurrentUser,
  "displayName" | "id" | "isAnonymous" | "isRestricted" | "primaryEmail" | "restrictedReason"
> &
  Partial<Pick<CurrentUser, "profileImageUrl">>;

export type PlayerRecord = FunctionReturnType<typeof api.players.getRecord>;

export interface AppSessionContextValue {
  accountLabel: string;
  audioSettings: AudioSettings;
  displayName: string;
  enterRoom: (code: string) => void;
  error: string;
  exitRoomLocally: (code: string) => void;
  isGuest: boolean;
  loadPlayerRecord: () => Promise<PlayerRecord>;
  onAudioSettingsChange: (settings: AudioSettings) => void;
  onDisplayNameChange: (value: string) => Promise<void>;
  pendingAction: PendingAction;
  profileImageUrl: string | null;
  runAction: <Result>(
    action: Exclude<PendingAction, null>,
    work: () => Promise<Result>,
  ) => Promise<Result | null>;
  session: PlayerSession | null;
  setError: (message: string) => void;
  setPendingAction: (action: PendingAction) => void;
  signOut: () => Promise<void>;
  updateSession: (update: (current: PlayerSession) => PlayerSession) => void;
}

const AppSessionContext = createContext<AppSessionContextValue | null>(null);

export const PreviewAppSessionProvider = AppSessionContext.Provider;

const canPlay = (claims: AuthClaims) => claims.isAnonymous || !claims.isRestricted;
const canRestore = (claims: AuthClaims) => !claims.isAnonymous || hasPlayerSession(claims.id);

const getDefaultDisplayName = (claims: AuthClaims) =>
  claims.isAnonymous
    ? `Guest ${claims.id.slice(-4).toUpperCase()}`
    : cleanDisplayName(claims.displayName ?? claims.primaryEmail?.split("@")[0] ?? "");

export function AppSessionProvider({
  children,
  initiallySignedOut,
}: {
  children: ReactNode;
  initiallySignedOut: boolean;
}) {
  const convex = useConvex();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [loadedUser, setLoadedUser] = useState<AuthClaims | null | undefined>(
    initiallySignedOut ? null : undefined,
  );
  const [guest, setGuest] = useState<CurrentUser | null>(null);
  const claims = guest ?? loadedUser;
  const playerId = claims && canPlay(claims) ? claims.id : null;
  const [authenticatedId, setAuthenticatedId] = useState<string | null>();
  const [accountChanged, setAccountChanged] = useState(false);
  const [userLoadFailed, setUserLoadFailed] = useState(false);
  const [audioSettings, setAudioSettings] = useState(DEFAULT_AUDIO_SETTINGS);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const currentSession = useRef<PlayerSession | null>(null);
  const connectedPlayerId = !accountChanged && authenticatedId === playerId ? playerId : null;
  const actionScope = JSON.stringify([connectedPlayerId, pathname, searchParams.toString()]);
  const currentAction = useRef<symbol | null>(null);
  const [error, setError] = useState("");
  const [previousScope, setPreviousScope] = useState(actionScope);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const renameSeats = useMutation(api.rooms.updateDisplayName);

  if (actionScope !== previousScope) {
    setPreviousScope(actionScope);
    setError("");
    setPendingAction(null);
  }

  useLayoutEffect(() => {
    return () => {
      currentAction.current = null;
    };
  }, [actionScope]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setAudioSettings(readAudioSettings(browserStorage));
  }, []);

  const getCurrentUser = useCallback(async () => {
    const hexclave = getHexclaveClientApp();
    const user = await hexclave.getUser({ includeRestricted: true });
    if (user) return user;
    const partial = await hexclave.getPartialUser({ from: "token", or: "anonymous-if-exists" });
    return partial?.isAnonymous ? await hexclave.getUser({ or: "anonymous" }) : null;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadUser = async () => {
      try {
        const partial = await getHexclaveClientApp().getPartialUser({
          from: "token",
          or: "anonymous-if-exists",
        });
        if (!cancelled && partial && canRestore(partial)) {
          setLoadedUser(partial);
        }
      } catch {}

      try {
        const currentUser = await getCurrentUser();
        if (!cancelled) {
          setLoadedUser(currentUser && canRestore(currentUser) ? currentUser : null);
        }
      } catch {
        if (!cancelled) {
          setUserLoadFailed(true);
        }
      }
    };

    void loadUser();

    return () => {
      cancelled = true;
    };
  }, [getCurrentUser]);

  useEffect(() => {
    if (!playerId || accountChanged) return;
    let cancelled = false;
    const hexclave = getHexclaveClientApp();
    const fetchToken = hexclave.getConvexClientAuth({});
    convex.setAuth(
      async (options) => {
        try {
          const accessToken = await fetchToken(options);
          if (!accessToken || cancelled) return null;
          const user = await hexclave.getPartialUser({
            from: "token",
            or: "anonymous-if-exists",
            tokenStore: { accessToken, refreshToken: "" },
          });
          if (!user || cancelled) return null;
          if (user.id !== playerId || !canPlay(user)) {
            setAccountChanged(true);
            return null;
          }
          return accessToken;
        } catch {
          return null;
        }
      },
      (authenticated) => {
        if (!cancelled) setAuthenticatedId(authenticated ? playerId : null);
      },
    );
    return () => {
      cancelled = true;
      convex.clearAuth();
    };
  }, [accountChanged, convex, playerId]);

  useEffect(() => {
    if (!connectedPlayerId) return;
    let cancelled = false;
    const hexclave = getHexclaveClientApp();
    const fetchToken = hexclave.getConvexClientAuth({});
    const checkAccount = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const accessToken = await fetchToken({ forceRefreshToken: false });
      const user =
        accessToken &&
        (await hexclave.getPartialUser({
          from: "token",
          or: "anonymous-if-exists",
          tokenStore: { accessToken, refreshToken: "" },
        }));
      if (!cancelled && (!user || user.id !== connectedPlayerId || !canPlay(user))) {
        setAccountChanged(true);
      }
    };
    const onReturn = () => void checkAccount().catch(() => undefined);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [connectedPlayerId]);

  const connectionFailed =
    (userLoadFailed && claims === undefined) || (playerId !== null && authenticatedId === null);

  useEffect(() => {
    if (!connectionFailed || accountChanged) return;
    const reconnect = () => window.location.reload();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [accountChanged, connectionFailed]);

  useLayoutEffect(() => {
    if (!connectedPlayerId || !claims) return;
    if (session?.userId !== connectedPlayerId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setSession(
        loadPlayerSession(browserStorage, connectedPlayerId, getDefaultDisplayName(claims)),
      );
      return;
    }
    currentSession.current = session;
    return () => {
      currentSession.current = null;
    };
  }, [claims, connectedPlayerId, session]);

  const updateAudioSettings = useCallback((settings: AudioSettings) => {
    setAudioSettings(settings);
    writeAudioSettings(browserStorage, settings);
  }, []);

  const updateSession = useCallback(
    (update: (current: PlayerSession) => PlayerSession) => {
      const current = currentSession.current;
      if (!current || current.userId !== connectedPlayerId) return;
      const next = updatePlayerSession(browserStorage, current, update);
      currentSession.current = next;
      setSession(next);
    },
    [connectedPlayerId],
  );

  const updateDisplayName = useCallback(
    async (value: string) => {
      const displayName = cleanDisplayName(value);
      await renameSeats({ code: session?.activeCode, displayName });
      updateSession((current) => ({ ...current, displayName }));
    },
    [renameSeats, session?.activeCode, updateSession],
  );

  const enterRoom = useCallback(
    (code: string) => {
      router.push(`/room/${encodeURIComponent(code)}`);
    },
    [router],
  );

  const exitRoomLocally = useCallback(
    (code: string) => {
      if (currentSession.current?.userId !== connectedPlayerId) return;
      updateSession((current) => {
        if (current.activeCode !== code) return current;
        const { activeCode: _activeCode, ...rest } = current;
        return rest;
      });
      if (window.location.pathname === pathname) router.replace("/");
    },
    [connectedPlayerId, pathname, router, updateSession],
  );

  const runAction = useCallback(
    async <Result,>(
      action: Exclude<PendingAction, null>,
      work: () => Promise<Result>,
    ): Promise<Result | null> => {
      const request = Symbol(action);
      const url = window.location.pathname + window.location.search;
      const isCurrent = () =>
        currentAction.current === request &&
        window.location.pathname + window.location.search === url;
      currentAction.current = request;
      setError("");
      setPendingAction(action);
      try {
        const result = await work();
        return isCurrent() ? result : null;
      } catch (cause) {
        if (isCurrent()) setError(toActionableError(cause));
        return null;
      } finally {
        if (currentAction.current === request) {
          currentAction.current = null;
          setPendingAction(null);
        }
      }
    },
    [],
  );

  const loadPlayerRecord = useCallback(
    async () => await convex.query(api.players.getRecord, {}),
    [convex],
  );

  const playAsGuest = async () => {
    const user = await getHexclaveClientApp().getUser({ or: "anonymous" });
    if (!user.isAnonymous) {
      setAccountChanged(true);
      return;
    }
    setGuest(user);
  };

  const signOut = useCallback(async () => {
    const user = await getCurrentUser();
    if (!user || user.id !== claims?.id) {
      window.location.replace("/");
      return;
    }
    await user.signOut({ redirectUrl: "/" });
  }, [claims?.id, getCurrentUser]);

  if (accountChanged) {
    return (
      <NoticeScreen
        actionLabel="Go home"
        message="Your account changed in this browser. Go home to continue with the current account."
        onAction={() => window.location.replace("/")}
        title="Account changed"
      />
    );
  }

  if (connectionFailed) {
    return (
      <NoticeScreen
        actionLabel="Try again"
        message="We couldn't reach your account. Check your connection, then try again."
        onAction={() => window.location.reload()}
        title="Can't connect"
      />
    );
  }

  if (claims === undefined) {
    return <FullPageStatus label="Checking your account…" />;
  }

  if (claims === null) {
    return <AuthScreen onPlayAsGuest={playAsGuest} />;
  }

  if (!canPlay(claims)) {
    return <RestrictedAccountScreen onSignOut={signOut} reason={claims.restrictedReason} />;
  }

  if (authenticatedId !== claims.id || session?.userId !== claims.id) {
    return <FullPageStatus label="Connecting to the game…" />;
  }

  const value: AppSessionContextValue = {
    accountLabel: claims.isAnonymous
      ? "Guest account"
      : (claims.primaryEmail ?? claims.displayName ?? "Signed-in player"),
    audioSettings,
    displayName: session.displayName,
    enterRoom,
    error,
    exitRoomLocally,
    isGuest: claims.isAnonymous,
    loadPlayerRecord,
    onAudioSettingsChange: updateAudioSettings,
    onDisplayNameChange: updateDisplayName,
    pendingAction,
    profileImageUrl: claims.profileImageUrl ?? null,
    runAction,
    session,
    setError,
    setPendingAction,
    signOut,
    updateSession,
  };

  return (
    <AppSessionContext.Provider value={value}>
      <MusicHost>{children}</MusicHost>
    </AppSessionContext.Provider>
  );
}

export function useAppSession() {
  const context = useContext(AppSessionContext);
  if (!context) {
    throw new Error("useAppSession must be used within an AppSessionProvider");
  }
  return context;
}

export function useOptionalAppSession() {
  return useContext(AppSessionContext);
}
