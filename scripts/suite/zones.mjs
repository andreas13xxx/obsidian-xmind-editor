// Writes test/suite/zones.xmind: zones, the framed areas of XMind 27 (see xmind.com/structure, "Zone"). A zone has a title
// bar and a frame and holds free (floating) topics; zones can lie side by side, overlap and nest. The field names come from
// the code of XMind 27 itself (its JSON writer for a zone): `id`, `title`, `position` {x,y} (top left), `size`
// {width,height}, `items` (ids of the floating topics and zones inside), `folded`, `lockRatio`, `autoFitContent`,
// `style.properties`. The names of the style properties are a guess, and so is the origin of `position` (taken as the
// same as the floating topics', whose position is their centre): open the file in XMind 27 and compare it with the
// sheet titles.
// Usage: node scripts/suite/zones.mjs
import { id, resetIds, writeXmind } from './lib.mjs';

resetIds('zones');

const T = (title, extra = {}) => ({ id: id(), title, ...extra });
// XMind draws the free items of a sheet by `arrangeableLayerOrder` (bottom first, the central topic first): the zones in the
// order of `zones`, so a zone that lies inside another must come after it, or XMind 27 hides it. The topics inside a zone
// are not listed: they follow their zone.
const sheet = (title, root, zones) => {
  const inZones = new Set(zones.flatMap((z) => z.items ?? []));
  const free = (root.children.detached ?? []).filter((t) => !inZones.has(t.id)).map((t) => t.id);
  const rootId = root.id;
  return { id: id(), class: 'sheet', title, rootTopic: { class: 'topic', ...root, structureClass: 'org.xmind.ui.map.unbalanced' }, zones, arrangeableLayerOrder: [rootId, ...zones.map((z) => z.id), ...free] };
};
const colours = (fill, line, more = {}) => ({ style: { id: id(), properties: { 'svg:fill': fill, 'border-line-color': line, 'border-line-width': '3pt', ...more } } });

// width of a floating topic of about this text (the plugin measures the real one; this only has to be close)
const wide = (s) => Math.round(s.length * 7.4 + 30);
const STEP = 58;
const PAD = 36;

/**
 * A zone with its topics in a column. `x`, `y` is the top left of the frame; the frame is as wide as the widest topic
 * and as high as the column. Returns { zone, topics, w, h } so that a zone can be put round other zones.
 */
function column(title, lines, x, y, style = {}, minW = 0) {
  const w = Math.max(minW, ...lines.map(wide)) + 2 * PAD;
  const h = lines.length * STEP + 2 * PAD - 14;
  const topics = lines.map((l, i) => T(l, { position: { x: x + w / 2, y: y + PAD + 18 + i * STEP } }));
  const zone = { id: id(), title, position: { x, y }, size: { width: w, height: h }, items: topics.map((t) => t.id), ...style };
  return { zone, topics, w, h };
}
const root = (title, topics) => ({ id: id(), title, children: { detached: topics } });

// ---- 1. three zones side by side: a trip, one zone per stage, each in its own colour
let s1;
{
  const a = column('Vorher', ['Flug buchen', 'Hotel in Alfama', 'Reisepass prüfen', 'Sonnencreme kaufen'], -760, -430, colours('#eef5ff', '#3d6fb6'), 230);
  const b = column('Vor Ort', ['Tram 28 fahren', 'Pastéis de Belém', 'Sonnenuntergang am Miradouro', 'Fado-Abend'], -760 + a.w + 70, -430, colours('#fff4e6', '#d9730d'), 300);
  const c = column('Danach', ['Fotos sortieren', 'Rezept für Bacalhau', 'Nächstes Ziel: Porto'], -760 + a.w + b.w + 140, -430, colours('#ecf8ee', '#2f8f4e'), 230);
  s1 = sheet('1 Reise nach Lissabon', root('Lissabon', [...a.topics, ...b.topics, ...c.topics]), [a.zone, b.zone, c.zone]);
}

// ---- 2. a zone round other zones: a balcony with a sunny and a shady side. XMind 27 has no zone in a zone in the file (a topic
// belongs to one zone); the inner zones just lie inside the frame of the outer one, and come after it in the layer order
let s2;
{
  const sun = column('Sonnenseite', ['Tomaten', 'Basilikum', 'Lavendel'], -420, -380, colours('#fff9db', '#e0a100'), 200);
  const shade = column('Schattenseite', ['Farn', 'Minze', 'Funkien'], -420 + sun.w + 50, -380, colours('#e9f3f0', '#3b7f70'), 200);
  const wall = T('Rankgitter mit Efeu', { position: { x: -420 + sun.w / 2, y: -380 + sun.h + 40 } });
  const x0 = -420 - 40;
  const outer = { id: id(), title: 'Mein Balkon', position: { x: x0, y: -380 - 80 }, size: { width: sun.w + shade.w + 50 + 80, height: sun.h + 168 }, items: [wall.id], ...colours('#ffffff', '#5b4b8a') };
  s2 = sheet('2 Zonen in einer Zone', root('Balkon', [...sun.topics, ...shade.topics, wall]), [outer, sun.zone, shade.zone]);
}

// ---- 3. two zones that overlap, and what the options of a zone do: no title, empty, folded, fitted, fixed ratio
let s3;
{
  const a = column('Idee', ['Blog starten', 'Newsletter'], -700, -440, colours('#f3e8ff', '#7b3fb3'), 200);
  const b = column('Umsetzung', ['Domain kaufen', 'Erster Beitrag'], -700 + a.w - 60, -440 + a.h - 10, colours('#e6fbff', '#0f8aa6'), 200);
  const small = (title, x, y, extra, label) => {
    const t = label ? T(label, { position: { x: x + 110, y: y + 70 } }) : undefined;
    return { t, zone: { id: id(), ...(title && { title }), position: { x, y }, size: { width: 220, height: 130 }, items: t ? [t.id] : [], ...extra } };
  };
  const opts = [
    small(undefined, 120, -440, colours('#ffffff', '#666666'), 'Ohne Titel'),
    small('Leer', 380, -440, colours('#ffffff', '#666666')),
    small('Passt sich an', 640, -440, { autoFitContent: true, ...colours('#ffffff', '#666666') }, 'autoFitContent'),
    small('Gefaltet', 120, -210, { folded: true, ...colours('#ffffff', '#666666') }, 'folded'),
    small('Seitenverhältnis fest', 380, -210, { lockRatio: true, ...colours('#ffffff', '#666666') }, 'lockRatio'),
    small('Gestrichelt', 640, -210, colours('#fffbe6', '#c77700', { 'border-line-width': '1pt', 'border-line-pattern': 'dash' }), 'dash'),
  ];
  s3 = sheet('3 Überlappung und Optionen', root('Zonen', [...a.topics, ...b.topics, ...opts.flatMap((o) => (o.t ? [o.t] : []))]), [a.zone, b.zone, ...opts.map((o) => o.zone)]);
}

// ---- 4. a zone that fits its content (`autoFitContent`: XMind 27 and this plugin draw it round its topics, whatever size the
// file says; the stored size is the fitted one anyway), a zone round another zone, and a folded zone with two topics in it
let s4;
{
  /** Frame round these boxes { x, y, w, h } (centres and sizes of topics, frames of zones with their title bars). */
  const fit = (boxes) => {
    const x1 = Math.min(...boxes.map((b) => b.x - b.w / 2));
    const y1 = Math.min(...boxes.map((b) => b.y - b.h / 2));
    const x2 = Math.max(...boxes.map((b) => b.x + b.w / 2));
    const y2 = Math.max(...boxes.map((b) => b.y + b.h / 2));
    return { x: x1 - 40, y: y1 - 40, width: x2 - x1 + 80, height: y2 - y1 + 80 };
  };
  const box = (t) => ({ x: t.position.x, y: t.position.y, w: wide(t.title), h: 34 });
  const spread = [
    T('Wandern im Allgäu', { position: { x: -640, y: -420 } }),
    T('Radtour an der Donau', { position: { x: -430, y: -340 } }),
    T('Kanu auf der Lahn', { position: { x: -560, y: -250 } }),
  ];
  const f1 = fit(spread.map(box));
  const ideas = { id: id(), title: 'Ideen für den Sommer', position: { x: f1.x, y: f1.y }, size: { width: f1.width, height: f1.height }, items: spread.map((t) => t.id), autoFitContent: true, ...colours('#e8f7ee', '#2f8f4e') };
  const inner = column('Gepäck', ['Zelt', 'Schlafsack'], 120, -300, colours('#fff4e6', '#d9730d'), 150);
  const bottle = T('Wasserflasche', { position: { x: 420, y: -140 } });
  // the outer zone also holds the title bar of the inner one (48 px above its frame)
  const fo = fit([{ x: inner.zone.position.x + inner.w / 2, y: inner.zone.position.y - 48 + (inner.h + 48) / 2, w: inner.w, h: inner.h + 48 }, box(bottle)]);
  const packlist = { id: id(), title: 'Packliste', position: { x: fo.x, y: fo.y }, size: { width: fo.width, height: fo.height }, items: [bottle.id], ...colours('#ffffff', '#5b4b8a') };
  const hide1 = T('Fahrplan prüfen', { position: { x: -430, y: 70 } });
  const hide2 = T('Tickets drucken', { position: { x: -430, y: 130 } });
  const shut = { id: id(), title: 'Gefaltet: 2 Themen darin', position: { x: -560, y: 20 }, size: { width: 260, height: 190 }, items: [hide1.id, hide2.id], folded: true, ...colours('#f3e8ff', '#7b3fb3') };
  s4 = sheet('4 Zone wächst mit ihren Themen', root('Sommer', [...spread, ...inner.topics, bottle, hide1, hide2]), [ideas, packlist, inner.zone, shut]);
}

writeXmind('zones', [s1, s2, s3, s4]);
