"""Switch entities of the fixture."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .device import FakeNukiEntity


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(
        ContinuousMode(device)
        for device in entry.runtime_data.values()
        if device.opener
    )


class ContinuousMode(FakeNukiEntity, SwitchEntity):
    """switch.nuki_<name>_continuous_mode (Opener)."""

    def __init__(self, device) -> None:
        super().__init__(
            device, "switch", "continuous_mode", "Continuous Mode"
        )

    @property
    def is_on(self) -> bool:
        return self.device.continuous

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.device.update(continuous=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.device.update(continuous=False)
