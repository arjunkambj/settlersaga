import {
  ANY_PORT_TRADE_RATIO,
  BANK_TRADE_RATIO,
  RESOURCE_ORDER,
  RESOURCE_PORT_TRADE_RATIO,
  emptyInventory,
  getBoardTopology,
  totalResources,
  type PlayerGameView,
  type ResourceInventory,
  type ResourceType,
} from "@settersaga/game";

import { RESOURCE_LABELS } from "@/constants/game/labels";

export function getMissingInventory(
  required: Readonly<ResourceInventory>,
  available: Readonly<ResourceInventory>,
): ResourceInventory {
  const missing = emptyInventory();
  for (const resource of RESOURCE_ORDER) {
    missing[resource] = Math.max(0, required[resource] - available[resource]);
  }
  return missing;
}

export function formatInventory(inventory: Readonly<ResourceInventory>): string {
  const parts = RESOURCE_ORDER.flatMap((resource) =>
    inventory[resource] > 0 ? [`${inventory[resource]} ${RESOURCE_LABELS[resource]}`] : [],
  );
  return parts.length > 0 ? parts.join(", ") : "no cards";
}

export function getMissingResourcesReason(
  cost: Readonly<ResourceInventory>,
  resources: Readonly<ResourceInventory>,
): string | null {
  const missing = getMissingInventory(cost, resources);
  if (totalResources(missing) === 0) {
    return null;
  }
  const parts = RESOURCE_ORDER.flatMap((resource) =>
    missing[resource] > 0 ? [`${missing[resource]} ${RESOURCE_LABELS[resource]}`] : [],
  );
  const last = parts.pop();
  return `You need ${parts.length > 0 ? `${parts.join(", ")} and ${last}` : last}`;
}

export function getBankRates(
  board: PlayerGameView["board"],
  playerId: string,
): Record<ResourceType, number> {
  const edgeVertices = getBoardTopology(board.tiles).edgeVertices;
  const ownedCorners = new Set(
    board.buildings
      .filter((building) => building.playerId === playerId)
      .map((building) => building.vertexKey),
  );
  const ownedPorts = new Set(
    board.ports
      .filter((port) => edgeVertices[port.edgeKey]?.some((vertex) => ownedCorners.has(vertex)))
      .map((port) => port.trade),
  );
  const base = ownedPorts.has("any") ? ANY_PORT_TRADE_RATIO : BANK_TRADE_RATIO;
  const rates = {} as Record<ResourceType, number>;
  for (const resource of RESOURCE_ORDER) {
    rates[resource] = ownedPorts.has(resource) ? RESOURCE_PORT_TRADE_RATIO : base;
  }
  return rates;
}
