"""Config flow of the fixture: one entry, no questions."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .device import DOMAIN


class FakeNukiConfigFlow(ConfigFlow, domain=DOMAIN):
    """Create the single fixture entry."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        return self.async_create_entry(title="Nuki fixtures", data={})

    async def async_step_import(
        self, import_data: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        return await self.async_step_user(import_data)
