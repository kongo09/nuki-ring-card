// The visual editor's element. It shows the form of editor.ts with Home
// Assistant's own form element, and builds it anew when the chosen lock
// changes. A form handed over through getConfigForm is fixed and could not
// tell a Smart Lock from an Opener.

import { LitElement, html, nothing } from "lit";
import { property, state } from "lit/decorators.js";
import { GESTURES } from "./actions";
import {
  assertConfig,
  configForm,
  formData,
  formDevice,
  gestureChoices,
  type ConfigForm,
  type FormSchema,
  LISTS,
} from "./editor";
import { styleWithin } from "./form-style";
import type { HomeAssistant, NukiRingCardConfig } from "./types";

export const EDITOR_TAG = "nuki-ring-card-editor";

/**
 * Home Assistant gives a switch the height of a list but leaves it at the top
 * of that height (seen in 2026.12). Next to a list, "Ask first" then sits too
 * high. This puts a switch in the middle.
 */
const SWITCH_STYLE = "ha-switch{justify-content:center}";

type WithEditor = CustomElementConstructor & { getConfigElement?: () => unknown };

/**
 * Home Assistant loads its form element with its own editors, not with the
 * dashboard. The button card's editor is one of them, and the button card is
 * always there. Should this fail, the form appears as soon as anything else
 * has loaded the element.
 */
export async function loadForm(): Promise<void> {
  if (customElements.get("ha-form")) return;
  try {
    if (!customElements.get("hui-button-card")) {
      const helpers = await window.loadCardHelpers?.();
      helpers?.createCardElement?.({ type: "button" });
    }
    const button: WithEditor | undefined = customElements.get("hui-button-card");
    await button?.getConfigElement?.();
  } catch {
    // Nothing to do about it here.
  }
}

export class NukiRingCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: NukiRingCardConfig;

  private _form?: { key: string; form: ConfigForm };

  private _stopStyling?: () => void;

  public override connectedCallback(): void {
    super.connectedCallback();
    this._stopStyling = styleWithin(this.renderRoot, "ha-selector-boolean", SWITCH_STYLE);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopStyling?.();
    this._stopStyling = undefined;
  }

  /** Throws for a config the form would damage: Home Assistant then shows YAML. */
  public setConfig(config: NukiRingCardConfig): void {
    assertConfig(config as unknown as Record<string, unknown>);
    this._config = config;
  }

  /** The form for this lock; the same object until something it shows changes. */
  private _formFor(hass: HomeAssistant, config: NukiRingCardConfig): ConfigForm {
    const device = formDevice(hass, config);
    const chosen = Object.fromEntries(LISTS.map((list) => [list, config[list]]));
    // A pick from the list leaves the lists as they are, unless it is the
    // custom action: its picker comes and goes with that choice.
    const lists = GESTURES.map((gesture) => gestureChoices(device, config[gesture]));
    const custom = LISTS.map((list) => config[list] === "custom");
    const key = JSON.stringify([hass.language, device, lists, custom]);
    if (this._form?.key !== key) {
      this._form = { key, form: configForm(hass.language ?? "en", device, chosen) };
    }
    return this._form.form;
  }

  private readonly _changed = (event: CustomEvent<{ value: NukiRingCardConfig }>): void => {
    event.stopPropagation();
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: event.detail.value },
        bubbles: true,
        composed: true,
      }),
    );
  };

  /** The card's word for a field, or Home Assistant's: entity, name, the actions. */
  private readonly _label = (schema: FormSchema): string | undefined =>
    this._form?.form.computeLabel(schema) ??
    this.hass?.localize?.(`ui.panel.lovelace.editor.card.generic.${schema.name}`);

  protected override render() {
    if (!this.hass || !this._config) return nothing;
    const data = formData(this._config);
    const form = this._formFor(this.hass, data);
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${data}
        .schema=${form.schema}
        .computeLabel=${this._label}
        .computeHelper=${form.computeHelper}
        @value-changed=${this._changed}
      ></ha-form>
    `;
  }
}

if (!customElements.get(EDITOR_TAG)) {
  customElements.define(EDITOR_TAG, NukiRingCardEditor);
}

declare global {
  interface HTMLElementTagNameMap {
    "nuki-ring-card-editor": NukiRingCardEditor;
  }
}
