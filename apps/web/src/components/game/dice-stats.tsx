import { DICE_SUMS, getDiceSumChance } from "@settersaga/game";
import type { CSSProperties } from "react";

export function DiceStats({ counts }: { counts: readonly number[] }) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const rows = DICE_SUMS.map((sum, index) => ({
    count: counts[index] ?? 0,
    expected: total * getDiceSumChance(sum),
    sum,
  }));
  const scale = Math.max(1, ...rows.flatMap(({ count, expected }) => [count, expected]));

  if (total === 0) {
    return <p className="game-dice-stats-empty">Rolls show up here once the dice start moving.</p>;
  }

  return (
    <div className="game-dice-stats">
      <p className="game-dice-stats-note">
        {total === 1 ? "1 roll so far" : `${total} rolls so far`}. The line shows what to expect.
      </p>
      <ol aria-label="How often each number came up" className="game-dice-stats-columns">
        {rows.map(({ count, expected, sum }) => (
          <li
            aria-label={`${sum}: ${count} ${count === 1 ? "time" : "times"}, ${expected.toFixed(1)} expected`}
            className="game-dice-stats-column"
            data-hot={sum === 6 || sum === 8 || undefined}
            key={sum}
            style={
              {
                "--dice-count": count / scale,
                "--dice-expected": expected / scale,
              } as CSSProperties
            }
          >
            <span aria-hidden="true" className="game-dice-stats-count">
              {count}
            </span>
            <span aria-hidden="true" className="game-dice-stats-track">
              <span className="game-dice-stats-bar" />
              <span className="game-dice-stats-expected" />
            </span>
            <span aria-hidden="true" className="game-dice-stats-sum">
              {sum}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
