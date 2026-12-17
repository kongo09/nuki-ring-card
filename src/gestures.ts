// Tap, double tap and hold from pointer and keyboard events. Small and local:
// Home Assistant's own action handler is not available to custom cards.

import type { Gesture } from "./actions";

export const HOLD_MS = 500;
export const DOUBLE_TAP_MS = 250;
const MOVE_TOLERANCE_PX = 10;

export interface GestureOptions {
  /** Without a hold action, a long press is a tap. */
  hasHold: () => boolean;
  /** Without a double tap action, a tap acts at once instead of waiting. */
  hasDoubleTap: () => boolean;
  onGesture: (gesture: Gesture) => void;
}

export class Gestures {
  private _holdTimer?: ReturnType<typeof setTimeout>;
  private _tapTimer?: ReturnType<typeof setTimeout>;
  private _start?: { x: number; y: number };
  private _held = false;

  constructor(private readonly _options: GestureOptions) {}

  public readonly pointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this._held = false;
    this._start = { x: event.clientX, y: event.clientY };
    clearTimeout(this._holdTimer);
    if (this._options.hasHold()) {
      this._holdTimer = setTimeout(() => {
        this._held = true;
        this._options.onGesture("hold");
      }, HOLD_MS);
    }
  };

  public readonly pointerMove = (event: PointerEvent): void => {
    if (!this._start) return;
    const moved = Math.hypot(event.clientX - this._start.x, event.clientY - this._start.y);
    // The finger is scrolling the page, not pressing the card.
    if (moved > MOVE_TOLERANCE_PX) this.cancel();
  };

  public readonly pointerUp = (): void => {
    clearTimeout(this._holdTimer);
    if (this._held) {
      this._held = false;
      this._start = undefined;
      return;
    }
    if (!this._start) return;
    this._start = undefined;

    if (!this._options.hasDoubleTap()) {
      this._options.onGesture("tap");
      return;
    }
    if (this._tapTimer !== undefined) {
      clearTimeout(this._tapTimer);
      this._tapTimer = undefined;
      this._options.onGesture("double_tap");
      return;
    }
    this._tapTimer = setTimeout(() => {
      this._tapTimer = undefined;
      this._options.onGesture("tap");
    }, DOUBLE_TAP_MS);
  };

  public readonly cancel = (): void => {
    clearTimeout(this._holdTimer);
    this._start = undefined;
    this._held = false;
  };

  /** Enter and Space act like a tap. */
  public readonly keyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (event.repeat) return;
    this._options.onGesture("tap");
  };

  /** A long press on a touch screen must not open the browser's menu. */
  public readonly contextMenu = (event: Event): void => {
    if (this._options.hasHold()) event.preventDefault();
  };

  public dispose(): void {
    clearTimeout(this._holdTimer);
    clearTimeout(this._tapTimer);
    this._tapTimer = undefined;
    this.cancel();
  }
}
