import type { DevelopmentCardType, PlayableDevelopmentCardType } from "@settersaga/game";

import { DEVELOPMENT_CARD_ASSETS } from "@/constants/game/card-assets";

type DevelopmentCardAsset = (typeof DEVELOPMENT_CARD_ASSETS)[number];

export type DevelopmentKind = Extract<DevelopmentCardAsset, { id: PlayableDevelopmentCardType }> & {
  count: number;
};

export interface DevelopmentHand {
  kinds: DevelopmentKind[];
  total: number;
  victoryPoints: number;
}

export function splitDevelopmentHand(cards: readonly DevelopmentCardType[]): DevelopmentHand {
  const countOf = (id: DevelopmentCardType) => cards.filter((card) => card === id).length;
  const kinds = DEVELOPMENT_CARD_ASSETS.flatMap((asset): DevelopmentKind[] => {
    if (asset.id === "victory-point") {
      return [];
    }
    const count = countOf(asset.id);
    return count > 0 ? [{ ...asset, count }] : [];
  });
  return {
    kinds,
    total: kinds.reduce((total, kind) => total + kind.count, 0),
    victoryPoints: countOf("victory-point"),
  };
}

export function describeVictoryPoints(count: number): string {
  return count === 1
    ? "1 victory point card, worth 1 point. Only you can see it."
    : `${count} victory point cards, worth ${count} points. Only you can see them.`;
}
