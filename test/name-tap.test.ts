// The name and the door line under the ring: a second place to tap, with an
// action of its own.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isNameChoice, NAME_CHOICES, nameActionFor } from "../src/actions";
import { DOUBLE_TAP_MS } from "../src/gestures";
import { CARD_TAG, type NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import { setStates, smartLockHass } from "./fixtures";

const L = "lock.wohnung";
const S = "sensor.nuki_wohnung_state";
const TYPE = `custom:${CARD_TAG}`;

describe("action for a tap on the name", () => {
  const config = (extra: Partial<NukiRingCardConfig> = {}): NukiRingCardConfig => ({
    type: TYPE,
    entity: L,
    ...extra,
  });
  const navigate = { action: "navigate", navigation_path: "/doors" };

  it("shows the lock's details unless the config says otherwise", () => {
    expect(nameActionFor(config())).toEqual({ action: "more-info" });
    expect(nameActionFor(config({ name_tap: "more-info" }))).toEqual({ action: "more-info" });
  });

  it("is nothing, or left to the ring", () => {
    expect(nameActionFor(config({ name_tap: "none" }))).toEqual({ action: "none" });
    expect(nameActionFor(config({ name_tap: "ring" }))).toBeUndefined();
  });

  it("is the custom action when chosen, or when nothing is chosen", () => {
    expect(nameActionFor(config({ name_tap_action: navigate }))).toEqual(navigate);
    expect(nameActionFor(config({ name_tap: "custom", name_tap_action: navigate }))).toEqual(
      navigate,
    );
    expect(nameActionFor(config({ name_tap: "custom" }))).toEqual({ action: "more-info" });
  });

  it("the list decides, also against a custom action", () => {
    expect(nameActionFor(config({ name_tap: "more-info", name_tap_action: navigate }))).toEqual({
      action: "more-info",
    });
    expect(nameActionFor(config({ name_tap: "ring", name_tap_action: navigate }))).toBeUndefined();
  });

  it("knows its choices", () => {
    expect(NAME_CHOICES).toEqual(["more-info", "ring", "none", "custom"]);
    expect(isNameChoice("ring")).toBe(true);
    expect(isNameChoice("toggle")).toBe(false);
    expect(isNameChoice("toString")).toBe(false);
    expect(isNameChoice(undefined)).toBe(false);
  });
});

type CallService = HomeAssistant["callService"];

async function mount(
  config: Partial<NukiRingCardConfig> = {},
  states: Record<string, string | undefined> = {},
) {
  const call = vi.fn<CallService>(() => Promise.resolve());
  const hass: HomeAssistant = { ...smartLockHass(), callService: call, user: { id: "u1" } };
  setStates(hass, states);
  const card = document.createElement(CARD_TAG);
  const events: { type: string; detail: unknown }[] = [];
  for (const type of ["hass-more-info", "hass-action"]) {
    card.addEventListener(type, (event) => {
      events.push({ type, detail: (event as CustomEvent).detail });
    });
  }
  card.setConfig({ type: TYPE, entity: L, ...config });
  card.hass = hass;
  document.body.append(card);
  await card.updateComplete;
  return { card, call, events };
}

function part(card: NukiRingCard, selector: string): HTMLElement {
  const element = card.shadowRoot?.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`card has no ${selector}`);
  return element;
}
const text = (card: NukiRingCard) => part(card, ".text");

async function settle(card: NukiRingCard): Promise<void> {
  await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
  await card.updateComplete;
}
async function click(card: NukiRingCard): Promise<void> {
  text(card).click();
  await settle(card);
}
/** A tap as the ring takes it: pointer down and up. */
async function pointerTap(element: HTMLElement, card: NukiRingCard): Promise<void> {
  element.dispatchEvent(new MouseEvent("pointerdown", { button: 0 }));
  element.dispatchEvent(new MouseEvent("pointerup"));
  await settle(card);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("name and door line, by default", () => {
  it("hold the name and the door line, as a button of their own", async () => {
    const { card } = await mount();
    const button = text(card);
    expect(button.querySelector(".name")?.textContent.trim()).toBe("Wohnung");
    expect(button.querySelector(".secondary")?.textContent.trim()).toBe("Door closed");
    expect(button.getAttribute("role")).toBe("button");
    expect(button.getAttribute("tabindex")).toBe("0");
    expect(button.getAttribute("aria-label")).toBe("Details of Wohnung");
    expect(button.classList.contains("target")).toBe(true);
  });

  it("open the lock's details on a tap and leave the lock alone", async () => {
    const { card, call, events } = await mount();
    await click(card);
    expect(events).toEqual([{ type: "hass-more-info", detail: { entityId: L } }]);
    expect(call).not.toHaveBeenCalled();
  });

  it("are no part of the ring: its gestures do not start there", async () => {
    const { card, call } = await mount();
    await pointerTap(text(card), card);
    expect(call).not.toHaveBeenCalled();
    await pointerTap(part(card, ".ring-area"), card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
  });

  it("work from the keyboard", async () => {
    const { card, events } = await mount();
    const key = (init: KeyboardEventInit) =>
      text(card).dispatchEvent(new KeyboardEvent("keydown", init));
    key({ key: "Tab" });
    key({ key: "Enter", repeat: true });
    await settle(card);
    expect(events).toEqual([]);
    key({ key: "Enter" });
    key({ key: " " });
    await settle(card);
    expect(events).toHaveLength(2);
  });

  it("open the details while the lock is unavailable", async () => {
    const { card, events } = await mount({}, { [L]: "unavailable" });
    await click(card);
    expect(events).toEqual([{ type: "hass-more-info", detail: { entityId: L } }]);
  });
});

describe("name and door line, as configured", () => {
  it("ring: they take the ring's gestures and are no button of their own", async () => {
    const { card, call, events } = await mount({ name_tap: "ring" });
    const element = text(card);
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("tabindex")).toBe(false);
    expect(element.hasAttribute("aria-label")).toBe(false);
    expect(element.classList.contains("target")).toBe(true);

    await click(card);
    expect(call).not.toHaveBeenCalled();
    await pointerTap(element, card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
    expect(events).toEqual([]);
  });

  it("none: plain text", async () => {
    const { card, call, events } = await mount({ name_tap: "none" });
    const element = text(card);
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.classList.contains("target")).toBe(false);
    await click(card);
    await pointerTap(element, card);
    expect(call).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("custom: an action on the lock runs like the ring's, with the flash", async () => {
    const { card, call } = await mount(
      { name_tap_action: { action: "perform-action", perform_action: "lock.lock" } },
      { [L]: "unlocked", [S]: "unlocked" },
    );
    expect(text(card).hasAttribute("aria-label")).toBe(false);
    await click(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: L });
    expect(card.shadowRoot?.querySelector(".ring.flash")).not.toBeNull();
  });

  it("custom: anything else is handed to Home Assistant", async () => {
    const navigate = { action: "navigate", navigation_path: "/doors" };
    const { card, events } = await mount({ name_tap: "custom", name_tap_action: navigate });
    await click(card);
    expect(events).toEqual([
      {
        type: "hass-action",
        detail: { config: { entity: L, tap_action: navigate }, action: "tap" },
      },
    ]);
  });

  it("custom: the details of another entity are not announced as the lock's", async () => {
    const { card, events } = await mount({
      name_tap_action: { action: "more-info", entity: "sensor.other" },
    });
    expect(text(card).hasAttribute("aria-label")).toBe(false);
    await click(card);
    expect(events).toEqual([{ type: "hass-more-info", detail: { entityId: "sensor.other" } }]);
  });

  it("a choice that is not on the list is refused", () => {
    const card = document.createElement(CARD_TAG);
    expect(() => {
      card.setConfig({ type: TYPE, entity: L, name_tap: "toggle" as "ring" });
    }).toThrow("name_tap must be more-info, ring, none or custom");
  });
});
