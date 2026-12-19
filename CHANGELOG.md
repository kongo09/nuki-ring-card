# Changelog

What changed in each release, newest first. The same text is on the
[releases page](https://github.com/kongo09/nuki-ring-card/releases), where Home Assistant
shows it when it offers an update.

## 0.3.3

- Changed: "Show the door state under the name" is now "Show the status under the name".
  When there is no door state to show, for example on an Opener, the card keeps an empty
  line under the name. Cards side by side now have their rings and names at the same
  height. Turn the option off to drop the line.
- Fixed: in a sections view with `rows: auto`, a card next to a taller one moved its ring
  down. The ring now stays at the top.

## 0.3.2

- Fixed: in a sections view with `rows: auto` in the card's layout, the ring shrank to
  nothing. With `rows: auto` the ring now takes the card's width and the card grows to fit
  it. With a number of rows, or without a layout, the card fills its place as before.

## 0.3.1

- Changed: in the card's settings, a gesture's list, its custom action and "Ask first" now
  sit one below the other. The list and "Ask first" no longer share a row, so the field for
  a custom action is always directly under its list.

## 0.3.0

- New: a tap on the name or the door state under the ring opens the details of the lock.
  You can change that in the card's settings under Interactions, or in YAML with
  `name_tap`: show details, the same as the ring, nothing, or a custom action
  (`name_tap_action`).
- Changed: in the card's settings, the field for a custom action now appears right below
  its list, and only while that list says "Custom action". The section "Custom actions" is
  gone. A card with an action but no choice from the list shows as "Custom action".
- Changed: a tap on the name no longer locks or unlocks. Until now the name was part of the
  ring. To get that back, set "On tap on the name" to "Same as the ring" (`name_tap: ring`).

## 0.2.1

- Fixed: in the card's settings, the "Ask first" switch now sits level with the list next
  to it. It was a little too high.

## 0.2.0

- New: for tap, double tap and press-and-hold you now pick what the gesture does from a
  list of the lock's actions (lock, unlock, unlatch and so on), in the card's settings or
  in YAML with `tap`, `double_tap` and `hold`. The list shows only what the chosen device
  can do: an Opener gets Ring to Open, the door opener and continuous mode, a Smart Lock
  does not. Home Assistant's action picker is still there, under "Custom actions".
- New: an "Ask first" switch per gesture (`tap_confirmation`, `double_tap_confirmation`,
  `hold_confirmation`). Until now a confirmation could only be written in YAML.
- Existing cards keep working as they did.

## 0.1.3

- Fixed: with nuki_ng, the ring flashed for 30 seconds after unlatching a lock that was
  already unlocked. It now stops when the lock is done.

## 0.1.2

- Fixed: ending the Opener's continuous mode with nuki_ng ended in a Bridge timeout error.
  The card now switches the mode off with one command instead of asking the integration
  to lock, which sent the Bridge two commands at once.

## 0.1.1

- Fixed: with "Flash while the lock is moving" switched on, the Opener's ring now also
  flashes while continuous mode switches, not only for Ring to Open.

## 0.1.0

The first release.

- Shows a Nuki Smart Lock or Opener as a ring: locked, unlocked, door open, motor blocked,
  unavailable, and for the Opener online, Ring to Open and continuous mode.
- Tap, double tap and press-and-hold, each configurable.
- Works with Home Assistant's built-in Nuki integration and with nuki_ng, and finds the
  lock's other entities by itself.
- Every option in the visual editor. English and German.
