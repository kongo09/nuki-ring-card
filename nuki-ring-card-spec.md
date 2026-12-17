# Product spec: Ring Lock Card for Nuki (Home Assistant custom card)

Working name: `nuki-ring-card` (element `custom:nuki-ring-card`). Unofficial, not affiliated with Nuki. Do not use Nuki logos or app artwork. Draw our own rings.

## 1. Goal

A standalone Lovelace card that shows a Nuki Smart Lock or Nuki Opener the way the Nuki app does: a single ring whose shape shows the state, a short state text inside, and the name below. It replaces a hand-built `custom:button-card` template setup (about 150 lines of YAML, plus a helper and a script). It must be installable from the Home Assistant Marketplace (formerly HACS) with no other card as a dependency.

## 2. Background (verified facts, don't re-research)

### 2.1 Nuki states (Bridge HTTP API 1.13.3, the latest spec)

| Value | Smart Lock | Opener |
|---|---|---|
| 0 | uncalibrated | untrained |
| 1 | locked | online |
| 2 | unlocking | – |
| 3 | unlocked | rto active (ring-to-open) |
| 4 | locking | – |
| 5 | unlatched | open |
| 6 | unlocked (lock 'n' go) | – |
| 7 | unlatching | opening |
| 253 | – | boot run |
| 254 | motor blocked | – |
| 255 | undefined | undefined |

Lock modes: 2 door mode, 3 continuous mode (Opener only).

Door sensor states: 1 deactivated, 2 door closed, 3 door opened, 4 door state unknown, 5 calibrating, 16 uncalibrated, 240 removed, 255 unknown. nuki_ng also reports 0 "unavailable".

Tamper alerts and "door left open" warnings exist in the Nuki app, but they are not in the Bridge API. Out of scope.

### 2.2 How integrations expose this in HA

**nuki_ng** (custom, kvj/hass_nuki_ng, primary target). Entity IDs are examples from the reference install:
- `lock.<name>`: states `locked`, `unlocked`, `locking`, `unlocking`, `jammed` (= motor blocked), `unavailable`. Unlatched and lock 'n' go show as `unlocked`. For the Opener, `locked` = online and `unlocked` = ring-to-open active or continuous mode. Supports `lock.open`.
- `sensor.<name>_state`: Nuki state name as text, e.g. `locked`, `unlocked`, `unlatched`, `lock n go`, `motor blocked`, `online`, `rto active`, `open`, `opening`, `boot run`.
- `sensor.<name>_door_state` (Smart Lock with door sensor): `door closed`, `door opened`, `door state unknown`, `calibrating`, `uncalibrated`, `deactivated`, `removed`, `unknown`, `unavailable`.
- `binary_sensor.<name>_door_open`: **do not use**. It is `on` for every door state except "door closed", so sensor problems look like an open door. This was the bug that started this project.
- `sensor.<name>_door_security_state`: `Closed & Locked`, `Closed & Unlocked`, `Open`.
- `switch.<name>_continuous_mode` (Opener).
- `binary_sensor.<name>_ring_action` (Opener).

**Built-in `nuki` integration** (fallback, lock entity only). Door binary sensor is on only for "door opened". Problem states read as closed or unavailable. The lock goes `unavailable` on motor blocked, uncalibrated or undefined. There is no jammed, locking or unlocking state. The card must still render sensibly with just `lock.*`.

**Observed behaviour, important:** in the reference install, the Smart Lock reports `locking` for about 5 s, but never reports `unlocking`. It jumps straight from `locked` to `unlocked`. The Opener only ever reports `locked`, `unlocked` and `unavailable`. So the card must not rely on transitional states to show a transition (see 3.3).

## 3. Behaviour

### 3.1 Visual language (matches the Nuki app)

Dark-theme friendly, ring drawn in SVG, stroke colour from the theme's primary text colour by default.

| Situation | Ring |
|---|---|
| Locked (Opener: online) | Full closed ring |
| Unlocked (Opener: ring-to-open, continuous) | Ring with a gap at the top (about 60°) |
| Door open (door sensor = door opened) | Grey/dim full ring with only the top arc bright (inverse of "unlocked") |
| Jammed / motor blocked | Locked ring in grey, text "blocked" (the app uses a slashed circle; the owner prefers keeping the ring design) |
| Unavailable / unknown | Locked ring at very low contrast, text "unavailable" |
| Transition pending | Current ring flashes (opacity blink, about 1 s period) until the new state arrives |

Text inside the ring: the state word (`locked`, `unlocked`, `blocked`, …). Use the HA frontend language through translations: ship `en` and `de`, and let the user override every label.

Under the ring: the name (default = entity friendly name), and optionally a secondary line like the app's "Door open" / "Door closed".

### 3.2 State resolution (Smart Lock)

Evaluate in this order. The first match wins.

1. lock `unavailable`/`unknown` → unavailable
2. lock `jammed`, or state sensor `motor blocked` → blocked
3. door sensor configured and = `door opened` → door open (whatever the lock state)
4. pending (3.3) → flash the ring of the state before the action
5. lock `locking` → flash unlocked ring; lock `unlocking` → flash locked ring
6. lock `locked` → locked
7. lock `unlocked` / `open` / `opening` → unlocked. If the state sensor says `unlatched` or `lock n go`, optionally show that text.
8. If the door sensor is configured and its state is anything other than `door closed`/`door opened` (unknown, calibrating, uncalibrated, deactivated, removed, unavailable), keep the lock ring and show the door state as a small warning line (e.g. "door state unknown" with an alert icon). **Never** show these as open.

Opener:
1. unavailable → unavailable
2. lock `locked` → locked ring, text `online` (configurable)
3. lock `unlocked`: if state sensor = `open`/`opening` → text `open`. Otherwise, if continuous mode switch is `on` → text `continuous`. Otherwise → text `ring-to-open`. All use the unlocked ring.
4. state sensor `boot run` → unavailable style, text `booting`
5. No transition flash for the Opener by default (there is nothing to lock). Make it configurable.

### 3.3 Transition flash (no helper needed)

When the user triggers an action from the card, the card sets an internal `pending` flag and flashes the **current** ring. The flag clears when the lock entity's state changes to anything other than its pre-action state or `locking`/`unlocking`, or after a timeout (default 30 s, configurable). This replaces the `input_boolean.*_pending` helper and the script change in the reference install.

### 3.4 Actions

Defaults (all overridable with standard HA action config: `tap_action`, `double_tap_action`, `hold_action`, incl. `confirmation`):
- Smart Lock: tap = toggle (locked → `lock.unlock`, unlocked → `lock.lock`, ignore in other states), double tap = `lock.lock`, hold = `lock.open` (unlatch) with confirmation.
- Opener: tap = toggle ring-to-open (`lock.unlock` / `lock.lock`), hold = `lock.open` (buzz) with confirmation.
- Haptic feedback on tap and hold (`haptic` event).
- No action while unavailable or blocked, except more-info.

## 4. Configuration

```yaml
type: custom:nuki-ring-card
entity: lock.wohnung                 # required
name: Wohnung                        # optional, default friendly name
device_type: auto                    # auto | smartlock | opener (auto: Opener if a continuous-mode switch exists or the model says Opener)
state_entity: sensor.nuki_wohnung_state            # optional
door_entity: sensor.nuki_wohnung_door_state        # optional
continuous_mode_entity: switch.nuki_haustur_continuous_mode  # optional, Opener
show_door_line: true                 # secondary line under name
flash_on_action: true                # default true for smartlock, false for opener
pending_timeout: 30
labels:                              # optional overrides
  locked: locked
  unlocked: unlocked
  door_open: offen
  blocked: blocked
tap_action: { action: toggle }       # standard HA action objects
hold_action: { action: perform-action, perform_action: lock.open, confirmation: true }
```

Auto-discovery: if only `entity` is given and the lock belongs to the `nuki_ng` platform, find the sibling entities on the same device (state sensor, door state sensor, continuous mode switch) from the entity and device registry, and use them.

## 5. Editor

A visual editor (`getConfigElement`) with entity pickers filtered by domain, toggles for the options above, and label fields. `getStubConfig` picks the first `lock.*` entity. The card shows in the card picker (`window.customCards`).

## 6. Layout

- Works in sections views. Implement `getGridOptions()` (default 6 columns × 4 rows, min 3 × 3) and `getCardSize()`.
- Ring scales with card size and keeps a 1:1 aspect ratio. Text scales with the ring.
- Light and dark themes; colours via CSS variables (`--nuki-ring-color`, `--nuki-ring-dim-color`, `--nuki-warning-color`) with theme fallbacks.
- Respect `prefers-reduced-motion` (no blink, use a dashed ring instead).

## 7. Tech

- TypeScript + Lit, built with Rollup or Vite into a single `dist/nuki-ring-card.js`. No runtime dependencies beyond Lit and custom-card-helpers style utilities (bundled).
- Repo layout fit for Marketplace: `hacs.json` (`name`, `filename`, `render_readme`), README with screenshots, `info.md` optional, MIT licence.
- GitHub Actions: lint, type check, build, and the HACS validation action. Releases with the built JS attached.
- Unit tests for the state resolution (pure function, table-driven from section 3.2) with fixtures for nuki_ng, built-in nuki and the Opener.
- A small demo/dev page (e.g. with a mocked `hass`) to preview every state side by side.

## 8. Acceptance criteria

1. With nuki_ng and only `entity` set, the card auto-finds its siblings and shows locked, unlocked, door open, blocked and unavailable correctly.
2. A door sensor in "door state unknown" or "calibrating" never shows as open. The lock ring stays visible with a warning line.
3. Tapping a locked Smart Lock starts the flash immediately, and the flash stops when `unlocked` arrives, even though HA never reports `unlocking`.
4. Opener: tap toggles ring-to-open with no flash by default. Continuous mode and the buzz show their texts.
5. With the built-in `nuki` integration (lock entity only), the card renders locked, unlocked and unavailable without errors.
6. Visual editor can create a working card without YAML.
7. HACS validation action passes. README documents every option.

## 9. Out of scope (v1)

Keypad codes, activity log, battery display (maybe v1.1 as a small badge), tamper alerts, Nuki Web API, multiple locks in one card.

## 10. Reference: current hand-built setup (to replace)

Home dashboard `lovelace-home`, view `door`: two `custom:button-card`s with templates `nuki_lock_inner` (lock.wohnung) and `nuki_lock_outer` (lock.haustur), base template `nuki_lock`, state templates `nuki_*_state` with SVGs in `/local/images/nuki/`. Pending flash via `input_boolean.wohnung_pending` set by `script.toggle_nuki_lock`. Once the card works, swap the two cards and remove the templates, the helper and the pending steps in the script.
