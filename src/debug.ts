// The `debug` option: a block of text on the card to copy into a bug report.
// It holds entity IDs and states, never tokens, addresses or user names.

import type { CardEntities, Role } from "./discovery";
import type { Pending } from "./pending";
import type { Resolved } from "./resolve";
import type { HomeAssistant, NukiRingCardConfig } from "./types";

const ROLES: { role: Role; key: "state_entity" | "door_entity" | "continuous_mode_entity" }[] = [
  { role: "state", key: "state_entity" },
  { role: "door", key: "door_entity" },
  { role: "continuous", key: "continuous_mode_entity" },
];

export function debugText(
  version: string,
  hass: HomeAssistant,
  config: NukiRingCardConfig,
  entities: CardEntities,
  view: Resolved,
  pending: Pending | undefined,
  continuousRemembered: boolean,
): string {
  const stateOf = (id: string) => hass.states[id]?.state ?? "(no state)";
  const entry = hass.entities[entities.lock];
  const device = entry?.device_id ? hass.devices[entry.device_id] : undefined;

  const lines = [
    `nuki-ring-card ${version}`,
    `Home Assistant ${hass.config?.version ?? "?"}, language ${hass.language ?? "?"}`,
    `entity: ${entities.lock} = ${stateOf(entities.lock)}`,
    `integration: ${entry?.platform ?? "?"}, model: ${device?.model ?? "?"}`,
    `device_type: ${entities.deviceType} (config: ${config.device_type ?? "auto"})`,
  ];
  for (const { role, key } of ROLES) {
    const id = entities[role];
    if (id === undefined) {
      lines.push(`${key}: none`);
    } else {
      const source = entities.discovered.includes(role) ? "found" : "config";
      lines.push(`${key}: ${id} = ${stateOf(id)} (${source})`);
    }
  }
  lines.push(
    `ring: ${view.ring}, label: ${view.label}, flash: ${String(view.flash)}`,
    `door: ${view.door ?? "none"}, warning: ${String(view.doorWarning)}`,
    `actionable: ${String(view.actionable)}, toggle: ${view.toggle ?? "none"}`,
    `pending: ${pending ? `${pending.action ?? "?"} from ${pending.fromLock}` : "none"}`,
    `continuous mode remembered by the card: ${continuousRemembered ? "yes" : "no"}`,
  );
  return lines.join("\n");
}
