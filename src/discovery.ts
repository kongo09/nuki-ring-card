// Which entities the card reads (spec section 4). With only `entity` set, the
// siblings are found on the lock's device, for both Nuki integrations:
//
// - nuki_ng (Marketplace): state sensor, door state sensor, continuous mode
//   switch.
// - nuki (built into Home Assistant): the door sensor, a binary sensor with
//   device class "door". It has no state sensor and no continuous mode switch.
//
// nuki_ng gives the frontend nothing more stable than the entity ID and the
// name (its unique IDs are not visible to cards), so siblings are matched by
// ID suffix first and by name second. The lock's own ID is no guide: in the
// reference install the lock is lock.wohnung, its sensors sensor.nuki_wohnung_*.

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

  const found: Partial<Record<Role, string>> = {};
  const siblings = Object.values(hass.entities)
    .filter((e) => e !== undefined)
    .filter((e) => e.device_id === entry.device_id && e.platform === integration)
    .map((e) => e.entity_id)
    .sort();
  for (const entityId of siblings) {
    const stateObj = hass.states[entityId];
    // No state object: the entity is disabled, so there is nothing to read.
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
