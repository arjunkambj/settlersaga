import { ROOM_CODE_LENGTH } from "@settersaga/backend/convex/model/constants";

import { cleanDisplayName } from "@/lib/app/display-name";

const SESSION_STORAGE_KEY = "settersaga:session";
const unsavedValues = new Map<string, { value: string; previous: string | null | undefined }>();
const ROOM_CODE_PATTERN = new RegExp(`^[A-Z0-9]{${ROOM_CODE_LENGTH}}$`);

function readBrowserValue(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

export const browserStorage: Pick<Storage, "getItem" | "setItem"> = {
  getItem(key) {
    const unsaved = unsavedValues.get(key);
    const stored = readBrowserValue(key);
    if (unsaved) {
      if (stored === undefined || stored === (unsaved.previous ?? null)) return unsaved.value;
      unsavedValues.delete(key);
    }
    return stored ?? null;
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      unsavedValues.delete(key);
    } catch {
      unsavedValues.set(key, { value, previous: readBrowserValue(key) });
    }
  },
};

export interface PlayerSession {
  activeCode?: string;
  displayName: string;
  userId: string;
}

export function normalizeRoomCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isRoomCode(value: string): boolean {
  return ROOM_CODE_PATTERN.test(value);
}

type SessionStorage = Pick<Storage, "getItem" | "setItem">;

export function hasPlayerSession(userId: string): boolean {
  return parseStoredSession(browserStorage.getItem(SESSION_STORAGE_KEY))?.userId === userId;
}

export function loadPlayerSession(
  storage: SessionStorage,
  userId: string,
  displayName: string,
): PlayerSession {
  const stored = parseStoredSession(storage.getItem(SESSION_STORAGE_KEY));
  if (stored?.userId === userId) return stored;
  const session = { displayName, userId };
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function updatePlayerSession(
  storage: SessionStorage,
  current: PlayerSession,
  update: (session: PlayerSession) => PlayerSession,
): PlayerSession {
  const next = update(current);
  if (next === current) return current;

  const stored = parseStoredSession(storage.getItem(SESSION_STORAGE_KEY));
  if (stored && stored.userId !== current.userId) return next;
  const merged = stored ? update(stored) : next;
  if (merged !== stored) storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(merged));

  return next.activeCode && next.activeCode !== merged.activeCode
    ? { ...merged, activeCode: next.activeCode }
    : merged;
}

function parseStoredSession(stored: string | null): PlayerSession | null {
  if (!stored) {
    return null;
  }

  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return null;
  }

  if (
    typeof value !== "object" ||
    value === null ||
    !("userId" in value) ||
    typeof value.userId !== "string" ||
    !("displayName" in value) ||
    typeof value.displayName !== "string"
  ) {
    return null;
  }

  const session: PlayerSession = {
    displayName: cleanDisplayName(value.displayName),
    userId: value.userId,
  };
  if (
    "activeCode" in value &&
    typeof value.activeCode === "string" &&
    isRoomCode(value.activeCode)
  ) {
    session.activeCode = value.activeCode;
  }
  return session;
}
