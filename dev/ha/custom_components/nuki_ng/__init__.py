"""Stand-in for the nuki_ng custom integration. Not a copy of it.

Dev fixture only, written for this repository: it talks to no hardware and
holds none of nuki_ng's code. It creates one Smart Lock and one Opener with
only the entities the card reads (lock, state sensor, door sensor, continuous
mode switch). It carries the real integration's domain because the card's
discovery looks for the platform "nuki_ng".
"""

from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv, device_registry as dr
from homeassistant.helpers.typing import ConfigType

from .device import DOMAIN, build_devices

PLATFORMS = [Platform.LOCK, Platform.SENSOR, Platform.SWITCH]

CONFIG_SCHEMA = vol.Schema({DOMAIN: vol.Any(None, dict)}, extra=vol.ALLOW_EXTRA)

SIMULATE_SCHEMA = vol.Schema(
    {
        vol.Required("device"): cv.string,
        vol.Optional("nuki_state"): cv.string,
        vol.Optional("door_state"): cv.string,
    }
)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Create the config entry from configuration.yaml."""
    if DOMAIN in config:
        hass.async_create_task(
            hass.config_entries.flow.async_init(
                DOMAIN, context={"source": SOURCE_IMPORT}, data={}
            )
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up the two fixture devices."""
    devices = build_devices(hass)
    entry.runtime_data = devices

    async def simulate(call: ServiceCall) -> None:
        """Put a device into any state, e.g. motor blocked or door opened."""
        device = devices[call.data["device"]]
        changes = {k: v for k, v in call.data.items() if k != "device"}
        device.cancel()
        device.update(**changes)

    hass.services.async_register(DOMAIN, "simulate", simulate, schema=SIMULATE_SCHEMA)

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # In the reference install the devices are "Nuki Wohnung" and "Nuki
    # Haustür", renamed by the user to "Wohnung" and "Haustür".
    registry = dr.async_get(hass)
    for device in devices.values():
        entry_ = registry.async_get_device_by_identifier(
            (DOMAIN, str(device.nuki_id)), entry.entry_id
        )
        if entry_ and entry_.name_by_user is None:
            registry.async_update_device(entry_.id, name_by_user=device.name)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload the fixture devices."""
    for device in entry.runtime_data.values():
        device.cancel()
    hass.services.async_remove(DOMAIN, "simulate")
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
