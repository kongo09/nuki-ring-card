"""The simulated devices and the base entity.

The timing copies what the reference install shows (spec section 2.2):
the Smart Lock reports "locking" for about 5 s but never "unlocking", and the
Opener only ever shows locked and unlocked.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity

DOMAIN = "nuki_ng"


class FakeNukiDevice:
    """One simulated Smart Lock or Opener."""

    def __init__(
        self,
        hass: HomeAssistant,
        key: str,
        name: str,
        nuki_id: int,
        opener: bool,
    ) -> None:
        self.hass = hass
        self.key = key
        self.name = name
        self.nuki_id = nuki_id
        self.opener = opener
        self.nuki_state = "online" if opener else "locked"
        self.door_state: str | None = None if opener else "door closed"
        self.continuous = False
        self.ring_action = False
        self.firmware = "1.12.4" if opener else "2.15.3"
        self._listeners: list[Callable[[], None]] = []
        self._task: asyncio.Task[None] | None = None

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, self.nuki_id)},
            name=f"Nuki {self.name}",
            manufacturer="Nuki",
            model="Nuki Opener" if self.opener else "Nuki Smart Lock",
            sw_version=self.firmware,
        )

    @callback
    def subscribe(self, listener: Callable[[], None]) -> Callable[[], None]:
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def update(self, **changes: Any) -> None:
        for attr, value in changes.items():
            setattr(self, attr, value)
        for listener in list(self._listeners):
            listener()

    @callback
    def cancel(self) -> None:
        if self._task:
            self._task.cancel()
            self._task = None

    @callback
    def _run(self, *steps: tuple[float, dict[str, Any]]) -> None:
        """Apply each change after its delay, in order."""
        self.cancel()

        async def runner() -> None:
            for delay, changes in steps:
                await asyncio.sleep(delay)
                self.update(**changes)

        self._task = self.hass.async_create_background_task(
            runner(), f"{DOMAIN} fixture {self.key}"
        )

    @callback
    def lock(self) -> None:
        if self.opener:
            # As in nuki_ng: locking the Opener also ends continuous mode.
            self._run((1, {"nuki_state": "online", "continuous": False}))
        else:
            self.update(nuki_state="locking")
            self._run((5, {"nuki_state": "locked"}))

    @callback
    def unlock(self) -> None:
        if self.opener:
            self._run((1, {"nuki_state": "rto active"}))
        else:
            # No "unlocking": the lock jumps from locked to unlocked.
            self._run((2, {"nuki_state": "unlocked"}))

    @callback
    def open(self) -> None:
        if self.opener:
            before = self.nuki_state
            self._run(
                (0.5, {"nuki_state": "opening"}),
                (1, {"nuki_state": "open"}),
                (3, {"nuki_state": before}),
            )
        else:
            self._run(
                (2, {"nuki_state": "unlatched"}),
                (3, {"nuki_state": "unlocked"}),
            )


def build_devices(hass: HomeAssistant) -> dict[str, FakeNukiDevice]:
    return {
        "wohnung": FakeNukiDevice(hass, "wohnung", "Wohnung", 400000001, opener=False),
        "haustur": FakeNukiDevice(hass, "haustur", "Haustür", 400000002, opener=True),
    }


class FakeNukiEntity(Entity):
    """Base entity: pushes state whenever its device changes."""

    _attr_should_poll = False
    _attr_has_entity_name = True

    def __init__(
        self, device: FakeNukiDevice, domain: str, suffix: str, name: str | None
    ) -> None:
        self.device = device
        # Fixed entity IDs as in the reference install (spec section 2.2):
        # lock.wohnung, sensor.nuki_wohnung_state. Home Assistant would
        # otherwise put the device name in front.
        self.entity_id = (
            f"lock.{device.key}"
            if domain == "lock"
            else f"{domain}.nuki_{device.key}_{suffix}"
        )
        self._attr_unique_id = f"{device.nuki_id}_{suffix}"
        self._attr_name = name
        self._attr_device_info = device.device_info

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.device.subscribe(self.async_write_ha_state))
