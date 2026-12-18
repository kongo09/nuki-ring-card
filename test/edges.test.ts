// Corners the other test files do not reach: states the card does not know,
// entities without a name, and the debug block during an action.

import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveEntities } from "../src/discovery";
import { lookup } from "../src/localize";
import { CARD_TAG } from "../src/nuki-ring-card";
import { resolve } from "../src/resolve";
import type { HomeAssistant } from "../src/types";
import { smartLockHass } from "./fixtures";

const TYPE = `custom:${CARD_TAG}`;
const open = { state: "door opened", binary: false };

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("resolver: states it does not know", () => {
  it("an open door does not hide an unknown lock state", () => {
    expect(resolve({ deviceType: "smartlock", lock: "weird", door: open })).toMatchObject({
      ring: "unavailable",
      label: "unavailable",
      actionable: false,
      door: "open",
    });
  });

  it("with the door open, a transition the lock reports is named, without a flash", () => {
    expect(resolve({ deviceType: "smartlock", lock: "locking", door: open })).toMatchObject({
      ring: "door_open",
      label: "locking",
      flash: false,
    });
    expect(resolve({ deviceType: "smartlock", lock: "unlocking", door: open })).toMatchObject({
      ring: "door_open",
      label: "unlocking",
      flash: false,
    });
  });

  it("the Opener keeps its label while the lock entity reports a transition", () => {
    expect(resolve({ deviceType: "opener", lock: "unlocking" })).toMatchObject({
      ring: "locked",
      label: "online",
      flash: true,
    });
    expect(resolve({ deviceType: "opener", lock: "locking", door: open })).toMatchObject({
      ring: "door_open",
      label: "rto_active",
    });
  });

  it("a pending action that started from an unknown state shows the lock as it is", () => {
    expect(
      resolve({ deviceType: "smartlock", lock: "locked", pendingFrom: "weird" }),
    ).toMatchObject({ ring: "locked", label: "locked", flash: false });
  });
});

describe("discovery: entities without a name", () => {
  function nameless(registryName: string | null): HomeAssistant {
    const hass = smartLockHass();
    // The state sensor under an ID that tells nothing, so only a name can.
    const id = "sensor.nuki_wohnung_state";
    const state = hass.states[id];
    const entry = hass.entities[id];
    if (!state || !entry) throw new Error("fixture");
    hass.states = {
      ...hass.states,
      [id]: undefined,
      "sensor.x1": { ...state, entity_id: "sensor.x1", attributes: {} },
    };
    hass.entities = {
      ...hass.entities,
      [id]: undefined,
      "sensor.x1": { ...entry, entity_id: "sensor.x1", name: registryName },
    };
    return hass;
  }
  const config = { type: TYPE, entity: "lock.wohnung" };

  it("uses the name from the registry when the state has none", () => {
    expect(resolveEntities(nameless("Wohnung State"), config).state).toBe("sensor.x1");
  });

  it("leaves an entity with no name at all alone", () => {
    expect(resolveEntities(nameless(null), config).state).toBeUndefined();
  });
});

describe("lookup", () => {
  it("copes with an empty language tag", () => {
    expect(lookup({}, "door.open", "")).toBe("Door open");
    expect(lookup({}, "door.open", "-")).toBe("Door open");
  });
});

describe("debug block during an action", () => {
  it("names the pending action", async () => {
    vi.useFakeTimers();
    const card = document.createElement(CARD_TAG);
    card.setConfig({ type: TYPE, entity: "lock.wohnung", debug: true });
    card.hass = smartLockHass();
    document.body.append(card);
    await card.updateComplete;

    const container = card.shadowRoot?.querySelector(".ring-area");
    container?.dispatchEvent(new MouseEvent("pointerdown", { button: 0 }));
    container?.dispatchEvent(new MouseEvent("pointerup"));
    await vi.advanceTimersByTimeAsync(300);
    await card.updateComplete;
    const text = card.shadowRoot?.querySelector(".debug pre")?.textContent ?? "";
    expect(text).toContain("label: unlocking, flash: true");
    expect(text).toContain("pending: unlock from locked");
  });
});
