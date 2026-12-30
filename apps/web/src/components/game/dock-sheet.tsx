"use client";

import closeIcon from "@iconify-icons/solar/close-circle-bold";
import { Icon } from "@iconify/react/offline";
import type { ReactNode, Ref } from "react";

import { Button } from "@/components/ui/button";

import { HandDockPortal, useSheetClock } from "./hand-dock";

export type SheetKeepsOnPhone = "hand" | "nothing";

export function DockSheet({
  children,
  footer,
  id,
  keeps = "hand",
  onClose,
  sheetRef,
  title,
  titleId,
}: {
  children: ReactNode;
  footer?: ReactNode;
  id: string;
  keeps?: SheetKeepsOnPhone;
  onClose?: () => void;
  sheetRef?: Ref<HTMLElement>;
  title: string;
  titleId: string;
}) {
  const clock = useSheetClock();
  return (
    <HandDockPortal>
      <section
        aria-labelledby={titleId}
        className="game-dock-sheet motion-safe:animate-game-rise"
        data-keeps={keeps}
        id={id}
        ref={sheetRef}
        tabIndex={-1}
      >
        <header className="game-dock-sheet-head">
          <h2 className="game-heading" id={titleId}>
            {title}
          </h2>
          {clock ? <div className="game-dock-sheet-clock">{clock}</div> : null}
          {onClose ? (
            <Button
              aria-label="Close"
              className="game-dock-sheet-close"
              onClick={onClose}
              size="game-sm"
              variant="game-icon"
            >
              <Icon aria-hidden="true" icon={closeIcon} />
            </Button>
          ) : null}
        </header>
        <div className="game-dock-sheet-body">{children}</div>
        {footer ? <footer className="game-dock-sheet-foot">{footer}</footer> : null}
      </section>
    </HandDockPortal>
  );
}

export function DockStatus({
  children,
  id,
  tone = "neutral",
}: {
  children: ReactNode;
  id?: string;
  tone?: "error" | "neutral" | "ready";
}) {
  return (
    <p aria-live="polite" className="game-dock-status" data-tone={tone} id={id}>
      {children}
    </p>
  );
}
