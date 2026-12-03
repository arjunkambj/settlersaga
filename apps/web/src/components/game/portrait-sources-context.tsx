"use client";

import { createContext, useContext } from "react";

import type { PortraitSources } from "@/lib/game/hud-portraits";

const PortraitSourcesContext = createContext<PortraitSources | null>(null);

export const PortraitSourcesProvider = PortraitSourcesContext.Provider;

export function usePortraitSources(): PortraitSources | null {
  return useContext(PortraitSourcesContext);
}
