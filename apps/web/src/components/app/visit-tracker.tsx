"use client";

import { useEffect } from "react";

export function VisitTracker() {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_HEXCLAVE_PROJECT_ID) return;
    void import("@/hexclave/client")
      .then(({ getHexclaveClientApp }) => getHexclaveClientApp())
      .catch(() => undefined);
  }, []);

  return null;
}
