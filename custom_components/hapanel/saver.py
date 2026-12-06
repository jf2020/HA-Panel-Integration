"""Bildschirmschoner (ab 0.55.0, HP-043): eigener Zustand zwischen „An“ und „Aus“.

Nach „after“ Sekunden ohne Berührung zeigt die App (ab 2.16) den Schoner; ist „Bildschirm ausschalten“
(screen_saver) an, geht der Bildschirm „delay“ Sekunden danach aus. Berührung beendet den Schoner.
Inhalt: Uhr (digital/analog) mit Datum, Wetter und Info-Entitäten (Kalender, To-dos, Sensorwerte, Wiedergabe),
Fotos mit Uhr, oder eine Seite des Dashboards. Ab 0.63.0 hat „Fotos“ genau eine Quelle (photo_source):
weather (Wetterfotos HA-Panel/Pixabay), motif (Pixabay nach Thema, ersetzt die Zufallsfotos von picsum.photos),
own (Medienordner und Bild-URLs) oder entities (Bild- und Kamera-Entitäten, im Wechsel oder als Raster).
Gespeichert in devices[id]["saver"], ans Display als Auftrag saver_config (beim Verbinden und bei Änderung).
"""

from __future__ import annotations

from typing import Any

CONTENTS = ("clock", "photos", "dashboard")
CLOCKS = ("digital", "analog")
INFO_DOMAINS = ("sensor", "binary_sensor", "calendar", "todo", "media_player", "weather", "input_number", "input_boolean",
                "input_select", "input_text", "climate", "switch", "light", "cover", "lock", "person", "device_tracker")
MAX_ENTITIES = 8
DEFAULTS: dict[str, Any] = {
    "enabled": False,
    "after": 60,             # s ohne Berührung bis zum Schoner
    "content": "clock",
    "style": "classic",       # photos: classic | cinematic (native clock and five-day forecast)
    "clock": "digital",
    "seconds": False,
    "date": True,
    "weather": "",           # weather.* (leer: ohne)
    "photo_source": "weather",   # ab 0.63.0: weather | motif | own | entities
    "photos": "",            # Quelle own: je Zeile media-source://… oder Bild-URL
    "photo_entities": [],    # ab 0.63.0, Quelle entities: image.* / camera.* (bis 8)
    "entity_layout": "cycle",     # ab 0.63.0: cycle (im Wechsel) | grid (alle als Raster)
    "entity_refresh": 10,         # ab 0.63.0: s bis zum neuen Standbild
    "photo_fit": "cover",         # ab 0.63.0: cover (füllen) | contain (ganz zeigen)
    "motif_topics": ["nature"],   # ab 0.63.0b2, Quelle motif: Themen der Pixabay-Fotos (Mehrfachauswahl)
    "photo_interval": 30,    # s je Foto
    "view": "",              # Dashboard-Seite (Pfad oder Nummer) bei content=dashboard
    "entities": [],          # Info-Entitäten
    "dim": 0,                # Helligkeit im Schoner in % (0: unverändert)
    "media": [],             # ab 0.56.1: media_player.*, nur sichtbar während Wiedergabe (Titel, Künstler)
    "media_cover": True,     # kleines Cover dazu
    "weather_fx": True,           # ab 0.63.0: bewegtes Wetter über dem Foto (ersetzt weather_style; „animated“ entfällt)
    # ab 0.63.0b2: Bildwechsel-Auslöser, kombinierbar (ersetzt photo_change interval|weather|off)
    "change_timer": True,         # nach photo_interval Sekunden
    "change_phase": False,        # bei Tageszeitwechsel (Morgen/Tag/Abend/Nacht); bei Motiv und eigenen Fotos (ab 1.1.0b2, Ordner-/Dateiname) passen die Fotos dann zur Tageszeit
    "change_weather": False,      # bei Wetterwechsel (nur Quelle weather)
    "photo_transition": "fade",   # ab 0.58.0b5: fade | kenburns (überblenden + langsamer Zoom) | cut
    "weather_source": "repo",     # ab 0.61.0b5: repo (HA-Panel-Fotos) | pixabay (Schlüssel in der Integration)
    "transition_ms": 1500,        # Dauer des Übergangs
    "photo_motifs": ["landscape"],  # ab 0.63.0b3: Motive der Pixabay-Wetterfotos (Mehrfachauswahl): landscape | sky | city | forest
    "backdrop": "tiles",          # ab 0.61.0b8: Lesbarkeit auf Fotos: tiles (getönte Kacheln) | scrim (weicher Verlauf) | none
    # ab 0.61.0 (HP-110): Lage und Größe je Inhalt (Raster 3×3; gleiche Stelle = untereinander, nie überlappend),
    # Uhr-Optionen wie die HA-Uhrkarte, Inhalte der Info-Entitäten wie die Kachelkarte
    "positions": {},              # element → tl|tc|tr|ml|c|mr|bl|bc|br (fehlt: Vorgabe je Inhalt)
    "sizes": {},                  # element → s|m|l (fehlt: m)
    "time_format": "language",    # language | 12 | 24
    "face_style": "numbers_upright",  # markers | numbers_upright | roman (analog)
    "border": True,               # Rand des Zifferblatts
    "clock_backdrop": False,      # ab 0.63.0b5: Hintergrund (Kachel/Scheibe) hinter der Uhr auf Fotos; Standard frei mit Schatten
    "ticks": "minute",            # none | quarter | hour | minute
    "seconds_motion": "continuous",   # continuous | tick
    "clock_date": [],             # ab 1.2.0b2: Datum in der Uhr wie die Uhr-Karte (weekday-short|long, day-numeric, month-*, year-numeric)
    "forecast_photo": False,      # ab 1.2.0b2: Quelle weather – im Wechsel auch ein Vorhersage-Bild (heute, ab 18 Uhr morgen)
    "entity_content": ["name", "state"],  # icon, name, state, last_changed
    "media_content": ["title", "artist"],  # title, artist, album, app
}
ELEMENTS = ("clock", "date", "weather", "entities", "media")
SLOTS = ("tl", "tc", "tr", "ml", "c", "mr", "bl", "bc", "br")
SIZES = ("s", "m", "l")
TIME_FORMATS = ("language", "12", "24")
FACE_STYLES = ("markers", "numbers", "numbers_upright", "roman", "roman_upright")
CLOCK_DATE = ("weekday-short", "weekday-long", "day-numeric", "day-2-digit", "month-short", "month-long", "month-numeric",
              "month-2-digit", "year-numeric", "year-2-digit")
TICKS = ("none", "quarter", "hour", "minute")
SECONDS_MOTIONS = ("continuous", "tick")
ENTITY_CONTENT = ("icon", "name", "state", "last_changed")
MEDIA_CONTENT = ("title", "artist", "album", "app")


def default_slot(content: str) -> str:
    """Bisherige Anordnung: Uhrmodus mittig, auf Fotos unten links."""
    return "bl" if content == "photos" else "c"
PHOTO_SOURCES = ("weather", "motif", "own", "entities")
TOPICS = ("nature", "landscape", "mountains", "sea", "forest", "flowers", "city", "sky")
LEGACY = ("zufall", "random", "picsum", "wetter", "weather")
PHOTO_TRANSITIONS = ("fade", "kenburns", "cut")


def config(dev: dict[str, Any]) -> dict[str, Any]:
    raw = dev.get("saver") or {}
    return normalize({**DEFAULTS, **_migrate_change(migrate(raw))})


def migrate(raw: dict[str, Any]) -> dict[str, Any]:
    """Stand vor 0.63.0 (gemischte Quellenliste, weather_style) auf eine feste Quelle umstellen."""
    if not raw or "photo_source" in raw:
        return dict(raw)
    out = dict(raw)
    lines = [x.strip() for x in str(raw.get("photos") or "").split("\n") if x.strip()]
    low = [x.lower() for x in lines]
    ents = [x for x in lines if x.startswith(("image.", "camera."))]
    own = [x for x in lines if x.lower() not in LEGACY and x not in ents]
    if any(x in ("wetter", "weather") for x in low):
        src = "weather"
    elif any(x in ("zufall", "random", "picsum") for x in low):
        src = "motif"
    elif ents and not own:
        src = "entities"
    else:
        src = "own" if lines else "weather"
    out["photo_source"] = src
    out["photos"] = "\n".join(own)
    out["photo_entities"] = ents
    out["weather_fx"] = raw.get("weather_style", "photo_fx") != "photo"
    out.pop("weather_style", None)
    return out


def _migrate_change(raw: dict[str, Any]) -> dict[str, Any]:
    """photo_change (bis 0.63.0b1) → change_timer/change_phase/change_weather; motif_topic → motif_topics."""
    out = dict(raw)
    if "change_timer" not in raw and "photo_change" in raw:
        pc = raw.get("photo_change")
        out["change_timer"] = pc not in ("weather", "off")
        out["change_phase"] = out["change_weather"] = pc == "weather"
    if "photo_motifs" not in raw and raw.get("photo_motif"):
        out["photo_motifs"] = [raw["photo_motif"]]
    out.pop("photo_motif", None)
    if "motif_topics" not in raw and raw.get("motif_topic"):
        out["motif_topics"] = [raw["motif_topic"]]
    out.pop("photo_change", None)
    out.pop("motif_topic", None)
    return out


def normalize(cfg: dict[str, Any]) -> dict[str, Any]:
    out = {**DEFAULTS}
    out["enabled"] = bool(cfg.get("enabled"))
    out["seconds"] = bool(cfg.get("seconds"))
    out["date"] = bool(cfg.get("date"))
    out["after"] = max(5, min(3600, int(cfg.get("after") or DEFAULTS["after"])))
    out["photo_interval"] = max(5, min(3600, int(cfg.get("photo_interval") or DEFAULTS["photo_interval"])))
    out["dim"] = max(0, min(100, int(cfg.get("dim") or 0)))
    out["content"] = cfg.get("content") if cfg.get("content") in CONTENTS else DEFAULTS["content"]
    out["style"] = "cinematic" if cfg.get("style") == "cinematic" else "classic"
    out["clock"] = cfg.get("clock") if cfg.get("clock") in CLOCKS else DEFAULTS["clock"]
    w = str(cfg.get("weather") or "")
    out["weather"] = w if w.startswith("weather.") else ""
    out["photo_source"] = cfg.get("photo_source") if cfg.get("photo_source") in PHOTO_SOURCES else DEFAULTS["photo_source"]
    # nur Medienordner und Bild-URLs; Schlüsselwörter und Entitäten haben eigene Quellen
    out["photos"] = "\n".join(x for x in (y.strip() for y in str(cfg.get("photos") or "").split("\n"))
                              if x and x.lower() not in LEGACY and not x.startswith(("image.", "camera.")))[:2000]
    pe: list[str] = []
    for e in cfg.get("photo_entities") or []:
        e = str(e)
        if e.startswith(("image.", "camera.")) and e not in pe:
            pe.append(e)
    out["photo_entities"] = pe[:MAX_ENTITIES]
    out["entity_layout"] = "grid" if cfg.get("entity_layout") == "grid" else "cycle"
    out["entity_refresh"] = max(2, min(3600, int(cfg.get("entity_refresh") or DEFAULTS["entity_refresh"])))
    out["photo_fit"] = "contain" if cfg.get("photo_fit") == "contain" else "cover"
    mt = cfg.get("motif_topics")
    mt = [x for x in TOPICS if x in mt] if isinstance(mt, list) else []
    out["motif_topics"] = mt or list(DEFAULTS["motif_topics"])
    out["view"] = str(cfg.get("view") or "").strip()[:200]
    ents: list[str] = []
    for e in cfg.get("entities") or []:
        e = str(e)
        if "." in e and e.split(".", 1)[0] in INFO_DOMAINS and e not in ents:
            ents.append(e)
    out["entities"] = ents[:MAX_ENTITIES]
    med: list[str] = []
    for e in cfg.get("media") or []:
        e = str(e)
        if e.startswith("media_player.") and e not in med:
            med.append(e)
    out["media"] = med[:4]
    out["media_cover"] = bool(cfg.get("media_cover", True))
    out["weather_fx"] = bool(cfg.get("weather_fx", True))
    out["change_timer"] = bool(cfg.get("change_timer", True))
    out["change_phase"] = bool(cfg.get("change_phase")) and out["photo_source"] in ("weather", "motif", "own")
    out["change_weather"] = bool(cfg.get("change_weather")) and out["photo_source"] == "weather"
    out["weather_source"] = "pixabay" if cfg.get("weather_source") in ("pixabay", "pexels") else "repo"
    pm = cfg.get("photo_motifs")
    pm = [x for x in ("landscape", "sky", "city", "forest") if x in pm] if isinstance(pm, list) else []
    out["photo_motifs"] = pm or list(DEFAULTS["photo_motifs"])
    out["backdrop"] = cfg.get("backdrop") if cfg.get("backdrop") in ("tiles", "scrim", "none") else "tiles"
    pt = cfg.get("photo_transition")
    out["photo_transition"] = pt if pt in PHOTO_TRANSITIONS else DEFAULTS["photo_transition"]
    out["transition_ms"] = max(200, min(5000, int(cfg.get("transition_ms") or DEFAULTS["transition_ms"])))
    pos = cfg.get("positions") if isinstance(cfg.get("positions"), dict) else {}
    # nur gewählte Stellen speichern; fehlende = Vorgabe je Inhalt (default_slot), damit ein Inhaltswechsel sie mitnimmt
    out["positions"] = {e: pos[e] for e in ELEMENTS if pos.get(e) in SLOTS}
    siz = cfg.get("sizes") if isinstance(cfg.get("sizes"), dict) else {}
    out["sizes"] = {e: siz[e] for e in ELEMENTS if siz.get(e) in SIZES}
    tf = str(cfg.get("time_format") or "")
    out["time_format"] = tf if tf in TIME_FORMATS else DEFAULTS["time_format"]
    out["face_style"] = cfg.get("face_style") if cfg.get("face_style") in FACE_STYLES else DEFAULTS["face_style"]
    out["border"] = bool(cfg.get("border", True))
    out["clock_backdrop"] = bool(cfg.get("clock_backdrop", False))
    out["ticks"] = cfg.get("ticks") if cfg.get("ticks") in TICKS else DEFAULTS["ticks"]
    out["seconds_motion"] = cfg.get("seconds_motion") if cfg.get("seconds_motion") in SECONDS_MOTIONS else DEFAULTS["seconds_motion"]
    cd = cfg.get("clock_date")
    out["clock_date"] = [x for x in CLOCK_DATE if isinstance(cd, list) and x in cd]
    out["forecast_photo"] = bool(cfg.get("forecast_photo"))
    ec = cfg.get("entity_content")
    out["entity_content"] = [x for x in ENTITY_CONTENT if x in ec] if isinstance(ec, list) else list(DEFAULTS["entity_content"])
    mc = cfg.get("media_content")
    out["media_content"] = [x for x in MEDIA_CONTENT if x in mc] if isinstance(mc, list) else list(DEFAULTS["media_content"])
    return out


def payload(dev: dict[str, Any]) -> dict[str, Any]:
    return {"type": "saver_config", "config": config(dev)}
