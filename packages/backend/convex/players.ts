import { v } from "convex/values";

import { query } from "./_generated/server";
import { requireCurrentHexclaveUser } from "./hexclave/auth";
import { findPlayerRecord } from "./model/playerRecords";

export const getRecord = query({
  args: {},
  returns: v.object({
    bestWinStreak: v.number(),
    gamesPlayed: v.number(),
    gamesWon: v.number(),
  }),
  handler: async (ctx) => {
    const user = await requireCurrentHexclaveUser(ctx);
    const record = await findPlayerRecord(ctx, user.id);
    return {
      bestWinStreak: record?.bestWinStreak ?? 0,
      gamesPlayed: record?.gamesPlayed ?? 0,
      gamesWon: record?.gamesWon ?? 0,
    };
  },
});
