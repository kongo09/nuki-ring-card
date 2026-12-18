# Changelog

What changed in each release, newest first. The same text is on the
[releases page](https://github.com/kongo09/nuki-ring-card/releases), where Home Assistant
shows it when it offers an update.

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
