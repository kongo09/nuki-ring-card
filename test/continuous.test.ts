import { describe, expect, it } from "vitest";
import { HINT_GRACE_MS, nextHint, startHint } from "../src/continuous";

describe("continuous mode remembered by the card (built-in nuki)", () => {
  const T0 = 1_000_000;

  it("holds while the Opener has not answered yet", () => {
    const hint = startHint(T0);
    expect(hint).toEqual({ startedAt: T0, seenUnlocked: false });
    expect(nextHint(hint, "locked", T0 + 1000)).toBe(hint);
  });

  it("holds once the Opener is unlocked, for as long as it stays so", () => {
    const seen = nextHint(startHint(T0), "unlocked", T0 + 2000);
    expect(seen).toEqual({ startedAt: T0, seenUnlocked: true });
    if (!seen) throw new Error("hint lost");
    expect(nextHint(seen, "unlocked", T0 + 10 * HINT_GRACE_MS)).toBe(seen);
  });

  it("ends when the Opener is back to online", () => {
    const seen = { startedAt: T0, seenUnlocked: true };
    expect(nextHint(seen, "locked", T0 + 5000)).toBeUndefined();
  });

  it("ends when the action never took effect", () => {
    expect(nextHint(startHint(T0), "locked", T0 + HINT_GRACE_MS + 1)).toBeUndefined();
  });

  it("does not claim an unlock that comes long after the action", () => {
    expect(nextHint(startHint(T0), "unlocked", T0 + HINT_GRACE_MS + 1)).toBeUndefined();
  });

  it("survives a moment without a state", () => {
    const hint = startHint(T0);
    expect(nextHint(hint, "unavailable", T0 + HINT_GRACE_MS + 1)).toBe(hint);
    expect(nextHint(hint, undefined, T0 + 1)).toBe(hint);
  });
});
