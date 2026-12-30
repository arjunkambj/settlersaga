import { getGameMapDefinition, mapSupportsPlayerCount } from "./maps";
import { GAME_MAP_IDS, TURN_TIMER_OPTIONS, type BaseGameSettings } from "./types";

export const GAME_SETTINGS_LIMITS = {
  discardLimit: { max: 20, min: 5 },
  victoryPoints: { max: 13, min: 3 },
} as const;

export const DEFAULT_BASE_GAME_SETTINGS: Readonly<BaseGameSettings> = {
  balancedDice: true,
  discardLimit: 7,
  friendlyRobber: false,
  hideBankCards: false,
  map: "base",
  maxPlayers: 4,
  turnTimerSeconds: 60,
  victoryPoints: 10,
};

function isIntegerWithin(value: number, { max, min }: { max: number; min: number }) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

export function getGameSettingsProblem(settings: BaseGameSettings): string | null {
  const { discardLimit, victoryPoints } = GAME_SETTINGS_LIMITS;

  if (!isIntegerWithin(settings.victoryPoints, victoryPoints)) {
    return `Victory points must be an integer from ${victoryPoints.min} to ${victoryPoints.max}.`;
  }
  if (!isIntegerWithin(settings.discardLimit, discardLimit)) {
    return `Discard limit must be an integer from ${discardLimit.min} to ${discardLimit.max}.`;
  }
  if (!TURN_TIMER_OPTIONS.some((seconds) => seconds === settings.turnTimerSeconds)) {
    return `Turn timer must be one of ${TURN_TIMER_OPTIONS.join(", ")} seconds.`;
  }
  if (
    typeof settings.balancedDice !== "boolean" ||
    typeof settings.friendlyRobber !== "boolean" ||
    typeof settings.hideBankCards !== "boolean"
  ) {
    return "Game options must be on or off.";
  }
  if (!GAME_MAP_IDS.includes(settings.map)) {
    return "Choose a supported game map.";
  }
  if (!mapSupportsPlayerCount(settings.map, settings.maxPlayers)) {
    const { label } = getGameMapDefinition(settings.map);
    return `The ${label} does not support ${settings.maxPlayers} players.`;
  }
  return null;
}
