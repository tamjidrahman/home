import { cap } from "./format.ts";

export type AlertSeverity = "warn" | "info";

export type Alert = {
  id: string;
  severity: AlertSeverity;
  icon: "unlock" | "unavailable" | "battery";
  title: string;
  detail?: string;
  // An optional one-tap remediation, dispatched via invokeCommand(type, command, [name]).
  action?: { label: string; type: string; command: string; name: string };
};

/**
 * Derive active alerts from the polled device map.
 *
 * `data` is keyed by entity type, e.g. { door: { front_door: {...} }, vacuum: {...} }.
 * Rules:
 *   - any lock with no reading   -> info  (bell only)
 *   - any other lock not locked  -> warn  (rendered as a banner + bell)
 *   - any device battery <= 20%  -> info  (bell only)
 *
 * Severity drives presentation: "warn" alerts surface as banners, everything
 * shows in the bell. Extend here as new conditions are needed.
 */
export function computeAlerts(data: Record<string, Record<string, any>>): Alert[] {
  const alerts: Alert[] = [];

  // Door locks — only doors that report a lock_status (have a lock configured).
  for (const [name, d] of Object.entries(data.door ?? {})) {
    const lock = String(d?.lock_status ?? "").toLowerCase();
    if (lock === "unavailable") {
      alerts.push({
        id: `${name}:lock-unavailable`,
        severity: "info",
        icon: "unavailable",
        title: `${cap(name)} lock is unavailable`,
      });
    } else if (lock && lock !== "locked") {
      alerts.push({
        id: `${name}:unlocked`,
        severity: "warn",
        icon: "unlock",
        title: `${cap(name)} is unlocked`,
      });
    }
  }

  // Low battery across every device type that reports one
  for (const devices of Object.values(data)) {
    for (const [name, d] of Object.entries(devices ?? {})) {
      const battery = d?.battery ?? d?.battery_level;
      if (typeof battery === "number" && battery <= 20) {
        alerts.push({
          id: `${name}:battery`,
          severity: "info",
          icon: "battery",
          title: `${cap(name)} battery low`,
          detail: `${battery}% remaining`,
        });
      }
    }
  }

  return alerts;
}
