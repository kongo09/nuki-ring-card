// What a tap, a double tap and a hold do (spec section 3.4). Pure: the card
// decides here, and acts in nuki-ring-card.ts.

import { NUKI_NG, type Integration } from "./discovery";
import type { PendingAction } from "./resolve";
import type {
  ActionConfig,
  DeviceType,
  GestureChoice,
  NameChoice,
  NukiRingCardConfig,
} from "./types";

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

export const GESTURES: readonly Gesture[] = ["tap", "double_tap", "hold"];

// A record, so that a choice added to the type but not here fails the type check.
const CHOICES: Record<GestureChoice, true> = {
  default: true,
  toggle: true,
  lock: true,
  unlock: true,
  open: true,
  continuous: true,
  none: true,
  custom: true,
};

/** What a gesture can be set to from a list, in the order of the list. */
export const GESTURE_CHOICES = Object.keys(CHOICES) as GestureChoice[];

export const isGestureChoice = (value: unknown): value is GestureChoice =>
  typeof value === "string" && Object.hasOwn(CHOICES, value);

/**
 * The action for a gesture.
 *
 * The choice from the list decides: one of the lock's own actions, the card's
 * default, or the action written in `<gesture>_action` ("custom"). Without a
 * choice it is that action if there is one, else the default; this is how the
 * card worked before it had the list.
 *
 * `<gesture>_confirmation` adds a confirmation, unless the action says itself
 * whether it wants one.
 */
export function actionFor(
  config: NukiRingCardConfig,
  deviceType: DeviceType,
  gesture: Gesture,
  continuousEntity?: string,
  /** The lock, when it comes from the built-in nuki integration. */
  coreLock?: string,
): ActionConfig {
  const fallback = (of: Gesture) => defaultAction(deviceType, of, continuousEntity, coreLock);
  const custom = config[`${gesture}_action`] ?? fallback(gesture);
  const byChoice: Record<GestureChoice, ActionConfig> = {
    default: fallback(gesture),
    toggle: fallback("tap"),
    lock: { action: "perform-action", perform_action: "lock.lock" },
    unlock: { action: "perform-action", perform_action: "lock.unlock" },
    open: OPEN,
    continuous: fallback("double_tap"),
    none: NONE,
    custom,
  };
  const action = byChoice[config[gesture] ?? "custom"];
  const ask = config[`${gesture}_confirmation`] === true && action.confirmation === undefined;
  return ask && hasAction(action) ? { ...action, confirmation: true } : action;
}

const MORE_INFO: ActionConfig = { action: "more-info" };

const NAME_CHOICE_SET: Record<NameChoice, true> = {
  "more-info": true,
  ring: true,
  none: true,
  custom: true,
};

/** What a tap on the name can be set to from a list, in the order of the list. */
export const NAME_CHOICES = Object.keys(NAME_CHOICE_SET) as NameChoice[];

export const isNameChoice = (value: unknown): value is NameChoice =>
  typeof value === "string" && Object.hasOwn(NAME_CHOICE_SET, value);

/**
 * The action for a tap on the name and the door line under the ring: the
 * lock's details, unless the config says otherwise. Undefined when they
 * belong to the ring and take its three gestures.
 */
export function nameActionFor(config: NukiRingCardConfig): ActionConfig | undefined {
  const byChoice: Record<NameChoice, ActionConfig | undefined> = {
    "more-info": MORE_INFO,
    ring: undefined,
    none: NONE,
    custom: config.name_tap_action ?? MORE_INFO,
  };
  return byChoice[config.name_tap ?? "custom"];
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
