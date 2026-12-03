"use client";

import { useState } from "react";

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
