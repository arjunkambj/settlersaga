import {
  getTradeTermsWith,
  totalResources,
  type GamePhase,
  type ResourceInventory,
  type TradeOffer,
} from "@settersaga/game";

import type { RoomEventView } from "@/lib/game/types";

export const SOUND_EFFECT_PATHS = {
  action: "/sound-effects/action-feedback.mp3",
  cardGain: "/sound-effects/card-gain.mp3",
  city: "/sound-effects/city-placed.mp3",
  dice: "/sound-effects/magic-dice.mp3",
  gameOver: "/sound-effects/game-over.mp3",
  resource: "/sound-effects/resource-change.mp3",
  robber: "/sound-effects/robber-alert.mp3",
  road: "/sound-effects/road-placed.mp3",
  settlement: "/sound-effects/settlement-placed.mp3",
  trade: "/sound-effects/trade-resolved.mp3",
  nextTurn: "/sound-effects/next-turn.mp3",
  turn: "/sound-effects/your-turn.mp3",
  victory: "/sound-effects/victory.mp3",
} as const;

export type SoundEffect = keyof typeof SOUND_EFFECT_PATHS;

export const SOUND_EFFECTS = Object.keys(SOUND_EFFECT_PATHS) as SoundEffect[];

interface SoundEffectMix {
  cooldownMs: number;
  duckMs: number;
  priority: 0 | 1 | 2;
  vary: boolean;
}

export const SOUND_EFFECT_MIX: Record<SoundEffect, SoundEffectMix> = {
  action: { cooldownMs: 120, duckMs: 0, priority: 0, vary: true },
  cardGain: { cooldownMs: 250, duckMs: 0, priority: 0, vary: true },
  city: { cooldownMs: 250, duckMs: 0, priority: 1, vary: false },
  dice: { cooldownMs: 400, duckMs: 0, priority: 1, vary: true },
  gameOver: { cooldownMs: 3000, duckMs: 1400, priority: 2, vary: false },
  nextTurn: { cooldownMs: 700, duckMs: 0, priority: 0, vary: false },
  resource: { cooldownMs: 250, duckMs: 0, priority: 0, vary: true },
  road: { cooldownMs: 150, duckMs: 0, priority: 1, vary: true },
  robber: { cooldownMs: 1500, duckMs: 900, priority: 2, vary: false },
  settlement: { cooldownMs: 250, duckMs: 0, priority: 1, vary: true },
  trade: { cooldownMs: 300, duckMs: 0, priority: 1, vary: true },
  turn: { cooldownMs: 1500, duckMs: 900, priority: 2, vary: false },
  victory: { cooldownMs: 3000, duckMs: 1800, priority: 2, vary: false },
};

export const CUE_MASK_MS = 180;
export const CARD_GAIN_AFTER_DICE_MS = 420;
const VARIATION_CENTS = 40;
const VARIATION_DB = 1.5;

export interface TimedCue {
  delayMs: number;
  sound: SoundEffect;
}

export function createCueGate() {
  const lastStartedAt = new Map<SoundEffect, number>();
  let mask = { at: Number.NEGATIVE_INFINITY, priority: 0 };

  return {
    tryStart(sound: SoundEffect, now: number): boolean {
      const mix = SOUND_EFFECT_MIX[sound];
      if (now - (lastStartedAt.get(sound) ?? Number.NEGATIVE_INFINITY) < mix.cooldownMs) {
        return false;
      }
      const masked = now - mask.at < CUE_MASK_MS;
      if (masked && mix.priority < mask.priority) {
        return false;
      }
      lastStartedAt.set(sound, now);
      if (!masked || mix.priority >= mask.priority) {
        mask = { at: now, priority: mix.priority };
      }
      return true;
    },
  };
}

export function getCueVariation(
  sound: SoundEffect,
  random: () => number = Math.random,
): { gain: number; playbackRate: number } {
  if (!SOUND_EFFECT_MIX[sound].vary) {
    return { gain: 1, playbackRate: 1 };
  }
  const cents = (random() * 2 - 1) * VARIATION_CENTS;
  const decibels = (random() * 2 - 1) * VARIATION_DB;
  return { gain: 10 ** (decibels / 20), playbackRate: 2 ** (cents / 1200) };
}

export function getEventSound(
  kind: RoomEventView["kind"],
  currentPhaseKind: GamePhase["kind"],
): SoundEffect | null {
  if (kind === "place_settlement" && currentPhaseKind === "setup_road") {
    return null;
  }

  switch (kind) {
    case "roll":
      return "dice";
    case "place_road":
      return "road";
    case "place_settlement":
      return "settlement";
    case "build_city":
      return "city";
    case "move_robber":
    case "move_robber_and_steal":
      return "robber";
    case "play_knight":
    case "play_monopoly":
    case "play_road_building":
    case "play_year_of_plenty":
      return "action";
    case "discard":
    case "steal":
      return "resource";
    case "confirm_trade":
    case "trade_bank":
      return "trade";
    case "cancel_trade":
    case "counter_trade":
    case "game_started":
    case "propose_trade":
    case "respond_trade":
      return "action";
    default:
      return null;
  }
}

export function getViewerEventSound(
  event: Pick<RoomEventView, "actorPlayerId" | "kind">,
  currentPhaseKind: GamePhase["kind"],
  viewerPlayerId: string,
  closedOffer: TradeOffer | null,
  viewerHandChanged: boolean,
): SoundEffect | null {
  const involvesViewer =
    event.actorPlayerId === viewerPlayerId ||
    (event.kind === "confirm_trade" &&
      viewerHandChanged &&
      closedOffer !== null &&
      getTradeTermsWith(closedOffer, viewerPlayerId) !== null);
  return involvesViewer ? getEventSound(event.kind, currentPhaseKind) : null;
}

function rolledSeven(kind: RoomEventView["kind"], currentPhaseKind: GamePhase["kind"]) {
  return kind === "roll" && (currentPhaseKind === "discard" || currentPhaseKind === "move_robber");
}

export function getViewerEventCues(
  event: Pick<RoomEventView, "actorPlayerId" | "kind">,
  currentPhaseKind: GamePhase["kind"],
  viewerPlayerId: string,
  closedOffer: TradeOffer | null,
  previousHand: Readonly<ResourceInventory>,
  hand: Readonly<ResourceInventory>,
): TimedCue[] {
  const handDelta = totalResources(hand) - totalResources(previousHand);
  const handChanged = (Object.keys(hand) as (keyof ResourceInventory)[]).some(
    (resource) => hand[resource] !== previousHand[resource],
  );
  const sound = getViewerEventSound(
    event,
    currentPhaseKind,
    viewerPlayerId,
    closedOffer,
    handChanged,
  );

  if (sound === "dice") {
    return handDelta > 0
      ? [
          { delayMs: 0, sound },
          { delayMs: CARD_GAIN_AFTER_DICE_MS, sound: "cardGain" },
        ]
      : [{ delayMs: 0, sound }];
  }
  if (sound) {
    return [{ delayMs: 0, sound }];
  }
  if (rolledSeven(event.kind, currentPhaseKind)) {
    return [{ delayMs: 0, sound: "robber" }];
  }
  if (handDelta > 0) {
    return [{ delayMs: 0, sound: "cardGain" }];
  }
  if (handDelta < 0) {
    return [{ delayMs: 0, sound: "resource" }];
  }
  return [];
}

export function getTradeOfferSound(
  previousOffer: TradeOffer | null,
  offer: TradeOffer | null,
  viewerPlayerId: string,
): SoundEffect | null {
  if (!offer) {
    return null;
  }
  if (offer.offerActionNumber !== previousOffer?.offerActionNumber) {
    return offer.recipientPlayerIds.includes(viewerPlayerId) ? "action" : null;
  }
  return offer.proposerPlayerId === viewerPlayerId &&
    offer.acceptedPlayerIds.length + offer.counterOffers.length >
      previousOffer.acceptedPlayerIds.length + previousOffer.counterOffers.length
    ? "action"
    : null;
}

export function getGameEndSound(
  previousWinnerPlayerId: string | null,
  winnerPlayerId: string | null,
  viewerPlayerId: string,
): SoundEffect | null {
  if (previousWinnerPlayerId !== null || winnerPlayerId === null) {
    return null;
  }
  return winnerPlayerId === viewerPlayerId ? "victory" : "gameOver";
}
