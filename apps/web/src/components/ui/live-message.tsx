import { cn } from "@/lib/utils";

interface LiveMessageProps {
  className?: string;
  message: string;
}

export function LiveMessage({ className, message }: LiveMessageProps) {
  return (
    <p
      aria-live="polite"
      className={cn(
        "rounded-xl bg-destructive/25 px-3 py-1.5 text-center text-sm font-semibold text-balance text-foreground empty:sr-only",
        className,
      )}
    >
      {message}
    </p>
  );
}
