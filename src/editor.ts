// The visual editor, the card picker entry and the entity suggestion
// (spec section 5). The editor is Home Assistant's built-in form editor, fed
// by getConfigForm; the card ships no editor element of its own.

import { NUKI_NG, resolveEntities } from "./discovery";
import { localize, pageLanguage, type StringKey } from "./localize";
import type { Label } from "./resolve";
import type { HomeAssistant, NukiRingCardConfig } from "./types";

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
  "tap_action",
  "double_tap_action",
  "hold_action",
]);

export { pageLanguage };

export function configForm(language: string): ConfigForm {
  const t = (key: StringKey) => localize(key, language);
  const entity = (domain: string | string[]) => ({ entity: { filter: { domain } } });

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
        // No entity context: Home Assistant would hide "toggle" for a lock.
        schema: [
          { name: "tap_action", selector: { ui_action: {} } },
          { name: "double_tap_action", selector: { ui_action: {} } },
          { name: "hold_action", selector: { ui_action: {} } },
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
    computeHelper: ({ name }) =>
      HELPERS.has(name) ? t(`editor.${name}.helper` as StringKey) : undefined,
    assertConfig,
  };
}

type Problem =
  "text" | "boolean" | "device_type" | "number" | "action" | "labels" | "label_unknown";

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
  for (const key of ["show_door_line", "flash_on_action", "debug"]) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") fail(key, "boolean");
  }
  const type = config.device_type;
  if (type !== undefined && type !== "auto" && type !== "smartlock" && type !== "opener") {
    fail("device_type", "device_type");
  }
  if (config.pending_timeout !== undefined && typeof config.pending_timeout !== "number") {
    fail("pending_timeout", "number");
  }
  for (const key of ["tap_action", "double_tap_action", "hold_action"]) {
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
