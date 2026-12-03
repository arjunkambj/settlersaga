import Image from "next/image";

import {
  SETTERSAGA_MARK_ASSET_PATH,
  SETTERSAGA_WORDMARK_ASSET_PATH,
} from "@/constants/game/brand-assets";
import { cn } from "@/lib/utils";

export function BrandWordmark({
  className,
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      alt="SetterSaga"
      className={cn("h-auto w-full object-contain drop-shadow-lg", className)}
      height={311}
      preload={priority}
      sizes="(min-width: 1024px) 416px, 288px"
      src={SETTERSAGA_WORDMARK_ASSET_PATH}
      width={1200}
    />
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      alt="SetterSaga"
      className={cn("aspect-square h-auto object-contain", className)}
      height={512}
      sizes="48px"
      src={SETTERSAGA_MARK_ASSET_PATH}
      width={512}
    />
  );
}
