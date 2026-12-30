import type { PlayerColor } from "@settersaga/game";

const PLAYER_PORTRAIT_PATHS: Readonly<Record<PlayerColor, string>> = {
  blue: "/game-assets/crew/blue-cartographer.png",
  green: "/game-assets/crew/green-botanist.png",
  orange: "/game-assets/crew/orange-builder.png",
  pink: "/game-assets/crew/pink-pathfinder.png",
  purple: "/game-assets/crew/purple-astronomer.png",
  red: "/game-assets/crew/red-navigator.png",
  teal: "/game-assets/crew/teal-shipwright.png",
  yellow: "/game-assets/crew/yellow-merchant.png",
};

export function getPlayerPortraitPath(playerColor: PlayerColor): string {
  return PLAYER_PORTRAIT_PATHS[playerColor];
}
