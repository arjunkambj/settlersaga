import { assertGameState, createBoard, createDiceRollCounts } from "@settersaga/game";
import type { GameState } from "@settersaga/game";

import { fail } from "./errors";

type Building = GameState["board"]["buildings"][number];
type DiceRoll = GameState["balancedDiceBag"][number];
type Road = GameState["board"]["roads"][number];

type PackedBuilding = readonly [vertex: string, playerIndex: number, kind: Building["kind"]];
type PackedDiceRoll = readonly [first: number, second: number];
type PackedRoad = readonly [edge: string, playerIndex: number];

type StoredGameState = Omit<GameState, "balancedDiceBag" | "board" | "diceRollCounts"> & {
  balancedDiceBag: readonly (DiceRoll | PackedDiceRoll)[];
  board: {
    buildings: readonly (Building | PackedBuilding)[];
    roads: readonly (PackedRoad | Road)[];
    robberTileId: string;
  };
  diceRollCounts?: number[];
};

const VERTEX_PREFIX = "vertex:";
const EDGE_PREFIX = "edge:";

const packKey = (key: string) => key.replace(EDGE_PREFIX, "").replaceAll(VERTEX_PREFIX, "");
const unpackVertexKey = (vertex: string) => `${VERTEX_PREFIX}${vertex}`;
const unpackEdgeKey = (edge: string) =>
  `${EDGE_PREFIX}${edge.split("|").map(unpackVertexKey).join("|")}`;

function isPacked<Packed extends readonly unknown[]>(value: object | Packed): value is Packed {
  return Array.isArray(value);
}

export function serializeGameState(state: GameState): string {
  try {
    assertGameState(state);
  } catch (error) {
    fail(
      "CORRUPT_GAME_STATE",
      error instanceof Error ? error.message : "Game state failed integrity validation.",
    );
  }
  const { buildings, roads, robberTileId } = state.board;
  const playerIndexes = new Map(state.players.map((player, index) => [player.id, index]));
  const stored: StoredGameState = {
    ...state,
    balancedDiceBag: state.balancedDiceBag.map(({ first, second }) => [first, second]),
    board: {
      buildings: buildings.map(({ kind, playerId, vertexKey }) => [
        packKey(vertexKey),
        playerIndexes.get(playerId)!,
        kind,
      ]),
      roads: roads.map(({ edgeKey, playerId }) => [packKey(edgeKey), playerIndexes.get(playerId)!]),
      robberTileId,
    },
  };
  return JSON.stringify(stored);
}

export function parseGameState(stateJson: string): GameState {
  const stored: StoredGameState = JSON.parse(stateJson);
  const { buildings, roads, robberTileId } = stored.board;
  const playerIdAt = (index: number) => stored.players[index]!.id;
  return {
    ...stored,
    balancedDiceBag: stored.balancedDiceBag.map((roll) =>
      isPacked<PackedDiceRoll>(roll)
        ? { first: roll[0], second: roll[1], sum: roll[0] + roll[1] }
        : roll,
    ),
    board: {
      ...createBoard(stored.settings.map, stored.seed),
      buildings: buildings.map((building) =>
        isPacked<PackedBuilding>(building)
          ? {
              kind: building[2],
              playerId: playerIdAt(building[1]),
              vertexKey: unpackVertexKey(building[0]),
            }
          : building,
      ),
      roads: roads.map((road) =>
        isPacked<PackedRoad>(road)
          ? { edgeKey: unpackEdgeKey(road[0]), playerId: playerIdAt(road[1]) }
          : road,
      ),
      robberTileId,
    },
    diceRollCounts: stored.diceRollCounts ?? createDiceRollCounts(),
    tradeOffer: stored.tradeOffer
      ? { ...stored.tradeOffer, counterOffers: stored.tradeOffer.counterOffers ?? [] }
      : null,
  };
}
