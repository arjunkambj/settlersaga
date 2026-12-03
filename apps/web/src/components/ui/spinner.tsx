import refreshIcon from "@iconify-icons/solar/refresh-bold";
import { Icon } from "@iconify/react/offline";

import { cn } from "@/lib/utils";

function Spinner({ className, ...props }: Omit<React.ComponentProps<typeof Icon>, "icon">) {
  return (
    <Icon
      icon={refreshIcon}
      data-slot="spinner"
      className={cn("size-4 motion-safe:animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
