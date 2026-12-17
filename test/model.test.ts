// The acceptance criteria of the spec (section 8) that phase 2 covers, run
// from Home Assistant state to resolved view.

import { describe, expect, it } from "vitest";
import { resolveEntities } from "../src/discovery";
import { computeResolved } from "../src/model";
import { isPendingDone, startPending, type Pending } from "../src/pending";
import type { HomeAssistant } from "../src/types";
import {
  builtinDoorHass,
  builtinHass,
  builtinOpenerHass,
  openerHass,
  setStates,
  smartLockHass,
} from "./fixtures";

const view = (hass: HomeAssistant, entity: string, pending?: Pending) =>
  computeResolved(hass, resolveEntities(hass, { type: "custom:nuki-ring-card", entity }), pending);

describe("criterion 1: nuki_ng with only the entity set", () => {
  it("shows locked, unlocked, door open, blocked and unavailable", () => {
    const hass = smartLockHass();
    expect(view(hass, "lock.wohnung")).toMatchObject({ ring: "locked", door: "closed" });

    setStates(hass, { "lock.wohnung": "unlocked", "sensor.nuki_wohnung_state": "unlocked" });
    expect(view(hass, "lock.wohnung")).toMatchObject({ ring: "unlocked", label: "unlocked" });

    setStates(hass, { "sensor.nuki_wohnung_door_state": "door opened" });
    expect(view(hass, "lock.wohnung")).toMatchObject({ ring: "door_open", door: "open" });

    setStates(hass, { "lock.wohnung": "jammed", "sensor.nuki_wohnung_state": "motor blocked" });
    expect(view(hass, "lock.wohnung")).toMatchObject({ ring: "blocked" });

    setStates(hass, { "lock.wohnung": "unavailable" });
    expect(view(hass, "lock.wohnung")).toMatchObject({ ring: "unavailable" });
  });
});

describe("criterion 2: a door sensor with a problem", () => {
  it.each(["door state unknown", "calibrating"])("%s keeps the lock ring and warns", (door) => {
    const hass = smartLockHass();
    // The binary sensor the card must not use is on in this situation.
    setStates(hass, {
      "sensor.nuki_wohnung_door_state": door,
      "binary_sensor.nuki_wohnung_door_open": "on",
    });
    const result = view(hass, "lock.wohnung");
    expect(result.ring).toBe("locked");
    expect(result.doorWarning).toBe(true);
    expect(result.door).not.toBe("open");
  });
});

describe("criterion 3: tapping a locked Smart Lock", () => {
  it("flashes at once and stops when unlocked arrives, with no unlocking in between", () => {
    const hass = smartLockHass();
    const entities = resolveEntities(hass, {
      type: "custom:nuki-ring-card",
      entity: "lock.wohnung",
    });
    const nuki = () => hass.states["sensor.nuki_wohnung_state"]?.state;
    const lock = () => hass.states["lock.wohnung"]?.state;

    const pending = startPending("locked", nuki(), 0, "unlock");
    expect(computeResolved(hass, entities, pending)).toMatchObject({
      ring: "locked",
      label: "unlocking",
      flash: true,
      toggle: undefined,
    });
    expect(isPendingDone(pending, lock(), nuki(), 1500)).toBe(false);

    setStates(hass, { "lock.wohnung": "unlocked", "sensor.nuki_wohnung_state": "unlocked" });
    expect(isPendingDone(pending, lock(), nuki(), 2000)).toBe(true);
    expect(computeResolved(hass, entities)).toMatchObject({
      ring: "unlocked",
      flash: false,
      toggle: "lock",
    });
  });
});

describe("criterion 4: Opener texts", () => {
  it("shows online, ring-to-open, continuous and open", () => {
    const hass = openerHass();
    expect(view(hass, "lock.haustur")).toMatchObject({
      ring: "locked",
      label: "online",
      flash: false,
    });

    setStates(hass, { "lock.haustur": "unlocked", "sensor.nuki_haustur_state": "rto active" });
    expect(view(hass, "lock.haustur")).toMatchObject({ ring: "unlocked", label: "rto_active" });

    setStates(hass, {
      "sensor.nuki_haustur_state": "online",
      "switch.nuki_haustur_continuous_mode": "on",
    });
    expect(view(hass, "lock.haustur")).toMatchObject({ ring: "unlocked", label: "continuous" });

    setStates(hass, { "sensor.nuki_haustur_state": "opening" });
    expect(view(hass, "lock.haustur")).toMatchObject({ ring: "unlocked", label: "open" });
  });
});

describe("criterion 5: built-in nuki, lock entity only", () => {
  it.each([
    ["locked", "locked"],
    ["unlocked", "unlocked"],
    ["unavailable", "unavailable"],
  ])("renders %s without errors", (state, ring) => {
    const hass = builtinHass();
    setStates(hass, { "lock.keller": state });
    const result = view(hass, "lock.keller");
    expect(result.ring).toBe(ring);
    expect(result.door).toBeUndefined();
    expect(result.doorWarning).toBe(false);
  });
});

describe("built-in nuki, within what it reports", () => {
  it("shows the door from the door sensor it finds", () => {
    const hass = builtinDoorHass();
    expect(view(hass, "lock.garten")).toMatchObject({ ring: "locked", door: "closed" });
    setStates(hass, { "binary_sensor.garten": "on" });
    expect(view(hass, "lock.garten")).toMatchObject({
      ring: "door_open",
      label: "locked",
      door: "open",
      doorWarning: false,
    });
  });

  it("warns, and never shows the door open, when the door sensor drops out", () => {
    const hass = builtinDoorHass();
    setStates(hass, { "binary_sensor.garten": "unavailable" });
    expect(view(hass, "lock.garten")).toMatchObject({
      ring: "locked",
      door: "unavailable",
      doorWarning: true,
    });
  });

  it("shows the Opener online and in Ring to Open", () => {
    const hass = builtinOpenerHass();
    expect(view(hass, "lock.hof")).toMatchObject({ ring: "locked", label: "online" });
    setStates(hass, { "lock.hof": "unlocked" });
    expect(view(hass, "lock.hof")).toMatchObject({ ring: "unlocked", label: "rto_active" });
  });

  it("shows continuous mode only when the card remembers starting it", () => {
    const hass = builtinOpenerHass();
    setStates(hass, { "lock.hof": "unlocked" });
    const entities = resolveEntities(hass, { type: "custom:nuki-ring-card", entity: "lock.hof" });
    expect(computeResolved(hass, entities, undefined, true)).toMatchObject({
      ring: "unlocked",
      label: "continuous",
    });
  });

  it("is unavailable for a motor block: the integration reports no more", () => {
    const hass = builtinDoorHass();
    setStates(hass, { "lock.garten": "unavailable" });
    expect(view(hass, "lock.garten")).toMatchObject({ ring: "unavailable", actionable: false });
  });
});
