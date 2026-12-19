// The visual editor form, the card picker and the debug block (spec section
// 5, acceptance criterion 6).

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertConfig,
  configForm,
  entitySuggestion,
  formData,
  formDevice,
  gestureChoices,
  pageLanguage,
  stubConfig,
  type FormSchema,
} from "../src/editor";
import { CARD_TAG, CARD_VERSION, NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import {
  builtinHass,
  builtinOpenerHass,
  merge,
  openerHass,
  setStates,
  smartLockHass,
} from "./fixtures";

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
  // Every list on "custom": the form with all its fields.
  const ALL_CUSTOM = { tap: "custom", double_tap: "custom", hold: "custom", name_tap: "custom" };
  const full = configForm("en", undefined, ALL_CUSTOM);
  const all = fields(full.schema);

  it("has a field for every option of the config", () => {
    // Typed against the config, so a new option without a field fails here.
    // The grid size has its own tab in Home Assistant's dialog.
    type Own = Omit<NukiRingCardConfig, "type" | "labels" | "grid_options" | "layout_options">;
    const options: Record<keyof Own, true> = {
      entity: true,
      name: true,
      device_type: true,
      state_entity: true,
      door_entity: true,
      continuous_mode_entity: true,
      flash_on_action: true,
      pending_timeout: true,
      show_door_line: true,
      tap: true,
      double_tap: true,
      hold: true,
      tap_confirmation: true,
      double_tap_confirmation: true,
      hold_confirmation: true,
      tap_action: true,
      double_tap_action: true,
      hold_action: true,
      name_tap: true,
      name_tap_action: true,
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

  const interactions = form.schema.find((item) => item.name === "interactions");

  const rows = (of: ReturnType<typeof configForm>) =>
    of.schema.find((item) => item.name === "interactions")?.schema ?? [];
  const names = (of: ReturnType<typeof configForm>) => rows(of).map((item) => item.name);
  const PLAIN = [
    "tap",
    "tap_confirmation",
    "double_tap",
    "double_tap_confirmation",
    "hold",
    "hold_confirmation",
    "name_tap",
  ];

  it("offers a list of lock actions and a switch to ask first, per gesture, stacked", () => {
    expect(interactions?.flatten).toBe(true);
    // One below the other, on every screen: no row is shared.
    expect(names(form)).toEqual(PLAIN);
    expect(rows(form).every((row) => row.type === undefined)).toBe(true);
    for (const gesture of ["tap", "double_tap", "hold"]) {
      const list = rows(form).find((row) => row.name === gesture);
      const ask = rows(form).find((row) => row.name === `${gesture}_confirmation`);
      expect(ask?.selector).toEqual({ boolean: {} });
      const select = list?.selector?.select as { options: { value: string; label: string }[] };
      // A Smart Lock: no continuous mode.
      expect(select.options.map((option) => option.value)).toEqual([
        "default",
        "toggle",
        "lock",
        "unlock",
        "open",
        "none",
        "custom",
      ]);
      expect(select.options[3]?.label).toBe("Unlock");
    }
  });

  it("offers a list for a tap on the name, the same for every device", () => {
    const list = rows(form).find((row) => row.name === "name_tap");
    const select = list?.selector?.select as { options: { value: string; label: string }[] };
    expect(select.options).toEqual([
      { value: "more-info", label: "Show details" },
      { value: "ring", label: "Same as the ring" },
      { value: "none", label: "Nothing" },
      { value: "custom", label: "Custom action" },
    ]);
    const opener = configForm("en", { deviceType: "opener", open: true, continuous: true });
    expect(rows(opener).find((row) => row.name === "name_tap")).toEqual(list);
    expect(form.computeLabel({ name: "name_tap" })).toBe("On tap on the name");
    expect(form.computeLabel({ name: "name_tap_action" })).toBe("Tap on the name");
    expect(form.computeHelper({ name: "name_tap" })).toContain("Default: show details.");
  });

  it("shows no action picker while no list says custom", () => {
    const other = configForm("en", undefined, { tap: "unlock", hold: "none", name_tap: "ring" });
    expect(names(other)).toEqual(PLAIN);
  });

  it("shows Home Assistant's action picker right below a list that says custom", () => {
    // The list, its picker, then "Ask first".
    const one = configForm("en", undefined, { double_tap: "custom" });
    expect(names(one)).toEqual([
      "tap",
      "tap_confirmation",
      "double_tap",
      "double_tap_action",
      "double_tap_confirmation",
      "hold",
      "hold_confirmation",
      "name_tap",
    ]);
    const name = configForm("en", undefined, { name_tap: "custom" });
    expect(names(name)).toEqual([...PLAIN, "name_tap_action"]);

    expect(names(full)).toEqual([
      "tap",
      "tap_action",
      "tap_confirmation",
      "double_tap",
      "double_tap_action",
      "double_tap_confirmation",
      "hold",
      "hold_action",
      "hold_confirmation",
      "name_tap",
      "name_tap_action",
    ]);
    // A top-level option of the card, with Home Assistant's own picker.
    expect(rows(full)[1]).toEqual({ name: "tap_action", selector: { ui_action: {} } });
  });

  it("reads an action without a choice as custom, as the card does", () => {
    const old = { type: TYPE, entity: "lock.a", hold_action: { action: "none" } };
    expect(formData(old)).toEqual({ ...old, hold: "custom" });
    const name = { type: TYPE, entity: "lock.a", name_tap_action: { action: "none" } };
    expect(formData(name)).toEqual({ ...name, name_tap: "custom" });
    // The list decides; and nothing is added without an action.
    const chosen = { type: TYPE, entity: "lock.a", tap: "lock", tap_action: { action: "none" } };
    expect(formData(chosen)).toEqual(chosen);
    expect(formData({ type: TYPE, entity: "lock.a" })).toEqual({ type: TYPE, entity: "lock.a" });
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
    expect(form.computeLabel({ name: "double_tap" })).toBe("On double tap");
    expect(form.computeLabel({ name: "hold_confirmation" })).toBe("Ask first");
    expect(form.computeLabel({ name: "rto_active" })).toBe("Ring to Open");
  });

  it("explains the defaults", () => {
    expect(form.computeHelper({ name: "flash_on_action" })).toBe(
      "If never set: on for a Smart Lock, off for an Opener.",
    );
    expect(form.computeHelper({ name: "double_tap" })).toBe("Default: nothing.");
    expect(form.computeHelper({ name: "double_tap_action" })).toBeUndefined();
    expect(form.computeHelper({ name: "tap_confirmation" })).toBeUndefined();
    expect(form.computeHelper({ name: "entity" })).toBeUndefined();
    expect(form.computeHelper({ name: "locked" })).toBeUndefined();
  });

  it("is in the user's language", () => {
    const german = configForm("de");
    expect(german.computeLabel({ name: "door_entity" })).toBe("Türsensor");
    expect(german.schema.find((item) => item.name === "labels")?.title).toBe("Text im Ring");
    expect(fields(german.schema)).toHaveLength(fields(form.schema).length);
  });
});

describe("form for the chosen device", () => {
  const TYPE_ENTITY = { type: TYPE, entity: "lock.haustur" };
  const flat = (schema: readonly FormSchema[]): FormSchema[] =>
    schema.flatMap((item) => (item.schema ? flat(item.schema) : [item]));
  const options = (form: ReturnType<typeof configForm>, gesture: string) => {
    const field = flat(form.schema).find((item) => item.name === gesture);
    const select = field?.selector?.select as { options: { value: string; label: string }[] };
    return select.options;
  };

  it("reads the device from the lock: type, open, continuous mode", () => {
    expect(formDevice(smartLockHass(), { type: TYPE, entity: "lock.wohnung" })).toEqual({
      deviceType: "smartlock",
      open: true,
      continuous: false,
    });
    // nuki_ng: a switch. Built-in: an action on the lock.
    expect(formDevice(openerHass(), TYPE_ENTITY).continuous).toBe(true);
    expect(formDevice(builtinOpenerHass(), { type: TYPE, entity: "lock.hof" })).toEqual({
      deviceType: "opener",
      open: true,
      continuous: true,
    });
    // An Opener by the config only: nothing to switch continuous mode with.
    const other = { type: TYPE, entity: "lock.keller", device_type: "opener" as const };
    expect(formDevice(otherLock(), other).continuous).toBe(false);
    // Continuous mode is the Opener's alone.
    const asLock = { ...TYPE_ENTITY, device_type: "smartlock" as const };
    expect(formDevice(openerHass(), asLock).continuous).toBe(false);
  });

  it("leaves out opening for a lock that cannot open", () => {
    const hass = smartLockHass();
    const lock = hass.states["lock.wohnung"];
    if (!lock) throw new Error("fixture");
    lock.attributes.supported_features = 0;
    expect(formDevice(hass, { type: TYPE, entity: "lock.wohnung" }).open).toBe(false);
    lock.attributes.supported_features = 1;
    expect(formDevice(hass, { type: TYPE, entity: "lock.wohnung" }).open).toBe(true);
    // A lock that is not there: assume it can.
    expect(formDevice(hass, { type: TYPE, entity: "lock.gone" }).open).toBe(true);
  });

  it("offers only what the device can do", () => {
    const lock = { deviceType: "smartlock", open: true, continuous: false } as const;
    expect(gestureChoices(lock)).not.toContain("continuous");
    expect(gestureChoices({ ...lock, open: false })).toEqual([
      "default",
      "toggle",
      "lock",
      "unlock",
      "none",
      "custom",
    ]);
    const opener = { deviceType: "opener", open: true, continuous: true } as const;
    expect(gestureChoices(opener)).toContain("continuous");
    expect(gestureChoices({ ...opener, continuous: false })).not.toContain("continuous");
  });

  it("keeps a choice the config already has, so the form shows it", () => {
    const lock = { deviceType: "smartlock", open: false, continuous: false } as const;
    expect(gestureChoices(lock, "continuous")).toContain("continuous");
    const form = configForm("en", lock, { hold: "open" });
    expect(options(form, "hold").map((option) => option.value)).toContain("open");
    expect(options(form, "tap").map((option) => option.value)).not.toContain("open");
  });

  it("names the Opener's actions as what they are there", () => {
    const form = configForm("en", { deviceType: "opener", open: true, continuous: true });
    expect(options(form, "tap")).toEqual([
      { value: "default", label: "Default" },
      { value: "toggle", label: "Ring to Open on or off" },
      { value: "lock", label: "Ring to Open off" },
      { value: "unlock", label: "Ring to Open on" },
      { value: "open", label: "Trigger the door opener" },
      { value: "continuous", label: "Continuous mode on" },
      { value: "none", label: "Nothing" },
      { value: "custom", label: "Custom action" },
    ]);
    expect(form.computeHelper({ name: "tap" })).toBe("Default: Ring to Open on or off.");
    expect(form.computeHelper({ name: "double_tap" })).toBe("Default: continuous mode on.");
    expect(form.computeHelper({ name: "hold" })).toBe("Default: trigger the door opener.");

    const german = configForm("de", { deviceType: "opener", open: true, continuous: true });
    expect(options(german, "hold")[4]?.label).toBe("Türöffner betätigen");
  });

  it("says that a double tap does nothing on an Opener without continuous mode", () => {
    const form = configForm("en", { deviceType: "opener", open: true, continuous: false });
    expect(form.computeHelper({ name: "double_tap" })).toBe("Default: nothing.");
    expect(form.computeHelper({ name: "tap" })).toBe("Default: Ring to Open on or off.");
  });

  it("names the Smart Lock's defaults", () => {
    const form = configForm("en");
    expect(form.computeHelper({ name: "tap" })).toBe("Default: lock or unlock.");
    expect(form.computeHelper({ name: "hold" })).toBe("Default: unlatch.");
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
      tap: "custom",
      double_tap: "unlock",
      hold: "default",
      tap_confirmation: false,
      hold_confirmation: true,
      tap_action: { action: "more-info" },
      double_tap_action: { action: "none" },
      hold_action: { action: "perform-action", perform_action: "lock.open" },
      name_tap: "ring",
      name_tap_action: { action: "navigate", navigation_path: "/doors" },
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
    bad({ hold: "unlatch" }, "hold must be default, toggle, lock, unlock, open, continuous, none");
    bad({ tap: { action: "toggle" } }, "tap must be default");
    bad({ hold_confirmation: "yes" }, "hold_confirmation must be true or false");
    bad({ name_tap: "toggle" }, "name_tap must be more-info, ring, none or custom");
    bad({ name_tap_action: "more-info" }, "name_tap_action must be an action");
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
