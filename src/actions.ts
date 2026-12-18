// What a tap, a double tap and a hold do (spec section 3.4). Pure: the card
// decides here, and acts in nuki-ring-card.ts.

import { NUKI_NG, type Integration } from "./discovery";
import type { PendingAction } from "./resolve";
import type { ActionConfig, DeviceType, NukiRingCardConfig } from "./types";

export type Gesture = "tap" | "double_tap" | "hold";

const NONE: ActionConfig = { action: "none" };

/** The built-in nuki integration's action for the Opener's continuous mode. */
export const CONTINUOUS_ACTION = "nuki.set_continuous_mode";

// Unlatch (Smart Lock) or buzz (Opener). No confirmation unless the config
// asks for one: a hold is deliberate enough.
const OPEN: ActionConfig = { action: "perform-action", perform_action: "lock.open" };

/**
 * The default for a gesture.
 *
 * Smart Lock: tap locks or unlocks, hold unlatches, double tap does nothing.
 * Opener: tap switches Ring to Open on, and from Ring to Open or continuous
 * mode back to online; double tap switches continuous mode on; hold buzzes.
 *
 * Continuous mode is a switch with nuki_ng and an action on the lock with the
 * built-in nuki integration; with neither, double tap does nothing.
 */
function defaultAction(
  deviceType: DeviceType,
  gesture: Gesture,
  continuousEntity: string | undefined,
  coreLock: string | undefined,
): ActionConfig {
  if (gesture === "tap") return { action: "toggle" };
  if (gesture === "hold") return OPEN;
  if (deviceType === "opener" && continuousEntity !== undefined) {
    return {
      action: "perform-action",
      perform_action: "switch.turn_on",
      target: { entity_id: continuousEntity },
    };
  }
  if (deviceType === "opener" && coreLock !== undefined) {
    return {
      action: "perform-action",
      perform_action: CONTINUOUS_ACTION,
      data: { enable: true },
      target: { entity_id: coreLock },
    };
  }
  return NONE;
}

/** The action for a gesture: the one from the config, or the default. */
export function actionFor(
  config: NukiRingCardConfig,
  deviceType: DeviceType,
  gesture: Gesture,
  continuousEntity?: string,
  /** The lock, when it comes from the built-in nuki integration. */
  coreLock?: string,
): ActionConfig {
  return (
    config[`${gesture}_action`] ?? defaultAction(deviceType, gesture, continuousEntity, coreLock)
  );
}

export function hasAction(action: ActionConfig): boolean {
  return action.action !== "none";
}

const LOCK_SERVICES: Record<string, PendingAction> = {
  "lock.lock": "lock",
  "lock.unlock": "unlock",
  "lock.open": "open",
};

/**
 * The lock action this config asks of the card's own lock: "toggle", one of
 * the three lock services, or undefined for anything else (more-info,
 * navigate, an action on another entity), which Home Assistant handles.
 */
export function lockActionOf(
  action: ActionConfig,
  lock: string,
): PendingAction | "toggle" | undefined {
  if (action.action === "toggle") return "toggle";
  if (action.action !== "perform-action" && action.action !== "call-service") return undefined;
  const service = LOCK_SERVICES[action.perform_action ?? action.service ?? ""];
  if (!service) return undefined;

  const data = action.data ?? action.service_data;
  const target = action.target?.entity_id ?? data?.entity_id;
  // No target: it means this card's lock.
  if (target === undefined) return service;
  const targets = Array.isArray(target) ? target : [target];
  return targets.length === 1 && targets[0] === lock ? service : undefined;
}

/** Whether the action switches continuous mode on for this lock (built-in nuki). */
export function startsContinuous(action: ActionConfig, lock: string): boolean {
  if (action.action !== "perform-action" && action.action !== "call-service") return false;
  if ((action.perform_action ?? action.service) !== CONTINUOUS_ACTION) return false;
  const data = action.data ?? action.service_data;
  if (data?.enable !== true) return false;
  const target = action.target?.entity_id ?? data.entity_id;
  if (target === undefined) return true;
  const targets = Array.isArray(target) ? target : [target];
  return targets.includes(lock);
}

const SWITCH_SERVICES: Record<string, "on" | "off"> = {
  "switch.turn_on": "on",
  "switch.turn_off": "off",
  "homeassistant.turn_on": "on",
  "homeassistant.turn_off": "off",
};

/**
 * Whether the action switches the continuous mode switch (nuki_ng), and to
 * what. Undefined for anything else, including an action on several entities.
 */
export function switchesContinuous(
  action: ActionConfig,
  continuousEntity: string,
): "on" | "off" | undefined {
  if (action.action !== "perform-action" && action.action !== "call-service") return undefined;
  const to = SWITCH_SERVICES[action.perform_action ?? action.service ?? ""];
  if (!to) return undefined;
  const data = action.data ?? action.service_data;
  const target = action.target?.entity_id ?? data?.entity_id;
  const targets = Array.isArray(target) ? target : [target];
  return targets.length === 1 && targets[0] === continuousEntity ? to : undefined;
}

/** Extra data for the service call, e.g. a code; never the entity. */
export function serviceData(action: ActionConfig): Record<string, unknown> {
  const data: Record<string, unknown> = { ...(action.data ?? action.service_data) };
  delete data.entity_id;
  return data;
}

/** Whether to ask before acting, and with which text if the config gives one. */
export function confirmationFor(
  action: ActionConfig,
  userId: string | undefined,
): { text?: string } | undefined {
  const confirmation = action.confirmation;
  if (!confirmation) return undefined;
  if (confirmation === true) return {};
  if (userId !== undefined && confirmation.exemptions?.some((e) => e.user === userId)) {
    return undefined;
  }
  return { text: confirmation.text };
}

/**
 * Whether the lock will visibly change, so the flash has something to wait
 * for. Locking a locked lock is sent but changes nothing.
 */
export function willChange(action: PendingAction, lockState: string | undefined): boolean {
  if (action === "open") return true;
  return action === "lock" ? lockState !== "locked" : lockState !== "unlocked";
}

/**
 * Whether the answer to the service call is the end of the action. True for
 * an unlatch from "unlocked" with nuki_ng: that integration waits for the
 * Bridge, and the Bridge answers when the lock is done. The states often do
 * not tell: the lock is "unlocked" before and after, and "unlatched" in
 * between does not always reach Home Assistant. The built-in integration
 * tells the Bridge not to wait, so its answer says nothing.
 */
export function endsWithCall(
  action: PendingAction,
  lockState: string | undefined,
  integration: Integration | undefined,
): boolean {
  return action === "open" && lockState === "unlocked" && integration === NUKI_NG;
}
