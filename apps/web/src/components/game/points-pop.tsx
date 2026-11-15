"use client";

import { useState } from "react";

/**
 * A player's points that pop and flash gold each time they change. The number mounts afresh on
 * each change so its CSS animation replays; the first render, when the board loads, stays still.
 */
export function PointsPop({ points }: { points: number }) {
  const [seen, setSeen] = useState({ changes: 0, points });
  let changes = seen.changes;
  if (seen.points !== points) {
    changes += 1;
    setSeen({ changes, points });
  }

  return (
    <span className="game-points-pop" data-changed={changes > 0 || undefined} key={changes}>
      {points}
    </span>
  );
}
