"""Screensaver configuration compatibility, without a running HA instance."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("saver", Path(__file__).parents[1] / "custom_components/hapanel/saver.py")
saver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(saver)


def test_existing_savers_keep_classic_layout():
    assert saver.normalize({})["style"] == "classic"
    assert saver.normalize({"content": "photos", "style": "unknown"})["style"] == "classic"


def test_cinematic_roundtrip_preserves_sources_and_weather():
    raw = {"enabled": True, "content": "photos", "style": "cinematic", "weather": "weather.home",
           "photo_source": "weather", "change_phase": True, "change_weather": True, "photo_interval": 60}
    saved = saver.normalize(raw)
    assert all(saved[k] == v for k, v in raw.items())
    assert saver.normalize(saved) == saved
    assert saver.payload({"saver": saved})["config"]["style"] == "cinematic"
