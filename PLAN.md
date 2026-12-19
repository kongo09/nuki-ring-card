# Implementation plan: nuki-ring-card

Status: plan agreed on 2026-12-17; no code written yet.
Product spec: [nuki-ring-card-spec.md](nuki-ring-card-spec.md).
Repository: <https://github.com/kongo09/nuki-ring-card> (owner `kongo09`).
Name: `nuki-ring-card`, element `custom:nuki-ring-card`. Decided; the README carries an
"unofficial, not affiliated with Nuki" line.

Sources read for this plan:

- Frontend docs: <https://contributors.home-assistant.io/frontend/> (custom cards, resources, live demos)
- Card editor and picker: <https://contributors.home-assistant.io/frontend/custom-ui/card-editor/>
- Marketplace packaging: <https://contributors.home-assistant.io/marketplace/guides/dashboard/>
- Catalog: <https://contributors.home-assistant.io/marketplace/guides/catalog/>, releases:
  <https://contributors.home-assistant.io/marketplace/guides/releases/>
- Quality scale: <https://www.home-assistant.io/docs/quality_scale/> and the rule list at
  <https://contributors.home-assistant.io/core/quality-scale/rules/>

## 1. What "Gold" means for a card

A card cannot formally earn Gold. The quality scale grades Python integrations in core
(`manifest.json`, `quality_scale.yaml`, checked by hassfest). Marketplace content is always in
the "Custom" tier, and dashboard plugins have no tier at all.

Gold is therefore a self-imposed bar: each rule is either translated to its card equivalent or
marked not applicable. The table below is published in the repository's README.

| Quality scale theme | Card equivalent | In spec today? |
|---|---|---|
| UI setup, reconfigure | Visual editor covers every option; YAML never required | Yes |
| Discovery | Sibling auto-discovery from the entity and device registry; stub config prefers Nuki locks | Partly |
| Translations | All strings in locale files, `en` and `de`, state text through `hass.formatEntityState()`, structure open for community languages | Partly |
| Unavailable handling, no log spam | Unavailable, unknown and missing-entity states render cleanly; warn once in the console, not on every update | Partly |
| Repairs, stale devices | Clear error card for a removed or renamed entity; config migration if options are ever renamed | No |
| Diagnostics | A `debug` option that shows a copyable block on the card (resolved state, discovered entities, versions, no tokens); version banner in the console | No |
| Full test coverage | Over 95% on resolver, discovery, actions, pending logic, card and editor rendering | Resolver only |
| Extensive docs for non-technical users | Supported devices and integrations, use cases, every option, examples, known limitations, troubleshooting, install and removal | Options only |
| Integration owner | CODEOWNERS, issue templates, changelog, security policy | No |
| Not applicable | Config entries, polling, reauthentication, firmware updates, brands repository, entity and device creation | – |

## 2. Changes to the spec

These replace or extend the matching parts of the spec.

1. **Drop `custom-card-helpers`** (spec section 7). It is unmaintained. Write the small action
   handler ourselves and use the documented card API and `window.loadCardHelpers()`.
2. **Subscribe to the `states` context** through a `context-request` event instead of
   re-rendering on every `hass` change, with a `hass` fallback for older versions. Always
   unsubscribe in `disconnectedCallback`.
3. **Use the official live demo** (`ha-embed-card` from `demo.home-assistant.io/embed.js`, hosted
   on GitHub Pages) as the public demo. Keep a local mocked page for the all-states grid:
   in the embed, confirmations and more-info do nothing.
4. **Name the repository `nuki-ring-card`** so the file name matches and `filename` in
   `hacs.json` becomes optional. Ship a single JS file as a release asset; no ZIP needed.
5. **Add accessibility**: keyboard activation, visible focus ring, `aria-label` that includes the
   state, and no state conveyed by colour alone.
6. **Set a minimum Home Assistant version** in `hacs.json` once the APIs we rely on are known.
7. **Show state text with `hass.formatEntityState()`** where the text is a plain entity state;
   use our own locale strings only for the card-specific words (blocked, ring-to-open,
   continuous, door open, booting).
8. **Build the editor with `getConfigForm()`**, not `getConfigElement()` (spec section 5). This
   is the documented way: we return a schema and Home Assistant renders the form with the same
   controls as the built-in cards, so there is no editor element of our own to maintain. Use
   `expandable` groups for the labels and the actions, `computeLabel` and `computeHelper` for
   translated labels, and `assertConfig` to fall back to YAML for configs the form cannot show.
9. **Register `getEntitySuggestion`** in the `window.customCards` entry so the card is suggested
   for lock entities, and set `preview: true` with a stub config that works in any home.

## 3. Phases

Each phase ends with a check that must pass before the next one starts.

### Phase 1: Scaffold

- TypeScript, Lit, Vite, Vitest, ESLint, Prettier, strict `tsc`.
- Dev container with a Home Assistant instance and fixture entities for nuki_ng, the built-in
  `nuki` integration and the Opener.
- Project scripts refuse to start without `/.dockerenv`; `GUIDE_ALLOW_HOST=1` overrides.

Done when: an empty card builds and loads in the container's Home Assistant.

**Done on 2026-12-17.** How to use it:

- Start: `docker compose -f .devcontainer/docker-compose.yml up -d`, or "Reopen in Container"
  in VS Code. Containers: `nuki-ring-card-dev-1` (Node), `nuki-ring-card-homeassistant-1`
  and `nuki-ring-card-bridge-1` (simulated Nuki Bridge, since 2026-12-17).
- Inside the dev container: `npm run check` (types, lint, tests, build), `npm run dev`
  (rebuild on change), `npm run ha:onboard` (once per fresh Home Assistant volume).
- Home Assistant: <http://127.0.0.1:8123/nuki-dev/0>, no login from the host (user `dev`,
  password `dev-dev-dev` if asked). Reload the browser after a build.
- Fixtures (since 2026-12-17): both integrations run for real against simulated Nuki
  Bridges in `dev/bridge/bridge.mjs`; nothing of either integration is kept or rebuilt in
  the repository. `npm run ha:onboard` sets both up through their config flows.
  - nuki_ng: `lock.wohnung` (Smart Lock with door sensor) and `lock.haustur` (Opener),
    Bridge on port 8081. The script downloads nuki_ng 0.5.5, pinned by commit, from GitHub
    into a Docker volume that is Home Assistant's `custom_components`, restarts Home
    Assistant once, and renames the two devices and locks as on the reference install.
    Setting up a fresh test instance therefore needs network access to GitHub.
  - Built-in nuki: `lock.garten` (Smart Lock with door sensor) and `lock.hof` (Opener),
    Bridge on port 8080.
  - The `rest_command.bridge_sim` action reaches what Home Assistant cannot do itself
    (door, motor block, continuous mode started in the Nuki app).
- History: until 2026-12-17 the nuki_ng fixtures came from a stand-in integration written
  for this repository, and the built-in case from a template lock `lock.keller`. The owner
  first had the stand-in trimmed, then replaced by the real nuki_ng. Run against the real
  nuki_ng 0.5.5 with real mouse input: eleven scenarios passed (tap, double tap, hold, Ring
  to Open, continuous mode from the card and from outside, door opener, motor block, door
  opened, unknown and closed). Seen on the way: nuki_ng 0.5.5 reports "unlocking" and
  "jammed" on the lock entity when the Bridge does; the card showed both correctly.
  The simulated Bridges follow the Bridge HTTP API as the two integrations use it; they
  are not checked against a real Bridge.

Findings from the reference install that phase 2 builds on:

- Models are `Nuki Smart Lock` and `Nuki Opener`; `model_id` is empty. `device_type: auto` can
  read the model, with the continuous-mode switch as a second signal.
- The lock was renamed: the device is "Nuki Wohnung", so the sensors are
  `sensor.nuki_wohnung_*`, but the lock is `lock.wohnung`. Discovery must go through the
  device, never by building sensor IDs from the lock's ID.
- Siblings end in `_state`, `_door_state` and `_continuous_mode`. `_door_security_state` also
  ends in `_state`, so match the longest suffix first. Still to check in the nuki_ng source:
  whether the entities carry a more stable marker than the entity ID (a user can rename it).
- Never pick `binary_sensor.*_door_open` or `binary_sensor.*_locked`.
- The Opener has no door sensors. The Smart Lock has a battery sensor (for the v1.1 badge).

### Phase 2: Core logic, no UI

- Pure state resolver from spec section 3.2, table-driven tests.
- Sibling discovery from the entity and device registry (spec section 4).
- Pending state machine with timeout (spec section 3.3).

Done when: acceptance criteria 2, 3 and 5 pass as unit tests.

**Done on 2026-12-17.** 92 unit tests; the logic modules are at 100% line coverage. Criteria
1 to 5 are covered at the logic level in `test/model.test.ts`. Also checked in the container's
Home Assistant: discovery finds the right siblings from `hass.entities` and `hass.devices`,
and door state unknown, door opened, motor blocked, continuous mode and boot run resolve as
specified. The placeholder card prints the resolved values as text until phase 3.

Modules: `src/resolve.ts` (state resolution), `src/discovery.ts` (siblings and device type),
`src/pending.ts` (transition flash), `src/model.ts` (glue).

Decisions taken in this phase, beyond or against the spec:

- **A deactivated door sensor counts as no door sensor** (no line, no warning). The spec
  (3.2, rule 8) lists it as a warning, but with auto-discovery every lock without a door
  sensor would then show a permanent warning. "Removed" stays a warning.
- **`door_entity` may be a `binary_sensor`** (on = open, off = closed). That gives users of
  the built-in integration a door state. Discovery never picks one by itself.
- **The flash also ends when the state sensor settles**, not only the lock entity. An
  unlatch from "unlocked" never changes the lock entity; without this it would flash until
  the timeout. Without a state sensor it still does: phase 4 decides whether such an action
  starts a flash at all.
- **Opener "boot run" is checked before "locked"**, because the lock entity still says locked
  while the Opener boots.
- **"unlatched" and "lock 'n' go" are always shown** as the text; no option for it.
- Discovery matches siblings on the lock's device by entity ID suffix, then by name. The
  nuki_ng source confirms there is no more stable marker a card can see.

Open for later phases:

- There is no way yet to turn off a discovered sibling (e.g. hide the door line's source).
  `show_door_line: false` covers the visible part; decide in phase 5 if more is needed.
- Home Assistant serves `/local/` with a 31-day cache. In the dev instance, reload with
  Ctrl+F5 after a build. Marketplace installs get a version in the URL, so users are fine.

### Phase 3: Card

- SVG rings, scaling with a 1:1 aspect ratio, theme variables, reduced motion.
- `getGridOptions()`, `getCardSize()`.
- Error and unavailable rendering, accessibility.

Done when: every state shows correctly on the local grid page in light and dark themes.

**Done on 2026-12-17.** 116 tests. Checked by screenshot: every state in both themes on the
preview page, the dashed ring with reduced motion, four sizes, and the three fixture cards in
a sections view of the container's Home Assistant.

- Preview page: `npm run demo` in the dev container, then <http://127.0.0.1:5173/demo/>.
  It reuses the test fixtures (`test/fixtures.ts`) and lists its cases in `demo/demo.ts`.
- `npm run dev` now runs `scripts/dev.mjs`, which polls `src` and rebuilds. File change
  events do not cross the Windows-to-container mount, so the bundler's own watch mode never
  fires; the preview server polls for the same reason.
- Files: `src/nuki-ring-card.ts` (element), `src/styles.ts`, `src/localize.ts` (`en`, `de`).

Decisions taken in this phase:

- **"Locked", "Unlocked" and "Unavailable" come from Home Assistant**
  (`hass.formatEntityState`), so they are right in every language it has. The card's own
  strings cover the rest, capitalised to match. The spec's examples were lower case.
- **Geometry measured from two Nuki app screenshots** (2026-12-17) and matched: stroke 5.4 %
  of the ring's outer diameter, gap and door-open arc 90° (the spec said about 60°), straight
  ends, door-open track at 15 % of the ring colour, label 9.1 % of the diameter in regular
  weight. Blocked and unavailable use 40 % so they stay readable as a ring.
- **With the door open, the ring keeps the lock's word and the line below says "Door open"**,
  as the app does. The spec's `door_open` label is gone, and so is its override.
- **A Smart Lock in transition says so in the ring**: "Locking", "Unlocking", "Opening"
  (Home Assistant's own words for these lock states), while the ring of the state before
  flashes. This holds for a transition the lock reports and for a pending action from the
  card; the pending state now carries the action for that (`Pending.action`). The Opener
  keeps its label, except "Open" for a pending buzz.
- Not matched to the app: the app writes states in lower case ("unlocked") and sets the name
  much larger than the card does; the card keeps Home Assistant's capitalisation and type
  sizes for the name and the door line. Capitalisation as in Home Assistant was confirmed by
  the owner on 2026-12-17.
- **`show_door_line: false` hides door warnings too.** The door-open ring still appears.
- **No door warning while the lock itself is unavailable.**
- **The card updates only when one of its own entities changes** (`shouldUpdate` on `hass`).
  This replaces spec change 2 (the `states` context): same effect, works on every version.
- **Masonry views get a fixed 180 px ring**; sections and panel views scale it to the space.
  The size comes from CSS container queries, with a fixed-size fallback.
- **Accessibility so far**: the state is real text, the drawing is hidden from screen
  readers, the warning has an icon as well as a colour, the name has a tooltip when cut off.
  Button role, keyboard and focus ring come with the actions in phase 4.
- `labels:` overrides already work (planned for phase 6); the German strings still need a
  review by a native speaker in phase 6.

### Phase 4: Actions

- Tap, double tap, hold, confirmation, haptics.
- No action while unavailable or blocked, except more-info.

Done when: acceptance criteria 1 and 4 pass against the container's Home Assistant.

**Done on 2026-12-17.** 200 tests. Checked against the container's Home Assistant with real
mouse input on the dashboard, in German:

| Step | Result |
| --- | --- |
| Smart Lock locked, tap | "Unlocking" and flash after about 250 ms (the double-tap wait), "Unlocked" when the state arrives; `lock.unlock` sent |
| Smart Lock unlocked, tap | "Locking" and flash, "Locked" after 5 s; `lock.lock` sent |
| Smart Lock, double tap | No function: the first tap acts, the second is ignored while the ring flashes |
| Smart Lock, hold | `lock.open` sent at once, no dialog: "Opening", "Unlatched", "Unlocked" |
| Smart Lock, hold with `confirmation: true` in the config | Home Assistant's dialog "Open the door Wohnung?"; Cancel sends nothing; OK sends `lock.open` |
| Smart Lock, motor blocked | Tap, double tap and hold send nothing and open no dialog |
| Opener, tap twice | "Online", "Ring to Open", "Online", no flash; `lock.unlock`, `lock.lock` sent |
| Opener, double tap (from online and from Ring to Open) | "Continuous mode"; `switch.turn_on` sent; a tap then sends `lock.lock`, back to "Online", switch off |
| Opener, hold | `lock.open` sent at once, no dialog: "Open", back to "Online" |
| Lock entity only | Tap toggles, no flash needed (state arrives at once) |
| `more-info`, action on another entity, `navigate` | Dialog opens; the action and the navigation are run by Home Assistant |

Decisions taken while building:

- **Defaults (set by the owner on 2026-12-17).** Smart Lock: tap unlocks when locked and
  locks when unlocked, hold unlatches, double tap has no function. Opener: tap switches Ring
  to Open on; double tap switches continuous mode on; a tap in either mode goes back to
  online; hold opens. No gesture asks for confirmation by default. Each can be replaced
  by `tap_action`, `double_tap_action`, `hold_action`, and all three must be configurable
  in the editor (phase 5).
- **Continuous mode.** Double tap turns the continuous mode switch on, so the default exists
  only when that entity is found. Leaving it is `lock.lock`: nuki_ng ends continuous mode
  when the Opener is locked. The fixture now does the same.
- **What the card runs itself.** `toggle` and `lock.lock`, `lock.unlock`, `lock.open` on the
  card's own lock, because only these can start the flash. Everything else (`navigate`, `url`,
  actions on other entities) is handed to Home Assistant with the `hass-action` event;
  `more-info` with `hass-more-info`. These are never blocked.
- **When nothing is sent.** Unavailable, blocked, while the ring flashes (one action at a
  time).
- **Flash.** Starts with the action, not with the lock's answer. Ends when the lock leaves its
  state, when the state sensor settles, or after `pending_timeout` (30 s). A lock action that
  changes nothing (lock while locked) is sent without a flash. An unlatch from "unlocked"
  with no state sensor flashes for 5 s at most, because nothing will report its end; with
  nuki_ng it ends when the service call returns (see phase 10). A failed action ends the
  flash and gives the failure haptic.
- **Confirmation.** Off by default (owner's decision); on with `confirmation` on an action.
  Home Assistant's own dialog through the card helpers, with the browser's
  dialog as fallback. Text and exemptions from the action's `confirmation` are honoured.
- **Gestures.** Hold is 500 ms; a second tap within 250 ms is a double tap. With a double-tap
  action set (Opener), a single tap therefore acts 250 ms late; without one (Smart Lock) it
  acts at once.
  Moving more than 10 px cancels (scrolling). Enter and Space act as a tap; double tap and hold
  have no keyboard equivalent yet.
- **Accessibility.** The card is one button with a label made of name, state and door state.

Known gaps:

- With the door open, an action shows neither flash nor transition word; the ring only
  changes when the new state arrives (door open takes priority in the resolver).
- "Locking" reported by the lock without an action from this card is drawn from the
  unlocked ring, also when the lock was already locked.

### Phase 5: Editor and picker

- `getConfigForm` with the full schema, including `tap_action`, `double_tap_action` and
  `hold_action` (required by the owner), `getStubConfig` (first `lock.*` entity, with a fallback
  when the home has none), `window.customCards` entry with `preview`, `documentationURL` and
  `getEntitySuggestion`.
- The `debug` option and its copyable block.

Done when: acceptance criterion 6 passes.

**Done on 2026-12-17.** 225 tests. Criterion 6 checked in the container's Home Assistant on a
dashboard managed in the UI: the card is in the picker ("By card") with a live preview, the
form opens, a change in the form shows in the preview, Save writes the card, and the card
works on the dashboard. No YAML involved. Also checked there: the suggestion under
"Community" when a Nuki lock is picked first ("By entity"), the German form, the ring texts
written under `labels`, and the `debug` block.

Decisions taken while building:

- **Editor.** Home Assistant's built-in form editor through `getConfigForm`; the card ships
  no editor element (reversed on 2026-12-18, see below). Every option is in the form:
  entity (locks only), name, device type; panels for interactions (the three actions, with
  Home Assistant's action picker), display, entities and the ring texts; the diagnostics
  switch.
- **Both open points are settled:** the three actions and the `labels` map fit the form.
  Nothing is YAML-only. (Not true for the confirmation until 2026-12-18, see below.)
- **Gestures from a list, 2026-12-18.** Two findings by the owner: a confirmation could
  only be written in YAML, because Home Assistant's action picker has no field for it, and
  assigning, say, unlock to a double tap meant composing a whole action in that picker. Now
  each gesture has a list (`tap`, `double_tap`, `hold`: default, toggle, lock, unlock,
  open, continuous, none, custom) and a switch `<gesture>_confirmation`. They are new
  top-level options because the form cannot write into the middle of `<gesture>_action`.
  The picker stays, in a panel "Custom actions". Rules: the
  list decides; "custom" or an empty list uses `<gesture>_action` if set, else the default,
  so cards from before the list are unchanged. The switch adds a confirmation unless the
  action carries its own `confirmation` key (text, exemptions or `false`). A value that is
  not on the list is refused by `setConfig`, so that a typo cannot end in an action on the
  lock. A new card does not get the three lists written out; empty reads as the default.
- **The card's own editor element, 2026-12-18.** The owner asked that the lists offer only
  what the chosen device has. A form from `getConfigForm` is fixed when the editor opens
  and gets neither the config nor `hass`, so this reverses the first decision above: the
  card now has `getConfigElement` and ships `nuki-ring-card-editor`
  (`src/editor-element.ts`). It stays thin: it shows the form of `src/editor.ts` with Home
  Assistant's `ha-form` and builds it for the device (`formDevice`): type, whether the lock
  entity supports "open", and whether the card can switch an Opener's continuous mode. The
  Opener gets its own words (Ring to Open on, off; trigger the door opener). A choice the
  config already has stays on its list. What the element has to do itself, and
  `hui-form-editor` did before: fall back to Home Assistant's labels for entity, name and
  the three actions, refuse a config through `setConfig` (`assertConfig`), and make sure
  `ha-form` is loaded, through the button card's editor.
- **Tried in the test Home Assistant** with a headless browser (Playwright, installed in
  the dev container under `/tmp/pw`, not part of the project): the element created through
  `getConfigElement` on the "Nuki card" dashboard, for all four devices. The lists were as
  intended, a pick and a switch produced `double_tap: unlock` and `hold_confirmation: true`.
  Not tried: the card's edit dialog itself, because that dashboard is in YAML mode and has
  none, and the loading of `ha-form`, because it was loaded already on that page.
  Released as v0.2.0 on 2026-12-18.
- **The edit dialog and the "Ask first" switch, 2026-12-18.** The edit dialog itself was
  tried afterwards, on a storage dashboard created for it and deleted again: the form comes
  up for `lock.wohnung`, with the preview. The README's editor screenshot is from there.
  It showed "Ask first" above the middle of its list. Home Assistant 2026.12 gives a switch
  the height of a list (`min-height: 56px` in `ha-selector-boolean`) but its `ha-switch` is
  a column, so the switch stays at the top. The fields sit in nested shadow roots that a
  style of the editor does not reach, and Home Assistant offers no variable for this. So
  the editor adds `ha-switch{justify-content:center}` to each `ha-selector-boolean` of its
  own form as it appears (`styleWithin` in `src/form-style.ts`: a `MutationObserver` per
  shadow root, and `customElements.whenDefined` for fields Home Assistant loads late).
  This depends on Home Assistant's internals: where they differ, the rule matches nothing
  and the switch stays where Home Assistant puts it. Remove it once Home Assistant centres
  the switch itself. Released as v0.2.1 the same day.
- **The name as a second place to tap, 2026-12-18.** The owner asked that the name and the
  door line take an action too, by default "more-info". Until now the whole card was one
  button. Now the ring area is the button with the three gestures, and the name and the
  door line together are a second one with a tap only (click, Enter, Space). `name_tap`
  picks from a list: `more-info`, `ring` (they belong to the ring again, as before), `none`
  and `custom` with `name_tap_action`; without a choice it is the custom action if there
  is one, else the details (`nameActionFor` in `src/actions.ts`). The list is the same for
  every device, and it has no lock actions and no "Ask first": the ring is the place for
  those, and a custom action can still do both. The action runs through the same code as
  a gesture's, so a custom action on the lock gets the flash. This changes existing cards:
  a tap on the name no longer moves the lock. Tried in the test Home Assistant on all four
  devices: a click on the name opens the details and leaves the lock alone, a tap on the
  ring still locks and unlocks (`lock.wohnung`, `lock.garten`), Tab goes from the ring to
  the name and Enter opens the details.
- **The action picker under its list, 2026-12-18.** The owner found that an action could
  be set in the panel "Custom actions" while the list above still said "Default", so that
  the action did nothing. The panel is gone: a list that says "custom" gets its
  `<name>_action` field right below it, and no other list has one (`customAction` in
  `src/editor.ts`; the editor element builds the form anew when a list changes to or from
  "custom"). An action without a choice counts in the card, so the form reads it as
  "custom" (`formData`); the next change in the form then writes that choice into the
  config, which changes nothing in what the card does. Choosing something else hides the
  field and keeps the action in the config. The helper texts of the action fields went
  with the panel. Tried in the edit dialog of the test Home Assistant: the field came and
  went for "On hold" and "On tap on the name". Released with the name tap as v0.3.0 the
  same day.
- **Picker above "Ask first", 2026-12-18.** The owner saw the picker under "Ask first":
  the list and the switch share a grid row, which becomes two rows on a narrow screen, and
  the picker came after the grid. Now a gesture with a picker has three rows of its own,
  list, picker, switch; without a picker, list and switch share a row as before. A nested
  column for list and picker was not taken: on a wide screen the picker would get half the
  width, too little for an action with a target.
- **List and "Ask first" stacked, 2026-12-18.** The owner then asked that the two never
  share a row. Each gesture is now three plain fields, one below the other: list, picker
  if the list says "custom", switch. With the shared row gone, a switch no longer sits next
  to a list, so the style that centred it (`src/form-style.ts`, 0.2.1) is removed, and with
  it the card's only reach into Home Assistant's form internals.
  Released as v0.3.1 the same day; the owner confirmed on the real setup that it works.
- **Toggles and defaults.** The form shows an option that was never set as "off", and a
  card cannot change that with `getConfigForm`. So a card created in the UI gets
  `show_door_line` and `flash_on_action` written out (flash: on for a Smart Lock, off for
  an Opener, as detected for the chosen lock). For hand-written YAML without these keys
  the helper text under each toggle states the default. Side effect: changing the entity
  of an existing card from a Smart Lock to an Opener keeps the flash setting.
- **Language of the form.** `getConfigForm` gets no `hass`; the language is read from Home
  Assistant's root element, then from the document. Entity, name and the three actions use
  Home Assistant's own words.
- **Invalid YAML.** `assertConfig` sends a config the form would damage (wrong types,
  unknown label keys) to the YAML editor.
- **Card picker.** Starts with a Nuki lock if the home has one, any lock otherwise, and an
  empty card ("Not found") in a home without locks; `entity: ""` is therefore accepted.
- **Suggestion.** Only for locks from nuki_ng or the built-in nuki integration, or whose
  device names Nuki as manufacturer or model. `getEntitySuggestion` exists since Home
  Assistant 2026.6; older versions ignore it.
- **Preview and edit mode.** The card stays fully functional there, like Home Assistant's
  own cards (owner's decision on 2026-12-17; a first version sent nothing while Home
  Assistant's `preview` mark was set).
- **`debug`.** A block under the ring with a Copy button: versions, language, the entities
  with their states and how they were found, and the resolved view. No tokens, addresses or
  user names. In a small grid cell the block scrolls and squeezes the ring; it is meant to
  be switched on only to report a problem.

Not checked: the clipboard itself in a real browser (the headless browser refuses it; the
copy is covered by a unit test), and the form on a phone.

### Phase 6: Translations

- Locale files for `en` and `de`, label overrides from the card config.
- A lint that fails on a key missing from any locale.

Done when: the card and editor show no hard-coded string in either language.

**Done on 2026-12-17.** 235 tests. Checked in the container's Home Assistant with the user's
language set to German: card, editor form and panel titles are German; the built file holds
both languages.

- **Files.** `src/translations/en.json` and `de.json`, 65 keys each, flat keys
  (`door.open`, `editor.state_entity.helper`). A community language is one new file named
  after its language tag (`fr.json`, `pt-br.json`); it is picked up at build time with no
  other change.
- **Fallback.** Language with region, then the language alone, then English, key by key, so
  a language file that is behind shows English for the missing strings only.
- **Lint.** `scripts/check-translations.mjs`, part of `npm run lint`: fails on a missing
  key, a key that English lacks, an empty string, a lost `{placeholder}` and a badly named
  file. Tried on a broken copy: all five are reported. The type check also fails when the
  resolver gains a label or door state without an English string.
- **Nothing hard-coded is left** on the card or in the editor: config errors, the reasons
  the form falls back to YAML and the description in the card picker moved to the files.
  They are shown in the page's language, since no `hass` is at hand there.
- **Left in English on purpose:** the product name "Nuki Ring Card", option names inside
  error messages (`pending_timeout`), the `debug` block (it is read by whoever handles the
  bug report) and the console banner.
- **State words** for locked, unlocked, unavailable, locking, unlocking and opening still
  come from Home Assistant, in every language it has. The card's own entries for them only
  name the fields under "Text in the ring".
- **German.** Reviewed against Home Assistant's German and the Nuki app's terms; changed
  "Verriegeln / Entriegeln / Öffnen" to "Wird verriegelt / Wird entriegelt / Wird geöffnet"
  as Home Assistant has them. The Smart Lock's "unlatched" is "Falle gezogen", not "Geöffnet": the owner pointed out
  that "Geöffnet" above "Tür geschlossen" makes no sense. The Opener's "open" stays
  "Geöffnet"; it has no door line. While the latch is being pulled the ring says "Unlatching" / "Falle wird gezogen"
  (owner's choice, the Nuki app says "Falle ziehen"); this word is the card's own, no
  longer Home Assistant's "Opening" / "Wird geöffnet". The label key is `unlatching`.
  The same holds for the hold hint in the editor and the optional confirmation: a Smart
  Lock unlatches ("Unlatch {name}?"), only the Opener triggers a door opener. No text says
  that the card opens a door. A read-through of the rest by the owner is still wanted.

### Phase 7: Tests to Gold

- Component tests for the card and the editor.
- Coverage gate at 95% in CI.

Done when: CI fails below the gate and passes on the main branch.

**Built on 2026-12-17; done on 2026-12-18:** after the first push, CI passed on `main` (273 tests, coverage gate met). 244 tests in 11 files.
Coverage: 98.8% statements, 97.6% branches, 98.9% functions, 100% lines.

- **Gate.** 95% for statements, branches, functions and lines, set in `vite.config.ts`.
  `npm run check` now runs the tests with coverage, so the gate applies locally and in CI
  alike. Tried: with two test files left out, coverage falls to 81 to 88% and the run fails
  with "does not meet global threshold (95%)".
- **CI.** `.github/workflows/ci.yml` runs `npm ci` and `npm run check` on every push and
  pull request, with `GUIDE_ALLOW_HOST=1` because CI has no dev container. It first ran on 2026-12-18, after the first push, and passed.
- **Component tests** cover the card (rendering, every state, sizes, language change), the
  actions (tap, double tap, hold, confirmation, flash, failure), the editor form, the card
  picker, the suggestion, the debug block and the translations.
- **Not covered by tests, by nature:** real touch input, the clipboard, and Home
  Assistant's own form and dialogs. Those were checked by hand-driven browser runs against
  the container's Home Assistant in phases 4 to 6; they are not repeated automatically.
- `src/types.ts` is left out of the coverage figures: it holds types only.

### Built-in nuki integration (2026-12-17, after phase 7)

The owner asked that the card work with Home Assistant's built-in `nuki` integration as
well, within what that integration offers. Read from its source (Home Assistant 2026.12):
it has a lock entity that is only ever locked, unlocked or unavailable; a door
`binary_sensor` (device class `door`) when the lock's door sensor is active; and the
actions `nuki.set_continuous_mode` and `nuki.lock_n_go`. It has no state sensor and no
continuous mode switch.

- **Discovery.** For a lock of platform `nuki` the card takes the `binary_sensor` with
  device class `door` on the same device and platform as the door sensor. This replaces
  "discovery never picks one by itself" from phase 2 for this integration. The Opener is
  known by its device model ("Nuki opener").
- **Defaults.** Tap and hold as with nuki_ng. Opener double tap performs
  `nuki.set_continuous_mode` with `enable: true` on the lock entity.
- **Continuous mode is remembered, not read.** The integration reports "unlocked" for Ring
  to Open and continuous mode alike. The card shows "Continuous mode" when it switched it
  on itself (`src/continuous.ts`), until the Opener is back to online. The memory lasts for
  the page: after a reload, or when continuous mode was started elsewhere, the card shows
  "Ring to Open".
- **Ending continuous mode.** With this integration `lock.lock` on an Opener ends Ring to
  Open only. A tap on a remembered continuous mode sends `nuki.set_continuous_mode` with
  `enable: false` instead. Without the memory the first tap sends `lock.lock`; if the
  Opener stays unlocked, the next tap ends continuous mode. The two are never sent together:
  the Bridge takes one action at a time.
- **Limits that stay,** for the README in phase 8: no "motor blocked", "unlatched" or
  transition text from the lock itself (a blocked motor shows as unavailable); the Opener's
  "open" is not shown; Ring to Open and continuous mode cannot be told apart after a reload.
  A `state_entity` or `continuous_mode_entity` in the config lifts these where the user has
  such an entity.
- **Checked.** 268 tests in 12 files, coverage 98.9% statements, 97.9% branches, 99%
  functions, 100% lines. Browser run with real mouse input against the built-in integration
  and the simulated Bridge: ten scenarios (tap, hold, door opened and closed, motor block,
  Ring to Open, continuous mode from the card and from outside, door opener); the eight
  nuki_ng scenarios run again afterwards. Not checked against a real Bridge or real
  hardware: the simulated Bridge follows the Bridge HTTP API as pynuki 1.6.3 uses it, and
  that the Opener reports state "rto active" in continuous mode is an assumption (the
  integration reads the mode either way).
- Home Assistant logs "'lock' from integration nuki has a non string unique_id" at start.
  That comes from the integration itself and has nothing to do with the card.

### Phase 8: Documentation

- README with screenshots, every option, examples, supported devices and integrations.
- Troubleshooting, known limitations, install and removal instructions.
- The Gold mapping table from section 1.
- Live demo page on GitHub Pages.

Done when: a non-technical reader can install, configure and remove the card from the README
alone.

**Written on 2026-12-17, published on 2026-12-18.** After the first push the Pages workflow
passed; the demo page at <https://kongo09.github.io/nuki-ring-card/> and the README images
answer. The README's link to the latest release leads nowhere until phase 9.

- **README.md**: what the card shows and does, requirements per integration, installation
  (Marketplace, older HACS, by hand), adding the card, every option with its name in the
  form and in YAML, colours, examples, known limits, troubleshooting, removal, the Gold
  table, development. The installation section sits between the
  `ha-marketplace:exclude` markers.
- **Install link.** The catalog guide now gives the My link
  `marketplace_repository` (owner, repository, `category=plugin`); the README uses it.
  This replaces the `hacs_repository` form named under phase 9. Home Assistant blocks the
  HACS integration from 2026.11 on, so HACS is only mentioned for older versions.
- **Images** in `docs/images`: the card in eight states, light and dark, and the editor.
  The state images are the real card on Home Assistant's embed elements; the editor is a
  screenshot of the test Home Assistant. The README links them by their absolute
  `raw.githubusercontent.com` address on `main`, because it is not documented how the
  Marketplace treats relative image links.
- **Live demo**: `site/index.html`, built on the official embed elements
  (`demo.home-assistant.io/embed.js`), with a Smart Lock and an Opener. A script on the
  page keeps the state sensor and the continuous mode switch in step, as nuki_ng would; the
  simulated lock of the embed moves through "unlocking", "locking" and "opening" by itself.
  `.github/workflows/pages.yml` publishes it with the built card to GitHub Pages. It deployed on the first run, without a change to the repository's Pages settings. The local page with every state (`npm run demo`) stays as it is.
- **Checked:** the demo page served locally and driven with real mouse input: 18 steps
  (tap, hold from locked and unlocked, door, motor block, Ring to Open, continuous mode,
  door opener) behaved as on the test Home Assistant. Not checked: the page on GitHub
  Pages, the README as the Marketplace renders it, and a read-through by a non-technical
  person, which is what "done" asks for.
- **Two faults in the card found through the demo page, both fixed with tests:**
  - Discovery mistook the state sensor for the door sensor when the lock's name ends in
    "door": nuki_ng then names it `sensor.nuki_front_door_state`, which ends in
    `_door_state`. The reference install has German names, so this never showed. The card
    now first works out the ID part the device's entities share.
  - The card did not render again when Home Assistant's state texts arrived after the
    first render, and showed "locked" in lower case until the next change.
- The minimum Home Assistant version is not stated in the README beyond "developed and
  tested on 2026.12"; it is set in phase 9.

### Phase 9: Release and listing

- CI: lint, type check, tests, build, and the HACS action with `category: plugin`, on push,
  pull request and nightly. It must pass with no check ignored.
- `hacs.json` with `name` and `homeassistant` (minimum version).
- Published GitHub releases (a tag alone is not enough) with `nuki-ring-card.js` attached and
  release notes; users read the notes in the update dialog.
- CODEOWNERS, issue templates, security policy, MIT licence.
- README: images (the catalog checks for them), a My link install badge
  (`marketplace_repository` form, see phase 8), and the installation
  section wrapped in `<!-- ha-marketplace:exclude-start -->` / `exclude-end` so it does not
  show below the Marketplace's own install button.
- On GitHub: description, topics, issues turned on.
- Test install through "Add from link" in the Marketplace.

Done when: acceptance criterion 7 passes and the card installs from a link on a clean Home
Assistant.

**Released on 2026-12-18 as v0.1.0; the install test and the catalog are still open.**

- **Result.** Release v0.1.0 is published with `nuki-ring-card.js` attached by the
  release workflow. The HACS action passes all 8 checks without `ignore` (topics, licence,
  information, issues, archived, description, images, hacsjson). It failed once before the
  release with "Repository structure is not compliant": without a release it finds no card
  file, because `dist` is not in the repository. Topics are set on GitHub.
- **Install test, 2026-12-18.** The owner installed the card on the real Home Assistant
  through the Marketplace link. The install worked and the README is displayed correctly
  (acceptance criterion 7). The Marketplace shows the generic "Dashboard" symbol instead
  of a logo: brand images exist for integrations only, so there is nothing to add.
- **Open.** The catalog submission. Private vulnerability reporting, which `SECURITY.md`
  points to, was switched on by the owner on 2026-12-18. Version 1.0.0 is planned after
  phase 10.

- **Files:** `hacs.json`, `.github/workflows/validate.yml` (HACS action, category
  `plugin`, on push, pull request and nightly, no check ignored),
  `.github/workflows/release.yml`, `CODEOWNERS`, two issue forms, `SECURITY.md`,
  `CHANGELOG.md`, `LICENSE` (MIT).
- **Release flow.** Set `version` in `package.json`, add the notes to `CHANGELOG.md`,
  push, publish a GitHub release tagged `v` + version with the notes as its text. The
  release workflow refuses a tag that does not match `package.json`, runs the same check
  as CI and attaches `nuki-ring-card.js`. The card shows that version in the console and
  in its diagnostics.
- **Minimum Home Assistant version: 2024.11.0,** set in `hacs.json` and stated in the
  README. Tested, not assumed: a temporary Home Assistant 2024.11.3 next to the test setup,
  with nuki_ng 0.5.5 and the built-in integration on the simulated Bridges. The eleven
  nuki_ng scenarios and the ten built-in scenarios passed with real mouse input, and the
  editor form showed every section. Versions before 2024.11 were not tried; 2024.11 is
  where the sections view and its grid sizing, which the card supports, became the
  default. The entity suggestion needs 2026.6 and is simply absent before.
- **Security policy** points to GitHub's private vulnerability reporting, which the owner
  has to switch on under Settings > Security.

Catalog submission, after the first release:

1. Fork `hacs/default`, branch from `master`.
2. Add `kongo09/nuki-ring-card` to the `plugin` file, in alphabetical order.
3. Open the pull request from the `kongo09` account (the owner must submit, and not from an
   organisation). Fill in the template completely: checklist, link to the latest release, link
   to a passing HACS action run without `ignore`. Do not request reviewers.
4. Expect a wait of months. Until then the card is installable from the link.

Never delete the repository while it is in the catalog; that blocks future submissions. Archive
it or request removal instead.

### Phase 10: Migration of the reference dashboard

Spec section 10: swap the two `custom:button-card`s, then remove the templates, the helper and
the pending steps in the script.

Done when: the reference dashboard runs on the new card only.

- **2026-12-18.** The owner swapped the two cards on the real dashboard. Both work as
  expected with the defaults, so each needs only `entity`.
- **Done on 2026-12-18.** The owner removed the old parts: the button-card templates, the
  SVGs, `input_boolean.wohnung_pending` and the pending steps in the script. The reference
  dashboard runs on the new card only.
- **Found in use.** With `flash_on_action` on, the Opener did not flash while continuous
  mode switched. Fixed and released as v0.1.1 the same day. The owner confirmed on the
  real Opener that it flashes now.
- **Found in use.** Ending the Opener's continuous mode gave a Bridge timeout every time.
  nuki_ng 0.5.5 turns `lock.lock` on an Opener in continuous mode into two Bridge commands
  without a pause, and the second timed out. The card now turns the continuous mode switch
  off instead. Released as v0.1.2 on 2026-12-18; the owner confirmed on the real Bridge
  that the error is gone.
- **Found in use, 2026-12-18.** An unlatch from "unlocked" flashed for the full 30 s; on
  the real lock it takes about 10 s. The lock entity stays "unlocked" and the state sensor
  did not show a settled "unlatched", so only the timeout ended the flash. nuki_ng sends the
  command without `noWait`, so the Bridge answers when the lock is done; the card now ends
  the flash on that answer (`endsWithCall` in `src/actions.ts`). Only for this case: after
  an unlatch from "locked" the lock entity reports the change, and nuki_ng's refresh may
  lag behind the answer. The built-in integration sends `noWait=1`, so its answer says
  nothing; the 5 s limit stays. The simulated Bridge now waits as well, unless `noWait=1`.
  Released as v0.1.3 the same day; the owner confirmed on the real lock that the flash now
  ends with the unlatch.
- **Found in use, 2026-12-19.** In a sections view with `grid_options.rows: auto` the
  ring shrank to nothing: the ring area takes the height left over in the card
  (`flex: 1 1 0` in a `container-type: size` box), and with `rows: auto` the grid gives the
  card no height. The card now sets the attribute `auto-rows` when its config asks for
  `rows: auto` (`hasAutoRows` in `src/grid.ts`; `layout_options.grid_rows` from before
  2024.11 counts too). With it the ring is `width: 100%` with `aspect-ratio: 1`, and the
  card grows to fit. With a number of rows, or none set, nothing changes. The ring box is
  now an inline-size container, so the label's size (`8.5cqi`) follows the ring in both
  cases. The default size stays 6 x 4, min 3 x 3, as spec section 6 says; the bug report
  suggested `rows: auto` and `min_rows: 2` as the default, which would also change every
  card without a layout. Tried in the test Home Assistant with `lock.wohnung` and
  `lock.garten` side by side at 6 columns, at 1400 px and on a 390 px phone viewport:
  with 0.3.1 and `rows: auto` the card was 70 px high with a 0 x 0 ring; now the ring is
  139 px (157 px on the phone), and `rows: 4` and no layout measure the same as before.
  Masonry, measured on the demo page, is unchanged. Released as v0.3.2.
- **Found in use, 2026-12-19.** On the real dashboard Wohnung (with door line) and Haustür
  (Opener, no door line) sat side by side with `rows: auto`, and the Haustür ring was
  lower. The grid stretches both cards to the taller one, and the ring area grew into the
  spare height and centred the ring in it. It no longer grows (`flex: none`), so the space
  is left at the bottom. With a number of rows the same offset existed since 0.1: the ring
  area takes what the text leaves over, and the Opener's text is one line shorter. The
  owner decided that the line under the name is a status line: with `show_door_line` on and
  nothing to show (no door sensor, an Opener, an unavailable lock) it stays as an empty
  line of the same height, and whoever does not want that turns the option off. The key
  stays `show_door_line`, so existing configs keep working; the form now says "Show the
  status under the name". Spec section 4 describes the line only as optional, so this does
  not contradict it. A missing lock entity still shows no line. Tried in the test Home
  Assistant with `lock.wohnung` and `lock.haustur` at 6 columns, desktop and phone width:
  with `rows: auto`, `rows: 4` and no layout, both rings and both names are at the same
  height.
- **Settled.** The owner read the German texts and found them fine. After a Bridge timeout
  error the card stops flashing at once; the owner decided to leave that as it is.

Phases 1 to 5 deliver a usable card. Phases 6 to 9 make it Gold-equivalent and publishable.

## 4. Open points

None block the start. To settle during the work:

| Point | Decide by |
|---|---|
| ~~Minimum Home Assistant version for `hacs.json`~~ Settled in phase 9: 2024.11.0, tested | Done |
| ~~Whether every option fits the form schema~~ Settled in phase 5: every option is in the form | Done |
