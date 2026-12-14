import assert from "node:assert/strict";
import { test } from "node:test";

import { computeAlerts } from "../src/lib/alerts.ts";

const backDoor = (lock_status) => ({
  door: { back_door: { state: "closed", lock_status }, front_door: { state: "closed" } },
});

// Intent: a lock Home Assistant cannot read shows as unavailable, never as unlocked.
test("an unavailable lock is named as unavailable, with no unlocked banner", () => {
  const alerts = computeAlerts(backDoor("unavailable"));

  assert.deepEqual(alerts.map((a) => [a.title, a.severity]), [["Back Door lock is unavailable", "info"]]);
});

// Intent: only a missing reading stops the warning; an unlocked door still raises it.
test("an unlocked door still warns and a locked one does not", () => {
  const alerts = computeAlerts(backDoor("unlocked"));

  assert.deepEqual(alerts.map((a) => [a.title, a.severity]), [["Back Door is unlocked", "warn"]]);
  assert.deepEqual(computeAlerts(backDoor("locked")), []);
});
