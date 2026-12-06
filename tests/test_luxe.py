"""Presentation validation works without a running Home Assistant instance."""
import importlib.util
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location("luxe", Path(__file__).parents[1] / "custom_components/hapanel/luxe.py")
luxe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(luxe)


def test_defaults_roundtrip_and_no_input_mutation():
    assert luxe.normalize({}) == luxe.DEFAULTS
    value = {"mode": "luxe", "rooms": {"kitchen": {"image": "/local/art.webp", "light": "light.kitchen", "tiles": [{"entity": "light.kitchen", "brightness": False}]}}}
    cfg = luxe.normalize(value)
    assert cfg["rooms"]["kitchen"]["shortcuts"] == []
    assert "shortcuts" not in value["rooms"]["kitchen"]
    assert luxe.normalize(cfg) == cfg
    assert luxe.payload({"luxe": cfg}) == {"type": "luxe_config", "config": cfg}


@pytest.mark.parametrize("value", [None, [], {"version": True}, {"version": "1"}, {"version": 2}, {"mode": "unknown"}, {"rooms": []}, {"dashboard": "/wall"}, {"unknown": True}])
def test_rejects_invalid_root(value):
    with pytest.raises(ValueError):
        luxe.normalize(value)


@pytest.mark.parametrize("room", [
    {"image": "//evil.example/a"}, {"image": "file:///tmp/a"}, {"image": "https://user:pass@example.org/a"},
    {"image": "/local/\\a"}, {"light": False}, {"shortcuts": [12]}, {"shortcuts": ["light.a"] * 5},
    {"tiles": [None]}, {"tiles": [{"entity": "light.a", "brightness": "true"}]},
    {"tiles": [{"entity": "light.a", "tap_action": {"action": "toggle"}}]},
    {"tiles": [{"entity": "bad"}]}, {"tiles": [{"entity": "light.a"}] * 49},
])
def test_rejects_invalid_room(room):
    with pytest.raises(ValueError):
        luxe.normalize({"rooms": {"room": room}})


def test_bounds_and_missing_tiles_preserve_derivation():
    assert "tiles" not in luxe.normalize({"rooms": {"room": {}}})["rooms"]["room"]
    assert luxe.normalize({"rooms": {"room": {"tiles": []}}})["rooms"]["room"]["tiles"] == []
    with pytest.raises(ValueError):
        luxe.normalize({"rooms": {str(i): {} for i in range(25)}})
    assert luxe.config({"luxe": {"version": 2}}) == luxe.DEFAULTS


def test_capability_gating_handles_old_and_malformed_clients():
    for dev in ({}, {"capabilities": []}, {"capabilities": {"presentation": True}}, {"capabilities": {"presentation": {"luxe": {"version": True}}}}):
        assert not luxe.supported(dev)
    assert luxe.supported({"capabilities": {"presentation": {"luxe": {"version": 1}}}})


def scene_config():
    return {"rooms": {"kitchen": {"image": "/local/fallback.webp", "scene": {
        "images": {phase: f"/local/{phase}.webp" for phase in ("morning", "noon", "evening", "night")},
        "layout": "panorama", "aspect_ratio": 16 / 9,
        "overlays": [{"entity": "switch.hood", "image": "/local/hood.webp", "x": 0.2, "width": 0.8}],
    }}}}


def test_scene_roundtrip_and_older_app_fallback():
    cfg = scene_config()
    normalized = luxe.normalize(cfg)
    assert normalized["rooms"]["kitchen"]["scene"] == cfg["rooms"]["kitchen"]["scene"]
    old = {"luxe": cfg, "capabilities": {"presentation": {"luxe": {"version": 1}}}}
    assert "scene" not in luxe.payload(old)["config"]["rooms"]["kitchen"]
    assert luxe.payload(old)["config"]["rooms"]["kitchen"]["image"] == "/local/fallback.webp"
    old["capabilities"]["presentation"]["luxe"]["scene"] = 1
    assert luxe.scene_supported(old)
    assert "scene" in luxe.payload(old)["config"]["rooms"]["kitchen"]


@pytest.mark.parametrize("option,value", [("aspect_ratio", True), ("aspect_ratio", 0), ("aspect_ratio", float("nan")), ("layout", "other"), ("images", {}), ("starts", {})])
def test_rejects_invalid_scene(option, value):
    cfg = scene_config()
    cfg["rooms"]["kitchen"]["scene"][option] = value
    with pytest.raises(ValueError):
        luxe.normalize(cfg)


@pytest.mark.parametrize("option,value", [("width", 0.9), ("x", -0.1), ("height", 0), ("image", "file:///tmp/a"), ("image", ""), ("brightness", "true"), ("entity", "invalid")])
def test_rejects_invalid_layer(option, value):
    cfg = scene_config()
    cfg["rooms"]["kitchen"]["scene"]["overlays"][0][option] = value
    with pytest.raises(ValueError):
        luxe.normalize(cfg)


def test_scene_controls_roundtrip_and_rollback_keeps_all_controls():
    cfg = scene_config()
    room = cfg["rooms"]["kitchen"]
    room["tiles"] = [{"entity": "sensor.energy"}]
    room["scene"].update(layout="sidebar", hotspots=[{"entity": "switch.hood", "name": "Hood", "x": 0.3, "y": 0.4}])
    assert luxe.normalize(cfg)["rooms"]["kitchen"]["scene"] == room["scene"]
    dev = {"luxe": cfg, "capabilities": {"presentation": {"luxe": {"version": 1, "scene": 1}}}}
    fallback = luxe.payload(dev)["config"]["rooms"]["kitchen"]
    assert "hotspots" not in fallback["scene"]
    assert fallback["scene"]["layout"] == "panorama"
    assert fallback["tiles"] == [{"entity": "sensor.energy"}, {"entity": "switch.hood", "name": "Hood"}]
    assert len(room["tiles"]) == 1  # no mutation of saved settings
    dev["capabilities"]["presentation"]["luxe"]["scene_controls"] = 1
    assert luxe.scene_controls_supported(dev)
    assert luxe.payload(dev)["config"]["rooms"]["kitchen"]["scene"] == room["scene"]
    dev["capabilities"]["presentation"]["luxe"]["scene_controls"] = True
    assert not luxe.scene_controls_supported(dev)


@pytest.mark.parametrize("spot", [
    {"entity": "light.a", "x": -0.1, "y": 0.5}, {"entity": "light.a", "x": 0.5, "y": 1.1},
    {"entity": "light.a", "x": True, "y": 0.5}, {"entity": "light.a", "x": 0.5, "y": float("nan")},
    {"entity": "lock.front", "x": 0.5, "y": 0.5}, {"entity": "light.a", "x": 0.5},
    {"entity": "light.a", "x": 0.5, "y": 0.5, "name": 1},
])
def test_scene_controls_reject_invalid_coordinates_and_controls(spot):
    cfg = scene_config()
    cfg["rooms"]["kitchen"]["scene"]["hotspots"] = [spot]
    with pytest.raises(ValueError):
        luxe.normalize(cfg)


def test_scene_buttons_roundtrip_subscription_metadata_and_rollback():
    cfg = scene_config()
    room = cfg['rooms']['kitchen']
    buttons = [{'entity': 'input_boolean.mood', 'name': 'Mood'}, {'entity': 'scene.relax'}, {'entity': 'script.room_off'}]
    room['scene']['buttons'] = buttons
    room['tiles'] = [{'entity': 'sensor.energy'}, {'entity': 'scene.relax'}]
    dev = {'luxe': cfg, 'capabilities': {'presentation': {'luxe': {'version': 1, 'scene': 1, 'scene_controls': 1}}}}
    assert luxe.normalize(cfg)['rooms']['kitchen']['scene']['buttons'] == buttons
    fallback = luxe.payload(dev)['config']['rooms']['kitchen']
    assert 'buttons' not in fallback['scene']
    assert [t['entity'] for t in fallback['tiles']] == ['sensor.energy', 'scene.relax', 'input_boolean.mood', 'script.room_off']
    assert room['scene']['buttons'] == buttons and len(room['tiles']) == 2
    caps = dev['capabilities']['presentation']['luxe']
    caps['scene_buttons'] = True
    assert not luxe.scene_buttons_supported(dev)
    caps['scene_buttons'] = 1
    assert luxe.scene_buttons_supported(dev)
    assert luxe.payload(dev)['config']['rooms']['kitchen']['scene']['buttons'] == buttons


@pytest.mark.parametrize('buttons', [
    None, {}, [None], [{'entity': 'lock.front'}], [{'entity': 'scene.relax', 'name': False}],
    [{'entity': 'scene.relax', 'service': 'homeassistant.turn_off'}],
    [{'entity': 'scene.relax'}] * 2, [{'entity': f'scene.preset{i}'} for i in range(5)],
])
def test_rejects_invalid_scene_buttons(buttons):
    cfg = scene_config()
    cfg['rooms']['kitchen']['scene']['buttons'] = buttons
    with pytest.raises(ValueError):
        luxe.normalize(cfg)
