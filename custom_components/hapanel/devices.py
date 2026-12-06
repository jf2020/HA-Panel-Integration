"""Angemeldete Displays (HA Panel) und Vorschau-Aufträge.

Die App meldet sich über ihre bestehende WebSocket-Verbindung zu HA an
(``hapanel/device/subscribe``) und erhält darüber Aufträge. Ergebnisse schickt sie
mit ``hapanel/device/render_result`` zurück. Absicherung der Geräte folgt mit der
Vollintegration; bis dahin kann sich jeder angemeldete HA-Benutzer als Display melden.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from collections.abc import Callable
from typing import Any
import uuid

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import area_registry as ar, device_registry as dr
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import (DATA_DEVICES, DOMAIN, DEVICES_STORAGE_KEY, SIGNAL_DEVICE_UPDATE, SIGNAL_GESTURE, SIGNAL_HW_EVENT, SIGNAL_NEW_DEVICE,
                    SIGNAL_PROVIDERS, STORAGE_VERSION, device_label, model_name)

_LOGGER = logging.getLogger(__name__)
APP_PACKAGE = "io.github.chochb.hapanel"

def display_name(hass: HomeAssistant, dev_id: str, dev: dict[str, Any] | None = None) -> str:
    """Name des Displays, wie er in HA steht (Geräteregister, auch nach Umbenennen); sonst der von der App gemeldete."""
    reg = dr.async_get(hass)
    for entry in hass.config_entries.async_entries(DOMAIN):
        for device in dr.async_entries_for_config_entry(reg, entry.entry_id):
            if (DOMAIN, dev_id) in device.identifiers and (device.name_by_user or device.name):
                name = device.name_by_user or device_label(device.name) or dev_id
                # ab 0.58.0b3: Bereich voran („Wohnzimmer Shelly Wall Display XL“), wenn er nicht schon im Namen steht
                area = ar.async_get(hass).async_get_area(device.area_id) if device.area_id else None
                if area and area.name.lower() not in name.lower():
                    return f"{area.name} {name}"
                return name
    return device_label(((dev or {}).get("name") or dev_id).split(" · ")[0])


PREVIEW_TIMEOUT = 25.0



SETUP_TTL = 3600  # Sekunden, die eine Einmal-Einrichtung aus hapanel.install gilt
# Einstellungen des Bildschirms, die die Einstellungsseite der App melden darf (ab 0.40.0; „on“ ist Zustand, keine Einstellung)
SCREEN_SETTINGS = frozenset({"enabled", "delay", "wake_proximity", "proximity_action", "proximity_target", "notif_target", "wake_touch", "keep_awake", "brightness", "auto_brightness",
                             "min_brightness", "lux_dark", "lux_bright", "density"})


class DeviceError(LookupError):
    """Gerät unbekannt oder nicht verbunden. key = Übersetzungsschlüssel (exceptions in strings.json, Frontend err_<key>)."""

    def __init__(self, key: str, message: str) -> None:
        super().__init__(message)
        self.key = key

class DeviceHub:
    """Geräteliste (gespeichert) und Verbindungen der gerade verbundenen Geräte."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store = Store(hass, STORAGE_VERSION, DEVICES_STORAGE_KEY)
        self.devices: dict[str, dict[str, Any]] = {}
        self.online: dict[str, Callable[[dict[str, Any]], None]] = {}
        # Messwerte (Last, RAM, App) – nur im Speicher, nicht gespeichert
        self.stats: dict[str, dict[str, Any]] = {}
        # Bildschirm-Zustand, wie ihn die App meldet (nur im Speicher)
        self.screen: dict[str, dict[str, Any]] = {}
        # Hardware des Displays (ab 0.36.0, HP-039/HP-040): {lux, proximity, temperature, humidity, relays, inputs}
        self.hw: dict[str, dict[str, Any]] = {}
        # adb am Display (ab 0.32.0, HP-047): Zustand von der App {enabled, control}, gehaltene Displays (Installation),
        # letzter Auftrag (gegen Pendeln)
        self.adb: dict[str, dict[str, Any]] = {}
        # ab 0.54.0 (HP-095): Zustand des Bluetooth-Proxys je Display (Meldung der App ab 2.13)
        self.bt_proxy: dict[str, dict[str, Any]] = {}
        self.adb_hold: set[str] = set()
        self._adb_sent: dict[str, float] = {}
        self._adb_diff: dict[str, int] = {}
        self._pending: dict[str, asyncio.Future] = {}
        # Freigabe (approval.py): SHA-256 der Schlüssel je Display (gespeichert), vorgemerkte Anmeldungen und
        # abgelehnte Kennungen (nur im Speicher, bis HA-Neustart)
        self.keys: dict[str, str] = {}
        # Zugang je Display (login.py): ID des Refresh-Tokens (gespeichert)
        self.logins: dict[str, str] = {}
        # ab 0.53.6 (HP-088): Einstellungen deinstallierter Displays (gespeichert), Schlüssel MAC bzw. IP; beim erneuten
        # Einrichten desselben Displays werden sie übernommen (switchover.async_uninstall, async_connected)
        self.archive: dict[str, dict[str, Any]] = {}
        # Einmal-Einrichtungen aus hapanel.install (nur im Speicher): Hash des Schlüssels -> {login, target, at}
        self.setups: dict[str, dict[str, Any]] = {}
        self.setup_targets: dict[str, str] = {}
        self.pending: dict[str, dict[str, Any]] = {}
        self.rejected: set[str] = set()
        self._loaded = False

    async def async_load(self) -> None:
        if self._loaded:
            return
        data = await self._store.async_load() or {}
        self.devices = data.get("devices", {})
        self.keys = data.get("keys", {})
        self.logins = data.get("logins", {})
        self.archive = data.get("archive", {})
        # Aufräumen: Schlüssel/Zugänge ohne bekanntes Display (z. B. falsche Kennung aus hapanel.install 0.18.0)
        from . import login

        for dev_id in [d for d in set(self.keys) | set(self.logins) if d not in self.devices]:
            self.keys.pop(dev_id, None)
            login.remove(self.hass, self.logins.pop(dev_id, None))
        # bis 0.18.x: Debug „Vorladen“ (Schalter entfernt)
        for dev in self.devices.values():
            dev.pop("debug", None)
            dev.pop("debug_result", None)
        self._loaded = True

    # Einstellungen, die eine Deinstallation überdauern (ohne Kennung, Hardware, Zugang, Laufzeitdaten)
    ARCHIVE_KEYS = ("auto_mode", "base_theme", "bt_proxy", "header", "mode", "night", "off", "target", "theme", "thermostat", "voice",
                    "saver", "luxe", "density", "screen", "adb_wanted", "order", "on_device", "off_device")

    def archive_settings(self, dev: dict[str, Any]) -> None:
        saved = {k: dev[k] for k in self.ARCHIVE_KEYS if k in dev}
        saved["name"] = dev.get("name")
        net = dev.get("network") or {}
        for k in (f"mac:{net.get('mac')}" if net.get("mac") else None, f"ip:{net.get('ip')}" if net.get("ip") else None):
            if k:
                self.archive[k] = saved

    async def async_save_now(self) -> None:
        await self._store.async_save({"devices": self.devices, "keys": self.keys, "logins": self.logins, "archive": self.archive})

    def _save(self) -> None:
        self._store.async_delay_save(lambda: {"devices": self.devices, "keys": self.keys, "logins": self.logins,
                                              "archive": self.archive}, 5)

    def set_login(self, dev_id: str, token_id: str) -> None:
        self.logins[dev_id] = token_id
        self._save()

    def issue_key(self, dev_id: str) -> str:
        """Schlüssel ausstellen (Installation aus HA = freigegeben)."""
        self.rejected.discard(dev_id)
        return self._issue_key(dev_id)

    async def async_set_mode(self, dev_id: str, mode: str) -> None:
        """Hell/Dunkel/Automatisch je Display (ab 0.18.0, statt Profil); verbundenes Display bekommt es sofort."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["mode"] = mode
        self._save()
        if getattr(self, "daynight", None):  # ab 0.51.0 (HP-042): „Automatisch“ gleich nach Quelle setzen
            self.daynight.reset(dev_id)
            self.daynight.async_check()
        send = self.online.get(dev_id)
        if send is not None:
            send({"type": "set_mode", "mode": mode})
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_set_theme(self, dev_id: str, theme: str) -> None:
        """Grundtheme je Display (ab 0.23.0); verbundenes Display bekommt es sofort (Auftrag set_theme)."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["base_theme"] = theme   # "theme" hält den gemeldeten Theme-Stand der App
        self._save()
        send = self.online.get(dev_id)
        if send is not None:
            send({"type": "set_theme", "theme": theme})
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_set_header(self, dev_id: str, show: bool) -> None:
        """Titelleiste je Display (ab 0.22.0); verbundenes Display bekommt es sofort (Auftrag set_header)."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["header"] = bool(show)
        self._save()
        send = self.online.get(dev_id)
        if send is not None:
            send({"type": "set_header", "show": bool(show)})
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    def bt_proxy_config(self, dev_id: str) -> dict[str, Any]:
        """Auftrag für die App (ab 2.13): ein/aus, Name (Gerätename → ESPHome-Name), MAC des Displays."""
        dev = self.devices.get(dev_id) or {}
        name = display_name(self.hass, dev_id, dev)
        return {"enabled": bool(dev.get("bt_proxy", False)), "name": name, "friendly_name": name,
                "mac": ((dev.get("network") or {}).get("mac") or "").upper()}

    async def async_set_bt_proxy(self, dev_id: str, on: bool) -> None:
        """Bluetooth-Proxy (ESPHome-API) ein/aus (ab 0.54.0, HP-095); verbundenes Display bekommt es sofort."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["bt_proxy"] = bool(on)
        self._save()
        send = self.online.get(dev_id)
        if send is not None:
            send({"type": "set_bt_proxy", **self.bt_proxy_config(dev_id)})
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_local_settings(self, dev_id: str, user_id: str | None, settings: dict[str, Any]) -> None:
        """Einstellungen von der Einstellungsseite des Displays übernehmen (ab 0.40.0).

        Speichert wie die Entitäten, damit HA und die nächste Anmeldung denselben Stand haben; das Display hat sie
        schon angewendet (der Rückauftrag ist für die App ohne Wirkung).
        """
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None or dev_id not in self.online:
            raise DeviceError("device_unknown", "Unknown display")
        if dev.get("user_id") and user_id != dev.get("user_id"):
            raise DeviceError("device_unknown", "Unknown display")
        screen = settings.get("screen")
        if isinstance(screen, dict):
            cfg = {k: v for k, v in screen.items() if k in SCREEN_SETTINGS}
            if cfg:
                dev["screen"] = {**(dev.get("screen") or {}), **cfg}
                self._save()
                async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if "luxe_mode" in settings:
            from . import luxe
            await self.async_set_luxe_config(dev_id, {**luxe.config(dev), "mode": settings["luxe_mode"]})
        if "mode" in settings:
            await self.async_set_mode(dev_id, settings["mode"])
        if "theme" in settings:
            await self.async_set_theme(dev_id, settings["theme"])
        if "header" in settings:
            await self.async_set_header(dev_id, settings["header"])
        if "night" in settings:
            dev["night"] = bool(settings["night"])
            self._save()
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    # --- Freigabe (approval.py) ---

    def add_setup(self, token_id: str, target: str) -> str:
        """Einmal-Einrichtung (hapanel.install): Schlüssel, der bei der ersten Anmeldung der Kennung zugeordnet wird."""
        from . import approval

        key = approval.new_key()
        self.setups[approval.hash_key(key)] = {"login": token_id, "target": target, "at": time.monotonic()}
        return key

    def _adopt_setup(self, dev_id: str, key: str | None) -> bool:
        """Anmeldung mit dem Schlüssel einer Einmal-Einrichtung: Schlüssel, Zugang und Dashboard übernehmen."""
        from . import approval, login

        for h, st in list(self.setups.items()):
            if time.monotonic() - st["at"] > SETUP_TTL:
                self.setups.pop(h)
                login.remove(self.hass, st["login"])
        if not key:
            return False
        st = self.setups.pop(approval.hash_key(key), None)
        if st is None:
            return False
        self.keys[dev_id] = approval.hash_key(key)
        old = self.logins.get(dev_id)
        self.logins[dev_id] = st["login"]
        if old and old != st["login"]:
            login.remove(self.hass, old)
        if st.get("target"):
            # erst in async_connected übernehmen – ein neues Display muss dort noch „neu“ sein (Entitäten anlegen)
            self.setup_targets[dev_id] = st["target"]
        self.rejected.discard(dev_id)
        self._save()
        return True

    def authorize(self, dev_id: str, key: str | None) -> tuple[str, str | None]:
        """Anmeldung prüfen. Ergebnis (Status, neuer Schlüssel – nur beim Übergang eines bekannten Displays)."""
        from . import approval

        if self._adopt_setup(dev_id, key):
            return approval.OK, None
        status = approval.decide(dev_id in self.devices, self.keys.get(dev_id), key, dev_id in self.rejected)
        if status == approval.OK and dev_id not in self.keys and key is not None:
            return status, self._issue_key(dev_id)
        return status, None

    def _issue_key(self, dev_id: str) -> str:
        from . import approval

        key = approval.new_key()
        self.keys[dev_id] = approval.hash_key(key)
        self._save()
        return key

    def add_pending(self, dev_id: str, info: dict[str, Any], send: Callable[[dict[str, Any]], None], kind: str) -> None:
        from . import approval

        self.pending[dev_id] = {"info": info, "send": send, "kind": kind}
        approval.async_sync(self.hass, self, dev_id)

    def drop_pending(self, dev_id: str, send: Callable[[dict[str, Any]], None]) -> None:
        from . import approval

        p = self.pending.get(dev_id)
        if p is not None and p["send"] is send:
            self.pending.pop(dev_id)
            approval.async_sync(self.hass, self, dev_id)

    async def async_approve(self, dev_id: str) -> bool:
        """Vorgemerkte Anmeldung freigeben: neuer Schlüssel an genau diese Verbindung, sie meldet sich damit neu an."""
        from . import approval

        await self.async_load()
        p = self.pending.pop(dev_id, None)
        if p is None:
            return False
        self.rejected.discard(dev_id)
        key = self._issue_key(dev_id)
        p["send"]({"type": "approved", "key": key})
        approval.async_sync(self.hass, self, dev_id)
        return True

    def reject(self, dev_id: str) -> bool:
        from . import approval

        p = self.pending.pop(dev_id, None)
        if p is None:
            return False
        self.rejected.add(dev_id)
        p["send"]({"type": "rejected"})
        approval.async_sync(self.hass, self, dev_id)
        return True

    async def async_connected(self, info: dict[str, Any], send: Callable[[dict[str, Any]], None]) -> None:
        await self.async_load()
        dev_id = info["device_id"]
        is_new = dev_id not in self.devices
        prev = self.devices.get(dev_id, {})
        entry = {**prev, **info, "last_seen": dt_util.utcnow().isoformat()}
        # ab 0.43.0 (HP-081): Android 11 (XL, X2i) gibt Apps keine MAC; eine früher ermittelte bleibt erhalten
        net = dict(entry.get("network") or {})
        old_mac = (prev.get("network") or {}).get("mac")
        if not net.get("mac") and old_mac:
            net["mac"] = old_mac
            entry["network"] = net
        if is_new:
            # ab 0.53.6: Einstellungen eines früher deinstallierten Displays (gleiche MAC bzw. IP) übernehmen
            for k in (f"mac:{net.get('mac')}" if net.get("mac") else None, f"ip:{net.get('ip')}" if net.get("ip") else None):
                if k and k in self.archive:
                    saved = self.archive.pop(k)
                    for other in [a for a, v in self.archive.items() if v is saved or v == saved]:
                        self.archive.pop(other, None)
                    entry = {**saved, **entry}
                    _LOGGER.info("Einstellungen von %s übernommen (%s)", saved.get("name") or "Display", k)
                    break
        if dev_id in self.setup_targets:
            entry["target"] = self.setup_targets.pop(dev_id)
        # Soll-Dashboard liegt in der Integration; beim ersten Kontakt übernimmt sie das der App
        if not entry.get("target"):
            entry["target"] = info.get("dashboard") or ""
        self.devices[dev_id] = entry
        self.online[dev_id] = send
        self._save()
        self._sync_sw_version(dev_id, entry.get("app_version"), entry.get("model"))
        if is_new:
            async_dispatcher_send(self.hass, SIGNAL_NEW_DEVICE, dev_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if entry["target"] and entry["target"] != info.get("dashboard"):
            self.hass.async_create_task(self._push_target(dev_id))
        if not net.get("mac"):
            self.hass.async_create_task(self.async_learn_mac(dev_id))
        if entry.get("off"):
            self.push_features(dev_id)
        if entry.get("thermostat"):
            self.push_thermostat(dev_id)
        if entry.get("voice"):
            self.push_voice(dev_id)
        self.push_luxe(dev_id)
        if entry.get("saver"):
            self.push_saver(dev_id)
        # ab 1.3.0 auch für die Tastenbelegung (Werkseinstellung Ein/Aus-Taste)
        if isinstance(entry.get("gesture_combos"), list) or isinstance(entry.get("key_actions"), list) or "power" in ((entry.get("hardware") or {}).get("buttons") or []):
            self.push_gestures(dev_id)

    # --- MAC (ab 0.43.0, HP-081) ---
    # Ab Android 11 (XL, X2i) liefert NetworkInterface.hardwareAddress Apps keine MAC. Die Integration ermittelt sie
    # dann selbst: zuerst aus der ARP-Tabelle des HA-Hosts, sonst per adb (/sys/class/net/wlan0/address), sobald
    # Port 5555 lauscht. Die MAC wird gespeichert und als Geräteverbindung eingetragen.

    def _has_mac(self, dev_id: str) -> bool:
        return bool(((self.devices.get(dev_id) or {}).get("network") or {}).get("mac"))

    async def async_learn_mac(self, dev_id: str, via_adb: bool = False) -> str | None:
        dev = self.devices.get(dev_id)
        host = ((dev or {}).get("network") or {}).get("ip")
        if not dev or not host or self._has_mac(dev_id):
            return None
        mac = await self.hass.async_add_executor_job(arp_mac, host)
        if not mac and via_adb:
            from . import adb as adb_mod  # noqa: PLC0415

            try:
                out = await adb_mod.async_shell(self.hass, host, "cat /sys/class/net/wlan0/address", timeout=10)
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("MAC per adb von %s nicht lesbar: %s", dev_id, err)
                out = ""
            mac = valid_mac(out)
        if not mac:
            return None
        dev["network"] = {**(dev.get("network") or {}), "mac": mac}
        self._save()
        self._apply_mac(dev_id, mac)
        _LOGGER.info("MAC von %s ermittelt: %s", dev_id, mac)
        return mac

    def _apply_mac(self, dev_id: str, mac: str) -> None:
        reg = dr.async_get(self.hass)
        device = reg.async_get_device(identifiers={(DOMAIN, dev_id)})
        if device is None:
            return
        conn = (dr.CONNECTION_NETWORK_MAC, dr.format_mac(mac))
        if conn in device.connections:
            return
        try:
            reg.async_update_device(device.id, merge_connections={conn})
        except Exception as err:  # noqa: BLE001 - z. B. DeviceConnectionCollisionError (MAC an anderem Gerät)
            _LOGGER.warning("MAC %s für %s nicht eintragbar: %s", mac, dev_id, err)

    def _sync_sw_version(self, dev_id: str, version: str | None, model: str | None = None) -> None:
        """App-Version im Geräteregister nachziehen (ab 0.22.1): DeviceInfo greift nur beim Anlegen der Entitäten."""
        from homeassistant.helpers import device_registry as dr

        if not version:
            return
        reg = dr.async_get(self.hass)
        # nicht async_get_device (veraltet ab 2027.8) und nicht reg.devices als Mapping (veraltet ab 2027.9):
        # Geräte des eigenen Eintrags über die Hilfsfunktion, darin nach der Kennung suchen
        ident = (DOMAIN, dev_id)
        device = next((d for e in self.hass.config_entries.async_entries(DOMAIN)
                       for d in dr.async_entries_for_config_entry(reg, e.entry_id) if ident in d.identifiers), None)
        if device is None:
            return
        changes: dict[str, str] = {}
        if device.sw_version != version:
            changes["sw_version"] = version
        # ab 0.50.1: lesbarer Modellname (Pegasus → Wall Display X2 …)
        name = model_name(model)
        if name and device.model != name:
            changes["model"] = name
        # ab 0.58.0 (HP-104): Gerätename „Pegasus“/„Blake“/„Jenna“ (Android-Codename) → „Shelly Wall Display …“
        label = device_label(device.name)
        if label != device.name:
            changes["name"] = label
        if changes:
            reg.async_update_device(device.id, **changes)

    async def _push_target(self, dev_id: str) -> None:
        """Display auf das Soll-Dashboard umstellen (es meldet sich danach neu an)."""
        try:
            await self.async_request(dev_id, {"type": "set_dashboard", "url_path": self.devices[dev_id]["target"]}, timeout=10)
        except (LookupError, TimeoutError):
            pass

    async def async_set_target(self, dev_id: str, url_path: str) -> None:
        """Soll-Dashboard setzen; ein verbundenes Display stellt sofort um, sonst beim nächsten Verbinden."""
        await self.async_load()
        if dev_id not in self.devices:
            raise DeviceError("device_unknown", "Unknown display")
        self.devices[dev_id]["target"] = url_path
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if dev_id in self.online and self.devices[dev_id].get("dashboard") != url_path:
            await self._push_target(dev_id)

    async def _push_night(self, dev_id: str) -> None:
        """Schalter „Dunkelmodus“ ans Display schicken (ältere Apps kennen den Auftrag nicht)."""
        try:
            await self.async_request(dev_id, {"type": "set_night", "dark": bool(self.devices[dev_id].get("night", False))}, timeout=10)
        except (LookupError, TimeoutError):
            pass

    async def async_set_auto_mode(self, dev_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """Quelle für „Automatisch“ (ab 0.51.0, HP-042): switch | sun | times (+ dark/light HH:MM)."""
        from . import daynight

        await self.async_load()
        if dev_id not in self.devices:
            raise DeviceError("device_unknown", "Unknown display")
        cfg = {**daynight.config(self.devices[dev_id]), **daynight.validate(changes)}
        self.devices[dev_id]["auto_mode"] = cfg
        self._save()
        if getattr(self, "daynight", None):
            self.daynight.reset(dev_id)
            self.daynight.async_check()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        return cfg

    async def async_set_night(self, dev_id: str, dark: bool) -> None:
        """Schalter „Dunkelmodus“ setzen; ein verbundenes Display übernimmt ihn sofort, sonst beim nächsten Verbinden."""
        await self.async_load()
        if dev_id not in self.devices:
            raise DeviceError("device_unknown", "Unknown display")
        self.devices[dev_id]["night"] = dark
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if dev_id in self.online:
            await self._push_night(dev_id)

    async def async_set_screen(self, dev_id: str, changes: dict[str, Any]) -> None:
        """Bildschirm steuern. Einstellungen (alles außer „on“) bleiben gespeichert und gehen beim Verbinden mit."""
        await self.async_load()
        if dev_id not in self.devices:
            raise DeviceError("device_unknown", "Unknown display")
        cfg = {k: v for k, v in changes.items() if k not in ("on", "saver")}
        if cfg:
            self.devices[dev_id]["screen"] = {**(self.devices[dev_id].get("screen") or {}), **cfg}
            self._save()
        if dev_id not in self.online:
            if "on" in changes or "saver" in changes:
                raise DeviceError("device_offline", "Display is not connected")
            return
        await self.async_request(dev_id, {"type": "set_screen", **changes}, timeout=10)
        # ab 0.51.2: Zustand gleich übernehmen (die Meldung der App kommt erst ~300 ms später; vorher sprang die
        # Seitenleiste auf den alten Wert zurück)
        if cfg and dev_id in self.screen:
            self.screen[dev_id] = {**self.screen[dev_id], **cfg}
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_set_relay(self, dev_id: str, relay: int, on: bool) -> None:
        """Relais des Displays schalten (ab 0.36.0, HP-040; relay ab 0). Zustand meldet die App danach per „hw“."""
        if dev_id not in self.online:
            raise DeviceError("device_offline", "Display is not connected")
        res = await self.async_request(dev_id, {"type": "set_relay", "relay": relay, "on": on}, timeout=10)
        if not res.get("ok"):
            raise DeviceError("relay_failed", "Relay could not be switched")
        relays = list((self.hw.get(dev_id) or {}).get("relays") or [])
        if 0 <= relay < len(relays):
            relays[relay] = on
            self.hw.setdefault(dev_id, {})["relays"] = relays
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    # --- Konfiguration (ab 0.45.0, HP-084/HP-086) ---

    def push_features(self, dev_id: str) -> None:
        """Abgewählte Funktionen ans Display (App ab 1.93 liest/meldet sie nicht mehr; ältere Apps ignorieren es)."""
        send = self.online.get(dev_id)
        if send is not None:
            send({"type": "set_features", "off": list((self.devices.get(dev_id) or {}).get("off") or [])})

    async def async_set_off(self, dev_id: str, off: list[str]) -> None:
        """Funktionen abwählen (HP-086): Entitäten verschwinden (SIGNAL_PROVIDERS), die App bekommt die Liste."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        off = sorted({str(f) for f in off})
        if off == sorted(dev.get("off") or []):
            return
        dev["off"] = off
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_PROVIDERS, dev_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        self.push_features(dev_id)

    # --- Thermostat auf dem Display (ab 0.45.0, HP-083, thermostat.py) ---

    def push_thermostat(self, dev_id: str) -> None:
        """Konfiguration ans verbundene Display (App ab 1.93; ältere Apps ignorieren den Auftrag)."""
        from . import thermostat

        send = self.online.get(dev_id)
        dev = self.devices.get(dev_id)
        if send is not None and dev is not None and (dev.get("thermostat") or {}).get("enabled") is not None:
            send(thermostat.payload(self.hass, dev_id, dev))

    async def async_set_thermostat_config(self, dev_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """Konfiguration ändern (Seitenleiste „HA Panel“ bzw. Display). Prüft Zeitplan und Sensor, liefert den neuen Stand."""
        from . import thermostat

        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        cfg = thermostat.config(dev)
        old_enabled, old_relay = cfg["enabled"], cfg["relay"]
        for key in ("enabled", "offline_front"):
            if key in changes:
                cfg[key] = bool(changes[key])
        if "relay" in changes:
            cfg["relay"] = max(0, int(changes["relay"]))
        for key in ("hysteresis", "min_temp", "max_temp"):
            if key in changes:
                cfg[key] = float(changes[key])
        if "presets" in changes:
            cfg["presets"] = {p: float((changes["presets"] or {}).get(p, cfg["presets"][p])) for p in thermostat.TEMPS}
        if changes.get("default") in thermostat.PRESETS:
            cfg["default"] = changes["default"]
        if changes.get("schedule_source") in ("own", "helper"):
            cfg["schedule_source"] = changes["schedule_source"]
        if "helper" in changes:
            cfg["helper"] = str(changes["helper"] or "")
        if "schedule" in changes:
            cfg["schedule"] = thermostat.clean_schedule(changes["schedule"])
        if "sensor" in changes:
            cfg["sensor"] = str(changes["sensor"] or "")
            cfg["mac"], cfg["kind"] = thermostat.sensor_source(self.hass, cfg["sensor"])
            # eingebauter Sensor als Quelle: darf nicht abgewählt sein (HP-086)
            if cfg["sensor"] == thermostat.DISPLAY_SENSOR and "temperature" in (dev.get("off") or []):
                dev["off"] = [f for f in dev["off"] if f != "temperature"]
                async_dispatcher_send(self.hass, SIGNAL_PROVIDERS, dev_id)
                self.push_features(dev_id)
        dev["thermostat"] = {k: v for k, v in cfg.items() if k != "entity_id"}
        self._save()
        if cfg["enabled"] != old_enabled or cfg["relay"] != old_relay:
            async_dispatcher_send(self.hass, SIGNAL_PROVIDERS, dev_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        async_dispatcher_send(self.hass, f"{DOMAIN}_thermostat_config")
        self.push_thermostat(dev_id)
        if cfg["enabled"] and not old_enabled:
            self.hass.async_create_task(self._grant_ble(dev_id))
        return cfg

    async def _grant_ble(self, dev_id: str) -> None:
        """BLE-Suche braucht unter Android den Standort (Recht und Standortdienst); einmalig per adb setzen."""
        from .installer import PANEL_PACKAGE

        try:
            await self._async_adb_cmd(dev_id, f"pm grant {PANEL_PACKAGE} android.permission.ACCESS_FINE_LOCATION; "
                                              f"pm grant {PANEL_PACKAGE} android.permission.ACCESS_COARSE_LOCATION; "
                                              "settings put secure location_providers_allowed +gps,network; "
                                              "settings put secure location_mode 3")
        except Exception as err:  # noqa: BLE001 – Display ohne adb: Hinweis im Protokoll, App meldet fehlendes Recht
            _LOGGER.warning("BLE-Rechte für %s nicht gesetzt: %s", dev_id, err)

    async def async_set_thermostat(self, dev_id: str, **changes: Any) -> None:
        """Betrieb am Display ändern: mode (heat/off), preset (schedule/comfort/eco/sleep/away), target (°C)."""
        if dev_id not in self.online:
            raise DeviceError("device_offline", "Display is not connected")
        res = await self.async_request(dev_id, {"type": "set_thermostat", **changes}, timeout=10)
        if not res.get("ok"):
            raise DeviceError("thermostat_failed", "Thermostat did not accept the change")

    # --- Bildschirmschoner (ab 0.55.0, HP-043, saver.py) ---

    def push_luxe(self, dev_id: str) -> None:
        from . import luxe
        dev = self.devices.get(dev_id)
        send = self.online.get(dev_id)
        if dev is not None and send is not None and luxe.supported(dev):
            send(luxe.payload(dev))

    async def async_set_luxe_config(self, dev_id: str, value: dict[str, Any]) -> dict[str, Any]:
        from . import luxe
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        cfg = luxe.normalize(value)
        if cfg["mode"] == "luxe" and not luxe.supported(dev):
            raise ValueError("This display app does not support Luxe yet")
        if any("scene" in room for room in cfg["rooms"].values()) and not luxe.scene_supported(dev):
            raise ValueError("Update the display app before configuring layered scenes")
        if any("hotspots" in room.get("scene", {}) or room.get("scene", {}).get("layout") == "sidebar" for room in cfg["rooms"].values()) and not luxe.scene_controls_supported(dev):
            raise ValueError("Update the display app before configuring scene controls")
        if any("buttons" in room.get("scene", {}) for room in cfg["rooms"].values()) and not luxe.scene_buttons_supported(dev):
            raise ValueError("Update the display app before configuring scene buttons")
        dev["luxe"] = cfg
        self._save()
        self.push_luxe(dev_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        return cfg

    def push_saver(self, dev_id: str) -> None:
        """Schoner-Einstellungen ans Display (App ab 2.16; ältere Apps ignorieren den Auftrag)."""
        from . import saver

        send = self.online.get(dev_id)
        dev = self.devices.get(dev_id)
        if send is not None and dev is not None:
            send(saver.payload(dev))

    async def async_set_saver_config(self, dev_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """Bildschirmschoner ändern (Schlüssel wie saver.DEFAULTS). Liefert den neuen Stand."""
        from . import saver

        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        was = saver.config(dev)["enabled"]
        cfg = saver.normalize({**saver.config(dev), **{k: v for k, v in changes.items() if k in saver.DEFAULTS}})
        dev["saver"] = cfg
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        # ab 0.59.0: Schalter „Bildschirmschoner“ gibt es nur bei eingeschaltetem Schoner
        if cfg["enabled"] != was:
            async_dispatcher_send(self.hass, SIGNAL_PROVIDERS, dev_id)
        self.push_saver(dev_id)
        return cfg

    # --- Gesten-Builder (ab 0.61.0, HP-108, gestures.py) ---

    async def async_set_keys(self, dev_id: str, keys: Any) -> list[dict[str, Any]]:
        """ab 1.3.0: Tastenbelegung ersetzen (Konfigseite) und ans Display senden."""
        from . import gestures

        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["key_actions"] = gestures.normalize_keys(keys)
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        self.push_gestures(dev_id)
        return dev["key_actions"]

    def push_gestures(self, dev_id: str) -> None:
        """Kombinationen ans Display (App ab 2.29; ältere Apps ignorieren den Auftrag)."""
        from . import gestures

        send = self.online.get(dev_id)
        dev = self.devices.get(dev_id)
        if send is not None and dev is not None:
            send(gestures.payload(dev))

    async def async_set_gestures(self, dev_id: str, combos: Any, from_display: bool = False) -> list[dict[str, Any]]:
        """Kombinationen ersetzen (Konfigseite oder App). Liefert die gespeicherte Liste."""
        from . import gestures

        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        dev["gesture_combos"] = gestures.normalize(combos)
        # Ereignistypen der Entität „Geste“ = Namen der Kombinationen mit Aktion „ha“
        hw = dict(dev.get("hardware") or {})
        hw["gestures"] = [c["name"] for c in dev["gesture_combos"] if c["action"] == "ha"]
        dev["hardware"] = hw
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if not from_display:
            self.push_gestures(dev_id)
        return dev["gesture_combos"]

    # --- Sprachassistent (ab 0.46.0, HP-085, assist_satellite.py) ---

    def push_voice(self, dev_id: str) -> None:
        """Aktivwort-Einstellungen ans Display (App ab 1.94; ältere Apps ignorieren den Auftrag)."""
        from . import assist_satellite

        send = self.online.get(dev_id)
        dev = self.devices.get(dev_id)
        if send is not None and dev is not None:
            send(assist_satellite.payload(dev))

    async def async_set_voice_config(self, dev_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        """Sprachassistent ändern: enabled, wake_word, sensitivity (0–100), sound. Liefert den neuen Stand."""
        from . import assist_satellite

        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None:
            raise DeviceError("device_unknown", "Unknown display")
        cfg = assist_satellite.config(dev)
        old_enabled = cfg["enabled"]
        for key in ("enabled", "sound"):
            if key in changes:
                cfg[key] = bool(changes[key])
        if changes.get("wake_word") in assist_satellite.WAKE_WORDS:
            cfg["wake_word"] = changes["wake_word"]
        if "sensitivity" in changes:
            cfg["sensitivity"] = max(0, min(100, int(changes["sensitivity"])))
        dev["voice"] = cfg
        self._save()
        if cfg["enabled"] != old_enabled:
            async_dispatcher_send(self.hass, SIGNAL_PROVIDERS, dev_id)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        self.push_voice(dev_id)
        if cfg["enabled"] and not old_enabled:
            self.hass.async_create_task(self._grant_mic(dev_id))
        return cfg

    async def _grant_mic(self, dev_id: str) -> None:
        """Mikrofon-Recht einmalig per adb (ältere Installationen; neue bekommen es mit START_RIGHTS)."""
        from .installer import PANEL_PACKAGE

        try:
            await self._async_adb_cmd(dev_id, f"pm grant {PANEL_PACKAGE} android.permission.RECORD_AUDIO")
        except Exception as err:  # noqa: BLE001 – Display ohne adb: App meldet fehlendes Recht
            _LOGGER.warning("Mikrofon-Recht für %s nicht gesetzt: %s", dev_id, err)

    # --- Neustart (ab 0.43.0, HP-080) ---

    async def async_restart_app(self, dev_id: str) -> None:
        """App neu starten: über die App (Auftrag restart_app, ab App 1.89), sonst per adb (Prozess beenden, starten)."""
        if dev_id in self.online:
            try:
                res = await self.async_request(dev_id, {"type": "restart_app"}, timeout=5)
                if res.get("ok"):
                    return
            except (DeviceError, TimeoutError):
                pass
        await self._async_adb_cmd(dev_id, f"am force-stop {APP_PACKAGE}; sleep 1; "
                                          f"monkey -p {APP_PACKAGE} -c android.intent.category.LAUNCHER 1")

    async def async_reboot(self, dev_id: str) -> None:
        """Display neu starten (per adb; schaltet adb über die App bei Bedarf kurz ein)."""
        await self._async_adb_cmd(dev_id, "reboot", wait=False)

    async def _async_adb_cmd(self, dev_id: str, cmd: str, wait: bool = True) -> None:
        from . import adb as adb_mod  # noqa: PLC0415
        from .installer import adb_open  # noqa: PLC0415

        host = ((self.devices.get(dev_id) or {}).get("network") or {}).get("ip")
        if not host:
            raise DeviceError("device_offline", "Display is not connected")
        async with adb_open(self.hass, dev_id, host):
            if not await adb_mod.async_port_open(host):
                raise DeviceError("adb_unreachable", "adb on the display is not reachable")
            try:
                await adb_mod.async_shell(self.hass, host, cmd, timeout=15)
            except adb_mod.AdbError:
                if wait:
                    raise
                # „reboot“ trennt die Verbindung, bevor eine Antwort kommt

    def device_event(self, dev_id: str, user_id: str | None, source: str, press: str) -> None:
        """Tastendruck vom Display (ab 0.36.0, HP-040) an die Ereignis-Entitäten weitergeben."""
        dev = self.devices.get(dev_id)
        if dev is None or dev_id not in self.online or (dev.get("user_id") and user_id != dev.get("user_id")):
            raise DeviceError("device_unknown", "Unknown display")
        async_dispatcher_send(self.hass, SIGNAL_HW_EVENT, dev_id, source, press)

    def device_gesture(self, dev_id: str, user_id: str | None, kind: str, gesture: str) -> None:
        """Geste vom Display (ab 0.49.0, HP-068): Wischen mit mehreren Fingern oder gespeicherte Kombination."""
        dev = self.devices.get(dev_id)
        if dev is None or dev_id not in self.online or (dev.get("user_id") and user_id != dev.get("user_id")):
            raise DeviceError("device_unknown", "Unknown display")
        async_dispatcher_send(self.hass, SIGNAL_GESTURE, dev_id, kind, gesture)

    # --- adb am Display (ab 0.32.0, HP-047) ---
    # Die App schaltet adb (adb_enabled, Port bleibt 5555). Maßgeblich ist, ob Port 5555 lauscht.

    def adb_via(self, dev_id: str) -> str | None:
        return "app" if (self.adb.get(dev_id) or {}).get("control") else None

    async def async_adb_refresh(self, dev_id: str) -> None:
        """Port prüfen, Zustand merken, ggf. auf den Sollwert bringen."""
        from . import adb as adb_mod

        host = ((self.devices.get(dev_id) or {}).get("network") or {}).get("ip")
        st = self.adb.setdefault(dev_id, {})
        before = dict(st)
        st["via"] = self.adb_via(dev_id)
        prev = st.get("listening")
        listening = await adb_mod.async_port_open(host) if host else None
        st["listening"] = listening
        # ab 0.34.1: Änderung von außen (z. B. Android-Einstellungen) wird zum neuen
        # Sollwert statt überstimmt zu werden. Erst nach zwei gleichen Messungen (ein Messfehler am X2 schaltet nicht).
        own = time.monotonic() - self._adb_sent.get(dev_id, -1e9) < 120
        if (prev is not None and listening is not None and listening != prev and not own
                and dev_id not in self.adb_hold and dev_id in self.online):
            self._adb_diff[dev_id] = self._adb_diff.get(dev_id, 0) + 1
            if self._adb_diff[dev_id] >= 2:
                self._adb_diff.pop(dev_id, None)
                dev = self.devices.get(dev_id) or {}
                if dev.get("adb_wanted", False) != listening:
                    dev["adb_wanted"] = listening
                    self._save()
                    _LOGGER.info("adb an %s von außen %s – als Sollwert übernommen", dev_id, "eingeschaltet" if listening else "ausgeschaltet")
            else:
                st["listening"] = prev
        else:
            self._adb_diff.pop(dev_id, None)
        if st != before:
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if listening and not self._has_mac(dev_id):
            self.hass.async_create_task(self.async_learn_mac(dev_id, via_adb=True))
        self.adb_reconcile(dev_id)

    @callback
    def adb_reconcile(self, dev_id: str) -> None:
        """adb auf den Sollwert bringen (Standard: aus); nicht während einer Installation, höchstens alle 60 s."""
        st = self.adb.get(dev_id) or {}
        if not st.get("via") or st.get("listening") is None or dev_id in self.adb_hold or dev_id not in self.online:
            return
        want = bool((self.devices.get(dev_id) or {}).get("adb_wanted", False))
        if st.get("listening") == want:
            return
        now = time.monotonic()
        if now - self._adb_sent.get(dev_id, -1e9) < 60:
            return
        self._adb_sent[dev_id] = now
        self.hass.async_create_task(self.async_apply_adb(dev_id, want))

    async def async_apply_adb(self, dev_id: str, enabled: bool) -> bool:
        """adb schalten über die App (Auftrag set_adb, ab App 1.54)."""
        ok = False
        if self.adb_via(dev_id) == "app":
            try:
                res = await self.async_request(dev_id, {"type": "set_adb", "enabled": enabled}, timeout=10)
                ok = bool(res.get("ok"))
            except (LookupError, TimeoutError):
                ok = False
        # Zustand kurz danach neu prüfen (Neustart von adbd dauert einige Sekunden)
        from homeassistant.helpers.event import async_call_later

        @callback
        def _later(_now: Any) -> None:
            self.hass.async_create_task(self.async_adb_refresh(dev_id))

        async_call_later(self.hass, 15, _later)
        return ok

    async def async_set_adb_wanted(self, dev_id: str, on: bool) -> None:
        """Schalter „adb“: Sollwert merken und sofort anwenden."""
        await self.async_load()
        if dev_id not in self.devices:
            raise DeviceError("device_unknown", "Unknown display")
        self.devices[dev_id]["adb_wanted"] = on
        self._save()
        if dev_id not in self.online:
            raise DeviceError("device_offline", "Display is not connected")
        self._adb_sent[dev_id] = time.monotonic()
        if dev_id not in self.adb_hold and not await self.async_apply_adb(dev_id, on):
            raise DeviceError("adb_switch_failed", "Display did not switch adb")
        # ab 0.34.1: Schalter zeigt sofort den neuen Stand; die Nachprüfung nach 15 s korrigiert, falls nötig
        self.adb.setdefault(dev_id, {})["listening"] = on
        self._adb_diff.pop(dev_id, None)
        async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_update_state(self, dev_id: str, user_id: str | None, **state: Any) -> None:
        """Zustandsmeldung eines verbundenen Displays übernehmen (nur vom angemeldeten Benutzer des Displays)."""
        await self.async_load()
        dev = self.devices.get(dev_id)
        if dev is None or dev_id not in self.online:
            raise DeviceError("device_unknown", "Unknown display")
        if dev.get("user_id") and user_id != dev.get("user_id"):
            raise DeviceError("device_unknown", "Unknown display")
        changed = False
        stats = state.pop("stats", None)
        screen = state.pop("screen", None)
        hw = state.pop("hw", None)
        adb = state.pop("adb", None)
        btp = state.pop("bt_proxy", None)
        if isinstance(btp, dict):
            self.bt_proxy[dev_id] = btp
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if isinstance(hw, dict):
            self.hw[dev_id] = {**(self.hw.get(dev_id) or {}), **hw}
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        if isinstance(adb, dict):
            # App meldet die Einstellung adb_enabled und ob sie schalten darf; Port prüft die Integration selbst
            st = self.adb.setdefault(dev_id, {})
            st.update(enabled=bool(adb.get("enabled")), control=bool(adb.get("control")))
            self.hass.async_create_task(self.async_adb_refresh(dev_id))
        if stats is not None or screen is not None:
            if stats is not None:
                self.stats[dev_id] = stats
            if screen is not None:
                self.screen[dev_id] = screen
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)
        for key, value in state.items():
            if value is not None and dev.get(key) != value:
                dev[key] = value
                changed = True
        if changed:
            self._save()
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    def disconnected(self, dev_id: str, send: Callable[[dict[str, Any]], None]) -> None:
        if self.online.get(dev_id) is send:
            self.online.pop(dev_id)
            self.stats.pop(dev_id, None)
            self.screen.pop(dev_id, None)
            self.hw.pop(dev_id, None)
            self.adb.pop(dev_id, None)
            if dev_id in self.devices:
                self.devices[dev_id]["last_seen"] = dt_util.utcnow().isoformat()
                self._save()
            async_dispatcher_send(self.hass, SIGNAL_DEVICE_UPDATE, dev_id)

    async def async_request(self, dev_id: str, payload: dict[str, Any], timeout: float = PREVIEW_TIMEOUT) -> dict[str, Any]:
        """Auftrag an ein verbundenes Gerät schicken und auf das Ergebnis warten."""
        send = self.online.get(dev_id)
        if send is None:
            raise DeviceError("device_offline", "Display is not connected")
        req_id = uuid.uuid4().hex
        fut: asyncio.Future = self.hass.loop.create_future()
        self._pending[req_id] = fut
        try:
            send({**payload, "request_id": req_id})
            return await asyncio.wait_for(fut, timeout)
        finally:
            self._pending.pop(req_id, None)

    def result(self, req_id: str, data: dict[str, Any]) -> bool:
        fut = self._pending.get(req_id)
        if fut is None or fut.done():
            return False
        fut.set_result(data)
        return True


def valid_mac(text: str | None) -> str | None:
    """MAC aus Text (aa:bb:…), ohne Platzhalter von Android (02:00:00:00:00:00) und Nullen."""
    m = re.search(r"\b([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})\b", text or "")
    if not m:
        return None
    mac = m.group(1).lower()
    return None if mac in ("02:00:00:00:00:00", "00:00:00:00:00:00") else mac


def arp_mac(host: str) -> str | None:
    """MAC zu einer IP aus der ARP-Tabelle des HA-Hosts (/proc/net/arp; HA OS: Host-Netz)."""
    try:
        with open("/proc/net/arp", encoding="ascii") as f:
            for line in f.read().splitlines()[1:]:
                parts = line.split()
                if len(parts) >= 4 and parts[0] == host and parts[2] != "0x0":
                    return valid_mac(parts[3])
    except OSError:
        return None
    return None


def get_hub(hass: HomeAssistant) -> DeviceHub:
    if DATA_DEVICES not in hass.data:
        hass.data[DATA_DEVICES] = DeviceHub(hass)
    return hass.data[DATA_DEVICES]
