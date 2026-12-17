// Home Assistant state as the card sees it, for the three setups the spec
// names. The nuki_ng fixtures copy the registry export of the reference
// install (2026-12-17): entity IDs, names and models are real, IDs invented.

import type {
  DeviceRegistryEntry,
  EntityRegistryDisplayEntry,
  HassEntity,
  HomeAssistant,
} from "../src/types";

interface EntitySpec {
  id: string;
  state: string;
  name: string;
}

function build(
  platform: string,
  device: DeviceRegistryEntry | undefined,
  specs: EntitySpec[],
): HomeAssistant {
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, EntityRegistryDisplayEntry> = {};
  for (const spec of specs) {
    states[spec.id] = {
      entity_id: spec.id,
      state: spec.state,
      attributes: { friendly_name: spec.name },
    };
    entities[spec.id] = { entity_id: spec.id, device_id: device?.id ?? null, platform };
  }
  return {
    states,
    entities,
    devices: device ? { [device.id]: device } : {},
    formatEntityState: (stateObj, state) => state ?? stateObj.state,
    callService: () => Promise.resolve(),
  };
}

/** Merge several installs into one, as on a real system. */
export function merge(...parts: HomeAssistant[]): HomeAssistant {
  return {
    states: Object.assign({}, ...parts.map((p) => p.states)) as HomeAssistant["states"],
    entities: Object.assign({}, ...parts.map((p) => p.entities)) as HomeAssistant["entities"],
    devices: Object.assign({}, ...parts.map((p) => p.devices)) as HomeAssistant["devices"],
    formatEntityState: (stateObj, state) => state ?? stateObj.state,
    callService: () => Promise.resolve(),
  };
}

/** Set the state of entities in place; an entity set to undefined is removed. */
export function setStates(hass: HomeAssistant, changes: Record<string, string | undefined>): void {
  for (const [id, state] of Object.entries(changes)) {
    const current = hass.states[id];
    if (state === undefined) {
      hass.states[id] = undefined;
    } else if (current) {
      hass.states[id] = { ...current, state };
    } else {
      hass.states[id] = { entity_id: id, state, attributes: {} };
    }
  }
}

/** nuki_ng Smart Lock with door sensor: lock.wohnung. */
export function smartLockHass(): HomeAssistant {
  return build(
    "nuki_ng",
    { id: "dev_wohnung", name: "Nuki Wohnung", name_by_user: "Wohnung", model: "Nuki Smart Lock" },
    [
      {
        id: "binary_sensor.nuki_wohnung_battery_charging",
        state: "off",
        name: "Wohnung Battery Charging",
      },
      {
        id: "binary_sensor.nuki_wohnung_battery_critical",
        state: "off",
        name: "Wohnung Battery Critical",
      },
      { id: "binary_sensor.nuki_wohnung_door_open", state: "off", name: "Wohnung Door Open" },
      {
        id: "binary_sensor.nuki_wohnung_keypad_battery_critical",
        state: "off",
        name: "Wohnung Keypad Battery Critical",
      },
      { id: "binary_sensor.nuki_wohnung_locked", state: "off", name: "Wohnung Locked" },
      { id: "lock.wohnung", state: "locked", name: "Wohnung" },
      { id: "sensor.nuki_wohnung_battery", state: "34", name: "Wohnung Battery" },
      {
        id: "sensor.nuki_wohnung_door_security_state",
        state: "Closed & Locked",
        name: "Wohnung Door Security State",
      },
      { id: "sensor.nuki_wohnung_door_state", state: "door closed", name: "Wohnung Door State" },
      {
        id: "sensor.nuki_wohnung_firmware_version",
        state: "2.15.3",
        name: "Wohnung Firmware Version",
      },
      { id: "sensor.nuki_wohnung_rssi", state: "-63", name: "Wohnung RSSI" },
      { id: "sensor.nuki_wohnung_state", state: "locked", name: "Wohnung State" },
    ],
  );
}

/** nuki_ng Opener: lock.haustur. */
export function openerHass(): HomeAssistant {
  return build(
    "nuki_ng",
    { id: "dev_haustur", name: "Nuki Haustür", name_by_user: "Haustür", model: "Nuki Opener" },
    [
      {
        id: "binary_sensor.nuki_haustur_battery_critical",
        state: "off",
        name: "Haustür Battery Critical",
      },
      { id: "binary_sensor.nuki_haustur_locked", state: "off", name: "Haustür Locked" },
      { id: "binary_sensor.nuki_haustur_ring_action", state: "off", name: "Haustür Ring Action" },
      { id: "lock.haustur", state: "locked", name: "Haustür" },
      {
        id: "sensor.nuki_haustur_firmware_version",
        state: "1.12.4",
        name: "Haustür Firmware Version",
      },
      { id: "sensor.nuki_haustur_rssi", state: "-58", name: "Haustür RSSI" },
      { id: "sensor.nuki_haustur_state", state: "online", name: "Haustür State" },
      { id: "switch.nuki_haustur_continuous_mode", state: "off", name: "Haustür Continuous Mode" },
    ],
  );
}

/** Built-in nuki integration: a lock and its door binary sensor, nothing else. */
export function builtinHass(): HomeAssistant {
  return build("nuki", { id: "dev_keller", name: "Keller", model: "Nuki Smart Lock" }, [
    { id: "lock.keller", state: "locked", name: "Keller" },
    { id: "binary_sensor.keller_door", state: "off", name: "Keller Door" },
  ]);
}
