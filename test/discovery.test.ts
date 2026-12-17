import { describe, expect, it } from "vitest";
import { resolveEntities } from "../src/discovery";
import type { HomeAssistant } from "../src/types";
import type { NukiRingCardConfig } from "../src/types";
import {
  builtinDoorHass,
  builtinHass,
  builtinOpenerHass,
  merge,
  openerHass,
  setStates,
  smartLockHass,
} from "./fixtures";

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
      integration: "nuki_ng",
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
      integration: "nuki_ng",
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

  describe('nuki_ng lock with "door" in its name', () => {
    // nuki_ng builds its IDs from the device name: a lock called "Front door"
    // has the state sensor sensor.nuki_front_door_state, which ends like a
    // door sensor's ID.
    const named = (extra: string[], model = "Nuki Smart Lock"): HomeAssistant => {
      const ids = ["lock.front_door", ...extra];
      const hass: HomeAssistant = { ...smartLockHass(), states: {}, entities: {}, devices: {} };
      hass.devices.dev = { id: "dev", name: "Nuki Front door", model };
      for (const id of ids) {
        hass.entities[id] = { entity_id: id, device_id: "dev", platform: "nuki_ng" };
        hass.states[id] = { entity_id: id, state: "x", attributes: {} };
      }
      return hass;
    };

    it("tells state and door sensor apart by the ID part the device shares", () => {
      const hass = named([
        "sensor.nuki_front_door_state",
        "sensor.nuki_front_door_door_state",
        "sensor.nuki_front_door_door_security_state",
        "binary_sensor.nuki_front_door_battery_critical",
      ]);
      expect(resolveEntities(hass, config("lock.front_door"))).toMatchObject({
        state: "sensor.nuki_front_door_state",
        door: "sensor.nuki_front_door_door_state",
        discovered: ["state", "door"],
      });
    });

    it("takes an Opener's state sensor for the state, not for a door", () => {
      const hass = named(
        [
          "sensor.nuki_front_door_state",
          "sensor.nuki_front_door_rssi",
          "switch.nuki_front_door_continuous_mode",
        ],
        "Nuki Opener",
      );
      expect(resolveEntities(hass, config("lock.front_door"))).toMatchObject({
        state: "sensor.nuki_front_door_state",
        door: undefined,
        continuous: "switch.nuki_front_door_continuous_mode",
        deviceType: "opener",
      });
    });

    it("still tells the pair apart when nothing else is left on the device", () => {
      const hass = named(["sensor.nuki_front_door_state", "sensor.nuki_front_door_door_state"]);
      expect(resolveEntities(hass, config("lock.front_door"))).toMatchObject({
        state: "sensor.nuki_front_door_state",
        door: "sensor.nuki_front_door_door_state",
      });
    });

    it("finds the door sensor alone when the state sensor is disabled", () => {
      const hass = named([
        "sensor.nuki_front_door_door_state",
        "binary_sensor.nuki_front_door_locked",
      ]);
      expect(resolveEntities(hass, config("lock.front_door"))).toMatchObject({
        state: undefined,
        door: "sensor.nuki_front_door_door_state",
      });
    });
  });

  describe("built-in nuki integration", () => {
    const core = () => merge(all(), builtinDoorHass(), builtinOpenerHass());

    it("finds the door sensor by its device class", () => {
      expect(resolveEntities(core(), config("lock.garten"))).toEqual({
        lock: "lock.garten",
        state: undefined,
        door: "binary_sensor.garten",
        continuous: undefined,
        deviceType: "smartlock",
        integration: "nuki",
        discovered: ["door"],
      });
    });

    it("takes no battery sensor for a door sensor", () => {
      expect(resolveEntities(core(), config("lock.keller"))).toEqual({
        lock: "lock.keller",
        state: undefined,
        door: undefined,
        continuous: undefined,
        deviceType: "smartlock",
        integration: "nuki",
        discovered: [],
      });
    });

    it("knows the Opener by its model, without a switch", () => {
      expect(resolveEntities(core(), config("lock.hof"))).toEqual({
        lock: "lock.hof",
        state: undefined,
        door: undefined,
        continuous: undefined,
        deviceType: "opener",
        integration: "nuki",
        discovered: [],
      });
    });

    it("stays on the lock's own device and integration", () => {
      // The door sensor of another lock, and a door sensor from elsewhere
      // that was moved to this device, are not this lock's.
      const hass = core();
      const foreign = hass.entities["binary_sensor.garten"];
      if (!foreign) throw new Error("fixture");
      hass.entities["binary_sensor.garten"] = {
        ...foreign,
        platform: "zha",
        device_id: "dev_keller",
      };
      expect(resolveEntities(hass, config("lock.keller")).door).toBeUndefined();
      expect(resolveEntities(hass, config("lock.garten")).door).toBeUndefined();
    });
  });

  it("names no integration for a lock from elsewhere", () => {
    const hass = builtinHass();
    const entry = hass.entities["lock.keller"];
    if (!entry) throw new Error("fixture");
    hass.entities["lock.keller"] = { ...entry, platform: "template" };
    expect(resolveEntities(hass, config("lock.keller")).integration).toBeUndefined();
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
