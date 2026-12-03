"use client";

import type { PlayerGameView } from "@settersaga/game";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  createCardFlightStore,
  type CardFlightSnapshot,
  type CardFlightStore,
} from "@/lib/game/card-flight-store";
import {
  getFlightCountChanges,
  trackCardFlights,
  type CardFlightPlan,
  type FlightCountChange,
} from "@/lib/game/card-flights";
import type { RoomEventView } from "@/lib/game/types";

export interface IncomingCardFlights {
  actionNumber: number;
  changes: readonly FlightCountChange[];
  plan: CardFlightPlan;
  viewerPlayerId: string;
}

export interface CardFlights {
  incoming: IncomingCardFlights | null;
  store: CardFlightStore;
}

interface CardFlightState extends CardFlights {
  incomingPending: ReadonlyMap<string, number>;
}

const CardFlightContext = createContext<CardFlightState | null>(null);

export function CardFlightProvider({
  children,
  events,
  game,
  isConnected,
}: {
  children: ReactNode;
  events: readonly RoomEventView[];
  game: PlayerGameView;
  isConnected: boolean;
}) {
  const [store] = useState(() => createCardFlightStore());
  const [tracker, setTracker] = useState(() =>
    trackCardFlights(null, { events, game, isConnected, now: performance.now(), visible: true }),
  );
  let current = tracker;
  if (
    tracker.game !== game ||
    tracker.lastEventId !== events.at(-1)?.id ||
    tracker.wasConnected !== isConnected
  ) {
    current = trackCardFlights(tracker, {
      events,
      game,
      isConnected,
      // oxlint-disable-next-line react/purity
      now: performance.now(),
      visible: document.visibilityState !== "hidden",
    });
    setTracker(current);
  }

  const incoming = useMemo<IncomingCardFlights | null>(
    () =>
      current.plan && {
        actionNumber: current.game.actionNumber,
        changes: getFlightCountChanges(current.plan, current.game.viewerPlayerId),
        plan: current.plan,
        viewerPlayerId: current.game.viewerPlayerId,
      },
    [current],
  );
  const value = useMemo<CardFlightState>(() => {
    const incomingPending = new Map<string, number>();
    for (const change of incoming?.changes ?? []) {
      incomingPending.set(change.target, (incomingPending.get(change.target) ?? 0) + change.delta);
    }
    return { incoming, incomingPending, store };
  }, [incoming, store]);

  useLayoutEffect(() => {
    if (incoming && !store.knows(incoming.plan)) {
      store.hold(incoming.plan, { actionNumber: incoming.actionNumber, carried: [], changes: [] });
    }
  }, [incoming, store]);
  useEffect(() => () => store.releaseAll(), [store]);

  return <CardFlightContext.Provider value={value}>{children}</CardFlightContext.Provider>;
}

export function useCardFlights(): CardFlights | null {
  return useContext(CardFlightContext);
}

const subscribeToNothing = () => () => {};

export function useShownCount(target: string | null, count: number): number {
  const state = useContext(CardFlightContext);
  const pending = useSyncExternalStore(
    state?.store.subscribe ?? subscribeToNothing,
    () => (state && target ? getPending(state, state.store.getSnapshot(), target) : 0),
    () => 0,
  );
  return Math.max(0, count - pending);
}

export function useShownCounts(
  targets: readonly string[],
): (target: string, count: number) => number {
  const state = useContext(CardFlightContext);
  const pendingList = useSyncExternalStore(
    state?.store.subscribe ?? subscribeToNothing,
    () =>
      state
        ? targets.map((target) => getPending(state, state.store.getSnapshot(), target)).join()
        : "",
    () => "",
  );
  const pending = pendingList.split(",").map(Number);
  return (target, count) => Math.max(0, count - (pending[targets.indexOf(target)] || 0));
}

function getPending(
  { incoming, incomingPending }: CardFlightState,
  snapshot: CardFlightSnapshot,
  target: string,
): number {
  const waiting =
    incoming && !snapshot.knows(incoming.plan) ? (incomingPending.get(target) ?? 0) : 0;
  return (snapshot.pending.get(target) ?? 0) + waiting;
}
