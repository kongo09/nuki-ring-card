// Local preview: every state of the card side by side, in a light and a dark
// theme, with a mocked `hass`. The cards react to tap, double tap and hold. Run `npm run demo` in the dev container and
// open http://127.0.0.1:5173/demo/.

import "../src/nuki-ring-card";
import {
  builtinDoorHass,
  builtinHass,
  builtinOpenerHass,
  openerHass,
  setStates,
  smartLockHass,
} from "../test/fixtures";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";

// Stand-in for Home Assistant's <ha-card>: background, border, radius.
class DemoHaCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host {
          display: block;
          background: var(--card-background-color);
          border: 1px solid var(--divider-color);
          border-radius: 12px;
          color: var(--primary-text-color);
        }
      </style>
      <slot></slot>`;
  }
}
customElements.define("ha-card", DemoHaCard);

// Home Assistant formats entity states in the user's language.
const STATE_TEXT: Record<string, Record<string, string>> = {
  en: {
    locked: "Locked",
    unlocked: "Unlocked",
    unavailable: "Unavailable",
    jammed: "Jammed",
    locking: "Locking",
    unlocking: "Unlocking",
    opening: "Opening",
  },
  de: {
    locked: "Verriegelt",
    unlocked: "Entriegelt",
    unavailable: "Nicht verfügbar",
    jammed: "Verklemmt",
  },
};

interface Case {
  caption: string;
  hass: () => HomeAssistant;
  entity: string;
  states?: Record<string, string | undefined>;
  config?: Partial<NukiRingCardConfig>;
  language?: string;
  cell?: string;
  layout?: string | null;
}

const lock = (
  caption: string,
  states: Record<string, string | undefined> = {},
  extra: Partial<Case> = {},
): Case => ({ caption, hass: smartLockHass, entity: "lock.wohnung", states, ...extra });
const opener = (caption: string, states: Record<string, string | undefined> = {}): Case => ({
  caption,
  hass: openerHass,
  entity: "lock.haustur",
  states,
});

const L = "lock.wohnung";
const S = "sensor.nuki_wohnung_state";
const D = "sensor.nuki_wohnung_door_state";
const OL = "lock.haustur";
const OS = "sensor.nuki_haustur_state";

const GROUPS: [title: string, cases: Case[]][] = [
  [
    "Smart Lock",
    [
      lock("Locked"),
      lock("Unlocked", { [L]: "unlocked", [S]: "unlocked" }),
      lock("Unlatched", { [L]: "unlocked", [S]: "unlatched" }),
      lock("Lock 'n' Go", { [L]: "unlocked", [S]: "lock n go" }),
      lock("Door open, lock locked", { [D]: "door opened" }),
      lock("Door open, lock unlocked", { [L]: "unlocked", [S]: "unlocked", [D]: "door opened" }),
      lock("Blocked", { [L]: "jammed", [S]: "motor blocked" }),
      lock("Unavailable", { [L]: "unavailable", [S]: "unavailable", [D]: "unavailable" }),
      lock("Entity not found", { [L]: undefined }),
    ],
  ],
  [
    "Transition (flashing; dashed with reduced motion)",
    [
      lock("Locking: flashes the unlocked ring", { [L]: "locking", [S]: "locking" }),
      lock("Unlocking: flashes the locked ring", { [L]: "unlocking", [S]: "unlocking" }),
    ],
  ],
  [
    "Door sensor problems: never shown as open",
    [
      lock("Door state unknown", { [D]: "door state unknown" }),
      lock("Calibrating, unlocked", { [L]: "unlocked", [S]: "unlocked", [D]: "calibrating" }),
      lock("Uncalibrated", { [D]: "uncalibrated" }),
      lock("Removed", { [D]: "removed" }),
      lock("Sensor unavailable", { [D]: "unavailable" }),
      lock("Deactivated: no door line", { [D]: "deactivated" }),
      lock("show_door_line: false", {}, { config: { show_door_line: false } }),
    ],
  ],
  [
    "Opener",
    [
      opener("Online"),
      opener("Ring to Open", { [OL]: "unlocked", [OS]: "rto active" }),
      opener("Continuous mode", {
        [OL]: "unlocked",
        "switch.nuki_haustur_continuous_mode": "on",
      }),
      opener("Opening (buzz)", { [OL]: "unlocked", [OS]: "opening" }),
      opener("Boot run", { [OS]: "boot run" }),
      opener("Unavailable", { [OL]: "unavailable", [OS]: "unavailable" }),
    ],
  ],
  [
    "Built-in nuki integration",
    [
      { caption: "Smart Lock with door sensor", hass: builtinDoorHass, entity: "lock.garten" },
      {
        caption: "Door open",
        hass: builtinDoorHass,
        entity: "lock.garten",
        states: { "binary_sensor.garten": "on" },
      },
      { caption: "Opener, online", hass: builtinOpenerHass, entity: "lock.hof" },
      {
        caption: "Opener, Ring to Open or continuous mode",
        hass: builtinOpenerHass,
        entity: "lock.hof",
        states: { "lock.hof": "unlocked" },
      },
      { caption: "No door sensor, locked", hass: builtinHass, entity: "lock.keller" },
      {
        caption: "Unlocked",
        hass: builtinHass,
        entity: "lock.keller",
        states: { "lock.keller": "unlocked" },
      },
      {
        caption: "Unavailable",
        hass: builtinHass,
        entity: "lock.keller",
        states: { "lock.keller": "unavailable" },
      },
    ],
  ],
  [
    "Language, labels, long names",
    [
      lock("German", {}, { language: "de" }),
      lock("German, door problem", { [D]: "calibrating" }, { language: "de" }),
      lock("German, unavailable (two-line label)", { [L]: "unavailable" }, { language: "de" }),
      lock("Label override", {}, { config: { labels: { locked: "zu" } } }),
      lock("Long name", {}, { config: { name: "Wohnungstür im dritten Obergeschoss links" } }),
    ],
  ],
  [
    "Sizes",
    [
      lock("Small (about 3 x 3)", { [D]: "door state unknown" }, { cell: "small" }),
      lock("Large", { [L]: "unlocked", [S]: "unlocked" }, { cell: "large" }),
      lock("Wide and low", { [D]: "door opened" }, { cell: "wide" }),
      lock(
        "Sections view, rows: auto",
        {},
        { cell: "auto", config: { grid_options: { columns: 6, rows: "auto" } } },
      ),
      lock("Masonry view: no height given", {}, { cell: "masonry", layout: null }),
    ],
  ],
];

function buildHass(c: Case): HomeAssistant {
  const hass = c.hass();
  if (c.states) setStates(hass, c.states);
  const language = c.language ?? "en";
  hass.language = language;
  hass.formatEntityState = (stateObj, state) => {
    const value = state ?? stateObj.state;
    return STATE_TEXT[language]?.[value] ?? value;
  };
  return hass;
}

/**
 * Makes the card usable on this page: lock actions change the mocked states
 * with the timing of the reference install (no "unlocking", 5 s of "locking").
 */
function simulate(card: HTMLElementTagNameMap["nuki-ring-card"], initial: HomeAssistant): void {
  let hass = initial;
  const set = (changes: Record<string, string>) => {
    hass = { ...hass, states: { ...hass.states } };
    setStates(hass, changes);
    card.hass = hass;
  };
  const later = (ms: number, changes: Record<string, string>) =>
    window.setTimeout(() => {
      set(changes);
    }, ms);

  initial.callService = (_domain, service, _data, target) => {
    const lock = target?.entity_id ?? "";
    const entry = hass.entities[lock];
    const sensor =
      Object.values(hass.entities).find(
        (e) =>
          e?.device_id === entry?.device_id &&
          /^sensor\..*(?<!door)(?<!security)_state$/.test(e?.entity_id ?? ""),
      )?.entity_id ?? "sensor.none";
    const opener = /opener/i.test(hass.devices[entry?.device_id ?? ""]?.model ?? "");
    if (opener) {
      if (service === "lock") later(800, { [lock]: "locked", [sensor]: "online" });
      if (service === "unlock") later(800, { [lock]: "unlocked", [sensor]: "rto active" });
      if (service === "open") {
        const before = hass.states[sensor]?.state ?? "online";
        const lockBefore = hass.states[lock]?.state ?? "locked";
        later(500, { [lock]: "unlocked", [sensor]: "opening" });
        later(3500, { [lock]: lockBefore, [sensor]: before });
      }
    } else {
      if (service === "lock") {
        set({ [lock]: "locking", [sensor]: "locking" });
        later(5000, { [lock]: "locked", [sensor]: "locked" });
      }
      if (service === "unlock") later(2000, { [lock]: "unlocked", [sensor]: "unlocked" });
      if (service === "open") {
        later(2000, { [lock]: "unlocked", [sensor]: "unlatched" });
        later(5000, { [sensor]: "unlocked" });
      }
    }
    return Promise.resolve();
  };
}

for (const theme of document.querySelectorAll<HTMLElement>(".theme")) {
  const heading = document.createElement("h1");
  heading.textContent = `nuki-ring-card, ${theme.dataset.theme ?? ""} theme`;
  theme.append(heading);

  for (const [title, cases] of GROUPS) {
    const h2 = document.createElement("h2");
    h2.textContent = title;
    const grid = document.createElement("div");
    grid.className = "grid";
    theme.append(h2, grid);

    for (const c of cases) {
      const card = document.createElement("nuki-ring-card");
      card.setConfig({ type: "custom:nuki-ring-card", entity: c.entity, ...c.config });
      const hass = buildHass(c);
      simulate(card, hass);
      card.hass = hass;
      if (c.layout !== null) card.layout = c.layout ?? "grid";

      const cell = document.createElement("div");
      cell.className = `cell ${c.cell ?? ""}`;
      cell.append(card);
      const caption = document.createElement("figcaption");
      caption.textContent = c.caption;
      const figure = document.createElement("figure");
      figure.append(cell, caption);
      grid.append(figure);
    }
  }
}
