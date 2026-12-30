"use client";

import lockIcon from "@iconify-icons/solar/lock-keyhole-minimalistic-bold";
import { Icon } from "@iconify/react/offline";
import Image from "next/image";
import type { ReactNode } from "react";

import { Tooltip } from "@/components/ui/tooltip";

export type ActionTileState =
  | { kind: "locked"; note: string }
  | { kind: "quiet" }
  | { kind: "ready" }
  | { kind: "short" };

export interface ActionTileProps {
  activeLabel?: string;
  ariaControls?: string;
  ariaExpanded?: boolean;
  ariaLabel: string;
  art: ReactNode;
  caption?: ReactNode;
  cost?: ReactNode;
  count?: ReactNode;
  kind: string;
  lockReason?: string | null;
  meta?: ReactNode;
  onClick(): void;
  pressed?: boolean;
  size?: "dock" | "poster";
  state?: ActionTileState;
  title: string;
  tooltip?: string;
}

export function TileArt({ src }: { src: string }) {
  return (
    <Image
      alt=""
      className="game-action-art-image"
      draggable={false}
      height={512}
      loading="eager"
      sizes="3.5rem"
      src={src}
      width={512}
    />
  );
}

type TileLook = "active" | ActionTileState["kind"];

export function ActionTile({
  activeLabel,
  ariaControls,
  ariaExpanded,
  ariaLabel,
  art,
  caption,
  cost,
  count,
  kind,
  lockReason,
  meta,
  onClick,
  pressed,
  size = "dock",
  state,
  title,
  tooltip,
}: ActionTileProps) {
  if (size === "poster") {
    return (
      <button
        aria-label={ariaLabel}
        className="relative grid w-[4.6rem] justify-items-center gap-1 rounded-lg bg-well-fill p-1.5 text-center select-none"
        data-action-kind={kind}
        onClick={onClick}
        type="button"
      >
        <span aria-hidden="true" className="block size-full">
          {art}
        </span>
        {count === undefined ? null : (
          <span aria-hidden="true" className="game-count-chip">
            {count}
          </span>
        )}
        <span aria-hidden="true" className="max-w-full truncate font-display text-xs">
          {title}
        </span>
        {meta ? (
          <span className="max-w-full truncate text-xs text-muted-foreground">{meta}</span>
        ) : null}
        {caption ? (
          <small className="max-w-full truncate text-xs text-muted-foreground">{caption}</small>
        ) : null}
      </button>
    );
  }

  const look: TileLook = pressed ? "active" : (state?.kind ?? (lockReason ? "quiet" : "ready"));
  const note = look === "active" ? activeLabel : state?.kind === "locked" ? state.note : undefined;
  const tile = (
    <button
      aria-controls={ariaControls}
      aria-disabled={lockReason ? true : undefined}
      aria-expanded={ariaExpanded}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      className="game-action-tile"
      data-action-kind={kind}
      data-state={look}
      onClick={onClick}
      type="button"
    >
      <span aria-hidden="true" className="game-action-tile-art">
        {art}
      </span>
      <span aria-hidden="true" className="game-action-label">
        {title}
      </span>
      <span
        aria-hidden="true"
        className="game-action-line"
        data-tone={note ? (look === "active" ? "active" : "locked") : undefined}
      >
        {note ? (
          <>
            {look === "locked" ? <Icon className="game-action-line-icon" icon={lockIcon} /> : null}
            <span className="game-action-line-text">{note}</span>
          </>
        ) : (
          (cost ?? caption)
        )}
      </span>
    </button>
  );

  const hint = tooltip ?? lockReason;
  return hint ? (
    <Tooltip label={hint} overTrigger>
      {tile}
    </Tooltip>
  ) : (
    tile
  );
}
