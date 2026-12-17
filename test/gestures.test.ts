import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Gesture } from "../src/actions";
import { DOUBLE_TAP_MS, Gestures, HOLD_MS } from "../src/gestures";

const down = (x = 0, y = 0, button = 0) =>
  new MouseEvent("pointerdown", { clientX: x, clientY: y, button }) as PointerEvent;
const move = (x: number, y: number) =>
  new MouseEvent("pointermove", { clientX: x, clientY: y }) as PointerEvent;

function setup(options: { hold?: boolean; double?: boolean } = {}) {
  const seen: Gesture[] = [];
  const gestures = new Gestures({
    hasHold: () => options.hold ?? true,
    hasDoubleTap: () => options.double ?? true,
    onGesture: (gesture) => seen.push(gesture),
  });
  return { gestures, seen };
}

describe("gestures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a tap waits for a possible second tap", () => {
    const { gestures, seen } = setup();
    gestures.pointerDown(down());
    gestures.pointerUp();
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(seen).toEqual(["tap"]);
  });

  it("a tap acts at once when there is no double tap action", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerDown(down());
    gestures.pointerUp();
    expect(seen).toEqual(["tap"]);
  });

  it("two quick taps are a double tap, not two taps", () => {
    const { gestures, seen } = setup();
    gestures.pointerDown(down());
    gestures.pointerUp();
    vi.advanceTimersByTime(100);
    gestures.pointerDown(down());
    gestures.pointerUp();
    vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
    expect(seen).toEqual(["double_tap"]);
  });

  it("two slow taps are two taps", () => {
    const { gestures, seen } = setup();
    gestures.pointerDown(down());
    gestures.pointerUp();
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 10);
    gestures.pointerDown(down());
    gestures.pointerUp();
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 10);
    expect(seen).toEqual(["tap", "tap"]);
  });

  it("a long press is a hold, and the release adds no tap", () => {
    const { gestures, seen } = setup();
    gestures.pointerDown(down());
    vi.advanceTimersByTime(HOLD_MS);
    expect(seen).toEqual(["hold"]);
    gestures.pointerUp();
    vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
    expect(seen).toEqual(["hold"]);
  });

  it("a long press is a tap when there is no hold action", () => {
    const { gestures, seen } = setup({ hold: false, double: false });
    gestures.pointerDown(down());
    vi.advanceTimersByTime(HOLD_MS * 2);
    gestures.pointerUp();
    expect(seen).toEqual(["tap"]);
  });

  it("scrolling cancels the press", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerDown(down(10, 10));
    gestures.pointerMove(move(12, 14));
    gestures.pointerMove(move(10, 60));
    vi.advanceTimersByTime(HOLD_MS);
    gestures.pointerUp();
    expect(seen).toEqual([]);
  });

  it("a small wobble does not cancel", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerDown(down(10, 10));
    gestures.pointerMove(move(13, 12));
    gestures.pointerUp();
    expect(seen).toEqual(["tap"]);
  });

  it("ignores movement without a press, and a release without a press", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerMove(move(100, 100));
    gestures.pointerUp();
    expect(seen).toEqual([]);
  });

  it("a cancelled pointer does nothing", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerDown(down());
    gestures.cancel();
    vi.advanceTimersByTime(HOLD_MS);
    gestures.pointerUp();
    expect(seen).toEqual([]);
  });

  it("ignores other mouse buttons", () => {
    const { gestures, seen } = setup({ double: false });
    gestures.pointerDown(down(0, 0, 2));
    gestures.pointerUp();
    expect(seen).toEqual([]);
  });

  it("Enter and Space tap; other keys and key repeat do not", () => {
    const { gestures, seen } = setup();
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    gestures.keyDown(enter);
    expect(enter.defaultPrevented).toBe(true);
    gestures.keyDown(new KeyboardEvent("keydown", { key: " " }));
    gestures.keyDown(new KeyboardEvent("keydown", { key: "a" }));
    gestures.keyDown(new KeyboardEvent("keydown", { key: "Enter", repeat: true }));
    expect(seen).toEqual(["tap", "tap"]);
  });

  it("blocks the long-press menu only when hold does something", () => {
    const withHold = new Event("contextmenu", { cancelable: true });
    setup().gestures.contextMenu(withHold);
    expect(withHold.defaultPrevented).toBe(true);

    const without = new Event("contextmenu", { cancelable: true });
    setup({ hold: false }).gestures.contextMenu(without);
    expect(without.defaultPrevented).toBe(false);
  });

  it("dispose drops a waiting tap and a running hold", () => {
    const { gestures, seen } = setup();
    gestures.pointerDown(down());
    gestures.pointerUp();
    gestures.pointerDown(down());
    gestures.dispose();
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(seen).toEqual([]);
  });
});
