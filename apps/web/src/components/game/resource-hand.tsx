"use client";

import {
  RESOURCE_ORDER,
  type PlayableDevelopmentCardType,
  type PrivatePlayerState,
  type ResourceInventory,
  type ResourceType,
} from "@settersaga/game";
import arrowLeftIcon from "@iconify-icons/solar/alt-arrow-left-bold";
import arrowRightIcon from "@iconify-icons/solar/alt-arrow-right-bold";
import playIcon from "@iconify-icons/solar/play-bold";
import starIcon from "@iconify-icons/solar/star-bold";
import { Icon } from "@iconify/react/offline";
import Image from "next/image";
import {
  type AnimationEvent,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import {
  DEVELOPMENT_CARD_ASSET_PATHS,
  DEVELOPMENT_CARD_BACK_ASSET_PATH,
  RESOURCE_CARD_ASSET_PATHS,
} from "@/constants/game/card-assets";
import { RESOURCE_LABELS } from "@/constants/game/labels";
import { getFlightEndpointKey } from "@/lib/game/card-flights";
import {
  describeVictoryPoints,
  splitDevelopmentHand,
  type DevelopmentKind,
} from "@/lib/game/development-hand";
import { getResourceCardChanges, type ResourceCardChange } from "@/lib/game/resource-card-changes";

import { useCardFlights, useShownCounts } from "./card-flight-context";
import { useHandDock } from "./hand-dock";
import { useMediaQuery } from "./use-media-query";

const DEVELOPMENT_STACK_ID = "game-hand-dev-cards";
const DOCK_ROW_QUERY = "(min-width: 48rem)";
const DEVELOPMENT_ROOM_QUERY = "(min-width: 64rem)";
const VICTORY_POINT_TARGET = getFlightEndpointKey({ kind: "hand-victory-point" });
const HAND_TARGETS = [...RESOURCE_ORDER.map(getHandTarget), VICTORY_POINT_TARGET];

const DEVELOPMENT_CARD_SHORT_LABELS: Readonly<Record<PlayableDevelopmentCardType, string>> = {
  knight: "Knight",
  monopoly: "Mono",
  "road-building": "Roads",
  "year-of-plenty": "Plenty",
};

interface ResourceAnimation extends ResourceCardChange {
  id: string;
  missed?: true;
  x: number;
}

interface ResourceSnapshot {
  actionNumber: number;
  playerId: string;
  resources: ResourceInventory;
}

type ResourceFlightStyle = CSSProperties & {
  "--resource-flight-delay": string;
  "--resource-flight-tilt": string;
  "--resource-flight-x": string;
};

function getResourceFlightStyle(animation: ResourceAnimation): ResourceFlightStyle {
  const index = RESOURCE_ORDER.indexOf(animation.resource);
  return {
    "--resource-flight-delay": `${index * 30}ms`,
    "--resource-flight-tilt": `${(index - 2) * 1.6}deg`,
    "--resource-flight-x": `${(2 - index) * 0.72}rem`,
    insetInlineStart: `${animation.x}px`,
  };
}

interface ScrollEdges {
  end: boolean;
  hiddenAfter: number;
  hiddenBefore: number;
  playableAfter: number;
  playableBefore: number;
  start: boolean;
}

const NO_SCROLL: ScrollEdges = {
  end: false,
  hiddenAfter: 0,
  hiddenBefore: 0,
  playableAfter: 0,
  playableBefore: 0,
  start: false,
};

function CardArt({ path }: { path: string }) {
  return (
    <Image
      alt=""
      className="game-hand-card-art"
      draggable={false}
      height={768}
      loading="eager"
      sizes="4.5rem"
      src={path}
      width={512}
    />
  );
}

function CountChip({
  children,
  count,
  shown = count,
}: {
  children?: ReactNode;
  count: number;
  shown?: number;
}) {
  const [pop, setPop] = useState({ count, key: 0, shown });
  let { key } = pop;
  if (pop.count !== count || pop.shown !== shown) {
    key += pop.count !== count && pop.shown !== shown ? 1 : 0;
    setPop({ count, key, shown });
  }
  return (
    <span aria-hidden="true" className="game-count-chip motion-safe:animate-game-pop" key={key}>
      {children ?? shown}
    </span>
  );
}

export function ResourceHand({
  actionNumber,
  isViewerTurn,
  me,
  onPlayDevelopmentCard,
  pending,
  playableDevelopmentCards,
}: {
  actionNumber: number;
  isViewerTurn: boolean;
  me: PrivatePlayerState;
  onPlayDevelopmentCard(card: PlayableDevelopmentCardType): void;
  pending: boolean;
  playableDevelopmentCards: readonly PlayableDevelopmentCardType[];
}) {
  const { interaction } = useHandDock();
  const flightStore = useCardFlights()?.store;
  const shownCountOf = useShownCounts(HAND_TARGETS);
  const dockRow = useMediaQuery(DOCK_ROW_QUERY);
  const wideRoom = useMediaQuery(DEVELOPMENT_ROOM_QUERY);
  const shelfRef = useRef<HTMLDivElement>(null);
  const cardListRef = useRef<HTMLUListElement>(null);
  const previousSnapshotRef = useRef<ResourceSnapshot | null>(null);
  const [resourceAnimations, setResourceAnimations] = useState<ResourceAnimation[]>([]);
  const [scrollEdges, setScrollEdges] = useState<ScrollEdges>(NO_SCROLL);
  const [overflowsShelf, setOverflowsShelf] = useState(false);
  const [stackOpen, setStackOpen] = useState(false);
  const stackRef = useRef<HTMLDivElement>(null);
  const overflows = scrollEdges.start || scrollEdges.end;
  const {
    kinds: developmentKinds,
    total: developmentTotal,
    victoryPoints,
  } = splitDevelopmentHand(me.developmentCards);
  const kindCount = developmentKinds.length;
  const hasVictoryCard = victoryPoints > 0;
  const shownVictoryPoints = shownCountOf(VICTORY_POINT_TARGET, victoryPoints);
  const isPlayable = (card: DevelopmentKind) => playableDevelopmentCards.includes(card.id);
  const fanSlots = (wideRoom ? 3 : 2) - (hasVictoryCard ? 1 : 0);
  const showStack = kindCount > 1 && (dockRow ? fanSlots < 2 : overflowsShelf);
  const fanOverlaps = kindCount > fanSlots;
  const popoverOpen = showStack && stackOpen;
  const stackPlayableCount = developmentKinds.filter(isPlayable).length;
  const handCardCount = RESOURCE_ORDER.length + kindCount + (hasVictoryCard ? 1 : 0);
  const interactionMatchesSource =
    interaction !== null &&
    RESOURCE_ORDER.every(
      (resource) => interaction.sourceResources[resource] === me.resources[resource],
    );

  useEffect(() => {
    const nextSnapshot: ResourceSnapshot = {
      actionNumber,
      playerId: me.id,
      resources: { ...me.resources },
    };
    const previousSnapshot = previousSnapshotRef.current;
    previousSnapshotRef.current = nextSnapshot;

    if (
      !previousSnapshot ||
      previousSnapshot.playerId !== me.id ||
      actionNumber <= previousSnapshot.actionNumber
    ) {
      setResourceAnimations((current) => (current.length === 0 ? current : []));
      return;
    }

    const changes = getResourceCardChanges(
      previousSnapshot.resources,
      nextSnapshot.resources,
    ).filter((change) => !flightStore?.isCarried(actionNumber, getHandTarget(change.resource)));
    const shelf = shelfRef.current;
    if (changes.length === 0 || !shelf) {
      return;
    }

    const animations = placeResourceAnimations(shelf, changes, `${me.id}:${actionNumber}`);
    setResourceAnimations((current) => [
      ...current.filter((animation) => animation.missed),
      ...animations,
    ]);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    actionNumber,
    flightStore,
    me.id,
    me.resources.brick,
    me.resources.sheep,
    me.resources.stone,
    me.resources.tree,
    me.resources.wheat,
  ]);

  useEffect(() => {
    if (!flightStore) {
      return;
    }
    let dropCount = 0;
    return flightStore.onMissed((missed) => {
      const changes = RESOURCE_ORDER.flatMap((resource): ResourceCardChange[] => {
        const target = getHandTarget(resource);
        const delta = missed.reduce(
          (total, change) => (change.target === target ? total + change.delta : total),
          0,
        );
        return delta === 0
          ? []
          : [{ amount: Math.abs(delta), direction: delta > 0 ? "receive" : "spend", resource }];
      });
      const shelf = shelfRef.current;
      if (changes.length === 0 || !shelf) {
        return;
      }
      dropCount += 1;
      const animations = placeResourceAnimations(shelf, changes, `${me.id}:dropped:${dropCount}`);
      setResourceAnimations((current) => [
        ...current,
        ...animations.map((animation) => ({ ...animation, missed: true as const })),
      ]);
    });
  }, [flightStore, me.id]);

  const updateScrollEdges = () => {
    const cardList = cardListRef.current;
    if (cardList) {
      setScrollEdges((current) => getScrollEdges(current, cardList));
    }
  };

  useLayoutEffect(() => {
    const cardList = cardListRef.current;
    if (!cardList) {
      return;
    }

    const measure = () => {
      const shelfWidth = shelfRef.current?.offsetWidth ?? cardList.clientWidth;
      if (dockRow) {
        cardList.style.removeProperty("--hand-gap");
      } else {
        setOverflowsShelf(needsStack(cardList, shelfWidth, kindCount, handCardCount));
        fitCardGap(cardList, shelfWidth);
      }
      setScrollEdges((current) => getScrollEdges(current, cardList, shelfWidth));
    };
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(cardList);
    measure();
    return () => resizeObserver.disconnect();
  }, [dockRow, handCardCount, kindCount, showStack]);

  useEffect(() => {
    if (!popoverOpen) {
      return;
    }
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !stackRef.current?.contains(event.target)) {
        const stackButton = cardListRef.current?.querySelector("[data-stack] button");
        if (!stackButton?.contains(event.target)) {
          setStackOpen(false);
        }
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [popoverOpen]);

  const renderDevelopmentCard = (card: DevelopmentKind, fanIndex?: number) => {
    const playable = isPlayable(card);
    const note = playable
      ? card.description
      : isViewerTurn
        ? "Not playable right now"
        : "Play it on your turn";
    return (
      <li
        aria-label={`${card.label}: ${card.count}. ${note}`}
        className="game-hand-card motion-safe:animate-game-pop"
        data-development
        data-playable={playable || undefined}
        key={card.id}
        style={fanIndex === undefined ? undefined : ({ "--fan-index": fanIndex } as CSSProperties)}
      >
        <span aria-hidden="true" className="game-hand-card-face">
          <CardArt path={card.path} />
        </span>
        <CountChip count={card.count} />
        <span aria-hidden="true" className="game-hand-card-label">
          {DEVELOPMENT_CARD_SHORT_LABELS[card.id]}
        </span>
        {playable ? (
          <button
            aria-label={`Play ${card.label}: ${card.description}`}
            className="game-hand-card-button"
            disabled={pending}
            onClick={() => {
              setStackOpen(false);
              onPlayDevelopmentCard(card.id);
            }}
            type="button"
          >
            <span aria-hidden="true" className="game-hand-play">
              <Icon className="game-hand-play-icon" icon={playIcon} />
              <span className="game-hand-play-text">Play</span>
            </span>
          </button>
        ) : null}
      </li>
    );
  };

  const renderStack = (Element: "div" | "li") => (
    <Element
      className="game-hand-card"
      data-development
      data-hand-dev
      data-playable={stackPlayableCount > 0 || undefined}
      data-stack
    >
      <span aria-hidden="true" className="game-hand-card-face">
        <CardArt path={DEVELOPMENT_CARD_BACK_ASSET_PATH} />
      </span>
      <span aria-hidden="true" className="game-hand-card-label">
        Dev ×{developmentTotal}
      </span>
      <button
        aria-controls={DEVELOPMENT_STACK_ID}
        aria-expanded={popoverOpen}
        aria-label={`Development cards: ${developmentTotal}${
          stackPlayableCount > 0 ? `, ${stackPlayableCount} you can play` : ""
        }. ${popoverOpen ? "Hide them" : "Show them"}`}
        className="game-hand-card-button"
        onClick={(event) => {
          event.currentTarget.focus();
          setStackOpen((open) => !open);
        }}
        type="button"
      >
        {stackPlayableCount > 0 ? (
          <span aria-hidden="true" className="game-hand-play">
            <span className="game-hand-play-text">Play</span>
          </span>
        ) : null}
      </button>
    </Element>
  );

  const renderVictoryCard = () => {
    const arriving = shownVictoryPoints === 0;
    const words = describeVictoryPoints(victoryPoints);
    return (
      <Tooltip key={arriving ? "victory-arriving" : "victory"} label={words} side="top">
        <li
          aria-label={`+${victoryPoints} VP: ${words}`}
          className={arriving ? "game-hand-card" : "game-hand-card motion-safe:animate-game-pop"}
          data-arriving={arriving || undefined}
          data-development
          data-hand-vp
          data-victory
        >
          <span aria-hidden="true" className="game-hand-card-face">
            <CardArt path={DEVELOPMENT_CARD_ASSET_PATHS["victory-point"]} />
          </span>
          <CountChip count={victoryPoints} shown={shownVictoryPoints}>
            <Icon className="game-hand-vp-star" icon={starIcon} />
          </CountChip>
          <span aria-hidden="true" className="game-hand-card-label">
            +{shownVictoryPoints} VP
          </span>
        </li>
      </Tooltip>
    );
  };

  const developmentArea = !dockRow ? null : showStack ? (
    <li className="game-hand-dev" data-beside-vp={hasVictoryCard || undefined}>
      {renderStack("div")}
    </li>
  ) : (
    <li
      aria-hidden={kindCount === 0 && hasVictoryCard ? true : undefined}
      className="game-hand-dev"
      data-beside-vp={hasVictoryCard || undefined}
      data-empty={(kindCount === 0 && !hasVictoryCard) || undefined}
      data-hand-dev
    >
      {kindCount > 0 ? (
        <>
          <ul
            aria-label="Development cards"
            className="game-hand-fan"
            data-overlap={fanOverlaps || undefined}
            style={{ "--fan-count": kindCount } as CSSProperties}
          >
            {developmentKinds.map((card, index) => renderDevelopmentCard(card, index))}
          </ul>
          {fanOverlaps ? (
            <span aria-hidden="true" className="game-hand-card-label game-hand-fan-label">
              Dev ×{developmentTotal}
            </span>
          ) : null}
        </>
      ) : hasVictoryCard ? null : (
        <>
          <span aria-hidden="true" className="game-hand-dev-empty">
            <CardArt path={DEVELOPMENT_CARD_BACK_ASSET_PATH} />
          </span>
          <span className="game-hand-card-label game-hand-dev-empty-label">No dev cards</span>
        </>
      )}
    </li>
  );

  const scrollCards = (direction: -1 | 1) => {
    const cardList = cardListRef.current;
    cardList?.scrollBy({ left: direction * cardList.clientWidth * 0.75 });
  };

  const finishAnimation = (animationId: string, event: AnimationEvent<HTMLSpanElement>) => {
    if (event.currentTarget !== event.target) {
      return;
    }

    setResourceAnimations((current) => current.filter((animation) => animation.id !== animationId));
  };

  return (
    <section
      aria-label="Your cards"
      className="game-hand"
      onBlur={(event) => {
        if (
          popoverOpen &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setStackOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (popoverOpen && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          setStackOpen(false);
          cardListRef.current?.querySelector<HTMLButtonElement>("[data-stack] button")?.focus();
        }
      }}
    >
      <div className="game-hand-shelf" ref={shelfRef}>
        <ul
          aria-label={
            overflows
              ? "Your private cards. Use the left and right arrow keys to scroll."
              : undefined
          }
          className="game-hand-cards"
          data-more-after={scrollEdges.end || undefined}
          data-more-before={scrollEdges.start || undefined}
          onScroll={updateScrollEdges}
          ref={cardListRef}
          tabIndex={overflows ? 0 : undefined}
        >
          {RESOURCE_ORDER.map((resource) => {
            const picking = interaction && interactionMatchesSource ? interaction : null;
            const selected = picking
              ? Math.min(me.resources[resource], picking.selected[resource])
              : 0;
            const requested = (picking?.requested?.[resource] ?? 0) > 0;
            const available = me.resources[resource] - selected;
            const displayedCount = picking?.preserveHandAppearance
              ? me.resources[resource]
              : available;
            const shownCount = shownCountOf(getHandTarget(resource), displayedCount);
            const name = RESOURCE_LABELS[resource];

            return (
              <li
                aria-label={
                  requested
                    ? `${name}: ${available} in hand, already requested`
                    : picking
                      ? `${name}: ${available} available, ${selected} in ${picking.label}`
                      : `${name}: ${me.resources[resource]}`
                }
                className="game-hand-card"
                data-empty={shownCount === 0 || undefined}
                data-gained={
                  resourceAnimations.some(
                    (animation) =>
                      animation.resource === resource && animation.direction === "receive",
                  ) || undefined
                }
                data-resource={resource}
                data-selected={(selected > 0 && !picking?.preserveHandAppearance) || undefined}
                key={resource}
              >
                <span aria-hidden="true" className="game-hand-card-face">
                  <CardArt path={RESOURCE_CARD_ASSET_PATHS[resource]} />
                </span>
                <CountChip count={displayedCount} shown={shownCount} />
                {selected > 0 && !picking?.preserveHandAppearance ? (
                  <span aria-hidden="true" className="game-hand-picked">
                    {selected}
                  </span>
                ) : null}
                <span aria-hidden="true" className="game-hand-card-label">
                  {name}
                </span>
                {picking && available > 0 ? (
                  <button
                    aria-label={`Move one ${name} from your hand to ${picking.label}`}
                    className="game-hand-card-button"
                    disabled={picking.disabled || requested}
                    onClick={() => picking.onSelect(resource)}
                    type="button"
                  />
                ) : null}
              </li>
            );
          })}
          {dockRow || kindCount > 0 || hasVictoryCard ? (
            <li aria-hidden="true" className="game-hand-divider" role="presentation" />
          ) : null}
          {dockRow
            ? developmentArea
            : showStack
              ? renderStack("li")
              : developmentKinds.map((card) => renderDevelopmentCard(card))}
          {hasVictoryCard ? renderVictoryCard() : null}
        </ul>
        {showStack ? (
          <div
            aria-label="Your development cards"
            className="game-hand-dev-popover"
            hidden={!popoverOpen}
            id={DEVELOPMENT_STACK_ID}
            ref={stackRef}
            role="group"
          >
            <ul className="game-hand-dev-list">
              {developmentKinds.map((card) => renderDevelopmentCard(card))}
            </ul>
          </div>
        ) : null}
        {scrollEdges.start ? (
          <ScrollArrow
            edge="start"
            hidden={scrollEdges.hiddenBefore}
            onClick={() => scrollCards(-1)}
            playable={scrollEdges.playableBefore}
          />
        ) : null}
        {scrollEdges.end ? (
          <ScrollArrow
            edge="end"
            hidden={scrollEdges.hiddenAfter}
            onClick={() => scrollCards(1)}
            playable={scrollEdges.playableAfter}
          />
        ) : null}
        <div aria-hidden="true" className="resource-flight-layer">
          {resourceAnimations.map((animation) => (
            <span
              className="resource-flight-anchor"
              key={animation.id}
              style={getResourceFlightStyle(animation)}
            >
              <span
                className={`resource-flight resource-flight--${animation.direction}`}
                onAnimationEnd={(event) => finishAnimation(animation.id, event)}
              >
                <Image
                  alt=""
                  className="resource-flight-image"
                  draggable={false}
                  height={768}
                  sizes="2.65rem"
                  src={RESOURCE_CARD_ASSET_PATHS[animation.resource]}
                  width={512}
                />
                <span className="resource-flight-badge">
                  {animation.direction === "receive" ? "+" : "−"}
                  {animation.amount}
                </span>
              </span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function getHandTarget(resource: ResourceType): string {
  return getFlightEndpointKey({ kind: "hand", resource });
}

function placeResourceAnimations(
  shelf: HTMLElement,
  changes: readonly ResourceCardChange[],
  idPrefix: string,
): ResourceAnimation[] {
  const shelfBox = shelf.getBoundingClientRect();
  return changes.map((change) => {
    const cardBox = shelf
      .querySelector(`[data-resource="${change.resource}"]`)
      ?.getBoundingClientRect();
    const center = cardBox ? cardBox.left + cardBox.width / 2 - shelfBox.left : 0;
    return {
      ...change,
      id: `${idPrefix}:${change.resource}`,
      x: Math.min(Math.max(center, 0), shelfBox.width),
    };
  });
}

function fitCardGap(list: HTMLElement, shelfWidth: number) {
  const card = list.querySelector<HTMLElement>(":scope > .game-hand-card");
  if (!card) {
    return;
  }
  const restingGap = getRestingGap();
  const cardWidth = card.offsetWidth;
  const cardCount = list.querySelectorAll(":scope > .game-hand-card").length;
  const divider = list.querySelector<HTMLElement>(":scope > .game-hand-divider");
  const dividerRoom = divider ? divider.offsetWidth + restingGap : 0;
  const fits =
    cardCount * cardWidth + (cardCount - 1) * restingGap <=
    shelfWidth - 2 * restingGap - dividerRoom + 1;
  const gapCount = cardCount - 1 + (divider ? 1 : 0);
  const gapRoom =
    shelfWidth - 2 * restingGap - cardCount * cardWidth - (divider ? divider.offsetWidth : 0);
  if (!fits && gapCount > 0 && gapRoom + 1 >= gapCount * getSmallestGap()) {
    list.style.setProperty("--hand-gap", `${Math.floor((gapRoom / gapCount) * 100) / 100}px`);
    return;
  }
  const cardsInView = (room: number) =>
    Math.floor((room + restingGap + 1) / (cardWidth + restingGap));
  const cardsAfterDivider = divider
    ? list.querySelectorAll(":scope > .game-hand-divider ~ .game-hand-card").length
    : 0;
  const fullRoom = list.clientWidth - 2 * restingGap;
  const dividerInView = divider !== null && cardCount - cardsAfterDivider < cardsInView(fullRoom);
  const room = dividerInView ? fullRoom - dividerRoom : fullRoom;
  const inView = cardsInView(room);
  const gap = fits || inView < 2 ? restingGap : (room - inView * cardWidth) / (inView - 1);
  list.style.setProperty("--hand-gap", `${gap}px`);
}

function getRem(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

function getRestingGap(): number {
  return 0.5 * getRem();
}

function getSmallestGap(): number {
  return 0.25 * getRem();
}

function needsStack(list: HTMLElement, room: number, kinds: number, slots: number): boolean {
  const card = list.querySelector<HTMLElement>(":scope > .game-hand-card");
  const divider = list.querySelector<HTMLElement>(":scope > .game-hand-divider");
  if (!card || !divider || kinds < 2) {
    return false;
  }
  const needed =
    2 * getRestingGap() + slots * card.offsetWidth + slots * getSmallestGap() + divider.offsetWidth;
  return needed > room + 1;
}

function ScrollArrow({
  edge,
  hidden,
  onClick,
  playable,
}: {
  edge: "end" | "start";
  hidden: number;
  onClick(): void;
  playable: number;
}) {
  const where = edge === "end" ? "more" : "earlier";
  return (
    <Button
      aria-label={`Show ${hidden > 0 ? `${hidden} ` : ""}${where} ${hidden === 1 ? "card" : "cards"}${
        playable > 0 ? `, ${playable} you can play` : ""
      }`}
      className="game-hand-scroll"
      data-edge={edge}
      onClick={onClick}
      size="game-md"
      tabIndex={-1}
      variant="game-icon"
    >
      <Icon aria-hidden="true" icon={edge === "end" ? arrowRightIcon : arrowLeftIcon} />
      {hidden > 0 ? (
        <span
          aria-hidden="true"
          className="game-hand-scroll-count"
          data-playable={playable > 0 || undefined}
        >
          +{hidden}
        </span>
      ) : null}
    </Button>
  );
}

function getScrollEdges(current: ScrollEdges, list: HTMLElement, shelfWidth?: number): ScrollEdges {
  if (shelfWidth !== undefined && list.scrollWidth <= shelfWidth + 1) {
    return NO_SCROLL;
  }
  const viewStart = list.scrollLeft;
  const viewEnd = viewStart + list.clientWidth;
  const next: ScrollEdges = {
    ...NO_SCROLL,
    end: viewEnd < list.scrollWidth - 1,
    start: viewStart > 1,
  };
  for (const card of list.children) {
    if (!(card instanceof HTMLElement) || !card.classList.contains("game-hand-card")) {
      continue;
    }
    const center = card.offsetLeft - list.offsetLeft + card.offsetWidth / 2;
    const playable = card.dataset.playable !== undefined;
    if (center > viewEnd) {
      next.hiddenAfter += 1;
      next.playableAfter += playable ? 1 : 0;
    } else if (center < viewStart) {
      next.hiddenBefore += 1;
      next.playableBefore += playable ? 1 : 0;
    }
  }
  const same = (Object.keys(next) as (keyof ScrollEdges)[]).every(
    (key) => current[key] === next[key],
  );
  return same ? current : next;
}
