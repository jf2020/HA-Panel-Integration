import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUAGES, SOURCE, resolveLanguage, setCatalog, translate } from '../custom_components/hapanel/frontend/hapanel-i18n.js?v=2';

const dir = new URL('../custom_components/hapanel/frontend/i18n/', import.meta.url);
const catalogs = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json'))
  .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(new URL(f, dir), 'utf8'))]));
for (const [language, messages] of Object.entries(catalogs)) setCatalog(language, messages);
const messages = catalogs.en;

test('locale selection supports regional profiles, explicit override and English fallback', () => {
  assert.equal(resolveLanguage('auto', 'fr-CA'), 'fr');
  assert.equal(resolveLanguage('', 'de_DE'), 'de');
  assert.equal(resolveLanguage('en', 'fr'), 'en');
  assert.equal(resolveLanguage('auto', 'sv'), 'en');
  assert.equal(resolveLanguage('auto', 'nl-BE'), 'nl');
  assert.equal(resolveLanguage(null, null), 'en');
});

test('one file per language, listed in LANGUAGES, with the same keys and placeholders as English', () => {
  const fields = s => [...s.matchAll(/\{\d+\}/g)].map(x => x[0]).sort();
  assert.deepEqual(Object.keys(catalogs).sort(), LANGUAGES.map(([code]) => code).filter((c) => c !== SOURCE).sort());
  for (const [language, catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(messages).sort(), language);
    for (const [source, value] of Object.entries(catalog)) {
      assert.equal(typeof value, 'string', `${language}: ${source}`);
      assert.ok(value.trim(), `${language}: ${source}`);
      assert.deepEqual(fields(value), fields(source), `${language}: ${source}`);
    }
  }
});

test('all direct translation calls have catalog entries', () => {
  const source = readFileSync(new URL('../custom_components/hapanel/frontend/hapanel-panel.js', import.meta.url), 'utf8');
  for (const match of source.matchAll(/this\._(?:t|svgText)\("((?:\\.|[^"\\])*)"/g)) {
    const key = JSON.parse('"' + match[1] + '"');
    assert.ok(Object.hasOwn(messages, key), key);
  }
});

test('interpolation preserves user values, including replacement syntax and markup', () => {
  assert.equal(translate('en', 'Fehler: {0}', '$& <Cuisine> {1}'), 'Error: $& <Cuisine> {1}');
  assert.equal(translate('fr', 'Zeitplan übernehmen ({0} Displays)', 2), 'Appliquer le programme (2 écrans)');
  assert.equal(translate('de', 'Fehler: {0}', 'x'), 'Fehler: x');
  assert.equal(translate('fr', 'User-defined name'), 'User-defined name');
});

let Panel;
globalThis.HTMLElement = class { addEventListener() {} attachShadow() { this.shadowRoot = { querySelectorAll: () => [], addEventListener() {} }; } };
globalThis.customElements = { define: (_name, cls) => { Panel = cls; } };
const storage = new Map();
globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
await import('../custom_components/hapanel/frontend/hapanel-panel.js');
function panel(user = 'alice', language = 'en') {
  const p = new Panel();
  p._hass = { user: { id: user }, locale: { language } };
  return p;
}

test('choice is persisted, isolated by user, and translated caches refresh', () => {
  storage.clear();
  const p = panel();
  let changed;
  p._select = (value, options, change) => { changed = change; return { setAttribute() {} }; };
  p._el = () => ({});
  p._render = () => {};
  p._languageControl();
  changed('fr');
  assert.equal(storage.get('hapanel.language.alice'), 'fr');
  assert.equal(p._labels.AREAS[1][1], 'Écran');
  assert.equal(panel()._language, 'fr');
  assert.equal(panel('bob')._language, 'en');
  p._hass.user.id = 'bob';
  assert.equal(p._labels.AREAS[1][1], 'Screen');
  p._hass.locale.language = 'de';
  assert.equal(p._language, 'de');
});

test('language changes leave option IDs and entity values unchanged', () => {
  storage.clear();
  const en = panel('alice', 'en'), fr = panel('bob', 'fr');
  for (const key of ['DAYS', 'PRESETS', 'TEMPS', 'AREAS', 'AUTO_SOURCES']) {
    assert.deepEqual(en._labels[key].map(x => x[0]), fr._labels[key].map(x => x[0]));
  }
  assert.equal(fr._svgText('Fehler: {0}', '<b>"x" & y</b>'), 'Erreur : &lt;b&gt;&quot;x&quot; &amp; y&lt;/b&gt;');
  assert.match(fr._gfxWake(), /Proximité : veille/);
});

test('unavailable storage still allows an in-memory language choice', () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  try {
    const p = panel('private', 'fr');
    assert.equal(p._language, 'fr');
    p._languageChoice = 'en';
    assert.equal(p._language, 'en');
  } finally { globalThis.localStorage = saved; }
});

test('built-in options use the chosen language without translating custom names', () => {
  const fr = panel('option-test', 'fr');
  assert.equal(fr._optionLabel('theme', 'system'), 'Sélectionné par le serveur');
  assert.equal(fr._optionLabel('theme', 'default'), 'Par défaut');
  assert.equal(fr._optionLabel('theme', 'My theme'), 'My theme');
  assert.equal(fr._optionLabel('theme_mode', 'dark'), 'Sombre');
});

test('all labels of built-in lists and help texts have catalog entries', () => {
  const p = panel('labels', 'de');
  const missing = new Set();
  const visit = (v) => {
    if (typeof v === 'string') { if (/[A-Za-zÄÖÜäöüß]{2}/.test(v) && !Object.hasOwn(messages, v)) missing.add(v); }
    else if (v instanceof Set) [...v].forEach(visit);
    else if (Array.isArray(v)) v.forEach((x, i) => (Array.isArray(v[0]) || typeof v[0] !== 'string' || i > 0 || v.length !== 2 ? visit(x) : null));
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  const labels = p._labels;
  for (const [key, value] of Object.entries(labels)) {
    if (key === 'CARD_MENU') Object.keys(value).forEach(visit);
    else visit(value);
  }
  assert.deepEqual([...missing], []);
});

test('Luxe editor labels are translated in French and English', () => {
  const source = readFileSync(new URL('../custom_components/hapanel/frontend/hapanel-luxe.js', import.meta.url), 'utf8');
  for (const match of source.matchAll(/\b(?:t|field|button)\('([^']+)'/g)) {
    assert.ok(Object.hasOwn(catalogs.en, match[1]), match[1]);
    assert.ok(Object.hasOwn(catalogs.fr, match[1]), match[1]);
  }
});

const { openLuxe, luxeCard } = await import('../custom_components/hapanel/frontend/hapanel-luxe.js');
function luxeEditor(device) {
  let modal, sent;
  const node = (tag, attrs, ...children) => ({ tag, attrs, children: children.flat().filter(Boolean) });
  const p = {
    _t: s => s,
    _el: node,
    _row: (label, help, control) => node('row', { label, help }, control),
    _select: (value, options, change) => node('select', { value, options, change }),
    _box: (title, help, children) => node('box', { title, help }, children),
    _openModal: value => { modal = value; },
    _closeModal: () => { modal = undefined; },
    _render: () => {},
    _call: async message => { sent = structuredClone(message); return true; },
  };
  const all = (nodes) => nodes.flatMap(n => [n, ...all(n.children || [])]);
  return { p, nodes: () => all(modal.body()), sent: () => sent, closed: () => !modal };
}

test('Luxe edits survive rerenders, are isolated from saved state, and save per device', async () => {
  const d = { id: 'display-one', luxe: { version: 1, mode: 'classic', dashboard: 'wall', rooms: { kitchen: { image: '/local/old.webp' } } } };
  const e = luxeEditor(d);
  openLuxe(e.p, d);
  const row = e.nodes().find(n => n.attrs?.label === 'Raumbild');
  row.children[0].attrs.value = '/local/new.webp'; // The browser updates the input before dispatching input.
  row.children[0].attrs.oninput({ target: { value: '/local/new.webp' } });
  assert.equal(e.nodes().find(n => n.attrs?.label === 'Raumbild'), row); // State refresh keeps open details/focus.
  assert.equal(d.luxe.rooms.kitchen.image, '/local/old.webp');
  assert.equal(e.nodes().find(n => n.attrs?.label === 'Raumbild').children[0].attrs.value, '/local/new.webp');
  await e.nodes().find(n => n.tag === 'button' && n.children.includes('Speichern')).attrs.onclick();
  assert.equal(e.sent().device_id, 'display-one');
  assert.equal(e.sent().config.rooms.kitchen.image, '/local/new.webp');
  assert.ok(e.closed());
});

test('Luxe cancellation sends nothing and unsupported devices cannot select Luxe', () => {
  const d = { id: 'old-display', luxe_supported: false };
  const e = luxeEditor(d);
  assert.equal(luxeCard(e.p, d).children[0].children[0].disabled, true);
  openLuxe(e.p, d);
  e.nodes().find(n => n.tag === 'button' && n.children.includes('Abbrechen')).attrs.onclick();
  assert.equal(e.sent(), undefined);
  assert.ok(e.closed());
});

test('solar scene edits preserve cropped layers through rerenders and save', async () => {
  const scene = { layout: 'panorama', images: { morning: '/local/am.webp', noon: '/local/day.webp', evening: '/local/pm.webp', night: '/local/night.webp' },
    overlays: [{ entity: 'light.ceiling', image: '/local/ceiling.webp', x: 0.2, y: 0.1, width: 0.6, height: 0.7, brightness: true }] };
  const d = { id: 'scene-display', luxe_scene_supported: true, luxe: { version: 1, mode: 'luxe', rooms: { kitchen: { scene } } } };
  const e = luxeEditor(d); openLuxe(e.p, d);
  e.nodes().find(n => n.attrs?.label === 'Morgenbild').children[0].attrs.oninput({ target: { value: '/local/new-am.webp' } });
  e.nodes().find(n => n.tag === 'button' && n.children.includes('Lichtebene hinzufügen')).attrs.onclick();
  assert.equal(e.nodes().find(n => n.attrs?.label === 'Morgenbild').children[0].attrs.value, '/local/new-am.webp');
  const layers = e.nodes().filter(n => n.tag === 'details' && n.children.some(c => c.tag === 'summary' && c.children.includes('Neue Lichtebene')));
  const newLayer = layers[0];
  newLayer.children.find(n => n.attrs?.label === 'Entität').children[0].attrs.oninput({ target: { value: 'switch.hood' } });
  newLayer.children.find(n => n.attrs?.label === 'Transparentes Lichtbild').children[0].attrs.oninput({ target: { value: '/local/hood.webp' } });
  await e.nodes().find(n => n.tag === 'button' && n.children.includes('Speichern')).attrs.onclick();
  const saved = e.sent().config.rooms.kitchen.scene;
  assert.deepEqual(saved.overlays[0], scene.overlays[0]);
  assert.equal(saved.overlays[1].entity, 'switch.hood');
  assert.equal(saved.images.morning, '/local/new-am.webp');
  assert.equal(scene.images.morning, '/local/am.webp');
  assert.equal(scene.overlays.length, 1);
});

test('solar scene creation is only offered on capable displays', () => {
  for (const supported of [false, true]) {
    const d = { id: 'display', luxe_scene_supported: supported, luxe: { version: 1, mode: 'luxe', rooms: { kitchen: {} } } };
    const e = luxeEditor(d); openLuxe(e.p, d);
    assert.equal(e.nodes().some(n => n.tag === 'button' && n.children.includes('Tageslichtszene hinzufügen')), supported);
  }
});

test('image controls retain normalized positions and labels when changing layout', async () => {
  const d = { id: 'touch-display', luxe_scene_controls_supported: true, luxe: { version: 1, mode: 'luxe', rooms: { kitchen: {
    scene: { images: { morning: '/local/am', noon: '/local/day', evening: '/local/pm', night: '/local/night' }, hotspots: [{ entity: 'light.ceiling', name: 'Ceiling', x: .4, y: .2 }] },
  } } } };
  const e = luxeEditor(d); openLuxe(e.p, d);
  e.nodes().find(n => n.attrs?.label === 'Horizontale Position (%)').children[0].attrs.oninput({ target: { value: '65' } });
  e.nodes().find(n => n.attrs?.label === 'Bildformat').children[0].attrs.change('sidebar');
  e.nodes().find(n => n.tag === 'button' && n.children.includes('Lichtebene hinzufügen')).attrs.onclick();
  assert.equal(e.nodes().find(n => n.attrs?.label === 'Horizontale Position (%)').children[0].attrs.value, '65');
  await e.nodes().find(n => n.tag === 'button' && n.children.includes('Speichern')).attrs.onclick();
  const saved = e.sent().config.rooms.kitchen.scene;
  assert.equal(saved.layout, 'sidebar');
  assert.deepEqual(saved.hotspots, [{ entity: 'light.ceiling', name: 'Ceiling', x: .65, y: .2 }]);
  assert.equal(d.luxe.rooms.kitchen.scene.hotspots[0].x, .4);
});

test('scene buttons require capability and retain labels, order and draft isolation', async () => {
  const scene = { images: { morning: '/local/am', noon: '/local/day', evening: '/local/pm', night: '/local/night' },
    buttons: [{ entity: 'scene.relax', name: 'Relax', icon: 'mdi:palette' }, { entity: 'script.room_off', name: 'All off' }] };
  const d = { id: 'scene-buttons', luxe_scene_buttons_supported: false, luxe: { version: 1, mode: 'luxe', rooms: { room: { scene } } } };
  const e = luxeEditor(d); openLuxe(e.p, d);
  assert.ok(!e.nodes().some(n => n.tag === 'button' && n.children.includes('Szenentaste hinzufügen')));
  d.luxe_scene_buttons_supported = true; openLuxe(e.p, d);
  assert.ok(e.nodes().some(n => n.tag === 'button' && n.children.includes('Szenentaste hinzufügen')));
  const details = e.nodes().find(n => n.tag === 'details' && n.children.some(c => c.tag === 'summary' && c.children.includes('All off')));
  details.children.find(n => n.attrs?.label === 'Name').children[0].attrs.oninput({ target: { value: 'Tout éteindre' } });
  details.children.find(n => n.tag === 'button' && n.children.includes('Nach oben')).attrs.onclick();
  await e.nodes().find(n => n.tag === 'button' && n.children.includes('Speichern')).attrs.onclick();
  assert.deepEqual(e.sent().config.rooms.room.scene.buttons, [{ entity: 'script.room_off', name: 'Tout éteindre' }, scene.buttons[0]]);
  assert.equal(scene.buttons[1].name, 'All off');
});
