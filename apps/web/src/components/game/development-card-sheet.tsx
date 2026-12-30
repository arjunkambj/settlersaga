"use client";

import {
  RESOURCE_ORDER,
  emptyInventory,
  totalResources,
  type ResourceInventory,
  type ResourceType,
} from "@settersaga/game";
import Image from "next/image";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DEVELOPMENT_CARD_ASSET_PATHS } from "@/constants/game/card-assets";
import { RESOURCE_LABELS } from "@/constants/game/labels";
import type { CommandRejection, SendCommand } from "@/lib/game/command-errors";
import { formatInventory } from "@/lib/game/resources";

import { ResourcePicker } from "./dock-resource";
import { DockSheet, DockStatus } from "./dock-sheet";

export type DevelopmentCardChoice = "monopoly" | "year-of-plenty";

const YEAR_OF_PLENTY_CARDS = 2;
const RESOURCE_LIST_FORMAT = new Intl.ListFormat("en", { type: "conjunction" });

function focusOnAttach(node: HTMLElement | null) {
  node?.focus();
}

export function DevelopmentCardSheet({
  bank,
  card,
  onClose,
  onPlay,
  pending,
}: {
  bank: ResourceInventory | null;
  card: DevelopmentCardChoice;
  onClose(): void;
  onPlay: SendCommand;
  pending: boolean;
}) {
  const [monopolyResource, setMonopolyResource] = useState<ResourceType | null>(null);
  const [plentyResources, setPlentyResources] = useState<ResourceInventory>(emptyInventory);
  const [rejection, setRejection] = useState<string | null>(null);
  const selectedCount = totalResources(plentyResources);
  const isMonopoly = card === "monopoly";
  const ready = isMonopoly ? monopolyResource !== null : selectedCount === YEAR_OF_PLENTY_CARDS;

  useEffect(() => {
    if (pending) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !(
          event.target instanceof Element &&
          event.target.closest('[role="dialog"], [role="alertdialog"]')
        )
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose, pending]);

  const changePlenty = (resource: ResourceType, delta: -1 | 1) => {
    setRejection(null);
    setPlentyResources((current) => ({
      ...current,
      [resource]: Math.max(0, current[resource] + delta),
    }));
  };

  const showRejection = (result: CommandRejection | null) => {
    if (result?.message) {
      setRejection(result.message);
    }
  };

  const play = async () => {
    if (!isMonopoly) {
      showRejection(
        await onPlay(
          { kind: "play_year_of_plenty", resources: plentyResources },
          `Year of Plenty: took ${formatInventory(plentyResources)}.`,
        ),
      );
    } else if (monopolyResource) {
      showRejection(
        await onPlay(
          { kind: "play_monopoly", resource: monopolyResource },
          `Monopoly played on ${RESOURCE_LABELS[monopolyResource]}.`,
        ),
      );
    }
  };

  const monopolyPick = emptyInventory();
  if (monopolyResource) {
    monopolyPick[monopolyResource] = 1;
  }
  const emptyBankResources = bank
    ? RESOURCE_ORDER.filter((resource) => bank[resource] === 0).map(
        (resource) => RESOURCE_LABELS[resource],
      )
    : [];
  const cardsLeft = YEAR_OF_PLENTY_CARDS - selectedCount;

  return (
    <DockSheet
      footer={
        <>
          <Button disabled={pending} onClick={onClose} size="game-md" variant="game-secondary">
            Cancel
          </Button>
          <Button
            disabled={pending || !ready}
            onClick={() => void play()}
            size="game-md"
            variant="game-gold"
          >
            {pending ? <Spinner /> : null}
            {pending ? "Playing…" : "Play card"}
          </Button>
        </>
      }
      id="development-card-sheet"
      keeps="nothing"
      onClose={pending ? undefined : onClose}
      sheetRef={focusOnAttach}
      title={isMonopoly ? "Monopoly" : "Year of Plenty"}
      titleId="development-card-sheet-title"
    >
      <div className="game-dev-card-lead">
        <Image
          alt=""
          className="game-dev-card-art"
          draggable={false}
          height={768}
          loading="eager"
          sizes="6rem"
          src={DEVELOPMENT_CARD_ASSET_PATHS[card]}
          width={512}
        />
        <p>
          {isMonopoly
            ? "Name a resource. Everyone hands you all of theirs."
            : "Take any two resources from the bank. Two of the same is fine."}
        </p>
      </div>
      <div className="game-trade-well game-dev-card-well">
        {isMonopoly ? (
          <ResourcePicker
            canAdd={() => true}
            disabled={pending}
            label="Resource to claim"
            mode="choose"
            onAdd={(resource) => {
              setRejection(null);
              setMonopolyResource(resource);
            }}
            quantities={monopolyPick}
          />
        ) : (
          <ResourcePicker
            canAdd={(resource) =>
              selectedCount < YEAR_OF_PLENTY_CARDS &&
              (bank === null || plentyResources[resource] < bank[resource])
            }
            disabled={pending}
            label="Cards to take"
            onAdd={(resource) => changePlenty(resource, 1)}
            onRemove={(resource) => changePlenty(resource, -1)}
            quantities={plentyResources}
          />
        )}
      </div>
      <DockStatus tone={rejection ? "error" : ready ? "ready" : "neutral"}>
        {rejection ??
          (isMonopoly
            ? monopolyResource
              ? `Take every ${RESOURCE_LABELS[monopolyResource]} from the other players`
              : "Pick one resource"
            : ready
              ? `Take ${formatInventory(plentyResources)}`
              : `Pick ${cardsLeft} more ${cardsLeft === 1 ? "card" : "cards"}${
                  emptyBankResources.length > 0
                    ? `. The bank is out of ${RESOURCE_LIST_FORMAT.format(emptyBankResources)}`
                    : ""
                }`)}
      </DockStatus>
    </DockSheet>
  );
}
