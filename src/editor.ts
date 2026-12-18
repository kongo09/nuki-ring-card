// The form of the visual editor, the card picker entry and the entity
// suggestion (spec section 5). The form is built for the chosen lock, so that
// it offers only what that device can do; editor-element.ts shows it.

import {
  GESTURE_CHOICES,
  GESTURES,
  isGestureChoice,
  isNameChoice,
  NAME_CHOICES,
  type Gesture,
} from "./actions";
import { NUKI_CORE, NUKI_NG, resolveEntities } from "./discovery";
import { localize, pageLanguage, type StringKey } from "./localize";
import type { Label } from "./resolve";
import type { DeviceType, GestureChoice, HomeAssistant, NukiRingCardConfig } from "./types";

/** One entry of Home Assistant's form schema, as far as the card uses it. */
export interface FormSchema {
  name: string;
  type?: "grid" | "expandable";
  title?: string;
  flatten?: boolean;
  required?: boolean;
  selector?: Record<string, unknown>;
  schema?: readonly FormSchema[];
}

export interface ConfigForm {
  schema: readonly FormSchema[];
  computeLabel: (schema: FormSchema) => string | undefined;
  computeHelper: (schema: FormSchema) => string | undefined;
  assertConfig: (config: Record<string, unknown>) => void;
}

// Every word the ring can show, in the order of the form. A record, so that
// a label added to the resolver but not here fails the type check.
const LABELS: Record<Label, true> = {
  locked: true,
  unlocked: true,
  locking: true,
  unlocking: true,
  unlatching: true,
  unlatched: true,
  lock_n_go: true,
  blocked: true,
  unavailable: true,
  online: true,
  rto_active: true,
  continuous: true,
  open: true,
  booting: true,
};
const LABEL_KEYS = Object.keys(LABELS) as Label[];

const isLabel = (name: string): name is Label => Object.hasOwn(LABELS, name);

// Fields Home Assistant has its own words for, in every language: entity,
// name, and the three actions. The card names the rest.
const OWN_LABELS = new Set([
  "tap",
  "double_tap",
  "hold",
  "tap_confirmation",
  "double_tap_confirmation",
  "hold_confirmation",
  "name_tap",
  "name_tap_action",
  "device_type",
  "state_entity",
  "door_entity",
  "continuous_mode_entity",
  "show_door_line",
  "flash_on_action",
  "pending_timeout",
  "debug",
]);

const HELPERS = new Set([
  "device_type",
  "state_entity",
  "door_entity",
  "continuous_mode_entity",
  "show_door_line",
  "flash_on_action",
  "pending_timeout",
  "debug",
  "tap",
  "double_tap",
  "hold",
  "name_tap",
]);

export { pageLanguage };

/** What the form needs to know about the chosen lock. */
export interface FormDevice {
  deviceType: DeviceType;
  /** It can be opened: the latch pulled, or the door opener triggered. */
  open: boolean;
  /** An Opener whose continuous mode the card can switch on. */
  continuous: boolean;
}

/** A Smart Lock: also what the form assumes before it knows the lock. */
const SMART_LOCK: FormDevice = { deviceType: "smartlock", open: true, continuous: false };

/** Home Assistant's LockEntityFeature.OPEN. */
const FEATURE_OPEN = 1;

export function formDevice(hass: HomeAssistant, config: NukiRingCardConfig): FormDevice {
  const entities = resolveEntities(hass, config);
  const features = hass.states[entities.lock]?.attributes.supported_features;
  return {
    deviceType: entities.deviceType,
    // A lock that is not there yet, or says nothing: assume it can.
    open: typeof features !== "number" || features % 2 === FEATURE_OPEN,
    continuous:
      entities.deviceType === "opener" &&
      (entities.continuous !== undefined || entities.integration === NUKI_CORE),
  };
}

/** The fields with a list: the three gestures, and the tap on the name. */
export const LISTS = [...GESTURES, "name_tap"] as const;

type Chosen = Partial<Record<(typeof LISTS)[number], unknown>>;

/**
 * The config as the form shows it. A card from before the lists, or one
 * written by hand, can have an action without a choice: that action counts,
 * so its list says "custom" and the action is there to see.
 */
export function formData<T extends object>(config: T): T {
  const data = { ...config } as Record<string, unknown>;
  for (const list of LISTS) {
    if (data[list] === undefined && data[`${list}_action`] !== undefined) data[list] = "custom";
  }
  return data as T;
}

/**
 * The choices for a gesture on this device. A choice the config has already
 * stays on the list, so that the form shows what the card does.
 */
export function gestureChoices(device: FormDevice, chosen?: unknown): GestureChoice[] {
  return GESTURE_CHOICES.filter((choice) => {
    if (choice === chosen) return true;
    if (choice === "open") return device.open;
    return choice !== "continuous" || device.continuous;
  });
}

// The Opener has no bolt: the lock entity's actions switch Ring to Open.
const OPENER_WORDS: Partial<Record<GestureChoice, StringKey>> = {
  toggle: "editor.gesture.opener.toggle",
  lock: "editor.gesture.opener.lock",
  unlock: "editor.gesture.opener.unlock",
  open: "editor.gesture.opener.open",
};

const OPENER_HELPERS: Record<Gesture, StringKey> = {
  tap: "editor.tap.helper.opener",
  double_tap: "editor.double_tap.helper.opener",
  hold: "editor.hold.helper.opener",
};

const isGesture = (name: string): name is Gesture => (GESTURES as readonly string[]).includes(name);

export function configForm(
  language: string,
  device: FormDevice = SMART_LOCK,
  chosen: Chosen = {},
): ConfigForm {
  const t = (key: StringKey) => localize(key, language);
  const entity = (domain: string | string[]) => ({ entity: { filter: { domain } } });
  const opener = device.deviceType === "opener";
  const word = (choice: GestureChoice) =>
    t((opener ? OPENER_WORDS[choice] : undefined) ?? `editor.gesture.${choice}`);
  // Home Assistant's own picker, for everything a list does not have. Only
  // there while its list says "custom". No entity context: it would hide
  // "toggle" for a lock.
  const customAction = (list: (typeof LISTS)[number]): FormSchema[] =>
    chosen[list] === "custom" ? [{ name: `${list}_action`, selector: { ui_action: {} } }] : [];

  return {
    schema: [
      { name: "entity", required: true, selector: entity("lock") },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          {
            name: "device_type",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "auto", label: t("editor.device_type.auto") },
                  { value: "smartlock", label: t("editor.device_type.smartlock") },
                  { value: "opener", label: t("editor.device_type.opener") },
                ],
              },
            },
          },
        ],
      },
      {
        type: "expandable",
        name: "interactions",
        title: t("editor.section.interactions"),
        flatten: true,
        schema: [
          // Per gesture: what it does, from a list, and whether to ask first.
          ...GESTURES.flatMap((gesture): FormSchema[] => [
            {
              type: "grid",
              name: "",
              schema: [
                {
                  name: gesture,
                  selector: {
                    select: {
                      mode: "dropdown",
                      options: gestureChoices(device, chosen[gesture]).map((value) => ({
                        value,
                        label: word(value),
                      })),
                    },
                  },
                },
                { name: `${gesture}_confirmation`, selector: { boolean: {} } },
              ],
            },
            ...customAction(gesture),
          ]),
          // The name and the door line under the ring.
          {
            name: "name_tap",
            selector: {
              select: {
                mode: "dropdown",
                options: NAME_CHOICES.map((value) => ({
                  value,
                  label: t(`editor.name_tap.${value}`),
                })),
              },
            },
          },
          ...customAction("name_tap"),
        ],
      },
      {
        type: "expandable",
        name: "display",
        title: t("editor.section.display"),
        flatten: true,
        schema: [
          { name: "show_door_line", selector: { boolean: {} } },
          { name: "flash_on_action", selector: { boolean: {} } },
          {
            name: "pending_timeout",
            selector: {
              number: { min: 1, max: 300, step: 1, mode: "box", unit_of_measurement: "s" },
            },
          },
        ],
      },
      {
        type: "expandable",
        name: "entities",
        title: t("editor.section.entities"),
        flatten: true,
        schema: [
          { name: "state_entity", selector: entity("sensor") },
          { name: "door_entity", selector: entity(["sensor", "binary_sensor"]) },
          { name: "continuous_mode_entity", selector: entity("switch") },
        ],
      },
      {
        type: "expandable",
        // Not flattened: the fields are the keys of `labels`.
        name: "labels",
        title: t("editor.section.labels"),
        schema: LABEL_KEYS.map((key) => ({ name: key, selector: { text: {} } })),
      },
      { name: "debug", selector: { boolean: {} } },
    ],
    computeLabel: ({ name }) => {
      if (isLabel(name)) return t(`label.${name}`);
      return OWN_LABELS.has(name) ? t(`editor.${name}` as StringKey) : undefined;
    },
    computeHelper: ({ name }) => {
      if (!HELPERS.has(name)) return undefined;
      // Without continuous mode, an Opener's double tap does nothing either.
      const forOpener = opener && isGesture(name) && (name !== "double_tap" || device.continuous);
      return t(forOpener ? OPENER_HELPERS[name] : (`editor.${name}.helper` as StringKey));
    },
    assertConfig,
  };
}

type Problem =
  | "text"
  | "boolean"
  | "device_type"
  | "number"
  | "action"
  | "gesture"
  | "name_tap"
  | "labels"
  | "label_unknown";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Whether the form can show this config. If not, Home Assistant falls back to
 * the YAML editor instead of showing a form that would lose the value.
 */
export function assertConfig(config: Record<string, unknown>): void {
  const fail = (option: string, problem: Problem): never => {
    throw new Error(localize(`error.option_${problem}`, pageLanguage(), { option }));
  };
  for (const key of ["entity", "name", "state_entity", "door_entity", "continuous_mode_entity"]) {
    if (config[key] !== undefined && typeof config[key] !== "string") fail(key, "text");
  }
  const switches = ["show_door_line", "flash_on_action", "debug"];
  for (const key of [...switches, ...GESTURES.map((gesture) => `${gesture}_confirmation`)]) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") fail(key, "boolean");
  }
  for (const key of GESTURES) {
    if (config[key] !== undefined && !isGestureChoice(config[key])) fail(key, "gesture");
  }
  if (config.name_tap !== undefined && !isNameChoice(config.name_tap)) {
    fail("name_tap", "name_tap");
  }
  const type = config.device_type;
  if (type !== undefined && type !== "auto" && type !== "smartlock" && type !== "opener") {
    fail("device_type", "device_type");
  }
  if (config.pending_timeout !== undefined && typeof config.pending_timeout !== "number") {
    fail("pending_timeout", "number");
  }
  for (const key of ["tap_action", "double_tap_action", "hold_action", "name_tap_action"]) {
    if (config[key] !== undefined && !isObject(config[key])) fail(key, "action");
  }
  const labels = config.labels;
  if (labels === undefined) return;
  if (!isObject(labels)) return fail("labels", "labels");
  for (const [key, value] of Object.entries(labels)) {
    if (!isLabel(key)) fail(`labels.${key}`, "label_unknown");
    if (value !== undefined && value !== null && typeof value !== "string") {
      fail(`labels.${key}`, "text");
    }
  }
}

const isLock = (entityId: string) => entityId.startsWith("lock.");

function isNuki(hass: HomeAssistant, entityId: string): boolean {
  const entry = hass.entities[entityId];
  if (!entry) return false;
  if (entry.platform === NUKI_NG || entry.platform === "nuki") return true;
  const device = entry.device_id ? hass.devices[entry.device_id] : undefined;
  return /nuki/i.test(`${device?.manufacturer ?? ""} ${device?.model ?? ""}`);
}

/**
 * The config for a new card on this lock. The two toggles are written out, so
 * the form shows what the card does: an unset toggle would read as "off".
 */
export function configFor(hass: HomeAssistant, entity: string): Omit<NukiRingCardConfig, "type"> {
  const { deviceType } = resolveEntities(hass, { type: "", entity });
  return { entity, show_door_line: true, flash_on_action: deviceType === "smartlock" };
}

/**
 * The config the card picker starts with: a Nuki lock if the home has one,
 * any lock otherwise, and an empty card to fill in if it has none.
 */
export function stubConfig(
  hass: HomeAssistant,
  entities: readonly string[] = [],
  entitiesFallback: readonly string[] = [],
): Omit<NukiRingCardConfig, "type"> {
  const locks = [...entities, ...entitiesFallback, ...Object.keys(hass.states)].filter(isLock);
  const lock = locks.find((id) => isNuki(hass, id)) ?? locks[0];
  return lock === undefined ? { entity: "", show_door_line: true } : configFor(hass, lock);
}

/** Offered when the user picks an entity first: only for Nuki locks. */
export function entitySuggestion(
  hass: HomeAssistant,
  entityId: string,
  type: string,
): { config: NukiRingCardConfig } | null {
  if (!isLock(entityId) || !isNuki(hass, entityId)) return null;
  return { config: { type, ...configFor(hass, entityId) } };
}
