"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

import { cn } from "@/lib/utils";

function Tooltip({
  align = "center",
  children,
  className,
  label,
  overTrigger = false,
  side = "bottom",
}: {
  align?: "center" | "end" | "start";
  children: ReactElement;
  className?: string;
  label: ReactNode;
  overTrigger?: boolean;
  side?: "bottom" | "left" | "right" | "top";
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger delay={200} render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner
          align={align}
          className={overTrigger ? "pointer-events-none" : undefined}
          side={overTrigger ? "bottom" : side}
          sideOffset={overTrigger ? ({ anchor }) => 4 - anchor.height : 10}
        >
          <TooltipPrimitive.Popup
            className={cn(
              "game-popover z-50 max-w-64 origin-(--transform-origin) rounded-[0.625rem] px-3 py-1.5 text-[0.8125rem] font-semibold duration-100 outline-hidden data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              overTrigger && "pointer-events-none",
              className,
            )}
          >
            {label}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export { Tooltip };
