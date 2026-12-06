/** Native presentation editor. Drafts are separate from saved per-device configuration. */
export function luxeCard(p, d) {
  const t = (s, ...args) => p._t(s, ...args);
  const cfg = d.luxe || { version: 1, mode: 'classic', dashboard: '', rooms: {} };
  const mode = p._select(cfg.mode, [['classic', t('Klassisch')], ['luxe', 'Luxe']], value =>
    p._call({ type: 'hapanel/config/luxe', device_id: d.id, config: { ...cfg, mode: value } }));
  mode.disabled = !d.luxe_supported && cfg.mode !== 'luxe';
  return p._box('Native Luxe', null, [
    p._row(t('Darstellung'), { help: t('Luxe verwendet native Raumseiten mit Bildern. Nicht konfigurierte Räume bleiben klassisch.') }, mode),
    !d.luxe_supported ? p._el('p', {}, t('Diese App unterstützt Luxe noch nicht. Bitte zuerst die App aktualisieren.')) : null,
    p._el('button', { class: 't', onclick: () => openLuxe(p, d) }, t('Räume bearbeiten')),
  ]);
}

export function openLuxe(p, d) {
  const t = (s, ...args) => p._t(s, ...args);
  const cfg = structuredClone(d.luxe || { version: 1, mode: 'classic', dashboard: '', rooms: {} });
  let selected = Object.keys(cfg.rooms)[0] || '';
  let error = '';
  let contents = null;
  let jsonDraft = null;
  const input = (value, change, placeholder = '') => p._el('input', {
    type: 'text', value, placeholder, style: 'width:100%;box-sizing:border-box',
    oninput: ev => change(ev.target.value),
  });
  const field = (label, value, change, placeholder) => p._row(t(label), null, input(value || '', change, placeholder));
  const button = (label, click) => p._el('button', { class: 't', onclick: click }, t(label));
  const refresh = () => { contents = null; p._render(); };
  const setText = (obj, key, value) => { if (value) obj[key] = value; else delete obj[key]; };
  const body = () => {
    // HA state updates rerender the sidebar; retain the same form nodes and draft while editing.
    if (contents) return contents;
    const out = [
      p._el('p', {}, t('Entwürfe werden erst mit Speichern übertragen. Bilder: /local/… oder HTTP(S). Ohne Kachelliste werden die Dashboard-Entitäten verwendet.')),
      error ? p._el('p', { class: 'err', role: 'alert' }, error) : null,
      field('Dashboard-Pfad', cfg.dashboard, value => { cfg.dashboard = value; }, 'wall-panel'),
      p._row(t('Darstellung'), null, p._select(cfg.mode, [['classic', t('Klassisch')], ['luxe', 'Luxe']], value => { cfg.mode = value; })),
      p._row(t('Raum'), null, p._select(selected, [['', t('– bitte wählen –')], ...Object.keys(cfg.rooms).map(x => [x, x])], value => { selected = value; refresh(); })),
    ];
    let newPath = '';
    out.push(p._row(t('Neuer Raum-Pfad'), null, p._el('div', {}, input('', value => { newPath = value.trim(); }, 'living-room'),
      button('Hinzufügen', () => {
        if (!newPath || newPath.length > 100 || newPath.includes('/') || Object.hasOwn(cfg.rooms, newPath) || Object.keys(cfg.rooms).length >= 24) {
          error = t('Bitte einen eindeutigen Raum-Pfad angeben (maximal 24 Räume).'); refresh(); return;
        }
        Object.defineProperty(cfg.rooms, newPath, { value: {}, enumerable: true, writable: true, configurable: true });
        selected = newPath; error = ''; refresh();
      }))));
    const room = cfg.rooms[selected];
    if (room) {
      out.push(field('Raumbild', room.image, value => setText(room, 'image', value), '/local/luxe/room.webp'));
      out.push(field('Bild bei eingeschaltetem Licht', room.image_on, value => setText(room, 'image_on', value)));
      out.push(field('Nachtbild', room.image_night, value => setText(room, 'image_night', value)));
      out.push(field('Licht für den Bildwechsel', room.light, value => setText(room, 'light', value), 'light.living_room'));
      if (room.scene) {
        const scene = room.scene;
        const fields = [
          p._el('p', {}, t('Automatisch nach Sonnenstand: Morgen, Tag, Abend und Nacht.')),
          field('Morgenbild', scene.images.morning, value => { scene.images.morning = value; }),
          field('Tagesbild', scene.images.noon, value => { scene.images.noon = value; }),
          field('Abendbild', scene.images.evening, value => { scene.images.evening = value; }),
          field('Nachtbild', scene.images.night, value => { scene.images.night = value; }),
          p._row(t('Bildformat'), null, p._select(scene.layout || 'fit', [['fit', t('Im Raumbild einpassen')], ['panorama', t('Panorama mit seitlichen Kacheln')], ...(d.luxe_scene_controls_supported || scene.layout === 'sidebar' ? [['sidebar', t('Bild mit einer festen Kachelspalte')]] : [])], value => { scene.layout = value; })),
          field('Seitenverhältnis', String(scene.aspect_ratio || 16 / 9), value => { scene.aspect_ratio = Number(value); }),
        ];
        (scene.overlays || []).forEach((layer, index) => fields.push(p._el('details', {}, p._el('summary', {}, layer.entity || t('Neue Lichtebene')),
          field('Entität', layer.entity, value => { layer.entity = value; }),
          field('Transparentes Lichtbild', layer.image, value => { layer.image = value; }),
          p._row(t('Helligkeit der Lichtquelle übernehmen'), null, p._select(String(layer.brightness !== false), [['true', t('Ein')], ['false', t('Aus')]], value => { layer.brightness = value === 'true'; })),
          button('Entfernen', () => { scene.overlays.splice(index, 1); refresh(); }))));
        fields.push(button('Lichtebene hinzufügen', () => { scene.overlays ||= []; if (scene.overlays.length < 12) scene.overlays.push({ entity: '', image: '' }); refresh(); }));
        (scene.hotspots || []).forEach((spot, index) => fields.push(p._el('details', {}, p._el('summary', {}, spot.name || spot.entity || t('Neuer Bildschalter')),
          field('Entität', spot.entity, value => { spot.entity = value; }),
          field('Name', spot.name, value => setText(spot, 'name', value)),
          field('Symbol', spot.icon, value => setText(spot, 'icon', value)),
          field('Horizontale Position (%)', String(spot.x * 100), value => { spot.x = Number(value) / 100; }),
          field('Vertikale Position (%)', String(spot.y * 100), value => { spot.y = Number(value) / 100; }),
          button('Entfernen', () => { scene.hotspots.splice(index, 1); refresh(); }))));
        if (d.luxe_scene_controls_supported) fields.push(button('Bildschalter hinzufügen', () => {
          scene.hotspots ||= []; if (scene.hotspots.length < 12) scene.hotspots.push({ entity: '', x: .5, y: .5 }); refresh();
        }));
        (scene.buttons || []).forEach((preset, index) => fields.push(p._el('details', {}, p._el('summary', {}, preset.name || preset.entity || t('Neue Szenentaste')),
          field('Entität', preset.entity, value => { preset.entity = value; }, 'scene.relax'),
          field('Name', preset.name, value => setText(preset, 'name', value)),
          field('Symbol', preset.icon, value => setText(preset, 'icon', value)),
          button('Nach oben', () => { if (index > 0) [scene.buttons[index - 1], scene.buttons[index]] = [scene.buttons[index], scene.buttons[index - 1]]; refresh(); }),
          button('Entfernen', () => { scene.buttons.splice(index, 1); refresh(); }))));
        if (d.luxe_scene_buttons_supported) fields.push(
          p._el('p', {}, t('Bis zu vier Glastasten am unteren Bildrand: Szene oder Skript starten, Helfer umschalten.')),
          button('Szenentaste hinzufügen', () => {
            scene.buttons ||= []; if (scene.buttons.length < 4) scene.buttons.push({ entity: '' }); refresh();
          }));
        fields.push(button('Tageslichtszene entfernen', () => { delete room.scene; refresh(); }));
        out.push(p._el('details', {}, p._el('summary', {}, t('Tageslichtszene und Lichtebenen')), ...fields));
      } else if (d.luxe_scene_supported) out.push(button('Tageslichtszene hinzufügen', () => {
        room.scene = { layout: 'panorama', aspect_ratio: 16 / 9, images: { morning: room.image || '', noon: room.image || '', evening: room.image || '', night: room.image_night || room.image || '' }, overlays: [] };
        refresh();
      }));
      out.push(field('Schnellzugriffe (bis zu 4, kommagetrennt)', (room.shortcuts || []).join(', '), value => { room.shortcuts = value.split(',').map(x => x.trim()).filter(Boolean); }));
      out.push(p._el('h3', {}, t('Kacheln')));
      if (!room.tiles) out.push(p._el('p', {}, t('Dashboard-Entitäten werden automatisch übernommen.')));
      (room.tiles || []).forEach((tile, i) => {
        const rows = [
          field('Entität', tile.entity, value => { tile.entity = value; }, 'light.living_room'),
          field('Name', tile.name, value => setText(tile, 'name', value)),
          field('Symbol', tile.icon, value => setText(tile, 'icon', value), 'mdi:lightbulb'),
          field('Bild', tile.image, value => setText(tile, 'image', value)),
          field('Bild bei eingeschaltetem Licht', tile.image_on, value => setText(tile, 'image_on', value)),
          p._row(t('Helligkeitsregler'), null, p._select(String(tile.brightness !== false), [['true', t('Ein')], ['false', t('Aus')]], value => { tile.brightness = value === 'true'; })),
          p._el('div', {}, button('Nach oben', () => { if (i > 0) [room.tiles[i - 1], room.tiles[i]] = [room.tiles[i], room.tiles[i - 1]]; refresh(); }),
            button('Entfernen', () => { room.tiles.splice(i, 1); refresh(); })),
        ];
        out.push(p._el('details', {}, p._el('summary', {}, tile.name || tile.entity || t('Neue Kachel')), ...rows));
      });
      out.push(p._el('div', {}, button('Kachel hinzufügen', () => {
        room.tiles ||= [];
        if (room.tiles.length < 48) room.tiles.push({ entity: '' });
        refresh();
      }), button('Dashboard-Kacheln verwenden', () => { delete room.tiles; refresh(); }),
      button('Raum entfernen', () => { delete cfg.rooms[selected]; selected = Object.keys(cfg.rooms)[0] || ''; refresh(); })));
    }
    let json = jsonDraft ?? JSON.stringify(cfg, null, 2);
    const editor = p._el('textarea', { 'aria-label': t('Konfiguration (JSON)'), style: 'width:100%;min-height:200px;box-sizing:border-box',
      oninput: ev => { jsonDraft = json = ev.target.value; } }, json);
    out.push(p._el('details', { ontoggle: ev => { if (ev.target.open && jsonDraft === null) editor.value = json = JSON.stringify(cfg, null, 2); } }, p._el('summary', {}, t('Konfiguration (JSON)')), editor,
      button('JSON übernehmen', () => {
        try {
          const value = JSON.parse(json);
          if (!value || value.version !== 1 || !['classic', 'luxe'].includes(value.mode) || !value.rooms || typeof value.rooms !== 'object' || Array.isArray(value.rooms)) throw Error('Invalid configuration');
          for (const room of Object.values(value.rooms)) {
            if (!room || typeof room !== 'object' || Array.isArray(room)) throw Error('Invalid room');
            if (room.shortcuts !== undefined && (!Array.isArray(room.shortcuts) || room.shortcuts.some(x => typeof x !== 'string'))) throw Error('Invalid shortcuts');
            if (room.tiles !== undefined && (!Array.isArray(room.tiles) || room.tiles.some(x => !x || typeof x !== 'object' || Array.isArray(x)))) throw Error('Invalid tiles');
            if (room.scene !== undefined && (!room.scene || typeof room.scene !== 'object' || !room.scene.images || typeof room.scene.images !== 'object' || Array.isArray(room.scene.images) || (room.scene.overlays !== undefined && (!Array.isArray(room.scene.overlays) || room.scene.overlays.some(x => !x || typeof x !== 'object' || Array.isArray(x)))))) throw Error('Invalid scene');
            if (room.scene?.buttons !== undefined && (!Array.isArray(room.scene.buttons) || room.scene.buttons.some(x => !x || typeof x !== 'object' || Array.isArray(x)))) throw Error('Invalid scene buttons');
            if (room.scene?.hotspots !== undefined && (!Array.isArray(room.scene.hotspots) || room.scene.hotspots.some(x => !x || typeof x !== 'object' || Array.isArray(x)))) throw Error('Invalid scene controls');
          }
          for (const key of Object.keys(cfg)) delete cfg[key];
          Object.assign(cfg, value); jsonDraft = null; selected = Object.keys(cfg.rooms)[0] || ''; error = ''; refresh();
        } catch (_) { error = t('Ungültige JSON-Konfiguration'); refresh(); }
      })));
    out.push(p._el('div', {}, button('Speichern', async () => {
      if (await p._call({ type: 'hapanel/config/luxe', device_id: d.id, config: cfg })) p._closeModal();
      else { error = p._msg; refresh(); }
    }), button('Abbrechen', () => p._closeModal())));
    contents = out.filter(Boolean);
    return contents;
  };
  p._openModal({ title: t('Räume bearbeiten'), wide: true, body });
}
