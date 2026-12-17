# Nuki Ring Card

A dashboard card for [Home Assistant](https://www.home-assistant.io/) that shows a Nuki Smart
Lock or Nuki Opener as a ring, like the Nuki app does. One look tells you whether the door is
locked, and one tap locks or unlocks it.

![The card in eight states: locked, unlocked, door open, motor blocked, and the Opener online, in Ring to Open, in continuous mode and unavailable](https://raw.githubusercontent.com/kongo09/nuki-ring-card/main/docs/images/states-light.png)

**[Try the live demo](https://kongo09.github.io/nuki-ring-card/)** in your browser. No lock is
moved.

This is an unofficial project. It is not affiliated with or endorsed by Nuki Home Solutions
GmbH.

## What the card shows

| Ring | Meaning |
|---|---|
| Closed ring | Locked. For an Opener: online, the door stays shut. |
| Ring open at the top | Unlocked. For an Opener: Ring to Open or continuous mode is on. |
| Pale ring with a dark arc at the top | The door itself is open (needs a door sensor). |
| Grey ring, "Blocked" | The motor is blocked. The card sends nothing until that is cleared at the door. |
| Pale ring, "Unavailable" | Home Assistant cannot reach the lock. |
| Flashing ring | The lock is moving after you tapped. |

Below the ring are the name and, if the lock has a door sensor, the state of the door. A
problem with the door sensor (not calibrated, removed, unavailable) is shown there with a
warning sign.

The card follows your Home Assistant theme, light or dark, and your language. English and
German are included.

![The same eight states in a dark theme](https://raw.githubusercontent.com/kongo09/nuki-ring-card/main/docs/images/states-dark.png)

## What you can do on the card

| | Smart Lock | Opener |
|---|---|---|
| Tap | Lock or unlock | Ring to Open on or off. Also ends continuous mode. |
| Double tap | Nothing | Continuous mode on |
| Press and hold (half a second) | Unlatch (pull the latch) | Trigger the door opener |

The card also works from the keyboard: move to it with Tab and press Enter or Space.

Each of the three can be changed, for example to ask before unlatching or to open the
details of the lock. See [Interactions](#interactions).

## What you need

- Home Assistant 2024.11 or later. The card is developed on version 2026.12.
- A Nuki Smart Lock or Nuki Opener that is set up in Home Assistant with one of these
  integrations:

| Integration | What the card can show and do |
|---|---|
| [Nuki](https://www.home-assistant.io/integrations/nuki/), built into Home Assistant | Locked and unlocked, door open, all actions. See [the limits](#with-the-built-in-nuki-integration). |
| [nuki_ng](https://github.com/kvj/hass_nuki_ng), a custom integration | Everything, including motor blocked, unlatched and the states while the lock moves. |
| Any other integration with a lock entity | Locked and unlocked, lock and unlock. More if you name the sensors yourself. |

<!-- ha-marketplace:exclude-start -->

## Installation

### With the Marketplace

The Marketplace is part of Home Assistant from version 2026.11 on.

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=kongo09&repository=nuki-ring-card&category=plugin)

1. Select the button above. It opens this card in the Marketplace of your own Home Assistant.
   If the Marketplace does not know the card yet, it offers to add it first: confirm that.
2. Install the card.
3. Reload the browser page, or close and reopen the Home Assistant app.

On an older Home Assistant with HACS, add `https://github.com/kongo09/nuki-ring-card` as a
custom repository of the type "Dashboard", and install it from there.

### By hand

1. Download `nuki-ring-card.js` from the
   [latest release](https://github.com/kongo09/nuki-ring-card/releases/latest).
2. Copy the file into the folder `www` inside your Home Assistant configuration folder.
   Create the folder if it does not exist, then restart Home Assistant once.
3. In Home Assistant, go to **Settings** > **Dashboards**, open the menu with the three dots
   and select **Resources**.
4. Select **Add resource**, enter `/local/nuki-ring-card.js`, choose **JavaScript module** and
   save.
5. Reload the browser page.

<!-- ha-marketplace:exclude-end -->

## Add the card to a dashboard

1. Open the dashboard, select the pencil to edit it, and select **Add card**.
2. Search for "Nuki Ring". If you pick your lock under "By entity" first, the card is among
   the suggestions.
3. Choose your lock under **Entity**. That is all the card needs: it finds the other
   entities of the lock by itself.
4. Save.

![The card's settings in Home Assistant, with a preview](https://raw.githubusercontent.com/kongo09/nuki-ring-card/main/docs/images/editor.png)

Every option below can be set in this form. You never have to write YAML, but you can: the
names in the tables are the YAML names.

## Options

### Basics

| Option | In the form | What it does | If you leave it empty |
|---|---|---|---|
| `entity` | Entity | The lock. Required. | – |
| `name` | Name | The name under the ring. | The name of the lock in Home Assistant |
| `device_type` | Device type | `smartlock` or `opener`. | Detected automatically |

### Interactions

| Option | In the form | If you leave it empty |
|---|---|---|
| `tap_action` | Tap behavior | Lock or unlock. Opener: Ring to Open on or off. |
| `double_tap_action` | Double tap behavior | Nothing. Opener: continuous mode on. |
| `hold_action` | Hold behavior | Unlatch. Opener: trigger the door opener. |

These work like the same options of Home Assistant's own cards: you can perform any action,
open the details, go to another view, or switch the gesture off with "Nothing".

To be asked before something happens, add a confirmation. This asks before the latch is
pulled:

```yaml
type: custom:nuki-ring-card
entity: lock.front_door
hold_action:
  action: perform-action
  perform_action: lock.open
  target:
    entity_id: lock.front_door
  confirmation: true
```

### Display

| Option | In the form | What it does | If you never set it |
|---|---|---|---|
| `show_door_line` | Show the door state under the name | Shows "Door closed", "Door open" and door sensor problems. | On |
| `flash_on_action` | Flash while the lock is moving | The ring flashes from your tap until the lock has arrived. | On for a Smart Lock, off for an Opener |
| `pending_timeout` | Stop flashing after | Seconds after which the flashing stops if the lock reports nothing. | 30 |

### Entities

The card finds these by itself for the two Nuki integrations. Set them only if it finds
nothing, or to use an entity of your own.

| Option | In the form | What it is |
|---|---|---|
| `state_entity` | State sensor | A sensor with the Nuki state as text, such as "locked", "unlatched", "motor blocked", "rto active". |
| `door_entity` | Door sensor | A sensor with the Nuki door state as text ("door closed", "door opened"), or any binary sensor where "on" means open. |
| `continuous_mode_entity` | Continuous mode switch | Opener only: a switch that is on while continuous mode is on. |

### Text in the ring

Under **Text in the ring** you can replace any word the card shows in the ring, for example
"Home" for "Unlocked". In YAML:

```yaml
type: custom:nuki-ring-card
entity: lock.front_door
labels:
  locked: Closed
  unlocked: Home
```

The words you can replace are `locked`, `unlocked`, `unlatched`, `lock_n_go`, `blocked`,
`unavailable`, `locking`, `unlocking`, `unlatching`, and for the Opener `online`,
`rto_active`, `continuous`, `open` and `booting`.

### Diagnostics

| Option | In the form | What it does |
|---|---|---|
| `debug` | Show diagnostics on the card | Shows a block of text on the card: versions, the entities it found, their states. Copy it into a bug report. It contains no passwords or tokens, but it does contain your entity names. |

### Colours

The card takes its colours from your theme. A theme can set three variables to change them:

| Variable | What it colours | If it is not set |
|---|---|---|
| `--nuki-ring-color` | The ring and the text | The theme's text colour |
| `--nuki-ring-dim-color` | The pale ring (door open, blocked, unavailable) | A lighter shade of the ring colour |
| `--nuki-warning-color` | The door sensor warning | The theme's warning colour |

## Examples

A Smart Lock. Nothing else is needed:

```yaml
type: custom:nuki-ring-card
entity: lock.front_door
```

An Opener with its own name, where a tap opens the details and nothing is switched by
accident:

```yaml
type: custom:nuki-ring-card
entity: lock.building_door
name: Building
tap_action:
  action: more-info
double_tap_action:
  action: none
```

A lock from another integration, with a door contact of your own:

```yaml
type: custom:nuki-ring-card
entity: lock.garden_gate
door_entity: binary_sensor.garden_gate_contact
```

## Known limits

### With the built-in Nuki integration

The built-in integration tells Home Assistant less than the Nuki app knows. The card shows
what is there:

- **Only locked, unlocked and unavailable.** There is no "Blocked", "Unlatched" or text
  while the lock moves. A blocked motor shows as "Unavailable".
- **The door** is shown if the door sensor of the lock is active.
- **Opener: Ring to Open and continuous mode look the same** to Home Assistant. The card
  shows "Continuous mode" when you switched it on from this card, until the Opener is back
  online. After a page reload, or if continuous mode was switched on in the Nuki app, the
  card shows "Ring to Open".
- **Opener: ending continuous mode can take two taps.** If the card does not know that
  continuous mode is on, the first tap ends Ring to Open only. Tap again and the card ends
  continuous mode.

### In general

- The card shows what Home Assistant knows. If the lock is turned by hand and the
  integration reports that late, the card is late too.
- Unlatching does not change "unlocked", so with the built-in integration the ring flashes
  for a few seconds and stops by itself.
- One card shows one lock.

## Troubleshooting

**"Custom element doesn't exist: nuki-ring-card"**
The card's file is not loaded. Reload the browser page; in the Home Assistant app, close
and reopen the app. If it stays, check under **Settings** > **Dashboards** > **Resources**
that the card is listed.

**The card says "Not found"**
The lock entity in the card's settings no longer exists, for example after it was renamed.
Edit the card and choose the lock again.

**No door state under the name**
The lock has no door sensor, the door sensor is switched off in the Nuki app, or its entity
is disabled in Home Assistant. You can also name a sensor yourself under **Entities**.

**The card shows an Opener as a Smart Lock, or the other way round**
Set **Device type** in the card's settings.

**The ring flashes for a long time**
The lock did not report that it arrived. The flashing stops by itself after 30 seconds. You
can shorten that under **Display**, or switch the flashing off.

**Nothing happens on tap**
While the card shows "Blocked" or "Unavailable" it sends nothing, on purpose. Otherwise,
check that the lock can be operated from its own page in Home Assistant.

**Still stuck?**
Switch on **Show diagnostics on the card**, select **Copy**, and paste the text into a
[new issue](https://github.com/kongo09/nuki-ring-card/issues) together with what you
expected to see.

## Removal

1. Remove the card from your dashboards: edit the dashboard, open the card's menu and
   select **Delete**. If you skip this, the dashboard shows an error where the card was.
2. Installed with the Marketplace or HACS: open the card there and uninstall it. That
   removes the file and the resource.
3. Installed by hand: delete the entry under **Settings** > **Dashboards** > **Resources**,
   then delete `nuki-ring-card.js` from the `www` folder.

The card stores nothing else in Home Assistant.

## Quality

Home Assistant grades its built-in integrations on a
[quality scale](https://www.home-assistant.io/docs/quality_scale/). A dashboard card cannot
be graded on it, so this project applies the rules of the "Gold" level in the way that fits
a card:

| Quality scale theme | What this card does |
|---|---|
| Setup in the interface | Every option is in the visual editor. YAML is never required. |
| Discovery | The card finds the lock's state sensor, door sensor and continuous mode switch by itself, and is suggested for Nuki locks when you add a card. |
| Translations | All texts are in language files, English and German. Lock states use Home Assistant's own wording. More languages can be added. |
| Unavailable devices | Unavailable, unknown and missing entities are shown cleanly, without errors in the browser's log. |
| Repairs | A removed or renamed entity gives a clear "Not found" on the card. |
| Diagnostics | A switch shows a block of text on the card to copy into a bug report, without secrets. |
| Test coverage | More than 95% of the code is covered by automated tests, checked on every change. The card is also tested in a real Home Assistant with both Nuki integrations. |
| Documentation | This page: supported devices, every option, examples, limits, troubleshooting, installation and removal. |
| Not applicable to a card | Config entries, polling, reauthentication, firmware updates, creating devices and entities. |

## Development

The source is TypeScript with [Lit](https://lit.dev/). Development runs in a dev container
that brings a Home Assistant with both Nuki integrations and simulated Nuki Bridges, so no
real lock is needed. [PLAN.md](PLAN.md) describes the setup and the decisions taken.

```sh
docker compose -f .devcontainer/docker-compose.yml up -d
# then, inside the dev container:
npm install
npm run check        # types, lint, tests with coverage, build
npm run ha:onboard   # once: prepares the test Home Assistant
```

Translations live in `src/translations`. To add a language, copy `en.json` to a file named
after the language code and translate the texts; `npm run lint` checks that nothing is
missing.

If you work on a change with an AI coding agent, [AGENTS.md](AGENTS.md) tells it how the
project is set up and which rules a change has to follow. It is a useful summary for
people, too.

## Licence

[MIT](LICENSE). Nuki is a trademark of Nuki Home Solutions GmbH; this project only uses the
name to say what the card is for.
