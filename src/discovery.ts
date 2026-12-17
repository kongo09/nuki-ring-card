// Which entities the card reads (spec section 4). With only `entity` set, the
// siblings are found on the lock's device, for both Nuki integrations:
//
// - nuki_ng (Marketplace): state sensor, door state sensor, continuous mode
//   switch.
// - nuki (built into Home Assistant): the door sensor, a binary sensor with
//   device class "door". It has no state sensor and no continuous mode switch.
//
// nuki_ng gives the frontend nothing more stable than the entity ID and the
// name (its unique IDs are not visible to cards). Its IDs are
// "<domain>.nuki_<device name>_<what>", so a suffix alone can mislead: for a
// lock called "Front door" the state sensor is sensor.nuki_front_door_state,
// which also ends in "_door_state". So the card first works out the part the
// device's entities share, from entities whose suffix cannot be mistaken, and
// only then falls back to suffixes and names. The lock's own ID is no guide:
// in the reference install the lock is lock.wohnung, its sensors
// sensor.nuki_wohnung_*.

import type { DeviceType, HomeAssistant, NukiRingCardConfig } from "./types";

export const NUKI_NG = "nuki_ng";
/** Home Assistant's built-in integration. */
export const NUKI_CORE = "nuki";

export type Integration = typeof NUKI_NG | typeof NUKI_CORE;

export type Role = "state" | "door" | "continuous";

export interface CardEntities {
  lock: string;
  state?: string;
  door?: string;
  continuous?: string;
  deviceType: DeviceType;
  /** The Nuki integration the lock comes from, if it is one of the two. */
  integration?: Integration;
  /** The roles that were found on the device, not given in the config. */
  discovered: Role[];
}

type RegistryView = Pick<HomeAssistant, "states" | "entities" | "devices">;

interface Rule {
  /** null: a known entity that must not be taken for another role. */
  role: Role | null;
  domain: string;
  suffix: string;
  name: string;
}

// Order matters: "_door_security_state" and "_door_state" also end in "_state".
// The binary sensors "..._door_open" and "..._locked" match no rule: door_open
// is on for every door problem (spec section 2.2).
const RULES: Rule[] = [
  { role: null, domain: "sensor", suffix: "_door_security_state", name: "door security state" },
  { role: "door", domain: "sensor", suffix: "_door_state", name: "door state" },
  { role: "state", domain: "sensor", suffix: "_state", name: "state" },
  { role: "continuous", domain: "switch", suffix: "_continuous_mode", name: "continuous mode" },
];

// nuki_ng entities whose ID suffix cannot be part of a device name by accident
// and cannot be taken for another entity's. They give the shared ID prefix.
const ANCHORS: { domain: string; suffix: string }[] = [
  { domain: "sensor", suffix: "_door_security_state" },
  { domain: "sensor", suffix: "_firmware_version" },
  { domain: "sensor", suffix: "_rssi" },
  { domain: "binary_sensor", suffix: "_battery_critical" },
  { domain: "binary_sensor", suffix: "_locked" },
  { domain: "switch", suffix: "_continuous_mode" },
];
const EXACT: { role: Role; domain: string; suffix: string }[] = [
  { role: "state", domain: "sensor", suffix: "_state" },
  { role: "door", domain: "sensor", suffix: "_door_state" },
  { role: "continuous", domain: "switch", suffix: "_continuous_mode" },
];

/** The object ID prefixes the device's entities share, e.g. "nuki_front_door". */
function prefixesOf(entityIds: string[]): Set<string> {
  const prefixes = new Set<string>();
  for (const entityId of entityIds) {
    const [domain = "", objectId = ""] = entityId.split(".", 2);
    for (const anchor of ANCHORS) {
      if (domain === anchor.domain && objectId.endsWith(anchor.suffix)) {
        prefixes.add(objectId.slice(0, -anchor.suffix.length));
      }
    }
  }
  return prefixes;
}

/** nuki_ng siblings by their exact IDs, where the shared prefix is known. */
function classifyByPrefix(entityIds: string[]): Partial<Record<Role, string>> {
  const found: Partial<Record<Role, string>> = {};
  const ids = new Set(entityIds);
  for (const prefix of prefixesOf(entityIds)) {
    for (const { role, domain, suffix } of EXACT) {
      const entityId = `${domain}.${prefix}${suffix}`;
      if (ids.has(entityId)) found[role] ??= entityId;
    }
  }
  // No anchor, e.g. most entities disabled: "x_state" next to "x_door_state"
  // still tells the two apart.
  for (const entityId of entityIds) {
    if (!entityId.startsWith("sensor.") || !entityId.endsWith("_door_state")) continue;
    const state = `${entityId.slice(0, -"_door_state".length)}_state`;
    if (ids.has(state)) {
      found.state ??= state;
      found.door ??= entityId;
    }
  }
  return found;
}

function classify(entityId: string, name: string | undefined): Role | null {
  const [domain = "", objectId = ""] = entityId.split(".", 2);
  const rules = RULES.filter((rule) => rule.domain === domain);
  const byId = rules.find((rule) => objectId.endsWith(rule.suffix));
  if (byId) return byId.role;
  const lowerName = name?.trim().toLowerCase();
  if (lowerName === undefined) return null;
  const byName = rules.find(
    (rule) => lowerName === rule.name || lowerName.endsWith(` ${rule.name}`),
  );
  return byName ? byName.role : null;
}

/** The built-in integration: only the door sensor is of use to the card. */
function classifyCore(entityId: string, deviceClass: unknown): Role | null {
  return entityId.startsWith("binary_sensor.") && deviceClass === "door" ? "door" : null;
}

function integrationOf(hass: RegistryView, lock: string): Integration | undefined {
  const platform = hass.entities[lock]?.platform;
  return platform === NUKI_NG || platform === NUKI_CORE ? platform : undefined;
}

function discoverSiblings(hass: RegistryView, lock: string): Partial<Record<Role, string>> {
  const entry = hass.entities[lock];
  const integration = integrationOf(hass, lock);
  if (!entry?.device_id || integration === undefined) return {};

  // No state object: the entity is disabled, so there is nothing to read.
  const siblings = Object.values(hass.entities)
    .filter((e) => e !== undefined)
    .filter((e) => e.device_id === entry.device_id && e.platform === integration)
    .map((e) => e.entity_id)
    .filter((entityId) => hass.states[entityId] !== undefined)
    .sort();
  const found: Partial<Record<Role, string>> =
    integration === NUKI_NG ? classifyByPrefix(siblings) : {};
  const taken = new Set(Object.values(found));
  for (const entityId of siblings) {
    if (taken.has(entityId)) continue;
    const stateObj = hass.states[entityId];
    if (!stateObj) continue;
    const name = stateObj.attributes.friendly_name ?? hass.entities[entityId]?.name ?? undefined;
    const role =
      integration === NUKI_NG
        ? classify(entityId, name)
        : classifyCore(entityId, stateObj.attributes.device_class);
    if (role) found[role] ??= entityId;
  }
  return found;
}

export function resolveEntities(hass: RegistryView, config: NukiRingCardConfig): CardEntities {
  const found = discoverSiblings(hass, config.entity);
  const discovered: Role[] = [];
  const pick = (role: Role, configured: string | undefined): string | undefined => {
    if (configured) return configured;
    if (found[role]) discovered.push(role);
    return found[role];
  };
  const state = pick("state", config.state_entity);
  const door = pick("door", config.door_entity);
  const continuous = pick("continuous", config.continuous_mode_entity);

  let deviceType: DeviceType;
  if (config.device_type === "smartlock" || config.device_type === "opener") {
    deviceType = config.device_type;
  } else {
    const deviceId = hass.entities[config.entity]?.device_id;
    const model = (deviceId ? hass.devices[deviceId]?.model : undefined) ?? "";
    deviceType = /opener/i.test(model) || continuous !== undefined ? "opener" : "smartlock";
  }

  return {
    lock: config.entity,
    state,
    door,
    continuous,
    deviceType,
    integration: integrationOf(hass, config.entity),
    discovered,
  };
}
