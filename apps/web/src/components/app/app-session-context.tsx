"use client";

import type { CurrentUser } from "@hexclave/js";
import { api } from "@settersaga/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { useReauthenticateConvex } from "@/components/Providers";
import { AuthScreen, RestrictedAccountScreen } from "@/components/auth/auth-screen";
import { MusicHost } from "@/components/audio/background-music";
import { FullPageStatus } from "@/components/ui/full-page-status";
import { NoticeScreen } from "@/components/ui/notice-screen";
import { hexclaveClientApp } from "@/hexclave/client";
import { toActionableError } from "@/lib/app/action-errors";
import { cleanDisplayName } from "@/lib/app/display-name";
import type { PendingAction } from "@/lib/app/pending-action";
import {
  DEFAULT_AUDIO_SETTINGS,
  readAudioSettings,
  writeAudioSettings,
  type AudioSettings,
} from "@/lib/audio-settings";
import { type PlayerSession, readPlayerSession, writePlayerSession } from "@/lib/session";

type AuthClaims = Pick<
  CurrentUser,
  "displayName" | "id" | "isAnonymous" | "isRestricted" | "primaryEmail" | "restrictedReason"
>;

export interface AppSessionContextValue {
  accountLabel: string;
  audioSettings: AudioSettings;
  displayName: string;
  enterRoom: (code: string) => void;
  error: string;
  exitRoomLocally: () => void;
  isGuest: boolean;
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

const toClaims = ({
  displayName,
  id,
  isAnonymous,
  isRestricted,
  primaryEmail,
  restrictedReason,
}: AuthClaims): AuthClaims => ({
  displayName,
  id,
  isAnonymous,
  isRestricted,
  primaryEmail,
  restrictedReason,
});

const canPlay = (claims: AuthClaims) => claims.isAnonymous || !claims.isRestricted;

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
  const reauthenticateConvex = useReauthenticateConvex();
  const pathname = usePathname();
  const router = useRouter();
  const [claims, setClaims] = useState<AuthClaims | null | undefined>(
    initiallySignedOut ? null : undefined,
  );
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [userLoadFailed, setUserLoadFailed] = useState(false);
  const [audioSettings, setAudioSettings] = useState(DEFAULT_AUDIO_SETTINGS);
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [error, setError] = useState("");
  const [errorPathname, setErrorPathname] = useState(pathname);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const renameSeats = useMutation(api.rooms.updateDisplayName);

  if (pathname !== errorPathname) {
    setErrorPathname(pathname);
    setError("");
  }

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setAudioSettings(readAudioSettings(window.localStorage));
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadExistingGuest = async () => {
      const partial = await hexclaveClientApp.getPartialUser({
        from: "token",
        or: "anonymous-if-exists",
      });
      return partial?.isAnonymous ? await hexclaveClientApp.getUser({ or: "anonymous" }) : null;
    };

    const loadUser = async () => {
      try {
        const partial = await hexclaveClientApp.getPartialUser({
          from: "token",
          or: "anonymous-if-exists",
        });
        if (!cancelled && partial) {
          setClaims(toClaims(partial));
        }
      } catch {}

      try {
        const currentUser =
          (await hexclaveClientApp.getUser({ includeRestricted: true })) ??
          (await loadExistingGuest());
        if (!cancelled) {
          setProfileImageUrl(currentUser?.profileImageUrl ?? null);
          setClaims(currentUser ? toClaims(currentUser) : null);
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
  }, []);

  useEffect(() => {
    if (!claims || !canPlay(claims)) {
      return;
    }
    // oxlint-disable-next-line react/set-state-in-effect
    setSession(readPlayerSession(window.localStorage, claims.id, getDefaultDisplayName(claims)));
  }, [claims]);

  useEffect(() => {
    if (session) {
      writePlayerSession(window.localStorage, session);
    }
  }, [session]);

  const updateAudioSettings = useCallback((settings: AudioSettings) => {
    setAudioSettings(settings);
    writeAudioSettings(window.localStorage, settings);
  }, []);

  const updateSession = useCallback((update: (current: PlayerSession) => PlayerSession) => {
    setSession((current) => current && update(current));
  }, []);

  const updateDisplayName = useCallback(
    async (value: string) => {
      const displayName = cleanDisplayName(value);
      await renameSeats({ displayName });
      updateSession((current) => ({ ...current, displayName }));
    },
    [renameSeats, updateSession],
  );

  const enterRoom = useCallback(
    (code: string) => {
      updateSession((current) => ({ ...current, activeCode: code }));
      router.push(`/room/${encodeURIComponent(code)}`);
    },
    [router, updateSession],
  );

  const exitRoomLocally = useCallback(() => {
    updateSession(({ activeCode: _activeCode, ...current }) => current);
    router.push("/");
  }, [router, updateSession]);

  const runAction = useCallback(
    async <Result,>(
      action: Exclude<PendingAction, null>,
      work: () => Promise<Result>,
    ): Promise<Result | null> => {
      setError("");
      setPendingAction(action);
      try {
        return await work();
      } catch (cause) {
        setError(toActionableError(cause));
        return null;
      } finally {
        setPendingAction((current) => (current === action ? null : current));
      }
    },
    [],
  );

  const playAsGuest = async () => {
    const guest = await hexclaveClientApp.getUser({ or: "anonymous" });
    reauthenticateConvex();
    setProfileImageUrl(guest.profileImageUrl);
    setClaims(toClaims(guest));
  };

  const signOut = useCallback(async () => {
    await hexclaveClientApp.signOut({ redirectUrl: "/" });
  }, []);

  if (userLoadFailed && claims === undefined) {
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

  const displayName = session?.displayName ?? getDefaultDisplayName(claims);

  const value: AppSessionContextValue = {
    accountLabel: claims.isAnonymous
      ? "Guest account"
      : (claims.primaryEmail ?? claims.displayName ?? "Signed-in player"),
    audioSettings,
    displayName,
    enterRoom,
    error,
    exitRoomLocally,
    isGuest: claims.isAnonymous,
    onAudioSettingsChange: updateAudioSettings,
    onDisplayNameChange: updateDisplayName,
    pendingAction,
    profileImageUrl,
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
