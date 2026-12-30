import {
  BUILD_COSTS,
  DEVELOPMENT_CARD_COST,
  RESOURCE_ORDER,
  totalResources,
  type PlayerGameView,
  type PrivatePlayerState,
  type ResourceInventory,
} from "@settersaga/game";

import { ROBBER_ASSET_PATH } from "@/constants/game/board-assets";
import {
  ACTION_ICON_ASSET_PATHS,
  UNKNOWN_RESOURCE_CARD_ASSET_PATH,
} from "@/constants/game/card-assets";

import { RESOURCE_LABELS } from "@/constants/game/labels";

import type { PhaseCopy } from "./dock-phase-copy";
import { eventActionLabel, noticeText } from "./event-log-model";
import { getMissingInventory, getMissingResourcesReason } from "./resources";
import type { RoomEventView } from "./types";

export type TurnControlState =
  | { kind: "end_turn" }
  | { kind: "roll" }
  | { art: string; kind: "task"; label: string }
  | { kind: "waiting" };

export function getTurnControlState(game: PlayerGameView): TurnControlState {
  const legal = game.legalActions;
  if (legal.discardCount !== null) {
    return { art: UNKNOWN_RESOURCE_CARD_ASSET_PATH, kind: "task", label: "Pick cards" };
  }
  if (legal.canRespondToTrade) {
    return { art: ACTION_ICON_ASSET_PATHS.trade, kind: "task", label: "Reply to offer" };
  }
  if (game.activePlayerId !== game.viewerPlayerId || !legal.isRequiredActor) {
    return { kind: "waiting" };
  }
  if (legal.canRoll) {
    return { kind: "roll" };
  }
  switch (game.phase.kind) {
    case "build_and_trade":
      return { kind: "end_turn" };
    case "move_robber":
      return { art: ROBBER_ASSET_PATH, kind: "task", label: "Pick a tile" };
    case "steal":
      return { art: ROBBER_ASSET_PATH, kind: "task", label: "Pick a player" };
    case "road_building":
      return { art: ACTION_ICON_ASSET_PATHS.road, kind: "task", label: "Pick a path" };
    case "setup_settlement":
      return { art: ACTION_ICON_ASSET_PATHS.settlement, kind: "task", label: "Pick a corner" };
    case "setup_road":
      return { art: ACTION_ICON_ASSET_PATHS.road, kind: "task", label: "Pick a path" };
    default:
      return { kind: "waiting" };
  }
}

const DOCK_LOCKS = {
  discard: { reason: "Discard your cards first" },
  otherTurn: { reason: "It's not your turn yet" },
  crewDiscarding: { reason: "Waiting for others to discard" },
  roll: { reason: "Roll the dice first" },
  robber: { reason: "Move the robber first" },
  steal: { reason: "Pick someone to steal from first" },
  freeRoads: { reason: "Place your free roads first" },
  opening: { reason: "Place your starting pieces first" },
} as const satisfies Record<string, { reason: string }>;

export const ROLL_FIRST_REASON = DOCK_LOCKS.roll.reason;

export function getActionDockLockReason(game: PlayerGameView): string | undefined {
  const legal = game.legalActions;
  if (legal.discardCount !== null) {
    return DOCK_LOCKS.discard.reason;
  }
  if (game.activePlayerId !== game.viewerPlayerId) {
    return DOCK_LOCKS.otherTurn.reason;
  }
  if (!legal.isRequiredActor) {
    return DOCK_LOCKS.crewDiscarding.reason;
  }
  if (legal.canRoll) {
    return DOCK_LOCKS.roll.reason;
  }
  switch (game.phase.kind) {
    case "build_and_trade":
      return undefined;
    case "move_robber":
      return DOCK_LOCKS.robber.reason;
    case "steal":
      return DOCK_LOCKS.steal.reason;
    case "road_building":
      return DOCK_LOCKS.freeRoads.reason;
    default:
      return DOCK_LOCKS.opening.reason;
  }
}

export interface BuildPieceRule {
  label: string;
  noTargetNote: string;
  noTargetReason: string;
  outOfPiecesReason: string;
  piece: "city" | "road" | "settlement";
  remaining: keyof PrivatePlayerState["piecesRemaining"];
  targets: "cityVertexKeys" | "roadEdgeKeys" | "settlementVertexKeys";
}

export const BUILD_PIECE_RULES: readonly BuildPieceRule[] = [
  {
    label: "Road",
    noTargetNote: "No spot",
    noTargetReason: "There's no open path for a road",
    outOfPiecesReason: "You've built all your roads",
    piece: "road",
    remaining: "roads",
    targets: "roadEdgeKeys",
  },
  {
    label: "Settlement",
    noTargetNote: "No spot",
    noTargetReason: "There's no open corner for a settlement. Build a road out first",
    outOfPiecesReason: "You've built all your settlements",
    piece: "settlement",
    remaining: "settlements",
    targets: "settlementVertexKeys",
  },
  {
    label: "City",
    noTargetNote: "No spot",
    noTargetReason: "You need a settlement to upgrade",
    outOfPiecesReason: "You've built all your cities",
    piece: "city",
    remaining: "cities",
    targets: "cityVertexKeys",
  },
];

export type ActionTileStatus =
  | { by: "board" | "supply"; kind: "blocked"; note: string; reason: string }
  | { kind: "ready" }
  | { kind: "short"; missing: ResourceInventory; reason: string };

function getPriceStatus(
  cost: Readonly<ResourceInventory>,
  resources: Readonly<ResourceInventory>,
): Extract<ActionTileStatus, { kind: "short" }> | null {
  const reason = getMissingResourcesReason(cost, resources);
  return reason ? { kind: "short", missing: getMissingInventory(cost, resources), reason } : null;
}

export function getBuildTileStatus(
  rule: BuildPieceRule,
  game: PlayerGameView,
  me: PrivatePlayerState,
): ActionTileStatus {
  if (me.piecesRemaining[rule.remaining] <= 0) {
    return { by: "supply", kind: "blocked", note: "None left", reason: rule.outOfPiecesReason };
  }
  const short = getPriceStatus(BUILD_COSTS[rule.piece], me.resources);
  if (short) {
    return short;
  }
  return game.legalActions[rule.targets].length === 0
    ? { by: "board", kind: "blocked", note: rule.noTargetNote, reason: rule.noTargetReason }
    : { kind: "ready" };
}

export function getDevelopmentCardTileStatus(
  game: PlayerGameView,
  me: PrivatePlayerState,
): ActionTileStatus {
  if (game.developmentCardSupply <= 0) {
    return {
      by: "supply",
      kind: "blocked",
      note: "Deck empty",
      reason: "No development cards are left",
    };
  }
  const short = getPriceStatus(DEVELOPMENT_CARD_COST, me.resources);
  if (short) {
    return short;
  }
  return game.legalActions.canBuyDevelopmentCard
    ? { kind: "ready" }
    : { by: "board", kind: "blocked", note: "Not now", reason: "You can't buy one right now" };
}

export interface RollOutcome {
  actionNumber: number;
  gains: ResourceInventory;
  sum: number;
}

const ROLL_TEXT = /^rolled (\d+) \+ (\d+) \((\d+)\)\.\s*(.*)$/i;

function withoutFinalStop(text: string): string {
  return text.replace(/\.$/, "");
}

const PRODUCTION_GAINS = /^(?: \+\d+ (?:Brick|Sheep|Stone|Wood|Wheat))+(?=, |$)/;

function viewerProduction(production: string, players: PlayerGameView["players"]) {
  let remaining = withoutFinalStop(production);
  let gains: string | null = null;
  while (remaining) {
    const matches = players.filter((player) => remaining.startsWith(`${player.displayName} +`));
    const [player] = matches;
    if (!player || matches.length !== 1) {
      return undefined;
    }
    remaining = remaining.slice(player.displayName.length);
    const share = PRODUCTION_GAINS.exec(remaining)?.[0];
    if (!share) {
      return undefined;
    }
    if (player.isViewer) {
      gains = share.trim().replaceAll(" +", ", +");
    }
    remaining = remaining.slice(share.length + 2);
  }
  return gains;
}

export function summarizeLatestMove(
  event: Pick<RoomEventView, "actorPlayerId" | "kind" | "targetPlayerId" | "text"> | undefined,
  players: PlayerGameView["players"],
): string | null {
  if (!event) {
    return null;
  }
  const text = noticeText(event.text);
  const actor = players.find((player) => player.id === event.actorPlayerId);
  const label = actor ? eventActionLabel(text, actor.displayName) : text;
  if (!actor || label === text) {
    return withoutFinalStop(text);
  }
  const viewer = players.find((player) => player.isViewer);
  const who = actor.isViewer ? "You" : actor.displayName;

  const roll = event.kind === "roll" && ROLL_TEXT.exec(label);
  if (roll) {
    const [, , , sum, production = ""] = roll;
    const gains = viewerProduction(production, players);
    if (gains === undefined || sum === "7") {
      return `${who} rolled ${sum}`;
    }
    if (actor.isViewer) {
      return `You rolled ${sum}: ${gains ?? "nothing for you"}`;
    }
    return gains ? `${who} rolled ${sum}: you got ${gains}` : `${who} rolled ${sum}`;
  }

  const rest = withoutFinalStop(label);
  if (viewer && !actor.isViewer) {
    if (event.kind === "confirm_trade" && event.targetPlayerId === viewer.id) {
      return `${who} traded with you`;
    }
    if (
      (event.kind === "steal" || event.kind === "move_robber_and_steal") &&
      players.filter((player) => player.displayName === viewer.displayName).length === 1
    ) {
      const action = event.kind === "steal" ? "Stole" : "Moved the robber and stole";
      if (rest === `${action} a resource from ${viewer.displayName}`) {
        return `${who} ${action.toLowerCase()} a resource from you`;
      }
    }
  }
  return `${who} ${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
}

export function formatGains(gains: Readonly<ResourceInventory>): string | null {
  const parts = RESOURCE_ORDER.flatMap((resource) =>
    gains[resource] > 0 ? [`+${gains[resource]} ${RESOURCE_LABELS[resource]}`] : [],
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

export function getDockPhaseCopy(
  game: PlayerGameView,
  base: PhaseCopy,
  rollOutcome: RollOutcome | null = null,
): PhaseCopy {
  if (game.phase.kind !== "build_and_trade") {
    return base;
  }
  const isViewerTurn = game.activePlayerId === game.viewerPlayerId;
  if (rollOutcome && rollOutcome.actionNumber === game.actionNumber) {
    const gains = formatGains(rollOutcome.gains);
    return {
      ...base,
      detail: gains
        ? `Rolled ${rollOutcome.sum}: ${isViewerTurn ? "" : "you got "}${gains}`
        : `Rolled ${rollOutcome.sum}: nothing for you`,
    };
  }
  const me = game.players.find((player) => player.isViewer);
  if (!isViewerTurn || !me?.isViewer || !game.legalActions.isRequiredActor) {
    return base;
  }
  const offer = game.tradeOffer;
  if (offer) {
    if (game.legalActions.tradePartnerPlayerIds.length > 0) {
      return { ...base, detail: "Pick a trade partner or cancel your offer" };
    }
    const replies =
      offer.acceptedPlayerIds.length + offer.rejectedPlayerIds.length + offer.counterOffers.length;
    return {
      ...base,
      detail:
        replies < offer.recipientPlayerIds.length
          ? "Waiting for replies to your offer"
          : "You can't afford a counter-offer. Cancel your offer",
    };
  }
  return { ...base, detail: getBuildOptionsLine(game, me) };
}

const BUILD_NAMES: Readonly<Record<BuildPieceRule["piece"], string>> = {
  city: "city",
  road: "road",
  settlement: "settlement",
};

function getBuildOptionsLine(game: PlayerGameView, me: PrivatePlayerState): string {
  if (me.resourceCount === 0) {
    return game.legalActions.playableDevelopmentCards.length > 0
      ? "Play a dev card or end your turn"
      : "No cards to trade. End your turn";
  }
  const pieces = BUILD_PIECE_RULES.filter(
    (rule) => getBuildTileStatus(rule, game, me).kind === "ready",
  ).map((rule) => BUILD_NAMES[rule.piece]);
  const canBuyCard = getDevelopmentCardTileStatus(game, me).kind === "ready";
  const options = [
    pieces.length > 0 ? `Build a ${joinWithOr(pieces)}` : null,
    canBuyCard ? `${pieces.length > 0 ? "buy" : "Buy"} a dev card` : null,
  ].filter((option) => option !== null);
  if (options.length > 0) {
    return options.join(" or ");
  }

  const hasSettlement = game.board.buildings.some(
    (building) => building.playerId === me.id && building.kind === "settlement",
  );
  const goals = [
    {
      cost: BUILD_COSTS.city,
      name: "build a city",
      open: hasSettlement && me.piecesRemaining.cities > 0,
    },
    { cost: DEVELOPMENT_CARD_COST, name: "buy a dev card", open: game.developmentCardSupply > 0 },
    { cost: BUILD_COSTS.road, name: "build a road", open: me.piecesRemaining.roads > 0 },
  ];
  const nearest = goals
    .filter((goal) => goal.open)
    .map((goal) => ({ ...goal, missing: getMissingInventory(goal.cost, me.resources) }))
    .filter((goal) => totalResources(goal.missing) <= 2)
    .sort((left, right) => totalResources(left.missing) - totalResources(right.missing))[0];
  if (nearest && totalResources(nearest.missing) > 0) {
    const short = RESOURCE_ORDER.filter((resource) => nearest.missing[resource] > 0);
    const [only] = short;
    return short.length === 1 && only
      ? `Trade for ${nearest.missing[only]} ${RESOURCE_LABELS[only]} to ${nearest.name}`
      : `Trade for ${totalResources(nearest.missing)} cards to ${nearest.name}`;
  }
  return "Nothing to build yet. Trade or end your turn";
}

function joinWithOr(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
}
