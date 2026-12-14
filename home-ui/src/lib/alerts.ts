import { cap } from "./format.ts";

export type AlertSeverity = "warn" | "info";

export type Alert = {
  id: string;
  severity: AlertSeverity;
  title: string;
};

/**
 * Derive active alerts from the polled device map.
 *
 * `data` is keyed by entity type, e.g. { door: { front_door: {...} } }.
 * Rules:
 *   - any lock with no reading   -> info
 *   - any other lock not locked  -> warn
 *
 * The page shows a banner for "warn" only.
 */
export function computeAlerts(data: Record<string, Record<string, any>>): Alert[] {
  const alerts: Alert[] = [];

  // Door locks — only doors that report a lock_status (have a lock configured).
  for (const [name, d] of Object.entries(data.door ?? {})) {
    const lock = String(d?.lock_status ?? "").toLowerCase();
    if (lock === "unavailable") {
      alerts.push({ id: `${name}:lock-unavailable`, severity: "info", title: `${cap(name)} lock is unavailable` });
    } else if (lock && lock !== "locked") {
      alerts.push({ id: `${name}:unlocked`, severity: "warn", title: `${cap(name)} is unlocked` });
    }
  }

  return alerts;
}
