"""Lock entities of the fixture."""

from __future__ import annotations

from typing import Any

from homeassistant.components.lock import LockEntity, LockEntityFeature
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .device import FakeNukiEntity

# Nuki states in which the real integration has no usable lock state.
UNAVAILABLE = {"undefined", "uncalibrated", "untrained"}


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(FakeNukiLock(device) for device in entry.runtime_data.values())


class FakeNukiLock(FakeNukiEntity, LockEntity):
    """lock.<name>, e.g. lock.wohnung."""

    _attr_supported_features = LockEntityFeature.OPEN

    def __init__(self, device) -> None:
        super().__init__(device, "lock", "lock", None)

    @property
    def available(self) -> bool:
        return self.device.nuki_state not in UNAVAILABLE

    @property
    def is_locked(self) -> bool:
        if self.device.opener:
            # Locked means online; ring-to-open and continuous mode read as unlocked.
            return (
                self.device.nuki_state in ("online", "boot run")
                and not self.device.continuous
            )
        return self.device.nuki_state == "locked"

    @property
    def is_locking(self) -> bool:
        return self.device.nuki_state == "locking"

    @property
    def is_jammed(self) -> bool:
        return self.device.nuki_state == "motor blocked"

    async def async_lock(self, **kwargs: Any) -> None:
        self.device.lock()

    async def async_unlock(self, **kwargs: Any) -> None:
        self.device.unlock()

    async def async_open(self, **kwargs: Any) -> None:
        self.device.open()
