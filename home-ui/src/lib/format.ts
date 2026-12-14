// Small display helpers shared across the dashboard.

/** "living_room" -> "Living Room" */
export function cap(name: string): string {
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
