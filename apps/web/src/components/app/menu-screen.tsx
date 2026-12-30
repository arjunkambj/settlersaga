import type { ReactNode } from "react";

import { BrandWordmark } from "@/components/app/brand-logo";
import { SceneBackdrop } from "@/components/app/scene-backdrop";
import { cn } from "@/lib/utils";

export function MenuScreen({
  actions,
  below,
  children,
  title,
}: {
  actions?: ReactNode;
  below?: ReactNode;
  children?: ReactNode;
  title?: string;
}) {
  return (
    <main
      className="relative flex min-h-dvh flex-col items-center px-4 py-6 sm:px-6"
      id="main-content"
    >
      <SceneBackdrop />
      <div
        className={cn(
          "grid w-full max-w-sm flex-1 justify-items-center gap-4 motion-safe:animate-game-pop sm:max-w-md lg:max-w-lg lg:gap-5",
          below ? "content-center" : "grid-rows-[1fr_auto_1fr]",
        )}
      >
        <BrandWordmark className="w-56 self-end sm:w-72 lg:w-80" priority />
        <section className="game-menu-panel flex w-full flex-col items-center gap-5 px-6 py-6 text-center lg:px-10">
          {title ? <h1 className="game-heading text-[1.75rem] lg:text-[2rem]">{title}</h1> : null}
          {children}
          {actions ? <div className="flex w-full flex-col gap-3">{actions}</div> : null}
        </section>
        {below}
      </div>
    </main>
  );
}

export function MenuScreenText({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-base font-medium text-balance text-ui-text-soft lg:text-lg", className)}>
      {children}
    </p>
  );
}
