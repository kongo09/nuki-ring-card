import { describe, expect, it } from "vitest";
import {
  actionFor,
  confirmationFor,
  endsWithCall,
  GESTURE_CHOICES,
  hasAction,
  isGestureChoice,
  lockActionOf,
  serviceData,
  startsContinuous,
  switchesContinuous,
  willChange,
} from "../src/actions";
import type { ActionConfig, NukiRingCardConfig } from "../src/types";

const config = (extra: Partial<NukiRingCardConfig> = {}): NukiRingCardConfig => ({
  type: "custom:nuki-ring-card",
  entity: "lock.wohnung",
  ...extra,
});
const perform = (name: string, extra: Partial<ActionConfig> = {}): ActionConfig => ({
  action: "perform-action",
  perform_action: name,
  ...extra,
});

describe("defaults (spec 3.4)", () => {
  it("Smart Lock: tap toggles, hold unlatches, double tap does nothing", () => {
    expect(actionFor(config(), "smartlock", "tap")).toEqual({ action: "toggle" });
    expect(hasAction(actionFor(config(), "smartlock", "double_tap"))).toBe(false);
    // A continuous mode entity means nothing on a Smart Lock.
    expect(hasAction(actionFor(config(), "smartlock", "double_tap", "switch.x"))).toBe(false);
    expect(actionFor(config(), "smartlock", "hold")).toEqual(perform("lock.open"));
  });

  it("Opener: tap toggles, double tap starts continuous mode, hold buzzes", () => {
    expect(actionFor(config(), "opener", "tap")).toEqual({ action: "toggle" });
    expect(actionFor(config(), "opener", "double_tap", "switch.c")).toEqual({
      action: "perform-action",
      perform_action: "switch.turn_on",
      target: { entity_id: "switch.c" },
    });
    // No continuous mode entity: nothing to switch.
    expect(hasAction(actionFor(config(), "opener", "double_tap"))).toBe(false);
    expect(actionFor(config(), "opener", "hold")).toEqual(perform("lock.open"));
  });

  it("Opener on the built-in integration: double tap uses its continuous mode action", () => {
    expect(actionFor(config(), "opener", "double_tap", undefined, "lock.hof")).toEqual({
      action: "perform-action",
      perform_action: "nuki.set_continuous_mode",
      data: { enable: true },
      target: { entity_id: "lock.hof" },
    });
    // A switch, where there is one, comes first.
    expect(actionFor(config(), "opener", "double_tap", "switch.c", "lock.hof")).toMatchObject({
      perform_action: "switch.turn_on",
    });
    expect(hasAction(actionFor(config(), "smartlock", "double_tap", undefined, "lock.hof"))).toBe(
      false,
    );
  });

  it("the config replaces a default", () => {
    const custom = config({
      tap_action: { action: "more-info" },
      hold_action: { action: "none" },
    });
    expect(actionFor(custom, "smartlock", "tap")).toEqual({ action: "more-info" });
    expect(hasAction(actionFor(custom, "smartlock", "hold"))).toBe(false);
    expect(hasAction(actionFor(custom, "smartlock", "double_tap"))).toBe(false);
  });
});

describe("a gesture's action picked from the list", () => {
  const more: ActionConfig = { action: "more-info" };

  it.each([
    ["lock", perform("lock.lock")],
    ["unlock", perform("lock.unlock")],
    ["open", perform("lock.open")],
    ["toggle", { action: "toggle" }],
    ["none", { action: "none" }],
  ] as const)("%s", (choice, expected) => {
    expect(actionFor(config({ double_tap: choice }), "smartlock", "double_tap")).toEqual(expected);
  });

  it("continuous mode on, where the device has it", () => {
    const hold = config({ hold: "continuous" });
    expect(actionFor(hold, "opener", "hold", "switch.c")).toMatchObject({
      perform_action: "switch.turn_on",
    });
    expect(actionFor(hold, "opener", "hold", undefined, "lock.hof")).toMatchObject({
      perform_action: "nuki.set_continuous_mode",
    });
    expect(hasAction(actionFor(hold, "smartlock", "hold"))).toBe(false);
  });

  it("the list decides, also against a custom action", () => {
    const both = config({ tap: "unlock", tap_action: more });
    expect(actionFor(both, "smartlock", "tap")).toEqual(perform("lock.unlock"));
    expect(actionFor(config({ hold: "default", hold_action: more }), "smartlock", "hold")).toEqual(
      perform("lock.open"),
    );
  });

  it("custom is the action from the config, or the default without one", () => {
    expect(actionFor(config({ tap: "custom", tap_action: more }), "smartlock", "tap")).toEqual(
      more,
    );
    expect(actionFor(config({ tap: "custom" }), "smartlock", "tap")).toEqual({ action: "toggle" });
  });

  it("knows its choices", () => {
    expect(GESTURE_CHOICES).toEqual([
      "default",
      "toggle",
      "lock",
      "unlock",
      "open",
      "continuous",
      "none",
      "custom",
    ]);
    expect(isGestureChoice("open")).toBe(true);
    expect(isGestureChoice("nothing")).toBe(false);
    expect(isGestureChoice("toString")).toBe(false);
    expect(isGestureChoice(undefined)).toBe(false);
  });
});

describe("a gesture that asks first", () => {
  it("adds a confirmation to the default, a choice and a custom action", () => {
    expect(actionFor(config({ hold_confirmation: true }), "smartlock", "hold")).toEqual(
      perform("lock.open", { confirmation: true }),
    );
    expect(
      actionFor(config({ tap: "unlock", tap_confirmation: true }), "smartlock", "tap"),
    ).toEqual(perform("lock.unlock", { confirmation: true }));
    const custom = config({ tap_action: { action: "navigate" }, tap_confirmation: true });
    expect(actionFor(custom, "smartlock", "tap")).toEqual({
      action: "navigate",
      confirmation: true,
    });
  });

  it("asks for that gesture only, and not when switched off", () => {
    const hold = config({ hold_confirmation: true, tap_confirmation: false });
    expect(actionFor(hold, "smartlock", "tap")).toEqual({ action: "toggle" });
  });

  it("leaves an action alone that says itself whether it asks", () => {
    const text = { text: "Sicher?" };
    const own = config({
      hold_action: perform("lock.open", { confirmation: text }),
      tap_action: perform("lock.lock", { confirmation: false }),
      hold_confirmation: true,
      tap_confirmation: true,
    });
    expect(actionFor(own, "smartlock", "hold").confirmation).toBe(text);
    expect(actionFor(own, "smartlock", "tap").confirmation).toBe(false);
  });

  it("has nothing to ask about when the gesture does nothing", () => {
    const none = config({ double_tap_confirmation: true });
    expect(actionFor(none, "smartlock", "double_tap")).toEqual({ action: "none" });
  });
});

describe("lockActionOf", () => {
  const LOCK = "lock.wohnung";
  it.each([
    [{ action: "toggle" }, "toggle"],
    [perform("lock.lock"), "lock"],
    [perform("lock.unlock"), "unlock"],
    [perform("lock.open"), "open"],
    [{ action: "call-service", service: "lock.open" }, "open"],
    [perform("lock.open", { target: { entity_id: LOCK } }), "open"],
    [perform("lock.open", { target: { entity_id: [LOCK] } }), "open"],
    [perform("lock.open", { data: { entity_id: LOCK } }), "open"],
    [{ action: "call-service", service: "lock.lock", service_data: { entity_id: LOCK } }, "lock"],
  ] as [ActionConfig, string][])("%j is %s on the card's lock", (action, expected) => {
    expect(lockActionOf(action, LOCK)).toBe(expected);
  });

  it.each([
    [{ action: "more-info" }],
    [{ action: "navigate", navigation_path: "/door" }],
    [{ action: "none" }],
    [perform("light.turn_on")],
    [perform("lock.open", { target: { entity_id: "lock.other" } })],
    [perform("lock.open", { target: { entity_id: [LOCK, "lock.other"] } })],
    [{ action: "perform-action" }],
  ] as [ActionConfig][])("%j is left to Home Assistant", (action) => {
    expect(lockActionOf(action, LOCK)).toBeUndefined();
  });
});

describe("startsContinuous", () => {
  const on = (extra: Partial<ActionConfig> = {}) =>
    perform("nuki.set_continuous_mode", { data: { enable: true }, ...extra });

  it("knows the default action and its spellings", () => {
    expect(startsContinuous(on({ target: { entity_id: "lock.hof" } }), "lock.hof")).toBe(true);
    expect(
      startsContinuous(on({ target: { entity_id: ["lock.a", "lock.hof"] } }), "lock.hof"),
    ).toBe(true);
    expect(startsContinuous(on(), "lock.hof")).toBe(true);
    expect(
      startsContinuous(
        {
          action: "call-service",
          service: "nuki.set_continuous_mode",
          service_data: { enable: true, entity_id: "lock.hof" },
        },
        "lock.hof",
      ),
    ).toBe(true);
  });

  it("is not fooled by other actions", () => {
    expect(startsContinuous(on({ target: { entity_id: "lock.other" } }), "lock.hof")).toBe(false);
    expect(
      startsContinuous(
        perform("nuki.set_continuous_mode", { data: { enable: false } }),
        "lock.hof",
      ),
    ).toBe(false);
    expect(startsContinuous(perform("nuki.set_continuous_mode"), "lock.hof")).toBe(false);
    expect(startsContinuous(perform("lock.unlock"), "lock.hof")).toBe(false);
    expect(startsContinuous({ action: "navigate", navigation_path: "/x" }, "lock.hof")).toBe(false);
  });
});

describe("serviceData", () => {
  it("keeps extra data and drops the entity", () => {
    expect(
      serviceData(perform("lock.open", { data: { code: "1234", entity_id: "lock.x" } })),
    ).toEqual({ code: "1234" });
    expect(serviceData({ action: "toggle" })).toEqual({});
    expect(
      serviceData({ action: "call-service", service: "lock.lock", service_data: { code: "1" } }),
    ).toEqual({ code: "1" });
  });
});

describe("confirmationFor", () => {
  it("asks only when the action says so", () => {
    expect(confirmationFor({ action: "toggle" }, "u1")).toBeUndefined();
    expect(confirmationFor({ action: "toggle", confirmation: false }, "u1")).toBeUndefined();
    expect(confirmationFor({ action: "toggle", confirmation: true }, "u1")).toEqual({});
  });

  it("passes on a custom text", () => {
    expect(confirmationFor({ action: "toggle", confirmation: { text: "Really?" } }, "u1")).toEqual({
      text: "Really?",
    });
  });

  it("skips exempt users", () => {
    const action: ActionConfig = {
      action: "toggle",
      confirmation: { exemptions: [{ user: "u1" }] },
    };
    expect(confirmationFor(action, "u1")).toBeUndefined();
    expect(confirmationFor(action, "u2")).toEqual({ text: undefined });
    expect(confirmationFor(action, undefined)).toEqual({ text: undefined });
  });
});

describe("willChange", () => {
  it.each([
    ["lock", "unlocked", true],
    ["lock", "locked", false],
    ["unlock", "locked", true],
    ["unlock", "unlocked", false],
    ["open", "locked", true],
    ["open", "unlocked", true],
  ] as const)("%s from %s: %s", (action, state, expected) => {
    expect(willChange(action, state)).toBe(expected);
  });
});

describe("endsWithCall", () => {
  it.each([
    ["open", "unlocked", "nuki_ng", true],
    // The lock entity will report the change.
    ["open", "locked", "nuki_ng", false],
    ["lock", "unlocked", "nuki_ng", false],
    ["unlock", "locked", "nuki_ng", false],
    // The built-in integration does not wait for the Bridge.
    ["open", "unlocked", "nuki", false],
    ["open", "unlocked", undefined, false],
  ] as const)("%s from %s with %s: %s", (action, state, integration, expected) => {
    expect(endsWithCall(action, state, integration)).toBe(expected);
  });
});

describe("switchesContinuous", () => {
  const C = "switch.nuki_haustur_continuous_mode";
  const act = (perform_action: string, extra: Partial<ActionConfig> = {}): ActionConfig => ({
    action: "perform-action",
    perform_action,
    ...extra,
  });

  it("recognises the switch being turned on or off", () => {
    expect(switchesContinuous(act("switch.turn_on", { target: { entity_id: C } }), C)).toBe("on");
    expect(switchesContinuous(act("switch.turn_off", { target: { entity_id: [C] } }), C)).toBe(
      "off",
    );
    expect(switchesContinuous(act("homeassistant.turn_on", { data: { entity_id: C } }), C)).toBe(
      "on",
    );
    expect(
      switchesContinuous(
        { action: "call-service", service: "switch.turn_off", service_data: { entity_id: C } },
        C,
      ),
    ).toBe("off");
  });

  it("is undefined for anything else", () => {
    expect(switchesContinuous({ action: "toggle" }, C)).toBeUndefined();
    expect(
      switchesContinuous(act("switch.toggle", { target: { entity_id: C } }), C),
    ).toBeUndefined();
    expect(switchesContinuous(act("switch.turn_on"), C)).toBeUndefined();
    expect(
      switchesContinuous(act("switch.turn_on", { target: { entity_id: "switch.light" } }), C),
    ).toBeUndefined();
    expect(
      switchesContinuous(act("switch.turn_on", { target: { entity_id: [C, "switch.light"] } }), C),
    ).toBeUndefined();
    expect(switchesContinuous({ action: "perform-action" }, C)).toBeUndefined();
  });
});
