"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AppSessionProvider } from "@/components/app/app-session-context";
import { MenuScreen, MenuScreenText } from "@/components/app/menu-screen";
import { isUiPreviewMode } from "@/components/app/ui-preview-modes";
import { FullPageStatus } from "@/components/ui/full-page-status";

const UiPreview = dynamic(() =>
  import("@/components/app/ui-preview").then((module) => module.UiPreview),
);

export function AppProviders({
  children,
  configured,
  signedOut,
}: {
  children: ReactNode;
  configured: boolean;
  signedOut: boolean;
}) {
  const app = configured ? (
    <AppSessionProvider initiallySignedOut={signedOut}>{children}</AppSessionProvider>
  ) : (
    <SetupRequired />
  );
  if (process.env.NODE_ENV !== "development") return app;

  return (
    <Suspense fallback={<FullPageStatus label="Loading…" />}>
      <DevPreviewSwitch>{app}</DevPreviewSwitch>
    </Suspense>
  );
}

function DevPreviewSwitch({ children }: { children: ReactNode }) {
  const searchParams = useSearchParams();
  const mode = searchParams.get("preview");
  if (!isUiPreviewMode(mode)) return children;
  return <UiPreview mode={mode} seed={searchParams.get("seed")?.trim() || undefined} />;
}

function SetupRequired() {
  return (
    <MenuScreen title="Connect SetterSaga">
      <MenuScreenText>
        This copy of the game isn&apos;t linked to a server yet. Copy{" "}
        <code className="font-mono text-foreground">apps/web/.env.example</code> to{" "}
        <code className="font-mono text-foreground">apps/web/.env.local</code>, fill in your Convex
        and Hexclave settings, then restart the web server.
      </MenuScreenText>
    </MenuScreen>
  );
}
