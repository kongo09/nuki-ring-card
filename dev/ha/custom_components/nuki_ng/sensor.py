"""Sensor entities of the fixture: the two the card reads."""

from __future__ import annotations

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .device import FakeNukiEntity


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    entities: list[SensorEntity] = []
    for device in entry.runtime_data.values():
        entities.append(StateSensor(device))
        if not device.opener:
            entities.append(DoorStateSensor(device))
    async_add_entities(entities)


class StateSensor(FakeNukiEntity, SensorEntity):
    """sensor.nuki_<name>_state: the Nuki state name as text."""

    def __init__(self, device) -> None:
        super().__init__(device, "sensor", "state", "State")

    @property
    def native_value(self) -> str:
        return self.device.nuki_state


class DoorStateSensor(FakeNukiEntity, SensorEntity):
    """sensor.nuki_<name>_door_state."""

    def __init__(self, device) -> None:
        super().__init__(device, "sensor", "door_state", "Door State")

    @property
    def native_value(self) -> str | None:
        return self.device.door_state
