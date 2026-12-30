import { listSeats } from "./roomQueries";
import type { ReadCtx, RoomId, WriteCtx } from "./types";

export async function findPlayerRecord(ctx: ReadCtx, authUserId: string) {
  return await ctx.db
    .query("playerRecords")
    .withIndex("by_auth_user_id", (index) => index.eq("authUserId", authUserId))
    .unique();
}

export async function recordFinishedGame(
  ctx: WriteCtx,
  roomId: RoomId,
  winnerPlayerId: string | null,
): Promise<void> {
  const seats = await listSeats(ctx, roomId);
  await Promise.all(
    seats.map(async ({ _id: seatId, authUserId, kind }) => {
      if (kind !== "human" || authUserId === undefined) return;
      const record = await findPlayerRecord(ctx, authUserId);
      const won = seatId === winnerPlayerId;
      const winStreak = won ? (record?.winStreak ?? 0) + 1 : 0;
      const totals = {
        bestWinStreak: Math.max(record?.bestWinStreak ?? 0, winStreak),
        gamesPlayed: (record?.gamesPlayed ?? 0) + 1,
        gamesWon: (record?.gamesWon ?? 0) + (won ? 1 : 0),
        winStreak,
      };
      if (record) {
        await ctx.db.patch("playerRecords", record._id, totals);
      } else {
        await ctx.db.insert("playerRecords", { authUserId, ...totals });
      }
    }),
  );
}
