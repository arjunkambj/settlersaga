import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { AppProviders } from "@/components/app/app-providers";
import { hexclaveServerApp } from "@/hexclave/server";

const SESSION_COOKIE = /(hexclave|stack)-refresh/;

export default async function PlayLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const signedOut = !cookieStore.getAll().some(({ name }) => SESSION_COOKIE.test(name));

  return (
    <AppProviders
      configured={Boolean(hexclaveServerApp && process.env.NEXT_PUBLIC_CONVEX_URL)}
      signedOut={signedOut}
    >
      {children}
    </AppProviders>
  );
}
