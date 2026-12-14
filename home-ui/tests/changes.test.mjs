import assert from "node:assert/strict";
import { test } from "node:test";

import { HOLD_MS, settle, withChanges } from "../src/lib/changes.ts";

const home = (status) => ({
  light: { office: { status, brightness: status === "on" ? 179 : null } },
  speaker: {}, thermostat: {}, vacuum: {}, door: {},
});
const tap = { id: 1, control: "light:office", kind: "light", names: ["office"], set: { status: "on" } };

// Intent: a tap changes the control at once, over what was last read.
test("a tap shows before the home has answered", () => {
  assert.equal(withChanges(home("off"), [tap]).light.office.status, "on");
  assert.equal(withChanges(home("off"), []).light.office.status, "off");
});

// Intent: the control does not flicker back while the home catches up.
test("a change is held until a later read agrees", () => {
  const done = { ...tap, doneAt: 5000 };

  assert.deepEqual(settle([tap], home("on"), 9000), [tap], "not yet accepted");
  assert.deepEqual(settle([done], home("on"), 4000), [done], "read asked before it was accepted");
  assert.deepEqual(settle([done], home("off"), 6000), [done], "the light has not reported yet");
  assert.deepEqual(settle([done], home("on"), 6000), []);
  assert.deepEqual(settle([done], home("off"), 5000 + HOLD_MS), [], "the home's word wins in the end");
});

// Intent: a dimmed lamp that rounds the brightness to its own step still agrees.
test("a brightness a step away agrees", () => {
  const dim = { ...tap, set: { status: "on", brightness: 178 }, doneAt: 5000 };

  assert.deepEqual(settle([dim], home("on"), 6000), []);
});
