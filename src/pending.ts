// Transition flash without a helper (spec section 3.3). The card remembers the
// state before its own action and flashes until the lock has visibly moved on.
// Pure: the card owns the timer and passes the time in.

import type { PendingAction } from "./resolve";

export const DEFAULT_PENDING_TIMEOUT_S = 30;

export interface Pending {
  /** Lock entity state when the action was sent. */
  fromLock: string;
  /** Nuki state sensor value when the action was sent, if there is a sensor. */
  fromNuki?: string;
  /** Milliseconds, same clock as the `now` passed to isPendingDone. */
  startedAt: number;
  /** What was asked of the lock, when it is one of the three lock actions. */
  action?: PendingAction;
  /**
   * State of the Opener's continuous mode switch when the card switched it.
   * Set only for that action: the flash then also ends when the switch moves.
   */
  fromContinuous?: string;
}

const TRANSITIONAL_LOCK = new Set(["locking", "unlocking", "opening"]);
const TRANSITIONAL_NUKI = new Set(["locking", "unlocking", "unlatching", "opening"]);
const NO_STATE = new Set(["unavailable", "unknown", ""]);

const clean = (state: string | undefined): string => state?.trim().toLowerCase() ?? "";

export function startPending(
  lock: string,
  nuki: string | undefined,
  now: number,
  action?: PendingAction,
  continuous?: string,
): Pending {
  return {
    action,
    fromContinuous: continuous === undefined ? undefined : clean(continuous),
    fromLock: clean(lock),
    fromNuki: nuki === undefined ? undefined : clean(nuki),
    startedAt: now,
  };
}

/**
 * True when the flash should stop:
 * - the lock entity left its pre-action state for a settled one. "locking"
 *   and "unlocking" keep it going. The reference Smart Lock never reports
 *   "unlocking", so the first sign of an unlock is "unlocked" itself;
 * - or the Nuki state sensor did the same. This catches an unlatch from
 *   "unlocked", where the lock entity never changes;
 * - or the continuous mode switch moved, when the action was on that switch.
 *   From Ring to Open to continuous mode, nothing else changes;
 * - or the timeout passed.
 */
export function isPendingDone(
  pending: Pending,
  lock: string | undefined,
  nuki: string | undefined,
  now: number,
  timeoutS: number = DEFAULT_PENDING_TIMEOUT_S,
  continuous?: string,
): boolean {
  if (now - pending.startedAt >= timeoutS * 1000) return true;

  const lockNow = clean(lock);
  if (lockNow !== pending.fromLock && !TRANSITIONAL_LOCK.has(lockNow)) return true;

  if (pending.fromNuki !== undefined && nuki !== undefined) {
    const nukiNow = clean(nuki);
    if (nukiNow !== pending.fromNuki && !TRANSITIONAL_NUKI.has(nukiNow) && !NO_STATE.has(nukiNow)) {
      return true;
    }
  }

  if (pending.fromContinuous !== undefined && continuous !== undefined) {
    const continuousNow = clean(continuous);
    if (continuousNow !== pending.fromContinuous && !NO_STATE.has(continuousNow)) return true;
  }
  return false;
}

/** Milliseconds until the timeout ends the flash; for the card's timer. */
export function pendingRemainingMs(
  pending: Pending,
  now: number,
  timeoutS: number = DEFAULT_PENDING_TIMEOUT_S,
): number {
  return Math.max(0, pending.startedAt + timeoutS * 1000 - now);
}
