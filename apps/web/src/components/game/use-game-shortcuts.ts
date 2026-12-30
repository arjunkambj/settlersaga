"use client";

import { useEffect } from "react";

const SHORTCUT_SELECTORS: Readonly<Record<string, string>> = {
  " ": ".game-turn-button",
  c: '[data-game-footer] [data-action-kind="city"]',
  r: '[data-game-footer] [data-action-kind="road"]',
  s: '[data-game-footer] [data-action-kind="settlement"]',
  t: '[data-game-footer] [data-action-kind="trade"]',
};

const TURN_KEY = " ";
const TURN_KEY_GUARD_MS = 1_200;
const TYPING_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
const OPEN_DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"], #development-card-sheet';
const SPACE_ACTIVATED_SELECTOR = 'a, button, [role="tab"]';

export function useGameShortcuts() {
  useEffect(() => {
    let lastTurnKeyAt = -Infinity;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      const selector = SHORTCUT_SELECTORS[event.key.toLowerCase()];
      const target = event.target instanceof Element ? event.target : null;
      if (
        !selector ||
        event.defaultPrevented ||
        target?.closest(TYPING_SELECTOR) ||
        document.querySelector(OPEN_DIALOG_SELECTOR) ||
        (event.key === TURN_KEY && target?.closest(SPACE_ACTIVATED_SELECTOR))
      ) {
        return;
      }

      const control = document.querySelector<HTMLButtonElement>(selector);
      if (!control || control.disabled || !control.checkVisibility()) {
        return;
      }
      event.preventDefault();
      if (event.key === TURN_KEY) {
        const isDoublePress = event.timeStamp - lastTurnKeyAt < TURN_KEY_GUARD_MS;
        lastTurnKeyAt = event.timeStamp;
        if (isDoublePress) {
          return;
        }
      }
      control.click();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
