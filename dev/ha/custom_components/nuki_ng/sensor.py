"""Sensor entities of the fixture."""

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
        # Entities the card does not read. They are on the real device too, so
        # discovery has to pick the right ones among them.
        entities.append(StaticSensor(device, "firmware_version", "Firmware Version", device.firmware))
        entities.append(StaticSensor(device, "rssi", "RSSI", -60))
        if not device.opener:
            entities.append(StaticSensor(device, "battery", "Battery", 34))
            entities.append(DoorStateSensor(device))
            entities.append(DoorSecurityStateSensor(device))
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


class DoorSecurityStateSensor(FakeNukiEntity, SensorEntity):
    """sensor.nuki_<name>_door_security_state."""

    def __init__(self, device) -> None:
        super().__init__(
            device, "sensor", "door_security_state", "Door Security State"
        )

    @property
    def native_value(self) -> str:
        if self.device.door_state == "door opened":
            return "Open"
        if self.device.nuki_state == "locked":
            return "Closed & Locked"
        return "Closed & Unlocked"


class StaticSensor(FakeNukiEntity, SensorEntity):
    """A sensor with a fixed value, e.g. sensor.nuki_<name>_battery."""

    def __init__(self, device, suffix: str, name: str, value) -> None:
        super().__init__(device, "sensor", suffix, name)
        self._attr_native_value = value
