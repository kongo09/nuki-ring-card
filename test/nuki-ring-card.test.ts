import { describe, expect, it, vi } from "vitest";
import { CARD_TAG, NukiRingCard } from "../src/nuki-ring-card";
import type { HomeAssistant, NukiRingCardConfig } from "../src/types";
import { builtinHass, openerHass, setStates, smartLockHass } from "./fixtures";

const TEXT: Record<string, string> = {
  locked: "Locked",
  unlocked: "Unlocked",
  unavailable: "Unavailable",
};

// Home Assistant keeps the same formatter for as long as the language and
// its texts stay the same; the card re-renders when it is replaced.
const formatters = new Map<string, HomeAssistant["formatEntityState"]>();
function formatterFor(language: string): HomeAssistant["formatEntityState"] {
  let format = formatters.get(language);
  if (!format) {
    format = (stateObj, state) => {
      const value = state ?? stateObj.state;
      return language === "en" ? (TEXT[value] ?? value) : `${language}:${value}`;
    };
    formatters.set(language, format);
  }
  return format;
}

/** A fixture with Home Assistant's own formatting of entity states. */
function ha(
  hass: HomeAssistant,
  states: Record<string, string | undefined> = {},
  language = "en",
): HomeAssistant {
  setStates(hass, states);
  hass.language = language;
  hass.formatEntityState = formatterFor(language);
  return hass;
}

async function mount(
  entity: string,
  hass: HomeAssistant,
  config: Partial<NukiRingCardConfig> = {},
): Promise<NukiRingCard> {
  const card = document.createElement(CARD_TAG);
  card.setConfig({ type: `custom:${CARD_TAG}`, entity, ...config });
  card.hass = hass;
  document.body.append(card);
  await card.updateComplete;
  return card;
}

const q = (card: NukiRingCard, selector: string) => card.shadowRoot?.querySelector(selector);
const text = (card: NukiRingCard, selector: string) =>
  q(card, selector)?.textContent.replace(/\s+/g, " ").trim();
const ring = (card: NukiRingCard) => q(card, ".ring-box")?.getAttribute("data-ring");

describe("registration", () => {
  it("registers the element and the picker entry", () => {
    expect(customElements.get(CARD_TAG)).toBe(NukiRingCard);
    expect(window.customCards?.filter((c) => c.type === CARD_TAG)).toHaveLength(1);
  });

  it("rejects a config without a lock entity", () => {
    const card = document.createElement(CARD_TAG);
    expect(() => {
      card.setConfig({ type: "custom:nuki-ring-card" } as NukiRingCardConfig);
    }).toThrow("define an entity");
    expect(() => {
      card.setConfig({ type: "custom:nuki-ring-card", entity: "light.kitchen" });
    }).toThrow("must be a lock");
  });

  it("reports its size for both view types", () => {
    const card = document.createElement(CARD_TAG);
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: 6, rows: 4, min_columns: 3, min_rows: 3 });
  });

  // With rows: auto the sections view gives the card no height; the styles
  // then size the ring from the card's width instead of filling the cell.
  it("marks itself when a sections view sizes it to its content", () => {
    const card = document.createElement(CARD_TAG);
    const base = { type: `custom:${CARD_TAG}`, entity: "lock.wohnung" };
    card.setConfig({ ...base, grid_options: { columns: 6, rows: "auto" } });
    expect(card.hasAttribute("auto-rows")).toBe(true);
    card.setConfig({ ...base, grid_options: { columns: 6, rows: 4 } });
    expect(card.hasAttribute("auto-rows")).toBe(false);
    card.setConfig({ ...base, layout_options: { grid_rows: "auto" } });
    expect(card.hasAttribute("auto-rows")).toBe(true);
    card.setConfig(base);
    expect(card.hasAttribute("auto-rows")).toBe(false);
  });

  it("renders nothing before it has a config and hass", async () => {
    const card = document.createElement(CARD_TAG);
    document.body.append(card);
    await card.updateComplete;
    expect(q(card, "ha-card")).toBeNull();
  });
});

describe("rings", () => {
  it("locked: a full bright ring, the name and the door line", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()));
    expect(ring(card)).toBe("locked");
    expect(q(card, "circle.bright")).not.toBeNull();
    expect(text(card, ".label")).toBe("Locked");
    expect(text(card, ".name")).toBe("Wohnung");
    expect(text(card, ".secondary")).toBe("Door closed");
    expect(q(card, ".secondary.warning")).toBeNull();
  });

  it("unlocked: a ring with a gap", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass(), { "lock.wohnung": "unlocked" }));
    expect(ring(card)).toBe("unlocked");
    expect(q(card, "path.bright")).not.toBeNull();
    expect(q(card, "circle")).toBeNull();
    expect(text(card, ".label")).toBe("Unlocked");
  });

  it("door open: a dim ring with a bright top arc; the lock state stays in the ring", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "sensor.nuki_wohnung_door_state": "door opened" }),
    );
    expect(ring(card)).toBe("door_open");
    expect(q(card, "circle.dim")).not.toBeNull();
    expect(q(card, "path.bright")).not.toBeNull();
    expect(text(card, ".label")).toBe("Locked");
    expect(text(card, ".secondary")).toBe("Door open");
  });

  it("blocked: a muted ring", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass(), { "lock.wohnung": "jammed" }));
    expect(ring(card)).toBe("blocked");
    expect(q(card, "circle.muted")).not.toBeNull();
    expect(text(card, ".label")).toBe("Blocked");
  });

  it("unavailable", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "lock.wohnung": "unavailable" }),
    );
    expect(ring(card)).toBe("unavailable");
    expect(text(card, ".label")).toBe("Unavailable");
  });

  it("a missing entity: says so and shows the entity ID", async () => {
    const card = await mount("lock.gone", ha(smartLockHass()));
    expect(ring(card)).toBe("unavailable");
    expect(text(card, ".label")).toBe("Not found");
    expect(text(card, ".name")).toBe("lock.gone");
    expect(q(card, ".secondary")).toBeNull();
  });

  it("flashes while the lock is in transition", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass(), { "lock.wohnung": "locking" }));
    expect(ring(card)).toBe("unlocked");
    expect(q(card, ".ring.flash")).not.toBeNull();
    expect(text(card, ".label")).toBe("locking");
    expect(q(card, ".ring-box")?.getAttribute("aria-busy")).toBe("true");
  });

  it("does not flash when settled", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()));
    expect(q(card, ".ring.flash")).toBeNull();
    expect(q(card, ".ring-box")?.getAttribute("aria-busy")).toBe("false");
  });

  it("hides the drawing from screen readers; the state is real text", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()));
    expect(q(card, "svg.ring")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("door line", () => {
  it("warns with an icon when the door sensor has a problem", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "sensor.nuki_wohnung_door_state": "door state unknown" }),
    );
    expect(ring(card)).toBe("locked");
    expect(text(card, ".secondary.warning")).toBe("Door state unknown");
    expect(q(card, ".secondary.warning svg")).not.toBeNull();
  });

  it("is hidden with show_door_line: false, warnings included", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "sensor.nuki_wohnung_door_state": "calibrating" }),
      { show_door_line: false },
    );
    expect(q(card, ".secondary")).toBeNull();
  });

  // Cards side by side keep their rings and names level.
  it("is an empty line without a door sensor", async () => {
    const card = await mount("lock.keller", ha(builtinHass()));
    expect(ring(card)).toBe("locked");
    expect(q(card, ".secondary.empty")?.getAttribute("aria-hidden")).toBe("true");
    expect(text(card, ".secondary")).toBe("");
  });

  it("is an empty line on an Opener, and absent with show_door_line: false", async () => {
    const card = await mount("lock.haustur", ha(openerHass()));
    expect(q(card, ".secondary.empty")).not.toBeNull();
    card.setConfig({ type: `custom:${CARD_TAG}`, entity: "lock.haustur", show_door_line: false });
    await card.updateComplete;
    expect(q(card, ".secondary")).toBeNull();
  });
});

describe("Opener", () => {
  it("shows online and ring to open", async () => {
    const hass = ha(openerHass());
    const card = await mount("lock.haustur", hass);
    expect(ring(card)).toBe("locked");
    expect(text(card, ".label")).toBe("Online");

    card.hass = ha(
      { ...hass, states: { ...hass.states } },
      { "lock.haustur": "unlocked", "sensor.nuki_haustur_state": "rto active" },
    );
    await card.updateComplete;
    expect(ring(card)).toBe("unlocked");
    expect(text(card, ".label")).toBe("Ring to Open");
  });
});

describe("text", () => {
  it("uses the name from the config", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()), { name: "Front door" });
    expect(text(card, ".name")).toBe("Front door");
  });

  it("lets Home Assistant format locked, and translates its own strings", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "sensor.nuki_wohnung_door_state": "removed" }, "de"),
    );
    expect(text(card, ".label")).toBe("de:locked");
    expect(text(card, ".secondary")).toBe("Türsensor entfernt");
  });

  it("falls back to English for a language it does not have", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), { "lock.wohnung": "jammed" }, "fr"),
    );
    expect(text(card, ".label")).toBe("Blocked");
  });

  it("takes label overrides from the config", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()), {
      labels: { locked: "zu", blocked: "klemmt" },
    });
    expect(text(card, ".label")).toBe("zu");
  });
});

describe("updates", () => {
  it("re-renders when one of its entities changes", async () => {
    const hass = ha(smartLockHass());
    const card = await mount("lock.wohnung", hass);
    card.hass = ha({ ...hass, states: { ...hass.states } }, { "lock.wohnung": "unlocked" });
    await card.updateComplete;
    expect(ring(card)).toBe("unlocked");
  });

  it("re-renders when a discovered sibling changes", async () => {
    const hass = ha(smartLockHass());
    const card = await mount("lock.wohnung", hass);
    card.hass = ha(
      { ...hass, states: { ...hass.states } },
      { "sensor.nuki_wohnung_door_state": "door opened" },
    );
    await card.updateComplete;
    expect(ring(card)).toBe("door_open");
  });

  it("skips rendering when an unrelated entity changes", async () => {
    const hass = ha(smartLockHass());
    const card = await mount("lock.wohnung", hass);
    const render = vi.spyOn(
      NukiRingCard.prototype as unknown as { render: () => unknown },
      "render",
    );
    card.hass = ha({ ...hass, states: { ...hass.states } }, { "sensor.nuki_wohnung_rssi": "-70" });
    await card.updateComplete;
    expect(render).not.toHaveBeenCalled();

    card.hass = ha({ ...hass, states: { ...hass.states } }, { "lock.wohnung": "unlocked" });
    await card.updateComplete;
    expect(render).toHaveBeenCalledTimes(1);
    render.mockRestore();
  });

  it("re-renders when the language changes", async () => {
    const hass = ha(smartLockHass(), { "lock.wohnung": "jammed" });
    const card = await mount("lock.wohnung", hass);
    expect(text(card, ".label")).toBe("Blocked");
    card.hass = { ...hass, language: "de" };
    await card.updateComplete;
    expect(text(card, ".label")).toBe("Blockiert");
  });

  it("re-renders when Home Assistant's state texts arrive", async () => {
    const hass = ha(smartLockHass());
    const raw = { ...hass, formatEntityState: (_: unknown, state?: string) => state ?? "" };
    const card = await mount("lock.wohnung", raw);
    expect(text(card, ".label")).toBe("locked");
    card.hass = { ...raw, formatEntityState: (_: unknown, state?: string) => `HA ${state ?? ""}` };
    await card.updateComplete;
    expect(text(card, ".label")).toBe("HA locked");
  });

  it("finds siblings once the states arrive", async () => {
    const full = ha(smartLockHass(), { "sensor.nuki_wohnung_door_state": "door opened" });
    const card = await mount("lock.wohnung", { ...full, states: {} });
    expect(text(card, ".label")).toBe("Not found");
    card.hass = full;
    await card.updateComplete;
    expect(ring(card)).toBe("door_open");
  });

  it("picks up a new config", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass()));
    card.setConfig({ type: "custom:nuki-ring-card", entity: "lock.wohnung", name: "Neu" });
    await card.updateComplete;
    expect(text(card, ".name")).toBe("Neu");
  });
});

describe("unavailable", () => {
  it("does not add a door warning on top", async () => {
    const card = await mount(
      "lock.wohnung",
      ha(smartLockHass(), {
        "lock.wohnung": "unavailable",
        "sensor.nuki_wohnung_door_state": "unavailable",
      }),
    );
    expect(ring(card)).toBe("unavailable");
    expect(q(card, ".secondary.warning")).toBeNull();
    expect(text(card, ".secondary")).toBe("");
  });

  it("keeps the door line while blocked", async () => {
    const card = await mount("lock.wohnung", ha(smartLockHass(), { "lock.wohnung": "jammed" }));
    expect(text(card, ".secondary")).toBe("Door closed");
  });
});
