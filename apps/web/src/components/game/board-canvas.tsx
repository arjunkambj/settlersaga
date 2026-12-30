"use client";

import {
  NUMBER_TOKEN_PIPS,
  type PixelCoordinate,
  type PlayerColor,
  type PlayerGameView,
  type ResourceType,
  type TerrainType,
} from "@settersaga/game";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { preload } from "react-dom";

import { getPlayerPieceArt } from "@/components/game/board-piece-art";
import {
  BOARD_PIECE_ART_PATHS,
  PORT_BOAT_ASSET_PATH,
  PORT_BOAT_RENDER_SIZE,
  PORT_BOAT_SAIL,
  PORT_WALKWAY_ASSET_PATH,
  ROAD_TEXTURE_ASSET_PATH,
  ROBBER_ASSET_PATH,
  TERRAIN_ATLAS,
  TERRAIN_FEATURE_ASSET_PATHS,
  TERRAIN_GROUND_ATLAS_ASSET_PATH,
  TERRAIN_ICON_ASSET_PATHS,
} from "@/constants/game/board-assets";
import {
  BOARD_CANVAS,
  ROAD_MARKER_LENGTH,
  ROAD_WIDTH,
  ROBBER_SIZE,
  getPortPlacement,
  getRobberPoint,
  getTilePoint,
  getVertexPoint,
  type BoardLayout,
  type PortPlacement,
} from "@/lib/game/board-layout";
import { mixColor, withAlpha } from "@/lib/game/canvas-colors";

type Board = PlayerGameView["board"];
type NumberToken = NonNullable<Board["tiles"][number]["numberToken"]>;

export interface BoardCanvasTarget {
  readonly angle: number;
  readonly armed?: boolean;
  readonly asset: "city" | "road" | "robber" | "settlement";
  readonly disabled?: boolean;
  readonly highlighted?: boolean;
  readonly point: Readonly<PixelCoordinate>;
  readonly quiet?: boolean;
  readonly theme: PlayerColor;
}

export interface BoardCanvasProps {
  board: Board;
  boardLayout: BoardLayout;
  playerThemes: ReadonlyMap<string, PlayerColor>;
  renderScale: number;
  rolledNumber: number | null;
  targets: readonly BoardCanvasTarget[];
}

interface StaticScene {
  boardLayout: BoardLayout;
  ports: Board["ports"];
  renderScale: number;
  tiles: Board["tiles"];
}

interface DynamicScene {
  arrivals: ReadonlyMap<string, number>;
  boardLayout: BoardLayout;
  buildings: Board["buildings"];
  playerThemes: ReadonlyMap<string, PlayerColor>;
  renderScale: number;
  roads: Board["roads"];
  robberTileId: string;
  rolledNumber: number | null;
  targets: readonly BoardCanvasTarget[];
  tiles: Board["tiles"];
}

type SceneRenderer<Scene> = (
  canvas: HTMLCanvasElement,
  scene: Scene,
  isCancelled: () => boolean,
) => Promise<void>;

const MAX_CANVAS_PIXEL_RATIO = 3;

const TILE_GAP = 0.045;
const GROUND_TEXTURE_OPACITY = 0.4;
const TILE_BEVEL = 0.05;
const TERRAIN_FEATURE_WIDTH = 0.78;
const TERRAIN_FEATURE_OFFSET_Y = -0.46;
const TOKEN_RADIUS = 0.4;
const TOKEN_OFFSET_Y = 0.25;
const TOUCHED_TOKEN_SCALE = 1.14;
const SETTLEMENT_ART_SIZE = 0.72;
const CITY_ART_SIZE = 0.94;
const ROAD_DEPTH = 0.05;
const ROAD_OUTLINE = 0.03;
const ROAD_END_GAP = 0.13;
const PORT_WALKWAY_WIDTH = 0.2;

const PIECE_ARRIVAL_MS = 520;
const PIECE_ARRIVAL_DROP = 0.6;

const VERTEX_MARKER_RADIUS = 0.13;
const VERTEX_GLOW_RADIUS = 0.36;
const TARGET_DISABLED_ALPHA = 0.2;
const TARGET_PREVIEW_ALPHA = 0.62;
const TARGET_ARMED_ALPHA = 1;
const CONFIRM_BADGE_RADIUS = 0.17;
const BLOCKED_TILE_SHADE = 0.42;

const RESOURCE_TERRAIN: Readonly<Record<ResourceType, TerrainType>> = {
  brick: "hills",
  sheep: "pasture",
  stone: "mountains",
  tree: "forest",
  wheat: "fields",
};

const STATIC_ART_PATHS = [
  TERRAIN_GROUND_ATLAS_ASSET_PATH,
  ...Object.values(TERRAIN_FEATURE_ASSET_PATHS),
  ...Object.values(TERRAIN_ICON_ASSET_PATHS),
  PORT_BOAT_ASSET_PATH,
  PORT_WALKWAY_ASSET_PATH,
];
const DYNAMIC_ART_PATHS = [
  ROBBER_ASSET_PATH,
  ROAD_TEXTURE_ASSET_PATH,
  ...Object.values(BOARD_PIECE_ART_PATHS),
];

const imagePromises = new Map<string, Promise<HTMLImageElement | null>>();
const loadedImages = new Map<string, HTMLImageElement>();

export const BoardCanvas = memo(function BoardCanvas({
  board,
  boardLayout,
  playerThemes,
  renderScale,
  rolledNumber,
  targets,
}: BoardCanvasProps) {
  const staticCanvasRef = useRef<HTMLCanvasElement>(null);
  const dynamicCanvasRef = useRef<HTMLCanvasElement>(null);
  for (const path of [
    TERRAIN_GROUND_ATLAS_ASSET_PATH,
    ...Object.values(TERRAIN_FEATURE_ASSET_PATHS),
  ]) {
    preload(path, { as: "image", fetchPriority: "high" });
  }
  for (const path of [...STATIC_ART_PATHS, ...DYNAMIC_ART_PATHS]) {
    preload(path, { as: "image" });
  }
  const staticScene: StaticScene = {
    boardLayout,
    ports: board.ports,
    renderScale,
    tiles: board.tiles,
  };
  const [arrivals] = useState(() => new Map<string, number>());
  const dynamicScene: DynamicScene = {
    arrivals,
    boardLayout,
    buildings: board.buildings,
    playerThemes,
    renderScale,
    roads: board.roads,
    robberTileId: board.robberTileId,
    rolledNumber,
    targets,
    tiles: board.tiles,
  };

  useCanvasLayer(
    staticCanvasRef,
    staticScene,
    createStaticSceneKey(staticScene),
    renderStaticScene,
  );
  const redrawDynamic = useCanvasLayer(
    dynamicCanvasRef,
    dynamicScene,
    createDynamicSceneKey(dynamicScene),
    renderDynamicScene,
  );
  usePieceArrivals(board, arrivals, redrawDynamic);

  return (
    <div aria-hidden="true" className="board-canvas">
      <canvas
        className="board-canvas-layer"
        height={BOARD_CANVAS.height}
        ref={staticCanvasRef}
        width={BOARD_CANVAS.width}
      />
      <canvas
        className="board-canvas-layer board-canvas-dynamic"
        height={BOARD_CANVAS.height}
        ref={dynamicCanvasRef}
        width={BOARD_CANVAS.width}
      />
    </div>
  );
});

function useCanvasLayer<Scene>(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  scene: Scene,
  sceneKey: string,
  renderScene: SceneRenderer<Scene>,
) {
  const drawRevisionRef = useRef(0);
  const sceneRef = useRef(scene);
  const scheduleDrawRef = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    sceneRef.current = scene;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let cancelled = false;
    let frameId = 0;

    const draw = () => {
      const revision = ++drawRevisionRef.current;
      void renderScene(
        canvas,
        sceneRef.current,
        () => cancelled || revision !== drawRevisionRef.current,
      );
    };

    const scheduleDraw = () => {
      if (frameId !== 0) {
        cancelAnimationFrame(frameId);
      }

      frameId = requestAnimationFrame(() => {
        frameId = 0;
        draw();
      });
    };

    const resizeObserver = new ResizeObserver(scheduleDraw);
    scheduleDrawRef.current = scheduleDraw;
    resizeObserver.observe(canvas);
    draw();

    return () => {
      cancelled = true;
      drawRevisionRef.current += 1;
      scheduleDrawRef.current = () => undefined;
      resizeObserver.disconnect();
      if (frameId !== 0) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [canvasRef, renderScene]);

  useLayoutEffect(() => {
    drawRevisionRef.current += 1;
    scheduleDrawRef.current();
  }, [sceneKey]);

  return useCallback(() => scheduleDrawRef.current(), []);
}

const buildingArrivalKey = ({ kind, vertexKey }: Board["buildings"][number]) =>
  `building:${kind}:${vertexKey}`;
const roadArrivalKey = ({ edgeKey }: Board["roads"][number]) => `road:${edgeKey}`;

function usePieceArrivals(board: Board, arrivals: Map<string, number>, redraw: () => void) {
  const knownRef = useRef<ReadonlySet<string> | null>(null);
  const pieceKeys = [
    ...board.buildings.map(buildingArrivalKey),
    ...board.roads.map(roadArrivalKey),
  ].join("\n");

  useLayoutEffect(() => {
    const current = new Set(pieceKeys.split("\n").filter(Boolean));
    const known = knownRef.current;
    knownRef.current = current;
    if (!known || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const now = performance.now();
    for (const key of current) {
      if (!known.has(key)) {
        arrivals.set(key, now);
      }
    }
  }, [arrivals, pieceKeys]);

  useEffect(() => {
    if (arrivals.size === 0) {
      return;
    }

    let frameId = requestAnimationFrame(function tick(now) {
      for (const [key, start] of arrivals) {
        if (now - start >= PIECE_ARRIVAL_MS) {
          arrivals.delete(key);
        }
      }
      redraw();
      if (arrivals.size > 0) {
        frameId = requestAnimationFrame(tick);
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [arrivals, pieceKeys, redraw]);
}

function getArrivalProgress(scene: DynamicScene, key: string, now: number): number {
  const start = scene.arrivals.get(key);
  return start === undefined ? 1 : Math.min(1, Math.max(0, (now - start) / PIECE_ARRIVAL_MS));
}

const easeOutCubic = (progress: number) => 1 - (1 - progress) ** 3;

function easeOutBack(progress: number): number {
  const overshoot = 1.9;
  return 1 + (overshoot + 1) * (progress - 1) ** 3 + overshoot * (progress - 1) ** 2;
}

async function renderStaticScene(
  canvas: HTMLCanvasElement,
  scene: StaticScene,
  isCancelled: () => boolean,
) {
  await drawWhileImagesLoad(STATIC_ART_PATHS, isCancelled, (images) => {
    const context = prepareCanvas(canvas, scene.renderScale);
    if (!context) {
      return;
    }

    const palette = getBoardPalette(canvas);
    drawTerrain(context, scene, images, palette);
    drawPorts(context, scene, images, palette);
  });
}

async function renderDynamicScene(
  canvas: HTMLCanvasElement,
  scene: DynamicScene,
  isCancelled: () => boolean,
) {
  await drawWhileImagesLoad(DYNAMIC_ART_PATHS, isCancelled, (images) => {
    const context = prepareCanvas(canvas, scene.renderScale);
    if (!context) {
      return;
    }

    const palette = getBoardPalette(canvas);
    const now = performance.now();
    drawBlockedTile(context, scene, palette);
    drawRolledTiles(context, scene, palette);
    drawTouchedTiles(context, scene, palette);
    drawRoads(context, scene, images, palette, now);
    drawTargets(context, scene, images, palette, "under-buildings");
    drawBuildings(context, scene, images, palette, now);
    drawRobber(context, scene, images.get(ROBBER_ASSET_PATH) ?? null, palette);
    drawTargets(context, scene, images, palette, "over-buildings");
  });
}

async function drawWhileImagesLoad(
  paths: readonly string[],
  isCancelled: () => boolean,
  draw: (images: ReadonlyMap<string, HTMLImageElement | null>) => void,
) {
  draw(new Map(paths.map((path) => [path, loadedImages.get(path) ?? null])));
  if (paths.every((path) => loadedImages.has(path))) {
    return;
  }

  const images = await loadImages(paths);
  if (!isCancelled()) {
    draw(images);
  }
}

function prepareCanvas(
  canvas: HTMLCanvasElement,
  renderScale: number,
): CanvasRenderingContext2D | null {
  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  if (cssWidth <= 0 || cssHeight <= 0) {
    return null;
  }

  const pixelRatio = Math.min(
    (window.devicePixelRatio || 1) * Math.max(1, renderScale),
    MAX_CANVAS_PIXEL_RATIO,
  );
  const pixelWidth = Math.max(1, Math.round(cssWidth * pixelRatio));
  const pixelHeight = Math.max(1, Math.round(cssHeight * pixelRatio));

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  const context = canvas.getContext("2d", { alpha: true, desynchronized: true });
  if (!context) {
    return null;
  }

  context.resetTransform();
  context.clearRect(0, 0, pixelWidth, pixelHeight);
  context.setTransform(
    pixelWidth / BOARD_CANVAS.width,
    0,
    0,
    pixelHeight / BOARD_CANVAS.height,
    0,
    0,
  );
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return context;
}

function getBoardPalette(canvas: HTMLCanvasElement) {
  const styles = getComputedStyle(canvas);
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim();
  return {
    confirm: color("board-confirm"),
    displayFont: color("font-lilita-one") || "system-ui",
    earth: color("board-earth"),
    earthDeep: color("board-earth-deep"),
    foam: color("board-foam"),
    highlight: color("board-highlight"),
    ocean: color("board-ocean"),
    pieceShadow: color("board-piece-shadow"),
    plaqueEdge: color("board-plaque-edge"),
    plaqueFace: color("board-plaque-face"),
    plaqueInk: color("board-plaque-ink"),
    plaqueMid: color("board-plaque-mid"),
    plaqueShadow: color("board-plaque-shadow"),
    players: {
      blue: color("piece-blue"),
      green: color("piece-green"),
      orange: color("piece-orange"),
      pink: color("piece-pink"),
      purple: color("piece-purple"),
      red: color("piece-red"),
      teal: color("piece-teal"),
      yellow: color("piece-yellow"),
    } satisfies Record<PlayerColor, string>,
    robberGlow: color("board-robber-glow"),
    terrain: {
      desert: color("board-terrain-desert"),
      fields: color("board-terrain-fields"),
      forest: color("board-terrain-forest"),
      hills: color("board-terrain-hills"),
      mountains: color("board-terrain-mountains"),
      pasture: color("board-terrain-pasture"),
    } satisfies Record<TerrainType, string>,
    sand: color("board-sand"),
    sandLight: color("board-sand-light"),
    shadow: color("board-shadow"),
    shallows: color("board-shallows"),
    target: color("board-target"),
    window: color("board-window"),
    tokenEdge: color("board-token-edge"),
    tokenFace: color("board-token-face"),
    tokenHot: color("board-token-hot"),
    tokenInk: color("board-token-ink"),
  };
}

type BoardPalette = ReturnType<typeof getBoardPalette>;

function drawTerrain(
  context: CanvasRenderingContext2D,
  scene: StaticScene,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
) {
  const { tileRadius } = scene.boardLayout;
  const tiles = scene.tiles
    .map((tile) => ({
      point: getTilePoint(scene.boardLayout, tile),
      tile,
    }))
    .sort((first, second) => first.point.y - second.point.y);

  drawIsland(
    context,
    tiles.map(({ point }) => point),
    tileRadius,
    palette,
  );

  const ground = images.get(TERRAIN_GROUND_ATLAS_ASSET_PATH) ?? null;
  for (const { point, tile } of tiles) {
    drawTile(
      context,
      point,
      tileRadius,
      tile.terrain,
      ground,
      images.get(TERRAIN_FEATURE_ASSET_PATHS[tile.terrain]) ?? null,
      palette,
    );
  }

  for (const { point, tile } of tiles) {
    if (tile.numberToken !== null) {
      drawNumberToken(context, tile.numberToken, point, tileRadius, palette);
    }
  }
}

function drawIsland(
  context: CanvasRenderingContext2D,
  points: readonly PixelCoordinate[],
  tileRadius: number,
  palette: BoardPalette,
) {
  const rings = [
    { color: mixColor(palette.ocean, palette.foam, 0.78), scale: 1.33 },
    { color: palette.shallows, scale: 1.28 },
    { color: palette.earth, scale: 1.17 },
    { color: palette.sand, scale: 1.14 },
  ];

  for (const { color, scale } of rings) {
    context.fillStyle = color;
    for (const point of points) {
      createRoundedHexagonPath(context, point, tileRadius * scale, tileRadius * 0.3, 0);
      context.fill();
    }
  }
}

function drawTile(
  context: CanvasRenderingContext2D,
  point: PixelCoordinate,
  tileRadius: number,
  terrain: TerrainType,
  ground: HTMLImageElement | null,
  feature: HTMLImageElement | null,
  palette: BoardPalette,
) {
  const radius = tileRadius * (1 - TILE_GAP);

  context.save();
  createRoundedHexagonPath(context, point, radius, 6, 0);
  context.clip();
  context.fillStyle = palette.terrain[terrain];
  context.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
  if (ground) {
    const frame = TERRAIN_ATLAS.frames[terrain];
    const size = radius * 2.04;
    context.globalAlpha = GROUND_TEXTURE_OPACITY;
    context.drawImage(
      ground,
      frame.column * TERRAIN_ATLAS.frameSize,
      frame.row * TERRAIN_ATLAS.frameSize,
      TERRAIN_ATLAS.frameSize,
      TERRAIN_ATLAS.frameSize,
      point.x - size / 2,
      point.y - size / 2,
      size,
      size,
    );
    context.globalAlpha = 1;
  }
  const bevel = context.createLinearGradient(point.x, point.y - radius, point.x, point.y + radius);
  bevel.addColorStop(0, withAlpha(palette.highlight, 0.7));
  bevel.addColorStop(0.45, withAlpha(palette.highlight, 0));
  bevel.addColorStop(0.55, withAlpha(palette.pieceShadow, 0));
  bevel.addColorStop(1, withAlpha(palette.pieceShadow, 0.5));
  createRoundedHexagonPath(context, point, radius, 6, 0);
  context.lineWidth = tileRadius * TILE_BEVEL * 2;
  context.strokeStyle = bevel;
  context.stroke();
  context.restore();

  createRoundedHexagonPath(context, point, radius, 6, 0);
  context.lineWidth = 1.5;
  context.strokeStyle = withAlpha(palette.pieceShadow, 0.35);
  context.stroke();

  if (feature) {
    const width = tileRadius * TERRAIN_FEATURE_WIDTH;
    const height = (width * feature.naturalHeight) / feature.naturalWidth;
    context.drawImage(
      feature,
      point.x - width / 2,
      point.y + tileRadius * TERRAIN_FEATURE_OFFSET_Y - height / 2,
      width,
      height,
    );
  }
}

function drawNumberToken(
  context: CanvasRenderingContext2D,
  number: NumberToken,
  tilePoint: PixelCoordinate,
  tileRadius: number,
  palette: BoardPalette,
  scale = 1,
) {
  const point = { x: tilePoint.x, y: tilePoint.y + tileRadius * TOKEN_OFFSET_Y };
  const radius = tileRadius * TOKEN_RADIUS * scale;
  const isHot = number === 6 || number === 8;
  const ink = isHot ? palette.tokenFace : palette.tokenInk;

  context.save();
  context.shadowBlur = 8;
  context.shadowColor = palette.shadow;
  context.shadowOffsetY = 4;
  createRoundedHexagonPath(context, point, radius, 10, 0);
  context.fillStyle = isHot ? palette.tokenHot : palette.tokenFace;
  context.fill();
  context.restore();
  context.lineWidth = isHot ? 4 : 2.5;
  context.strokeStyle = isHot ? palette.tokenFace : palette.tokenEdge;
  context.stroke();

  context.fillStyle = ink;
  context.font = `${Math.round(radius * 1.16)}px ${palette.displayFont}, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillText(String(number), point.x, point.y + radius * 0.28);

  const pips = NUMBER_TOKEN_PIPS[number];
  const pipGap = radius * 0.22;
  const firstPipX = point.x - ((pips - 1) * pipGap) / 2;
  for (let index = 0; index < pips; index += 1) {
    context.beginPath();
    context.arc(
      firstPipX + index * pipGap,
      point.y + radius * 0.55,
      radius * 0.085,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function drawBlockedTile(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  palette: BoardPalette,
) {
  const tile = scene.tiles.find(({ id }) => id === scene.robberTileId);
  if (!tile || tile.numberToken === null) {
    return;
  }

  const { tileRadius } = scene.boardLayout;
  createRoundedHexagonPath(
    context,
    getTilePoint(scene.boardLayout, tile),
    tileRadius * (1 - TILE_GAP),
    6,
    0,
  );
  context.fillStyle = withAlpha(palette.pieceShadow, BLOCKED_TILE_SHADE);
  context.fill();
}

function drawRolledTiles(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  palette: BoardPalette,
) {
  if (scene.rolledNumber === null) {
    return;
  }

  const radius = scene.boardLayout.tileRadius * (1 - TILE_GAP);
  for (const tile of scene.tiles) {
    if (tile.numberToken !== scene.rolledNumber || tile.id === scene.robberTileId) {
      continue;
    }
    drawTileGlow(context, getTilePoint(scene.boardLayout, tile), radius, palette);
  }
}

function drawTouchedTiles(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  palette: BoardPalette,
) {
  const corner = scene.targets.find(
    ({ asset, highlighted }) => highlighted && (asset === "city" || asset === "settlement"),
  );
  if (!corner) {
    return;
  }

  const { tileRadius } = scene.boardLayout;
  const radius = tileRadius * (1 - TILE_GAP);
  for (const tile of scene.tiles) {
    const point = getTilePoint(scene.boardLayout, tile);
    const distance = Math.hypot(point.x - corner.point.x, point.y - corner.point.y);
    if (distance > tileRadius * 1.1) {
      continue;
    }

    drawTileGlow(context, point, radius, palette);
    if (tile.numberToken !== null) {
      drawNumberToken(context, tile.numberToken, point, tileRadius, palette, TOUCHED_TOKEN_SCALE);
    }
  }
}

function drawTileGlow(
  context: CanvasRenderingContext2D,
  point: PixelCoordinate,
  radius: number,
  palette: BoardPalette,
) {
  const glow = context.createRadialGradient(
    point.x,
    point.y,
    radius * 0.45,
    point.x,
    point.y,
    radius,
  );
  glow.addColorStop(0, withAlpha(palette.highlight, 0));
  glow.addColorStop(1, withAlpha(palette.highlight, 0.8));
  createRoundedHexagonPath(context, point, radius, 6, 0);
  context.fillStyle = glow;
  context.fill();
}

function drawPorts(
  context: CanvasRenderingContext2D,
  scene: StaticScene,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
) {
  const ports = scene.ports.flatMap((port) => {
    const placement = getPortPlacement(scene.boardLayout, port.edgeKey);
    return placement ? [{ placement, port }] : [];
  });

  const walkway = images.get(PORT_WALKWAY_ASSET_PATH) ?? null;
  for (const { placement } of ports) {
    for (const dock of placement.docks) {
      drawDock(context, dock.start, dock.end, scene.boardLayout.tileRadius, walkway);
    }
  }

  for (const { placement, port } of ports) {
    drawPort(
      context,
      placement,
      port.trade,
      images.get(PORT_BOAT_ASSET_PATH) ?? null,
      port.trade === "any"
        ? null
        : (images.get(TERRAIN_ICON_ASSET_PATHS[RESOURCE_TERRAIN[port.trade]]) ?? null),
      palette,
    );
  }
}

function drawDock(
  context: CanvasRenderingContext2D,
  start: PixelCoordinate,
  end: PixelCoordinate,
  tileRadius: number,
  walkway: HTMLImageElement | null,
) {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!walkway || length < 4) {
    return;
  }

  const width = tileRadius * PORT_WALKWAY_WIDTH;
  context.save();
  context.translate((start.x + end.x) / 2, (start.y + end.y) / 2);
  context.rotate(Math.atan2(end.y - start.y, end.x - start.x));
  context.drawImage(walkway, -length / 2, -width / 2, length, width);
  context.restore();
}

const tintedShips = new Map<string, HTMLCanvasElement>();

function getTintedShip(ship: HTMLImageElement, color: string): HTMLCanvasElement {
  const cached = tintedShips.get(color);
  if (cached) {
    return cached;
  }

  const canvas = document.createElement("canvas");
  canvas.width = ship.naturalWidth;
  canvas.height = ship.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    return canvas;
  }

  context.drawImage(ship, 0, 0);
  context.globalCompositeOperation = "multiply";
  context.fillStyle = color;
  context.fillRect(
    0,
    canvas.height * (PORT_BOAT_SAIL.centerY - PORT_BOAT_SAIL.height / 2),
    canvas.width,
    canvas.height * PORT_BOAT_SAIL.height,
  );
  context.globalCompositeOperation = "destination-in";
  context.drawImage(ship, 0, 0);
  tintedShips.set(color, canvas);
  return canvas;
}

function drawPort(
  context: CanvasRenderingContext2D,
  placement: PortPlacement,
  trade: "any" | ResourceType,
  shipImage: HTMLImageElement | null,
  resourceIcon: HTMLImageElement | null,
  palette: BoardPalette,
) {
  const { height, width } = PORT_BOAT_RENDER_SIZE;
  const left = placement.x - width / 2;
  const top = placement.y - height / 2;

  if (shipImage) {
    const ship =
      trade === "any"
        ? shipImage
        : getTintedShip(
            shipImage,
            mixColor(palette.terrain[RESOURCE_TERRAIN[trade]], palette.target, 0.58),
          );
    context.save();
    context.shadowBlur = 6;
    context.shadowColor = withAlpha(palette.pieceShadow, 0.3);
    context.shadowOffsetY = 4;
    context.drawImage(ship, left, top, width, height);
    context.restore();
  }

  const sailX = left + width * PORT_BOAT_SAIL.centerX;
  const sailY = top + height * PORT_BOAT_SAIL.centerY;
  const sailWidth = width * PORT_BOAT_SAIL.width;
  const sailHeight = height * PORT_BOAT_SAIL.height;
  const setRateFont = (size: number) => {
    context.font = `${Math.round(size)}px ${palette.displayFont}, system-ui, sans-serif`;
  };

  context.save();
  context.fillStyle = palette.plaqueInk;
  context.textAlign = "center";
  context.textBaseline = "middle";
  if (trade === "any") {
    setRateFont(sailHeight * 0.82);
    context.fillText("3:1", sailX, sailY + 1);
  } else {
    const markSize = sailWidth * 0.44;
    if (resourceIcon) {
      context.drawImage(
        resourceIcon,
        sailX - sailWidth * 0.25 - markSize / 2,
        sailY - markSize / 2,
        markSize,
        markSize,
      );
    }
    setRateFont(sailHeight * 0.64);
    context.fillText("2:1", sailX + sailWidth * 0.21, sailY + 1);
  }
  context.restore();
}

function drawRoads(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
  now: number,
) {
  const { tileRadius, topology } = scene.boardLayout;
  const roadsAtCorner = new Map<string, number>();
  for (const road of scene.roads) {
    for (const vertexKey of topology.edgeVertices[road.edgeKey] ?? []) {
      const key = `${road.playerId}:${vertexKey}`;
      roadsAtCorner.set(key, (roadsAtCorner.get(key) ?? 0) + 1);
    }
  }

  const segments = scene.roads.flatMap((road) => {
    const [startKey, endKey] = topology.edgeVertices[road.edgeKey] ?? [];
    const start = startKey ? getVertexPoint(scene.boardLayout, startKey) : null;
    const end = endKey ? getVertexPoint(scene.boardLayout, endKey) : null;
    if (!startKey || !endKey || !start || !end) {
      return [];
    }

    const joins = (vertexKey: string) =>
      (roadsAtCorner.get(`${road.playerId}:${vertexKey}`) ?? 0) > 1;
    const ends = trimRoadEnds(
      start,
      end,
      tileRadius * ROAD_END_GAP,
      joins(startKey),
      joins(endKey),
    );
    const laid = easeOutCubic(getArrivalProgress(scene, roadArrivalKey(road), now));
    return [
      {
        color: getPlayerTint(scene, road.playerId, palette),
        end: {
          x: ends.start.x + (ends.end.x - ends.start.x) * laid,
          y: ends.start.y + (ends.end.y - ends.start.y) * laid,
        },
        start: ends.start,
      },
    ];
  });

  drawRoadSegments(
    context,
    segments,
    tileRadius,
    images.get(ROAD_TEXTURE_ASSET_PATH) ?? null,
    palette,
    getPlacedShadow(palette),
  );
}

interface RoadSegment extends RoadEnds {
  color: string;
}

function drawRoadSegments(
  context: CanvasRenderingContext2D,
  segments: readonly RoadSegment[],
  tileRadius: number,
  texture: HTMLImageElement | null,
  palette: BoardPalette,
  shadow: PieceShadow,
) {
  const width = tileRadius * ROAD_WIDTH;
  const depth = tileRadius * ROAD_DEPTH;
  const outline = tileRadius * ROAD_OUTLINE;

  context.save();
  context.lineCap = "round";
  context.save();
  applyShadow(context, shadow);
  context.lineWidth = width + outline * 2;
  context.strokeStyle = palette.pieceShadow;
  for (const segment of segments) {
    traceRoad(context, segment, depth);
    context.stroke();
  }
  context.restore();

  context.lineWidth = width + outline * 2;
  context.strokeStyle = palette.pieceShadow;
  for (const segment of segments) {
    sweepRoad(context, segment, depth);
  }
  context.lineWidth = width;
  for (const segment of segments) {
    context.strokeStyle = mixColor(segment.color, palette.pieceShadow, 0.38);
    sweepRoad(context, segment, depth);
  }
  context.restore();

  for (const segment of segments) {
    drawRoadTop(context, segment, texture, tileRadius, palette);
  }
}

function sweepRoad(context: CanvasRenderingContext2D, road: RoadEnds, depth: number) {
  for (const step of [0, 0.5, 1]) {
    traceRoad(context, road, depth * step);
    context.stroke();
  }
}

function trimRoadEnds(
  start: PixelCoordinate,
  end: PixelCoordinate,
  gap: number,
  startJoins: boolean,
  endJoins: boolean,
): RoadEnds {
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const ux = (end.x - start.x) / length;
  const uy = (end.y - start.y) / length;
  const startInset = startJoins ? 0 : gap;
  const endInset = endJoins ? 0 : gap;
  return {
    end: { x: end.x - ux * endInset, y: end.y - uy * endInset },
    start: { x: start.x + ux * startInset, y: start.y + uy * startInset },
  };
}

interface RoadEnds {
  end: PixelCoordinate;
  start: PixelCoordinate;
}

function getRoadEnds(center: PixelCoordinate, angle: number, tileRadius: number): RoadEnds {
  const half = tileRadius / 2;
  const dx = Math.cos((angle * Math.PI) / 180) * half;
  const dy = Math.sin((angle * Math.PI) / 180) * half;
  return {
    end: { x: center.x + dx, y: center.y + dy },
    start: { x: center.x - dx, y: center.y - dy },
  };
}

function traceRoad(context: CanvasRenderingContext2D, { end, start }: RoadEnds, drop = 0) {
  context.beginPath();
  context.moveTo(start.x, start.y + drop);
  context.lineTo(end.x, end.y + drop);
}

function drawRoadTop(
  context: CanvasRenderingContext2D,
  road: RoadSegment,
  texture: HTMLImageElement | null,
  tileRadius: number,
  palette: BoardPalette,
) {
  const width = tileRadius * ROAD_WIDTH;
  const length = Math.hypot(road.end.x - road.start.x, road.end.y - road.start.y);
  context.save();
  context.translate(road.start.x, road.start.y);
  context.rotate(Math.atan2(road.end.y - road.start.y, road.end.x - road.start.x));
  createRoundedRectPath(context, -width / 2, -width / 2, length + width, width, width / 2);
  context.fillStyle = road.color;
  context.fill();
  context.clip();
  if (texture) {
    const art = getPlayerPieceArt(texture, ROAD_TEXTURE_ASSET_PATH, road.color);
    const band = art.height * 0.4;
    const tileLength = (art.width / band) * width;
    context.globalAlpha *= 0.22;
    for (let x = -width / 2; x < length + width / 2; x += tileLength) {
      context.drawImage(
        art,
        0,
        art.height * 0.3,
        art.width,
        band,
        x,
        -width / 2,
        tileLength,
        width,
      );
    }
    context.globalAlpha /= 0.22;
  }

  context.strokeStyle = withAlpha(mixColor(road.color, palette.highlight, 0.55), 0.7);
  context.lineWidth = width * 0.16;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(0, -width * 0.24);
  context.lineTo(length, -width * 0.24);
  context.stroke();
  context.restore();
}

function drawBuildings(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
  now: number,
) {
  const { tileRadius } = scene.boardLayout;
  for (const building of scene.buildings) {
    const point = getVertexPoint(scene.boardLayout, building.vertexKey);
    const path = BOARD_PIECE_ART_PATHS[building.kind];
    const art = images.get(path) ?? null;
    if (!point || !art) {
      continue;
    }

    const progress = getArrivalProgress(scene, buildingArrivalKey(building), now);
    const drop = (1 - easeOutCubic(progress)) * tileRadius * PIECE_ARRIVAL_DROP;
    const scale = 0.55 + 0.45 * easeOutBack(progress);
    context.save();
    context.globalAlpha = Math.min(1, progress * 4);
    context.translate(point.x, point.y - drop);
    context.scale(scale, scale);
    drawBuildingArt(
      context,
      getPlayerPieceArt(art, path, getPlayerTint(scene, building.playerId, palette)),
      scene.boardLayout.tileRadius *
        (building.kind === "city" ? CITY_ART_SIZE : SETTLEMENT_ART_SIZE),
      getPlacedShadow(palette),
    );
    context.restore();
  }
}

function drawBuildingArt(
  context: CanvasRenderingContext2D,
  art: HTMLCanvasElement,
  size: number,
  shadow: PieceShadow,
) {
  context.save();
  applyShadow(context, shadow);
  context.drawImage(art, -size / 2, -size / 2, size, size);
  context.restore();
}

function getPlayerTint(scene: DynamicScene, playerId: string, palette: BoardPalette): string {
  return palette.players[scene.playerThemes.get(playerId) ?? "red"];
}

interface PieceShadow {
  blur: number;
  color: string;
  offsetY: number;
}

function getPlacedShadow(palette: BoardPalette): PieceShadow {
  return { blur: 7, color: withAlpha(palette.pieceShadow, 0.55), offsetY: 4 };
}

function applyShadow(context: CanvasRenderingContext2D, shadow: PieceShadow) {
  context.shadowBlur = shadow.blur;
  context.shadowColor = shadow.color;
  context.shadowOffsetY = shadow.offsetY;
}

function drawRobber(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  image: HTMLImageElement | null,
  palette: BoardPalette,
) {
  if (!image) {
    return;
  }

  const tile = scene.tiles.find((candidate) => candidate.id === scene.robberTileId);
  if (!tile) {
    return;
  }

  const { tileRadius } = scene.boardLayout;
  const point = getRobberPoint(scene.boardLayout, tile);
  const size = tileRadius * ROBBER_SIZE;
  context.save();
  context.shadowBlur = 5;
  context.shadowColor = withAlpha(palette.pieceShadow, 0.42);
  context.shadowOffsetY = 4;
  context.drawImage(image, point.x - size / 2, point.y - size / 2, size, size);
  context.restore();
}

function drawTargets(
  context: CanvasRenderingContext2D,
  scene: DynamicScene,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
  layer: "over-buildings" | "under-buildings",
) {
  const { tileRadius } = scene.boardLayout;
  const ordered = scene.targets
    .filter((target) => target.highlighted || !target.quiet)
    .sort(
      (first, second) => Number(Boolean(first.highlighted)) - Number(Boolean(second.highlighted)),
    );

  for (const target of ordered) {
    if ((target.asset === "road") !== (layer === "under-buildings")) {
      continue;
    }
    if (target.asset === "robber") {
      drawRobberTarget(context, target, tileRadius, images.get(ROBBER_ASSET_PATH) ?? null, palette);
    } else if (target.asset === "road") {
      drawRoadTarget(
        context,
        target,
        tileRadius,
        images.get(ROAD_TEXTURE_ASSET_PATH) ?? null,
        palette,
      );
    } else {
      drawVertexTarget(context, target, tileRadius, images, palette);
    }
    if (target.armed) {
      drawConfirmBadge(context, target, tileRadius, palette);
    }
  }
}

function drawConfirmBadge(
  context: CanvasRenderingContext2D,
  target: BoardCanvasTarget,
  tileRadius: number,
  palette: BoardPalette,
) {
  const radius = tileRadius * CONFIRM_BADGE_RADIUS;
  const offset = target.asset === "road" ? 0 : tileRadius * 0.3;
  context.save();
  context.translate(target.point.x + offset, target.point.y - offset);
  context.shadowBlur = 8;
  context.shadowColor = withAlpha(palette.pieceShadow, 0.5);
  context.shadowOffsetY = 3;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.fillStyle = palette.confirm;
  context.fill();
  context.shadowColor = withAlpha(palette.pieceShadow, 0);
  context.lineWidth = radius * 0.16;
  context.strokeStyle = palette.target;
  context.stroke();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = radius * 0.26;
  context.beginPath();
  context.moveTo(-radius * 0.42, radius * 0.02);
  context.lineTo(-radius * 0.1, radius * 0.36);
  context.lineTo(radius * 0.46, -radius * 0.32);
  context.stroke();
  context.restore();
}

function getPreviewAlpha(target: BoardCanvasTarget): number {
  return target.armed ? TARGET_ARMED_ALPHA : TARGET_PREVIEW_ALPHA;
}

function drawVertexTarget(
  context: CanvasRenderingContext2D,
  target: BoardCanvasTarget,
  tileRadius: number,
  images: ReadonlyMap<string, HTMLImageElement | null>,
  palette: BoardPalette,
) {
  const accent = palette.players[target.theme];

  context.save();
  context.translate(target.point.x, target.point.y);
  context.globalAlpha = target.disabled ? TARGET_DISABLED_ALPHA : 1;

  if (target.highlighted) {
    drawTargetGlow(context, accent, () => {
      context.beginPath();
      context.arc(0, 0, tileRadius * VERTEX_GLOW_RADIUS, 0, Math.PI * 2);
    });
    const path = BOARD_PIECE_ART_PATHS[target.asset === "city" ? "city" : "settlement"];
    const art = images.get(path) ?? null;
    if (art) {
      context.globalAlpha *= getPreviewAlpha(target);
      drawBuildingArt(
        context,
        getPlayerPieceArt(art, path, accent),
        tileRadius * (target.asset === "city" ? CITY_ART_SIZE : SETTLEMENT_ART_SIZE),
        getPlacedShadow(palette),
      );
    }
  } else {
    drawMarkerRing(context, palette, () => {
      context.beginPath();
      context.arc(0, 0, tileRadius * VERTEX_MARKER_RADIUS, 0, Math.PI * 2);
    });
  }

  context.restore();
}

function drawRoadTarget(
  context: CanvasRenderingContext2D,
  target: BoardCanvasTarget,
  tileRadius: number,
  texture: HTMLImageElement | null,
  palette: BoardPalette,
) {
  const accent = palette.players[target.theme];
  const road = getRoadEnds(target.point, target.angle, tileRadius);

  context.save();
  context.globalAlpha = target.disabled ? TARGET_DISABLED_ALPHA : 1;
  context.lineCap = "round";

  if (target.highlighted) {
    context.save();
    context.shadowBlur = 22;
    context.shadowColor = withAlpha(accent, 0.85);
    traceRoad(context, road);
    context.lineWidth = tileRadius * ROAD_WIDTH;
    context.strokeStyle = withAlpha(accent, 0.3);
    context.stroke();
    context.restore();
    drawSeeThrough(context, getPreviewAlpha(target), (layer) =>
      drawRoadSegments(
        layer,
        [{ ...road, color: accent }],
        tileRadius,
        texture,
        palette,
        getPlacedShadow(palette),
      ),
    );
  } else {
    context.save();
    context.translate(target.point.x, target.point.y);
    context.rotate((target.angle * Math.PI) / 180);
    const length = tileRadius * ROAD_MARKER_LENGTH;
    const width = tileRadius * ROAD_WIDTH;
    createRoundedRectPath(context, -length / 2, -width / 2, length, width, width / 2);
    context.shadowBlur = 6;
    context.shadowColor = withAlpha(palette.pieceShadow, 0.55);
    context.shadowOffsetY = 1.5;
    context.fillStyle = withAlpha(palette.target, 0.82);
    context.fill();
    context.restore();
  }

  context.restore();
}

function drawRobberTarget(
  context: CanvasRenderingContext2D,
  target: BoardCanvasTarget,
  tileRadius: number,
  image: HTMLImageElement | null,
  palette: BoardPalette,
) {
  const size = tileRadius * ROBBER_SIZE;

  context.save();
  context.translate(target.point.x, target.point.y);
  context.globalAlpha = target.disabled ? TARGET_DISABLED_ALPHA : 1;

  if (target.highlighted) {
    drawTargetGlow(context, palette.robberGlow, () => {
      context.beginPath();
      context.arc(0, 0, size * 0.5, 0, Math.PI * 2);
    });

    if (image) {
      context.globalAlpha *= 0.94;
      context.shadowBlur = 12;
      context.shadowColor = withAlpha(palette.robberGlow, 0.72);
      context.drawImage(image, -size / 2, -size / 2, size, size);
    }
  } else {
    drawMarkerRing(context, palette, () => {
      context.beginPath();
      context.arc(0, 0, tileRadius * VERTEX_MARKER_RADIUS * 0.6, 0, Math.PI * 2);
    });
  }

  context.restore();
}

function drawMarkerRing(
  context: CanvasRenderingContext2D,
  palette: BoardPalette,
  createPath: () => void,
) {
  context.save();
  createPath();
  context.shadowBlur = 6;
  context.shadowColor = withAlpha(palette.pieceShadow, 0.55);
  context.shadowOffsetY = 1.5;
  context.fillStyle = withAlpha(palette.target, 0.82);
  context.fill();
  context.restore();
}

let seeThroughLayer: HTMLCanvasElement | null = null;

function drawSeeThrough(
  context: CanvasRenderingContext2D,
  alpha: number,
  draw: (layer: CanvasRenderingContext2D) => void,
) {
  const { height, width } = context.canvas;
  seeThroughLayer ??= document.createElement("canvas");
  if (seeThroughLayer.width !== width || seeThroughLayer.height !== height) {
    seeThroughLayer.width = width;
    seeThroughLayer.height = height;
  }
  const layer = seeThroughLayer.getContext("2d");
  if (!layer) {
    return;
  }

  layer.resetTransform();
  layer.clearRect(0, 0, width, height);
  layer.setTransform(context.getTransform());
  draw(layer);
  context.save();
  context.resetTransform();
  context.globalAlpha *= alpha;
  context.drawImage(seeThroughLayer, 0, 0);
  context.restore();
}

function drawTargetGlow(context: CanvasRenderingContext2D, accent: string, createPath: () => void) {
  context.save();
  context.shadowBlur = 22;
  context.shadowColor = withAlpha(accent, 0.85);
  createPath();
  context.fillStyle = withAlpha(accent, 0.38);
  context.fill();
  context.restore();
}

function createRoundedHexagonPath(
  context: CanvasRenderingContext2D,
  center: PixelCoordinate,
  radius: number,
  cornerRadius: number,
  rotation: number,
) {
  const vertices = Array.from({ length: 6 }, (_, index) => {
    const angle = rotation + (index * Math.PI) / 3;
    return {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    };
  });
  const edgeLength = Math.hypot(vertices[1]!.x - vertices[0]!.x, vertices[1]!.y - vertices[0]!.y);
  const inset = Math.min(0.4, cornerRadius / edgeLength);

  context.beginPath();
  vertices.forEach((vertex, index) => {
    const previous = vertices[(index + vertices.length - 1) % vertices.length]!;
    const next = vertices[(index + 1) % vertices.length]!;
    const start = {
      x: vertex.x + (previous.x - vertex.x) * inset,
      y: vertex.y + (previous.y - vertex.y) * inset,
    };
    const end = {
      x: vertex.x + (next.x - vertex.x) * inset,
      y: vertex.y + (next.y - vertex.y) * inset,
    };

    if (index === 0) {
      context.moveTo(start.x, start.y);
    } else {
      context.lineTo(start.x, start.y);
    }
    context.quadraticCurveTo(vertex.x, vertex.y, end.x, end.y);
  });
  context.closePath();
}

function createRoundedRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

async function loadImages(paths: readonly string[]) {
  const uniquePaths = [...new Set(paths)];
  const entries = await Promise.all(
    uniquePaths.map(async (path) => [path, await loadImage(path)] as const),
  );
  return new Map(entries);
}

function loadImage(path: string): Promise<HTMLImageElement | null> {
  const cached = imagePromises.get(path);
  if (cached) {
    return cached;
  }

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      loadedImages.set(path, image);
      resolve(image);
    };
    image.onerror = () => {
      imagePromises.delete(path);
      resolve(null);
    };
    image.src = path;
  });
  imagePromises.set(path, promise);
  return promise;
}

function createStaticSceneKey(scene: StaticScene): string {
  return JSON.stringify({
    layout: getLayoutKey(scene.boardLayout),
    ports: scene.ports.map(({ edgeKey, id, trade }) => [edgeKey, id, trade]),
    renderScale: scene.renderScale,
    tiles: scene.tiles.map(({ id, numberToken, q, r, terrain }) => [
      id,
      numberToken,
      q,
      r,
      terrain,
    ]),
  });
}

function createDynamicSceneKey(scene: DynamicScene): string {
  return JSON.stringify({
    buildings: scene.buildings.map(({ kind, playerId, vertexKey }) => [kind, playerId, vertexKey]),
    layout: getLayoutKey(scene.boardLayout),
    playerThemes: [...scene.playerThemes.entries()].sort(([first], [second]) =>
      first.localeCompare(second),
    ),
    renderScale: scene.renderScale,
    roads: scene.roads.map(({ edgeKey, playerId }) => [edgeKey, playerId]),
    robberTileId: scene.robberTileId,
    rolledNumber: scene.rolledNumber,
    targets: scene.targets.map(
      ({ angle, armed, asset, disabled, highlighted, point, quiet, theme }) => ({
        angle,
        armed,
        asset,
        disabled,
        highlighted,
        point,
        quiet,
        theme,
      }),
    ),
    tiles: scene.tiles.map(({ id, numberToken, q, r }) => [id, numberToken, q, r]),
  });
}

function getLayoutKey(boardLayout: BoardLayout) {
  return [boardLayout.origin.x, boardLayout.origin.y, boardLayout.tileRadius, boardLayout.tileSize];
}
