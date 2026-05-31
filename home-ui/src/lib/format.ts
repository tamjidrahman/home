// Small display helpers shared across the dashboard.

/** "living_room" -> "Living Room" */
export function cap(name: string): string {
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Resolve a human room/area label for a device, preferring API area metadata. */
export function areaLabel(
  areas: Record<string, string> | undefined,
  name: string
): string {
  return (areas && areas[name]) || cap(name);
}
