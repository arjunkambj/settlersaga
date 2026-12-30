"use client";

import {
  RESOURCE_ORDER,
  emptyInventory,
  type PlayerGameView,
  type PrivatePlayerState,
  type ResourceInventory,
} from "@settersaga/game";
import { useEffect, useRef, useState } from "react";

import type { RollOutcome } from "@/lib/game/dock-actions";

const ROLL_OUTCOME_MS = 6_000;

interface Snapshot {
  actionNumber: number;
  phaseKind: PlayerGameView["phase"]["kind"];
  resources: ResourceInventory;
  turnNumber: number;
}

export function useRollOutcome(game: PlayerGameView, me: PrivatePlayerState): RollOutcome | null {
  const previousRef = useRef<Snapshot | null>(null);
  const [outcome, setOutcome] = useState<RollOutcome | null>(null);

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = {
      actionNumber: game.actionNumber,
      phaseKind: game.phase.kind,
      resources: { ...me.resources },
      turnNumber: game.turnNumber,
    };
    const roll = game.lastDiceRoll;
    if (
      !previous ||
      !roll ||
      roll.sum === 7 ||
      previous.actionNumber + 1 !== game.actionNumber ||
      previous.phaseKind !== "roll" ||
      previous.turnNumber !== game.turnNumber ||
      game.phase.kind !== "build_and_trade"
    ) {
      return;
    }
    const gains = emptyInventory();
    for (const resource of RESOURCE_ORDER) {
      gains[resource] = Math.max(0, me.resources[resource] - previous.resources[resource]);
    }
    setOutcome({ actionNumber: game.actionNumber, gains, sum: roll.sum });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [game.actionNumber]);

  useEffect(() => {
    if (!outcome) {
      return;
    }
    const timeoutId = window.setTimeout(() => setOutcome(null), ROLL_OUTCOME_MS);
    return () => window.clearTimeout(timeoutId);
  }, [outcome]);

  return outcome && outcome.actionNumber === game.actionNumber ? outcome : null;
}
