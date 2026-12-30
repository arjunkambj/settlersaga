"use client";

import type { ResourceInventory, ResourceType } from "@settersaga/game";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { createPortal } from "react-dom";

export type HandInteractionOwner = "discard" | "trade";

export interface HandInteraction {
  disabled: boolean;
  label: string;
  onSelect(resource: ResourceType): void;
  preserveHandAppearance?: boolean;
  requested?: Readonly<ResourceInventory>;
  selected: Readonly<ResourceInventory>;
  sourceResources: Readonly<ResourceInventory>;
}

interface OwnedHandInteraction {
  interaction: HandInteraction;
  owner: HandInteractionOwner;
}

interface HandDockContextValue {
  clearInteraction(owner: HandInteractionOwner): void;
  interaction: HandInteraction | null;
  setInteraction(owner: HandInteractionOwner, interaction: HandInteraction): void;
  sheetRoot: HTMLElement | null;
}

const HandDockContext = createContext<HandDockContextValue | null>(null);
const SheetClockContext = createContext<ReactNode>(null);

export function HandDockProvider({
  children,
  sheetClock,
  sheetRoot,
}: {
  children: ReactNode;
  sheetClock: ReactNode;
  sheetRoot: HTMLElement | null;
}) {
  const [ownedInteraction, setOwnedInteraction] = useState<OwnedHandInteraction | null>(null);

  const clearInteraction = useCallback((owner: HandInteractionOwner) => {
    setOwnedInteraction((current) => (current?.owner === owner ? null : current));
  }, []);

  const setInteraction = useCallback(
    (owner: HandInteractionOwner, interaction: HandInteraction) => {
      setOwnedInteraction({ interaction, owner });
    },
    [],
  );

  const value = useMemo<HandDockContextValue>(
    () => ({
      clearInteraction,
      interaction: ownedInteraction?.interaction ?? null,
      setInteraction,
      sheetRoot,
    }),
    [clearInteraction, ownedInteraction, setInteraction, sheetRoot],
  );

  return (
    <HandDockContext.Provider value={value}>
      <SheetClockContext.Provider value={sheetClock}>{children}</SheetClockContext.Provider>
    </HandDockContext.Provider>
  );
}

export function useSheetClock(): ReactNode {
  return useContext(SheetClockContext);
}

export function useHandDock(): HandDockContextValue {
  const context = useContext(HandDockContext);
  if (!context) {
    throw new Error("useHandDock must be used inside HandDockProvider");
  }
  return context;
}

export function HandDockPortal({ children }: { children: ReactNode }) {
  const { sheetRoot } = useHandDock();
  return sheetRoot ? createPortal(children, sheetRoot) : null;
}
