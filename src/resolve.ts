// State resolution (spec section 3.2): from the raw entity states to what the
// card shows. Pure, no Home Assistant objects, so every row of the spec is a
// unit test.

import type { DeviceType } from "./types";

/** The ring shape. */
export type Ring = "locked" | "unlocked" | "door_open" | "blocked" | "unavailable";

/** The word inside the ring, as a translation key. */
export type Label =
  | "locked"
  | "unlocked"
  | "unlatched"
  | "lock_n_go"
  | "blocked"
  | "unavailable"
  | "online"
  | "rto_active"
  | "continuous"
  | "open"
  | "booting"
  | "locking"
  | "unlocking"
  | "unlatching";

/** What the card asked the lock to do. */
export type PendingAction = "lock" | "unlock" | "open";

/** The door sensor, reduced to what the card tells apart. */
export type DoorState =
  "open" | "closed" | "unknown" | "calibrating" | "uncalibrated" | "removed" | "unavailable";

export interface DoorInput {
  /** State of the door entity; undefined when the entity does not exist. */
  state: string | undefined;
  /** True for a binary_sensor (on = open), false for a Nuki door state sensor. */
  binary: boolean;
}

export interface ResolveInput {
  deviceType: DeviceType;
  /** State of the lock entity; undefined when the entity does not exist. */
  lock: string | undefined;
  /** State of the Nuki state sensor, e.g. "motor blocked". */
  nuki?: string;
  /** Present only when a door entity is configured or discovered. */
  door?: DoorInput;
  /** State of the continuous mode switch (Opener). */
  continuous?: string;
  /** Lock state before an action from the card that has not completed yet. */
  pendingFrom?: string;
  /** The action that is on its way, when the card knows it. */
  pendingAction?: PendingAction;
}

export interface Resolved {
  ring: Ring;
  label: Label;
  /** The ring blinks: an action is on its way. */
  flash: boolean;
  /** Undefined when there is no door sensor to report. */
  door?: DoorState;
  /** The door sensor is neither open nor closed: show its state as a warning. */
  doorWarning: boolean;
  /** False while unavailable, blocked or booting: only more-info works. */
  actionable: boolean;
  /** What a tap does. Undefined when a tap does nothing. */
  toggle?: "lock" | "unlock";
}

const clean = (state: string | undefined): string | undefined => {
  const value = state?.trim().toLowerCase();
  return value === undefined || value === "" ? undefined : value;
};

// The Bridge writes this state in several ways: "lock n go",
// "unlocked (lock 'n' go)".
const isLockNGo = (nuki: string | undefined): boolean =>
  nuki !== undefined && /lock\W*n\W*go/.test(nuki);

/**
 * Reduce a door entity to a DoorState. Only "door opened" is open; a sensor
 * that is unsure must never look like an open door (spec 3.2, rule 8).
 * Returns undefined for a deactivated door sensor: that lock has none.
 */
export function resolveDoor(door: DoorInput): DoorState | undefined {
  const state = clean(door.state);
  if (state === undefined || state === "unavailable") return "unavailable";
  if (door.binary) {
    if (state === "on") return "open";
    if (state === "off") return "closed";
    return "unknown";
  }
  switch (state) {
    case "door opened":
      return "open";
    case "door closed":
      return "closed";
    case "deactivated":
      return undefined;
    case "calibrating":
    case "uncalibrated":
    case "removed":
      return state;
    default:
      // "door state unknown", "unknown", and anything a future firmware adds.
      return "unknown";
  }
}

interface Steady {
  ring: Ring;
  label: Label;
}

/** Ring and label of a settled lock state; undefined for any other state. */
function steady(
  lock: string | undefined,
  deviceType: DeviceType,
  nuki: string | undefined,
  continuous: string | undefined,
): Steady | undefined {
  if (lock === "locked") {
    return { ring: "locked", label: deviceType === "opener" ? "online" : "locked" };
  }
  if (lock !== "unlocked" && lock !== "open" && lock !== "opening") {
    return undefined;
  }
  if (deviceType === "opener") {
    if (lock !== "unlocked" || nuki === "open" || nuki === "opening") {
      return { ring: "unlocked", label: "open" };
    }
    return { ring: "unlocked", label: continuous === "on" ? "continuous" : "rto_active" };
  }
  if (lock !== "unlocked" || nuki === "unlatched" || nuki === "unlatching") {
    return { ring: "unlocked", label: "unlatched" };
  }
  return { ring: "unlocked", label: isLockNGo(nuki) ? "lock_n_go" : "unlocked" };
}

/**
 * The word for a Smart Lock on its way to another state. The Opener has no
 * such words: its ring-to-open switches at once, so it keeps its label.
 */
function transitionLabel(
  deviceType: DeviceType,
  towards: PendingAction | undefined,
): Label | undefined {
  if (deviceType === "opener") return towards === "open" ? "open" : undefined;
  switch (towards) {
    case "lock":
      return "locking";
    case "unlock":
      return "unlocking";
    case "open":
      // Pulling the latch, in the Nuki app's words; the door itself stays shut.
      return "unlatching";
    default:
      return undefined;
  }
}

export function resolve(input: ResolveInput): Resolved {
  const lock = clean(input.lock);
  const nuki = clean(input.nuki);
  const continuous = clean(input.continuous);
  const pendingFrom = clean(input.pendingFrom);
  const door = input.door ? resolveDoor(input.door) : undefined;
  const doorInfo = {
    door,
    doorWarning: door !== undefined && door !== "open" && door !== "closed",
  };
  const inactive = (ring: Ring, label: Label): Resolved => ({
    ring,
    label,
    flash: false,
    actionable: false,
    ...doorInfo,
  });

  // 1. No usable lock state.
  if (lock === undefined || lock === "unavailable" || lock === "unknown") {
    return inactive("unavailable", "unavailable");
  }
  // 2. Motor blocked.
  if (lock === "jammed" || nuki === "motor blocked") {
    return inactive("blocked", "blocked");
  }
  // Opener rule 4, checked before its lock state: the lock entity still says
  // locked while the Opener boots.
  if (input.deviceType === "opener" && nuki === "boot run") {
    return inactive("unavailable", "booting");
  }

  const transitional = lock === "locking" || lock === "unlocking";
  const busy = pendingFrom !== undefined || transitional;
  const toggle = busy
    ? undefined
    : lock === "locked"
      ? "unlock"
      : lock === "unlocked"
        ? "lock"
        : undefined;
  const active = (shown: Steady, flash: boolean): Resolved => ({
    ...shown,
    flash,
    actionable: true,
    toggle,
    ...doorInfo,
  });

  // 3. The door is open, whatever the lock does. As in the Nuki app, the word
  // in the ring stays the lock's state; the line below says "Door open".
  const reported = transitional ? (lock === "locking" ? "lock" : "unlock") : undefined;
  if (door === "open") {
    const from = reported ? (reported === "lock" ? "unlocked" : "locked") : lock;
    const under = steady(from, input.deviceType, nuki, continuous);
    const label = transitionLabel(input.deviceType, reported) ?? under?.label;
    if (label) return active({ ring: "door_open", label }, false);
  }
  // 4. An action from the card is on its way: flash the ring of the state
  // before it, and name the transition ("Unlocking").
  if (pendingFrom !== undefined) {
    const before = steady(pendingFrom, input.deviceType, nuki, continuous);
    if (before) {
      // Without a known action, the direction follows from where it started.
      const towards = input.pendingAction ?? (before.ring === "locked" ? "unlock" : "lock");
      const label = transitionLabel(input.deviceType, towards) ?? before.label;
      return active({ ring: before.ring, label }, true);
    }
  }
  // 5. The lock reports the transition itself: flash where it comes from.
  if (reported) {
    const from = reported === "lock" ? "unlocked" : "locked";
    const before = steady(from, input.deviceType, undefined, continuous);
    if (before) {
      const label = transitionLabel(input.deviceType, reported) ?? before.label;
      return active({ ring: before.ring, label }, true);
    }
  }
  // 6. and 7. Settled.
  const shown = steady(lock, input.deviceType, nuki, continuous);
  if (shown) return active(shown, false);

  // A lock state this card does not know.
  return inactive("unavailable", "unavailable");
}
