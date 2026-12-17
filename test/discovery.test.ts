import { describe, expect, it } from "vitest";
import { resolveEntities } from "../src/discovery";
import type { NukiRingCardConfig } from "../src/types";
import { builtinHass, merge, openerHass, setStates, smartLockHass } from "./fixtures";

const config = (entity: string, extra: Partial<NukiRingCardConfig> = {}): NukiRingCardConfig => ({
  type: "custom:nuki-ring-card",
  entity,
  ...extra,
});

describe("discovery (spec 4)", () => {
  const all = () => merge(smartLockHass(), openerHass(), builtinHass());

  it("finds the Smart Lock's siblings from the lock alone", () => {
    expect(resolveEntities(all(), config("lock.wohnung"))).toEqual({
      lock: "lock.wohnung",
      state: "sensor.nuki_wohnung_state",
      door: "sensor.nuki_wohnung_door_state",
      continuous: undefined,
      deviceType: "smartlock",
      discovered: ["state", "door"],
    });
  });

  it("finds the Opener's siblings and its type", () => {
    expect(resolveEntities(all(), config("lock.haustur"))).toEqual({
      lock: "lock.haustur",
      state: "sensor.nuki_haustur_state",
      door: undefined,
      continuous: "switch.nuki_haustur_continuous_mode",
      deviceType: "opener",
      discovered: ["state", "continuous"],
    });
  });

  it("never picks door_open, locked or door_security_state", () => {
    const found = resolveEntities(all(), config("lock.wohnung"));
    const picked = [found.state, found.door, found.continuous];
    expect(picked).not.toContain("binary_sensor.nuki_wohnung_door_open");
    expect(picked).not.toContain("binary_sensor.nuki_wohnung_locked");
    expect(picked).not.toContain("sensor.nuki_wohnung_door_security_state");
  });

  it("does not discover for the built-in integration", () => {
    expect(resolveEntities(all(), config("lock.keller"))).toEqual({
      lock: "lock.keller",
      state: undefined,
      door: undefined,
      continuous: undefined,
      deviceType: "smartlock",
      discovered: [],
    });
  });

  it("copes with a lock that is in no registry", () => {
    const found = resolveEntities(all(), config("lock.gone"));
    expect(found).toMatchObject({ lock: "lock.gone", deviceType: "smartlock", discovered: [] });
  });

  it("lets the config override what it finds", () => {
    const found = resolveEntities(
      all(),
      config("lock.wohnung", { door_entity: "binary_sensor.front_door" }),
    );
    expect(found.door).toBe("binary_sensor.front_door");
    expect(found.state).toBe("sensor.nuki_wohnung_state");
    expect(found.discovered).toEqual(["state"]);
  });

  it("lets the config set the device type", () => {
    expect(
      resolveEntities(all(), config("lock.wohnung", { device_type: "opener" })).deviceType,
    ).toBe("opener");
    expect(
      resolveEntities(all(), config("lock.haustur", { device_type: "smartlock" })).deviceType,
    ).toBe("smartlock");
    expect(resolveEntities(all(), config("lock.haustur", { device_type: "auto" })).deviceType).toBe(
      "opener",
    );
  });

  it("takes a configured continuous mode switch as a sign of an Opener", () => {
    const found = resolveEntities(
      all(),
      config("lock.keller", { continuous_mode_entity: "switch.keller_continuous" }),
    );
    expect(found.deviceType).toBe("opener");
  });

  it("finds renamed siblings by their name", () => {
    const hass = smartLockHass();
    const rename = (from: string, to: string) => {
      const state = hass.states[from];
      const entry = hass.entities[from];
      if (!state || !entry) throw new Error(`fixture has no ${from}`);
      hass.states[to] = { ...state, entity_id: to };
      hass.entities[to] = { ...entry, entity_id: to };
      hass.states[from] = undefined;
      hass.entities[from] = undefined;
    };
    rename("sensor.nuki_wohnung_state", "sensor.flat_lock");
    rename("sensor.nuki_wohnung_door_state", "sensor.flat_door");
    rename("sensor.nuki_wohnung_door_security_state", "sensor.flat_security");

    const found = resolveEntities(hass, config("lock.wohnung"));
    expect(found.state).toBe("sensor.flat_lock");
    expect(found.door).toBe("sensor.flat_door");
  });

  it("skips a disabled sibling", () => {
    const hass = smartLockHass();
    setStates(hass, { "sensor.nuki_wohnung_door_state": undefined });
    const found = resolveEntities(hass, config("lock.wohnung"));
    expect(found.door).toBeUndefined();
    expect(found.state).toBe("sensor.nuki_wohnung_state");
  });

  it("stays on the lock's own device", () => {
    // Both devices are nuki_ng; the Smart Lock must not get the Opener's switch.
    const found = resolveEntities(all(), config("lock.wohnung"));
    expect(found.continuous).toBeUndefined();
  });
});
