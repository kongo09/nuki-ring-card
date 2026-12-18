// Actions on the card (spec sections 3.3 and 3.4), from pointer event to
// service call and flash.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOUBLE_TAP_MS, HOLD_MS } from "../src/gestures";
import { CARD_TAG, type NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import {
  builtinDoorHass,
  builtinHass,
  builtinOpenerHass,
  openerHass,
  setStates,
  smartLockHass,
} from "./fixtures";

type CallService = HomeAssistant["callService"];

interface Mounted {
  card: NukiRingCard;
  call: ReturnType<typeof vi.fn<CallService>>;
  /** Replace states as Home Assistant does: a new hass object. */
  update: (changes: Record<string, string | undefined>) => Promise<void>;
  events: { type: string; detail: unknown }[];
}

async function mount(
  entity: string,
  base: HomeAssistant,
  config: Partial<NukiRingCardConfig> = {},
  states: Record<string, string | undefined> = {},
): Promise<Mounted> {
  const call = vi.fn<CallService>(() => Promise.resolve());
  let hass: HomeAssistant = { ...base, callService: call, user: { id: "u1" } };
  setStates(hass, states);

  const card = document.createElement(CARD_TAG);
  const events: Mounted["events"] = [];
  for (const type of ["haptic", "hass-more-info", "hass-action"]) {
    card.addEventListener(type, (event) => {
      events.push({ type, detail: (event as CustomEvent).detail });
    });
  }
  card.setConfig({ type: `custom:${CARD_TAG}`, entity, ...config });
  card.hass = hass;
  document.body.append(card);
  await card.updateComplete;

  const update: Mounted["update"] = async (changes) => {
    hass = { ...hass, states: { ...hass.states } };
    setStates(hass, changes);
    card.hass = hass;
    await card.updateComplete;
  };
  return { card, call, update, events };
}

const container = (card: NukiRingCard) => {
  const element = card.shadowRoot?.querySelector<HTMLElement>(".container");
  if (!element) throw new Error("card has no container");
  return element;
};
const press = (card: NukiRingCard) =>
  container(card).dispatchEvent(new MouseEvent("pointerdown", { button: 0 }));
const release = (card: NukiRingCard) => container(card).dispatchEvent(new MouseEvent("pointerup"));

/** Let timers, promises and the card's update run. */
async function settle(card: NukiRingCard, ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await card.updateComplete;
}
async function tap(card: NukiRingCard): Promise<void> {
  press(card);
  release(card);
  await settle(card, DOUBLE_TAP_MS);
}
async function doubleTap(card: NukiRingCard): Promise<void> {
  press(card);
  release(card);
  press(card);
  release(card);
  await settle(card, DOUBLE_TAP_MS);
}
async function hold(card: NukiRingCard): Promise<void> {
  press(card);
  await settle(card, HOLD_MS);
  release(card);
  await settle(card);
}

const flashing = (card: NukiRingCard) => card.shadowRoot?.querySelector(".ring.flash") !== null;
const label = (card: NukiRingCard) => card.shadowRoot?.querySelector(".label")?.textContent.trim();
const ring = (card: NukiRingCard) =>
  card.shadowRoot?.querySelector(".ring-box")?.getAttribute("data-ring");

const L = "lock.wohnung";
const S = "sensor.nuki_wohnung_state";

beforeEach(() => {
  vi.useFakeTimers();
  // happy-dom has no dialogs.
  window.confirm = () => false;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete window.loadCardHelpers;
  document.body.replaceChildren();
});

describe("Smart Lock: tap", () => {
  it("unlocks a locked lock and flashes at once (criterion 3)", async () => {
    const { card, call, events } = await mount(L, smartLockHass());
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
    expect(flashing(card)).toBe(true);
    expect(ring(card)).toBe("locked");
    expect(label(card)).toBe("unlocking");
    expect(events).toContainEqual({ type: "haptic", detail: "light" });
  });

  it("stops flashing when unlocked arrives, with no unlocking in between", async () => {
    const { card, update } = await mount(L, smartLockHass());
    await tap(card);
    await update({ [L]: "unlocked", [S]: "unlocked" });
    expect(flashing(card)).toBe(false);
    expect(ring(card)).toBe("unlocked");
    expect(label(card)).toBe("unlocked");
  });

  it("keeps flashing through the lock's own locking state", async () => {
    const { card, call, update } = await mount(
      L,
      smartLockHass(),
      {},
      { [L]: "unlocked", [S]: "unlocked" },
    );
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: L });
    expect(label(card)).toBe("locking");
    await update({ [L]: "locking", [S]: "locking" });
    expect(flashing(card)).toBe(true);
    await update({ [L]: "locked", [S]: "locked" });
    expect(flashing(card)).toBe(false);
    expect(ring(card)).toBe("locked");
  });

  it("stops flashing after the timeout when nothing arrives", async () => {
    const { card } = await mount(L, smartLockHass());
    await tap(card);
    await settle(card, 29_000);
    expect(flashing(card)).toBe(true);
    await settle(card, 1_000);
    expect(flashing(card)).toBe(false);
  });

  it("uses pending_timeout from the config", async () => {
    const { card } = await mount(L, smartLockHass(), { pending_timeout: 3 });
    await tap(card);
    await settle(card, 3_000);
    expect(flashing(card)).toBe(false);
  });

  it("ignores a second tap while flashing", async () => {
    const { card, call } = await mount(L, smartLockHass());
    await tap(card);
    await tap(card);
    expect(call).toHaveBeenCalledOnce();
  });

  it("does not flash with flash_on_action: false", async () => {
    const { card, call } = await mount(L, smartLockHass(), { flash_on_action: false });
    await tap(card);
    expect(call).toHaveBeenCalledOnce();
    expect(flashing(card)).toBe(false);
  });

  it("stops waiting and signals failure when the action fails", async () => {
    const { card, call, events } = await mount(L, smartLockHass());
    call.mockRejectedValueOnce(new Error("bridge offline"));
    await tap(card);
    expect(flashing(card)).toBe(false);
    expect(events).toContainEqual({ type: "haptic", detail: "failure" });
  });

  it("works from the keyboard", async () => {
    const { card, call } = await mount(L, smartLockHass());
    container(card).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await settle(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
  });
});

describe("Smart Lock: states without actions", () => {
  it.each([
    ["unavailable", { [L]: "unavailable" }],
    ["blocked", { [L]: "jammed" }],
    ["transition reported by the lock", { [L]: "locking" }],
  ])("%s: tap, double tap and hold send nothing", async (_name, states) => {
    const { card, call } = await mount(L, smartLockHass(), {}, states);
    await tap(card);
    await doubleTap(card);
    await hold(card);
    expect(call).not.toHaveBeenCalled();
  });

  it("more-info still works while unavailable", async () => {
    const { card, events } = await mount(
      L,
      smartLockHass(),
      { tap_action: { action: "more-info" } },
      { [L]: "unavailable" },
    );
    await tap(card);
    expect(events).toContainEqual({ type: "hass-more-info", detail: { entityId: L } });
  });

  it("works in the editor's preview and in edit mode, like Home Assistant's own cards", async () => {
    const { card, call } = await mount(L, smartLockHass());
    // Home Assistant sets this on every card there.
    (card as NukiRingCard & { preview?: boolean }).preview = true;
    await tap(card);
    expect(call).toHaveBeenCalledOnce();
  });
});

describe("Smart Lock: double tap", () => {
  it("does nothing by default: each tap counts on its own", async () => {
    const { card, call } = await mount(L, smartLockHass());
    await doubleTap(card);
    // The first tap unlocks; the second arrives while the ring flashes.
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
  });

  it("locks an unlocked lock when configured", async () => {
    const { card, call } = await mount(
      L,
      smartLockHass(),
      { double_tap_action: { action: "perform-action", perform_action: "lock.lock" } },
      {
        [L]: "unlocked",
        [S]: "unlocked",
      },
    );
    await doubleTap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: L });
    expect(flashing(card)).toBe(true);
  });

  it("unlocks when that is picked from the list", async () => {
    const { card, call } = await mount(L, smartLockHass(), { double_tap: "unlock" });
    await doubleTap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: L });
    expect(flashing(card)).toBe(true);
  });

  it("refuses a choice that is not on the list", () => {
    const card = document.createElement(CARD_TAG);
    expect(() => {
      card.setConfig({
        type: `custom:${CARD_TAG}`,
        entity: L,
        hold: "nothing" as unknown as "none",
      });
    }).toThrow("hold must be default, toggle, lock, unlock, open, continuous, none or custom");
  });

  it("sends lock to a locked lock without flashing: nothing will change", async () => {
    const { card, call } = await mount(L, smartLockHass(), {
      double_tap_action: { action: "perform-action", perform_action: "lock.lock" },
    });
    await doubleTap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: L });
    expect(flashing(card)).toBe(false);
  });
});

describe("Smart Lock: hold", () => {
  // The default hold does not ask; these configs do.
  const ASK: Partial<NukiRingCardConfig> = {
    hold_action: { action: "perform-action", perform_action: "lock.open", confirmation: true },
  };

  it("unlatches at once by default, without asking", async () => {
    const dialog = vi.fn(() => Promise.resolve(false));
    window.loadCardHelpers = () => Promise.resolve({ showConfirmationDialog: dialog });
    const confirm = vi.spyOn(window, "confirm");
    const { card, call, events } = await mount(L, smartLockHass());
    await hold(card);
    expect(dialog).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "open", {}, { entity_id: L });
    expect(label(card)).toBe("Unlatching");
    expect(flashing(card)).toBe(true);
    expect(events).toContainEqual({ type: "haptic", detail: "medium" });
  });

  it("unlatches after a confirmation in Home Assistant's dialog", async () => {
    const dialog = vi.fn(() => Promise.resolve(true));
    window.loadCardHelpers = () => Promise.resolve({ showConfirmationDialog: dialog });
    const { card, call, events } = await mount(L, smartLockHass(), ASK);
    await hold(card);
    expect(dialog).toHaveBeenCalledExactlyOnceWith(card, { text: "Unlatch Wohnung?" });
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "open", {}, { entity_id: L });
    expect(label(card)).toBe("Unlatching");
    expect(flashing(card)).toBe(true);
    expect(events).toContainEqual({ type: "haptic", detail: "medium" });
  });

  it("does nothing when the confirmation is declined", async () => {
    window.loadCardHelpers = () =>
      Promise.resolve({ showConfirmationDialog: () => Promise.resolve(false) });
    const { card, call } = await mount(L, smartLockHass(), ASK);
    await hold(card);
    expect(call).not.toHaveBeenCalled();
    expect(flashing(card)).toBe(false);
  });

  it("falls back to the browser's dialog", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { card, call } = await mount(L, smartLockHass(), ASK);
    await hold(card);
    expect(confirm).toHaveBeenCalledExactlyOnceWith("Unlatch Wohnung?");
    expect(call).toHaveBeenCalledOnce();
  });

  it("falls back to the browser's dialog when the helpers fail", async () => {
    window.loadCardHelpers = () => Promise.reject(new Error("not loaded"));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { card, call } = await mount(L, smartLockHass(), ASK);
    await hold(card);
    expect(confirm).toHaveBeenCalledOnce();
    expect(call).not.toHaveBeenCalled();
  });

  it("uses the confirmation text from the config, in the user's language otherwise", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const custom = await mount(L, smartLockHass(), {
      hold_action: {
        action: "perform-action",
        perform_action: "lock.open",
        confirmation: { text: "Sicher?" },
      },
    });
    await hold(custom.card);
    expect(confirm).toHaveBeenLastCalledWith("Sicher?");

    const german = await mount(L, { ...smartLockHass(), language: "de" }, { name: "oben", ...ASK });
    await hold(german.card);
    expect(confirm).toHaveBeenLastCalledWith("Falle bei oben ziehen?");
  });

  it("does not ask an exempt user", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { card, call } = await mount(L, smartLockHass(), {
      hold_action: {
        action: "perform-action",
        perform_action: "lock.open",
        confirmation: { exemptions: [{ user: "u1" }] },
      },
    });
    await hold(card);
    expect(confirm).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledOnce();
  });

  it("asks first with the switch from the form, in the card's own words", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { card, call } = await mount(L, smartLockHass(), { hold_confirmation: true });
    await hold(card);
    expect(confirm).toHaveBeenCalledExactlyOnceWith("Unlatch Wohnung?");
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "open", {}, { entity_id: L });
  });

  it("stops the flash when the state sensor settles after an unlatch from unlocked", async () => {
    const { card, call, update } = await mount(
      L,
      smartLockHass(),
      {},
      { [L]: "unlocked", [S]: "unlocked" },
    );
    // nuki_ng answers when the Bridge is done: not yet.
    call.mockReturnValue(new Promise(() => undefined));
    await hold(card);
    expect(flashing(card)).toBe(true);
    await update({ [S]: "unlatched" });
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Unlatched");
  });

  it("stops the flash when nuki_ng answers an unlatch from unlocked", async () => {
    // "unlatched" does not always reach Home Assistant; the answer does.
    const { card, call } = await mount(
      L,
      smartLockHass(),
      {},
      { [L]: "unlocked", [S]: "unlocked" },
    );
    let answer = (): void => undefined;
    call.mockReturnValue(
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
    );
    await hold(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Unlatching");

    await settle(card, 10_000);
    expect(flashing(card)).toBe(true);
    answer();
    await settle(card);
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("unlocked");
  });

  it("waits for the lock, not the answer, when it unlatches from locked", async () => {
    const { card, update } = await mount(L, smartLockHass());
    await hold(card);
    expect(flashing(card)).toBe(true);
    await update({ [L]: "unlocked", [S]: "unlatched" });
    expect(flashing(card)).toBe(false);
  });

  it("leaves a later action's flash alone when the answer comes late", async () => {
    const { card, call } = await mount(
      L,
      smartLockHass(),
      { pending_timeout: 2 },
      { [L]: "unlocked", [S]: "unlocked" },
    );
    let answer = (): void => undefined;
    call.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
    );
    await hold(card);
    await settle(card, 2_000);
    expect(flashing(card)).toBe(false);

    call.mockReturnValue(new Promise(() => undefined));
    await tap(card);
    expect(label(card)).toBe("locking");
    answer();
    await settle(card);
    expect(flashing(card)).toBe(true);
  });

  it("flashes only briefly for an unlatch that nothing will report", async () => {
    // Built-in integration: no state sensor, and the lock stays "unlocked".
    const { card } = await mount("lock.keller", builtinHass(), {}, { "lock.keller": "unlocked" });
    await hold(card);
    expect(flashing(card)).toBe(true);
    await settle(card, 5_000);
    expect(flashing(card)).toBe(false);
  });
});

describe("Opener (criterion 4)", () => {
  const OL = "lock.haustur";

  it("tap toggles ring to open at once, without a flash", async () => {
    const { card, call, update } = await mount(OL, openerHass());
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: OL });
    expect(flashing(card)).toBe(false);

    await update({ [OL]: "unlocked", "sensor.nuki_haustur_state": "rto active" });
    expect(label(card)).toBe("Ring to Open");
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: OL });
  });

  it("double tap starts continuous mode, and a tap ends it", async () => {
    const C = "switch.nuki_haustur_continuous_mode";
    const { card, call, update, events } = await mount(OL, openerHass());
    await doubleTap(card);
    expect(call).not.toHaveBeenCalled();
    expect(events).toContainEqual({
      type: "hass-action",
      detail: {
        config: {
          entity: OL,
          tap_action: {
            action: "perform-action",
            perform_action: "switch.turn_on",
            target: { entity_id: C },
          },
        },
        action: "tap",
      },
    });

    await update({ [OL]: "unlocked", [C]: "on" });
    expect(label(card)).toBe("Continuous mode");
    await tap(card);
    // Not "lock": nuki_ng would send the Bridge two commands at once.
    expect(call).toHaveBeenCalledExactlyOnceWith("switch", "turn_off", {}, { entity_id: C });
    expect(flashing(card)).toBe(false);

    await update({ [OL]: "locked", [C]: "off" });
    expect(label(card)).toBe("Online");
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "unlock", {}, { entity_id: OL });
  });

  it("ending continuous mode flashes until the switch is off, even if Ring to Open stays", async () => {
    const C = "switch.nuki_haustur_continuous_mode";
    const start = { [OL]: "unlocked", [C]: "on" };
    const { card, call, update } = await mount(OL, openerHass(), { flash_on_action: true }, start);
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("switch", "turn_off", {}, { entity_id: C });
    expect(flashing(card)).toBe(true);

    await update({ [C]: "off" });
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Ring to Open");
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: OL });
  });

  it("a failed switch-off stops the flash", async () => {
    const C = "switch.nuki_haustur_continuous_mode";
    const start = { [OL]: "unlocked", [C]: "on" };
    const { card, call } = await mount(OL, openerHass(), { flash_on_action: true }, start);
    call.mockRejectedValueOnce(new Error("timeout"));
    await tap(card);
    expect(flashing(card)).toBe(false);
  });

  it("asks about the door opener, not the latch, when the config wants a question", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { card, call } = await mount(OL, openerHass(), {
      hold_action: { action: "perform-action", perform_action: "lock.open", confirmation: true },
    });
    await hold(card);
    expect(confirm).toHaveBeenCalledExactlyOnceWith("Trigger the door opener Haustür?");
    expect(call).toHaveBeenCalledOnce();
  });

  it("hold buzzes, without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { card, call } = await mount(OL, openerHass());
    await hold(card);
    expect(confirm).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "open", {}, { entity_id: OL });
  });

  it("flashes when the config asks for it", async () => {
    const { card } = await mount(OL, openerHass(), { flash_on_action: true });
    await tap(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Online");
  });
});

describe("built-in nuki integration", () => {
  const HOF = "lock.hof";
  const continuousOn = {
    type: "hass-action",
    detail: {
      config: {
        entity: HOF,
        tap_action: {
          action: "perform-action",
          perform_action: "nuki.set_continuous_mode",
          data: { enable: true },
          target: { entity_id: HOF },
        },
      },
      action: "tap",
    },
  };

  it("Smart Lock: tap toggles, hold unlatches, the door sensor shows", async () => {
    const G = "lock.garten";
    const { card, call, update } = await mount(G, builtinDoorHass());
    expect(card.shadowRoot?.querySelector(".secondary")?.textContent.trim()).toBe("Door closed");
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: G });
    expect(flashing(card)).toBe(true);
    await update({ [G]: "unlocked" });
    expect(flashing(card)).toBe(false);
    await hold(card);
    expect(call).toHaveBeenLastCalledWith("lock", "open", {}, { entity_id: G });
  });

  it("Opener: tap switches Ring to Open on and off", async () => {
    const { card, call, update } = await mount(HOF, builtinOpenerHass());
    expect(label(card)).toBe("Online");
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "unlock", {}, { entity_id: HOF });
    await update({ [HOF]: "unlocked" });
    expect(label(card)).toBe("Ring to Open");
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: HOF });
    await update({ [HOF]: "locked" });
    expect(label(card)).toBe("Online");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("Opener: double tap starts continuous mode, the card remembers it, a tap ends it", async () => {
    const { card, call, update, events } = await mount(HOF, builtinOpenerHass());
    await doubleTap(card);
    expect(events).toContainEqual(continuousOn);
    expect(call).not.toHaveBeenCalled();

    await update({ [HOF]: "unlocked" });
    expect(label(card)).toBe("Continuous mode");
    await tap(card);
    // "lock" would leave continuous mode on with this integration.
    expect(call).toHaveBeenCalledExactlyOnceWith(
      "nuki",
      "set_continuous_mode",
      { enable: false },
      { entity_id: HOF },
    );
    // Until the Opener answers, nothing else is claimed.
    expect(label(card)).toBe("Continuous mode");
    await update({ [HOF]: "locked" });
    expect(label(card)).toBe("Online");

    // Nothing is left over: the next tap is Ring to Open again.
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "unlock", {}, { entity_id: HOF });
  });

  it("Opener: forgets continuous mode that was ended elsewhere", async () => {
    const { card, call, update } = await mount(HOF, builtinOpenerHass());
    await doubleTap(card);
    await update({ [HOF]: "unlocked" });
    await update({ [HOF]: "locked" });
    expect(label(card)).toBe("Online");
    await update({ [HOF]: "unlocked" });
    expect(label(card)).toBe("Ring to Open");
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: HOF });
  });

  it("Opener: a second tap ends continuous mode the card did not know of", async () => {
    // Continuous mode was started in the Nuki app: it looks like Ring to Open.
    const { card, call, update } = await mount(HOF, builtinOpenerHass(), {}, { [HOF]: "unlocked" });
    expect(label(card)).toBe("Ring to Open");
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith("lock", "lock", {}, { entity_id: HOF });
    // Still unlocked: "lock" ended Ring to Open at most.
    await tap(card);
    expect(call).toHaveBeenLastCalledWith(
      "nuki",
      "set_continuous_mode",
      { enable: false },
      { entity_id: HOF },
    );
    await update({ [HOF]: "locked" });
    await update({ [HOF]: "unlocked" });
    await tap(card);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: HOF });
    expect(call).toHaveBeenCalledTimes(3);
  });

  it("Opener: a lock that worked leaves nothing behind", async () => {
    const { card, call, update } = await mount(HOF, builtinOpenerHass(), {}, { [HOF]: "unlocked" });
    await tap(card);
    await update({ [HOF]: "locked" });
    await update({ [HOF]: "unlocked" });
    await tap(card);
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: HOF });
  });

  it("Opener: a configured continuous mode entity takes over", async () => {
    const hass = builtinOpenerHass();
    hass.states["input_boolean.cm"] = {
      entity_id: "input_boolean.cm",
      state: "on",
      attributes: {},
    };
    const { card, call } = await mount(
      HOF,
      hass,
      { continuous_mode_entity: "input_boolean.cm" },
      { [HOF]: "unlocked" },
    );
    expect(label(card)).toBe("Continuous mode");
    await tap(card);
    await tap(card);
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenLastCalledWith("lock", "lock", {}, { entity_id: HOF });
  });
});

describe("custom actions", () => {
  it("hands anything that is not a lock action to Home Assistant", async () => {
    const action = { action: "navigate", navigation_path: "/door" };
    const { card, call, events } = await mount(L, smartLockHass(), { tap_action: action });
    await tap(card);
    expect(call).not.toHaveBeenCalled();
    expect(events).toContainEqual({
      type: "hass-action",
      detail: { config: { entity: L, tap_action: action }, action: "tap" },
    });
  });

  it("passes extra data of a lock action on", async () => {
    const { card, call } = await mount(L, smartLockHass(), {
      tap_action: { action: "perform-action", perform_action: "lock.unlock", data: { code: "42" } },
    });
    await tap(card);
    expect(call).toHaveBeenCalledExactlyOnceWith(
      "lock",
      "unlock",
      { code: "42" },
      { entity_id: L },
    );
  });

  it("does nothing for action: none", async () => {
    const { card, call, events } = await mount(L, smartLockHass(), {
      tap_action: { action: "none" },
      double_tap_action: { action: "none" },
    });
    press(card);
    release(card);
    await settle(card, DOUBLE_TAP_MS);
    expect(call).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
});

describe("card as a button", () => {
  it("is focusable and names itself with state and door", async () => {
    const { card } = await mount(L, smartLockHass());
    const button = container(card);
    expect(button.getAttribute("role")).toBe("button");
    expect(button.getAttribute("tabindex")).toBe("0");
    expect(button.getAttribute("aria-label")).toBe("Wohnung, locked, Door closed");
  });

  it("rejects a pending_timeout that is not a positive number", () => {
    const card = document.createElement(CARD_TAG);
    const base = { type: "custom:nuki-ring-card", entity: L };
    expect(() => {
      card.setConfig({ ...base, pending_timeout: 0 });
    }).toThrow("pending_timeout");
    expect(() => {
      card.setConfig({ ...base, pending_timeout: "soon" as unknown as number });
    }).toThrow("pending_timeout");
  });

  it("drops the flash and its timer when removed from the page", async () => {
    const { card } = await mount(L, smartLockHass());
    await tap(card);
    card.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Opener: flash while continuous mode switches", () => {
  const OL = "lock.haustur";
  const OS = "sensor.nuki_haustur_state";
  const C = "switch.nuki_haustur_continuous_mode";
  const HOF = "lock.hof";
  const flash = { flash_on_action: true };

  it("flashes from online until the switch reports on", async () => {
    const { card, update } = await mount(OL, openerHass(), flash);
    await doubleTap(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Online");

    await update({ [OL]: "unlocked", [C]: "on" });
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Continuous mode");
  });

  it("flashes from Ring to Open, where only the switch changes", async () => {
    const start = { [OL]: "unlocked", [OS]: "rto active" };
    const { card, update } = await mount(OL, openerHass(), flash, start);
    await doubleTap(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Ring to Open");

    await update({ [C]: "on" });
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Continuous mode");
  });

  it("stops after the timeout when nothing answers", async () => {
    const { card } = await mount(OL, openerHass(), { ...flash, pending_timeout: 5 });
    await doubleTap(card);
    expect(flashing(card)).toBe(true);
    await settle(card, 5000);
    expect(flashing(card)).toBe(false);
  });

  it("does not flash when the option is off or never set", async () => {
    for (const config of [{}, { flash_on_action: false }]) {
      const { card, events } = await mount(OL, openerHass(), config);
      await doubleTap(card);
      expect(events.some((event) => event.type === "hass-action")).toBe(true);
      expect(flashing(card)).toBe(false);
    }
  });

  it("does not flash when continuous mode is on already", async () => {
    const start = { [OL]: "unlocked", [C]: "on" };
    const { card } = await mount(OL, openerHass(), flash, start);
    await doubleTap(card);
    expect(flashing(card)).toBe(false);
  });

  it("does not flash while the Opener cannot act", async () => {
    const { card } = await mount(OL, openerHass(), flash, { [OL]: "unavailable" });
    await doubleTap(card);
    expect(flashing(card)).toBe(false);
  });

  it("does not flash while Home Assistant still asks for confirmation", async () => {
    const { card } = await mount(OL, openerHass(), {
      ...flash,
      double_tap_action: {
        action: "perform-action",
        perform_action: "switch.turn_on",
        target: { entity_id: C },
        confirmation: true,
      },
    });
    await doubleTap(card);
    expect(flashing(card)).toBe(false);
  });

  it("does not flash for an action on something else", async () => {
    const { card } = await mount(OL, openerHass(), {
      ...flash,
      double_tap_action: {
        action: "perform-action",
        perform_action: "switch.turn_on",
        target: { entity_id: "switch.light" },
      },
    });
    await doubleTap(card);
    expect(flashing(card)).toBe(false);
  });

  it("flashes when a custom action switches continuous mode off", async () => {
    const start = { [OL]: "unlocked", [C]: "on" };
    const { card, update } = await mount(
      OL,
      openerHass(),
      {
        ...flash,
        double_tap_action: {
          action: "perform-action",
          perform_action: "switch.turn_off",
          target: { entity_id: C },
        },
      },
      start,
    );
    await doubleTap(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Continuous mode");
    await update({ [OL]: "locked", [C]: "off" });
    expect(flashing(card)).toBe(false);
  });

  it("built-in integration: flashes from online until the lock reports unlocked", async () => {
    const { card, update } = await mount(HOF, builtinOpenerHass(), flash);
    await doubleTap(card);
    expect(flashing(card)).toBe(true);
    expect(label(card)).toBe("Online");

    await update({ [HOF]: "unlocked" });
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Continuous mode");
  });

  it("built-in integration: no flash from Ring to Open, as nothing will change", async () => {
    const { card } = await mount(HOF, builtinOpenerHass(), flash, { [HOF]: "unlocked" });
    await doubleTap(card);
    expect(flashing(card)).toBe(false);
    expect(label(card)).toBe("Continuous mode");
  });
});
