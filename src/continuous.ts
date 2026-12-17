// Continuous mode with Home Assistant's built-in nuki integration.
//
// That integration has an action to switch continuous mode on and off, but
// nothing to read it from: the Opener's lock entity says "unlocked" for Ring
// to Open and for continuous mode alike. So the card remembers that it
// switched continuous mode on itself, and shows "Continuous mode" until the
// Opener is back to online. The memory lasts as long as the page: after a
// reload, or when continuous mode was started elsewhere, the card shows
// "Ring to Open". Pure: the card passes the time in.

export interface ContinuousHint {
  /** Milliseconds, same clock as the `now` passed to nextHint. */
  startedAt: number;
  /** The lock entity has been "unlocked" since the action was sent. */
  seenUnlocked: boolean;
}

/** How long the Opener may take to report "unlocked" after the action. */
export const HINT_GRACE_MS = 30_000;

export function startHint(now: number): ContinuousHint {
  return { startedAt: now, seenUnlocked: false };
}

/** The hint after a state update; undefined once it no longer holds. */
export function nextHint(
  hint: ContinuousHint,
  lock: string | undefined,
  now: number,
): ContinuousHint | undefined {
  const late = now - hint.startedAt > HINT_GRACE_MS;
  if (lock === "unlocked") {
    if (hint.seenUnlocked) return hint;
    // Unlocked long after the action: something else did that, e.g. Ring to Open.
    return late ? undefined : { ...hint, seenUnlocked: true };
  }
  if (lock === "locked") {
    // Back to online, or the action never took effect.
    return hint.seenUnlocked || late ? undefined : hint;
  }
  // Unavailable for a moment: keep what is known.
  return hint;
}
