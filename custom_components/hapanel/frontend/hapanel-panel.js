import { luxeCard } from './hapanel-luxe.js?v=5';
// Version module imports as well as catalogs: older frontends cached the pre-LANGUAGES module.
import { LANGUAGES, hasCatalog, loadCatalog, resolveLanguage, setVersion, translate } from './hapanel-i18n.js?v=2';

try { setVersion(new URL(import.meta.url).searchParams.get("v")); } catch (e) { /* ohne Version */ }

// Seitenleiste „HA Panel“ (Integration ab 0.45.0, HP-084): Konfiguration je Display ohne eigene Entitäten.
// Bereiche: Funktionen (HP-086), Thermostat mit Zeitplan (HP-083), Sprachassistent (HP-085).
// Ab 0.46.1: Aussehen wie ein Dashboard (ha-card, ha-switch, wenn geladen), Reiter nach Bereich.
// Spricht nur über hapanel/config/* (config_api.py). Ohne Build-Schritt, reines DOM, Farben aus dem HA-Theme.
// Ab 0.51.0 (HP-091): auch die Einstellungen der Display-Entitäten (Anzeige, Bildschirm, Wartung, Diagnose als Badges).
// „Nur hier“-Einstellungen (PANEL_ONLY in layout.py) haben ab 0.51.1 keine Entität (hapanel/config/setting); das
// Symbol an der Einstellung legt sie auf Wunsch auch im Gerät an (hapanel/config/on_device).
// HP-042: Quelle für Hell/Dunkel „Automatisch“. Thermostat: Zeitplan und Übernehmen zugeklappt.
// Ab 0.52.0: Hilfetexte als Info-Symbol mit Tooltip (Maus darüber, Antippen auf Touch). Abhängige Einstellungen bleiben
// sichtbar, sind aber gesperrt (Schloss); der Tooltip der Zeile nennt den Grund (_lock).
// Ab 0.53.0 (HP-088): Karte „App“: zu Shelly Stargate/HA Panel umschalten, deinstallieren, Werkseinstellung (switchover.py).
// Ab 0.56.0: Neuordnung: Startseite unter Anzeige, Bluetooth-Proxy unter Funktionen; adb und App-Wechsel/Deinstallieren/
// Werkseinstellung in „Erweitert“ (volle Breite, zugeklappt, ganz unten). Rechts Thermostat, Sprachassistent, Funktionen.
// Schoner-Fotos: Quellen als Liste, Medienordner per Auswahlfenster (media_source/browse_media), Bild-URL nur auf Wunsch.
// Ab 0.60.0: Bereichs-Reiter (AREAS) unter den Display-Reitern: Übersicht, Bildschirm, Schoner, Darstellung, Funktionen,
// System. Seltene Einstellungen je Karte unter „Erweitert“ (_adv), Unwirksames ausgeblendet statt gesperrt.

const HELP_URL = "https://github.com/chochb/HA-Panel-Integration/blob/main/docs/wiki/Home.md";
const DAYS = [["mon", "Mo"], ["tue", "Di"], ["wed", "Mi"], ["thu", "Do"], ["fri", "Fr"], ["sat", "Sa"], ["sun", "So"]];
const PRESETS = [["comfort", "Komfort"], ["eco", "Eco"], ["sleep", "Nacht"]];
// ab 0.47.0: Abwesend hat eine eigene Temperatur, ist aber kein Zeitplan-Block
const TEMPS = [...PRESETS, ["away", "Abwesend"]];
const FEATURE_NAMES = {
  relay_1: "Relais 1", relay_2: "Relais 2", input_1: "Eingang 1 (SW-Klemme)", buttons: "Tasten",
  lux: "Lichtsensor", proximity: "Näherungssensor", temperature: "Temperatursensor", humidity: "Feuchtesensor",
};
// ab 0.60.0: Einstellungen der Display-Entitäten nach Schlüssel: [Bezeichnung, Hilfetext (Info-Symbol)].
// Welche Karte sie zeigt, legt _area* fest (Bereichs-Reiter).
const ROWS = {
  dashboard: ["Dashboard", "Dashboard, das das Display zeigt"],
  home_on_wake: ["Startseite", "Nach 10 s Bildschirm aus zurück auf die gewählte Dashboard-Seite"],
  theme: ["Theme"],
  theme_mode: ["Modus", "Hell, Dunkel oder Automatisch (nach Sonnenstand oder Uhrzeit). Nur bei Themes mit Hell- und Dunkel-Variante."],
  header: ["Titelleiste"],
  zoom: ["Zoom", "Vergrößerung der Anzeige"],
  screen: ["Display", "An, solange etwas zu sehen ist (Dashboard oder Bildschirmschoner). Aus = Bildschirm aus, An = Dashboard. Als Entität: Licht „Bildschirm“ mit Helligkeit, für Automationen."],
  auto_off: ["Automatisch ausschalten", "Schaltet den Bildschirm nach „Zeit bis Aus“ ohne Berührung aus. Mit Bildschirmschoner zählt die Zeit ab Beginn des Schoners. Aus: nur per Automation."],
  screen_saver_delay: ["Zeit bis Aus", "Wartezeit bis zum Ausschalten (mit Bildschirmschoner ab dessen Beginn)"],
  wake_on_touch: ["Berührung", "Berührung schaltet den dunklen Bildschirm ein. Ein Tippen löst dabei nichts aus, Wischen wirkt sofort."],
  proximity_action: ["Annäherung", "Bildschirmschoner: dunkler Bildschirm zeigt den Schoner, ein laufender Schoner bleibt. Dashboard: beendet auch den Schoner. Wartezeiten beginnen neu."],
  notification_action: ["Mitteilung", "Wie Annäherung. Wichtige Mitteilungen wecken immer ins Dashboard, unwichtige nie."],
  auto_brightness: ["Automatische Helligkeit", "Helligkeit nach dem Lichtsensor zwischen „Dunkel bis“ und „Hell ab“"],
  lux_dark: ["Dunkel bis", "Lichtwert für die minimale Helligkeit"],
  lux_bright: ["Hell ab", "Lichtwert für volle Helligkeit"],
  app_update: ["Softwareupdate"],
  update_channel: ["Update-Kanal", "Gilt für die App auf diesem Display. Stabil: nur freigegebene Versionen. Beta: auch Vorabversionen. Betas der Integration: in HACS „Beta-Versionen anzeigen“."],
  restart_app: ["App neu starten", "Zweimal antippen (Sicherheitsabfrage)"],
  reboot: ["Display neu starten", "Zweimal antippen (Sicherheitsabfrage)"],
  problems: ["Befunde", "Offene Befunde des Dashboards (Details unter Reparaturen)"],
  reset_ignored: ["Ignorierte Befunde zurücksetzen", "Als ignoriert markierte Befunde werden wieder gemeldet"],
  bt_proxy: ["Bluetooth-Proxy", "Display meldet sich als ESPHome-Gerät und leitet Bluetooth-Pakete an HA weiter (passiv). Danach in HA unter Einstellungen → Geräte & Dienste → Entdeckt „ESPHome“ hinzufügen."],
  adb: ["adb (Netzwerk)", "Fernwartung. Installation und Update schalten es kurz selbst ein."],
};
// ab 0.60.0: Bereiche als zweite Reiterzeile (URL-Anker #<bereich>, zuletzt gewählter je Browser gemerkt)
// ab 0.64.0: Bildschirm und Schoner in einem Reiter (Schoner-Karten rechts)
const AREAS = [["overview", "Übersicht"], ["screen", "Bildschirm"], ["thermostat", "Thermostat"], ["features", "Funktionen"], ["system", "System"]];
// Karten mit ausführlicher Hilfe (Overlay, _cardHelp)
// ab 0.61.0: Kartenmenü ⋮ (Standard / Übernehmen); Titel → Karte im Backend (cards.py)
const CARD_MENU = { "Zeitablauf": "timing", "Aufwecken": "wake", "Helligkeit": "light", "Bildschirmschoner": "saver", "Fotos": "photos",
  "Infos und Wiedergabe": "infos", "Live-Badges": "badges", "Sprachassistent": "voice", "Anordnung": "layout", "Gesten": "gestures", "Gesten und Tasten": "gestures" };
const HELP_CARDS = new Set(["Zeitablauf", "Aufwecken", "Helligkeit", "Bildschirmschoner", "Thermostat", "Temperaturen", "Zeitplan", "Live-Badges", "Sprachassistent", "Hardware"]);
const AREA_HELP = {
  overview: "Update, Display jetzt ein/aus, Neustarts, Dashboard und Theme, Kurzfassung aller Bereiche",
  screen: "Bildschirm-Aus, Aufwecken, Helligkeit und Bildschirmschoner (Wartezeit, Inhalt, Fotos)",
  thermostat: "Regelung auf dem Display: Relais, Sensor, Temperaturen, Zeitplan",
  features: "Live-Badges, Sprachassistent, Gesten und Hardware (Relais, Sensoren, Bluetooth-Proxy)",
  system: "Updates, Diagnose, Fernwartung, Deinstallieren",
};
// ab 0.61.0 (HP-108): Gesten-Builder – Grundgesten (wie App-Token ohne Fingerzahl) und Aktionen
const G_BASE = [["tap", "Tippen"], ["long", "Lang drücken"], ["left", "Wischen ←"], ["right", "Wischen →"], ["up", "Wischen ↑"], ["down", "Wischen ↓"],
  ["fromleft", "Vom linken Rand"], ["fromright", "Vom rechten Rand"], ["fromtop", "Vom oberen Rand"], ["frombottom", "Vom unteren Rand"]];
const G_ACTIONS = [["ha", "Nur Ereignis an HA (Automation)"], ["entity", "Entität öffnen"], ["toggle", "Entität umschalten"], ["script", "Skript ausführen"],
  ["view", "Ansicht öffnen"], ["dashboard", "Dashboard öffnen"],
  ["saver", "App: Bildschirmschoner"], ["screen", "App: Bildschirm an/aus"], ["screen_off", "App: Bildschirm aus"], ["home", "App: Startansicht"], ["settings", "App: Einstellungen öffnen"],
  ["reconnect", "App: Neu verbinden"], ["restart", "App: Neu starten"]];
// ab 1.3.0: Hardware-Tasten (Druckarten wie Ereignis „Taste“) und umschaltbare Bereiche für „Entität umschalten“
const K_PRESS = [["short", "Kurz"], ["double", "Doppelt"], ["triple", "Dreifach"], ["long", "Lang"]];
const TOGGLE_DOMAINS = ["light", "switch", "fan", "input_boolean", "cover", "media_player", "automation", "siren", "humidifier", "lock", "climate", "valve", "group"];
const DIAGNOSE = [["connected", "Verbunden"], ["ram", "RAM"], ["app_ram", "App-Speicher"], ["app_cpu", "App-CPU"], ["loadavg", "Systemlast"]];
const LABEL = Object.fromEntries(Object.entries(ROWS).map(([k, [l]]) => [k, l]));
const AUTO_SOURCES = [["sun", "Sonnenstand"], ["times", "Uhrzeit"]];
const MODE_LABEL = { auto: "Automatisch", light: "Hell", dark: "Dunkel" };
const CHANNEL_LABEL = { stable: "Stabil", beta: "Beta" };
const PROX_LABEL = { none: "Nichts", saver: "Bildschirmschoner", on: "Dashboard" };
const PRESET_COLOR = { comfort: "var(--state-climate-heat-color, #ff8100)", eco: "var(--state-climate-auto-color, #008000)", sleep: "var(--state-climate-cool-color, #2b9af9)" };

const css = `
  .waitbg { position: fixed; inset: 0; z-index: 20; background: rgba(0, 0, 0, .32); display: flex; align-items: center; justify-content: center; }
  .waitbox { background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color); border-radius: 16px;
             min-width: 240px; max-width: 360px; padding: 24px; display: flex; flex-direction: column; align-items: center; gap: 12px;
             box-shadow: 0 8px 24px rgba(0, 0, 0, .3); text-align: center; }
  .waitbox .wt { font-size: 16px; font-weight: 500; }
  .waitbox .ws { font-size: 13px; color: var(--secondary-text-color); }
  .spin { width: 36px; height: 36px; border-radius: 50%; border: 4px solid rgba(127, 127, 127, .25); border-top-color: var(--primary-color);
          animation: hp-spin .9s linear infinite; }
  @keyframes hp-spin { to { transform: rotate(360deg); } }
  .okmark, .errmark { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 22px;
                      color: #fff; background: var(--success-color, #43a047); }
  .errmark { background: var(--error-color, #db4437); }
  :host { display: block; background: var(--lovelace-background, var(--primary-background-color)); color: var(--primary-text-color);
          min-height: 100vh; font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif)); }
  .header { position: sticky; top: 0; z-index: 4; background: var(--app-header-background-color, var(--primary-color));
            color: var(--app-header-text-color, var(--text-primary-color, #fff)); border-bottom: var(--app-header-border-bottom, none); }
  .toolbar { display: flex; align-items: center; height: var(--header-height, 56px); padding: 0 12px; gap: 4px; }
  .toolbar .title { font-size: var(--ha-font-size-xl, 20px); font-weight: 400; margin-left: 12px; white-space: nowrap; }
  .language { margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .language select { max-width: 180px; color: var(--primary-text-color); }
  @media (max-width: 600px) { .language > span { display: none; } .language select { max-width: 112px; } }
  .help { margin-left: 0; flex: none; display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px;
          border-radius: 50%; color: inherit; text-decoration: none; font-size: 22px; }
  .help:hover, .help:focus-visible { background: rgba(127, 127, 127, 0.2); }
  .menu { background: none; border: 0; color: inherit; font-size: 22px; width: 48px; height: 48px; border-radius: 50%; cursor: pointer; }
  .tabs { display: flex; align-self: stretch; margin-left: 24px; overflow-x: auto; scrollbar-width: none; }
  .tab { display: flex; align-items: center; padding: 0 16px; cursor: pointer; font-size: 14px; font-weight: 500; white-space: nowrap;
         opacity: .7; border-bottom: 2px solid transparent; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .tab.on { opacity: 1; border-bottom-color: var(--app-header-selection-bar-color, var(--app-header-text-color, #fff)); }
  .tab.drag { opacity: 1; background: rgba(255, 255, 255, .15); cursor: grabbing; }
  .tab .off { font-weight: 400; opacity: .8; margin-left: 4px; }
  .wrap { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 8px; max-width: 1400px; margin: 0 auto; box-sizing: border-box; }
  .col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  @media (max-width: 870px) { .wrap { grid-template-columns: minmax(0, 1fr); } .tabs { margin-left: 8px; } }
  ha-card, .card { display: block; }
  .card { background: var(--ha-card-background, var(--card-background-color, #fff)); border-radius: var(--ha-card-border-radius, 12px);
          box-shadow: var(--ha-card-box-shadow, none); border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #e0e0e0)); }
  .card-header { font-size: var(--ha-card-header-font-size, 24px); color: var(--ha-card-header-color, var(--primary-text-color));
                 letter-spacing: -0.012em; line-height: 48px; padding: 12px 16px 0; }
  .card-sub { color: var(--secondary-text-color); font-size: 14px; padding: 0 16px; margin-top: -8px; }
  .card-content { padding: 8px 16px 16px; }
  h3 { margin: 16px 0 4px; font-size: 16px; font-weight: 500; }
  .row { display: flex; align-items: center; gap: 12px; min-height: 48px; flex-wrap: wrap; }
  .row > label { flex: 1 1 200px; font-size: 14px; line-height: 20px; }
  .row > label .sec { display: block; color: var(--secondary-text-color); font-size: 12px; }
  .muted { color: var(--secondary-text-color); font-size: 14px; line-height: 20px; }
  .state { display: flex; gap: 8px; flex-wrap: wrap; padding: 4px 0 8px; }
  .chip { font-size: 13px; padding: 4px 10px; border-radius: 16px; background: var(--secondary-background-color); }
  select, input:not(.sw) { font: inherit; font-size: 14px; color: var(--primary-text-color); height: 40px; box-sizing: border-box;
    background: var(--mdc-text-field-fill-color, var(--secondary-background-color, #f5f5f5)); border: 0;
    border-bottom: 1px solid var(--mdc-text-field-idle-line-color, var(--secondary-text-color)); border-radius: 4px 4px 0 0; padding: 0 12px; outline: none; }
  select:focus, input:not(.sw):focus { border-bottom: 2px solid var(--primary-color); }
  select { max-width: 100%; }
  input[type=number] { width: 88px; } input[type=time] { width: 116px; } input[type=range] { padding: 0; background: none; border: 0; flex: 1 1 160px; accent-color: var(--primary-color); }
  input.sw { appearance: none; -webkit-appearance: none; width: 36px; height: 14px; border-radius: 7px; position: relative; cursor: pointer; margin: 0 6px;
             background: var(--switch-unchecked-track-color, #9e9e9e); opacity: .9; }
  input.sw::after { content: ""; position: absolute; top: -3px; left: -6px; width: 20px; height: 20px; border-radius: 50%;
             background: var(--switch-unchecked-button-color, #fafafa); box-shadow: 0 1px 3px rgba(0,0,0,.4); transition: left .15s; }
  input.sw:checked { background: var(--switch-checked-track-color, var(--primary-color)); opacity: .55; }
  input.sw:checked::after { left: 22px; background: var(--switch-checked-button-color, var(--primary-color)); }
  input.sw:disabled { opacity: .3; cursor: default; }
  .actions { display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--divider-color); margin: 16px -16px -16px; padding: 8px 16px; }
  button.b { font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; border: 0; border-radius: 20px; height: 40px; padding: 0 24px;
             background: var(--primary-color); color: var(--text-primary-color, #fff); }
  button.t { font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; border: 0; border-radius: 20px; background: none; color: var(--primary-color); height: 36px; padding: 0 12px; }
  button.t:hover, button.b:hover { filter: brightness(1.1); }
  .day { display: grid; grid-template-columns: 32px 1fr; gap: 8px; align-items: start; margin: 8px 0; }
  .day strong { line-height: 14px; font-weight: 500; font-size: 14px; }
  .bar { position: relative; height: 14px; border-radius: 7px; overflow: hidden; }
  .bar div { position: absolute; top: 0; bottom: 0; }
  .blocks .row { min-height: 44px; }
  .legend { display: flex; gap: 16px; font-size: 13px; color: var(--secondary-text-color); padding: 4px 0; }
  .legend i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -1px; margin-right: 4px; }
  .err { color: var(--error-color, #db4437); font-size: 14px; }
  .warn { color: var(--warning-color, #ffa600); border-left: 3px solid var(--warning-color, #ffa600); padding: 4px 8px; margin: 6px 0; font-size: 14px; }
  .ok { color: var(--success-color, #43a047); font-size: 14px; }
  .guide { background: var(--secondary-background-color); border-radius: 8px; padding: 8px 12px; margin: 4px 0 8px; }
  details.multi { position: relative; min-width: 180px; max-width: 260px; }
  details.multi summary { cursor: pointer; padding: 6px 28px 6px 10px; border: 1px solid var(--divider-color); border-radius: 6px; list-style: none;
                          white-space: nowrap; overflow: hidden; text-overflow: ellipsis; position: relative; }
  details.multi summary::-webkit-details-marker { display: none; }
  details.multi summary::after { content: "▾"; position: absolute; right: 10px; top: 50%; transform: translateY(-50%); color: var(--secondary-text-color); }
  details.multi[open] summary::after { content: "▴"; }
  details.multi .list { position: static; margin-top: 4px; min-width: 100%; max-height: 280px; overflow: auto;
                        background: var(--ha-card-background, var(--card-background-color, #fff)); border: 1px solid var(--divider-color);
                        border-radius: 8px; box-shadow: 0 4px 16px rgba(0, 0, 0, .35); padding: 4px 0; }
  details.multi label { display: flex; align-items: center; gap: 8px; padding: 5px 12px; line-height: 1.3; cursor: pointer; white-space: nowrap; }
  details.multi label input { margin: 0; padding: 0; width: 16px; height: 16px; min-height: 0; flex: none; }
  details.multi label.allrow { border-bottom: 1px solid var(--divider-color); }
  .pick { margin: 0 0 8px; }
  .pick-item { display: flex; align-items: center; gap: 16px; padding: 8px 12px; cursor: pointer; border-radius: 8px; min-height: 48px; }
  .pick > .pick-item { background: var(--mdc-text-field-fill-color, var(--secondary-background-color)); border-radius: 4px 4px 0 0;
                       border-bottom: 1px solid var(--mdc-text-field-idle-line-color, var(--secondary-text-color)); }
  .pick-item.empty { color: var(--secondary-text-color); font-size: 14px; }
  .pick-list .pick-item:hover, .pick-list .pick-item.sel { background: var(--secondary-background-color); }
  .pick-icon { width: 24px; text-align: center; font-size: 20px; opacity: .8; }
  .pick-text { flex: 1; min-width: 0; font-size: 14px; line-height: 20px; }
  .pick-sec { color: var(--secondary-text-color); font-size: 12px; line-height: 16px; }
  .pick-id { color: var(--secondary-text-color); font-family: var(--ha-font-family-code, monospace); font-size: 11px; line-height: 16px; overflow-wrap: anywhere; }
  .pick-meta { text-align: right; font-size: 14px; white-space: nowrap; }
  .pick-bar { display: flex; gap: 8px; align-items: center; }
  .pick-bar input { flex: 1; }
  .pick-list { max-height: 320px; overflow-y: auto; margin-top: 4px; border: 1px solid var(--divider-color); border-radius: 8px; padding: 4px; }
  .pick-none { padding: 12px; }
  ol { margin: 4px 0 0; padding-left: 20px; } li { margin: 4px 0; }
  .badges { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0; }
  .badge { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 16px; font-size: 13px; box-sizing: border-box;
           background: var(--ha-card-background, var(--card-background-color, #fff)); box-shadow: var(--ha-card-box-shadow, none);
           border: 1px solid var(--ha-card-border-color, var(--divider-color, #e0e0e0)); }
  .badge .k { color: var(--secondary-text-color); font-size: 12px; }
  .badge.bad { color: var(--error-color, #db4437); }
  button.badge.link { cursor: pointer; font: inherit; font-size: 13px; color: var(--primary-color); border-color: var(--primary-color); margin-left: auto; }
  .badge.bad[title] { cursor: pointer; }
  /* ab 0.60.0b5 (HP-111): Overlay-Fenster, Grafiken, Wirkung, Auswahlknopf */
  button.help { background: none; border: 0; padding: 0; cursor: pointer; color: inherit; font: inherit; }
  .modalbg { position: fixed; inset: 0; z-index: 20; background: rgba(0,0,0,.6); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; }
  /* deckend auch bei durchscheinenden Themes: Theme-Farbe über festem Grund (hell/dunkel je HA-Modus) */
  .modal { --mbase: #fff; --msurf: var(--ha-dialog-surface-background, var(--mdc-theme-surface, var(--primary-background-color, #fff)));
           background-color: var(--mbase); background-image: linear-gradient(var(--msurf), var(--msurf)); color: var(--primary-text-color); border-radius: 12px;
           width: min(420px, 100%); max-height: calc(100vh - 32px); display: flex; flex-direction: column; box-shadow: 0 8px 32px rgba(0,0,0,.3); }
  .modal:focus { outline: none; } .modal.dark { --mbase: #1c1c1c; }
  .modal.wide { width: min(720px, 100%); }
  .modal-head { display: flex; align-items: center; gap: 8px; padding: 12px 8px 8px 20px; border-bottom: 1px solid var(--divider-color); }
  .modal-title { flex: 1; font-size: 18px; font-weight: 500; }
  .modal .x { background: none; border: 0; width: 40px; height: 40px; border-radius: 50%; cursor: pointer; font-size: 18px; color: var(--secondary-text-color); }
  .modal .x:hover { background: var(--secondary-background-color); }
  .modal-body { padding: 12px 20px 20px; overflow: auto; line-height: 1.5; }
  .modal-body p { margin: 0 0 10px; }
  .modal-body h3 { margin: 16px 0 6px; font-size: 15px; }
  .gfx { margin: 8px 0 14px; } .gfx svg { width: 100%; height: auto; display: block; }
  .gfx text { font-family: inherit; }
  .effect { margin: 4px 0 8px; padding: 8px 12px; border-left: 3px solid var(--info-color, var(--primary-color)); border-radius: 4px;
            background: color-mix(in srgb, var(--info-color, var(--primary-color)) 10%, transparent); font-size: 13px; line-height: 1.4; }
  .htab { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 14px; }
  .htab td { padding: 6px 8px; border-bottom: 1px solid var(--divider-color); vertical-align: top; } .htab td:first-child { font-weight: 500; white-space: nowrap; }
  .selbtn { display: flex; align-items: center; gap: 6px; height: 40px; box-sizing: border-box; padding: 0 12px; border-radius: 6px; cursor: pointer; font: inherit;
            border: 1px solid var(--divider-color); background: var(--card-background-color, transparent); color: var(--primary-text-color); text-align: left; }
  .selbtn .sl { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .selbtn .car { color: var(--secondary-text-color); }
  .esearch { width: 100%; box-sizing: border-box; height: 40px; padding: 0 12px; margin-bottom: 8px; border: 1px solid var(--divider-color); border-radius: 6px;
             font: inherit; background: var(--secondary-background-color); color: inherit; }
  .modal-body > button.t { margin-bottom: 8px; }
  /* ab 0.61.0b9: Schoner-Fenster wie der HA-Karteneditor */
  .modal .row > label { flex: 1 1 0; min-width: 0; }
  .erow { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; } .erow > ha-entity-picker, .erow > select { flex: 1; min-width: 0; }
  .erow > .x { flex: 0 0 40px; }
  button.x { background: none; border: 0; width: 40px; height: 40px; border-radius: 50%; cursor: pointer; font-size: 18px; color: var(--secondary-text-color); }
  button.x:hover { background: var(--secondary-background-color); } .row > button.x { flex: 0 0 40px; }
  details.exp { border: 1px solid var(--divider-color); border-radius: 12px; margin: 12px 0 0; }
  details.exp > summary { list-style: none; display: flex; align-items: center; gap: 12px; padding: 0 16px; min-height: 48px; cursor: pointer; font-weight: 500; }
  details.exp > summary::-webkit-details-marker { display: none; }
  details.exp > summary ha-icon { color: var(--secondary-text-color); --mdc-icon-size: 22px; } details.exp > summary .et { flex: 1; }
  details.exp > summary .car { color: var(--secondary-text-color); transition: transform .2s; } details.exp[open] > summary .car { transform: rotate(180deg); }
  details.exp > .expb { padding: 0 16px 8px; }
  .svsum { color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
  .elist { max-height: 50vh; overflow: auto; border: 1px solid var(--divider-color); border-radius: 6px; }
  .eitem { padding: 8px 12px; cursor: pointer; border-bottom: 1px solid var(--divider-color); } .eitem:last-child { border-bottom: 0; }
  .eitem:hover, .eitem:focus { background: var(--secondary-background-color); outline: none; } .eitem.sel { color: var(--primary-color); }
  .eid { font-size: 12px; color: var(--secondary-text-color); overflow-wrap: anywhere; }
  .checks label { display: flex; align-items: center; gap: 10px; padding: 8px 4px; cursor: pointer; }
  .checks label input { width: 18px; height: 18px; margin: 0; } .checks label.allrow { border-bottom: 1px solid var(--divider-color); }
  .nohelp .ico.info, .nohelp .effect { display: none; }
  .wrap:not(.ents) .eye { display: none; }
  .fold { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; min-height: 40px; }
  .fold h3 { margin: 0; flex: 1; }
  .wide { grid-column: 1 / -1; }
  /* ab 0.60.0: Bereichs-Reiter, Erweitert je Karte, Gefahrenzone */
  .areas { display: flex; height: 48px; padding: 0 12px; overflow-x: auto; scrollbar-width: none; }
  .area { display: flex; align-items: center; padding: 0 16px; cursor: pointer; font-size: 14px; font-weight: 500; white-space: nowrap;
          opacity: .7; border-bottom: 2px solid transparent; user-select: none; -webkit-user-select: none; outline: none; }
  .area:hover, .area:focus-visible { opacity: 1; }
  .area.on { opacity: 1; border-bottom-color: var(--app-header-selection-bar-color, var(--app-header-text-color, #fff)); }
  .adv { border-top: 1px solid var(--divider-color); margin: 8px -16px -8px; }
  .adv-head { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; cursor: pointer; user-select: none;
              font-size: 14px; font-weight: 500; color: var(--secondary-text-color); outline: none; }
  .adv-head > span:first-child { flex: 1; }
  .adv-head:hover, .adv-head:focus-visible { color: var(--primary-text-color); }
  .adv-body { padding: 0 16px 8px; }
  .chev { color: var(--secondary-text-color); transition: transform .15s; font-size: 12px; }
  .chev.open { transform: rotate(90deg); }
  .val { font-size: 14px; color: var(--secondary-text-color); }
  .val.bad { color: var(--error-color, #db4437); }
  .row.nav { cursor: pointer; border-radius: 8px; margin: 0 -8px; padding: 0 8px; outline: none; }
  .row.nav:hover, .row.nav:focus-visible { background: var(--secondary-background-color); }
  .danger { border-color: var(--error-color, #db4437) !important; }
  .danger .card-header { color: var(--error-color, #db4437); }
  button.t.danger { color: var(--error-color, #db4437); }
  .card-header.head-sw { display: flex; align-items: center; gap: 4px; padding-right: 16px; }
  .kmenu { background: none; border: 0; width: 36px; height: 36px; border-radius: 50%; cursor: pointer; font-size: 20px; line-height: 1;
           color: var(--secondary-text-color); flex: none; } .kmenu:hover { background: var(--secondary-background-color); }
  .effect.bad { border-left-color: var(--error-color, #db4437); background: color-mix(in srgb, var(--error-color, #db4437) 10%, transparent); }
  .collapsed .card-header { padding-bottom: 12px; }
  .card-header.fold { min-height: 48px; padding-right: 16px; }
  .fold .chev { color: var(--secondary-text-color); transition: transform .15s; }
  .fold.open .chev { transform: rotate(90deg); }
  .day { cursor: default; }
  .day strong.click { cursor: pointer; }
  .eye { font: inherit; font-size: 12px; border: 1px solid var(--divider-color); border-radius: 12px; background: none; cursor: pointer;
         color: var(--secondary-text-color); height: 24px; padding: 0 8px; white-space: nowrap; }
  .eye.on { color: var(--primary-color); border-color: var(--primary-color); }
  .unit { color: var(--secondary-text-color); font-size: 14px; }
  /* ab 0.60.0: einheitliche Bedienelemente. Jeder Wert steht rechts in gleicher Breite (--ctl): Auswahl, Entität, Zahl
     (Einheit im Feld), Mehrfachauswahl, Text. Jede Aktion ist ein umrandeter Knopf derselben Breite; rot = nicht umkehrbar.
     Schalter bleiben rechtsbündig. Das Entitäts-Symbol hat eine feste Spalte, die Karten mit Symbol für jede Zeile freihalten. */
  :host { --ctl: 200px; }
  .row > select, .row > .selbtn, .row > ha-entity-picker, .row > details.multi, .row > .num, .row > input[type=text], .row > input[type=url],
  .row > button.t, .row > button.b, .row > .ctl { flex: 0 0 var(--ctl); width: var(--ctl); max-width: 100%; box-sizing: border-box; }
  .num { position: relative; display: inline-flex; }
  .num input { width: 100% !important; padding-right: 44px; }
  .num .unit { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; font-size: 13px; }
  button.t { border: 1px solid var(--divider-color); padding: 0 16px; }
  button.t:disabled { opacity: .5; cursor: default; }
  button.t.primary { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
  .spv { display: flex; flex-direction: column; aspect-ratio: 16 / 10; border: 1px solid var(--divider-color); border-radius: 8px; padding: 6px; margin: 8px 0 12px; background: var(--secondary-background-color); gap: 4px; box-sizing: border-box; }
  .spv.photo { background: linear-gradient(135deg, #4a6a8a, #2a3a4a); color: #fff; }
  .spr { display: flex; gap: 4px; min-height: 0; overflow: hidden; }
  .spc { display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden; border-radius: 4px; }
  .spc.drop { outline: 1px dashed var(--primary-color); min-height: 24px; cursor: pointer; }
  .spc.vt { justify-content: flex-start; } .spc.vm { justify-content: center; } .spc.vb { justify-content: flex-end; }
  .spc.hl { align-items: flex-start; } .spc.hc { align-items: center; } .spc.hr { align-items: flex-end; }
  .spe { border: 1px solid currentColor; border-radius: 10px; padding: 2px 8px; font-size: 12px; white-space: nowrap; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .spe.zs { font-size: 10px; } .spe.zl { font-size: 15px; font-weight: 500; }
  .svh { display: flex; align-items: center; gap: 6px; } .svh > button.t { margin-left: auto; }
  .spe.sel { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
  .pxk { display: flex; gap: 8px; align-items: center; width: var(--ctl); } .pxk input { flex: 1; min-width: 0; }
  .gseq { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 12px; min-height: 32px; align-items: center; }
  .gchip { border: 1px solid var(--divider-color); border-radius: 16px; padding: 4px 10px; font-size: 13px; }
  button.t.danger { border-color: var(--error-color, #db4437); }
  .seg { display: flex; border: 1px solid var(--divider-color); border-radius: 8px; overflow: hidden; margin: 4px 0 8px; }
  .seg > button { flex: 1 1 0; min-width: 0; border: 0; border-left: 1px solid var(--divider-color); background: none; color: var(--secondary-text-color); padding: 8px 4px; font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .seg > button:first-child { border-left: 0; }
  .row.sub.sub2 { margin-left: 32px; }
  .pair { display: flex; gap: 8px; } .pair > button.t { flex: 1 1 0; min-width: 0; padding: 0 6px; height: 36px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .seg > button.on { background: rgba(var(--rgb-primary-color, 3, 169, 244), .2); color: var(--primary-text-color); font-weight: 500; }
  .row > button.b { height: 36px; }
  .eye { width: 32px; height: 32px; padding: 0; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex: none; }
  .ents .card-content:has(.eye) .row:not(:has(.eye)):not(.nav) { padding-right: 44px; }
  /* Klappbereiche (Zeitplan, Übernehmen, Erweitert) gleich: Trennlinie, kleine graue Überschrift, Pfeil rechts */
  .fold { border-top: 1px solid var(--divider-color); margin: 8px -16px 0; padding: 0 16px; min-height: 44px; }
  .fold h3 { font-size: 14px; font-weight: 500; color: var(--secondary-text-color); }
  .fold .muted { font-size: 13px; }
  .card-header.fold { border-top: 0; margin: 0; }
  .savebar { position: sticky; bottom: 0; z-index: 3; display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap;
             padding: 8px 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); border-top: 1px solid var(--divider-color);
             box-shadow: 0 -2px 8px rgba(0, 0, 0, .12); }
  .savebar .msg { flex: 1; font-size: 14px; color: var(--secondary-text-color); }
  .savebar button.t { min-width: 112px; }
  .sub { margin: 0 0 4px 8px; padding-left: 12px; border-left: 2px solid var(--divider-color); }
  details.multi summary { height: 40px; box-sizing: border-box; display: flex; align-items: center; padding: 0 32px 0 12px; border: 0;
    border-bottom: 1px solid var(--mdc-text-field-idle-line-color, var(--secondary-text-color)); border-radius: 4px 4px 0 0;
    background: var(--mdc-text-field-fill-color, var(--secondary-background-color, #f5f5f5)); font-size: 14px; }
  details.multi { min-width: 0; max-width: none; }
  /* ab 0.64.0: Bedienkonzept – kleines Segment, Gruppenzeile, Uhrzeit, Hinweis unten */
  .row > .seg.sm { flex: 0 0 var(--ctl); width: var(--ctl); max-width: 100%; box-sizing: border-box; margin: 0; border-radius: 6px; }
  .seg.sm > button { padding: 0 4px; height: 36px; overflow: hidden; text-overflow: ellipsis; }
  .seg > button:disabled { cursor: default; opacity: .6; }
  .grp { display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500; color: var(--secondary-text-color); padding: 12px 0 2px; }
  .grp > span:first-child { letter-spacing: .04em; text-transform: uppercase; }
  .row > .pxk { flex: 0 0 var(--ctl); }
  .num input[type=time] { padding-right: 12px; }
  .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 30; display: flex; align-items: center; gap: 10px;
           max-width: min(520px, calc(100vw - 32px)); box-sizing: border-box; padding: 8px 8px 8px 14px; border-radius: 10px; font-size: 14px;
           background: #f3f3f3; color: #1c1c1c; box-shadow: 0 4px 16px rgba(0, 0, 0, .35); }
  .toast.dark { background: #2b2d31; color: #e8e8e8; }
  .toast .tm { color: var(--success-color, #43a047); font-weight: 700; } .toast.err .tm { color: var(--error-color, #db4437); }
  .toast .tt { flex: 1; } .toast .x { border: 0; background: none; color: inherit; opacity: .7; cursor: pointer; font-size: 14px; padding: 4px 8px; }
  .guide { background: none; border-left: 2px solid var(--info-color, var(--primary-color)); border-radius: 0; padding: 2px 0 2px 12px; }
  @media (max-width: 600px) { :host { --ctl: 168px; } .row > label { flex-basis: 120px; } }
  /* ab 0.52.0: Info-Symbol, Schloss, Tooltip */
  .lt { display: inline-flex; align-items: center; gap: 4px; }
  .ico { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; flex: none;
         color: var(--secondary-text-color); font-size: 14px; line-height: 1; cursor: help; outline: none; --mdc-icon-size: 16px; }
  .ico:hover, .ico:focus-visible { color: var(--primary-color); }
  .ico.lock { color: var(--warning-color, #ffa600); }
  .card-header .ico { vertical-align: middle; margin-left: 6px; }
  .row.locked { cursor: not-allowed; }
  .row.locked > label { color: var(--secondary-text-color); }
  .row.locked > :not(label):not(.eye) { opacity: .45; pointer-events: none; }
  .tooltip { position: fixed; z-index: 20; display: none; max-width: min(320px, calc(100vw - 16px)); box-sizing: border-box; padding: 8px 12px;
             border-radius: 8px; font-size: 13px; line-height: 18px; pointer-events: none;
             background: var(--ha-tooltip-background-color, var(--primary-text-color, #212121)); color: var(--ha-tooltip-text-color, var(--primary-background-color, #fff));
             box-shadow: 0 2px 8px rgba(0,0,0,.3); }
  .tooltip b { display: block; margin-bottom: 2px; }
  .tooltip ol { padding-left: 18px; }
`;

class HaPanelPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sel = null;
    this._data = null;
    this._draft = null;
    this._msg = "";
    // Tooltip, dessen Element beim Neuzeichnen ersetzt wurde, verbergen, sobald die Maus woanders ist
    this.shadowRoot.addEventListener("mousemove", (ev) => {
      const t = this._tipId && this._tips?.get(this._tipId);
      if (t && !ev.composedPath().includes(t.el)) this._hideTip();
    });
    this.addEventListener("mouseleave", () => this._hideTip());
    // Antippen außerhalb schließt einen per Antippen geöffneten Tooltip
    this.shadowRoot.addEventListener("click", (ev) => { if (this._tipId && !ev.composedPath().some((x) => x.dataset?.tip)) this._hideTip(); });
    this.shadowRoot.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && this._modal) { ev.stopPropagation(); this._closeModal(); } });
  }


  get _language() { return resolveLanguage(this._languagePreference(), this._hass?.locale?.language || this._hass?.language); }

  _languagePreference() {
    const user = this._hass?.user?.id || 'default';
    if (this._languageUser !== user) {
      this._languageUser = user;
      try { this._languageChoice = localStorage.getItem('hapanel.language.' + user) || 'auto'; }
      catch { this._languageChoice = 'auto'; }
    }
    return this._languageChoice === 'auto' || LANGUAGES.some(([code]) => code === this._languageChoice) ? this._languageChoice : 'auto';
  }

  _t(message, ...values) { return translate(this._language, message, ...values); }

  get _labels() {
    // Neu aufbauen bei anderer Sprache oder sobald ihr Katalog geladen ist
    const language = this._language + (hasCatalog(this._language) ? '' : '?');
    if (this._labelLanguage !== language) {
      const text = (v) => typeof v === 'string' ? this._t(v) : v;
      const pairs = (v) => v.map(([key, label]) => [key, text(label)]);
      const object = (v) => Object.fromEntries(Object.entries(v).map(([k, value]) => [k, text(value)]));
      this._labelCache = {
        DAYS: pairs(DAYS), PRESETS: pairs(PRESETS), TEMPS: pairs(TEMPS), AREAS: pairs(AREAS),
        DIAGNOSE: pairs(DIAGNOSE), AUTO_SOURCES: pairs(AUTO_SOURCES),
        FEATURE_NAMES: object(FEATURE_NAMES), AREA_HELP: object(AREA_HELP), LABEL: object(LABEL),
        MODE_LABEL: object(MODE_LABEL), CHANNEL_LABEL: object(CHANNEL_LABEL), PROX_LABEL: object(PROX_LABEL),
        ROWS: Object.fromEntries(Object.entries(ROWS).map(([key, values]) => [key, values.map(text)])),
        HELP_CARDS: new Set([...HELP_CARDS].map(text)),
        CARD_MENU: Object.fromEntries(Object.entries(CARD_MENU).map(([title, card]) => [text(title), card])),
        G_BASE: pairs(G_BASE), G_ACTIONS: pairs(G_ACTIONS), K_PRESS: pairs(K_PRESS),
      };
      this._labelLanguage = language;
    }
    return this._labelCache;
  }

  _languageControl() {
    const select = this._select(this._languagePreference(), [
      ['auto', this._t('Automatisch (Home Assistant)')], ...LANGUAGES,
    ], (value) => {
      this._languageChoice = value;
      try { localStorage.setItem('hapanel.language.' + this._languageUser, value); } catch { /* private browsing */ }
      this._render();
      this._ensureLanguage();
    });
    select.setAttribute('aria-label', this._t('Sprache'));
    return this._el('label', { class: 'language' }, this._el('span', {}, this._t('Sprache')), select);
  }

  // Katalog der gewählten Sprache nachladen (eine Datei je Sprache), danach neu zeichnen
  async _ensureLanguage() {
    if (await loadCatalog(this._language) && this._data) this._render();
  }

  set hass(h) {
    const previousLanguage = this._language;
    const first = !this._hass;
    this._hass = h;
    for (const p of this.shadowRoot?.querySelectorAll("ha-entity-picker") || []) p.hass = h;
    if (first) { this._loadPicker(); this._load(); return; }
    if (previousLanguage !== this._language) { this._ensureLanguage(); if (this._data) this._render(); return; }
    // ab 0.51.0: Entitäten des gewählten Displays geändert → neu zeichnen, außer während einer Eingabe
    const sig = this._sig();
    if (sig === this._lastSig) return;
    this._lastSig = sig;
    const a = this.shadowRoot.activeElement;
    if (this._dragging || this._modal || (a && ["INPUT", "SELECT", "HA-ENTITY-PICKER"].includes(a.tagName))) { this._stale = true; return; }
    if (this._data) this._render();
  }

  _sig() {
    const ents = { ...(this._dev?.entities || {}) };
    for (const k of this._dev?.panel_only || []) delete ents[k];
    return Object.values(ents).map((id) => { const st = this._hass.states[id]; return st ? `${st.state}|${st.last_updated}` : ""; }).join(",");
  }
  set narrow(n) { const ch = this._narrow !== n; this._narrow = n; if (ch && this._data) this._render(); }

  async _ensureHa() {
    // ha-card/ha-switch lädt das Frontend erst bei Bedarf; Kartenhelfer anstoßen, sonst eigene Bausteine
    try { (await window.loadCardHelpers?.())?.createCardElement({ type: "entities", entities: [] }); } catch (e) { /* ohne Helfer */ }
    await Promise.race([customElements.whenDefined("ha-card"), new Promise((r) => setTimeout(r, 1500))]);
    if (!customElements.get("ha-switch")) customElements.whenDefined("ha-switch").then(() => this._data && this._render());
  }

  async _load() {
    await Promise.all([this._ensureHa(), loadCatalog(this._language)]);
    try {
      this._data = await this._hass.callWS({ type: "hapanel/config/list" });
      const ids = this._data.displays.map((d) => d.id);
      if (!ids.includes(this._sel)) this._sel = ids[0] || null;
      this._resetDraft();
    } catch (e) { this._msg = this._t("Fehler: {0}", e.message || e); }
    this._render();
  }

  // ab 0.51.1: Einstellungen ohne Entität (adb, Befunde …) alle 15 s nachladen, solange sichtbar und nichts bearbeitet wird
  // ab 0.58.0 (HP-099): HA-eigene Entitätsauswahl (ha-entity-picker mit Suche). HA lädt sie erst mit einem Karteneditor;
  // ohne sie bleibt die einfache Auswahlliste.
  async _loadPicker() {
    if (customElements.get("ha-entity-picker")) return;
    try {
      const h = await window.loadCardHelpers?.();
      const card = await h?.createCardElement({ type: "entities", entities: [] });
      await card?.constructor?.getConfigElement?.();
      await Promise.race([customElements.whenDefined("ha-entity-picker"), new Promise((r) => setTimeout(r, 5000))]);
      if (customElements.get("ha-entity-picker") && this._data) this._render();
    } catch (e) { /* einfache Auswahl */ }
  }

  // Entität wählen: ha-entity-picker (Suche, Symbole, Bereiche wie in HA), sonst Auswahlliste. domains/filter schränken ein.
  _entityPicker(value, { domains, filter, label, disabled } = {}, onpick) {
    if (customElements.get("ha-entity-picker")) {
      const p = document.createElement("ha-entity-picker");
      p.hass = this._hass;
      p.value = value || "";
      if (domains) p.includeDomains = domains;
      if (filter) p.entityFilter = (st) => filter(st.entity_id);
      if (label) p.label = label;
      p.disabled = !!disabled;
      p.allowCustomEntity = false;
      p.addEventListener("value-changed", (ev) => { const v = ev.detail?.value || ""; if (v !== (value || "")) onpick(v); });
      return p;
    }
    const states = this._hass.states;
    const name = (id) => states[id]?.attributes?.friendly_name || id;
    const opts = Object.keys(states).filter((e) => (!domains || domains.includes(e.split(".")[0])) && (!filter || filter(e)))
      .sort((a, b) => name(a).localeCompare(name(b))).map((e) => [e, domains && domains.length === 1 ? name(e) : `${name(e)} (${e.split(".")[0]})`]);
    const sel = this._select(value || "", [["", label || this._t("– Entität wählen –")], ...opts], (x) => onpick(x));
    sel.disabled = !!disabled;
    return sel;
  }

  connectedCallback() {
    // ab 0.60.0: Bereich per URL-Anker (#screen …), z. B. aus dem Wiki verlinkt
    this._onHash = this._onHash || (() => { const h = (location.hash || "").slice(1); if (this._labels.AREAS.some(([a]) => a === h) && h !== this._area && this._data) { this._area = h; this._render(); } });
    window.addEventListener("hashchange", this._onHash);
    if (this._timer) return;
    this._timer = setInterval(() => {
      const a = this.shadowRoot.activeElement;
      if (this._data && document.visibilityState === "visible" && !(a && ["INPUT", "SELECT", "HA-ENTITY-PICKER"].includes(a.tagName)) && !this._pickOpen && !this._dragging) this._reload();
    }, 15000);
  }

  disconnectedCallback() { clearInterval(this._timer); this._timer = null; window.removeEventListener("hashchange", this._onHash); }

  // ab 0.53.8: Reiter-Reihenfolge per Ziehen (Maus: sofort nach 6 px, Touch: langes Drücken 400 ms), gespeichert in HA
  _dragStart(ev) {
    if (ev.button > 0) return;
    const tab = ev.currentTarget, bar = tab.parentElement, x0 = ev.clientX, y0 = ev.clientY, touch = ev.pointerType !== "mouse";
    this._dragged = false;
    let on = false, timer = null;
    const begin = () => {
      on = true; this._dragged = true; this._dragging = true;
      tab.classList.add("drag");
      try { tab.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
    };
    const noScroll = (e) => { if (on) e.preventDefault(); };
    const move = (e) => {
      if (!on) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
        if (touch) { clearTimeout(timer); return end(); }
        begin();
      }
      const over = [...bar.children].find((t) => t !== tab && (() => { const r = t.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; })());
      if (!over) return;
      const r = over.getBoundingClientRect();
      bar.insertBefore(tab, e.clientX < r.left + r.width / 2 ? over : over.nextSibling);
    };
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      tab.removeEventListener("touchmove", noScroll);
      tab.classList.remove("drag");
      this._dragging = false;
      if (!on && this._stale) this._render();
      if (on) this._saveOrder([...bar.children].map((t) => t.dataset.id));
      setTimeout(() => { this._dragged = false; }, 0);
    };
    if (touch) timer = setTimeout(begin, 400);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    tab.addEventListener("touchmove", noScroll, { passive: false });
  }

  async _saveOrder(ids) {
    const old = this._data.displays.map((d) => d.id);
    if (ids.join() === old.join()) return;
    const by = Object.fromEntries(this._data.displays.map((d) => [d.id, d]));
    this._data.displays = ids.map((i) => by[i]).filter(Boolean);
    try { await this._hass.callWS({ type: "hapanel/config/order", device_ids: ids }); } catch (e) { this._msg = this._t("Fehler: {0}", e.message || e); }
    this._render();
  }

  get _dev() { return this._data?.displays.find((d) => d.id === this._sel); }

  _resetDraft() { const d = this._dev; this._draft = d ? JSON.parse(JSON.stringify(d.thermostat)) : null; }

  _el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (v === true) e.setAttribute(k, "");
      else if (v !== false && v != null) { if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v); }
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }

  // HA-Bausteine, wenn das Frontend sie geladen hat; sonst gleich aussehende eigene.
  // sub: Text unter dem Titel (Zustand) oder { sub, help } (ab 0.52.0: help als Info-Symbol am Titel)
  _card(title, sub, ...kids) {
    let help = null;
    if (sub && typeof sub === "object" && !sub.nodeType) ({ sub, help } = sub);
    const card = this._el(customElements.get("ha-card") ? "ha-card" : "div", { class: customElements.get("ha-card") ? "" : "card" });
    const rich = this._labels.HELP_CARDS.has(title) ? () => this._openModal({ title, wide: true, body: () => this._cardHelp(title, this._dev) || [] }) : null;
    const menu = this._labels.CARD_MENU[title] && this._dev ? this._el("button", { class: "kmenu", title: this._t("Kartenmenü"), "aria-label": this._t("Kartenmenü"),
      onclick: (ev) => { ev.stopPropagation(); this._cardMenu(title); } }, "⋮") : null;
    card.append(this._el("div", { class: `card-header${menu ? " head-sw" : ""}` }, title, help || rich ? this._info(`card:${title}`, help || title, rich) : null,
      menu ? this._el("span", { style: "flex:1" }) : null, menu));
    if (sub) card.append(this._el("div", { class: "card-sub" }, sub));
    const content = this._el("div", { class: "card-content" }, ...kids);
    card.append(content);
    card.content = content;
    return card;
  }

  // ab 0.56.2: Ein/Aus-Schalter in der Kartenüberschrift; aus = Karte zugeklappt (nur Überschrift)
  _headToggle(card, on, onchange) {
    const head = card.querySelector(".card-header");
    head.classList.add("head-sw");
    if (!head.querySelector(".kmenu")) head.append(this._el("span", { style: "flex:1" }));
    head.append(this._toggle(on, onchange));
    if (!on) { card.content.remove(); card.classList.add("collapsed"); }
    return card;
  }

  _toggle(checked, onchange, disabled = false) {
    if (customElements.get("ha-switch")) {
      const sw = document.createElement("ha-switch");
      sw.checked = !!checked;
      sw.disabled = !!disabled;
      sw.addEventListener("change", (ev) => onchange(ev.target.checked));
      return sw;
    }
    return this._el("input", { type: "checkbox", class: "sw", checked: !!checked, disabled, onchange: (ev) => onchange(ev.target.checked) });
  }

  // ab 0.52.0: opts = Hilfetext (String/Knoten → Info-Symbol) oder { help, status, lock }.
  // status bleibt sichtbar unter der Bezeichnung (Zustand, kein Hilfetext). lock: Grund der Sperre → Zeile sichtbar,
  // Bedienelemente gesperrt, Schloss; Tooltip über der ganzen Zeile (gesperrte Elemente melden selbst keine Maus).
  _row(label, opts, ...controls) {
    const o = typeof opts === "string" || opts?.nodeType ? { help: opts } : (opts || {});
    const id = `row:${label}`;
    const lt = this._el("span", { class: "lt" }, label);
    const row = this._el("div", { class: `row${o.lock ? " locked" : ""}` },
      this._el("label", {}, lt, o.status ? this._el("span", { class: "sec" }, o.status) : null), ...controls);
    if (!o.lock) { if (o.help) lt.append(this._info(id, o.help)); return row; }
    const content = this._el("div", {}, this._el("b", {}, this._t("Gesperrt")), o.lock);
    if (o.help) content.append(this._el("div", { style: "margin-top:6px;opacity:.85" }, o.help.nodeType ? o.help.cloneNode(true) : o.help));
    const ico = this._icon("lock", "mdi:lock-outline", "🔒", id);
    lt.append(ico);
    this._tip(row, content, id, ico);
    for (const c of row.querySelectorAll("input, select, button:not(.eye), ha-switch")) c.disabled = true;
    return row;
  }

  // --- Tooltips (ab 0.52.0): ein gemeinsames, festes Element über allem; nach _render() am neuen Anker wieder zeigen ---
  _icon(kind, mdi, fallback, id) {
    const e = this._el("span", { class: `ico ${kind}`, tabindex: "0", "data-tip": id });
    if (customElements.get("ha-icon")) { const i = document.createElement("ha-icon"); i.icon = mdi; e.append(i); } else e.append(fallback);
    return e;
  }

  _info(id, content, onopen) {
    const e = this._icon("info", "mdi:information-outline", "ⓘ", id);
    this._tip(e, onopen ? this._t("{0} Antippen: ausführliche Hilfe.", content) : content, id, e);
    // Touch: Antippen zeigt/verbirgt; nicht an Klapp-Kopfzeilen weiterreichen. ab 0.60.0b5 (HP-111): mit onopen große Hilfe
    e.addEventListener("click", (ev) => { ev.stopPropagation(); ev.preventDefault(); if (onopen) { this._hideTip(); onopen(); } else this._tipId === id ? this._hideTip() : this._showTip(id); });
    return e;
  }

  _tip(el, content, id, anchor) {
    this._tips = this._tips || new Map();
    // gleiche ID mehrfach (z. B. Zeile in zugeklappter Karte): alle merken, gezeigt wird der sichtbare Anker
    const prev = this._tips.get(id);
    const t = { content, anchor, el, alt: prev ? [...prev.alt, prev] : [] };
    this._tips.set(id, t);
    el.addEventListener("mouseenter", () => this._showTip(id));
    el.addEventListener("mouseleave", () => this._hideTip(id));
    if (anchor === el) { el.addEventListener("focus", () => this._showTip(id)); el.addEventListener("blur", () => this._hideTip(id)); }
  }

  _showTip(id, retry) {
    const t = this._tips?.get(id);
    if (!t || !t.anchor.isConnected) return this._hideTip();
    // ab 0.59.0b5: Anker nach Neuzeichnen noch ohne Layout (0×0) -> nicht links oben anzeigen, einen Frame später erneut
    let a = t.anchor.getBoundingClientRect();
    if (!a.width && !a.height) {
      const v = t.alt.find((x) => x.anchor.isConnected && x.anchor.getBoundingClientRect().width);
      if (v) { t.anchor = v.anchor; t.content = v.content; t.el = v.el; a = t.anchor.getBoundingClientRect(); }
    }
    if (!a.width && !a.height) {
      if (this._tipEl) this._tipEl.style.display = "none";
      if (!retry) { this._tipId = id; requestAnimationFrame(() => { if (this._tipId === id) this._showTip(id, true); }); }
      else this._tipId = null;
      return;
    }
    let box = this._tipEl;
    if (!box || !box.isConnected) { box = this._tipEl = this._el("div", { class: "tooltip", role: "tooltip" }); this.shadowRoot.append(box); }
    box.replaceChildren(typeof t.content === "string" ? t.content : t.content.cloneNode(true));
    box.style.display = "block";
    this._tipId = id;
    const r = a;
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`;
    box.style.top = `${r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8}px`;
  }

  _hideTip(id) {
    if (id && this._tipId !== id) return;
    this._tipId = null;
    if (this._tipEl) this._tipEl.style.display = "none";
  }

  // --- Abhängigkeiten (ab 0.52.0): Wert einer Einstellung (ohne Entität aus d.settings, sonst Entitätszustand) ---
  _val(d, key) {
    if ((d.panel_only || []).includes(key)) return d.settings?.[key]?.available ? d.settings[key].value : undefined;
    const st = this._st(d, key);
    if (!st || ["unavailable", "unknown"].includes(st.state)) return undefined;
    return st.entity_id.startsWith("switch.") ? st.state === "on" : st.state;
  }

  // Grund, warum key gerade nicht wirkt (null = frei). Unbekannte Werte sperren nicht.
  // ab 0.59.0: Wecken, Startseite und automatische Helligkeit hängen nicht mehr an „Automatisch ausschalten“.
  _lock(d, key) {
    const feat = (f, name) => (d.off || []).includes(f) ? this._t("{0} ist unter Funktionen › Hardware abgewählt.", name) : null;
    switch (key) {
      case "proximity_action": return feat("proximity", this._t("Der Näherungssensor"));
      case "auto_brightness": return feat("lux", this._t("Der Lichtsensor"));
      case "lux_dark": case "lux_bright":
        return this._lock(d, "auto_brightness");  // ab 0.64.0 (R3): ohne Auto-Helligkeit ausgeblendet statt gesperrt
      default: return null;
    }
  }

  // Sperrgrund für „nicht verfügbar“
  _offReason(d, key) {
    if (key === "theme_mode") return this._t("Nur bei Themes mit Hell- und Dunkel-Variante.");
    return d.online ? this._t("Gerade nicht verfügbar.") : this._t("Nicht verfügbar: Display getrennt.");
  }

  // ab 0.60.0: Zahlenfeld einheitlich (gleiche Breite wie Auswahlfelder, Einheit im Feld)
  _num(value, { min, max, step, unit, disabled } = {}, onchange) {
    return this._el("span", { class: "num" }, this._el("input", { type: "number", min, max, step, value: value ?? "", disabled: !!disabled,
      onchange: (ev) => { if (ev.target.value !== "") onchange(Number(ev.target.value)); } }), unit ? this._el("span", { class: "unit" }, unit) : null);
  }

  _select(value, options, onchange) {
    return this._el("select", { onchange: (ev) => onchange(ev.target.value) },
      options.map(([v, l]) => this._el("option", { value: v, selected: v === value }, l)));
  }

  // ab 0.63.0b3: Grund der Overlays nach der Textfarbe des Themes statt nach dem HA-Modus – Themes wie visionOS haben
  // auch im Hellmodus hellen Text auf dunklem Glas; heller Grund machte die Fenster dort unlesbar
  _darkText() {
    const c = getComputedStyle(this).getPropertyValue("--primary-text-color").trim();
    const m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    let rgb = null;
    if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]; rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
    else { const r = c.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/); if (r) rgb = r.slice(1, 4).map(Number); }
    if (!rgb) return !!this._hass?.themes?.darkMode;
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255 > 0.5;
  }

  // ab 0.63.0b2: Unteroption einer Zeile (eingerückt mit Linie); null bleibt null
  _sub(el) { el?.classList.add("sub"); return el; }

  // ab 0.63.0b2: Mehrfachauswahl (Aufklappliste mit Häkchen, mind. ein Eintrag); offen/zu bleibt beim Neuzeichnen
  _multi(key, values, options, onchange) {
    const open = this._multiOpen || (this._multiOpen = new Set());
    const sel = new Set(values);
    const label = options.filter(([v]) => sel.has(v)).map(([, l]) => l).join(", ") || this._t("– wählen –");
    const det = this._el("details", { class: "multi", ontoggle: () => { det.open ? open.add(key) : open.delete(key); } },
      this._el("summary", { title: label }, label),
      this._el("div", { class: "list" }, options.map(([v, l]) => this._el("label", {}, this._el("input", { type: "checkbox", checked: sel.has(v),
        onchange: (ev) => { const next = options.map(([x]) => x).filter((x) => (x === v ? ev.target.checked : sel.has(x))); if (next.length) onchange(next); else ev.target.checked = true; } }), l))));
    det.open = open.has(key);
    return det;
  }

  // ab 0.63.0: Segmentauswahl (wenige gleichrangige Möglichkeiten oben in einer Karte, z. B. Schoner-Inhalt, Fotoquelle)
  // ab 0.64.0 (Bedienkonzept R2): small = kleine Segmentauswahl in der Zeile (Breite --ctl) statt Hauptwahl über die ganze Karte
  _seg(value, options, onchange, small = false) {
    return this._el("div", { class: `seg${small ? " sm" : ""}`, role: "radiogroup" }, options.map(([v, l]) => this._el("button", { class: v === value ? "on" : "",
      role: "radio", "aria-checked": String(v === value), title: l, onclick: () => { if (v !== value) onchange(v); } }, l)));
  }

  // ab 0.64.0 (R2): 1 aus 2–3 kurzen Werten = kleines Segment, sonst Auswahlfeld
  _pick(value, options, onchange, disabled = false) {
    const short = options.length >= 2 && options.length <= 3 && options.every(([, l]) => String(l).length <= (options.length === 2 ? 14 : 10));
    if (!short || options.every(([v]) => v !== value)) { const s = this._select(value, options, onchange); s.disabled = !!disabled; return s; }
    const seg = this._seg(value, options, onchange, true);
    if (disabled) for (const b of seg.children) b.disabled = true;
    return seg;
  }

  // ab 0.64.0 (R2): Uhrzeit in gleicher Breite wie alle Werte
  _time(value, onchange) {
    return this._el("span", { class: "num" }, this._el("input", { type: "time", value: value || "", onchange: (ev) => { if (ev.target.value) onchange(ev.target.value); } }));
  }

  // ab 0.64.0 (R4): Freitext mit kontextabhängigem Knopf – „Speichern“ (bzw. add) bei geändertem Text, „Löschen“ wenn ein Wert
  // hinterlegt und das Feld geleert ist, sonst kein Knopf. onsave("") löscht.
  _text(value, { placeholder, type = "text", add } = {}, onsave) {
    const cur = value || "";
    const input = this._el("input", { type, value: add ? "" : cur, placeholder: placeholder || "", autocomplete: "off" });
    const btn = this._el("button", { class: "t", onclick: () => { const x = input.value.trim(); onsave(x); } });
    const mode = () => {
      const x = input.value.trim();
      const changed = add ? !!x : x !== cur;
      const del = !add && !x && !!cur;
      btn.textContent = add ? this._t("Hinzufügen") : del ? this._t("Löschen") : this._t("Speichern");
      btn.classList.toggle("danger", del);
      btn.style.display = changed ? "" : "none";
    };
    input.addEventListener("input", mode);
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && btn.style.display !== "none") btn.click(); });
    mode();
    return this._el("div", { class: "pxk" }, input, btn);
  }

  // ab 0.64.0 (R1/R3): Gruppenzeile über zusammengehörigen Schaltern statt einer Zeile ohne Steuerelement
  _group(title, help) {
    const t = this._el("div", { class: "grp" }, this._el("span", {}, title));
    if (help) t.append(this._info(`grp:${title}`, help));
    return t;
  }

  // ab 0.64.0 (R5): eine Rückmeldung für alles – kurzer Hinweis unten, Fehler bleiben länger stehen
  _toast(text, err = false) {
    if (!text) return;
    clearTimeout(this._toastTimer);
    this._toastMsg = { text: String(text), err };
    this._renderToast();
    this._toastTimer = setTimeout(() => { this._toastMsg = null; this._renderToast(); }, err ? 7000 : 2500);
  }

  _renderToast() {
    const r = this.shadowRoot;
    if (!r) return;
    r.querySelector(".toast")?.remove();
    const m = this._toastMsg;
    if (!m) return;
    r.append(this._el("div", { class: `toast${m.err ? " err" : ""}${this._darkText() ? " dark" : ""}`, role: "status" },
      this._el("span", { class: "tm" }, m.err ? "!" : "✓"), this._el("span", { class: "tt" }, m.text),
      this._el("button", { class: "x", title: this._t("Schließen"), "aria-label": this._t("Schließen"), onclick: () => { this._toastMsg = null; this._renderToast(); } }, "✕")));
  }

  // ab 0.56.5: „?“ rechts in der Titelleiste, öffnet Doku/Wiki auf GitHub in neuem Tab
  _help() {
    // ab 0.60.0b5 (HP-111): öffnet die Seitenhilfe (Aufbau, Ansicht-Schalter, Link ins Wiki)
    const a = this._el("button", { class: "help", title: this._t("Hilfe und Ansicht"), "aria-label": this._t("Hilfe und Ansicht"), onclick: () => this._pageHelp() });
    if (customElements.get("ha-icon")) { const i = document.createElement("ha-icon"); i.icon = "mdi:help-circle-outline"; a.append(i); } else a.append("?");
    return a;
  }

  _render() {
    this.setAttribute("lang", this._language);
    const r = this.shadowRoot;
    const tip = this._tipId;
    this._tips = new Map();
    r.innerHTML = "";
    this._tipEl = null;
    queueMicrotask(() => { if (this._waitBox && !this._waitBox.isConnected) r.append(this._waitBox); });
    queueMicrotask(() => { this._tipId = null; if (tip) this._showTip(tip); });
    queueMicrotask(() => this._renderToast());
    r.append(this._el("style", {}, css));
    // Seitenmenü-Knopf nur schmal (Handy), wie in HA; breit bleibt die Seitenleiste ohnehin sichtbar
    const menu = this._narrow ? this._el("button", { class: "menu", title: this._t("Menü"),
      onclick: () => this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })) }, "☰") : null;
    const ds = this._data?.displays || [];
    r.append(this._el("div", { class: "header" }, this._el("div", { class: "toolbar" }, menu, this._el("div", { class: "title" }, "HA Panel"),
      this._el("div", { class: "tabs" }, ds.map((d) => this._el("div", {
        class: `tab${d.id === this._sel ? " on" : ""}`, title: this._t("{0} – ziehen zum Umsortieren", d.name), "data-id": d.id,
        onpointerdown: (ev) => this._dragStart(ev),
        onclick: () => { if (this._dragged) return; this._sel = d.id; this._resetDraft(); this._msg = ""; this._render(); },
      }, d.area || d.name, d.online ? null : this._el("span", { class: "off" }, this._t("· getrennt"))))), this._languageControl(), this._help())));
    const ui = this._uiOpt();
    const w = this._el("div", { class: `wrap${ui.help ? "" : " nohelp"}${ui.ents ? " ents" : ""}` });
    r.append(w);
    queueMicrotask(() => {
      r.querySelector(".modalbg")?.remove();  // ab 0.64.0: zwei Neuzeichnungen im selben Takt hängten das Fenster doppelt an
      const m = this._modalEl();
      if (!m) return;
      r.append(m);
      const f = m.querySelector("[data-autofocus]");
      ((!this._modalFocused && f) || m.querySelector(".modal")).focus({ preventScroll: true }); this._modalFocused = true;
    });
    if (!this._modal) this._modalFocused = false;
    if (!this._data) { w.append(this._card("HA Panel", null, this._el("div", { class: "muted" }, this._msg || this._t("Lädt …")))); return; }
    if (!ds.length) { w.append(this._card("HA Panel", null, this._t("Noch kein Display eingerichtet."))); return; }
    const d = this._dev;
    this._lastSig = this._sig();
    this._stale = false;
    // ab 0.60.0: Bereichs-Reiter statt aller Karten auf einer Seite; je Bereich zwei Spalten
    const area = this._areaKey();
    r.querySelector(".header").append(this._el("div", { class: "areas", role: "tablist" }, this._labels.AREAS.map(([k, l]) => this._el("div", {
      class: `area${k === area ? " on" : ""}`, role: "tab", tabindex: "0", onclick: () => this._go(k),
      onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._go(k); } } }, l))));
    const [left, right] = {
      overview: () => this._areaOverview(d), screen: () => this._areaScreen(d),
      thermostat: () => this._thermostat(d), features: () => this._areaFeatures(d), system: () => this._areaSystem(d),
    }[area]();
    w.append(this._statusBar(d), this._el("div", { class: "col" }, ...left.filter(Boolean)), this._el("div", { class: "col" }, ...right.filter(Boolean)));
    if (area === "thermostat") { const bar = this._saveBar(d); if (bar) { r.append(bar); w.style.paddingBottom = "72px"; } }
    if (!this._focusOut) {
      this._focusOut = true;
      this.shadowRoot.addEventListener("focusout", () => setTimeout(() => { if (this._stale && !this.shadowRoot.activeElement) this._render(); }, 0));
    }
  }

  // Statuspillen über jedem Bereich (wieder ab 0.60.0b5), am Ende Knopf zur Geräteseite in HA
  _statusBar(d) {
    const box = this._el("div", { class: "badges" });
    box.append(this._el("div", { class: `badge${d.online ? "" : " bad"}` }, this._el("span", { class: "k" }, d.name || this._t("Display")), d.online ? this._t("verbunden") : this._t("getrennt")));
    if (d.app_version) box.append(this._el("div", { class: "badge" }, this._el("span", { class: "k" }, "App"), d.app_version));
    if (this._data?.version) box.append(this._el("div", { class: "badge" }, this._el("span", { class: "k" }, "Integration"), this._data.version));
    for (const [k, l] of this._labels.DIAGNOSE.slice(1)) {
      const st = this._st(d, k);
      if (st && !["unavailable", "unknown"].includes(st.state)) box.append(this._el("div", { class: "badge" }, this._el("span", { class: "k" }, l), this._fmt(st)));
    }
    const pr = d.settings?.problems;
    if (pr?.available && pr.value != null) box.append(this._el("div", { class: `badge${Number(pr.value) ? " bad" : ""}`, title: this._t("Details: System › Diagnose"),
      onclick: () => this._go("system") }, this._el("span", { class: "k" }, this._t("Befunde")), String(pr.value)));
    if (d.ha_device) box.append(this._el("button", { class: "badge link", title: this._t("Geräteseite in Home Assistant öffnen"),
      onclick: () => { history.pushState(null, "", `/config/devices/device/${d.ha_device}`); window.dispatchEvent(new CustomEvent("location-changed")); } },
    d.app === "stargate" ? this._t("Shelly-Gerät öffnen") : this._t("Gerät öffnen"), this._el("span", { class: "car" }, "›")));
    return box;
  }

  // --- Entitäten des Displays (HP-091) ---
  _st(d, key) { const id = d.entities?.[key]; return id ? this._hass.states[id] : undefined; }

  _optionLabel(key, value, state) {
    const labels = key === "theme_mode" ? this._labels.MODE_LABEL
      : key === "update_channel" ? this._labels.CHANNEL_LABEL
      : ["proximity_action", "notification_action"].includes(key) ? this._labels.PROX_LABEL : null;
    if (labels?.[value]) return labels[value];
    if (key === "theme" && value === "system") return this._t("Vom Backend gewählt");
    if (key === "theme" && value === "default") return this._t("Standard");
    return state ? this._fmt(state, value) : value;
  }

  _fmt(st, value) {
    try { if (this._hass.formatEntityState) return value === undefined ? this._hass.formatEntityState(st) : this._hass.formatEntityState(st, value); } catch (e) { /* ältere HA */ }
    const v = value === undefined ? st.state : value;
    return st.attributes.unit_of_measurement && value === undefined ? `${v} ${st.attributes.unit_of_measurement}` : v;
  }

  async _svc(domain, service, entity_id, data = {}) {
    const w = entity_id && entity_id.startsWith("button.") && /neu|restart|reboot/.test(entity_id) ? this._wait(this._t("Befehl wird gesendet …"))
      : this._wait(null);
    try { await this._hass.callService(domain, service, { entity_id, ...data }); this._msgEnt = ""; w.ok(); }
    catch (e) { w.fail(e.message || e); this._msgEnt = this._t("Fehler: {0}", e.message || e); this._render(); }
  }

  // --- HP-111 (ab 0.60.0b5): Ansicht-Optionen, Overlay-Fenster, ausführliche Hilfen mit Grafik, Auswirkungen ---
  // Ansicht je Browser: help = Info-Symbole, ausführliche Hilfen und Auswirkungs-Hinweise; ents = Entitäts-Symbole an den Einstellungen
  _uiOpt() {
    if (!this._uiState) {
      let o = {};
      try { o = JSON.parse(localStorage.getItem("hapanel.ui") || "{}") || {}; } catch (e) { /* ohne Speicher */ }
      this._uiState = { help: o.help !== false, ents: o.ents !== false };
    }
    return this._uiState;
  }

  _setUi(key, value) {
    const o = this._uiOpt();
    o[key] = value;
    try { localStorage.setItem("hapanel.ui", JSON.stringify(o)); } catch (e) { /* ohne Speicher */ }
    this._render();
  }

  // Overlay-Fenster: { title, body: () => [Knoten], wide }. Schließen: ✕, Klick daneben, Escape.
  _openModal(m) { this._modal = m; this._hideTip(); this._render(); }

  _closeModal() { if (!this._modal) return; this._modal = null; if (this._media) { this._media = null; this._pickOpen = false; } this._render(); }

  _modalEl() {
    const m = this._modal;
    if (!m) return null;
    const box = this._el("div", { class: `modal${m.wide ? " wide" : ""}${this._darkText() ? " dark" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": m.title, tabindex: "-1",
      onclick: (ev) => ev.stopPropagation() },
    this._el("div", { class: "modal-head" }, this._el("span", { class: "modal-title" }, m.title),
      this._el("button", { class: "x", title: this._t("Schließen"), "aria-label": this._t("Schließen"), onclick: () => this._closeModal() }, "✕")),
    this._el("div", { class: "modal-body" }, ...m.body()));
    return this._el("div", { class: "modalbg", onclick: () => this._closeModal() }, box);
  }

  // Grafik aus eigenem SVG-Text (nur Zahlen und feste Wörter, keine Benutzertexte)
  _svgText(message, ...values) {
    return this._t(message, ...values).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  _svg(markup) { const e = this._el("div", { class: "gfx" }); e.innerHTML = markup; return e; }

  _effect(text) { return text ? this._el("div", { class: "effect" }, text) : null; }

  // Sekunden lesbar: 45 s, 5 min, 1 h 30 min
  _dur(s) {
    s = Number(s);
    if (!Number.isFinite(s)) return "–";
    if (s < 60) return `${s} s`;
    if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
    const m = Math.round((s % 3600) / 60);
    return `${Math.floor(s / 3600)} h${m ? ` ${m} min` : ""}`;
  }

  _numVal(d, key) { const v = this._val(d, key); return v == null || v === "" ? null : Number(v); }

  // Seitenhilfe (Fragezeichen oben rechts): Aufbau, Bereiche, Ansicht-Schalter, Wiki
  _pageHelp() {
    const o = this._uiOpt();
    this._openModal({ title: this._t("HA Panel – Hilfe"), wide: true, body: () => [
      this._el("p", {}, this._t("Hier stellst du jedes Display einzeln ein: oben das Display wählen, darunter den Bereich. Änderungen gelten sofort, nur das Thermostat wird gesammelt gespeichert.")),
      this._svg(this._gfxPage()),
      this._el("table", { class: "htab" }, ...this._labels.AREAS.map(([k, l]) => this._el("tr", {}, this._el("th", {}, l), this._el("td", {}, this._labels.AREA_HELP[k] || "")))),
      this._el("h3", {}, this._t("Ansicht")),
      this._row(this._t("Hilfen an den Funktionen"), { status: this._t("Info-Symbole, ausführliche Hilfen mit Grafik und Hinweise, was eine Einstellung bewirkt") },
        this._toggle(o.help, (v) => this._setUi("help", v))),
      this._row(this._t("Entitäts-Schalter"), { status: this._t("Symbol an den Einstellungen: auch als Entität in HA anlegen, z. B. für Automationen") },
        this._toggle(o.ents, (v) => this._setUi("ents", v))),
      this._el("p", {}, this._el("a", { href: HELP_URL, target: "_blank", rel: "noopener noreferrer" }, this._t("Ausführliche Anleitung im Wiki (GitHub)"))),
    ] });
  }

  // Ausführliche Hilfe je Karte (Titel = Kartentitel); null = nur Tooltip
  _cardHelp(title, d) {
    const P = (t) => this._el("p", {}, t);
    const t = this._draft || d?.thermostat || {};
    switch (title) {
      case this._t("Zeitablauf"): return [P(this._t("Ohne Berührung läuft das Display diese Stufen ab. Jede Berührung, Annäherung oder Mitteilung (je nach „Aufwecken“) setzt die Zeit zurück.")),
        this._svg(this._gfxTimeline(d)),
        P(this._t("Bildschirmschoner: zeigt Uhr, Fotos oder eine Dashboard-Seite. Automatisch ausschalten: danach geht der Bildschirm aus; mit Schoner zählt die Zeit ab Beginn des Schoners.")),
        P(this._t("Automationen können jederzeit eingreifen: Licht „Bildschirm“ aus = Bildschirm aus, an = Dashboard; Schalter „Bildschirmschoner“ an = Schoner sofort und gehalten."))];
      case this._t("Aufwecken"): return [P(this._t("Was ein dunkles oder schonendes Display wieder holt. Ein Tippen beim Wecken löst nichts aus; Wischen wirkt sofort.")),
        this._svg(this._gfxWake()),
        P(this._t("Annäherung und Mitteilung: „Bildschirmschoner“ holt den dunklen Bildschirm in den Schoner (ein laufender Schoner bleibt), „Dashboard“ beendet auch den Schoner. Wichtige Mitteilungen wecken immer ins Dashboard, unwichtige nie."))];
      case this._t("Helligkeit"): return [P(this._t("Automatische Helligkeit folgt dem Lichtsensor des Displays: bis „Dunkel bis“ minimale Helligkeit, ab „Hell ab“ volle, dazwischen stufenlos.")),
        this._svg(this._gfxLux(this._numVal(d, "lux_dark") ?? 5, this._numVal(d, "lux_bright") ?? 300)),
        P(this._t("Ohne Automatik bleibt die Helligkeit fest; einstellen über das Licht „Bildschirm“ in HA oder am Display."))];
      case this._t("Bildschirmschoner"): return [P(this._t("Der Schoner ersetzt nach der Wartezeit das Dashboard. Inhalt: Uhr mit Infos, Fotos mit Uhr oder eine eigene Dashboard-Seite. Eine Berührung führt zurück zum Dashboard.")),
        this._svg(this._gfxTimeline(d)),
        P(this._t("Wann er kommt und wann der Bildschirm danach ausgeht, steht unter Bildschirm › Zeitablauf. Info-Entitäten zeigen z. B. den nächsten Termin, offene Aufgaben oder Sensorwerte; Mediaplayer erscheinen nur, während etwas spielt."))];
      case this._t("Thermostat"): return [P(this._t("Das Display regelt selbst, auch ohne HA: Es misst mit dem gewählten Sensor und schaltet das Relais der Heizung.")),
        this._svg(this._gfxThermo(t)),
        P(this._t("Die Schaltschwelle verhindert ständiges Schalten: Größer = seltener, aber größere Schwankung. Eingeschaltet wird höchstens einmal pro Minute, ausgeschaltet sofort.")),
        P(this._t("Abwesend hält die Abwesend-Temperatur, bis es aufgehoben wird. „Ohne HA eigenständig“ zeigt nach 1 Minute ohne HA nur noch das Thermostat."))];
      case this._t("Temperaturen"): case this._t("Zeitplan"): return [P(this._t("Der Zeitplan besteht aus Blöcken je Wochentag (Komfort, Eco, Nacht). Außerhalb der Blöcke gilt die gewählte Voreinstellung. Die Temperaturen der Voreinstellungen stehen unter „Temperaturen“.")),
        this._svg(this._gfxDay(t)),
        P(this._t("Tag oder Balken antippen zum Bearbeiten. Alternativ liest das Display einen Zeitplan-Helfer aus HA (Zusatzdaten „preset: comfort|eco|sleep“)."))];
      case this._t("Live-Badges"): return [P(this._t("Live-Aktivitäten (z. B. Waschmaschine, Wiedergabe) erscheinen am Rand als Leuchtbalken. Weggewischt landen sie als leuchtendes Badge in der Badge-Leiste der Ansicht.")),
        this._svg(this._gfxBadges(d?.badges?.pos || "center")),
        P(this._t("Einsortieren: wo das Live-Badge zwischen den vorhandenen Badges steht – links vor dem ersten, mittig oder rechts nach dem letzten. Anzeigen auf: alle Seiten oder nur ausgewählte. Badge-Leiste einblenden: hat eine Seite keine Badges, wird eine Leiste nur für Live-Badges eingeblendet (ohne Aktivität unsichtbar)."))];
      case this._t("Sprachassistent"): return [P(this._t("Das Display hört lokal auf das Aktivwort und schickt erst danach die Sprache an den Assistenten in HA (Einstellungen › Sprachassistenten). Welcher Assistent antwortet, legt die Entität „Assistent“ des Displays fest.")),
        P(this._t("Empfindlichkeit: höher erkennt leiser und weiter weg, löst aber öfter versehentlich aus."))];
      case this._t("Hardware"): return [P(this._t("Abgewählte Funktionen liest das Display nicht mehr, und ihre Entitäten verschwinden aus HA. Das spart Last und hält das Gerät übersichtlich.")),
        P(this._t("Ein Relais, das das Thermostat schaltet, bleibt gesperrt. Bluetooth-Proxy: das Display leitet Bluetooth-Pakete an HA weiter (ESPHome), danach in HA unter Entdeckt hinzufügen."))];
      default: return null;
    }
  }

  // --- Grafiken (SVG, Farben aus dem HA-Theme) ---
  _gfxTimeline(d) {
    const sv = d?.saver || {};
    const auto = this._val(d, "auto_off");
    const off = this._numVal(d, "screen_saver_delay");
    const segs = [[this._t("Dashboard"), "var(--primary-color)"]];
    if (sv.enabled) segs.push([this._t("Schoner"), "var(--state-climate-auto-color, #8e44ad)"]);
    if (auto !== false) segs.push([this._t("Aus"), "var(--secondary-text-color)"]);
    const times = [];
    if (sv.enabled) times.push(this._t("nach {0}", this._dur(sv.after)));
    if (auto !== false && off != null) times.push(sv.enabled ? `+ ${this._dur(off)}` : this._t("nach {0}", this._dur(off)));
    const w = 520 / segs.length;
    let x = 20, out = "";
    segs.forEach(([l, c], i) => {
      out += `<rect x="${x}" y="20" width="${w - 8}" height="40" rx="8" fill="${c}" fill-opacity="${l === this._t("Aus") ? 0.25 : 0.18}" stroke="${c}"/>`
        + `<text x="${x + (w - 8) / 2}" y="45" text-anchor="middle" font-size="14" fill="var(--primary-text-color)">${this._svgText(l)}</text>`;
      if (i > 0) out += `<text x="${x - 4}" y="80" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">${this._svgText(times[i - 1] || "")}</text>`
        + `<path d="M${x - 4} 62v6" stroke="var(--secondary-text-color)"/>`;
      x += w;
    });
    if (segs.length === 1) out += `<text x="280" y="80" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">${this._svgText("bleibt an, bis eine Automation schaltet")}</text>`;
    return `<svg viewBox="0 0 560 92" role="img" aria-label="${this._svgText("Ablauf ohne Berührung")}">${out}</svg>`;
  }

  _gfxWake() {
    const box = (x, l) => `<rect x="${x}" y="18" width="140" height="36" rx="8" fill="none" stroke="var(--divider-color)"/><text x="${x + 70}" y="41" text-anchor="middle" font-size="13" fill="var(--primary-text-color)">${this._svgText(l)}</text>`;
    return `<svg viewBox="0 0 560 110" role="img" aria-label="${this._svgText("Aufwecken")}"><defs><marker id="wa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--secondary-text-color)"/></marker></defs>`
      + box(20, this._t("Bildschirm aus")) + box(210, this._t("Schoner")) + box(400, this._t("Dashboard"))
      + `<path d="M160 36H206" stroke="var(--secondary-text-color)" marker-end="url(#wa)"/><path d="M350 36H396" stroke="var(--secondary-text-color)" marker-end="url(#wa)"/>`
      + `<path d="M90 56V84H470V58" fill="none" stroke="var(--primary-color)" marker-end="url(#wa)"/>`
      + `<text x="183" y="14" text-anchor="middle" font-size="11" fill="var(--secondary-text-color)">${this._svgText("Annäherung: Schoner")}</text>`
      + `<text x="373" y="14" text-anchor="middle" font-size="11" fill="var(--secondary-text-color)">${this._svgText("Berührung")}</text>`
      + `<text x="280" y="102" text-anchor="middle" font-size="11" fill="var(--primary-color)">${this._svgText("Berührung oder „Dashboard“: direkt ins Dashboard")}</text></svg>`;
  }

  _gfxLux(dark, bright) {
    return `<svg viewBox="0 0 560 110" role="img" aria-label="${this._svgText("Helligkeit nach Licht")}">`
      + `<path d="M40 80H520" stroke="var(--divider-color)"/><path d="M40 80V14" stroke="var(--divider-color)"/>`
      + `<path d="M40 70H180L360 22H520" fill="none" stroke="var(--primary-color)" stroke-width="2.5"/>`
      + `<text x="180" y="98" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">${Number(dark)} lx</text>`
      + `<text x="360" y="98" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">${Number(bright)} lx</text>`
      + `<text x="110" y="62" text-anchor="middle" font-size="11" fill="var(--secondary-text-color)">${this._svgText("minimal")}</text>`
      + `<text x="440" y="16" text-anchor="middle" font-size="11" fill="var(--secondary-text-color)">${this._svgText("voll")}</text>`
      + `<text x="530" y="84" font-size="11" text-anchor="end" fill="var(--secondary-text-color)">${this._svgText("Licht")}</text></svg>`;
  }

  _gfxThermo(t) {
    const h = Number(t.hysteresis ?? 0.3);
    const tgt = Number(t.presets?.comfort ?? 21);
    const f = (v) => (Math.round(v * 10) / 10).toLocaleString(this._language);
    return `<svg viewBox="0 0 560 150" role="img" aria-label="${this._svgText("Schaltschwelle")}">`
      + `<rect x="40" y="55" width="480" height="40" fill="var(--primary-color)" fill-opacity="0.08"/>`
      + `<path d="M40 75H520" stroke="var(--primary-color)" stroke-dasharray="5 4"/>`
      + `<path d="M40 55H520M40 95H520" stroke="var(--divider-color)"/>`
      + `<path d="M40 120C110 120 130 95 150 95S200 55 240 52S300 50 330 55S380 95 410 98S470 115 520 100" fill="none" stroke="var(--state-climate-heat-color, #ff8100)" stroke-width="2.5"/>`
      + `<text x="44" y="71" font-size="12" fill="var(--primary-color)">${this._svgText("Soll (z. B. Komfort {0} °C)", f(tgt))}</text>`
      + `<text x="516" y="50" text-anchor="end" font-size="12" fill="var(--secondary-text-color)">${this._svgText("Heizung aus ab {0} °C", f(tgt + h))}</text>`
      + `<text x="516" y="112" text-anchor="end" font-size="12" fill="var(--secondary-text-color)">${this._svgText("Heizung ein ab {0} °C", f(tgt - h))}</text>`
      + `<text x="44" y="144" font-size="11" fill="var(--secondary-text-color)">${this._svgText("Schaltschwelle ± {0} °C", f(h))}</text></svg>`;
  }

  _gfxDay(t) {
    const c = { comfort: "var(--state-climate-heat-color, #ff8100)", eco: "var(--state-climate-auto-color, #008000)", sleep: "var(--state-climate-cool-color, #2b9af9)" };
    const blocks = [[0, 6, "sleep"], [6, 8, "comfort"], [8, 17, t.default || "eco"], [17, 22, "comfort"], [22, 24, "sleep"]];
    let out = "";
    for (const [a, b, p] of blocks) out += `<rect x="${40 + a * 20}" y="30" width="${(b - a) * 20}" height="26" fill="${c[p] || c.eco}" fill-opacity="0.8"/>`;
    for (const hh of [0, 6, 12, 18, 24]) out += `<text x="${40 + hh * 20}" y="74" text-anchor="middle" font-size="11" fill="var(--secondary-text-color)">${hh}:00</text>`;
    return `<svg viewBox="0 0 560 84" role="img" aria-label="${this._svgText("Beispieltag")}"><text x="40" y="20" font-size="12" fill="var(--secondary-text-color)">${this._svgText("Beispieltag")}</text>${out}</svg>`;
  }

  _gfxBadges(pos) {
    const at = { start: 0, center: 2, end: 4 }[pos] ?? 2;
    let x = 40, out = "";
    for (let i = 0; i < 5; i++) {
      const live = i === at;
      out += `<rect x="${x}" y="24" width="${live ? 120 : 76}" height="32" rx="16" fill="${live ? "var(--primary-color)" : "var(--secondary-background-color, #e5e5e5)"}" fill-opacity="${live ? 0.25 : 1}" stroke="${live ? "var(--primary-color)" : "none"}" stroke-width="2"/>`
        + `<text x="${x + (live ? 60 : 38)}" y="45" text-anchor="middle" font-size="12" fill="var(--primary-text-color)">${live ? this._t("Live: Wäsche") : "Badge"}</text>`;
      x += (live ? 120 : 76) + 10;
    }
    return `<svg viewBox="0 0 560 72" role="img" aria-label="${this._svgText("Einsortieren")}">${out}</svg>`;
  }

  _gfxPage() {
    let x = 10, out = "";
    for (const [, l] of this._labels.AREAS) {
      const w = l.length * 8 + 24;
      out += `<rect x="${x}" y="14" width="${w}" height="30" rx="15" fill="none" stroke="var(--divider-color)"/><text x="${x + w / 2}" y="34" text-anchor="middle" font-size="12" fill="var(--primary-text-color)">${this._svgText(l)}</text>`;
      x += w + 8;
    }
    return `<svg viewBox="0 0 ${x + 2} 56" role="img" aria-label="${this._svgText("Bereiche")}">${out}</svg>`;
  }

  // --- Entitätsauswahl (ab 0.60.0b5): Knopf wie ein Auswahlfeld, Liste mit Suche im Overlay ---
  _entityBtn(value, { domains, filter, label, clear } = {}, onpick) {
    const st = this._hass.states;
    const name = (id) => st[id]?.attributes?.friendly_name || id;
    return this._el("button", { class: "selbtn", title: value || "", onclick: () => this._openModal({ title: label || this._t("Entität wählen"),
      body: () => this._entityList({ domains, filter, value, clear }, (x) => { this._modal = null; this._render(); onpick(x); }) }) },
    this._el("span", { class: "sl" }, value ? name(value) : (label || this._t("– wählen –"))), this._el("span", { class: "car" }, "▾"));
  }

  _entityList({ domains, filter, value, clear }, pick) {
    const st = this._hass.states;
    const name = (id) => st[id]?.attributes?.friendly_name || id;
    const all = Object.keys(st).filter((e) => (!domains || domains.includes(e.split(".")[0])) && (!filter || filter(e)))
      .sort((a, b) => name(a).localeCompare(name(b)));
    const list = this._el("div", { class: "elist", role: "listbox" });
    const draw = (q) => {
      const ql = q.trim().toLowerCase();
      const hits = all.filter((e) => !ql || name(e).toLowerCase().includes(ql) || e.includes(ql)).slice(0, 200);
      list.replaceChildren(...hits.map((e) => this._el("div", { class: `eitem${e === value ? " sel" : ""}`, role: "option", tabindex: "0",
        onclick: () => pick(e), onkeydown: (ev) => { if (ev.key === "Enter") pick(e); } }, this._el("div", {}, name(e)), this._el("div", { class: "eid" }, e))));
      if (!hits.length) list.append(this._el("div", { class: "muted" }, this._t("Keine Treffer")));
    };
    draw("");
    const input = this._el("input", { type: "search", class: "esearch", placeholder: this._t("Suchen in {0} Entitäten …", all.length), "data-autofocus": "1",
      oninput: (ev) => draw(ev.target.value) });
    return [input, clear ? this._el("button", { class: "t", onclick: () => pick("") }, clear) : null, list];
  }

  // --- Bereiche (ab 0.60.0) ---
  _areaKey() {
    if (!this._area) {
      const h = (location.hash || "").slice(1);
      let s = null;
      try { s = localStorage.getItem("hapanel.area"); } catch (e) { /* ohne Speicher */ }
      const ok = (k) => this._labels.AREAS.some(([a]) => a === k);
      const old = (k) => (k === "saver" ? "screen" : k);  // „saver“ (bis 0.63.0) liegt jetzt unter Bildschirm
      this._area = ok(old(h)) ? old(h) : ok(old(s)) ? old(s) : "overview";  // „look“ (bis 0.61.0b9) gibt es nicht mehr → Übersicht
    }
    return this._area;
  }

  _go(area) {
    if (area === this._area) return;
    this._area = area;
    this._modal = null;
    try { localStorage.setItem("hapanel.area", area); } catch (e) { /* ohne Speicher */ }
    try { history.replaceState(history.state, "", `${location.pathname}${location.search}#${area}`); } catch (e) { /* egal */ }
    this._hideTip();
    this._render();
  }

  // Zeile einer Display-Einstellung nach Schlüssel (Bezeichnung und Hilfe aus ROWS)
  _r(d, key, label) { const [l, h] = this._labels.ROWS[key] || [key]; return this._entRow(d, key, label || l, h); }

  // Karte aus Zeilen; adv = [Schlüssel, Zeilen] für den Aufklapper „Erweitert“. Ohne Zeilen keine Karte.
  _box(title, help, rows, adv) {
    const items = rows.filter(Boolean);
    const a = adv ? this._adv(adv[0], adv[1].filter(Boolean)) : null;
    if (!items.length && !a) return null;
    return this._card(title, help ? { help } : null, ...items, a);
  }

  // „Erweitert“ am Kartenende, zugeklappt; offen/zu je Karte im Browser gemerkt
  _adv(key, rows) {
    if (!rows.length) return null;
    const open = this._advOpen().has(key);
    const head = this._el("div", { class: "adv-head", role: "button", tabindex: "0", "aria-expanded": String(open),
      onclick: () => this._advToggle(key), onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this._advToggle(key); } } },
    this._el("span", {}, this._t("Erweitert")), this._el("span", { class: `chev${open ? " open" : ""}` }, "▶"));
    return this._el("div", { class: `adv${open ? " open" : ""}` }, head, open ? this._el("div", { class: "adv-body" }, ...rows) : null);
  }

  _advOpen() {
    if (!this._advSet) {
      let a = [];
      try { a = JSON.parse(localStorage.getItem("hapanel.adv") || "[]"); } catch (e) { /* ohne Speicher */ }
      this._advSet = new Set(Array.isArray(a) ? a : []);
    }
    return this._advSet;
  }

  _advToggle(key) {
    const s = this._advOpen();
    s.has(key) ? s.delete(key) : s.add(key);
    try { localStorage.setItem("hapanel.adv", JSON.stringify([...s])); } catch (e) { /* ohne Speicher */ }
    this._render();
  }

  // Wert als Text (für Übersicht/Diagnose)
  _txt(d, key) {
    if ((d.panel_only || []).includes(key)) {
      const v = d.settings?.[key];
      if (!v?.available || v.value == null) return null;
      if (typeof v.value === "boolean") return v.value ? this._t("an") : this._t("aus");
      return `${v.value}${v.unit ? ` ${v.unit}` : ""}`;
    }
    const st = this._st(d, key);
    return st && !["unavailable", "unknown"].includes(st.state) ? String(this._fmt(st)) : null;
  }

  _valRow(label, value, help) { return value == null ? null : this._row(label, help ? { help } : null, this._el("span", { class: "val" }, value)); }

  _areaOverview(d) {
    // Verbindung, Versionen und Befunde stehen in den Statuspillen oben; hier nur das Update
    const upd = this._r(d, "app_update");
    const status = upd ? this._card(this._t("Update"), null, upd) : null;
    const now = this._box(this._t("Jetzt"), this._t("Steuerung des Displays. Alles Einstellbare liegt in den Bereichen oben."), [
      this._r(d, "screen"),
      d.saver?.enabled ? this._setRow(d, "saver", this._t("Schoner jetzt"), this._t("An: Schoner sofort zeigen. Von HA (Automation) eingeschaltet wird er gehalten: kein automatisches Ausschalten, nach einer Berührung kehrt er nach „Zeit bis Schoner“ zurück. Aus: Dashboard. Als Entität: Schalter „Bildschirmschoner“ (Symbol rechts).")) : null,
      this._r(d, "restart_app"), this._r(d, "reboot"),
      this._msgEnt ? this._el("div", { class: "err" }, this._msgEnt) : null]);
    // Kurzfassung je Bereich, Antippen öffnet ihn
    const sv = d.saver || {};
    const on = (x) => (x ? this._t("an") : this._t("aus"));
    const autoOff = this._val(d, "auto_off");
    const sum = {
      screen: [sv.enabled ? this._t("Schoner nach {0} s", sv.after) : this._t("kein Schoner"),
        sv.enabled ? ({ clock: this._t("Uhr und Infos"), photos: this._t("Fotos mit Uhr"), dashboard: this._t("Dashboard-Seite") }[sv.content] || sv.content) : null, autoOff === false ? this._t("bleibt an") : autoOff ? this._t("aus nach {0}", this._txt(d, "screen_saver_delay") || "–") : null]
        .filter(Boolean).join(" · "),
      thermostat: d.thermostat?.enabled ? [d.thermo_state?.current != null ? `${d.thermo_state.current} °C` : null, d.thermo_state?.target != null ? this._t("Soll {0} °C", d.thermo_state.target) : null].filter(Boolean).join(" · ") || this._t("an") : this._t("aus"),
      features: [this._t("Sprache {0}", on(d.voice?.enabled)), this._t("Bluetooth-Proxy {0}", this._txt(d, "bt_proxy") || "–")].join(" · "),
      system: [this._t("Kanal {0}", this._labels.CHANNEL_LABEL[d.settings?.update_channel?.value] || "–"), `adb ${this._txt(d, "adb") || "–"}`].join(" · "),
    };
    const nav = this._card(this._t("Bereiche"), null, ...this._labels.AREAS.slice(1).map(([k, l]) => this._el("div", { class: "row nav", role: "button", tabindex: "0",
      onclick: () => this._go(k), onkeydown: (ev) => { if (ev.key === "Enter") this._go(k); } },
    this._el("label", {}, this._el("span", { class: "lt" }, l), sum[k] ? this._el("span", { class: "sec" }, sum[k]) : null), this._el("span", { class: "chev" }, "▶"))));
    // ab 0.61.0b10: Darstellung (Dashboard, Theme) in der Übersicht
    return [[status, now, this._lookCard(d), luxeCard(this, d)], [nav]];
  }

  _areaScreen(d) {
    const sv = d.saver || {};
    const saveSaver = (changes) => this._call({ type: "hapanel/config/saver", device_id: d.id, changes });
    const autoOff = this._val(d, "auto_off");
    const autoBr = this._val(d, "auto_brightness");
    // ab 0.64.0 (R9): Schoner ein/aus nur noch im Kopf der Schoner-Karte; hier nur die Wartezeit bzw. ein Sprung dorthin
    const timing = this._box(this._t("Zeitablauf"), this._t("Ohne Berührung: erst Bildschirmschoner (falls an), dann Bildschirm aus (falls „Automatisch ausschalten“ an)."), [
      this._effect(this._fxTiming(d)),

      this._r(d, "auto_off"),
      autoOff === false ? null : this._sub(this._r(d, "screen_saver_delay"))]);
    const wake = this._box(this._t("Aufwecken"), this._t("Was den Bildschirm aus dem dunklen Zustand oder dem Schoner holt"), [
      this._effect(this._fxWake(d)), this._r(d, "wake_on_touch"), this._r(d, "proximity_action"), this._r(d, "notification_action")]);
    // ab 0.63.0b2: abhängige Werte eingerückt direkt unter ihrem Schalter (statt unter „Erweitert“)
    const light = this._box(this._t("Helligkeit"), null, [this._effect(this._fxLight(d)), this._r(d, "auto_brightness"),
      ...(autoBr === false ? [] : [this._sub(this._r(d, "lux_dark")), this._sub(this._r(d, "lux_bright"))])]);
    // ab 0.64.0: Schoner-Karten rechts im selben Reiter
    const [[saverCard], [photos]] = this._areaSaver(d);
    return [[timing, wake, light], [saverCard, photos]];
  }

  // --- Auswirkungen (HP-111): was die aktuellen Einstellungen bewirken, in einem Satz ---
  _fxTiming(d) {
    const sv = d.saver || {};
    const auto = this._val(d, "auto_off");
    const off = this._numVal(d, "screen_saver_delay");
    if (sv.enabled && auto !== false) return this._t("Ohne Berührung: nach {0} Schoner, {1} Bildschirm aus.", this._dur(sv.after), off != null ? this._t("{0} später", this._dur(off)) : "danach");
    if (sv.enabled) return this._t("Ohne Berührung: nach {0} Schoner. Er bleibt, bis jemand das Display berührt oder eine Automation schaltet.", this._dur(sv.after));
    if (auto !== false) return this._t("Ohne Berührung: nach {0} Bildschirm aus.", off != null ? this._dur(off) : this._t("der Wartezeit"));
    return this._t("Der Bildschirm bleibt an, bis eine Automation ihn ausschaltet.");
  }

  _fxWake(d) {
    const what = { none: "nichts", saver: this._t("Schoner"), on: this._t("Dashboard") };
    const touch = this._val(d, "wake_on_touch");
    const prox = (d.off || []).includes("proximity") ? null : this._val(d, "proximity_action");
    const notif = this._val(d, "notification_action");
    return [touch === false ? this._t("Berührung weckt nicht.") : this._t("Berührung weckt ins Dashboard."),
      prox ? this._t("Annäherung: {0}.", what[prox] || prox) : null, notif ? this._t("Mitteilung: {0}.", what[notif] || notif) : null].filter(Boolean).join(" ");
  }

  _fxLight(d) {
    if ((d.off || []).includes("lux")) return this._t("Lichtsensor abgewählt: feste Helligkeit.");
    if (this._val(d, "auto_brightness") === false) return this._t("Feste Helligkeit, einstellbar über das Licht „Bildschirm“.");
    const a = this._numVal(d, "lux_dark"), b = this._numVal(d, "lux_bright");
    return a != null && b != null ? this._t("Helligkeit folgt dem Licht: bis {0} lx minimal, ab {1} lx voll.", a, b) : this._t("Helligkeit folgt dem Lichtsensor.");
  }

  _fxSaver(v) {
    const what = { clock: this._t("Uhr und Infos"), photos: this._t("Fotos mit Uhr"), dashboard: this._t("eine Dashboard-Seite") }[v.content] || v.content;
    // ab 0.63.0: eine Quelle je Display
    const src = v.photo_source || "weather";
    const empty = (src === "own" && !(v.photos || "").trim()) || (src === "entities" && !(v.photo_entities || []).length);
    const trig = [v.change_phase ? this._t("Tageszeit") : null, v.change_weather ? this._t("Wetter") : null].filter(Boolean);
    const pc = src === "entities" ? (v.entity_layout === "grid" ? "grid" : "interval") : v.change_timer !== false ? "interval" : trig.length ? "weather" : "off";
    const from = { weather: this._t("Wetterfotos"), motif: this._t("Motiv-Fotos"), own: this._t("eigene Fotos"), entities: this._t("Bildentitäten") }[src];
    const photos = v.content === "photos" ? (empty ? this._t(", aber noch keine Quelle gewählt")
      : ` (${from}, ${pc === "grid" ? this._t("als Raster") : pc === "off" ? this._t("ohne Wechsel") : pc === "weather" ? this._t("Wechsel bei {0}", trig.join(", ")) : this._t("Wechsel alle {0}", this._dur(v.photo_interval || 30))})`) : "";
    return this._t("Zeigt nach {0} ohne Berührung {1}{2}. Helligkeit {3}.", this._dur(v.after), what, photos, Number(v.dim) ? `${v.dim} %` : this._t("wie im Dashboard"));
  }

  _fxThermo(d, t) {
    if (!t.enabled) return null;
    const f = (x) => (Math.round(x * 10) / 10).toLocaleString(this._language);
    const h = Number(t.hysteresis ?? 0.3);
    const st = d.thermo_state;
    const now = st && st.current != null && st.target != null ? this._t(" Jetzt {0} °C bei Soll {1} °C: {2}.", f(st.current), f(st.target), st.action === "heating" ? this._t("heizt") : this._t("aus")) : "";
    const unsaved = this._dirty ? this._t(" (gilt nach dem Speichern)") : "";
    return this._t("Schaltet Relais {0} ein, wenn die Temperatur {1} °C unter das Soll fällt, und aus, wenn sie {2} °C darüber liegt{3}.{4}", (t.relay || 0) + 1, f(h), f(h), unsaved, now);
  }

  _fxBadges(d) {
    const b = d.badges || {};
    if (b.enabled === false) return this._t("Weggewischte Live-Aktivitäten bleiben nur als Leuchtbalken am Rand.");
    const pos = { start: this._t("links vor den Badges"), center: this._t("mittig"), end: this._t("rechts nach den Badges") }[b.pos || "center"];
    const views = (b.views || []).length ? this._t("auf {0} Seiten", (b.views || []).length) : this._t("auf allen Seiten");
    return this._t("Weggewischte Live-Aktivitäten erscheinen {0} in der Badge-Leiste, {1}{2}.", pos, views, b.row !== false ? this._t("; fehlt die Leiste, wird sie eingeblendet") : "");
  }

  _areaSaver(d) {
    const v = d.saver || {};
    if (!v.enabled) {
      const card = this._card(this._t("Bildschirmschoner"), { help: this._t("Zeigt nach der Wartezeit Uhr, Fotos oder eine Dashboard-Seite statt des Dashboards.") });
      this._headToggle(card, false, (on) => this._call({ type: "hapanel/config/saver", device_id: d.id, changes: { enabled: on } }));
      return [[card], []];
    }
    return this._saver(d);
  }

  _lookCard(d) {
    return this._box(this._t("Dashboard"), null, [this._r(d, "dashboard"), this._r(d, "home_on_wake"), this._r(d, "theme"), this._r(d, "theme_mode")],
      ["look-dash", [this._r(d, "header"), this._r(d, "zoom")]]);
  }

  // ab 0.61.0b10: Live-Badges unter Funktionen
  _areaFeatures(d) { return [[this._liveBadges(d), this._voice(d)], [this._gestures(d), this._features(d)]]; }

  _areaSystem(d) {
    const upd = this._box(this._t("Updates"), null, [this._r(d, "app_update"), this._r(d, "update_channel"),
      this._msgEnt ? this._el("div", { class: "err" }, this._msgEnt) : null]);
    const diag = this._box(this._t("Diagnose"), null, [
      ...this._labels.DIAGNOSE.slice(1).map(([k, l]) => this._valRow(l, this._txt(d, k))),
      this._r(d, "problems"), this._r(d, "reset_ignored")]);
    const [remote, danger] = this._system(d);
    return [[upd, diag], [remote, danger]];
  }

  _entRow(d, key, label, help) {
    if ((d.panel_only || []).includes(key)) return this._setRow(d, key, label, help);
    const st = this._st(d, key);
    if (!st) return null;
    const id = st.entity_id;
    const off = st.state === "unavailable";
    const dom = id.split(".")[0];
    let ctl, status = null;
    if (dom === "switch") ctl = this._toggle(st.state === "on", (on) => this._svc("switch", on ? "turn_on" : "turn_off", id), off);
    else if (dom === "select") {
      ctl = this._choose(key, st.state, (st.attributes.options || []).map((o) => [o, this._optionLabel(key, o, st)]), (v) => this._svc("select", "select_option", id, { option: v }), off);
    } else if (dom === "number") {
      const a = st.attributes;
      ctl = this._num(off ? "" : st.state, { min: a.min, max: a.max, step: a.step, unit: a.unit_of_measurement, disabled: off },
        (x) => this._svc("number", "set_value", id, { value: x }));
    } else if (dom === "button") {
      const danger = key === "reboot" || key === "restart_app";
      const armed = this._armed === id;
      ctl = this._el("button", { class: "t", disabled: off, onclick: () => {
        if (danger && !armed) { this._armed = id; this._render(); setTimeout(() => { if (this._armed === id) { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; this._svc("button", "press", id);
      } }, armed ? this._t("Wirklich?") : this._btnLabel(key));
      if (danger) ctl.classList.add("danger");
    } else if (dom === "update") {
      const a = st.attributes;
      status = off ? this._t("nicht verfügbar") : this._t("Installiert: {0}", a.installed_version || "–") + (st.state === "on" ? this._t(" · verfügbar {0}", a.latest_version) : this._t(" · aktuell"));
      // ab 0.56.4: Fortschritt in % (Übertragung bis 90 %), Hinweis X2 langsamer
      const pct = typeof a.update_percentage === "number" ? a.update_percentage : null;
      if (st.state === "on" && d.model === "Pegasus") status += this._t(" · X2 installiert langsamer (2–5 min)");
      ctl = st.state === "on" ? this._el("button", { class: "t", disabled: a.in_progress, onclick: () => this._svc("update", "install", id) },
        a.in_progress ? (pct === null ? this._t("Wartet …") : this._t("Wird installiert … {0} %", pct)) : this._t("Installieren")) : null;
      if (a.in_progress && pct !== null) ctl = this._el("span", { style: "display:flex;align-items:center;gap:8px" },
        this._el("progress", { max: "100", value: String(pct), style: "width:90px" }), ctl);
    } else ctl = this._el("span", { class: "val" }, off ? "–" : this._fmt(st));
    const lock = off && dom !== "update" ? this._offReason(d, key) : this._lock(d, key);
    return this._row(label, { help, status, lock }, ctl);
  }

  // Feste Wertelisten dürfen Segment werden; Listen aus Benutzerdaten (Dashboards, Themes) bleiben Auswahlfeld
  _choose(key, value, options, onchange, disabled) {
    if (["theme_mode", "update_channel", "proximity_action", "notification_action"].includes(key)) return this._pick(value, options, onchange, disabled);
    const s = this._select(value, options, onchange); s.disabled = !!disabled; return s;
  }

  // Knopftext = Verb des Ergebnisses (ab 0.64.0, R6)
  _btnLabel(key) {
    return { reset_ignored: this._t("Zurücksetzen"), reboot: this._t("Neu starten"), restart_app: this._t("Neu starten") }[key] || this._t("Ausführen");
  }

  // HP-042: wer bei „Automatisch“ hell/dunkel umschaltet; ab 0.64.0 Zeilen eingerückt (_sub) mit Segment und Uhrzeitfeldern
  _autoMode(d) {
    const a = d.auto_mode || { source: "sun", dark: "21:00", light: "07:00" };
    const save = async (changes) => { if (await this._call({ type: "hapanel/config/auto_mode", device_id: d.id, changes })) this._render(); };
    const sub2 = (row) => { row.classList.add("sub", "sub2"); return row; };
    const out = [this._sub(this._row(this._t("Hell/Dunkel nach"), null, this._pick(a.source, this._labels.AUTO_SOURCES, (v) => save({ source: v }))))];
    if (a.source === "times") out.push(sub2(this._row(this._t("Dunkel ab"), null, this._time(a.dark, (x) => save({ dark: x })))),
      sub2(this._row(this._t("Hell ab"), null, this._time(a.light, (x) => save({ light: x })))));
    if (a.source === "sun" && !this._hass.states["sun.sun"]) out.push(this._el("div", { class: "warn" }, this._t("sun.sun fehlt (Integration „Sonne“).")));
    return out;
  }

  // HP-091 (ab 0.51.1): Einstellung ohne Entität, Wert aus d.settings, setzen über hapanel/config/setting
  _setRow(d, key, label, help) {
    const v = d.settings?.[key];
    if (!v) return null;
    // ab 0.60.0b6: „Ignorierte zurücksetzen“ nur, wenn für das Dashboard etwas ignoriert ist
    if (key === "reset_ignored" && v.value === 0) return null;
    const off = !v.available;
    const set = (value) => this._call({ type: "hapanel/config/setting", device_id: d.id, key, ...(value === undefined ? {} : { value }) });
    let ctl;
    if (v.domain === "switch" || v.domain === "light") ctl = this._toggle(v.value, (on) => set(on), off);
    else if (v.domain === "number") ctl = this._num(v.value, { min: v.min, max: v.max, step: v.step, unit: v.unit, disabled: off }, (x) => set(x));
    else if (v.domain === "select") {
      ctl = this._choose(key, v.value, v.options.map((o) => [o, key === "theme_mode" ? (o === "auto" ? this._t("Auto") : this._labels.MODE_LABEL[o] || o) : key === "update_channel" ? this._labels.CHANNEL_LABEL[o] || o : ["proximity_action", "notification_action"].includes(key) ? this._labels.PROX_LABEL[o] || o : o]), (o) => set(o), off);
    }
    else if (v.domain === "button") {
      const danger = key === "reboot" || key === "restart_app";
      const armed = this._armed === key;
      ctl = this._el("button", { class: "t", disabled: off, onclick: () => {
        if (danger && !armed) { this._armed = key; this._render(); setTimeout(() => { if (this._armed === key) { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; set();
      } }, armed ? this._t("Wirklich?") : this._btnLabel(key));
      if (danger) ctl.classList.add("danger");
    } else ctl = this._el("span", { class: "val" }, v.value == null ? "–" : String(v.value));
    const lock = off ? this._offReason(d, key) : this._lock(d, key);
    const status = key === "reset_ignored" && typeof v.value === "number" ? `${v.value} ignoriert` : null;
    const row = this._row(label, { help, lock, status }, ctl, this._deviceIcon(d, key));
    if (key === "home_on_wake" && v.value && !lock) return this._el("div", {}, row, this._homeView(d));
    // HP-042: nur bei „Automatisch“ die Quelle (Sonnenstand oder Uhrzeit); Hell/Dunkel fest ohne weitere Optionen
    if (key === "theme_mode" && !off && v.value === "auto") return this._el("div", {}, row, ...this._autoMode(d));
    return row;
  }

  // Symbol: Einstellung auch im Gerät (als Entität) zeigen – aus = keine Entität, nicht in Automationen
  _deviceIcon(d, key) {
    const on = (d.on_device || []).includes(key);
    const btn = this._el("button", { class: `eye${on ? " on" : ""}`, title: on ? this._t("Auch im Gerät (Entität vorhanden) – antippen: nur hier") : this._t("Nur hier (keine Entität) – antippen: auch im Gerät zeigen"),
      onclick: () => this._call({ type: "hapanel/config/on_device", device_id: d.id, key, show: !on }) });
    if (customElements.get("ha-icon")) { const i = document.createElement("ha-icon"); i.icon = on ? "mdi:devices" : "mdi:monitor-off"; i.style.setProperty("--mdc-icon-size", "18px"); btn.append(i); }
    else btn.append(on ? "◉" : "○");
    return btn;
  }

  // HP-090: Seite beim Einschalten (Standard: Startseite)
  _homeView(d) {
    const v = d.settings?.home_view?.value || "";
    const views = this._viewsOf(d);
    // Standard (leer) = erste Ansicht; bei nur einer Ansicht keine Auswahl
    const opts = (views || []).filter((x) => !x[2]).map(([p, t]) => [p, t]);
    if (opts.length < 2) return null;
    const cur = v && opts.some(([p]) => p === v) ? v : opts[0][0];
    return this._sub(this._row(this._t("Seite"), { help: this._t("Seite, auf die das Display zurückspringt") },
      this._select(cur, opts, (p) => this._call({ type: "hapanel/config/setting", device_id: d.id, key: "home_view", value: p === opts[0][0] ? "" : p }))));
  }

  // Ansichten des Dashboards [Pfad, Titel, Unteransicht]; lädt beim ersten Aufruf nach (null = lädt, [] = keine)
  _viewsOf(d) {
    const views = this._views?.[d.target];
    if (views === undefined && d.target) {
      this._views = this._views || {};
      this._views[d.target] = null;
      this._hass.callWS({ type: "lovelace/config", url_path: d.target })
        .then((cfg) => { this._views[d.target] = (cfg.views || []).map((x, i) => [x.path || String(i), x.title || x.path || this._t("Ansicht {0}", i + 1), x.subview]); this._render(); })
        .catch(() => { this._views[d.target] = []; this._render(); });
    }
    return this._views?.[d.target];
  }

  _fold(key, title, extra) {
    this._open = this._open || new Set();
    const open = this._open.has(key);
    return this._el("div", { class: `fold${open ? " open" : ""}`, onclick: () => { open ? this._open.delete(key) : this._open.add(key); this._render(); } },
      this._el("h3", {}, title), extra ? this._el("span", { class: "muted" }, extra) : null, this._el("span", { class: "chev" }, "▶"));
  }

  // --- System (ab 0.60.0): Fernwartung (adb, Geräteseite, App-Wechsel HP-088) und Gefahrenzone (Deinstallieren, Werkseinstellung) ---
  _system(d) {
    const stargate = d.app === "stargate";
    const act = (action, label, warn) => {
      const key = `app:${d.id}:${action}`;
      const armed = this._armed === key;
      return this._el("button", { class: `t${action === "uninstall" || action === "factory_reset" ? " danger" : ""}`, disabled: this._busy === d.id, onclick: async () => {
        if (!armed) { this._armed = key; this._render(); setTimeout(() => { if (this._armed === key) { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; this._busy = d.id; this._msgApp = ""; this._render();
        try {
          const res = await this._hass.callWS({ type: "hapanel/device/app", device_id: d.id, action });
          if (res.removed) { this._data = await this._hass.callWS({ type: "hapanel/config/list" }); this._sel = null; }
          else { const i = this._data.displays.findIndex((x) => x.id === res.id); if (i >= 0) this._data.displays[i] = res; }
        } catch (e) { this._msgApp = this._t("Fehler: {0}", e.message || e); }
        this._busy = null; this._render();
      } }, this._busy === d.id ? this._t("Läuft …") : armed ? (warn || this._t("Wirklich?")) : label);
    };
    const remote = this._card(this._t("Fernwartung"), { sub: stargate ? this._t("Läuft mit Shelly Stargate") : this._t("Läuft mit HA Panel"),
      help: this._t("Umschalten wechselt den Startbildschirm. HA Panel bleibt installiert; Shelly- bzw. HA-Panel-Eintrag in HA werden passend aktiviert, übernommene Entitäts-IDs wandern mit.") });
    const c = remote.content;
    const adb = this._r(d, "adb");
    if (adb) c.append(adb);
    c.append(this._row(stargate ? this._t("Zu HA Panel wechseln") : this._t("Zu Shelly Stargate wechseln"),
      { help: stargate ? this._t("HA Panel wieder als Startbildschirm, Shelly-Eintrag wird deaktiviert") : this._t("Shelly-App als Startbildschirm; adb bleibt an, damit HA Panel zurückschalten kann") },
      act(stargate ? "hapanel" : "stargate", this._t("Umschalten"))));
    if (d.shelly) c.append(this._el("div", { class: "muted" }, this._t("Shelly-Integration: {0}", d.shelly)));
    const danger = this._card(this._t("Gefahrenzone"), { help: this._t("Nicht rückgängig zu machen. Zweimal antippen (Sicherheitsabfrage).") });
    danger.classList.add("danger");
    danger.content.append(
      this._row(this._t("HA Panel deinstallieren"), { help: this._t("Entfernt die App vom Display und das Display aus HA Panel; Shelly Stargate wird Startbildschirm. Einstellungen (Thermostat, Sprachassistent, Funktionen, Anzeige) bleiben gesichert und kommen beim erneuten Einrichten zurück.") },
        act("uninstall", this._t("Deinstallieren"), this._t("Wirklich deinstallieren?"))),
      this._row(this._t("Werkseinstellungen"), { help: this._t("Deinstalliert HA Panel und setzt das Display über Shelly zurück (WLAN, Einstellungen). Danach neu einrichten.") },
        act("factory_reset", this._t("Zurücksetzen"), this._t("Wirklich zurücksetzen?"))));
    if (this._msgApp) danger.content.append(this._el("div", { class: "err" }, this._msgApp));
    return [remote, danger];
  }

  // --- Funktionen (HP-086) ---
  _features(d) {
    const card = this._card(this._t("Hardware"), {
      help: this._t("Abgewählte Funktionen verlieren ihre Entitäten; das Display liest und meldet sie nicht mehr.") });
    const c = card.content;
    const extra = [this._r(d, "bt_proxy")].filter(Boolean);
    if (!d.features.length) { c.append(this._el("div", { class: "muted" }, this._t("Keine abwählbaren Funktionen gemeldet (Display noch nicht verbunden?).")), ...extra); return card; }
    const relay = d.thermostat.enabled ? `relay_${(d.thermostat.relay || 0) + 1}` : null;
    for (const f of d.features) {
      const used = f === relay;
      c.append(this._row(this._labels.FEATURE_NAMES[f] || f, used ? { status: this._t("schaltet das Thermostat"),
        lock: this._t("Schaltet das Thermostat. Erst das Thermostat ausschalten oder ein anderes Relais wählen.") } : null,
        this._toggle(!d.off.includes(f), async (on) => {
          const off = new Set(d.off);
          if (on) off.delete(f); else off.add(f);
          await this._call({ type: "hapanel/config/features", device_id: d.id, off: [...off] });
        }, used)));
    }
    c.append(...extra);
    return card;
  }

  // --- Thermostat (HP-083) ---
  _thermostat(d) {
    const t = this._draft;
    const set = (k, v) => { t[k] = v; this._dirty = true; this._render(); };
    // ab 0.60.0: eigener Bereich mit vier Karten; Speichern/Verwerfen in der Leiste unten (_saveBar), solange etwas geändert ist
    const card = this._card(this._t("Thermostat"), { help: this._t("Regelt auf dem Display, auch ohne HA. Einschalten: Relais und Sensor wählen, dann Speichern. Ausschalten gilt sofort.") });
    const c = card.content;
    this._headToggle(card, !!t.enabled, (on) => { t.enabled = on; if (on) { this._dirty = true; this._render(); } else this._saveThermostat(d); });
    if (!t.enabled) return [[card], []];
    if (!d.thermostat.enabled) c.append(this._el("div", { class: "guide" }, this._guide(d)));
    else c.append(this._effect(this._fxThermo(d, t)));
    const st = d.thermo_state;
    if (st) c.append(this._el("div", { class: "state" },
      this._el("span", { class: "chip" }, `${st.current ?? "–"} °C · ${{ ble: "Bluetooth", ha: "HA", display: this._t("Display") }[st.source] || this._t("kein Messwert")}`),
      this._el("span", { class: "chip" }, this._t("Soll {0} °C", st.target ?? "–")),
      this._el("span", { class: "chip" }, { heating: this._t("heizt"), idle: this._t("aus (Soll erreicht)"), off: this._t("aus") }[st.action] || "–"),
      st.preset ? this._el("span", { class: "chip" }, ({ schedule: this._t("Zeitplan"), comfort: this._t("Komfort"), eco: "Eco", sleep: this._t("Nacht"), away: this._t("Abwesend"), manual: this._t("Manuell") })[st.preset] || st.preset) : null));
    // ab 0.48.0: Hinweise der Sensor-Überwachung (auch unter Einstellungen → Reparaturen)
    const pr = d.thermo_problems || {};
    if (pr.ble_missing) c.append(this._el("div", { class: "warn" },
      this._t("Sensor nicht per Bluetooth erreichbar: seit {0} min kein Messwert von {1}, Wert kommt aus {2}.", pr.ble_missing.minutes, pr.ble_missing.mac, pr.ble_missing.source)));
    if (pr.sensor_area) c.append(this._el("div", { class: "warn" },
      this._t("Sensor liegt im Bereich „{0}“, das Display in „{1}“. Umgezogen? Dann hier einen Sensor aus „{2}“ wählen.", pr.sensor_area.sensor_area, pr.sensor_area.display_area, pr.sensor_area.display_area)));
    const live = d.thermostat.enabled && st;
    c.append(this._row(this._t("Abwesend"), { help: this._t("Hält die Abwesend-Temperatur, bis es aufgehoben wird (auch ohne HA)"),
      lock: live ? null : d.thermostat.enabled ? this._t("Das Display hat noch keinen Thermostat-Zustand gemeldet.") : this._t("Erst das Thermostat einschalten und speichern.") },
      this._toggle(st?.preset === "away", (on) => this._away(on, [d.id])),
      this._el("button", { class: "t", onclick: () => this._away(!this._allAway(), null) }, this._allAway() ? this._t("Alle zurück auf Zeitplan") : this._t("Alle Displays abwesend"))));
    if (!d.relays) c.append(this._el("div", { class: "err" }, this._t("Das Display meldet kein Relais.")));
    c.append(this._row(this._t("Relais (Heizung)"), null,
      this._pick(String(t.relay), Array.from({ length: Math.max(d.relays, 1) }, (_, i) => [String(i), this._t("Relais {0}", i + 1)]), (v) => set("relay", Number(v)))));
    c.append(this._group(this._t("Temperatursensor"), this._t("Eingebauter Sensor des Displays oder BTHome-/SwitchBot-Gerät")));
    c.append(this._sensorPicker(d, t.sensor, (v) => set("sensor", v)));
    c.append(this._row(this._t("Schaltschwelle ±"), this._t("Abstand zur Soll-Temperatur, ab dem das Relais schaltet; größer = seltener schalten"),
      this._num(t.hysteresis, { step: 0.1, min: 0.1, max: 2, unit: "°C" }, (x) => set("hysteresis", x))));
    c.append(this._adv("thermo-main", [this._row(this._t("Ohne HA eigenständig"), this._t("Nach 1 Minute ohne HA: Dashboard aus, nur Thermostat (Startseite) und Einstellungsseite"),
      this._toggle(t.offline_front, (on) => set("offline_front", on)))]));
    const temps = this._card(this._t("Temperaturen"), { help: this._t("Voreinstellungen, die der Zeitplan und „Abwesend“ verwenden") });
    for (const [k, l] of this._labels.TEMPS) temps.content.append(this._row(l, null, this._num(t.presets[k], { step: 0.5, min: t.min_temp, max: t.max_temp, unit: "°C" },
      (x) => { t.presets[k] = x; const first = !this._dirty; this._dirty = true; if (first) this._render(); })));
    temps.content.append(this._row(this._t("Außerhalb der Zeitplan-Blöcke"), null, this._pick(t.default, this._labels.PRESETS, (v) => set("default", v))));
    const sched = this._card(this._t("Zeitplan"), null);
    const sc = sched.content;
    // ab 0.63.0b2: Hauptwahl der Karte als Segmentauswahl, darunter nur die Optionen der gewählten Quelle
    sc.append(this._seg(t.schedule_source, [["own", this._t("In HA Panel pflegen")], ["helper", this._t("Zeitplan-Helfer (nur lesen)")]], (v) => set("schedule_source", v)));
    if (t.schedule_source === "helper") {
      sc.append(this._row(this._t("Zeitplan-Helfer"), this._t("Blöcke des Helfers mit Zusatzdaten „preset: comfort|eco|sleep“ (ohne Angabe: Komfort). Bearbeiten im Helfer; am Display nur Anzeige."),
        this._select(t.helper, [["", this._t("– bitte wählen –")], ...this._data.helpers.map((h) => [h.entity_id, h.name])], (v) => set("helper", v))));
    } else {
      sc.append(this._schedule(t));
    }
    const copy = this._others(d).length ? this._card(this._t("Auf andere Displays übernehmen"), null, this._copyTo(d, t)) : null;
    return [[card, temps], [sched, copy]];
  }

  // ab 0.61.0: Kartenmenü im kleinen Overlay
  _cardMenu(title) {
    this._cardRes = null;
    this._cardSel = new Set();
    this._openModal({ title, body: () => this._cardMenuBody(title) });
  }

  _cardMenuBody(title) {
    const d = this._dev;
    if (!d) return [];
    const card = this._labels.CARD_MENU[title];
    const others = this._others(d);
    const armed = this._armed === `card:${card}`;
    const out = [];
    if (this._cardRes) out.push(this._el("div", { class: `effect${this._cardRes.err ? " bad" : ""}` }, this._cardRes.text));
    out.push(this._el("h3", {}, this._t("Auf Standard zurücksetzen")),
      this._el("p", { class: "muted" }, this._t("Alle Einstellungen dieser Karte auf {0} wieder auf die Werte einer neuen Einrichtung.", d.area || d.name)),
      this._el("button", { class: "t", onclick: () => {
        if (!armed) { this._armed = `card:${card}`; this._render(); setTimeout(() => { if (this._armed === `card:${card}`) { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; this._cardAction(d, title, "reset", []);
      } }, armed ? this._t("Wirklich zurücksetzen?") : this._t("Zurücksetzen")));
    if (others.length) {
      out.push(this._el("h3", {}, this._t("Auf andere Displays übernehmen")),
        this._el("p", { class: "muted" }, this._t("Übernimmt die Einstellungen dieser Karte. Was ein Display nicht hat, wird übersprungen.")),
        this._el("div", { class: "checks" }, ...others.map((o) => this._el("label", {},
          this._el("input", { type: "checkbox", checked: this._cardSel.has(o.id), onchange: (ev) => { ev.target.checked ? this._cardSel.add(o.id) : this._cardSel.delete(o.id); this._render(); } }),
          o.area || o.name, o.online ? null : this._el("span", { class: "muted" }, " " + this._t("· getrennt"))))),
        this._el("button", { class: "t", disabled: !this._cardSel.size, onclick: () => this._cardAction(d, title, "copy", [...this._cardSel]) }, this._t("Übernehmen")));
    }
    return out;
  }

  async _cardAction(d, title, action, targets) {
    const w = this._wait(action === "reset" ? this._t("Wird zurückgesetzt …") : this._t("Wird übernommen …"));
    try {
      const res = await this._hass.callWS({ type: "hapanel/config/card", device_id: d.id, card: this._labels.CARD_MENU[title], action, targets });
      if (action === "copy") this._data = await this._hass.callWS({ type: "hapanel/config/list" });
      else { const i = this._data.displays.findIndex((x) => x.id === res.id); if (i >= 0) this._data.displays[i] = res; }
      const nameOf = (id) => { const x = this._data.displays.find((y) => y.id === id); return x ? x.area || x.name : id; };
      const skipped = Object.entries(res.skipped || {}).map(([id, keys]) => `${nameOf(id)}: ${keys.map((k) => this._labels.LABEL[k] || k).join(", ")}`);
      this._cardRes = { text: (action === "reset" ? this._t("Zurückgesetzt.") : this._t("Übernommen auf {0}.", targets.map(nameOf).join(", "))) + (skipped.length ? " " + this._t("Übersprungen (nicht vorhanden oder nicht verfügbar): {0}.", skipped.join("; ")) : "") };
      this._cardSel = new Set();
      w.ok(null);
    } catch (e) {
      w.fail(e.message || e);
      this._cardRes = { err: true, text: this._t("Fehler: {0}", e.message || e) };
    }
    this._render();
  }

  _others(d) { return (this._data?.displays || []).filter((x) => x.id !== d.id); }

  // ab 0.60.0: Leiste unten wie in HA-Editoren, solange der Thermostat-Entwurf ungespeichert ist (oder eine Meldung zeigt)
  _saveBar(d) {
    if (!this._dirty && !this._msg) return null;
    return this._el("div", { class: "savebar" },
      this._el("span", { class: `msg ${this._dirty ? "" : "err"}` }, this._dirty ? this._t("Ungespeicherte Änderungen am Thermostat") : this._msg),
      this._dirty ? this._el("button", { class: "t", onclick: () => { this._resetDraft(); this._dirty = false; this._msg = ""; this._render(); } }, this._t("Verwerfen")) : null,
      this._dirty ? this._el("button", { class: "b", onclick: () => this._saveThermostat(d) }, this._t("Speichern")) : null);
  }

  // Auswahl wie in HA: Suche über Name, Bereich, Gerät, entity_id, MAC; Einträge dreizeilig
  _sensorItem(sn, onclick, selected) {
    const sub = [sn.area, sn.device].filter(Boolean).join(" ▸ ");
    return this._el("div", { class: `pick-item${selected ? " sel" : ""}`, onclick },
      this._el("span", { class: "pick-icon" }, sn.kind === "display" ? "▣" : "🌡"),
      this._el("div", { class: "pick-text" },
        this._el("div", {}, sn.entity_name || sn.name),
        sub ? this._el("div", { class: "pick-sec" }, sub) : null,
        this._el("div", { class: "pick-id" }, sn.kind === "display" ? (sn.note || this._t("misst im Gehäuse, kann durch die Eigenwärme höher liegen")) : sn.entity_id)),
      this._el("div", { class: "pick-meta" }, this._el("div", {}, sn.state || ""),
        this._el("div", { class: "pick-sec" }, sn.kind === "display" ? this._t("im Display") : `${sn.kind === "bthome" ? "BTHome" : "SwitchBot"} ${sn.mac || ""}`)));
  }

  _sensorPicker(d, value, onpick) {
    // ab 0.58.0 (HP-099): HA-Entitätsauswahl, beschränkt auf lesbare BTHome-/SwitchBot-Temperatursensoren
    if (customElements.get("ha-entity-picker")) {
      const ok = new Set(this._data.sensors.map((x) => x.entity_id));
      const own = d.features.includes("temperature");
      const box = this._el("div", { class: "pick-bar" });
      if (value !== "display") box.append(this._entityPicker(value, { domains: ["sensor"], filter: (e) => ok.has(e), label: this._t("Temperatursensor (Bluetooth)") }, (v) => { if (v) onpick(v); }));
      else box.append(this._el("div", { class: "pick-item" }, this._t("Eingebauter Temperatursensor")));
      if (own) box.append(this._el("button", { class: "t", onclick: () => onpick(value === "display" ? "" : "display") },
        value === "display" ? this._t("Bluetooth-Sensor wählen") : this._t("Eingebauten Sensor nutzen")));
      const cur = this._data.sensors.find((x) => x.entity_id === value);
      const wrap = this._el("div", {}, box);
      if (cur) wrap.append(this._el("div", { class: "muted" }, [cur.kind, cur.mac, cur.state].filter(Boolean).join(" · ")));
      return wrap;
    }
    // ab 0.46.2: eingebauter Sensor („display“), wenn das Display einen meldet (App ab 1.95)
    const own = d.features.includes("temperature") ? [{ entity_id: "display", kind: "display", entity_name: this._t("Eingebauter Temperatursensor"),
      name: this._t("Eingebauter Temperatursensor"), area: d.area || "", device: d.name, mac: "", state: "",
      note: d.off.includes("temperature") ? this._t("wird beim Speichern wieder eingeschaltet") : "" }] : [];
    const sensors = [...own, ...this._data.sensors];
    const cur = sensors.find((x) => x.entity_id === value);
    const box = this._el("div", { class: "pick" });
    if (!this._pickOpen) {
      box.append(cur ? this._sensorItem(cur, () => { this._pickOpen = true; this._pickQuery = ""; this._render(); }, true)
        : this._el("div", { class: "pick-item empty", onclick: () => { this._pickOpen = true; this._pickQuery = ""; this._render(); } },
          value ? this._t("{0} (nicht lesbar)", value) : this._t("Sensor suchen und wählen …")));
      return box;
    }
    const list = this._el("div", { class: "pick-list" });
    const fill = () => {
      const q = (this._pickQuery || "").toLowerCase().split(/\s+/).filter(Boolean);
      const hits = sensors.filter((x) => q.every((w) => [x.name, x.entity_name, x.area, x.device, x.entity_id, x.mac, x.kind]
        .join(" ").toLowerCase().includes(w)));
      list.replaceChildren(...(hits.length ? hits.map((x) => this._sensorItem(x, () => { this._pickOpen = false; onpick(x.entity_id); }, x.entity_id === value))
        : [this._el("div", { class: "muted pick-none" }, sensors.length ? this._t("Kein Treffer.") : this._t("Kein BTHome- oder SwitchBot-Temperatursensor in HA."))]));
    };
    const input = this._el("input", { class: "pick-search", type: "search", placeholder: this._t("Suchen: Name, Raum, Gerät, MAC …"), value: this._pickQuery || "",
      oninput: (ev) => { this._pickQuery = ev.target.value; fill(); },
      onkeydown: (ev) => { if (ev.key === "Escape") { this._pickOpen = false; this._render(); } } });
    box.append(this._el("div", { class: "pick-bar" }, input,
      this._el("button", { class: "t", onclick: () => { this._pickOpen = false; this._render(); } }, this._t("Abbrechen"))), list);
    fill();
    setTimeout(() => input.focus(), 0);
    return box;
  }

  _guide(d) {
    return this._el("div", {}, this._t("Einrichtung:"), this._el("ol", {},
      this._el("li", {}, this._t("Sensor wählen: den eingebauten des Displays oder einen Bluetooth-Sensor (BTHome, z. B. Shelly BLU H&T, oder SwitchBot Meter), der in HA eingebunden ist. Verschlüsselte BTHome-Sensoren gehen noch nicht.")),
      this._el("li", {}, this._t("Einen Bluetooth-Sensor liest das Display selbst, ohne Kopplung; bis zum ersten Funkwert nimmt es den Wert aus HA.")),
      this._el("li", {}, this._t("Relais wählen, an dem die Heizung hängt. Der Schalter dieses Relais verschwindet aus HA, das Display schaltet es selbst.")),
      this._el("li", {}, this._t("Voreinstellungen und Zeitplan pflegen (oder einen Zeitplan-Helfer wählen), einschalten, Speichern.")),
      this._el("li", {}, this._t("HA legt climate.…_thermostat an. Eine bisherige Regelung für dieses Relais (z. B. Generic Thermostat) danach abschalten.")),
      this._el("li", {}, `Das Display braucht das Standort-Recht für Bluetooth; die Integration setzt es beim Einschalten per adb (${d.online ? this._t("Display verbunden") : this._t("Display gerade getrennt")}).`)));
  }

  _schedule(t) {
    const box = this._el("div", {});
    this._open = this._open || new Set();
    box.append(this._el("div", { class: "muted" }, this._t("Tag oder Balken antippen zum Bearbeiten.")));
    box.append(this._el("div", { class: "legend" }, this._labels.PRESETS.map(([k, l]) => this._el("span", {},
      this._el("i", { style: `background:${PRESET_COLOR[k]}` }), l))));
    for (const [day, label] of this._labels.DAYS) {
      const blocks = t.schedule[day] || (t.schedule[day] = []);
      const bar = this._el("div", { class: "bar", style: `background:${PRESET_COLOR[t.default]}` });
      for (const [a, b, p] of blocks) {
        const m = (s) => { const [h, mi] = s.split(":").map(Number); return (h * 60 + mi) / 14.4; };
        bar.append(this._el("div", { style: `left:${m(a)}%;width:${m(b) - m(a)}%;background:${PRESET_COLOR[p]}` }));
      }
      const list = this._el("div", { class: "blocks" }, bar);
      const dayOpen = this._open.has(`day_${day}`);
      const toggleDay = () => { dayOpen ? this._open.delete(`day_${day}`) : this._open.add(`day_${day}`); this._render(); };
      bar.style.cursor = "pointer";
      bar.addEventListener("click", toggleDay);
      if (!dayOpen) { box.append(this._el("div", { class: "day" }, this._el("strong", { class: "click", onclick: toggleDay }, label), list)); continue; }
      blocks.forEach((blk, i) => list.append(this._el("div", { class: "row" },
        this._el("input", { type: "time", step: "900", value: blk[0], onchange: (ev) => { blk[0] = ev.target.value; this._dirty = true; this._render(); } }),
        "–",
        this._el("input", { type: "time", step: "900", value: blk[1] === "24:00" ? "23:59" : blk[1], onchange: (ev) => { blk[1] = ev.target.value === "23:59" ? "24:00" : ev.target.value; this._dirty = true; this._render(); } }),
        this._select(blk[2], this._labels.PRESETS, (v) => { blk[2] = v; this._dirty = true; this._render(); }),
        this._el("button", { class: "t", title: this._t("Block löschen"), onclick: () => { blocks.splice(i, 1); this._dirty = true; this._render(); } }, "✕"))));
      list.append(this._el("div", { class: "row" },
        this._el("button", { class: "t", onclick: () => {
          const last = blocks[blocks.length - 1];
          const from = last ? last[1] : "06:00";
          if (from >= "24:00") return;
          const h = Math.min(24, Number(from.slice(0, 2)) + 2);
          blocks.push([from, `${String(h).padStart(2, "0")}:${h === 24 ? "00" : from.slice(3)}`, "comfort"]);
          this._dirty = true; this._render();
        } }, this._t("Hinzufügen")),
        day === "mon" ? this._el("button", { class: "t", onclick: () => {
          for (const [dd] of this._labels.DAYS.slice(1, 5)) t.schedule[dd] = JSON.parse(JSON.stringify(blocks));
          this._dirty = true; this._render();
        } }, this._t("→ Di–Fr übernehmen")) : null,
        day === "sat" ? this._el("button", { class: "t", onclick: () => { t.schedule.sun = JSON.parse(JSON.stringify(blocks)); this._dirty = true; this._render(); } }, this._t("→ So übernehmen")) : null));
      box.append(this._el("div", { class: "day" }, this._el("strong", { class: "click", onclick: toggleDay }, label), list));
    }
    return box;
  }

  // Zeitplan (und auf Wunsch Voreinstellungen) auf andere Displays übernehmen; Ziel-Thermostat bleibt sonst unverändert
  _copyTo(d, t) {
    const others = this._data.displays.filter((x) => x.id !== d.id);
    const box = this._el("div", {});
    if (!others.length) { box.append(this._el("div", { class: "muted" }, this._t("Keine weiteren Displays."))); return box; }
    const pick = this._copyPick || (this._copyPick = { ids: new Set(), presets: true });
    pick.ids.delete(d.id);
    for (const x of others) {
      box.append(this._row(x.area || x.name, { status: [x.name, x.thermostat?.enabled ? this._t("Thermostat an") : this._t("Thermostat aus"), x.online ? null : this._t("getrennt")].filter(Boolean).join(" · ") },
        this._toggle(pick.ids.has(x.id), (on) => { on ? pick.ids.add(x.id) : pick.ids.delete(x.id); this._render(); })));
    }
    box.append(this._row(this._t("Voreinstellungen mitnehmen"), this._t("Temperaturen für Komfort, Eco, Nacht und „Außerhalb der Blöcke“"),
      this._toggle(pick.presets, (on) => { pick.presets = on; this._render(); })));
    box.append(this._el("div", { class: "actions" },
      this._el("button", { class: "t", disabled: !pick.ids.size, onclick: () => this._copySchedule(d, t) },
        pick.ids.size ? this._t("Zeitplan übernehmen ({0} Displays)", pick.ids.size) : this._t("Zeitplan übernehmen")),
      this._dirty ? this._el("span", { class: "muted" }, this._t("Übernommen wird der angezeigte Stand, auch ungespeichert.")) : null));
    return box;
  }

  async _copySchedule(d, t) {
    const pick = this._copyPick;
    const changes = { schedule_source: t.schedule_source, helper: t.helper };
    if (t.schedule_source === "own") changes.schedule = t.schedule;
    if (pick.presets) { changes.presets = t.presets; changes.default = t.default; }
    const names = [];
    for (const id of pick.ids) {
      const x = this._data.displays.find((y) => y.id === id);
      if (!(await this._call({ type: "hapanel/config/thermostat", device_id: id, changes }))) return;
      names.push(x?.area || x?.name || id);
    }
    pick.ids.clear();
    this._render();
    this._toast(this._t("Zeitplan übernommen: {0}.", names.join(", ")));
  }

  _allAway() {
    const on = this._data.displays.filter((x) => x.thermostat?.enabled);
    return on.length > 0 && on.every((x) => x.thermo_state?.preset === "away");
  }

  async _away(away, ids) {
    try {
      const res = await this._hass.callWS({ type: "hapanel/config/away", away, ...(ids ? { device_ids: ids } : {}) });
      const failed = Object.keys(res.failed || {}).map((id) => { const x = this._data.displays.find((y) => y.id === id); return x?.area || x?.name || id; });
      this._toast(failed.length ? this._t("Fehler: nicht erreicht: {0}", failed.join(", ")) : (away ? this._t("Abwesend gesetzt.") : this._t("Zurück auf Zeitplan.")), !!failed.length);
      // Zustand der Displays kommt mit ihrer nächsten Meldung; Liste kurz danach neu laden
      setTimeout(() => this._reload(), 1500);
    } catch (e) { this._toast(this._t("Fehler: {0}", e.message || e), true); }
    this._render();
  }

  async _reload() {
    try {
      const data = await this._hass.callWS({ type: "hapanel/config/list" });
      this._data.displays = data.displays;
    } catch (e) { /* nächster Versuch beim Neuladen */ }
    this._render();
  }

  async _saveThermostat(d) {
    const t = this._draft;
    const changes = { enabled: t.enabled, relay: t.relay, sensor: t.sensor, hysteresis: t.hysteresis, presets: t.presets,
      default: t.default, offline_front: t.offline_front, schedule_source: t.schedule_source, helper: t.helper };
    if (t.schedule_source === "own") changes.schedule = t.schedule;
    if (t.enabled && !t.sensor) { this._toast(this._t("Fehler: bitte einen Sensor wählen."), true); return; }
    if (await this._call({ type: "hapanel/config/thermostat", device_id: d.id, changes })) {
      this._dirty = false;
      this._resetDraft();
      this._msg = "";
      this._render();
      this._toast(d.online ? this._t("Gespeichert, ans Display geschickt.") : this._t("Gespeichert; geht beim nächsten Verbinden ans Display."));
    }
  }

  // --- Bildschirmschoner (ab 0.60.0 eigener Bereich, nur bei eingeschaltetem Schoner): Inhalt, Fotos, Infos und Wiedergabe ---
  // Rückgabe: [linke Karten, rechte Karten]. Ein/Aus und „Zeit bis Schoner“ stehen unter Bildschirm › Zeitablauf.
  _saver(d) {
    const v = d.saver || {};
    const save = (changes) => this._call({ type: "hapanel/config/saver", device_id: d.id, changes });
    const states = this._hass?.states || {};
    const name = (id) => states[id]?.attributes?.friendly_name || id;
    const ids = (pred) => Object.keys(states).filter(pred).sort((a, b) => name(a).localeCompare(name(b)));
    const num = (key, min, max, step, unit) => this._num(v[key], { min, max, step, unit }, (x) => save({ [key]: x }));
    const remove = (onclick) => this._el("button", { class: "x", title: this._t("Entfernen"), "aria-label": this._t("Entfernen"), onclick }, "✕");

    // Inhalt; ab 0.64.0 Wartezeit als erste Zeile (vorher Bildschirm › Zeitablauf)
    const main = [this._effect(this._fxSaver(v)), this._row(this._t("Zeit bis Schoner"), { help: this._t("Zeit ohne Berührung bis zum Schoner") }, num("after", 5, 3600, 5, "s")), this._seg(v.content, [["clock", this._t("Uhr und Infos")], ["photos", this._t("Fotos mit Uhr")], ["dashboard", this._t("Dashboard-Seite")]], (x) => save({ content: x }))];
    const cinema = v.content === "photos" && v.style === "cinematic";
    if (v.content === "photos") main.push(this._row(this._t("Fotostil"),
      { help: this._t("Kino: große Uhr, aktuelles Wetter und fünf kommende Tage. Benötigt eine App mit Kino-Schoner.") },
      this._pick(v.style || "classic", [["classic", this._t("Klassisch")], ["cinematic", this._t("Kino")]], (x) => save({ style: x }))));
    const mainAdv = [];
    if (v.content === "dashboard") {
      const views = (this._viewsOf(d) || []).filter((x) => !x[2]).map(([p, t]) => [p, t]);
      main.push(this._row(this._t("Seite"), { help: this._t("Seite des Dashboards (Pfad oder Nummer), die der Schoner zeigt") },
        views.length ? this._select(v.view, [["", this._t("– bitte wählen –")], ...views], (x) => save({ view: x }))
          : this._text(v.view, { placeholder: this._t("z. B. uhr oder 2") }, (x) => save({ view: x }))));
    } else if (cinema) {
      main.push(this._row(this._t("Wetter"), null, this._entityPicker(v.weather || "", { domains: ["weather"], label: this._t("Wetter") }, (x) => save({ weather: x }))));
      main.push(this._row(this._t("Zeitformat"), null, this._pick(v.time_format || "language", [["language", this._t("Wie Sprache")], ["24", this._t("24 Stunden")], ["12", this._t("12 Stunden")]], (x) => save({ time_format: x }))));
    } else {
      // ab 0.61.0b8: Einstellungen je Inhalt im Fenster (Aufbau wie der Kachel-Editor: Inhalt, Darstellung, Anordnung)
      // ab 0.61.0b9: je Inhalt eine Zeile mit Kurzfassung; alles Weitere im Fenster (Entitätsauswahl von HA, Klappbereiche)
      const n = (a, one, many, none) => (a || []).length ? ((a || []).length === 1 ? name(a[0]) : `${a.length} ${many}`) : none;
      const sum = {
        clock: [v.clock === "analog" ? this._t("Analog") : this._t("Digital"), v.seconds ? this._t("Sekunden") : null, v.date !== false ? this._t("Datum") : null].filter(Boolean).join(" · "),
        weather: v.weather ? name(v.weather) : this._t("Kein Wetter"),
        entities: n(v.entities, "", this._t("Entitäten"), this._t("Keine")),
        media: n(v.media, "", this._t("Mediaplayer"), this._t("Keine")),
      };
      for (const [k, l, h] of [["clock", this._t("Uhr"), null], ["weather", this._t("Wetter"), this._t("Tippen auf das Wetter öffnet die Wetter-Details")],
        ["entities", this._t("Info-Entitäten"), this._t("Bis zu 8: Kalender (nächster Termin), To-do-Listen (offene Einträge), Sensorwerte, Wiedergabe (Titel)")],
        ["media", this._t("Wiedergabe"), this._t("Mediaplayer (bis zu 4) erscheinen nur, während etwas spielt: Titel, Künstler, optional kleines Cover, ohne Tasten")]])
        main.push(this._row(l, h ? { help: h } : null, this._el("span", { class: "val svsum" }, sum[k]), this._svBtn(k)));
    }
    mainAdv.push(this._row(this._t("Helligkeit im Schoner"), { help: this._t("0 = wie im Dashboard") }, num("dim", 0, 100, 5, "%")));
    if (v.content !== "dashboard" && !cinema) mainAdv.push(this._row(this._t("Anordnung"), { help: this._t("Lage und Größe aller Inhalte auf die Vorgabe zurücksetzen") },
      this._el("button", { class: "t", onclick: () => save({ positions: {}, sizes: {} }) }, this._t("Zurücksetzen"))));
    const content = this._box(this._t("Bildschirmschoner"), this._t("Zeigt nach der Wartezeit Uhr, Fotos oder eine Dashboard-Seite statt des Dashboards. Berührung führt zum Dashboard. Wann er kommt: Bildschirm › Zeitablauf."),
      main, ["saver-main", mainAdv]);
    // ab 0.64.0 (R9): einziger Ein/Aus-Schalter des Schoners
    this._headToggle(content, true, (on) => save({ enabled: on }));

    // ab 0.63.0: Fotos mit genau einer Quelle (Wetter, Motiv, Eigene, Bildentitäten); je Quelle nur ihre Optionen
    let photos = null;
    if (v.content === "photos") {
      const src = v.photo_source || "weather";
      const SRC = [["weather", this._t("Wetter")], ["motif", this._t("Motiv")], ["own", this._t("Eigene")], ["entities", this._t("Bildentitäten")]];
      const rows = [this._seg(src, SRC, (x) => save({ photo_source: x }))];
      const adv = [];
      const pixabay = (src === "weather" && v.weather_source === "pixabay") || src === "motif";
      const grid = src === "entities" && v.entity_layout === "grid";
      const sub = (row) => { row.classList.add("sub"); return row; };
      const interval = () => sub(this._row(this._t("Wechsel nach"), null, num("photo_interval", 5, 3600, 5, "s")));
      // ab 0.63.0b2: Auslöser kombinierbar – Zeit, Tageszeit (Wetter, Motiv), Wetter (nur Wetter); keiner = erstes Bild bleibt
      const changeRow = () => {
        rows.push(this._group(this._t("Bildwechsel"), this._t("Auslöser für ein neues Bild, beliebig kombinierbar. Ohne Auslöser bleibt das erste Bild.")));
        const timer = v.change_timer !== false;
        rows.push(sub(this._row(this._t("Nach Zeit"), null, this._toggle(timer, (on) => save({ change_timer: on })))));
        if (timer) { const r = interval(); r.classList.add("sub2"); rows.push(r); }
        // ab 1.1.0b2: auch eigene Fotos – Tageszeit aus Ordner- oder Dateinamen (App 2.32b2, PhotoPhase)
        const phaseHelp = { motif: this._t("Fotos passen zur Tageszeit (Dämmerung, Sonnenaufgang, Tag, Sonnenuntergang, Nacht) und wechseln mit ihr"),
          own: this._t("Fotos passen zur Tageszeit (6 Stufen nach Sonnenstand): Unterordner oder Dateinamen mit Morgendämmerung, Sonnenaufgang (oder Morgen), Tag, Sonnenuntergang (oder Abend), Abenddämmerung, Nacht. Fehlt eine Stufe, kommt die nächstgröbere, dann Fotos ohne solches Wort.") };
        rows.push(sub(this._row(this._t("Bei Tageszeitwechsel"),
          { help: phaseHelp[src] || this._t("Neues Bild bei Morgen, Tag, Abend und Nacht (nach Sonnenstand)") },
          this._toggle(!!v.change_phase, (on) => save({ change_phase: on })))));
        if (src === "weather") rows.push(sub(this._row(this._t("Bei Wetterwechsel"), null, this._toggle(!!v.change_weather, (on) => save({ change_weather: on })))));
      };
      if (src === "weather") {
        if (!v.weather) rows.push(this._el("div", { class: "muted" }, this._t("Wetter-Entität fehlt: oben unter Wetter › Bearbeiten wählen.")));
        rows.push(this._row(this._t("Fotoquelle"), { help: this._t("HA-Panel: freie Wetterfotos aus dem App-Repository. Pixabay: große Auswahl je Wetter und Tageszeit, braucht einen kostenlosen API-Schlüssel (pixabay.com/api/docs, nach Anmeldung). HA lädt die Bilder selbst und speichert bis zu 300 lokal. Ohne gültigen Schlüssel werden die HA-Panel-Fotos genutzt.") },
          this._pick(v.weather_source || "repo", [["repo", "HA-Panel"], ["pixabay", "Pixabay"]], (x) => save({ weather_source: x }))));
        if (v.weather_source === "pixabay") rows.push(sub(this._row(this._t("Motiv"), { help: this._t("Was auf den Wetterfotos zu sehen ist. Wetter und Tageszeit kommen immer dazu; Montagen, Menschen und Tiere werden aussortiert.") },
          this._multi("wxmotif", v.photo_motifs || ["landscape"], [["landscape", this._t("Landschaft")], ["sky", this._t("Himmel")], ["city", this._t("Stadt")], ["forest", this._t("Wald")]], (x) => save({ photo_motifs: x })))));
        // ab 1.2.0b2: Vorhersage-Bild als eigener Schalter (vorher immer mit „Nach Zeit“)
        rows.push(this._row(this._t("Vorhersage-Bild"), { help: this._t("Im Wechsel auch ein Bild zur Vorhersage (heute, ab 18 Uhr morgen), immer als Tagbild. Nur mit Bildwechsel nach Zeit.") },
          this._toggle(!!v.forecast_photo, (on) => save({ forecast_photo: on }))));
        rows.push(this._row(this._t("Bewegtes Wetter"), { help: this._t("Regen, Schnee, Blitze, Nebel und Sterne über dem Foto") }, this._toggle(v.weather_fx !== false, (on) => save({ weather_fx: on }))));
        changeRow();
      } else if (src === "motif") {
        rows.push(this._row(this._t("Motiv"), { help: this._t("Fotos von Pixabay zu einem Thema, unabhängig vom Wetter. Menschen, Tiere und Montagen werden aussortiert.") },
          this._multi("motif", v.motif_topics || ["nature"], [["nature", this._t("Natur")], ["landscape", this._t("Landschaft")], ["mountains", this._t("Berge")], ["sea", this._t("Meer")],
            ["forest", this._t("Wald")], ["flowers", this._t("Blumen")], ["city", this._t("Stadt")], ["sky", this._t("Himmel")]], (x) => save({ motif_topics: x }))));
        changeRow();
      } else if (src === "own") {
        const lines = (v.photos || "").split("\n").map((l) => l.trim()).filter(Boolean);
        const setLines = (ls) => save({ photos: ls.join("\n") });
        const addLine = (x) => { if (x && !lines.includes(x)) setLines([...lines, x]); };
        const label = (l) => l.startsWith("media-source://") ? this._t("Medienordner {0}", decodeURIComponent(l.replace(/^media-source:\/\/media_source\/?/, "").replace(/^media-source:\/\//, "")) || "(alle)") : l;
        for (const l of lines) rows.push(this._row(label(l), null, remove(() => setLines(lines.filter((x) => x !== l)))));
        if (!lines.length) rows.push(this._el("div", { class: "muted" }, this._t("Noch kein Ordner gewählt.")));
        // ab 0.64.0 (R2/R7): Liste mit ✕, Ordnerwahl im Overlay; neue Zeile liest den aktuellen Stand (Overlay kann länger offen sein)
        const addFresh = (x) => { const cur = (this._dev?.saver?.photos || "").split("\n").map((l) => l.trim()).filter(Boolean); if (x && !cur.includes(x)) save({ photos: [...cur, x].join("\n") }); };
        rows.push(this._row(this._t("Ordner hinzufügen"), { help: this._t("Medienordner von HA, auch Immich oder Google Fotos über HA") },
          this._el("button", { class: "t", onclick: () => { this._mediaBrowse(""); this._openModal({ title: this._t("Medienordner"), body: () => (this._media ? [this._mediaPane(addFresh)] : []) }); } }, this._t("Hinzufügen"))));
        changeRow();
        adv.push(this._row(this._t("Bild-URL"), { help: this._t("Einzelnes Bild aus dem Netz, z. B. eine Webcam") }, this._text("", { type: "url", placeholder: "https://…", add: true }, (x) => addLine(x))));
      } else {
        rows.push(this._group(this._t("Entitäten"), this._t("Bild- und Kamera-Entitäten, bis zu 8")));
        rows.push(...this._entList([...(v.photo_entities || [])], 8, ["image", "camera"], (x) => save({ photo_entities: x })));
        rows.push(this._row(this._t("Anzeige"), { help: this._t("Im Wechsel: ein Bild nach dem anderen. Raster: alle gleichzeitig.") },
          this._pick(v.entity_layout || "cycle", [["cycle", this._t("Im Wechsel")], ["grid", this._t("Raster")]], (x) => save({ entity_layout: x }))));
        if (!grid) rows.push(interval());
        rows.push(this._row(this._t("Bild aktualisieren"), { help: this._t("Kameras liefern ein Standbild; so oft wird ein neues geholt") }, num("entity_refresh", 2, 3600, 1, "s")));
        rows.push(this._row(this._t("Bildausschnitt"), { help: this._t("Füllen: Bild füllt die Fläche, Ränder werden abgeschnitten. Ganz zeigen: ganzes Bild, ggf. mit Rand.") },
          this._pick(v.photo_fit || "cover", [["cover", this._t("Füllen")], ["contain", this._t("Ganz zeigen")]], (x) => save({ photo_fit: x }))));
      }
      if (!cinema) rows.push(this._row(this._t("Hinterlegung"), { help: this._t("Damit Uhr und Texte auf hellen Fotos lesbar bleiben: getönte Kacheln hinter den Inhalten, ein weicher Verlauf (passt sich der Bildhelligkeit an) oder nichts") },
        this._pick(v.backdrop || "tiles", [["tiles", this._t("Kacheln")], ["scrim", this._t("Weicher Verlauf")], ["none", this._t("Keine")]], (x) => save({ backdrop: x }))));
      // Bild sofort wechseln; unpassendes Pixabay-Bild dauerhaft aussortieren (wirkt nur bei laufendem Schoner)
      const next = (ban) => this._call({ type: "hapanel/config/saver_next", device_id: d.id, ban });
      if (!grid) rows.push(this._row(this._t("Bild"), { help: this._t("Wirkt, während der Schoner läuft. „Passt nicht“ zeigt das aktuelle Pixabay-Bild nie wieder.") },
        this._el("span", { class: "ctl pair" }, this._el("button", { class: "t", onclick: () => next(false) }, this._t("Neues Bild")),
          pixabay ? this._el("button", { class: "t", onclick: () => next(true) }, this._t("Passt nicht")) : null)));
      // ab 0.63.0b7: Wetter testen – zeigt Foto und Wetteranimation für einen Zustand (2 Minuten, nur bei laufendem Schoner)
      if (src === "weather") {
        const W = [["", this._t("Echtes Wetter")], ["sunny", this._t("Sonnig")], ["clear-night", this._t("Klare Nacht")], ["partlycloudy", this._t("Teilweise bewölkt")],
          ["cloudy", this._t("Bewölkt")], ["fog", this._t("Nebel")], ["windy", this._t("Windig")], ["rainy", this._t("Regen")], ["pouring", this._t("Starkregen")],
          ["lightning", this._t("Gewitter")], ["lightning-rainy", this._t("Gewitter mit Regen")], ["snowy", this._t("Schnee")], ["snowy-rainy", this._t("Schneeregen")], ["hail", this._t("Hagel")]];
        rows.push(this._row(this._t("Wetter testen"), { help: this._t("Zeigt Foto und Wetteranimation für den gewählten Zustand, solange der Schoner läuft. Nach 2 Minuten wieder echtes Wetter.") },
          this._select(this._wxTest || "", W, (x) => { this._wxTest = x; this._call({ type: "hapanel/config/saver_next", device_id: d.id, weather: x }); })));
      }
      // ab 1.1.0b3: Tageszeit testen – Bilder wie zu Morgen, Tag, Abend oder Nacht (2 Minuten, nur bei laufendem Schoner)
      if (src === "weather" || src === "motif" || src === "own") {
        // ab 1.1.0b4: 6 Stufen nach Sonnenstand
        const P = [["", this._t("Echte Tageszeit")], ["twilight_am", this._t("Morgendämmerung")], ["sunrise", this._t("Sonnenaufgang")], ["day", this._t("Tag")],
          ["sunset", this._t("Sonnenuntergang")], ["twilight_pm", this._t("Abenddämmerung")], ["night", this._t("Nacht")]];
        rows.push(this._row(this._t("Tageszeit testen"), { help: this._t("Zeigt die Bilder für die gewählte Tageszeit, solange der Schoner läuft. Nach 2 Minuten wieder echte Tageszeit.") },
          this._select(this._phaseTest || "", P, (x) => { this._phaseTest = x; this._call({ type: "hapanel/config/saver_next", device_id: d.id, phase: x }); })));
      }
      if (!grid) {
        adv.push(this._row(this._t("Übergang"), { help: this._t("Überblenden, Überblenden mit langsamem Zoom (Ken Burns) oder harter Schnitt") },
          this._pick(v.photo_transition || "fade", [["fade", this._t("Überblenden")], ["kenburns", this._t("Überblenden + langsamer Zoom")], ["cut", this._t("Harter Schnitt")]], (x) => save({ photo_transition: x }))));
        if ((v.photo_transition || "fade") !== "cut") adv.push(this._row(this._t("Übergangsdauer"), null, num("transition_ms", 200, 5000, 100, "ms")));
      }
      // Pixabay-Schlüssel: ohne Schlüssel sichtbar (Motiv geht sonst nicht), mit Schlüssel unter Erweitert
      if (pixabay) (src === "motif" && this._pixabay === false ? rows : adv).push(this._pixabayRow());
      photos = this._box(this._t("Fotos"), null, rows, ["saver-photos", adv]);
    }

    return [[content], [photos]];
  }

  // ab 0.61.0b8: Einstellungs-Knopf und Fenster je Schoner-Inhalt (ersetzt „Erweitert“ der Infos und die Karte „Anordnung“)
  _svBtn(kind) {
    const T = { clock: this._t("Uhr"), weather: this._t("Wetter"), entities: this._t("Info-Entitäten"), media: this._t("Wiedergabe") };
    return this._el("button", { class: "t", onclick: () => this._openModal({ title: this._t("Schoner: {0}", T[kind]), wide: true, body: () => this._svBody(kind) }) }, this._t("Bearbeiten"));
  }

  // Klappbereich wie im HA-Karteneditor (Symbol, Titel, Pfeil); offen/zu bleibt beim Neuzeichnen
  _exp(key, title, icon, rows) {
    const open = this._expOpen || (this._expOpen = new Set(["Inhalt"]));
    const det = this._el("details", { class: "exp", ontoggle: () => { det.open ? open.add(key) : open.delete(key); } },
      this._el("summary", {}, this._el("ha-icon", { icon }), this._el("span", { class: "et" }, title), this._el("span", { class: "car" }, "⌄")),
      this._el("div", { class: "expb" }, ...rows.filter(Boolean)));
    det.open = open.has(key);
    return det;
  }

  // Liste von Entitäten mit HA-Auswahl je Eintrag (ändern/entfernen) und leerer Auswahl zum Hinzufügen
  _entList(list, max, domains, onset) {
    const out = list.map((id, i) => this._el("div", { class: "erow" },
      this._entityPicker(id, { domains }, (x) => onset(x ? list.map((y, j) => (j === i ? x : y)) : list.filter((_, j) => j !== i))),
      this._el("button", { class: "x", title: this._t("Entfernen"), "aria-label": this._t("Entfernen"), onclick: () => onset(list.filter((_, j) => j !== i)) }, "✕")));
    if (list.length < max) out.push(this._el("div", { class: "erow" },
      this._entityPicker("", { domains, filter: (e) => !list.includes(e), label: this._t("Entität hinzufügen") }, (x) => { if (x) onset([...list, x]); })));
    return out;
  }

  _svBody(kind) {
    const d = this._dev;
    if (!d) return [];
    const v = d.saver || {};
    const save = (changes) => this._call({ type: "hapanel/config/saver", device_id: d.id, changes });
    const SLOT = [["tl", this._t("Oben links")], ["tc", this._t("Oben Mitte")], ["tr", this._t("Oben rechts")], ["ml", this._t("Mitte links")], ["c", this._t("Mitte")], ["mr", this._t("Mitte rechts")],
      ["bl", this._t("Unten links")], ["bc", this._t("Unten Mitte")], ["br", this._t("Unten rechts")]];
    const SIZE = [["s", this._t("Klein")], ["m", this._t("Mittel")], ["l", this._t("Groß")]];
    const def = v.content === "photos" ? "bl" : "c";
    const place = (e, label) => [
      this._row(label ? this._t("{0}: Position", label) : this._t("Position"), { help: this._t("Raster 3×3. Gleiche Stelle = untereinander; Inhalte überlappen nie, zu große werden verkleinert.") },
        this._pick((v.positions || {})[e] || def, SLOT, (x) => save({ positions: { ...(v.positions || {}), [e]: x } }))),
      this._row(label ? this._t("{0}: Größe", label) : this._t("Größe"), null, this._pick((v.sizes || {})[e] || "m", SIZE, (x) => save({ sizes: { ...(v.sizes || {}), [e]: x } })))];
    const flags = (key, def2, item) => (v[key] || def2).includes(item);
    const flip = (key, def2, item, on, order) => save({ [key]: order.filter((x) => x === item ? on : (v[key] || def2).includes(x)) });
    const out = [];
    const clockDateRows = () => {
      const cd = v.clock_date || [];
      const pickOf = (opts) => opts.find((o) => cd.includes(o)) || "";
      const setPart = (opts, x) => save({ clock_date: [...cd.filter((p) => !opts.includes(p)), ...(x ? [x] : [])] });
      const WD = ["weekday-short", "weekday-long"], DY = ["day-numeric", "day-2-digit"], MO = ["month-numeric", "month-2-digit", "month-short", "month-long"], YR = ["year-numeric", "year-2-digit"];
      return [this._group(this._t("Datum in der Uhr"), this._t("Wie bei der Uhr-Karte: Teile wählen, Reihenfolge und Trenner kommen aus der Sprache. Analog im Zifferblatt, digital unter der Uhrzeit.")),
        this._row(this._t("Wochentag"), null, this._pick(pickOf(WD), [["", this._t("Aus")], ["weekday-short", this._t("Kurz")], ["weekday-long", this._t("Lang")]], (x) => setPart(WD, x))),
        this._row(this._t("Tag"), null, this._pick(pickOf(DY), [["", this._t("Aus")], ["day-numeric", "5"], ["day-2-digit", "05"]], (x) => setPart(DY, x))),
        this._row(this._t("Monat"), null, this._pick(pickOf(MO), [["", this._t("Aus")], ["month-numeric", "12"], ["month-short", this._t("Kurz")], ["month-long", this._t("Lang")]], (x) => setPart(MO, x))),
        this._row(this._t("Jahr"), null, this._pick(pickOf(YR), [["", this._t("Aus")], ["year-numeric", "2026"], ["year-2-digit", "26"]], (x) => setPart(YR, x)))];
    };
    if (kind === "clock") {
      out.push(this._exp("Inhalt", this._t("Inhalt"), "mdi:text-box-outline", [
        this._row(this._t("Art"), null, this._pick(v.clock || "digital", [["digital", this._t("Digital")], ["analog", this._t("Analog")]], (x) => save({ clock: x }))),
        this._row(this._t("Sekunden"), null, this._toggle(v.seconds, (on) => save({ seconds: on }))),
        this._row(this._t("Datum"), null, this._toggle(v.date !== false, (on) => save({ date: on }))),
        // ab 1.2.0b2: Datum in der Uhr wie bei der Uhr-Karte (Teile, Reihenfolge nach Sprache)
        ...clockDateRows()]));
      // ab 0.64.0: concat gehört an die Zeilenliste, nicht an den Klappbereich (seit 0.63.0b5 öffnete sich das Uhr-Fenster nicht)
      out.push(this._exp("Darstellung", this._t("Darstellung"), "mdi:palette-outline", (v.clock !== "analog"
        ? [this._row(this._t("Zeitformat"), null, this._pick(v.time_format || "language", [["language", this._t("Wie Sprache")], ["24", this._t("24 Stunden")], ["12", this._t("12 Stunden")]], (x) => save({ time_format: x })))]
        : [this._row(this._t("Zifferblatt"), null, this._pick(v.face_style || "numbers_upright", [["markers", this._t("Striche")], ["numbers_upright", this._t("Zahlen")], ["numbers", this._t("Zahlen (gedreht)")], ["roman", this._t("Römische Zahlen")], ["roman_upright", this._t("Römische Zahlen (aufrecht)")]], (x) => save({ face_style: x }))),
          this._row(this._t("Markierungen"), null, this._pick(v.ticks || "minute", [["none", this._t("Keine")], ["quarter", this._t("Viertelstunden")], ["hour", this._t("Stunden")], ["minute", this._t("Minuten")]], (x) => save({ ticks: x }))),
          this._row(this._t("Rand"), null, this._toggle(v.border !== false, (on) => save({ border: on }))),
          v.seconds ? this._row(this._t("Sekundenzeiger"), null, this._pick(v.seconds_motion || "continuous", [["continuous", this._t("Gleitend")], ["tick", this._t("Springend")]], (x) => save({ seconds_motion: x }))) : null]
        ).concat(v.content === "photos" ? [this._row(this._t("Hintergrund"), { help: this._t("Nur auf Fotos: analog eine runde Scheibe nur hinter dem Zifferblatt, digital eine getönte Fläche. Aus: Uhr frei mit Schatten.") },
          this._toggle(!!v.clock_backdrop, (on) => save({ clock_backdrop: on })))] : [])));
      out.push(this._exp("Anordnung", this._t("Anordnung"), "mdi:view-grid-outline", [...place("clock", this._t("Uhr")), ...(v.date !== false ? place("date", this._t("Datum")) : [])]));
    } else if (kind === "weather") {
      out.push(this._el("div", { class: "erow" }, this._entityPicker(v.weather || "", { domains: ["weather"], label: this._t("Wetter") }, (x) => save({ weather: x }))));
      if (v.weather) out.push(this._exp("Anordnung", this._t("Anordnung"), "mdi:view-grid-outline", place("weather")));
    } else if (kind === "entities") {
      const doms = ["calendar", "todo", "sensor", "binary_sensor", "media_player", "climate", "input_number", "input_boolean", "input_select", "input_text", "switch", "light", "cover", "lock", "person"];
      const list = [...(v.entities || [])];
      out.push(...this._entList(list, 8, doms, (x) => save({ entities: x })));
      const EC = ["icon", "name", "state", "last_changed"];
      out.push(this._exp("Inhalt", this._t("Inhalt"), "mdi:text-box-outline", [["icon", this._t("Symbol")], ["name", this._t("Name")], ["state", this._t("Zustand")], ["last_changed", this._t("Zuletzt geändert")]].map(([k, l]) =>
        this._row(l, null, this._toggle(flags("entity_content", ["name", "state"], k), (on) => flip("entity_content", ["name", "state"], k, on, EC))))));
      out.push(this._exp("Anordnung", this._t("Anordnung"), "mdi:view-grid-outline", place("entities")));
    } else if (kind === "media") {
      const list = [...(v.media || [])];
      out.push(...this._entList(list, 4, ["media_player"], (x) => save({ media: x })));
      const MC = ["title", "artist", "album", "app"];
      out.push(this._exp("Inhalt", this._t("Inhalt"), "mdi:text-box-outline", [["title", this._t("Titel")], ["artist", this._t("Künstler")], ["album", this._t("Album")], ["app", this._t("App / Quelle")]].map(([k, l]) =>
        this._row(l, null, this._toggle(flags("media_content", ["title", "artist"], k), (on) => flip("media_content", ["title", "artist"], k, on, MC))))));
      out.push(this._exp("Darstellung", this._t("Darstellung"), "mdi:palette-outline", [this._row(this._t("Cover anzeigen"), null, this._toggle(v.media_cover !== false, (on) => save({ media_cover: on })))]));
      out.push(this._exp("Anordnung", this._t("Anordnung"), "mdi:view-grid-outline", place("media")));
    }
    return out;
  }

  /** ab 0.61.0b5: Pixabay-Schlüssel (für alle Displays), Prüfung beim Speichern. */
  _pixabayRow() {
    if (this._pixabay === undefined) {
      this._pixabay = null;
      this._hass.callWS({ type: "hapanel/config/pixabay" }).then((r) => { this._pixabay = !!r.set; this._render(); }).catch(() => { this._pixabay = false; });
    }
    const set = this._pixabay === true;
    const input = this._el("input", { type: "password", placeholder: set ? this._t("gespeichert – neu eingeben zum Ändern") : this._t("API-Schlüssel"), autocomplete: "off" });
    // Knopf: „Speichern“ bei eingetipptem Schlüssel, „Löschen“ wenn einer hinterlegt und das Feld leer ist
    const btn = this._el("button", { class: "t", onclick: async () => {
      const key = input.value.trim();
      btn.disabled = true;
      try {
        const r = await this._hass.callWS({ type: "hapanel/config/pixabay", key });
        this._pixabay = !!r.set; this._toast(r.set ? this._t("Pixabay-Schlüssel gespeichert") : this._t("Pixabay-Schlüssel entfernt"));
      } catch (e) {
        const m = String(e.message || e);
        this._toast(m.includes("invalid_key") ? this._t("Pixabay: Schlüssel ungültig") : `Pixabay: ${m}`, true);
      }
      btn.disabled = false; this._render();
    } });
    const mode = () => {
      const typed = !!input.value.trim();
      btn.textContent = typed || !set ? this._t("Speichern") : this._t("Löschen");
      btn.classList.toggle("danger", !typed && set);
      btn.disabled = !typed && !set;
    };
    input.addEventListener("input", mode);
    mode();
    const sub = this._row(this._t("API-Schlüssel"), { help: this._t("Kostenlos auf pixabay.com/api/docs. Ist ein Schlüssel hinterlegt, entfernt „Löschen“ ihn. Er gilt für alle Displays und verlässt HA nicht.") },
      this._el("div", { class: "pxk" }, input, btn));
    sub.classList.add("sub");
    return sub;
  }

  // --- Medienordner wählen (ab 0.56.0): Ordner in HA-Medien durchklicken, „Diesen Ordner nehmen“ ---
  async _mediaBrowse(id) {
    this._media = { id, loading: true, path: this._media?.path || [] };
    this._pickOpen = true;
    this._render();
    try {
      const r = await this._hass.callWS({ type: "media_source/browse_media", ...(id ? { media_content_id: id } : {}) });
      this._media = { ...this._media, loading: false, node: r };
    } catch (e) { this._media = { ...this._media, loading: false, err: e.message || String(e) }; }
    this._render();
  }

  _mediaPane(onpick) {
    const m = this._media;
    const close = () => { this._media = null; this._pickOpen = false; this._modal = null; this._render(); };
    const box = this._el("div", {});
    const n = m.node;
    const back = m.path.length ? this._el("button", { class: "t", onclick: () => { const p = m.path.slice(0, -1); const prev = m.path[m.path.length - 1]; this._media.path = p; this._mediaBrowse(prev); } }, this._t("← Zurück")) : null;
    box.append(this._el("div", { class: "pick-bar", style: "display:flex;align-items:center;gap:8px" },
      this._el("strong", { style: "flex:1" }, n?.title || this._t("Medien")), back,
      this._el("button", { class: "t", onclick: close }, this._t("Abbrechen"))));
    if (m.loading) { box.append(this._el("div", { class: "muted" }, this._t("Lädt …"))); return box; }
    if (m.err) { box.append(this._el("div", { class: "err" }, this._t("Fehler: {0}", m.err))); return box; }
    const kids = (n.children || []).filter((k) => k.can_expand);
    const list = this._el("div", { class: "pick-list" }, ...(kids.length ? kids.map((k) => this._el("div", { class: "pick-item", onclick: () => {
      this._media.path = [...m.path, m.id]; this._mediaBrowse(k.media_content_id); } },
      this._el("span", { class: "pick-icon" }, "📁"), this._el("span", { class: "pick-text" }, k.title), this._el("span", { class: "pick-meta" }, "›")))
      : [this._el("div", { class: "muted pick-none" }, this._t("Keine Unterordner."))]));
    box.append(list);
    const imgs = (n.children || []).filter((k) => !k.can_expand && (k.media_class === "image" || /^image\//.test(k.media_content_type || ""))).length;
    if (m.id) box.append(this._el("div", { class: "row" }, this._el("label", {}, this._t("Dieser Ordner{0}", imgs ? ` · ${this._t(imgs === 1 ? "{0} Bild" : "{0} Bilder", imgs)}` : "")),
      this._el("button", { class: "b", onclick: () => { const id = m.id; close(); onpick(id); } }, this._t("Ordner nehmen"))));
    return box;
  }

  // --- Dynamic Badges (ab 0.59.0, App ab 2.28) ---
  _liveBadges(d) {
    const b = d.badges || {};
    const save = (changes) => this._call({ type: "hapanel/config/badges", device_id: d.id, changes });
    const card = this._card(this._t("Live-Badges"), { help: this._t("Weggewischte Live-Aktivitäten erscheinen als leuchtende Badges in der Badge-Leiste der Ansicht Aus: nur Leuchtbalken am Rand.") });
    const c = card.content;
    this._headToggle(card, b.enabled !== false, (on) => save({ enabled: on }));
    if (b.enabled === false) return card;
    c.append(this._effect(this._fxBadges(d)));
    // Seiten des Dashboards: ab 0.64.0 (R2) Mehrfachauswahl wie überall (_multi); alle gewählt = leer gespeichert (= alle, auch neue Seiten)
    const opts = (this._viewsOf(d) || []).filter((x) => !x[2]).map(([p, t]) => [p, t]);
    const sel = (b.views || []).filter((p) => opts.some(([x]) => x === p));
    const multi = this._multi("badgeviews", sel.length ? sel : opts.map(([p]) => p), opts, (next) => save({ views: next.length >= opts.length ? [] : next }));
    if (!sel.length) multi.querySelector("summary").textContent = this._t("Alle Seiten");
    c.append(this._row(this._t("Anzeigen auf"), { help: this._t("Auf welchen Seiten des Dashboards die Live-Badges erscheinen") }, opts.length > 1 ? multi : this._el("span", { class: "val" }, this._t("Alle Seiten"))));
    c.append(this._adv("look-badges", [
      this._row(this._t("Badge-Leiste einblenden"), { help: this._t("Hat eine Ansicht keine Badges, wird für die Live-Badges eine Leiste eingeblendet (ohne laufende Aktivität unsichtbar)") },
        this._toggle(b.row !== false, (on) => save({ row: on }))),
      this._row(this._t("Einsortieren"), { help: this._t("Wo die Live-Badges in der Badge-Leiste stehen: links vor den vorhandenen Badges, mittig dazwischen oder rechts dahinter. Gilt nur für Ansichten mit Badge-Leiste.") }, this._pick(b.pos || "center", [["start", this._t("Links vom ersten Badge")], ["center", this._t("Mittig")], ["end", this._t("Rechts vom letzten Badge")]], (x) => save({ pos: x })))]));
    return card;
  }

  // --- Sprachassistent (HP-085) ---
  // --- Gesten-Builder (ab 0.61.0, HP-108) ---
  _gTok(t) {
    const m = /^([a-z]+)([1-3])$/.exec(t || "");
    if (!m) return t;
    const b = (this._labels.G_BASE.find(([k]) => k === m[1]) || [m[1], m[1]])[1];
    return m[2] === "1" ? b : this._t("{0} ({1} Finger)", b, m[2]);
  }

  _gLabel(seq) {
    const parts = [];
    for (const t of seq) { const l = parts[parts.length - 1]; if (l && l[0] === t) l[1]++; else parts.push([t, 1]); }
    return parts.map(([t, n]) => (n > 1 ? `${n}× ` : "") + this._gTok(t)).join(" + ") || "–";
  }

  _gestures(d) {
    const list = d.gestures || [];
    const srcs = d.key_sources || [];
    const card = this._card(srcs.length ? this._t("Gesten und Tasten") : this._t("Gesten"), { help: this._t("Gesten und Tasten am Display belegen: App-Funktion, Ansicht oder Dashboard öffnen, Entität öffnen oder umschalten, Skript. „Nur Ereignis“ meldet eine Geste an die Entität „Geste“ für Automationen; Tasten melden ihr Ereignis immer zusätzlich an die Entität „Taste“.") });
    const c = card.content;
    const tab = srcs.length ? ((this._gTab || {})[d.id] || "gestures") : "gestures";
    if (srcs.length) c.append(this._seg(tab, [["gestures", this._t("Gesten")], ["keys", this._t("Tasten")]], (x) => { this._gTab = { ...(this._gTab || {}), [d.id]: x }; this._render(); }));
    if (tab === "keys") {
      const keys = d.keys || [];
      keys.forEach((k, i) => c.append(this._row(this._kSrc(k.source), { status: `${this._kPress(k.press)} · ${this._gAct(k)}` },
        this._el("button", { class: "t", onclick: () => this._kOpen(d, i) }, this._t("Bearbeiten")))));
      if (!keys.length) c.append(this._el("div", { class: "muted" }, this._t("Keine Taste belegt – alle melden nur ihr Ereignis an HA.")));
      c.append(this._el("div", { class: "row" }, this._el("span", { style: "flex:1" }),
        this._el("button", { class: "t", onclick: () => this._kOpen(d, -1) }, this._t("Hinzufügen"))));
      return card;
    }
    list.forEach((g, i) => c.append(this._row(g.name, { status: `${this._gLabel(g.seq.split(","))} · ${this._gAct(g)}` },
      this._el("button", { class: "t", onclick: () => this._gOpen(d, i) }, this._t("Bearbeiten")))));
    if (!list.length) c.append(this._el("div", { class: "muted" }, this._t("Keine Gesten angelegt.")));
    c.append(this._el("div", { class: "row" }, this._el("span", { style: "flex:1" }),
      this._el("button", { class: "t", onclick: () => this._gOpen(d, -1) }, this._t("Hinzufügen"))));
    return card;
  }

  // Aktion lesbar (ohne „App:“) mit Ziel
  _gAct(c) {
    const st = this._hass?.states || {};
    const l = (this._labels.G_ACTIONS.find(([k]) => k === c.action) || [c.action, c.action])[1].replace(/^App\s?:\s*/, "");
    if (!c.target) return l;
    const t = ["entity", "toggle", "script"].includes(c.action) ? (st[c.target]?.attributes?.friendly_name || c.target) : c.target;
    return `${l}: ${t}`;
  }

  // ab 1.3.0: Ziel je Aktion (Gesten und Tasten gemeinsam); e = Editor-Zustand mit action/target, d = Display
  _actTarget(e, d, upd) {
    const out = [];
    if (e.action === "script") out.push(this._row(this._t("Skript"), null, this._entityPicker(e.target, { domains: ["script"], label: this._t("Skript") }, (x) => upd({ target: x }))));
    if (e.action === "entity") out.push(this._row(this._t("Entität"), { help: this._t("Steht sie auf einer Seite des Dashboards, wechselt das Display dorthin und öffnet die Details; sonst Details als Pop-up") },
      this._entityPicker(e.target, { label: this._t("Entität") }, (x) => upd({ target: x }))));
    if (e.action === "toggle") out.push(this._row(this._t("Entität"), { help: this._t("Schaltet ein oder aus (Licht, Schalter, Abdeckung, Medienplayer …)") },
      this._entityPicker(e.target, { domains: TOGGLE_DOMAINS, label: this._t("Entität") }, (x) => upd({ target: x }))));
    if (e.action === "view") {
      const views = (this._viewsOf(d) || []).map(([p, t]) => [p, t]);
      out.push(this._row(this._t("Ansicht"), { help: this._t("Seite des Dashboards, das das Display zeigt") },
        views.length ? this._select(e.target, [["", this._t("– bitte wählen –")], ...views], (x) => upd({ target: x })) : this._el("span", { class: "val" }, this._t("Lädt …"))));
    }
    if (e.action === "dashboard") {
      const [dash, view = ""] = (e.target || "").split("/");
      const dl = this._dashList();
      const set = (a, v) => upd({ target: a ? (v ? `${a}/${v}` : a) : "" });
      out.push(this._row(this._t("Dashboard"), { help: this._t("Das Display zeigt dieses Dashboard, bis Startansicht, Schoner oder Aufwecken zum eigenen zurückführen") },
        dl ? this._select(dash, [["", this._t("– bitte wählen –")], ...dl], (x) => set(x, "")) : this._el("span", { class: "val" }, this._t("Lädt …"))));
      if (dash) {
        const views = (this._viewsOf({ target: dash }) || []).filter((x) => !x[2]).map(([p, t]) => [p, t]);
        out.push(this._sub(this._row(this._t("Ansicht"), null, this._select(view, [["", this._t("Erste Ansicht")], ...views], (x) => set(dash, x)))));
      }
    }
    return out;
  }

  // ab 1.3.0: Dashboards [url_path, Titel] (null = lädt)
  _dashList() {
    if (this._dashes === undefined) {
      this._dashes = null;
      this._hass.callWS({ type: "lovelace/dashboards/list" })
        .then((l) => { this._dashes = [["lovelace", this._t("Übersicht")], ...(l || []).filter((x) => x.url_path).map((x) => [x.url_path, x.title || x.url_path])]; this._render(); })
        .catch(() => { this._dashes = []; this._render(); });
    }
    return this._dashes;
  }

  _kSrc(src) {
    if (src === "power") return this._t("Ein/Aus-Taste");
    if (src === "input_1") return this._t("Schalteingang");
    return this._t("Taste {0}", (src || "").replace("button_", ""));
  }

  _kPress(p) { return (this._labels.K_PRESS.find(([k]) => k === p) || [p, p])[1]; }

  _kOpen(d, idx) {
    const k = idx >= 0 ? d.keys[idx] : null;
    this._kEdit = { dev: d.id, idx, source: k?.source || d.key_sources[0], press: k?.press || "short", action: k?.action || "screen", target: k?.target || "", err: "" };
    this._openModal({ title: idx >= 0 ? this._t("Taste bearbeiten") : this._t("Taste belegen"), wide: true, body: () => this._kBody() });
  }

  _kBody() {
    const e = this._kEdit;
    const d = (this._data?.displays || []).find((x) => x.id === e.dev);
    if (!d) return [];
    const upd = (ch) => { Object.assign(this._kEdit, ch, { err: "" }); this._render(); };
    const out = [];
    out.push(this._row(this._t("Taste"), null, this._select(e.source, (d.key_sources || []).map((s) => [s, this._kSrc(s)]), (x) => upd({ source: x }))));
    out.push(this._row(this._t("Drücken"), { help: this._t("Lang = mindestens 1 s gehalten; doppelt und dreifach mit höchstens 0,4 s Pause") }, this._select(e.press, this._labels.K_PRESS, (x) => upd({ press: x }))));
    out.push(this._row(this._t("Aktion"), null, this._select(e.action, this._labels.G_ACTIONS.filter(([a]) => a !== "ha"), (x) => upd({ action: x, target: "" }))));
    out.push(...this._actTarget(e, d, upd));
    if (e.err) out.push(this._el("div", { class: "err" }, e.err));
    const others = (d.keys || []).filter((_, i) => i !== e.idx);
    const save = async (list) => { if (await this._call({ type: "hapanel/config/keys", device_id: d.id, keys: list })) this._closeModal(); };
    out.push(this._el("div", { class: "row" },
      e.idx >= 0 ? this._el("button", { class: "t danger", onclick: () => {
        if (this._armed !== "key") { this._armed = "key"; this._render(); setTimeout(() => { if (this._armed === "key") { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; save(others);
      } }, this._armed === "key" ? this._t("Wirklich?") : this._t("Löschen")) : null,
      this._el("span", { style: "flex:1" }),
      this._el("button", { class: "t", onclick: () => this._closeModal() }, this._t("Abbrechen")),
      this._el("button", { class: "b", onclick: () => {
        let err = "";
        if (others.some((k) => k.source === e.source && k.press === e.press)) err = this._t("Diese Taste ist für diese Druckart schon belegt");
        else if (["script", "entity", "toggle", "view", "dashboard"].includes(e.action) && !e.target) err = this._t("Ziel fehlt");
        if (err) { Object.assign(this._kEdit, { err }); this._render(); return; }
        const k = { source: e.source, press: e.press, action: e.action, ...(e.target ? { target: e.target } : {}) };
        const list = [...others];
        if (e.idx >= 0) list.splice(e.idx, 0, k); else list.push(k);
        save(list);
      } }, this._t("Speichern"))));
    return out;
  }

  _gOpen(d, idx) {
    const g = idx >= 0 ? d.gestures[idx] : null;
    this._gEdit = { dev: d.id, idx, name: g?.name || "", seq: g ? g.seq.split(",") : [], action: g?.action || "ha", target: g?.target || "",
      base: "tap", fingers: "1", err: "" };
    this._openModal({ title: idx >= 0 ? this._t("Geste bearbeiten") : this._t("Geste anlegen"), wide: true, body: () => this._gBody() });
  }

  _gBody() {
    const e = this._gEdit;
    const d = (this._data?.displays || []).find((x) => x.id === e.dev);
    if (!d) return [];
    const upd = (ch) => { Object.assign(this._gEdit, ch); this._render(); };
    const out = [];
    out.push(this._row(this._t("Name"), { help: this._t("Erscheint als Ereignistyp der Entität „Geste“ (bei „Nur Ereignis“) und im Protokoll") },
      this._el("input", { type: "text", value: e.name, placeholder: this._t("z. B. Licht an"), onchange: (ev) => { e.name = ev.target.value; } })));
    out.push(this._el("div", { class: "gseq" }, e.seq.length ? e.seq.map((t, i) => this._el("span", { class: "gchip" }, `${i + 1}. ${this._gTok(t)}`))
      : this._el("span", { class: "muted" }, this._t("Noch keine Geste – unten Schritte hinzufügen (bis zu 12)."))));
    out.push(this._row(this._t("Schritt"), { help: this._t("Mehrere Schritte mit höchstens 0,7 s Pause bilden eine Kombination. Einfaches Tippen allein braucht mindestens 3 Schritte, damit normales Bedienen nicht auslöst. Vom Rand nur mit einem Finger.") },
      this._select(e.base, this._labels.G_BASE, (x) => upd({ base: x, fingers: x.startsWith("from") ? "1" : e.fingers })),
      this._select(e.fingers, [["1", this._t("1 Finger")], ["2", this._t("2 Finger")], ["3", this._t("3 Finger")]].filter(([f]) => f === "1" || !e.base.startsWith("from")), (x) => upd({ fingers: x })),
      this._el("button", { class: "t", disabled: e.seq.length >= 12, onclick: () => upd({ seq: [...e.seq, e.base + e.fingers] }) }, this._t("Hinzufügen")),
      this._el("button", { class: "t", disabled: !e.seq.length, onclick: () => upd({ seq: e.seq.slice(0, -1) }) }, this._t("Letzten entfernen"))));
    out.push(this._row(this._t("Aktion"), null, this._select(e.action, this._labels.G_ACTIONS, (x) => upd({ action: x, target: "" }))));
    // ab 0.61.0b3: HA-Entitätsauswahl direkt im Fenster (ein zweites Auswahlfenster schloss den Editor ohne Speichern); ab 1.3.0 gemeinsam mit Tasten
    out.push(...this._actTarget(e, d, upd));
    if (e.err) out.push(this._el("div", { class: "err" }, e.err));
    const others = d.gestures.filter((_, i) => i !== e.idx);
    const save = async (list) => { if (await this._call({ type: "hapanel/config/gestures", device_id: d.id, gestures: list })) this._closeModal(); };
    out.push(this._el("div", { class: "row" },
      // ab 0.64.0 (R6): Löschen zweistufig
      e.idx >= 0 ? this._el("button", { class: "t danger", onclick: () => {
        if (this._armed !== "gesture") { this._armed = "gesture"; this._render(); setTimeout(() => { if (this._armed === "gesture") { this._armed = null; this._render(); } }, 4000); return; }
        this._armed = null; save(others);
      } }, this._armed === "gesture" ? this._t("Wirklich?") : this._t("Löschen")) : null,
      this._el("span", { style: "flex:1" }),
      this._el("button", { class: "t", onclick: () => this._closeModal() }, this._t("Abbrechen")),
      this._el("button", { class: "b", onclick: () => {
        const seq = e.seq.join(",");
        let err = "";
        if (!e.name.trim()) err = this._t("Name fehlt");
        else if (!e.seq.length) err = this._t("Erst Schritte hinzufügen");
        else if (e.seq.every((t) => t === "tap1") && e.seq.length < 3) err = this._t("Zu einfach: Tippen allein braucht mindestens 3 Schritte");
        else if (others.some((g) => g.seq === seq)) err = this._t("Diese Gestenfolge ist schon belegt");
        else if (["script", "entity", "toggle", "view", "dashboard"].includes(e.action) && !e.target) err = this._t("Ziel fehlt");
        if (err) { upd({ err }); return; }
        const g = { name: e.name.trim(), seq, action: e.action, ...(e.target ? { target: e.target } : {}) };
        const list = [...d.gestures];
        if (e.idx >= 0) list[e.idx] = g; else list.push(g);
        save(list);
      } }, this._t("Speichern"))));
    return out;
  }

  _voice(d) {
    const v = d.voice || {};
    const save = (changes) => this._call({ type: "hapanel/config/voice", device_id: d.id, changes });
    const card = this._card(this._t("Sprachassistent"), { help: this._t("Aktivwort auf dem Display, Antwort vom Assistenten in HA") });
    const c = card.content;
    this._headToggle(card, !!v.enabled, (on) => save({ enabled: on }));
    if (!v.enabled) return card;
    c.append(this._row(this._t("Aktivwort"), { help: this._t("Den Assistenten wählt die Entität „Assistent“ des Displays") }, this._pick(v.wake_word, Object.entries(d.wake_words || {}), (w) => save({ wake_word: w }))));
    c.append(this._adv("features-voice", [
      this._row(this._t("Empfindlichkeit"), { help: this._t("Höher: erkennt leiser und weiter weg, aber öfter versehentlich") },
        this._num(v.sensitivity, { min: 0, max: 100, step: 5, unit: "%" }, (x) => save({ sensitivity: x }))),
      this._row(this._t("Ton beim Aktivwort"), null, this._toggle(v.sound, (on) => save({ sound: on })))]));
    return card;
  }

  // ab 0.58.0 (HP-101): Befehle ans Display mit Warte-Fenster (ab 400 ms), danach „Übernommen“ bzw. Fehler mit OK.
  _wait(label) {
    let box = null, done = false;
    const show = () => {
      if (done) return;
      box = this._el("div", { class: "waitbg" }, this._el("div", { class: "waitbox" },
        this._el("div", { class: "spin" }), this._el("div", { class: "wt" }, label || this._t("Wird an das Display gesendet …")),
        this._el("div", { class: "ws" }, this._t("Warte auf Antwort des Displays"))));
      this.shadowRoot.append(box);
      this._waitBox = box;
    };
    const close = () => { if (box) { box.remove(); if (this._waitBox === box) this._waitBox = null; } };
    // ab 0.64.0 (R5): Fenster erst, wenn das Display länger braucht; sonst nur der Hinweis unten
    const timer = setTimeout(show, 1200);
    return {
      ok: (text) => {
        done = true; clearTimeout(timer);
        if (!box) { this._toast(text || this._t("Übernommen")); return; }
        box.firstChild.replaceChildren(this._el("div", { class: "okmark" }, "✓"), this._el("div", { class: "wt" }, text || this._t("Übernommen")));
        setTimeout(close, 900);
      },
      fail: (err) => {
        done = true; clearTimeout(timer);
        if (!box) { this._toast(this._t("Fehler: {0}", err), true); return; }
        box.firstChild.replaceChildren(this._el("div", { class: "errmark" }, "!"), this._el("div", { class: "wt" }, this._t("Display hat nicht bestätigt")),
          this._el("div", { class: "ws" }, String(err)), this._el("button", { class: "t", onclick: close }, "OK"));
      },
    };
  }

  _waitLabel(msg) {
    const k = msg.key;
    if (k === "restart_app") return this._t("App wird neu gestartet …");
    if (k === "reboot") return this._t("Display wird neu gestartet …");
    if (msg.type === "hapanel/config/thermostat") return this._t("Thermostat wird übertragen …");
    return null;
  }

  async _call(msg) {
    const w = msg.type === "hapanel/config/on_device" ? null : this._wait(this._waitLabel(msg));
    try {
      const res = await this._hass.callWS(msg);
      w?.ok(msg.key === "reboot" || msg.key === "restart_app" ? this._t("Befehl angenommen") : null);
      const i = this._data.displays.findIndex((x) => x.id === res.id);
      if (i >= 0) this._data.displays[i] = res;
      this._msg = "";
      if (msg.type !== "hapanel/config/thermostat") this._render();
      return true;
    } catch (e) {
      w?.fail(e.message || e);
      this._msg = this._t("Fehler: {0}", e.message || e);
      this._render();
      return false;
    }
  }
}

customElements.define("hapanel-panel", HaPanelPanel);
