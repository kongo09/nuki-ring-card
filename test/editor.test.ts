// The visual editor form, the card picker and the debug block (spec section
// 5, acceptance criterion 6).

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertConfig,
  configForm,
  entitySuggestion,
  pageLanguage,
  stubConfig,
  type FormSchema,
} from "../src/editor";
import { CARD_TAG, CARD_VERSION, NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import { builtinHass, merge, openerHass, setStates, smartLockHass } from "./fixtures";

const TYPE = `custom:${CARD_TAG}`;

/** Every field of the form, with the panel it sits in. */
function fields(schema: readonly FormSchema[], panel = ""): { name: string; panel: string }[] {
  return schema.flatMap((item) =>
    item.schema
      ? fields(item.schema, item.type === "expandable" && !item.flatten ? item.name : panel)
      : [{ name: item.name, panel }],
  );
}

/** lock.keller from an integration that is not a Nuki one. */
function otherLock(): HomeAssistant {
  const hass = builtinHass();
  const entry = hass.entities["lock.keller"];
  if (!entry) throw new Error("fixture");
  hass.entities = { "lock.keller": { ...entry, platform: "template", device_id: undefined } };
  return hass;
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.lang = "";
});

describe("form", () => {
  const form = configForm("en");
  const all = fields(form.schema);

  it("has a field for every option of the config", () => {
    // Typed against the config, so a new option without a field fails here.
    const options: Record<keyof Omit<NukiRingCardConfig, "type" | "labels">, true> = {
      entity: true,
      name: true,
      device_type: true,
      state_entity: true,
      door_entity: true,
      continuous_mode_entity: true,
      flash_on_action: true,
      pending_timeout: true,
      show_door_line: true,
      tap_action: true,
      double_tap_action: true,
      hold_action: true,
      debug: true,
    };
    const top = all.filter((field) => field.panel === "").map((field) => field.name);
    expect(top.sort()).toEqual(Object.keys(options).sort());
  });

  it("offers only locks, and requires one", () => {
    expect(form.schema[0]).toEqual({
      name: "entity",
      required: true,
      selector: { entity: { filter: { domain: "lock" } } },
    });
  });

  it("offers all three actions with Home Assistant's action picker", () => {
    const panel = form.schema.find((item) => item.name === "interactions");
    expect(panel?.flatten).toBe(true);
    expect(panel?.schema).toEqual([
      { name: "tap_action", selector: { ui_action: {} } },
      { name: "double_tap_action", selector: { ui_action: {} } },
      { name: "hold_action", selector: { ui_action: {} } },
    ]);
  });

  it("writes the ring texts under labels, one field per word", () => {
    const labels = all.filter((field) => field.panel === "labels").map((field) => field.name);
    expect(labels).toHaveLength(14);
    expect(labels).toContain("rto_active");
    expect(form.schema.find((item) => item.name === "labels")?.flatten).toBeUndefined();
  });

  it("names every field: its own words, or Home Assistant's", () => {
    const own = all.filter((field) => form.computeLabel({ name: field.name }) !== undefined);
    const left = all.filter((field) => !own.includes(field)).map((field) => field.name);
    // Home Assistant has these in every language.
    expect(left.sort()).toEqual([
      "double_tap_action",
      "entity",
      "hold_action",
      "name",
      "tap_action",
    ]);
    expect(form.computeLabel({ name: "state_entity" })).toBe("State sensor");
    expect(form.computeLabel({ name: "rto_active" })).toBe("Ring to Open");
  });

  it("explains the defaults", () => {
    expect(form.computeHelper({ name: "flash_on_action" })).toBe(
      "If never set: on for a Smart Lock, off for an Opener.",
    );
    expect(form.computeHelper({ name: "double_tap_action" })).toContain("continuous mode");
    expect(form.computeHelper({ name: "entity" })).toBeUndefined();
    expect(form.computeHelper({ name: "locked" })).toBeUndefined();
  });

  it("is in the user's language", () => {
    const german = configForm("de");
    expect(german.computeLabel({ name: "door_entity" })).toBe("Türsensor");
    expect(german.schema.find((item) => item.name === "labels")?.title).toBe("Text im Ring");
    const select = fields(german.schema).length;
    expect(select).toBe(all.length);
  });

  it("is what the card hands to Home Assistant", () => {
    document.documentElement.lang = "de";
    const fromCard = NukiRingCard.getConfigForm();
    expect(fromCard.computeLabel({ name: "device_type" })).toBe("Gerätetyp");
    expect(fields(fromCard.schema)).toEqual(all);
  });
});

describe("pageLanguage", () => {
  it("reads Home Assistant's root element, then the document, then English", () => {
    expect(pageLanguage()).toBe("en");
    document.documentElement.lang = "fr";
    expect(pageLanguage()).toBe("fr");
    const root = document.createElement("home-assistant") as HTMLElement & { hass?: unknown };
    root.hass = { language: "de" };
    document.body.append(root);
    expect(pageLanguage()).toBe("de");
  });
});

describe("assertConfig", () => {
  const ok = (config: Record<string, unknown>) => {
    expect(() => {
      assertConfig({ type: TYPE, entity: "lock.a", ...config });
    }).not.toThrow();
  };
  const bad = (config: Record<string, unknown>, message: string) => {
    expect(() => {
      assertConfig({ type: TYPE, entity: "lock.a", ...config });
    }).toThrow(message);
  };

  it("accepts everything the form can write", () => {
    ok({});
    ok({
      name: "Flat",
      device_type: "opener",
      state_entity: "sensor.s",
      door_entity: "binary_sensor.d",
      continuous_mode_entity: "switch.c",
      show_door_line: false,
      flash_on_action: true,
      pending_timeout: 10,
      debug: true,
      tap_action: { action: "more-info" },
      double_tap_action: { action: "none" },
      hold_action: { action: "perform-action", perform_action: "lock.open" },
      labels: { locked: "zu", unlocked: undefined, open: null },
    });
  });

  it("sends configs the form would damage to the YAML editor", () => {
    bad({ entity: ["lock.a"] }, "entity must be text");
    bad({ name: 5 }, "name must be text");
    bad({ show_door_line: "yes" }, "show_door_line must be true or false");
    bad({ device_type: "bridge" }, "device_type must be auto, smartlock or opener");
    bad({ pending_timeout: "30" }, "pending_timeout must be a number");
    bad({ tap_action: "toggle" }, "tap_action must be an action");
    bad({ hold_action: ["x"] }, "hold_action must be an action");
    bad({ labels: "zu" }, "labels must be a list of texts");
    bad({ labels: { door_open: "offen" } }, "labels.door_open must be one of the card's labels");
    bad({ labels: { locked: 1 } }, "labels.locked must be text");
  });
});

describe("card picker", () => {
  it("starts with a Nuki lock when the home has one", () => {
    const hass = merge(otherLock(), smartLockHass());
    // lock.keller comes first in the list; lock.wohnung is the Nuki.
    expect(stubConfig(hass, ["light.a", "lock.keller", "lock.wohnung"])).toEqual({
      entity: "lock.wohnung",
      show_door_line: true,
      flash_on_action: true,
    });
  });

  it("writes the Opener's flash default out, so the toggle shows it", () => {
    expect(stubConfig(openerHass(), [], ["lock.haustur"])).toEqual({
      entity: "lock.haustur",
      show_door_line: true,
      flash_on_action: false,
    });
  });

  it("takes any lock when there is no Nuki, also from the states", () => {
    expect(stubConfig(otherLock()).entity).toBe("lock.keller");
    expect(NukiRingCard.getStubConfig(builtinHass(), ["lock.keller"], []).entity).toBe(
      "lock.keller",
    );
  });

  it("gives an empty card to fill in when the home has no lock", async () => {
    const hass: HomeAssistant = { ...builtinHass(), states: {}, entities: {} };
    const stub = stubConfig(hass, ["light.a"], ["sun.sun"]);
    expect(stub).toEqual({ entity: "", show_door_line: true });

    const card = document.createElement(CARD_TAG);
    card.setConfig({ type: TYPE, ...stub });
    card.hass = hass;
    document.body.append(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".label")?.textContent.trim()).toBe("Not found");
  });

  it("is listed with a preview, a help link and a suggestion", () => {
    const entry = window.customCards?.find((card) => card.type === CARD_TAG);
    expect(entry).toMatchObject({
      name: "Nuki Ring Card",
      preview: true,
      documentationURL: "https://github.com/kongo09/nuki-ring-card",
    });
    expect(entry?.getEntitySuggestion?.(smartLockHass(), "lock.wohnung")).toEqual({
      config: { type: TYPE, entity: "lock.wohnung", show_door_line: true, flash_on_action: true },
    });
  });

  it("suggests itself for Nuki locks only", () => {
    expect(entitySuggestion(smartLockHass(), "sensor.nuki_wohnung_state", TYPE)).toBeNull();
    expect(entitySuggestion(smartLockHass(), "lock.unknown", TYPE)).toBeNull();
    // A template lock: not a Nuki.
    expect(entitySuggestion(otherLock(), "lock.keller", TYPE)).toBeNull();
    // The built-in nuki integration.
    expect(entitySuggestion(builtinHass(), "lock.keller", TYPE)?.config.entity).toBe("lock.keller");

    // Another integration, recognised by the device.
    const other = otherLock();
    const entry = other.entities["lock.keller"];
    if (!entry) throw new Error("fixture");
    other.entities = { "lock.keller": { ...entry, platform: "mqtt", device_id: "d1" } };
    other.devices = { d1: { id: "d1", manufacturer: "Nuki Home Solutions", model: "Smart Lock" } };
    expect(entitySuggestion(other, "lock.keller", TYPE)).not.toBeNull();
    other.devices = { d1: { id: "d1", manufacturer: "Acme", model: "Bolt" } };
    expect(entitySuggestion(other, "lock.keller", TYPE)).toBeNull();
  });
});

describe("debug option", () => {
  async function mount(hass: HomeAssistant, config: Partial<NukiRingCardConfig>) {
    const card = document.createElement(CARD_TAG);
    card.setConfig({ type: TYPE, entity: "lock.wohnung", ...config });
    card.hass = hass;
    document.body.append(card);
    await card.updateComplete;
    return card;
  }
  const block = (card: NukiRingCard) => card.shadowRoot?.querySelector(".debug pre")?.textContent;

  it("is off unless asked for", async () => {
    const card = await mount(smartLockHass(), {});
    expect(card.shadowRoot?.querySelector(".debug")).toBeNull();
  });

  it("shows what the card found and resolved", async () => {
    const hass = { ...smartLockHass(), config: { version: "2026.12.1" }, language: "en" };
    setStates(hass, { "sensor.nuki_wohnung_door_state": "door opened" });
    const card = await mount(hass, { debug: true, door_entity: "sensor.nuki_wohnung_door_state" });
    expect(block(card)).toBe(
      [
        `nuki-ring-card ${CARD_VERSION}`,
        "Home Assistant 2026.12.1, language en",
        "entity: lock.wohnung = locked",
        "integration: nuki_ng, model: Nuki Smart Lock",
        "device_type: smartlock (config: auto)",
        "state_entity: sensor.nuki_wohnung_state = locked (found)",
        "door_entity: sensor.nuki_wohnung_door_state = door opened (config)",
        "continuous_mode_entity: none",
        "ring: door_open, label: locked, flash: false",
        "door: open, warning: false",
        "actionable: true, toggle: unlock",
        "pending: none",
        "continuous mode remembered by the card: no",
      ].join("\n"),
    );
  });

  it("copes with a lock it knows nothing about", async () => {
    const hass: HomeAssistant = { ...builtinHass(), states: {}, entities: {} };
    const card = await mount(hass, { debug: true, entity: "lock.gone" });
    expect(block(card)).toContain("entity: lock.gone = (no state)");
    expect(block(card)).toContain("integration: ?, model: ?");
    expect(block(card)).toContain("Home Assistant ?, language ?");
  });

  it("copies the text, without acting on the lock", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const call = vi.fn(() => Promise.resolve());
    const card = await mount({ ...smartLockHass(), callService: call }, { debug: true });
    const button = card.shadowRoot?.querySelector<HTMLButtonElement>(".debug button");
    expect(button?.textContent.trim()).toBe("Copy");

    button?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, composed: true }));
    button?.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, composed: true }));
    button?.click();
    await vi.advanceTimersByTimeAsync(500);
    await card.updateComplete;
    expect(writeText).toHaveBeenCalledExactlyOnceWith(block(card));
    expect(button?.textContent.trim()).toBe("Copied");
    expect(call).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    await card.updateComplete;
    expect(button?.textContent.trim()).toBe("Copy");
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stays quiet when the browser has no clipboard", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: () => Promise.reject(new Error("denied")) },
    });
    const card = await mount(smartLockHass(), { debug: true });
    const button = card.shadowRoot?.querySelector<HTMLButtonElement>(".debug button");
    button?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await card.updateComplete;
    expect(button?.textContent.trim()).toBe("Copy");
    vi.unstubAllGlobals();
  });
});
