import type { PlayerGameView } from "@settersaga/game";
import chatIcon from "@iconify-icons/solar/chat-round-dots-bold";
import closeIcon from "@iconify-icons/solar/close-circle-bold";
import goalIcon from "@iconify-icons/solar/cup-star-bold";
import helpIcon from "@iconify-icons/solar/help-bold";
import menuIcon from "@iconify-icons/solar/hamburger-menu-bold";
import logoutIcon from "@iconify-icons/solar/logout-2-bold";
import pauseIcon from "@iconify-icons/solar/pause-bold";
import playIcon from "@iconify-icons/solar/play-bold";
import settingsIcon from "@iconify-icons/solar/settings-bold";
import { Icon, type IconifyIcon } from "@iconify/react/offline";
import { useState, type Ref } from "react";

import { BrandMark, BrandWordmark } from "@/components/app/brand-logo";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { GAME_MAP_NAMES } from "@/lib/lobby/map-names";

import { GAME_HELP_DIALOG_ID } from "./game-help-dialog";
import { RAIL_LAYOUT_QUERY, useMediaQuery } from "./use-media-query";

export const GAME_SIDEBAR_ID = "game-table-drawer";
const GAME_TOOLS_ID = "game-header-tools";

interface HeaderTool {
  controls?: string;
  danger?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  icon: IconifyIcon;
  label: string;
  name: string;
  onClick(): void;
  opensDialog?: boolean;
  pressed?: boolean;
}

export function GameHeader({
  drawerOpen,
  drawerToggleRef,
  game,
  isHelpOpen,
  isHost,
  isPaused,
  onLeave,
  onDrawerChange,
  onOpenHelp,
  onOpenSettings,
  onPauseChange,
  pauseChangePending,
  unreadChatCount,
}: {
  drawerOpen: boolean;
  drawerToggleRef: Ref<HTMLButtonElement>;
  game: PlayerGameView;
  isHelpOpen: boolean;
  isHost: boolean;
  isPaused: boolean;
  onLeave(): void;
  onDrawerChange(open: boolean): void;
  onOpenHelp(): void;
  onOpenSettings(): void;
  onPauseChange(shouldPause: boolean): void;
  pauseChangePending: boolean;
  unreadChatCount: number;
}) {
  const canPause = isHost && game.phase.kind !== "finished";
  const isSetup = game.phase.kind === "setup_settlement" || game.phase.kind === "setup_road";
  const pauseLabel = isPaused ? "Resume game" : "Pause game";
  const goalLabel = `${GAME_MAP_NAMES[game.settings.map]}, ${isSetup ? "opening round" : `turn ${game.turnNumber}`}. First to ${game.settings.victoryPoints} victory points wins.`;
  const [menuOpen, setMenuOpen] = useState(false);
  const hasRail = useMediaQuery(RAIL_LAYOUT_QUERY);
  const tools: HeaderTool[] = [
    ...(canPause
      ? [
          {
            disabled: pauseChangePending,
            icon: isPaused ? playIcon : pauseIcon,
            label: pauseLabel,
            name: isPaused ? "Resume" : "Pause",
            onClick: () => onPauseChange(!isPaused),
            pressed: isPaused,
          },
        ]
      : []),
    {
      icon: settingsIcon,
      label: "Settings",
      name: "Settings",
      onClick: onOpenSettings,
      opensDialog: true,
    },
    {
      controls: GAME_HELP_DIALOG_ID,
      expanded: isHelpOpen,
      icon: helpIcon,
      label: "How to play",
      name: "Rules",
      onClick: onOpenHelp,
      opensDialog: true,
    },
    {
      danger: true,
      icon: logoutIcon,
      label: "Leave game",
      name: "Leave",
      onClick: onLeave,
      opensDialog: true,
    },
  ];

  return (
    <header className="game-header">
      <div className="game-header-start">
        <BrandMark className="game-brand-mark" />
        <BrandWordmark className="game-brand" priority />
        <Tooltip label={goalLabel} side={hasRail ? "bottom" : "right"}>
          <p aria-label={goalLabel} className="game-goal-chip" role="img">
            <Icon aria-hidden="true" className="game-goal-icon" icon={goalIcon} />
            <span className="game-goal-turn">{isSetup ? "Setup" : `Turn ${game.turnNumber}`}</span>
            <span className="game-goal-points">
              <strong>{game.settings.victoryPoints} VP</strong>
              <span className="game-goal-rest"> to win</span>
            </span>
          </p>
        </Tooltip>
      </div>

      <div className="game-header-tools" data-open={menuOpen || undefined} id={GAME_TOOLS_ID}>
        {tools.map((tool) => (
          <Tooltip key={tool.label} label={tool.label}>
            <Button
              aria-controls={tool.controls}
              aria-expanded={tool.expanded}
              aria-haspopup={tool.opensDialog ? "dialog" : undefined}
              aria-label={tool.label}
              aria-pressed={tool.pressed}
              disabled={tool.disabled}
              onClick={() => {
                setMenuOpen(false);
                tool.onClick();
              }}
              size="game-md"
              variant={tool.danger ? "game-icon-danger" : "game-icon"}
            >
              <Icon aria-hidden="true" icon={tool.icon} />
              <span aria-hidden="true" className="game-tool-name">
                {tool.name}
              </span>
            </Button>
          </Tooltip>
        ))}
      </div>

      <div className="game-header-end">
        <Button
          aria-controls={GAME_TOOLS_ID}
          aria-expanded={menuOpen}
          aria-label="Game menu"
          className="game-header-menu"
          onClick={() => setMenuOpen((open) => !open)}
          size="game-md"
          variant="game-icon"
        >
          <Icon aria-hidden="true" icon={menuOpen ? closeIcon : menuIcon} />
        </Button>

        <Button
          aria-controls={GAME_SIDEBAR_ID}
          aria-expanded={drawerOpen}
          aria-label={
            unreadChatCount > 0
              ? `Crew & chat, ${unreadChatCount} unread ${unreadChatCount === 1 ? "message" : "messages"}`
              : "Crew & chat"
          }
          className="game-drawer-toggle"
          onClick={() => onDrawerChange(!drawerOpen)}
          ref={drawerToggleRef}
          size="game-md"
          variant="game-icon"
        >
          <Icon aria-hidden="true" icon={chatIcon} />
          {unreadChatCount > 0 ? (
            <span aria-hidden="true" className="game-unread-badge">
              {unreadChatCount > 9 ? "9+" : unreadChatCount}
            </span>
          ) : null}
        </Button>
      </div>
    </header>
  );
}
