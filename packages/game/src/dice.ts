export const DICE_SUMS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const FIRST_DICE_SUM = DICE_SUMS[0];
const DICE_COMBINATIONS = 36;

export function createDiceRollCounts(): number[] {
  return DICE_SUMS.map(() => 0);
}

export function countDiceRoll(counts: readonly number[], sum: number): number[] {
  return counts.map((count, index) => (index + FIRST_DICE_SUM === sum ? count + 1 : count));
}

export function getDiceSumChance(sum: number): number {
  return (6 - Math.abs(7 - sum)) / DICE_COMBINATIONS;
}
