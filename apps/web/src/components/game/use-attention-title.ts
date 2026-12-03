"use client";

import { useEffect } from "react";

const FLASH_INTERVAL_MS = 1_000;

export interface AttentionRequest {
  key: string;
  title: string;
}

export function useAttentionTitle(request: AttentionRequest | null) {
  const key = request?.key;
  const title = request?.title;

  useEffect(() => {
    if (!title || !document.hidden) {
      return;
    }

    const pageTitle = document.title;
    const alertTitle = `● ${title} · SetterSaga`;
    const flash = () => {
      document.title = document.title === alertTitle ? pageTitle : alertTitle;
    };
    const stop = () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.title = pageTitle;
    };
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        stop();
      }
    };

    flash();
    const timer = window.setInterval(flash, FLASH_INTERVAL_MS);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return stop;
  }, [key, title]);
}
