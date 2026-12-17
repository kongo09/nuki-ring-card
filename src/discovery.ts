// Which entities the card reads (spec section 4). With only `entity` set and
// a lock from nuki_ng, the siblings are found on the lock's device.
//
// nuki_ng gives the frontend nothing more stable than the entity ID and the
// name (its unique IDs are not visible to cards), so siblings are matched by
// ID suffix first and by name second. The lock's own ID is no guide: in the
// reference install the lock is lock.wohnung, its sensors sensor.nuki_wohnung_*.

import type { DeviceType, HomeAssistant, NukiRingCardConfig } from "./types";

export const NUKI_NG = "nuki_ng";

export type Role = "state" | "door" | "continuous";

export interface CardEntities {
  lock: string;
  state?: string;
  door?: string;
  continuous?: string;
  deviceType: DeviceType;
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

function discoverSiblings(hass: RegistryView, lock: string): Partial<Record<Role, string>> {
  const entry = hass.entities[lock];
  if (entry?.platform !== NUKI_NG || !entry.device_id) return {};

  const found: Partial<Record<Role, string>> = {};
  const siblings = Object.values(hass.entities)
    .filter((e) => e !== undefined)
    .filter((e) => e.device_id === entry.device_id && e.platform === NUKI_NG)
    .map((e) => e.entity_id)
    .sort();
  for (const entityId of siblings) {
    const stateObj = hass.states[entityId];
    // No state object: the entity is disabled, so there is nothing to read.
    if (!stateObj) continue;
    const name = stateObj.attributes.friendly_name ?? hass.entities[entityId]?.name ?? undefined;
    const role = classify(entityId, name);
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

  return { lock: config.entity, state, door, continuous, deviceType, discovered };
}
