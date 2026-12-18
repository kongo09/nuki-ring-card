// The editor element: the form for the chosen lock, shown with Home
// Assistant's form element.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { FormSchema } from "../src/editor";
import { EDITOR_TAG, loadForm, type NukiRingCardEditor } from "../src/editor-element";
import { CARD_TAG, NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import { merge, openerHass, smartLockHass } from "./fixtures";

const TYPE = `custom:${CARD_TAG}`;

/** Home Assistant's form element, as far as the editor sets it. */
type Form = HTMLElement & {
  hass: HomeAssistant;
  data: NukiRingCardConfig;
  schema: readonly FormSchema[];
  computeLabel: (schema: FormSchema) => string | undefined;
  computeHelper: (schema: FormSchema) => string | undefined;
};

async function mount(hass: HomeAssistant, config: Partial<NukiRingCardConfig> = {}) {
  const editor = document.createElement(EDITOR_TAG);
  editor.hass = hass;
  editor.setConfig({ type: TYPE, entity: "lock.wohnung", ...config });
  document.body.append(editor);
  await editor.updateComplete;
  return editor;
}

const formOf = (editor: NukiRingCardEditor) => {
  const form = editor.shadowRoot?.querySelector<Form>("ha-form");
  if (!form) throw new Error("no form");
  return form;
};

const flat = (schema: readonly FormSchema[]): FormSchema[] =>
  schema.flatMap((item) => (item.schema ? flat(item.schema) : [item]));

function choices(editor: NukiRingCardEditor, gesture: string): string[] {
  const field = flat(formOf(editor).schema).find((item) => item.name === gesture);
  const select = field?.selector?.select as { options: { value: string; label: string }[] };
  return select.options.map((option) => option.label);
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  delete window.loadCardHelpers;
});

describe("editor element", () => {
  const both = () => merge(smartLockHass(), openerHass());

  it("is what the card hands to Home Assistant", async () => {
    const editor = await NukiRingCard.getConfigElement();
    expect(editor.localName).toBe(EDITOR_TAG);
    expect(customElements.get(EDITOR_TAG)).toBeDefined();
  });

  it("shows nothing until it has the config and Home Assistant", async () => {
    const editor = document.createElement(EDITOR_TAG);
    document.body.append(editor);
    await editor.updateComplete;
    expect(editor.shadowRoot?.querySelector("ha-form")).toBeNull();

    editor.setConfig({ type: TYPE, entity: "lock.wohnung" });
    await editor.updateComplete;
    expect(editor.shadowRoot?.querySelector("ha-form")).toBeNull();
  });

  it("hands the config and the form to Home Assistant's form element", async () => {
    const hass = { ...both(), language: "de", localize: (key: string) => `ha:${key}` };
    const editor = await mount(hass, { name: "Flat" });
    const form = formOf(editor);
    expect(form.hass).toBe(hass);
    expect(form.data).toEqual({ type: TYPE, entity: "lock.wohnung", name: "Flat" });
    expect(form.computeLabel({ name: "door_entity" })).toBe("Türsensor");
    // Fields without a word of the card's own get Home Assistant's.
    expect(form.computeLabel({ name: "hold_action" })).toBe(
      "ha:ui.panel.lovelace.editor.card.generic.hold_action",
    );
    expect(form.computeHelper({ name: "hold" })).toBe("Standard: Falle ziehen.");
  });

  it("offers a Smart Lock its actions, and an Opener its own", async () => {
    const editor = await mount(both());
    expect(choices(editor, "hold")).toEqual([
      "Default",
      "Lock or unlock",
      "Lock",
      "Unlock",
      "Unlatch",
      "Nothing",
      "Custom action",
    ]);

    // The user picks the Opener: the form follows.
    editor.setConfig({ type: TYPE, entity: "lock.haustur" });
    await editor.updateComplete;
    expect(choices(editor, "hold")).toEqual([
      "Default",
      "Ring to Open on or off",
      "Ring to Open off",
      "Ring to Open on",
      "Trigger the door opener",
      "Continuous mode on",
      "Nothing",
      "Custom action",
    ]);

    // And the device type from the form counts.
    editor.setConfig({ type: TYPE, entity: "lock.haustur", device_type: "smartlock" });
    await editor.updateComplete;
    expect(choices(editor, "hold")).toContain("Unlatch");
    expect(choices(editor, "hold")).not.toContain("Continuous mode on");
  });

  it("keeps showing a choice that the device does not have", async () => {
    const editor = await mount(both(), { double_tap: "continuous" });
    expect(choices(editor, "double_tap")).toContain("Continuous mode on");
    expect(choices(editor, "tap")).not.toContain("Continuous mode on");
  });

  it("keeps the same form while nothing it shows changes", async () => {
    const hass = both();
    const editor = await mount(hass);
    const before = formOf(editor).schema;

    editor.setConfig({ type: TYPE, entity: "lock.wohnung", name: "Flat" });
    editor.hass = { ...hass };
    await editor.updateComplete;
    expect(formOf(editor).schema).toBe(before);

    editor.setConfig({ type: TYPE, entity: "lock.wohnung", hold: "none" });
    await editor.updateComplete;
    expect(formOf(editor).schema).toBe(before);

    editor.hass = { ...hass, language: "de" };
    await editor.updateComplete;
    expect(formOf(editor).schema).not.toBe(before);
  });

  it("shows an action picker only while its list says custom", async () => {
    const top = (editor: NukiRingCardEditor) =>
      flat(formOf(editor).schema).map((item) => item.name);
    const editor = await mount(both());
    expect(top(editor).filter((name) => name.endsWith("_action"))).toEqual(["flash_on_action"]);

    editor.setConfig({ type: TYPE, entity: "lock.wohnung", hold: "custom" });
    await editor.updateComplete;
    expect(top(editor)).toContain("hold_action");
    expect(top(editor)).not.toContain("tap_action");

    editor.setConfig({ type: TYPE, entity: "lock.wohnung", hold: "none", name_tap: "custom" });
    await editor.updateComplete;
    expect(top(editor)).not.toContain("hold_action");
    expect(top(editor)).toContain("name_tap_action");
  });

  it("shows a card from before the lists with its action, as custom", async () => {
    const tap_action = { action: "more-info" };
    const editor = await mount(both(), { tap_action });
    const form = formOf(editor);
    expect(form.data).toEqual({ type: TYPE, entity: "lock.wohnung", tap_action, tap: "custom" });
    expect(flat(form.schema).map((item) => item.name)).toContain("tap_action");
  });

  it("passes a change on as the new config", async () => {
    const editor = await mount(both());
    const changes: unknown[] = [];
    const outer: Event[] = [];
    document.body.addEventListener("config-changed", (event) => {
      changes.push((event as CustomEvent).detail);
    });
    document.body.addEventListener("value-changed", (event) => outer.push(event));

    const value = { type: TYPE, entity: "lock.wohnung", double_tap: "unlock" };
    formOf(editor).dispatchEvent(
      new CustomEvent("value-changed", { detail: { value }, bubbles: true, composed: true }),
    );
    expect(changes).toEqual([{ config: value }]);
    // The form's own event stays inside.
    expect(outer).toEqual([]);
  });

  it("refuses a config the form would damage, so Home Assistant shows YAML", () => {
    const editor = document.createElement(EDITOR_TAG);
    expect(() => {
      editor.setConfig({
        type: TYPE,
        entity: "lock.wohnung",
        hold: "nothing" as unknown as "none",
      });
    }).toThrow("hold must be");
  });
});

describe("loading Home Assistant's form element", () => {
  /** A customElements registry that knows the given elements. */
  function registry(known: Record<string, unknown>) {
    vi.stubGlobal("customElements", {
      get: (name: string) => known[name],
    });
    return known;
  }

  it("does nothing when the form element is there", async () => {
    const getConfigElement = vi.fn();
    registry({ "ha-form": {}, "hui-button-card": { getConfigElement } });
    await loadForm();
    expect(getConfigElement).not.toHaveBeenCalled();
  });

  it("asks the button card for its editor, which brings the form element", async () => {
    const getConfigElement = vi.fn(() => Promise.resolve());
    registry({ "hui-button-card": { getConfigElement } });
    await loadForm();
    expect(getConfigElement).toHaveBeenCalledOnce();
  });

  it("has Home Assistant load the button card first when it is not there", async () => {
    const getConfigElement = vi.fn();
    const known = registry({});
    const createCardElement = vi.fn(() => {
      known["hui-button-card"] = { getConfigElement };
    });
    window.loadCardHelpers = () => Promise.resolve({ createCardElement });
    await loadForm();
    expect(createCardElement).toHaveBeenCalledExactlyOnceWith({ type: "button" });
    expect(getConfigElement).toHaveBeenCalledOnce();
  });

  it("gives up quietly when nothing helps", async () => {
    registry({});
    await expect(loadForm()).resolves.toBeUndefined();

    window.loadCardHelpers = () => Promise.reject(new Error("not loaded"));
    await expect(loadForm()).resolves.toBeUndefined();

    registry({ "hui-button-card": {} });
    await expect(loadForm()).resolves.toBeUndefined();
  });
});
