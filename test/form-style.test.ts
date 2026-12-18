// A style for the fields inside Home Assistant's form, which sit in nested
// shadow roots and appear as sections are opened.

import { afterEach, describe, expect, it } from "vitest";
import { EDITOR_TAG } from "../src/editor-element";
import { styleWithin } from "../src/form-style";
import { smartLockHass } from "./fixtures";

const CSS = "ha-switch{justify-content:center}";

/** An element with a shadow root, as Home Assistant's form parts have one. */
function part(tag: string, parent: ParentNode): ShadowRoot {
  const element = document.createElement(tag);
  parent.append(element);
  return element.attachShadow({ mode: "open" });
}

const styles = (shadow: ShadowRoot) => [...shadow.querySelectorAll("style")];

/** Lets the observer report what changed. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  document.body.replaceChildren();
});

describe("style within the form", () => {
  it("reaches the element through nested shadow roots", () => {
    const form = part("ha-form", document.body);
    const selector = part("ha-selector", form);
    const field = part("ha-selector-boolean", selector);
    const other = part("ha-selector-select", selector);

    const stop = styleWithin(document.body, "ha-selector-boolean", CSS);
    stop();

    expect(styles(field).map((style) => style.textContent)).toEqual([CSS]);
    expect(styles(other)).toEqual([]);
    expect(styles(form)).toEqual([]);
  });

  it("reaches an element that appears later, and styles each one once", async () => {
    const form = part("ha-form", document.body);
    const stop = styleWithin(document.body, "ha-selector-boolean", CSS);

    const panel = part("ha-expansion-panel", form);
    await settled();
    const first = part("ha-selector-boolean", panel);
    await settled();
    const second = part("ha-selector-boolean", panel);
    await settled();
    stop();

    expect(styles(first)).toHaveLength(1);
    expect(styles(second)).toHaveLength(1);
  });

  it("reaches an element whose kind Home Assistant loads later", async () => {
    const early = document.createElement("late-field");
    const second = document.createElement("late-field");
    document.body.append(early, second);
    const stop = styleWithin(document.body, "late-field", CSS);

    customElements.define(
      "late-field",
      class extends HTMLElement {
        public constructor() {
          super();
          this.attachShadow({ mode: "open" });
        }
      },
    );
    await settled();
    stop();

    for (const field of [early, second]) {
      expect(field.shadowRoot && styles(field.shadowRoot)).toHaveLength(1);
    }
  });

  it("does not wait for a later kind once it is stopped", async () => {
    const field = document.createElement("later-field");
    document.body.append(field);
    const stop = styleWithin(document.body, "later-field", CSS);
    stop();

    customElements.define(
      "later-field",
      class extends HTMLElement {
        public constructor() {
          super();
          this.attachShadow({ mode: "open" });
        }
      },
    );
    await settled();

    expect(field.shadowRoot && styles(field.shadowRoot)).toEqual([]);
  });

  it("leaves the form alone once it is stopped", async () => {
    const form = part("ha-form", document.body);
    const stop = styleWithin(document.body, "ha-selector-boolean", CSS);
    stop();

    const field = part("ha-selector-boolean", form);
    await settled();

    expect(styles(field)).toEqual([]);
  });
});

describe("editor element and its switches", () => {
  async function mount() {
    const editor = document.createElement(EDITOR_TAG);
    editor.hass = smartLockHass();
    editor.setConfig({ type: "custom:nuki-ring-card", entity: "lock.wohnung" });
    document.body.append(editor);
    await editor.updateComplete;
    const form = editor.shadowRoot?.querySelector("ha-form");
    if (!form) throw new Error("no form");
    return { editor, form };
  }

  it("puts a switch of its form in the middle of its row", async () => {
    const { form } = await mount();
    const field = part("ha-selector-boolean", form);
    await settled();

    expect(styles(field).map((style) => style.textContent)).toEqual([CSS]);
  });

  it("stops when it is taken off the page", async () => {
    const { editor, form } = await mount();
    editor.remove();
    const field = part("ha-selector-boolean", form);
    await settled();

    expect(styles(field)).toEqual([]);
  });
});
