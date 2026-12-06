"""Seitenleiste „HA Panel“ (ab 0.45.0, HP-084): Konfiguration je Display, die keine eigene Entität braucht.

Bereiche: Funktionen (HP-086, abwählen), Thermostat (HP-083, Sensor, Relais, Voreinstellungen, Zeitplan),
Sprachassistent (HP-085, ab 0.46.0: Aktivwort, Empfindlichkeit, Ton). Dazu „hapanel/device/voice“: Mikrofon vom Display.
Das Panel (frontend/hapanel-panel.js) spricht über diese WebSocket-Befehle (nur Admins). Dazu „hapanel/device/thermostat“:
Änderungen am Display (Zeitplan, Voreinstellungen), auch nachgereicht nach einer Zeit ohne HA.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.core import HomeAssistant, callback

from . import assist_satellite, cards, daynight, gestures, layout, luxe, saver, thermostat
from .const import DOMAIN, STATIC_URL
from .devices import DeviceError, display_name, get_hub

PANEL_URL = "hapanel"
_VERSION = json.loads((Path(__file__).parent / "manifest.json").read_text(encoding="utf-8")).get("version")
PANEL_JS = "hapanel-panel.js"


@callback
def async_register(hass: HomeAssistant) -> None:
    for handler in (ws_config_list, ws_config_features, ws_config_thermostat, ws_device_thermostat, ws_device_update,
                    ws_config_voice, ws_config_luxe, ws_config_saver, ws_config_badges, ws_device_voice, ws_device_dictate, ws_config_away, ws_config_on_device, ws_config_auto_mode,
                    ws_config_setting, ws_device_app, ws_config_order, ws_config_card, ws_config_gestures, ws_config_keys, ws_device_gestures,
                    ws_config_pixabay, ws_device_weather_photos, ws_device_motif_photos, ws_config_saver_next, ws_device_photo_ban):
        websocket_api.async_register_command(hass, handler)
    if getattr(hass, "http", None) is not None:
        from .pixabay import PixabayImageView

        hass.http.register_view(PixabayImageView())


def _hash() -> str:
    # Panel, Übersetzungsmodul und eine Datei je Sprache (frontend/i18n/*.json) bestimmen die Version im Abruf-URL
    frontend_dir = Path(__file__).parent / "frontend"
    files = [frontend_dir / PANEL_JS, frontend_dir / "hapanel-i18n.js", frontend_dir / "hapanel-luxe.js", *sorted((frontend_dir / "i18n").glob("*.json"))]
    return hashlib.sha1(b"".join(f.read_bytes() for f in files)).hexdigest()[:10]


async def async_register_panel(hass: HomeAssistant) -> None:
    """Seitenleisteneintrag (nur Admins); das Skript liegt unter STATIC_URL (icons.py registriert den Pfad)."""
    if PANEL_URL in hass.data.get(frontend.DATA_PANELS, {}):
        return
    version = await hass.async_add_executor_job(_hash)
    await panel_custom.async_register_panel(
        hass, webcomponent_name="hapanel-panel", frontend_url_path=PANEL_URL, sidebar_title="HA Panel",
        sidebar_icon="mdi:tablet-dashboard", module_url=f"{STATIC_URL}/{PANEL_JS}?v={version}", require_admin=True,
        embed_iframe=False,
    )


@callback
def async_unregister_panel(hass: HomeAssistant) -> None:
    frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)


def _display(hass: HomeAssistant, hub, dev_id: str) -> dict[str, Any]:
    from .display_config import features

    dev = hub.devices.get(dev_id) or {}
    hw = dev.get("hardware") if isinstance(dev.get("hardware"), dict) else {}
    return {
        "id": dev_id,
        "name": display_name(hass, dev_id, dev),
        "area": _area(hass, dev_id),
        "model": dev.get("model"),
        "online": dev_id in hub.online,
        "app_version": dev.get("app_version"),
        "relays": int(hw.get("relays") or 0),
        "features": features(hub, dev_id),
        "off": list(dev.get("off") or []),
        "thermostat": thermostat.config(dev),
        "thermo_state": (hub.hw.get(dev_id) or {}).get("thermo"),
        # ab 0.48.0: Hinweise der Sensor-Überwachung {ble_missing|sensor_area: Platzhalter}
        "thermo_problems": hub.thermo_watch.problems(dev_id) if getattr(hub, "thermo_watch", None) else {},
        "voice": assist_satellite.config(dev),
        # ab 0.55.0 (HP-043): Bildschirmschoner
        "saver": saver.config(dev),
        "luxe": luxe.config(dev),
        "luxe_supported": luxe.supported(dev),
        "luxe_scene_supported": luxe.scene_supported(dev),
        "luxe_scene_controls_supported": luxe.scene_controls_supported(dev),
        "luxe_scene_buttons_supported": luxe.scene_buttons_supported(dev),
        "gestures": gestures.config(dev),
        # ab 1.3.0: Tastenbelegung und vorhandene Tasten
        "keys": gestures.keys_config(dev),
        "key_sources": gestures.sources(dev),
        # ab 0.59.0: Dynamic Badges (Live-Aktivitäten als Badges)
        "badges": _badges(hass, dev_id),
        "wake_words": assist_satellite.WAKE_WORDS,
        # ab 0.51.0 (HP-091): Entitäten des Displays für die Bereiche Anzeige, Bildschirm, Wartung, Diagnose
        "entities": layout.entities(hass, dev_id),
        # ab 0.51.1: Einstellungen nur der Seitenleiste (ohne Entität) mit Wert und Rahmen
        "settings": layout.describe(hass, hub, dev_id),
        "target": dev.get("target"),
        "panel_only": list(layout.PANEL_ONLY),
        "on_device": layout.on_device(dev),
        "mode": dev.get("mode"),
        # ab 0.51.0 (HP-042): Quelle für Hell/Dunkel „Automatisch“
        "auto_mode": daynight.config(dev),
        # ab 0.53.0 (HP-088): laufende App (hapanel|stargate) und ob es das Display in der Shelly-Integration gibt
        "app": dev.get("app") or "hapanel",
        "shelly": _shelly_title(hass, dev),
        # ab 0.53.4: Gerät in HA zum Verlinken (HA Panel oder im Stargate-Betrieb das Shelly-Gerät)
        "ha_device": _ha_device(hass, dev_id, dev),
    }


def _badges(hass: HomeAssistant, dev_id: str) -> dict[str, Any]:
    from .notifications import badge_config, get_notifier  # noqa: PLC0415

    try:
        return get_notifier(hass).badge_settings(dev_id)
    except (KeyError, LookupError):
        return badge_config(None)


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/badges", vol.Required("device_id"): str,
                                  vol.Required("changes"): dict})
@callback
def ws_config_badges(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.59.0: Dynamic Badges je Display (an/aus, Leiste anlegen, alle Seiten/Startseite, Einsortierung)."""
    from .notifications import get_notifier  # noqa: PLC0415

    hub = get_hub(hass)
    if msg["device_id"] not in hub.devices:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    get_notifier(hass).set_badges(msg["device_id"], msg["changes"])
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


def _ha_device(hass: HomeAssistant, dev_id: str, dev: dict[str, Any]) -> str | None:
    from homeassistant.helpers import device_registry as dr

    from . import migrate

    if (dev.get("app") or "hapanel") == "stargate":
        pair = migrate.shelly_counterpart(hass, dev.get("network") or {})
        if pair:
            return pair[1].id
    device = dr.async_get(hass).async_get_device(identifiers={(DOMAIN, dev_id)})
    return device.id if device else None


def _shelly_title(hass: HomeAssistant, dev: dict[str, Any]) -> str | None:
    from . import migrate

    pair = migrate.shelly_counterpart(hass, dev.get("network") or {})
    return pair[0].title if pair else None


def _area(hass: HomeAssistant, dev_id: str) -> str | None:
    """Bereich (Raum) des Displays laut Geräteregister (ab 0.46.1: Reiter der Seitenleiste)."""
    from homeassistant.helpers import area_registry as ar, device_registry as dr

    device = dr.async_get(hass).async_get_device(identifiers={(DOMAIN, dev_id)})
    if device is None or not device.area_id:
        return None
    area = ar.async_get(hass).async_get_area(device.area_id)
    return area.name if area else None


def _ordered(hub) -> list[str]:
    ids = list(hub.devices)
    return sorted(ids, key=lambda d: (hub.devices[d].get("order", len(ids) + ids.index(d)), ids.index(d)))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/order", vol.Required("device_ids"): [str]})
@websocket_api.async_response
async def ws_config_order(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Ab 0.53.8: Reihenfolge der Display-Reiter in der Seitenleiste (Ziehen der Reiter) speichern."""
    hub = get_hub(hass)
    await hub.async_load()
    ids = [d for d in msg["device_ids"] if d in hub.devices]
    ids += [d for d in _ordered(hub) if d not in ids]
    for i, d in enumerate(ids):
        hub.devices[d]["order"] = i
    hub._save()
    connection.send_result(msg["id"], {"device_ids": ids})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/list"})
@websocket_api.async_response
async def ws_config_list(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    hub = get_hub(hass)
    await hub.async_load()
    helpers = sorted(hass.states.async_entity_ids("schedule"))
    connection.send_result(msg["id"], {
        # ab 0.53.8: Reihenfolge der Reiter wie in der Seitenleiste festgelegt (Feld „order“), neue Displays hinten
        "displays": [_display(hass, hub, d) for d in _ordered(hub)],
        "sensors": thermostat.candidates(hass),
        "helpers": [{"entity_id": h, "name": (hass.states.get(h).attributes.get("friendly_name") or h)} for h in helpers],
        # ab 0.53.5: Version der Integration (Badge in der Seitenleiste)
        "version": _VERSION,
    })


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/features", vol.Required("device_id"): str,
                                  vol.Required("off"): [str]})
@websocket_api.async_response
async def ws_config_features(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    hub = get_hub(hass)
    try:
        await hub.async_set_off(msg["device_id"], msg["off"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/thermostat", vol.Required("device_id"): str,
                                  vol.Required("changes"): dict})
@websocket_api.async_response
async def ws_config_thermostat(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    hub = get_hub(hass)
    try:
        await hub.async_set_thermostat_config(msg["device_id"], msg["changes"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/thermostat", vol.Required("device_id"): str,
                                  vol.Optional("schedule"): dict, vol.Optional("presets"): dict,
                                  vol.Optional("default"): str, vol.Optional("enabled"): bool})
@websocket_api.async_response
async def ws_device_thermostat(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Thermostat-Einstellungen vom Display (App ab 1.93). Zeitplan nur, wenn er in der Integration liegt."""
    hub = get_hub(hass)
    await hub.async_load()
    dev = hub.devices.get(msg["device_id"])
    user_id = connection.user.id if connection.user else None
    if dev is None or msg["device_id"] not in hub.online or (dev.get("user_id") and dev.get("user_id") != user_id):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    changes = {k: msg[k] for k in ("presets", "default", "enabled") if k in msg}
    if "schedule" in msg and thermostat.config(dev)["schedule_source"] == "own":
        changes["schedule"] = msg["schedule"]
    try:
        await hub.async_set_thermostat_config(msg["device_id"], changes)
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"])


def _own_display(hass: HomeAssistant, connection, dev_id: str) -> dict[str, Any] | None:
    hub = get_hub(hass)
    dev = hub.devices.get(dev_id)
    user_id = connection.user.id if connection.user else None
    if dev is None or dev_id not in hub.online or (dev.get("user_id") and dev.get("user_id") != user_id):
        return None
    return dev


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/update", vol.Required("device_id"): str,
                                  vol.Optional("install", default=False): bool})
@websocket_api.async_response
async def ws_device_update(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Update-Karte der Einstellungsseite (App ab 1.93, HP-077): bereitgestellte Version, Änderungen, Installation
    über den Update-Eintrag (wie „Installieren“ in HA; die App wird dabei ersetzt und startet neu)."""
    from homeassistant.helpers import entity_registry as er

    from . import dist, installer

    await get_hub(hass).async_load()
    dev = _own_display(hass, connection, msg["device_id"])
    if dev is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    # ab 0.57.0: Version nach Update-Kanal des Displays (Beta nur, wenn neuer als stabil)
    info, channel = dist.pick(await installer.async_apk_info(hass),
                              await installer.async_apk_info(hass, dist.channel_names("beta")[1]), dev.get("update_channel"))
    info = info or {}
    entity_id = er.async_get(hass).async_get_entity_id("update", DOMAIN, f"{msg['device_id']}_app_update")
    st = hass.states.get(entity_id) if entity_id else None
    result = {"installed": dev.get("app_version"), "latest": info.get("version"), "summary": info.get("summary"),
              "notes": info.get("notes"), "entity_id": entity_id, "channel": channel,
              "in_progress": bool(st and st.attributes.get("in_progress")), "last_install": dev.get("last_install")}
    if msg["install"]:
        if not entity_id or not info.get("version") or info.get("version") == dev.get("app_version"):
            connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "No update available")
            return
        hass.async_create_task(hass.services.async_call("update", "install", {"entity_id": entity_id}, blocking=False))
        result["started"] = True
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/voice", vol.Required("device_id"): str,
                                  vol.Required("changes"): dict})
@websocket_api.async_response
async def ws_config_voice(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    hub = get_hub(hass)
    try:
        await hub.async_set_voice_config(msg["device_id"], msg["changes"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/saver", vol.Required("device_id"): str,
                                  vol.Required("changes"): dict})
@websocket_api.async_response
async def ws_config_saver(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    hub = get_hub(hass)
    try:
        await hub.async_set_saver_config(msg["device_id"], msg["changes"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/voice", vol.Required("device_id"): str,
                                  vol.Required("op"): vol.In(["start", "audio", "end", "stop", "done"]),
                                  vol.Optional("session"): str, vol.Optional("data"): str,
                                  vol.Optional("wake_word"): str})
@callback
def ws_device_voice(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Sprachassistent vom Display (App ab 1.94): start (Aktivwort erkannt), audio (PCM 16 kHz, base64), end, stop,
    done (Ansage fertig)."""
    from homeassistant.helpers.dispatcher import async_dispatcher_send

    if _own_display(hass, connection, msg["device_id"]) is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    async_dispatcher_send(hass, assist_satellite.SIGNAL_VOICE, msg["device_id"], msg["op"], msg)
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/gestures", vol.Required("device_id"): str,
                                  vol.Required("gestures"): list})
@websocket_api.async_response
async def ws_config_gestures(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0 (HP-108): Gesten und Kombinationen eines Displays ersetzen (Gesten-Builder der Konfigseite)."""
    hub = get_hub(hass)
    try:
        await hub.async_set_gestures(msg["device_id"], msg["gestures"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/keys", vol.Required("device_id"): str,
                                  vol.Required("keys"): list})
@websocket_api.async_response
async def ws_config_keys(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 1.3.0: Tastenbelegung eines Displays ersetzen."""
    hub = get_hub(hass)
    try:
        await hub.async_set_keys(msg["device_id"], msg["keys"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/gestures", vol.Required("device_id"): str,
                                  vol.Required("gestures"): list})
@websocket_api.async_response
async def ws_device_gestures(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0 (HP-108): in der App geänderte Kombinationen übernehmen (ohne Rücksendung)."""
    if _own_display(hass, connection, msg["device_id"]) is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    try:
        await get_hub(hass).async_set_gestures(msg["device_id"], msg["gestures"], from_display=True)
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/pixabay", vol.Optional("key"): str})
@websocket_api.async_response
async def ws_config_pixabay(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0b4: Pixabay-Schlüssel prüfen und speichern (leer = entfernen); ohne key nur Status."""
    from . import pixabay

    if "key" in msg:
        try:
            await pixabay.async_set_key(hass, msg["key"])
        except pixabay.PixabayError as err:
            connection.send_error(msg["id"], "pixabay", str(err))
            return
    connection.send_result(msg["id"], {"set": bool(pixabay.api_key(hass))})


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/weather_photos", vol.Required("device_id"): str,
                                  vol.Required("condition"): str, vol.Optional("phase", default="day"): str,
                                  vol.Optional("orientation", default="landscape"): str, vol.Optional("motif"): str,
                                  vol.Optional("motifs"): [str]})
@websocket_api.async_response
async def ws_device_weather_photos(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0b4: Wetterfotos von Pixabay für den Schoner (url = eigene Auslieferung, by, link)."""
    from . import pixabay

    dev = _own_display(hass, connection, msg["device_id"])
    if dev is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    # ab 0.63.0b3: mehrere Motive (Treffer gemischt)
    motifs = msg.get("motifs") or ([msg["motif"]] if msg.get("motif") else None) or list((dev.get("saver") or {}).get("photo_motifs") or ["landscape"])
    try:
        photos = []
        for motif in motifs[:4]:
            photos += await pixabay.async_search(hass, msg["condition"], msg["phase"], msg["orientation"], motif=motif)
    except pixabay.PixabayError as err:
        connection.send_error(msg["id"], "pixabay", str(err))
        return
    connection.send_result(msg["id"], {"photos": photos})


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/motif_photos", vol.Required("device_id"): str,
                                  vol.Optional("topic"): str, vol.Optional("topics"): [str], vol.Optional("phase"): str,
                                  vol.Optional("orientation", default="landscape"): str})
@websocket_api.async_response
async def ws_device_motif_photos(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.63.0: Pixabay-Fotos nach Thema für den Schoner (Quelle „Motiv“)."""
    from . import pixabay

    dev = _own_display(hass, connection, msg["device_id"])
    if dev is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    # ab 0.63.0b2: mehrere Themen (Treffer gemischt), optional passend zur Tageszeit
    topics = msg.get("topics") or ([msg["topic"]] if msg.get("topic") else None) or list((dev.get("saver") or {}).get("motif_topics") or ["nature"])
    try:
        photos = []
        for topic in topics[:8]:
            photos += await pixabay.async_search_topic(hass, topic, msg["orientation"], msg.get("phase"))
    except pixabay.PixabayError as err:
        connection.send_error(msg["id"], "pixabay", str(err))
        return
    connection.send_result(msg["id"], {"photos": photos})


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/dictate", vol.Required("device_id"): str,
                                  vol.Required("op"): vol.In(["start", "audio", "end", "stop"]),
                                  vol.Required("session"): str, vol.Optional("data"): str})
@callback
def ws_device_dictate(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0 (HP-106): Spracheingabe für Textfelder – start, audio (PCM 16 kHz, base64), end, stop.
    Ergebnis kommt als „dictate_event“ (text, listening_end, error) über die Display-Verbindung."""
    from . import dictate

    if _own_display(hass, connection, msg["device_id"]) is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    hub = get_hub(hass)
    dev_id = msg["device_id"]

    def send(payload: dict[str, Any]) -> None:
        if fn := hub.online.get(dev_id):
            fn(payload)

    d = dictate.get(hass, dev_id, send)
    op = msg["op"]
    if op == "start":
        d.start(msg["session"], connection.user.id if connection.user else None)
    elif op == "audio":
        d.audio(msg["session"], msg.get("data"))
    elif op == "end" and msg["session"] == d.session:
        d.end()
    elif op == "stop" and msg["session"] == d.session:
        d.stop()
    connection.send_result(msg["id"])


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/away", vol.Required("away"): bool,
                                  vol.Optional("device_ids"): [str]})
@websocket_api.async_response
async def ws_config_away(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.47.0: Abwesend für alle (oder die genannten) Displays mit Thermostat setzen bzw. aufheben (zurück auf Zeitplan).
    Ergebnis: {done: [dev_id], failed: {dev_id: Grund}}; getrennte Displays landen in failed."""
    hub = get_hub(hass)
    await hub.async_load()
    ids = msg.get("device_ids") or [d for d, dev in hub.devices.items() if thermostat.config(dev)["enabled"]]
    done, failed = [], {}
    for dev_id in ids:
        try:
            await hub.async_set_thermostat(dev_id, preset=thermostat.AWAY if msg["away"] else "schedule")
            done.append(dev_id)
        except (DeviceError, TimeoutError) as err:
            failed[dev_id] = str(err) or "timeout"
    connection.send_result(msg["id"], {"done": done, "failed": failed})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/on_device", vol.Required("device_id"): str,
                                  vol.Required("key"): vol.In(layout.PANEL_ONLY), vol.Required("show"): bool})
@websocket_api.async_response
async def ws_config_on_device(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.51.0 (HP-091): Einstellung der Seitenleiste auch im Gerät zeigen (bzw. dort wieder ausblenden)."""
    hub = get_hub(hass)
    await hub.async_load()
    if msg["device_id"] not in hub.devices:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    layout.set_shown(hass, hub, msg["device_id"], msg["key"], msg["show"])
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/auto_mode", vol.Required("device_id"): str,
                                  vol.Required("changes"): dict})
@websocket_api.async_response
async def ws_config_auto_mode(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.51.0 (HP-042): Quelle für Hell/Dunkel „Automatisch“ (switch | sun | times, dark/light HH:MM)."""
    hub = get_hub(hass)
    try:
        await hub.async_set_auto_mode(msg["device_id"], msg["changes"])
    except DeviceError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/setting", vol.Required("device_id"): str,
                                  vol.Required("key"): vol.In(layout.PANEL_ONLY + layout.EXTRA), vol.Optional("value"): vol.Any(bool, int, float, str)})
@websocket_api.async_response
async def ws_config_setting(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.51.1 (HP-091): Einstellung der Seitenleiste setzen bzw. Taste auslösen (ohne eigene Entität)."""
    from homeassistant.exceptions import HomeAssistantError

    hub = get_hub(hass)
    await hub.async_load()
    if msg["device_id"] not in hub.devices:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    try:
        await layout.async_set(hass, hub, msg["device_id"], msg["key"], msg.get("value"))
    except (HomeAssistantError, LookupError, TimeoutError, ValueError) as err:
        connection.send_error(msg["id"], "failed", str(err) or type(err).__name__)
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/card", vol.Required("device_id"): str,
                                  vol.Required("card"): vol.In(list(cards.CARDS)), vol.Required("action"): vol.In(["reset", "copy"]),
                                  vol.Optional("targets", default=[]): [str]})
@websocket_api.async_response
async def ws_config_card(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0: Kartenmenü – Karte auf Standard zurücksetzen bzw. auf andere Displays übernehmen."""
    hub = get_hub(hass)
    await hub.async_load()
    if msg["device_id"] not in hub.devices:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    try:
        if msg["action"] == "reset":
            skipped = {msg["device_id"]: await cards.async_reset(hass, hub, msg["device_id"], msg["card"])}
        else:
            skipped = await cards.async_copy(hass, hub, msg["device_id"], msg["card"], msg["targets"])
    except (DeviceError, TypeError, ValueError) as err:
        connection.send_error(msg["id"], "failed", str(err) or type(err).__name__)
        return
    connection.send_result(msg["id"], {**_display(hass, hub, msg["device_id"]), "skipped": {k: v for k, v in skipped.items() if v}})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/app", vol.Required("device_id"): str,
                                  vol.Required("action"): vol.In(["stargate", "hapanel", "uninstall", "factory_reset"])})
@websocket_api.async_response
async def ws_device_app(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Ab 0.53.0 (HP-088 Teil B): zu Shelly Stargate/HA Panel umschalten, HA Panel deinstallieren, Werkseinstellung."""
    from . import switchover

    hub = get_hub(hass)
    await hub.async_load()
    dev_id = msg["device_id"]
    if dev_id not in hub.devices:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    run = {"stargate": switchover.async_to_stargate, "hapanel": switchover.async_to_hapanel,
           "uninstall": switchover.async_uninstall, "factory_reset": switchover.async_factory_reset}[msg["action"]]
    try:
        await run(hass, dev_id)
    except Exception as err:  # noqa: BLE001 – Fehler in der Seitenleiste zeigen
        connection.send_error(msg["id"], websocket_api.ERR_UNKNOWN_ERROR, str(err) or type(err).__name__)
        return
    if dev_id not in hub.devices:
        connection.send_result(msg["id"], {"id": dev_id, "removed": True})
        return
    connection.send_result(msg["id"], _display(hass, hub, dev_id))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/saver_next", vol.Required("device_id"): str,
                                  vol.Optional("ban", default=False): bool, vol.Optional("weather"): str,
                                  vol.Optional("phase"): vol.In(["", "dawn", "day", "dusk", "night", "twilight_am", "sunrise", "sunset", "twilight_pm"])})
@callback
def ws_config_saver_next(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0b9: Schoner auf dem Display zum nächsten Bild; ban = aktuelles Pixabay-Bild nie wieder zeigen."""
    send = get_hub(hass).online.get(msg["device_id"])
    if send is None:
        connection.send_error(msg["id"], "offline", "Display not connected")
        return
    if "phase" in msg:
        # ab 1.1.0b3: Tageszeit testen (App ab 2.32b3), leer = echter Sonnenstand
        send({"type": "saver_test", "phase": msg["phase"]})
    elif "weather" in msg:
        # ab 0.63.0b7: Wetterzustand testen (App ab 2.30b6), leer = echtes Wetter
        send({"type": "saver_test", "weather": msg["weather"]})
    else:
        send({"type": "saver_next", "ban": msg["ban"]})
    connection.send_result(msg["id"], {"sent": True})


@websocket_api.websocket_command({vol.Required("type"): "hapanel/device/photo_ban", vol.Required("device_id"): str,
                                  vol.Required("url"): str})
@websocket_api.async_response
async def ws_device_photo_ban(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """ab 0.61.0b9: Display meldet das gerade gezeigte Bild als unpassend (nur Pixabay-Bilder)."""
    from . import pixabay

    if _own_display(hass, connection, msg["device_id"]) is None:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Unknown display")
        return
    connection.send_result(msg["id"], {"banned": await pixabay.async_ban(hass, msg["url"])})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hapanel/config/luxe", vol.Required("device_id"): str,
                                  vol.Required("config"): dict})
@websocket_api.async_response
async def ws_config_luxe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Store and deliver a validated native presentation without changing the dashboard."""
    hub = get_hub(hass)
    try:
        await hub.async_set_luxe_config(msg["device_id"], msg["config"])
    except LookupError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    except (TypeError, ValueError) as err:
        connection.send_error(msg["id"], websocket_api.ERR_INVALID_FORMAT, str(err))
        return
    connection.send_result(msg["id"], _display(hass, hub, msg["device_id"]))
