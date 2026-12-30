"use client";

import { ConvexProvider, ConvexReactClient, useConvex } from "convex/react";
import { useCallback, useEffect } from "react";

import { hexclaveClientApp } from "@/hexclave/client";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const convexClient = convexUrl ? new ConvexReactClient(convexUrl) : null;

const authenticateConvex = (client: ConvexReactClient) => {
  client.setAuth(hexclaveClientApp.getConvexClientAuth({}));
};

export default function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (convexClient) authenticateConvex(convexClient);
  }, []);

  if (!convexClient) return <>{children}</>;

  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
}

export function useReauthenticateConvex() {
  const client = useConvex();
  return useCallback(() => authenticateConvex(client), [client]);
}
