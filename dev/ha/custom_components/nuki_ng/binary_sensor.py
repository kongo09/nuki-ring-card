"""Binary sensor entities of the fixture."""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .device import FakeNukiEntity


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    entities: list[BinarySensorEntity] = []
    for device in entry.runtime_data.values():
        entities.append(Locked(device))
        entities.append(StaticBinarySensor(device, "battery_critical", "Battery Critical"))
        if device.opener:
            entities.append(RingAction(device))
        else:
            entities.append(DoorOpen(device))
            entities.append(StaticBinarySensor(device, "battery_charging", "Battery Charging"))
            entities.append(
                StaticBinarySensor(device, "keypad_battery_critical", "Keypad Battery Critical")
            )
    async_add_entities(entities)


class DoorOpen(FakeNukiEntity, BinarySensorEntity):
    """binary_sensor.nuki_<name>_door_open.

    On for every door state except "door closed", like the real one. The card
    must not use it (spec section 2.2); it is here to show why.
    """

    _attr_device_class = BinarySensorDeviceClass.DOOR

    def __init__(self, device) -> None:
        super().__init__(device, "binary_sensor", "door_open", "Door Open")

    @property
    def is_on(self) -> bool:
        return self.device.door_state != "door closed"


class RingAction(FakeNukiEntity, BinarySensorEntity):
    """binary_sensor.nuki_<name>_ring_action (Opener)."""

    def __init__(self, device) -> None:
        super().__init__(device, "binary_sensor", "ring_action", "Ring Action")

    @property
    def is_on(self) -> bool:
        return self.device.ring_action


class StaticBinarySensor(FakeNukiEntity, BinarySensorEntity):
    """A binary sensor that is always off, e.g. ..._battery_critical."""

    _attr_is_on = False

    def __init__(self, device, suffix: str, name: str) -> None:
        super().__init__(device, "binary_sensor", suffix, name)


class Locked(FakeNukiEntity, BinarySensorEntity):
    """binary_sensor.nuki_<name>_locked: device class lock, so off means locked."""

    _attr_device_class = BinarySensorDeviceClass.LOCK

    def __init__(self, device) -> None:
        super().__init__(device, "binary_sensor", "locked", "Locked")

    @property
    def is_on(self) -> bool:
        return self.device.nuki_state not in ("locked", "online")
