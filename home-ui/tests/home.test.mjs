import assert from "node:assert/strict";
import { test } from "node:test";

import { doorWords, musicTargets, silentDevices } from "../src/lib/home.ts";

const speaker = (status, group) => ({ status, group, volume: 28, is_muted: false });
// The house's four speakers: three playing as one group, the office apart.
const speakers = {
  living_room: speaker("playing", "living_room"),
  dining_room: speaker("playing", "living_room"),
  kitchen: speaker("playing", "living_room"),
  office: speaker("idle", "office"),
};

// Intent: a music command goes once to every speaker group, so a group skips one song, not three.
test("each group gets one command, at its leader", () => {
  assert.deepEqual(musicTargets(speakers), {
    playing: true,
    leaders: ["living_room", "office"],
    members: ["living_room", "dining_room", "kitchen", "office"],
  });
});

// Intent: the same, when the leader is a speaker the page does not list or cannot reach.
test("a member stands in for a leader that cannot take the command", () => {
  const away = { ...speakers, living_room: speaker("unavailable", "living_room") };

  assert.deepEqual(musicTargets(away).leaders, ["dining_room", "office"]);
});

// Intent: the pause button follows the speakers' real state.
test("with nothing playing, the button offers to play", () => {
  const paused = { kitchen: speaker("paused", "kitchen"), office: speaker("idle", "office") };

  assert.equal(musicTargets(paused).playing, false);
  assert.equal(musicTargets(speakers).playing, true);
});

// Intent: one silent device never hides another; a door or lock with no reading is unavailable.
test("only the devices without a reading are named", () => {
  const home = {
    light: { office: { status: "unavailable" }, kitchen: { status: "on" } },
    speaker: { office: speaker("idle", "office") },
    thermostat: { thermostat: { mode: "heat" } },
    vacuum: { "vacuum.x40_ultra": { status: "docked" } },
    door: { back_door: { state: "closed", lock_status: "unavailable" }, front_door: { state: "closed" } },
  };

  assert.deepEqual(silentDevices(home), [
    { label: "Office light", word: "not answering" },
    { label: "Back Door lock", word: "unavailable" },
  ]);
});

// Intent: the user's ask that an old "locked" reading is never shown as current.
test("a lock reading that is not fresh is worded as the last one read", () => {
  const door = { state: "closed", lock_status: "locked" };

  assert.equal(doorWords(door, true), "Closed, locked");
  assert.equal(doorWords(door, false), "Last read: closed, locked");
  assert.equal(doorWords({ state: "closed", lock_status: "unavailable" }, true), "Closed, lock unavailable");
});
