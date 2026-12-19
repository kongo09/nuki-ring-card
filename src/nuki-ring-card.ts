import { LitElement, html, nothing, svg, type PropertyValues } from "lit";
import { property, state } from "lit/decorators.js";
import {
  actionFor,
  confirmationFor,
  endsWithCall,
  GESTURES,
  hasAction,
  isGestureChoice,
  isNameChoice,
  lockActionOf,
  nameActionFor,
  serviceData,
  startsContinuous,
  switchesContinuous,
  willChange,
  type Gesture,
} from "./actions";
import { debugText } from "./debug";
import { nextHint, startHint, type ContinuousHint } from "./continuous";
import { NUKI_CORE, NUKI_NG, resolveEntities, type CardEntities } from "./discovery";
import { entitySuggestion, stubConfig } from "./editor";
import { EDITOR_TAG, loadForm } from "./editor-element";
import { Gestures } from "./gestures";
import { GRID_OPTIONS, hasAutoRows } from "./grid";
import { localize, pageLanguage } from "./localize";
import { computeResolved } from "./model";
import {
  DEFAULT_PENDING_TIMEOUT_S,
  isPendingDone,
  pendingRemainingMs,
  startPending,
  type Pending,
} from "./pending";
import type { PendingAction, Resolved, Ring } from "./resolve";
import { cardStyles } from "./styles";
import type {
  ActionConfig,
  GridOptions,
  HassEntity,
  HomeAssistant,
  NukiRingCardConfig,
} from "./types";

// An unlatch from "unlocked" never changes the lock entity. Without a state
// sensor nothing tells the card it is over, so the flash is kept short.
const BLIND_OPEN_TIMEOUT_S = 5;

export const CARD_TAG = "nuki-ring-card";
export const CARD_VERSION = __VERSION__;

// Ring geometry in a 100 x 100 box, measured from the Nuki app: the stroke is
// 5.4 % of the outer diameter (radius 44, width 5), and the two arcs
// meet 45 degrees left and right of the top, which leaves a 90 degree gap.
const RADIUS = 44;
const ARC_WITH_GAP = "M 81.113 18.887 A 44 44 0 1 1 18.887 18.887";
const ARC_TOP = "M 18.887 18.887 A 44 44 0 0 1 81.113 18.887";

// Material Design Icons "alert" (Apache License 2.0), inlined so the card
// does not depend on Home Assistant's icon element.
const ALERT_ICON = "M13,14H11V10H13M13,18H11V16H13M1,21H23L12,2L1,21Z";

// Lock entity states: Home Assistant has these words in every language.
const HA_FORMATTED = new Set(["locked", "unlocked", "unavailable", "locking", "unlocking"]);

function ringShape(ring: Ring) {
  switch (ring) {
    case "unlocked":
      return svg`<path class="bright" d=${ARC_WITH_GAP} />`;
    case "door_open":
      // The inverse of "unlocked": a dim ring with only the top arc bright.
      return svg`
        <circle class="dim" cx="50" cy="50" r=${RADIUS} />
        <path class="bright" d=${ARC_TOP} />
      `;
    case "locked":
      return svg`<circle class="bright" cx="50" cy="50" r=${RADIUS} />`;
    case "blocked":
    case "unavailable":
      return svg`<circle class="muted" cx="50" cy="50" r=${RADIUS} />`;
  }
}

export class NukiRingCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  /** Set by Home Assistant: "grid" in a sections view, "panel" in a panel view. */
  @property({ reflect: true }) public layout?: string;

  @state() private _config?: NukiRingCardConfig;

  /** An action from this card that the lock has not completed yet. */
  @state() private _pending?: Pending;

  /** Built-in nuki, Opener: the card switched continuous mode on itself. */
  @state() private _continuousHint?: ContinuousHint;

  /**
   * Built-in nuki, Opener: "lock" was sent and the Opener is still unlocked,
   * so it is probably in continuous mode, which "lock" does not end.
   */
  private _lockTried = false;

  private _pendingTimeoutS = DEFAULT_PENDING_TIMEOUT_S;

  private _pendingTimer?: ReturnType<typeof setTimeout>;

  private readonly _gestures = new Gestures({
    hasHold: () => hasAction(this._actionFor("hold")),
    hasDoubleTap: () => hasAction(this._actionFor("double_tap")),
    onGesture: (gesture) => void this._handleGesture(gesture),
  });

  private _entities?: {
    registry: HomeAssistant["entities"];
    devices: HomeAssistant["devices"];
    config: NukiRingCardConfig;
    lockKnown: boolean;
    value: CardEntities;
  };

  static override styles = cardStyles;

  /** The visual editor. */
  public static async getConfigElement(): Promise<HTMLElement> {
    await loadForm();
    return document.createElement(EDITOR_TAG);
  }

  /** The config a new card starts with in the card picker. */
  public static getStubConfig(
    hass: HomeAssistant,
    entities?: string[],
    entitiesFallback?: string[],
  ): Omit<NukiRingCardConfig, "type"> {
    return stubConfig(hass, entities, entitiesFallback);
  }

  @state() private _copied = false;

  public setConfig(config: NukiRingCardConfig): void {
    if (typeof config.entity !== "string") {
      throw new Error(localize("error.entity_required", pageLanguage()));
    }
    // Empty: a new card in a home without a lock, still to be filled in.
    if (config.entity !== "" && !config.entity.startsWith("lock.")) {
      throw new Error(localize("error.entity_not_lock", pageLanguage()));
    }
    const timeout = config.pending_timeout;
    if (timeout !== undefined && !(typeof timeout === "number" && timeout > 0)) {
      throw new Error(localize("error.pending_timeout", pageLanguage()));
    }
    // A misspelt choice must not fall back to an action on the lock.
    for (const gesture of GESTURES) {
      if (config[gesture] !== undefined && !isGestureChoice(config[gesture])) {
        throw new Error(localize("error.option_gesture", pageLanguage(), { option: gesture }));
      }
    }
    if (config.name_tap !== undefined && !isNameChoice(config.name_tap)) {
      throw new Error(localize("error.option_name_tap", pageLanguage(), { option: "name_tap" }));
    }
    this._config = config;
    // Read by the styles: the ring takes its size from the card's width.
    this.toggleAttribute("auto-rows", hasAutoRows(config));
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._gestures.dispose();
    this._clearPending();
  }

  private _actionFor(gesture: Gesture): ActionConfig {
    if (!this._config || !this.hass) return { action: "none" };
    const entities = this._getEntities(this.hass, this._config);
    return actionFor(
      this._config,
      entities.deviceType,
      gesture,
      entities.continuous,
      entities.integration === NUKI_CORE ? entities.lock : undefined,
    );
  }

  private _clearPending(): void {
    clearTimeout(this._pendingTimer);
    this._pendingTimer = undefined;
    this._pending = undefined;
  }

  private _haptic(type: "light" | "medium" | "failure"): void {
    this.dispatchEvent(new CustomEvent("haptic", { detail: type, bubbles: true, composed: true }));
  }

  private async _confirm(text: string): Promise<boolean> {
    try {
      const helpers = await window.loadCardHelpers?.();
      if (helpers?.showConfirmationDialog) {
        return await helpers.showConfirmationDialog(this, { text });
      }
    } catch {
      // Fall through to the browser's own dialog.
    }
    return window.confirm(text);
  }

  private async _handleGesture(gesture: Gesture): Promise<void> {
    await this._run(this._actionFor(gesture), gesture);
  }

  /** A tap on the name and the door line, when they have an action of their own. */
  private readonly _nameTap = (): void => {
    const action = this._config ? nameActionFor(this._config) : undefined;
    if (action) void this._run(action, "tap");
  };

  /** Enter and Space act like a tap. */
  private readonly _nameKey = (event: KeyboardEvent): void => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) this._nameTap();
  };

  private async _run(action: ActionConfig, gesture: Gesture): Promise<void> {
    const hass = this.hass;
    const config = this._config;
    if (!hass || !config) return;
    if (!hasAction(action)) return;

    const entities = this._getEntities(hass, config);
    const lockAction = lockActionOf(action, entities.lock);
    // The built-in integration cannot report the Opener's continuous mode.
    const coreOpener =
      entities.integration === NUKI_CORE &&
      entities.deviceType === "opener" &&
      entities.continuous === undefined;
    if (lockAction === undefined) {
      this._haptic("light");
      if (action.action === "more-info") {
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            detail: { entityId: (action.entity as string | undefined) ?? entities.lock },
            bubbles: true,
            composed: true,
          }),
        );
        return;
      }
      if (coreOpener && startsContinuous(action, entities.lock)) {
        // Nothing reports continuous mode with this integration: remember it.
        this._continuousHint = startHint(Date.now());
        this._lockTried = false;
      }
      this._flashContinuous(hass, config, entities, action, coreOpener);
      // Anything else (navigate, url, an action on another entity) is Home
      // Assistant's to run, with its own confirmation handling.
      this.dispatchEvent(
        new CustomEvent("hass-action", {
          detail: { config: { entity: entities.lock, tap_action: action }, action: "tap" },
          bubbles: true,
          composed: true,
        }),
      );
      return;
    }

    // From here on the action moves the lock.
    const view = this._view(hass, entities);
    // Unavailable or blocked: nothing to send. Flashing: one thing at a time.
    if (!view.actionable || view.flash) return;
    const service: PendingAction | undefined = lockAction === "toggle" ? view.toggle : lockAction;
    if (service === undefined) return;

    const name =
      config.name ?? hass.states[entities.lock]?.attributes.friendly_name ?? entities.lock;
    const confirmation = confirmationFor(action, hass.user?.id);
    if (confirmation) {
      // A Smart Lock pulls the latch; only the Opener opens a door.
      const confirmKey =
        service === "open" && entities.deviceType === "smartlock"
          ? "confirm.unlatch"
          : (`confirm.${service}` as const);
      const text = confirmation.text ?? localize(confirmKey, hass.language, { name });
      if (!(await this._confirm(text))) return;
    }

    this._haptic(gesture === "hold" ? "medium" : "light");
    const lockState = hass.states[entities.lock]?.state;
    const nukiState = entities.state ? hass.states[entities.state]?.state : undefined;
    const flash = config.flash_on_action ?? entities.deviceType === "smartlock";
    // nuki_ng's continuous mode switch is on: "lock" means ending that mode.
    // Only for that integration and a real switch: a continuous mode entity
    // from the config can be anything, a helper for instance.
    const switchOff =
      service === "lock" &&
      entities.deviceType === "opener" &&
      entities.integration === NUKI_NG &&
      entities.continuous?.startsWith("switch.") &&
      hass.states[entities.continuous]?.state === "on"
        ? entities.continuous
        : undefined;
    let pending: Pending | undefined;
    if (flash && lockState !== undefined && willChange(service, lockState)) {
      const blind = service === "open" && entities.state === undefined && lockState === "unlocked";
      const timeoutS = config.pending_timeout ?? DEFAULT_PENDING_TIMEOUT_S;
      this._pendingTimeoutS = blind ? Math.min(timeoutS, BLIND_OPEN_TIMEOUT_S) : timeoutS;
      // Should Ring to Open stay on, the switch alone tells that the mode ended.
      const continuousState = switchOff === undefined ? undefined : "on";
      pending = startPending(lockState, nukiState, Date.now(), service, continuousState);
      this._startPending(pending);
    }

    try {
      if (switchOff !== undefined) {
        // nuki_ng's own "lock" sends two commands to the Bridge here, one to
        // end continuous mode and one to end Ring to Open, without a pause.
        // The Bridge takes one at a time, and the second runs into a timeout.
        // Switching the mode off is the one command that is needed.
        await hass.callService("switch", "turn_off", {}, { entity_id: switchOff });
        return;
      }
      // With the built-in integration, "lock" ends Ring to Open but not
      // continuous mode. When the card knows or suspects continuous mode, it
      // ends that instead; the two never go out together, as the Bridge takes
      // one action at a time.
      const endContinuous =
        coreOpener && service === "lock" && (this._continuousHint !== undefined || this._lockTried);
      if (endContinuous) {
        // The remembered continuous mode stays until the Opener reports
        // online: no "Ring to Open" in between, and a tap that failed can
        // be repeated.
        this._lockTried = false;
        await hass.callService(
          "nuki",
          "set_continuous_mode",
          { enable: false },
          { entity_id: entities.lock },
        );
        return;
      }
      if (coreOpener && service === "lock" && lockState === "unlocked") this._lockTried = true;
      await hass.callService("lock", service, serviceData(action), { entity_id: entities.lock });
      // The lock is done, and no state may come to say so. A later action's
      // flash is not this one's to end.
      if (
        pending !== undefined &&
        this._pending === pending &&
        endsWithCall(service, lockState, entities.integration)
      ) {
        this._clearPending();
      }
    } catch {
      // Home Assistant shows the error itself; the card stops waiting.
      this._clearPending();
      this._haptic("failure");
    }
  }

  private _startPending(pending: Pending): void {
    this._clearPending();
    this._pending = pending;
    this._pendingTimer = setTimeout(
      () => {
        this._clearPending();
      },
      pendingRemainingMs(pending, Date.now(), this._pendingTimeoutS),
    );
  }

  /**
   * Flash while the Opener's continuous mode switches. That action is Home
   * Assistant's to run, not one of the lock's own, so it gets its flash here:
   * until the switch (nuki_ng) or the lock (built-in nuki) reports the change.
   */
  private _flashContinuous(
    hass: HomeAssistant,
    config: NukiRingCardConfig,
    entities: CardEntities,
    action: ActionConfig,
    coreOpener: boolean,
  ): void {
    if (!(config.flash_on_action ?? entities.deviceType === "smartlock")) return;
    // With a confirmation, nothing is on its way yet, and maybe never.
    if (action.confirmation) return;
    const lockState = hass.states[entities.lock]?.state;
    if (lockState === undefined) return;
    const view = this._view(hass, entities);
    if (!view.actionable || view.flash) return;

    let continuousState: string | undefined;
    if (entities.continuous !== undefined) {
      const to = switchesContinuous(action, entities.continuous);
      continuousState = hass.states[entities.continuous]?.state;
      const from = to === "on" ? "off" : "on";
      if (to === undefined || continuousState !== from) return;
    } else if (!coreOpener || !startsContinuous(action, entities.lock) || lockState !== "locked") {
      // The built-in integration reports continuous mode as "unlocked" only:
      // from Ring to Open there is no change to wait for.
      return;
    }

    const nukiState = entities.state ? hass.states[entities.state]?.state : undefined;
    this._pendingTimeoutS = config.pending_timeout ?? DEFAULT_PENDING_TIMEOUT_S;
    this._startPending(startPending(lockState, nukiState, Date.now(), undefined, continuousState));
  }

  private _view(hass: HomeAssistant, entities: CardEntities): Resolved {
    return computeResolved(hass, entities, this._pending, this._continuousHint !== undefined);
  }

  // The flash ends as soon as the lock has moved on.
  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has("hass") || !this.hass || !this._config) return;
    const pending = this._pending;
    const hint = this._continuousHint;
    if (!pending && !hint && !this._lockTried) return;
    const entities = this._getEntities(this.hass, this._config);
    const lockState = this.hass.states[entities.lock]?.state;
    if (pending) {
      const nukiState = entities.state ? this.hass.states[entities.state]?.state : undefined;
      const continuousState = entities.continuous
        ? this.hass.states[entities.continuous]?.state
        : undefined;
      if (
        isPendingDone(
          pending,
          lockState,
          nukiState,
          Date.now(),
          this._pendingTimeoutS,
          continuousState,
        )
      ) {
        this._clearPending();
      }
    }
    if (hint) this._continuousHint = nextHint(hint, lockState, Date.now());
    if (lockState === "locked") this._lockTried = false;
  }

  public getCardSize(): number {
    return 5;
  }

  public getGridOptions(): GridOptions {
    return { ...GRID_OPTIONS };
  }

  /** The entities the card reads. Looked up again only when the registry changes. */
  private _getEntities(hass: HomeAssistant, config: NukiRingCardConfig): CardEntities {
    const cache = this._entities;
    // Siblings without a state are skipped, so look again once states arrive.
    const lockKnown = hass.states[config.entity] !== undefined;
    if (
      cache?.registry === hass.entities &&
      cache.devices === hass.devices &&
      cache.config === config &&
      cache.lockKnown === lockKnown
    ) {
      return cache.value;
    }
    const value = resolveEntities(hass, config);
    this._entities = {
      registry: hass.entities,
      devices: hass.devices,
      config,
      lockKnown,
      value,
    };
    return value;
  }

  // `hass` is replaced on every state change in the home. Render only when
  // something this card shows has changed.
  protected override shouldUpdate(changed: PropertyValues<this>): boolean {
    if (!changed.has("hass") || changed.size > 1) return true;
    const old = changed.get("hass");
    const hass = this.hass;
    if (!old || !hass || !this._config) return true;
    if (
      old.entities !== hass.entities ||
      old.devices !== hass.devices ||
      old.language !== hass.language ||
      old.localize !== hass.localize ||
      // Home Assistant's state texts can arrive after the first render.
      old.formatEntityState !== hass.formatEntityState
    ) {
      return true;
    }
    const entities = this._getEntities(hass, this._config);
    return [entities.lock, entities.state, entities.door, entities.continuous].some(
      (id) => id !== undefined && old.states[id] !== hass.states[id],
    );
  }

  private _labelText(view: Resolved, lock: HassEntity | undefined): string {
    const hass = this.hass;
    if (!hass) return "";
    if (!lock) return localize("label.not_found", hass.language);
    const override = this._config?.labels?.[view.label];
    if (override) return override;
    if (HA_FORMATTED.has(view.label)) return hass.formatEntityState(lock, view.label);
    return localize(`label.${view.label}`, hass.language);
  }

  private async _copyDebug(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this._copied = true;
      setTimeout(() => {
        this._copied = false;
      }, 2000);
    } catch {
      // No clipboard (plain http): the text can still be selected by hand.
    }
  }

  /** The `debug` option: what the card sees, to copy into a bug report. */
  private _debug(view: Resolved) {
    const hass = this.hass;
    const config = this._config;
    if (!hass || !config?.debug) return nothing;
    const entities = this._getEntities(hass, config);
    const text = debugText(
      CARD_VERSION,
      hass,
      config,
      entities,
      view,
      this._pending,
      this._continuousHint !== undefined,
    );
    return html`
      <div class="debug">
        <button type="button" @click=${() => void this._copyDebug(text)}>
          ${localize(this._copied ? "debug.copied" : "debug.copy", hass.language)}
        </button>
        <pre>${text}</pre>
      </div>
    `;
  }

  /**
   * The line under the name: the state of the door. Without one it stays as an
   * empty line, so cards side by side keep their rings and names level.
   */
  private _secondary(view: Resolved, lock: HassEntity | undefined) {
    const hass = this.hass;
    if (!hass || !lock || this._config?.show_door_line === false) return nothing;
    // Unavailable: nothing is reachable, a second message about the door adds nothing.
    if (view.door === undefined || view.ring === "unavailable") {
      return html`<div class="secondary empty" aria-hidden="true"></div>`;
    }
    if (view.doorWarning) {
      return html`
        <div class="secondary warning">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ALERT_ICON} /></svg>
          <span>${localize(`door.${view.door}`, hass.language)}</span>
        </div>
      `;
    }
    return html`
      <div class="secondary"><span>${localize(`door.${view.door}`, hass.language)}</span></div>
    `;
  }

  protected override render() {
    const hass = this.hass;
    const config = this._config;
    if (!config || !hass) {
      return nothing;
    }
    const lock = hass.states[config.entity];
    const view = this._view(hass, this._getEntities(hass, config));
    const name = config.name ?? lock?.attributes.friendly_name ?? config.entity;
    const label = this._labelText(view, lock);
    const doorText =
      view.door !== undefined && view.ring !== "unavailable" && lock
        ? localize(`door.${view.door}`, hass.language)
        : undefined;
    const gestures = this._gestures;
    // The name and the door line: part of the ring, a button of their own, or
    // plain text.
    const nameAction = nameActionFor(config);
    const withRing = nameAction === undefined ? gestures : undefined;
    const own = nameAction !== undefined && hasAction(nameAction);
    const details = own && nameAction.action === "more-info" && nameAction.entity === undefined;

    return html`
      <ha-card>
        <div class="container">
          <div
            class="ring-area target"
            role="button"
            tabindex="0"
            aria-label=${[name, label, doorText].filter(Boolean).join(", ")}
            @pointerdown=${gestures.pointerDown}
            @pointermove=${gestures.pointerMove}
            @pointerup=${gestures.pointerUp}
            @pointercancel=${gestures.cancel}
            @pointerleave=${gestures.cancel}
            @keydown=${gestures.keyDown}
            @contextmenu=${gestures.contextMenu}
          >
            <div class="ring-box" data-ring=${view.ring} aria-busy=${view.flash ? "true" : "false"}>
              <svg
                class="ring ${view.flash ? "flash" : ""}"
                viewBox="0 0 100 100"
                aria-hidden="true"
              >
                ${ringShape(view.ring)}
              </svg>
              <div class="label">${label}</div>
            </div>
          </div>
          <div
            class="text ${own || withRing ? "target" : ""}"
            role=${own ? "button" : nothing}
            tabindex=${own ? "0" : nothing}
            aria-label=${details ? localize("name.details", hass.language, { name }) : nothing}
            @click=${own ? this._nameTap : undefined}
            @keydown=${own ? this._nameKey : undefined}
            @pointerdown=${withRing?.pointerDown}
            @pointermove=${withRing?.pointerMove}
            @pointerup=${withRing?.pointerUp}
            @pointercancel=${withRing?.cancel}
            @pointerleave=${withRing?.cancel}
            @contextmenu=${withRing?.contextMenu}
          >
            <div class="name" title=${name}>${name}</div>
            ${this._secondary(view, lock)}
          </div>
        </div>
        ${this._debug(view)}
      </ha-card>
    `;
  }
}

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, NukiRingCard);
}

window.customCards ??= [];
if (!window.customCards.some((card) => card.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: "Nuki Ring Card",
    // Read when the card picker opens, in the language of that moment.
    get description() {
      return localize("card.description", pageLanguage());
    },
    preview: true,
    documentationURL: "https://github.com/kongo09/nuki-ring-card",
    getEntitySuggestion: (hass, entityId) => entitySuggestion(hass, entityId, `custom:${CARD_TAG}`),
  });
}

console.info(`%c NUKI-RING-CARD %c ${CARD_VERSION} `, "background:#222;color:#fff", "");

declare global {
  interface HTMLElementTagNameMap {
    "nuki-ring-card": NukiRingCard;
  }
}
