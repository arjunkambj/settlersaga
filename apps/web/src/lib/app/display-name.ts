import { DISPLAY_NAME_MAX_LENGTH } from "@settersaga/backend/convex/model/constants";

export function cleanDisplayName(displayName: string): string {
  return (
    displayName
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, DISPLAY_NAME_MAX_LENGTH)
      .replace(/[\uD800-\uDBFF]$/, "")
      .trimEnd() || "Explorer"
  );
}
