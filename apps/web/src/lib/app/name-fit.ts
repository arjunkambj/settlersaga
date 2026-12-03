export function nameFit(name: string): "long" | "xlong" | undefined {
  const length = [...name].length;
  if (length >= 19) return "xlong";
  if (length >= 14) return "long";
  return undefined;
}
