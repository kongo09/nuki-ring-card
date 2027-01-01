// The card's own strings and the languages it ships.

import { afterEach, describe, expect, it } from "vitest";
import { assertConfig } from "../src/editor";
import { LANGUAGES, localize, lookup, type Strings } from "../src/localize";
import { CARD_TAG } from "../src/nuki-ring-card";
import type { NukiRingCardConfig } from "../src/types";
import de from "../src/translations/de.json";
import en from "../src/translations/en.json";

afterEach(() => {
  document.documentElement.lang = "";
});

describe("languages", () => {
  it("are found from the files in src/translations", () => {
    expect(Object.keys(LANGUAGES).sort()).toEqual(["de", "en", "it"]);
    expect(LANGUAGES.de).toEqual(de);
  });

  it("have every key of the English file, and no other", () => {
    for (const [language, strings] of Object.entries(LANGUAGES)) {
      expect(Object.keys(strings ?? {}).sort(), language).toEqual(Object.keys(en).sort());
    }
  });

  it("keep the placeholders", () => {
    const placeholders = (text: string) => (text.match(/\{[a-z_]+\}/g) ?? []).sort();
    for (const [key, text] of Object.entries(en)) {
      expect(placeholders(de[key as keyof typeof de]), key).toEqual(placeholders(text));
    }
  });
});

describe("localize", () => {
  it("uses the user's language", () => {
    expect(localize("door.open", "de")).toBe("Tür offen");
    expect(localize("door.open", "en")).toBe("Door open");
  });

  it("uses the language without its region", () => {
    expect(localize("door.open", "de-CH")).toBe("Tür offen");
    expect(localize("door.open", "de_AT")).toBe("Tür offen");
    expect(localize("door.open", "en-GB")).toBe("Door open");
  });

  it("uses English for a language it lacks, and when none is known", () => {
    expect(localize("door.open", "fr")).toBe("Door open");
    expect(localize("door.open", undefined)).toBe("Door open");
  });

  it("fills in the placeholders", () => {
    expect(localize("confirm.unlatch", "en", { name: "Flat" })).toBe("Unlatch Flat?");
    expect(localize("confirm.lock", "de", { name: "Wohnung" })).toBe("Wohnung verriegeln?");
  });
});

describe("lookup", () => {
  const languages: Record<string, Strings> = {
    pt: { "door.open": "Porta aberta", "door.closed": "Porta fechada" },
    "pt-br": { "door.open": "Porta aberta (BR)" },
  };

  it("prefers the region, then the language, then English, key by key", () => {
    expect(lookup(languages, "door.open", "pt-BR")).toBe("Porta aberta (BR)");
    expect(lookup(languages, "door.closed", "pt-BR")).toBe("Porta fechada");
    expect(lookup(languages, "door.open", "pt-PT")).toBe("Porta aberta");
    // A community language that is behind: the missing string is English.
    expect(lookup(languages, "door.unknown", "pt-BR")).toBe("Door state unknown");
  });
});

describe("messages outside the card face", () => {
  const config = (extra: object) =>
    ({ type: `custom:${CARD_TAG}`, entity: "lock.a", ...extra }) as NukiRingCardConfig;

  it("config errors are in the language of the page", () => {
    const card = document.createElement(CARD_TAG);
    document.documentElement.lang = "de";
    expect(() => {
      card.setConfig(config({ entity: "light.a" }));
    }).toThrow("Die Entität muss ein Schloss sein");
    expect(() => {
      card.setConfig(config({ entity: undefined }));
    }).toThrow("Es muss eine Entität angegeben werden");
    expect(() => {
      card.setConfig(config({ pending_timeout: -1 }));
    }).toThrow("pending_timeout muss eine Anzahl Sekunden über 0 sein");
    expect(() => {
      assertConfig({ entity: "lock.a", labels: { nope: "x" } });
    }).toThrow("labels.nope muss eine der Beschriftungen der Karte sein");
  });

  it("the card picker describes the card in the language of the moment", () => {
    const entry = window.customCards?.find((card) => card.type === CARD_TAG);
    expect(entry?.description).toBe(
      "Shows a Nuki Smart Lock or Opener as a ring, like the Nuki app.",
    );
    document.documentElement.lang = "de";
    expect(entry?.description).toBe(
      "Zeigt ein Nuki Smart Lock oder einen Opener als Ring, wie die Nuki-App.",
    );
  });
});
