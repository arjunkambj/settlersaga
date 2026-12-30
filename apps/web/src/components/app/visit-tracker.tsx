"use client";

import { useEffect } from "react";

export function VisitTracker() {
  useEffect(() => {
    void import("@/hexclave/client");
  }, []);

  return null;
}
