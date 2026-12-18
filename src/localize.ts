/// <reference types="vite/client" />
// The card's own strings, one JSON file per language in src/translations.
// A new language is one new file there, named after its language tag
// (fr.json, pt-br.json); nothing else needs to change. English is the
// reference: `npm run lint` fails when a file lacks a key, has one too many,
// or drops a placeholder.
//
// For the lock entity's own states ("Locked", "Unlocking", "Unavailable", ...)
// the card shows Home Assistant's wording instead, in every language it has;
// the entries for them here name the fields in the editor.

import type { DoorState, Label, PendingAction } from "./resolve";
import english from "./translations/en.json";

export type StringKey = keyof typeof english;

// Keys built from the resolver's types. A label or door state added there
// without a string here fails the type check.
type DerivedKey =
  `label.${Label | "not_found"}` | `door.${DoorState}` | `confirm.${PendingAction | "toggle"}`;

const en: Record<StringKey | DerivedKey, string> = english;

export type Strings = Partial<Record<StringKey, string>>;

const files = import.meta.glob<Strings>("./translations/*.json", {
  eager: true,
  import: "default",
});

/** Every language the card has, by lower-case language tag. */
export const LANGUAGES: Record<string, Strings | undefined> = Object.fromEntries(
  Object.entries(files).map(([path, strings]) => [
    path.slice(path.lastIndexOf("/") + 1, -".json".length).toLowerCase(),
    strings,
  ]),
);

/**
 * The string for a key: in the user's language with its region ("pt-BR"),
 * else in the language alone ("pt"), else in English.
 */
export function lookup(
  languages: Record<string, Strings | undefined>,
  key: StringKey,
  language: string | undefined,
): string {
  const tag = (language ?? "en").toLowerCase().replace("_", "-");
  const base = tag.split("-")[0] ?? "en";
  return languages[tag]?.[key] ?? languages[base]?.[key] ?? en[key];
}

/** The string in the user's language, with `{name}` placeholders filled in. */
export function localize(
  key: StringKey,
  language: string | undefined,
  values: Record<string, string> = {},
): string {
  let text = lookup(LANGUAGES, key, language);
  for (const [name, value] of Object.entries(values)) {
    text = text.replace(`{${name}}`, value);
  }
  return text;
}

/**
 * The language of the page, for code that has no `hass` (setConfig,
 * the editor's own errors, the card picker entry): read from Home Assistant's root
 * element, with the document's language as a fallback.
 */
export function pageLanguage(): string {
  const root = document.querySelector<Element & { hass?: { language?: string } }>("home-assistant");
  return root?.hass?.language ?? (document.documentElement.lang || "en");
}
