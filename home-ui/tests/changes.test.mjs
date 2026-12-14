import assert from "node:assert/strict";
import { test } from "node:test";

import { HOLD_MS, hold, settle, withChanges } from "../src/lib/changes.ts";

const home = (status) => ({
  light: { office: { status, brightness: status === "on" ? 179 : null } },
  speaker: {}, thermostat: {}, vacuum: {}, door: {},
});
const tap = { id: 1, kind: "light", name: "office", set: { status: "on" } };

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

// Intent: a tap changes the control at once, so a quick later press speaks for the
// same setting, whichever control made the earlier one.
test("a later press replaces an earlier one", () => {
  const press = (id, kind, name, set) => ({ id, kind, name, set, doneAt: 5000 });
  const view = (reading, ...presses) => {
    const held = presses.reduce((all, p) => hold(all, [p]), []);
    return withChanges(reading, settle(held, reading, 6000));
  };
  const rooms = {
    light: { office: { status: "off", brightness: null }, kitchen: { status: "off", brightness: null } },
    speaker: { office: { volume: 25, is_muted: false } },
    thermostat: { thermostat: { target_temperature: 73 } },
    vacuum: {}, door: {},
  };
  const warmer = [71, 72, 73].map((t, i) => press(i, "thermostat", "thermostat", { target_temperature: t }));

  assert.equal(view(rooms, ...warmer).thermostat.thermostat.target_temperature, 73, "plus three times");
  const onOff = [press(1, "light", "office", { status: "on" }), press(2, "light", "office", { status: "off" })];
  assert.equal(view(rooms, ...onOff).light.office.status, "off", "on, then off");

  // Turn all off, then one tile back on before the next reading.
  const all = ["office", "kitchen"].map((n) => press(1, "light", n, { status: "off" }));
  const again = withChanges(rooms, hold(all, [press(2, "light", "office", { status: "on" })]));
  assert.deepEqual([again.light.office.status, again.light.kitchen.status], ["on", "off"]);

  const dimmed = press(1, "light", "office", { status: "on", brightness: 178 });
  const off = press(2, "light", "office", { status: "off" });
  assert.equal(withChanges(rooms, hold([dimmed], [off])).light.office.brightness, null, "off takes the level with it");

  const muted = hold([press(1, "speaker", "office", { volume: 40, is_muted: false })], [press(2, "speaker", "office", { is_muted: true })]);
  assert.deepEqual(withChanges(rooms, muted).speaker.office, { volume: 40, is_muted: true }, "mute keeps the new volume");
});
