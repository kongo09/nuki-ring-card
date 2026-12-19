// The parts of Home Assistant's frontend API the card uses. Typed here so the
// card has no dependency on the frontend's own (unpublished) types.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown> & { friendly_name?: string };
}

/** An entry of `hass.entities`, the entity registry as the frontend sees it. */
export interface EntityRegistryDisplayEntry {
  entity_id: string;
  device_id?: string | null;
  platform?: string;
  name?: string | null;
}

/** An entry of `hass.devices`. */
export interface DeviceRegistryEntry {
  id: string;
  model?: string | null;
  manufacturer?: string | null;
  name?: string | null;
  name_by_user?: string | null;
}

export interface HomeAssistant {
  states: Record<string, HassEntity | undefined>;
  entities: Record<string, EntityRegistryDisplayEntry | undefined>;
  devices: Record<string, DeviceRegistryEntry | undefined>;
  formatEntityState(stateObj: HassEntity, state?: string): string;
  config?: { version?: string };
  /** The user's language, e.g. "de". */
  language?: string;
  /** Home Assistant's own texts. Changes identity when translations load. */
  localize?: (key: string) => string;
  user?: { id: string };
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
    target?: { entity_id: string },
  ): Promise<unknown>;
}

/** A Home Assistant action, as in `tap_action` of the built-in cards. */
export interface ActionConfig {
  action: string;
  perform_action?: string;
  /** Older name of `perform_action`. */
  service?: string;
  data?: Record<string, unknown> & { entity_id?: string | string[] };
  /** Older name of `data`. */
  service_data?: Record<string, unknown> & { entity_id?: string | string[] };
  target?: { entity_id?: string | string[] };
  confirmation?: boolean | { text?: string; exemptions?: { user: string }[] };
  [key: string]: unknown;
}

/** The dialogs Home Assistant offers to custom cards. */
export interface CardHelpers {
  /** Creates one of Home Assistant's cards, loading its code if need be. */
  createCardElement?: (config: { type: string }) => unknown;
  showConfirmationDialog?: (
    element: HTMLElement,
    params: { title?: string; text?: string; confirmText?: string; dismissText?: string },
  ) => Promise<boolean>;
}

export type DeviceType = "smartlock" | "opener";

/**
 * What a gesture does, picked from a list. "default" is the card's own choice
 * for that gesture, "custom" the action in `tap_action` and its siblings.
 */
export type GestureChoice =
  "default" | "toggle" | "lock" | "unlock" | "open" | "continuous" | "none" | "custom";

/**
 * What a tap on the name and the door line does. "ring" makes them part of
 * the ring, with its three gestures; "custom" is the action in
 * `name_tap_action`.
 */
export type NameChoice = "more-info" | "ring" | "none" | "custom";

export interface NukiRingCardConfig {
  type: string;
  entity: string;
  name?: string;
  device_type?: "auto" | DeviceType;
  state_entity?: string;
  door_entity?: string;
  continuous_mode_entity?: string;
  flash_on_action?: boolean;
  pending_timeout?: number;
  show_door_line?: boolean;
  tap?: GestureChoice;
  double_tap?: GestureChoice;
  hold?: GestureChoice;
  /** Ask before the gesture acts, whatever its action. */
  tap_confirmation?: boolean;
  double_tap_confirmation?: boolean;
  hold_confirmation?: boolean;
  /** Used when the gesture's choice is "custom", or when there is none. */
  tap_action?: ActionConfig;
  double_tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  /** A tap on the name and the door line. Without it: the lock's details. */
  name_tap?: NameChoice;
  /** Used when `name_tap` is "custom", or when there is none. */
  name_tap_action?: ActionConfig;
  /** Shows a block of text on the card to copy into a bug report. */
  debug?: boolean;
  /** Replaces the word in the ring, per label key (see src/resolve.ts). */
  labels?: Partial<Record<string, string>>;
  /** Set by the sections view's layout tab. */
  grid_options?: GridOptions;
  /** The same before Home Assistant 2024.11. */
  layout_options?: { grid_rows?: number | "auto" };
}

export interface GridOptions {
  columns?: number | "full";
  rows?: number | "auto";
  min_columns?: number;
  max_columns?: number;
  min_rows?: number;
  max_rows?: number;
}

export interface CustomCardEntry {
  type: string;
  name?: string;
  description?: string;
  preview?: boolean;
  documentationURL?: string;
  getEntitySuggestion?: (
    hass: HomeAssistant,
    entityId: string,
  ) => { label?: string; config: NukiRingCardConfig } | null;
}

declare global {
  const __VERSION__: string;

  interface Window {
    customCards?: CustomCardEntry[];
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}
