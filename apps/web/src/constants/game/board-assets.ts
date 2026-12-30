import type { TerrainType } from "@settersaga/game";

export const BOARD_TILE = {
  radius: 145,
  renderSize: 364,
} as const;

export const TERRAIN_ATLAS_ASSET_PATH = "/game-assets/terrain/terrain-atlas-board.webp";

export const TERRAIN_ICON_ASSET_PATHS: Readonly<Record<TerrainType, string>> = {
  desert: "/game-assets/terrain/icons/desert.webp",
  fields: "/game-assets/terrain/icons/fields.webp",
  forest: "/game-assets/terrain/icons/forest.webp",
  hills: "/game-assets/terrain/icons/hills.webp",
  mountains: "/game-assets/terrain/icons/mountains.webp",
  pasture: "/game-assets/terrain/icons/pasture.webp",
};

export const TERRAIN_GROUND_ATLAS_ASSET_PATH = "/game-assets/terrain/ground-atlas.webp";

export const TERRAIN_FEATURE_ASSET_PATHS: Readonly<Record<TerrainType, string>> = {
  desert: "/game-assets/terrain/features/desert.webp",
  fields: "/game-assets/terrain/features/fields.webp",
  forest: "/game-assets/terrain/features/forest.webp",
  hills: "/game-assets/terrain/features/hills.webp",
  mountains: "/game-assets/terrain/features/mountains.webp",
  pasture: "/game-assets/terrain/features/pasture.webp",
};

export const TERRAIN_ATLAS = {
  columns: 3,
  frameSize: 512,
  frames: {
    desert: { column: 2, row: 1 },
    fields: { column: 0, row: 0 },
    forest: { column: 1, row: 0 },
    hills: { column: 2, row: 0 },
    mountains: { column: 0, row: 1 },
    pasture: { column: 1, row: 1 },
  },
  rows: 2,
} as const;

export const PIECE_ASSET_PATHS = {
  city: "/game-assets/pieces/city-piece.png",
  road: "/game-assets/pieces/road-piece.png",
  settlement: "/game-assets/pieces/settlement-piece.png",
} as const;

export const BOARD_PIECE_ART_PATHS = {
  city: "/game-assets/pieces/board/city.webp",
  settlement: "/game-assets/pieces/board/settlement.webp",
} as const;

export const ROAD_TEXTURE_ASSET_PATH = "/game-assets/pieces/board/road-texture.webp";

export const ROBBER_ASSET_PATH = "/game-assets/pieces/robber-piece.webp";

export const OCEAN_BOARD_ASSET_PATH = "/game-assets/ui/ocean-board-canvas.webp";
export const PORT_DOCK_ASSET_PATH = "/game-assets/ui/port-bridge.png";
export const PORT_WALKWAY_ASSET_PATH = "/game-assets/ui/port-pier.webp";
export const PORT_BOAT_ASSET_PATH = "/game-assets/ui/port-ship.webp";
export const PORT_BOAT_RENDER_SIZE = {
  height: 112,
  width: 86,
} as const;
export const PORT_BOAT_SAIL = {
  centerX: 0.49,
  centerY: 0.4,
  height: 0.37,
  width: 0.82,
} as const;
