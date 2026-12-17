// Glue between Home Assistant's state and the pure resolver.

import type { CardEntities } from "./discovery";
import type { Pending } from "./pending";
import { resolve, type Resolved } from "./resolve";
import type { HomeAssistant } from "./types";

export function computeResolved(
  hass: Pick<HomeAssistant, "states">,
  entities: CardEntities,
  pending?: Pending,
  /** The card switched continuous mode on itself (see continuous.ts). */
  continuousRemembered = false,
): Resolved {
  const stateOf = (entityId: string | undefined): string | undefined =>
    entityId === undefined ? undefined : hass.states[entityId]?.state;

  return resolve({
    deviceType: entities.deviceType,
    lock: stateOf(entities.lock),
    nuki: stateOf(entities.state),
    door:
      entities.door === undefined
        ? undefined
        : {
            state: stateOf(entities.door),
            binary: entities.door.startsWith("binary_sensor."),
          },
    continuous: continuousRemembered ? "on" : stateOf(entities.continuous),
    pendingFrom: pending?.fromLock,
    pendingAction: pending?.action,
  });
}
