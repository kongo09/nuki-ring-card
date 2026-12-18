import { describe, expect, it } from "vitest";
import {
  DEFAULT_PENDING_TIMEOUT_S,
  isPendingDone,
  pendingRemainingMs,
  startPending,
} from "../src/pending";

const T0 = 1_000_000;

describe("pending (spec 3.3)", () => {
  it("keeps flashing while nothing has changed", () => {
    const pending = startPending("locked", "locked", T0);
    expect(isPendingDone(pending, "locked", "locked", T0 + 1000)).toBe(false);
  });

  it("stops when the new state arrives without a transitional state", () => {
    // The reference Smart Lock never reports "unlocking".
    const pending = startPending("locked", "locked", T0);
    expect(isPendingDone(pending, "unlocked", "unlocked", T0 + 2000)).toBe(true);
  });

  it("keeps flashing through locking and unlocking", () => {
    const pending = startPending("unlocked", "unlocked", T0);
    expect(isPendingDone(pending, "locking", "locking", T0 + 1000)).toBe(false);
    expect(isPendingDone(pending, "locked", "locked", T0 + 5000)).toBe(true);

    const unlock = startPending("locked", undefined, T0);
    expect(isPendingDone(unlock, "unlocking", undefined, T0 + 1000)).toBe(false);
  });

  it("stops when the lock becomes unavailable or jammed", () => {
    const pending = startPending("locked", undefined, T0);
    expect(isPendingDone(pending, "unavailable", undefined, T0 + 1000)).toBe(true);
    expect(isPendingDone(pending, "jammed", undefined, T0 + 1000)).toBe(true);
    expect(isPendingDone(pending, undefined, undefined, T0 + 1000)).toBe(true);
  });

  it("stops on an unlatch from unlocked, seen only by the state sensor", () => {
    const pending = startPending("unlocked", "unlocked", T0);
    expect(isPendingDone(pending, "unlocked", "unlatching", T0 + 1000)).toBe(false);
    expect(isPendingDone(pending, "unlocked", "unlatched", T0 + 2000)).toBe(true);
  });

  it("ignores a state sensor that drops out", () => {
    const pending = startPending("unlocked", "unlocked", T0);
    expect(isPendingDone(pending, "unlocked", "unavailable", T0 + 1000)).toBe(false);
    expect(isPendingDone(pending, "unlocked", undefined, T0 + 1000)).toBe(false);
  });

  it("stops after the timeout", () => {
    const pending = startPending("locked", undefined, T0);
    const end = T0 + DEFAULT_PENDING_TIMEOUT_S * 1000;
    expect(isPendingDone(pending, "locked", undefined, end - 1)).toBe(false);
    expect(isPendingDone(pending, "locked", undefined, end)).toBe(true);
    expect(isPendingDone(pending, "locked", undefined, T0 + 5000, 5)).toBe(true);
  });

  it("reports the time left for the card's timer", () => {
    const pending = startPending("locked", undefined, T0);
    expect(pendingRemainingMs(pending, T0 + 10_000)).toBe(20_000);
    expect(pendingRemainingMs(pending, T0 + 10_000, 12)).toBe(2000);
    expect(pendingRemainingMs(pending, T0 + 99_000)).toBe(0);
  });

  it("remembers the action", () => {
    expect(startPending("locked", undefined, T0, "open").action).toBe("open");
    expect(startPending("locked", undefined, T0).action).toBeUndefined();
  });

  it("normalises case", () => {
    const pending = startPending(" Locked ", "Locked", T0);
    expect(isPendingDone(pending, "locked", "locked", T0 + 1000)).toBe(false);
  });
});

describe("pending on the continuous mode switch", () => {
  it("ends when the switch moves, though lock and state sensor stay", () => {
    const pending = startPending("unlocked", "rto active", T0, undefined, "off");
    expect(pending.fromContinuous).toBe("off");
    expect(isPendingDone(pending, "unlocked", "rto active", T0 + 1000, 30, "off")).toBe(false);
    expect(isPendingDone(pending, "unlocked", "rto active", T0 + 2000, 30, "on")).toBe(true);
  });

  it("keeps going while the switch has no state", () => {
    const pending = startPending("locked", "online", T0, undefined, "off");
    expect(isPendingDone(pending, "locked", "online", T0 + 1000, 30, "unavailable")).toBe(false);
    expect(isPendingDone(pending, "locked", "online", T0 + 1000, 30, undefined)).toBe(false);
  });

  it("ignores the switch for the lock's own actions", () => {
    const pending = startPending("locked", "online", T0, "unlock");
    expect(pending.fromContinuous).toBeUndefined();
    expect(isPendingDone(pending, "locked", "online", T0 + 1000, 30, "on")).toBe(false);
  });
});
