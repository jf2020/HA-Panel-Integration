"""Versioned native Luxe presentation metadata; no dashboard or entity state mutation."""

from __future__ import annotations

import re
import math
from copy import deepcopy
from typing import Any
from urllib.parse import urlsplit

DEFAULTS = {"version": 1, "mode": "classic", "dashboard": "", "rooms": {}}
ENTITY = re.compile(r"[a-z_][a-z0-9_]*\.[a-z0-9_]+\Z")
ROOM_KEYS = {"image", "image_on", "image_night", "light", "shortcuts", "tiles", "scene"}
TILE_KEYS = {"entity", "name", "icon", "image", "image_on", "brightness"}


def _text(value: Any, limit: int = 2048) -> str:
    if not isinstance(value, str) or len(value) > limit or any(ord(c) < 32 or 127 <= ord(c) <= 159 for c in value):
        raise ValueError("Invalid Luxe text")
    return value.strip()


def _image(value: Any) -> str:
    text = _text(value)
    url = urlsplit(text)
    if not text:
        return text
    if "\\" in text or text.startswith("//") or url.username or url.password:
        raise ValueError("Invalid image URL")
    if text.startswith("/") and not url.netloc:
        return text
    if url.scheme in ("http", "https") and url.hostname:
        _ = url.port  # Validate a numeric, in-range port before the Android parser receives it.
        return text
    raise ValueError("Images must use a /local/ path or HTTP(S) URL")


def _entity(value: Any) -> str:
    text = _text(value, 255)
    if not ENTITY.fullmatch(text):
        raise ValueError("Invalid entity ID")
    return text


def _scene(value: Any) -> dict[str, Any]:
    phases = {"morning", "noon", "evening", "night"}
    if not isinstance(value, dict) or set(value) - {"images", "overlays", "layout", "aspect_ratio", "hotspots", "buttons"}:
        raise ValueError("Invalid scene options")
    if value.get("layout", "fit") not in ("fit", "panorama", "sidebar"):
        raise ValueError("Invalid scene layout")
    ratio = value.get("aspect_ratio", 16 / 9)
    if type(ratio) not in (int, float) or not math.isfinite(ratio) or not 0.5 <= ratio <= 3:
        raise ValueError("Invalid scene aspect ratio")
    images = value.get("images")
    if not isinstance(images, dict) or set(images) != phases:
        raise ValueError("Four scene backgrounds are required")
    for phase, image in images.items():
        images[phase] = _image(image)
        if not images[phase]:
            raise ValueError("Scene backgrounds cannot be empty")
    layers = value.get("overlays", [])
    if not isinstance(layers, list) or len(layers) > 12:
        raise ValueError("Use up to 12 light layers")
    for layer in layers:
        if not isinstance(layer, dict) or set(layer) - {"entity", "image", "x", "y", "width", "height", "brightness"}:
            raise ValueError("Invalid overlay options")
        layer["entity"] = _entity(layer.get("entity"))
        layer["image"] = _image(layer.get("image"))
        if not layer["image"]:
            raise ValueError("Overlay image cannot be empty")
        if "brightness" in layer and type(layer["brightness"]) is not bool:
            raise ValueError("Invalid overlay brightness")
        bounds = [layer.get(k, default) for k, default in (("x", 0), ("y", 0), ("width", 1), ("height", 1))]
        if any(type(x) not in (int, float) or not math.isfinite(x) for x in bounds):
            raise ValueError("Invalid overlay bounds")
        x, y, width, height = bounds
        if x < 0 or y < 0 or width <= 0 or height <= 0 or x + width > 1.000001 or y + height > 1.000001:
            raise ValueError("Overlay outside scene")
    buttons = value.get("buttons", [])
    if not isinstance(buttons, list) or len(buttons) > 4:
        raise ValueError("Use up to four scene buttons")
    seen_buttons = set()
    for button in buttons:
        if not isinstance(button, dict) or set(button) - {"entity", "name", "icon"}:
            raise ValueError("Invalid scene button options")
        entity = _entity(button.get("entity"))
        if entity.split(".")[0] not in ("scene", "script", "input_boolean") or entity in seen_buttons:
            raise ValueError("Invalid or duplicate scene button")
        seen_buttons.add(entity)
        button["entity"] = entity
        for key in ("name", "icon"):
            if key in button:
                button[key] = _text(button[key], 120)
    spots = value.get("hotspots", [])
    if not isinstance(spots, list) or len(spots) > 12:
        raise ValueError("Use up to 12 scene controls")
    seen = set()
    for spot in spots:
        if not isinstance(spot, dict) or set(spot) - {"entity", "x", "y", "name", "icon"}:
            raise ValueError("Invalid scene control options")
        entity = _entity(spot.get("entity"))
        if entity.split(".")[0] not in ("light", "switch", "input_boolean") or entity in seen:
            raise ValueError("Invalid or duplicate scene control")
        seen.add(entity)
        spot["entity"] = entity
        for key in ("x", "y"):
            coordinate = spot.get(key)
            if type(coordinate) not in (int, float) or not math.isfinite(coordinate) or not 0 <= coordinate <= 1:
                raise ValueError("Scene control outside image")
        for key in ("name", "icon"):
            if key in spot:
                spot[key] = _text(spot[key], 120)
    return value


def normalize(value: Any) -> dict[str, Any]:
    """Reject invalid configs before persisting; bound the number of native views/images."""
    if not isinstance(value, dict) or set(value) - DEFAULTS.keys():
        raise ValueError("Invalid Luxe configuration keys")
    cfg = {**deepcopy(DEFAULTS), **deepcopy(value)}
    if type(cfg["version"]) is not int or cfg["version"] != 1 or cfg["mode"] not in ("classic", "luxe"):
        raise ValueError("Unsupported Luxe configuration version or mode")
    dashboard = _text(cfg["dashboard"], 100)
    if "/" in dashboard:
        raise ValueError("Use a dashboard path without a leading slash")
    cfg["dashboard"] = dashboard
    rooms = cfg["rooms"]
    if not isinstance(rooms, dict) or len(rooms) > 24:
        raise ValueError("Luxe supports up to 24 rooms")
    for path, room in rooms.items():
        if not _text(path, 100) or "/" in path or not isinstance(room, dict) or set(room) - ROOM_KEYS:
            raise ValueError("Invalid room path or options")
        for key in ("image", "image_on", "image_night"):
            if key in room:
                room[key] = _image(room[key])
        if "scene" in room:
            room["scene"] = _scene(room["scene"])
        if "light" in room and room["light"] != "":
            room["light"] = _entity(room["light"])
        shortcuts = room.get("shortcuts", [])
        if not isinstance(shortcuts, list) or len(shortcuts) > 4:
            raise ValueError("Use up to four shortcuts per room")
        room["shortcuts"] = [_entity(x) for x in shortcuts]
        if "tiles" not in room:
            continue  # Derive entities and actions from the selected dashboard.
        tiles = room["tiles"]
        if not isinstance(tiles, list) or len(tiles) > 48:
            raise ValueError("Use up to 48 tiles per room")
        for tile in tiles:
            if not isinstance(tile, dict) or set(tile) - TILE_KEYS:
                raise ValueError("Invalid tile options")
            tile["entity"] = _entity(tile.get("entity"))
            for key in ("image", "image_on"):
                if key in tile:
                    tile[key] = _image(tile[key])
            for key in ("name", "icon"):
                if key in tile:
                    tile[key] = _text(tile[key], 120)
            if "brightness" in tile and type(tile["brightness"]) is not bool:
                raise ValueError("Brightness must be a boolean")
    return cfg


def config(dev: dict[str, Any]) -> dict[str, Any]:
    try:
        return normalize(dev.get("luxe") or {})
    except (TypeError, ValueError):
        return deepcopy(DEFAULTS)


def supported(dev: dict[str, Any]) -> bool:
    value = dev
    for key in ("capabilities", "presentation", "luxe"):
        value = value.get(key) if isinstance(value, dict) else None
    return isinstance(value, dict) and type(value.get("version")) is int and value["version"] == 1


def payload(dev: dict[str, Any]) -> dict[str, Any]:
    cfg = config(dev)
    if not scene_buttons_supported(dev):
        for room in cfg["rooms"].values():
            buttons = room.get("scene", {}).pop("buttons", [])
            if "tiles" in room:
                ids = {tile["entity"] for tile in room["tiles"]}
                for button in buttons:
                    if button["entity"] not in ids and len(room["tiles"]) < 48:
                        room["tiles"].append(button)
                        ids.add(button["entity"])
    if not scene_controls_supported(dev):
        for room in cfg["rooms"].values():
            scene = room.get("scene", {})
            spots = scene.pop("hotspots", [])
            if scene.get("layout") == "sidebar":
                scene["layout"] = "panorama"
            # An app rollback must not remove the only control for a light.
            if "tiles" in room:
                ids = {tile["entity"] for tile in room["tiles"]}
                for spot in spots:
                    if spot["entity"] not in ids and len(room["tiles"]) < 48:
                        room["tiles"].append({k: v for k, v in spot.items() if k in ("entity", "name", "icon")})
                        ids.add(spot["entity"])
    if not scene_supported(dev):
        for room in cfg["rooms"].values():
            room.pop("scene", None)  # Keep the ordinary image usable after an app rollback.
    return {"type": "luxe_config", "config": cfg}


def scene_supported(dev: dict[str, Any]) -> bool:
    value = dev
    for key in ("capabilities", "presentation", "luxe"):
        value = value.get(key) if isinstance(value, dict) else None
    return supported(dev) and isinstance(value, dict) and type(value.get("scene")) is int and value["scene"] == 1


def scene_controls_supported(dev: dict[str, Any]) -> bool:
    value = dev
    for key in ("capabilities", "presentation", "luxe"):
        value = value.get(key) if isinstance(value, dict) else None
    return scene_supported(dev) and isinstance(value, dict) and type(value.get("scene_controls")) is int and value["scene_controls"] == 1


def scene_buttons_supported(dev: dict[str, Any]) -> bool:
    value = dev
    for key in ("capabilities", "presentation", "luxe"):
        value = value.get(key) if isinstance(value, dict) else None
    return scene_supported(dev) and isinstance(value, dict) and type(value.get("scene_buttons")) is int and value["scene_buttons"] == 1
