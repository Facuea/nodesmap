'use strict';
const C = Core;
let S = C.create();
const $ = id => document.getElementById(id);
const canvas = $('map'), ctx = canvas.getContext('2d');
const view = { x: 0, z: 0, scale: 3 };           // center in chunks, pixels per chunk
const sel = new Set();
const opt = { townNames: true, nationNames: false, capitals: true, borders: true, icons: false, cost: false, ids: true, background: true, neighbors: false, grid: true };
const bg = { img: null, src: '', x: 0, z: 0, w: 0, h: 0 };
const gen = { radius: 4, scaleX: 1, scaleY: 1, seed: 1, smooth: 2, corners: 1, mergeBelow: 8, deleteBelow: 0, copyName: false, probs: '{\n  "hierro": 0.2\n}' };
const ui = {
  mode: 'elegir', view: 'paises', tab: 'Mundo', brush: 1, onlyEmpty: false, newTerritory: false, points: [], mouse: [0, 0], screen: [0, 0], inside: false,
  town: null, nation: null, paintTown: null, pendingTown: null, closed: new Set(), filter: '', sort: 'nombre', drag: null, shift: false,
  loaded: new Set(), welcome: true,
};
const PALETTE = [[224, 108, 92], [236, 178, 82], [190, 204, 90], [76, 178, 150], [92, 142, 214], [176, 112, 190]];

const ICONS = {
  Mundo: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  Territorio: 'M4 7l5-3 6 3 5-3v13l-5 3-6-3-5 3zM9 4v13M15 7v13',
  Recursos: 'M7 4h10l4 6-9 11L3 10zM3 10h18M9 10l3 11 3-11',
  Generar: 'M4 4h16v16H4zM8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01',
  Towns: 'M3 21V10l5-4 5 4v11M13 21V8l4-5 4 5v13M2 21h20M7 21v-4h2v4M16 12h2',
  Opciones: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
  crear: 'M4 4h16v16H4zM12 8v8M8 12h8', eliminar: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
  pintar: 'M14 4l6 6-9 9H5v-6zM12 6l6 6', unir: 'M4 4h10v6h6v10H10v-6H4z', contorno: 'M5 6l9-2 6 8-6 8-10-4zM5 6h.01M14 4h.01M20 12h.01', lazo: 'M12 4c5 0 9 2.500 9 6s-4 6-9 6-9-2.500-9-6 4-6 9-6zM7 15c-2 2 0 3 1 5',
  deshacer: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6', rehacer: 'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6',
  sumar: 'M6 21v-5l6-6 6 6v5M12 10V3M8 7l4-4 4 4', abrir: 'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',
  guardar: 'M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-6h8v6', ayuda: 'M9 9a3 3 0 115 2c-1.5 1-2 1.5-2 3M12 18h.01M12 2a10 10 0 100 20 10 10 0 000-20z',
  todo: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}

// ---------- DOM helpers ----------
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('data-')) e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (text, fn, props = {}) => el('button', { onclick: () => act(fn), ...props }, text);
const row = (...k) => el('div', { class: 'fila' }, ...k);
const grid = (...k) => el('div', { class: 'botones' }, ...k);
const data = (label, ...k) => el('div', { class: 'dato' }, el('span', {}, label), el('div', { class: 'fila', style: 'margin:0' }, ...k));
const h3 = t => el('h3', {}, t);
const note = t => el('div', { class: 'suave' }, t);
const hex = c => '#' + (c || [200, 200, 200]).map(v => v.toString(16).padStart(2, '0')).join('');
const unhex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const swatch = c => el('span', { class: 'sw', style: 'background:' + (typeof c === 'string' ? c : hex(c)) });
function select(options, value, onchange, empty) {
  const s = el('select', { onchange: () => act(() => onchange(s.value)) },
    empty !== undefined && el('option', { value: '' }, empty),
    options.map(o => Array.isArray(o) ? el('option', { value: o[0] }, o[1]) : el('option', { value: o }, o)));
  s.value = value || '';
  return s;
}
function check(label, obj, k, after) {
  const i = el('input', { type: 'checkbox', checked: obj[k], onchange: () => { obj[k] = i.checked; after?.(); refresh(); } });
  return el('label', { class: 'fila' }, i, label);
}
function number(label, obj, k, step = 1, after) {
  const i = el('input', { type: 'number', step, value: obj[k], onchange: () => { const v = Number(i.value); if (Number.isFinite(v)) obj[k] = v; after?.(); refresh(); } });
  return el('label', { class: 'campo' }, label, i);
}
const SPANISH = [
  [/^Town "(.+)" has no territory$/, 'La town "$1" no tiene territorio'],
  [/^Town "(.+)" needs a home among its territories$/, 'La town "$1" necesita un home dentro de sus territorios'],
  [/^Territory (\d+) belongs to both "(.+)" and "(.+)"$/, 'El territorio $1 es de "$2" y de "$3" a la vez'],
  [/^Nation "(.+)" needs a capital among its towns$/, 'La nación "$1" necesita una capital entre sus towns'],
  [/^Nation "(.+)" lists a missing town "(.+)"$/, 'La nación "$1" nombra una town que no existe: "$2"'],
  [/^Town "(.+)" is in both "(.+)" and "(.+)"$/, 'La town "$1" está en "$2" y en "$3" a la vez'],
  [/^Territory (\d+) is split in (\d+) pieces$/, 'El territorio $1 está partido en $2 pedazos'],
  [/^Territory (\d+) uses unknown resource "(.+)"$/, 'El territorio $1 usa un recurso que no existe: "$2"'],
  [/^(\w+) name: .*$/, 'El nombre debe tener de 1 a 32 caracteres, sin espacios (usá _)'],
  [/^(Town|Nation) "(.+)" already exists$/, 'Ya existe "$2"'],
  [/^select at least one territory for the new town$/, 'La town nueva necesita un territorio'],
  [/^player name: .*$/, 'Nombre de jugador: de 1 a 16 letras, números o _'],
  [/^bad UUID$/, 'Ese UUID está mal escrito'],
  [/^unknown resources: (.+)$/, 'Recursos que no existen: $1'],
  [/^resources must be a JSON object$/, 'Los recursos tienen que ser un objeto JSON'],
];
const es = m => { for (const [re, t] of SPANISH) if (re.test(m)) return m.replace(re, t); return m; };
let toastTimer;
function toast(msg, bad) {
  const t = $('aviso');
  t.textContent = msg; t.className = bad ? 'mal' : ''; t.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.style.display = 'none', bad ? 8000 : 3000);
}
function act(fn) {
  try { fn(); } catch (e) { C.rollback(S); toast(es(e.message), true); console.error(e.message); }
  refresh();
}

// ---------- geometry cache ----------
const cache = new Map();
function flush() { for (const id of S.dirty) cache.delete(id); S.dirty.clear(); }
function geometry(id) {
  flush();
  let g = cache.get(id);
  if (g) return g;
  const t = S.terr.get(id);
  const rows = new Map();
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const k of t.chunks) {
    const x = C.kx(k), z = C.kz(k);
    (rows.get(z) || rows.set(z, []).get(z)).push(x);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1);
  }
  const fill = new Path2D(), edge = new Path2D();
  for (const [z, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let i = 0; i < xs.length;) {
      let j = i + 1;
      while (j < xs.length && xs[j] === xs[j - 1] + 1) j++;
      fill.rect(xs[i], z, j - i, 1.02);
      i = j;
    }
  }
  for (const k of t.chunks) {
    const x = C.kx(k), z = C.kz(k), has = (a, b) => t.chunks.has(C.key(a, b));
    if (!has(x, z - 1)) { edge.moveTo(x, z); edge.lineTo(x + 1, z); }
    if (!has(x, z + 1)) { edge.moveTo(x, z + 1); edge.lineTo(x + 1, z + 1); }
    if (!has(x - 1, z)) { edge.moveTo(x, z); edge.lineTo(x, z + 1); }
    if (!has(x + 1, z)) { edge.moveTo(x + 1, z); edge.lineTo(x + 1, z + 1); }
  }
  g = { fill, edge, x0, z0, x1, z1, core: t.chunks.size ? C.coreChunk(S, id) : null };
  cache.set(id, g);
  return g;
}
let ownership = null, ownershipKey = null;
function owners() {
  if (ownershipKey === S.version && ownership?.state === S) return ownership;
  const town = new Map(), captured = new Map(), nationOf = new Map();
  for (const [n, nat] of Object.entries(S.diplo.nations)) for (const t of nat.towns) nationOf.set(t, n);
  for (const [n, t] of Object.entries(S.diplo.towns)) {
    for (const i of t.territories) town.set(i, n);
    for (const i of t.captured || []) captured.set(i, n);
  }
  ownershipKey = S.version;
  return ownership = { town, captured, nationOf, state: S };
}
// thick outline between countries (nation, or town without nation); rebuilt only when something changed and the mouse is up
let frontier = null;
function frontiers() {
  if (frontier && (frontier.state === S && frontier.version === S.version || ui.drag)) return frontier.path;
  const { town, nationOf } = owners(), path = new Path2D();
  const country = id => { const t = town.get(id); return t === undefined ? '' : nationOf.get(t) || 'town ' + t; };
  for (const [id, t] of S.terr) {
    const mine = country(id);
    if (!mine) continue;
    for (const k of t.chunks) {
      const x = C.kx(k), z = C.kz(k);
      for (const [dx, dz, ax, az, bx, bz] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) {
        const o = S.owner.get(C.key(x + dx, z + dz));
        if (o !== id && (o === undefined || country(o) !== mine)) { path.moveTo(x + ax, z + az); path.lineTo(x + bx, z + bz); }
      }
    }
  }
  frontier = { path, state: S, version: S.version };
  return path;
}
let report = null, reportKey = null;
function checked() {
  if (!report || reportKey !== S.version || report.state !== S) { report = { ...C.validate(S), state: S }; reportKey = S.version; }
  return report;
}
const resourceOf = id => (S.terr.get(id).meta.nodes[0] || '').replace(/_menor$/, '');
// each common resource has its own recognisable color; others get one from their name
const RESOURCE_COLORS = { trigo: '#f2d13d', pesca: '#2fd0e0', cordero: '#f4a6c0', cobre: '#e8742a', estano: '#9fb7c9', miel: '#ffa600', roble: '#8a5a2b',
  hulla: '#2b2b2b', hierro: '#b0402c', caballos: '#c9a27a', madera: '#1f7a3a', plata: '#f2f2f2', lana: '#cdb8ff', ganado: '#e0303a', cerdos: '#ff6fb5',
  aves: '#8fe36b', manzana: '#7a1fa2', azufre: '#c8f000', salitre: '#6b7bd6', salmon: '#ff8f6b', remolacha: '#8e1650', zanahoria: '#ff5a1f', melon: '#3fae5a', azucar: '#bfe8d0' };
function resourceColor(name) {
  if (!name) return 'hsl(0 0% 45%)';
  if (RESOURCE_COLORS[name]) return RESOURCE_COLORS[name];
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 997;
  return `hsl(${(h * 137) % 360} 62% 55%)`;
}

// ---------- drawing ----------
let pending = false;
function draw() { if (!pending) { pending = true; requestAnimationFrame(render); } }
const toScreen = (x, z) => [(x - view.x) * view.scale + canvas.clientWidth / 2, (z - view.z) * view.scale + canvas.clientHeight / 2];
const toWorld = (px, py) => [(px - canvas.clientWidth / 2) / view.scale + view.x, (py - canvas.clientHeight / 2) / view.scale + view.z];
const territoryAt = (px, py) => { const [x, z] = toWorld(px, py); return S.owner.get(C.key(Math.floor(x), Math.floor(z))); };
function render() {
  pending = false;
  flush();
  const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const sc = view.scale * dpr, px = 1 / view.scale;
  ctx.setTransform(sc, 0, 0, sc, canvas.width / 2 - view.x * sc, canvas.height / 2 - view.z * sc);
  if (bg.img && opt.background) { ctx.imageSmoothingEnabled = view.scale < 4; ctx.drawImage(bg.img, bg.x / 16, bg.z / 16, bg.w / 16, bg.h / 16); }
  const [ax, az] = toWorld(0, 0), [bx, bz] = toWorld(W, H);
  const { town, captured, nationOf } = owners();
  const hover = ui.inside && !ui.drag && (ui.mode === 'elegir' || ui.mode === 'pais') ? territoryAt(...ui.mouse) : undefined;
  const target = ui.mode === 'pais' ? ui.paintTown : ui.tab === 'Towns' ? ui.town : null;
  const visible = [], legend = new Map();
  for (const [id, t] of S.terr) {
    if (!t.chunks.size) continue;
    const g = geometry(id);
    if (g.x1 < ax || g.x0 > bx || g.z1 < az || g.z0 > bz) continue;
    visible.push([id, g]);
    const name = town.get(id), nation = name && nationOf.get(name);
    if (ui.view === 'territorios') { ctx.fillStyle = `rgba(${PALETTE[(t.meta.color || 0) % 6]},0.55)`; }
    else if (ui.view === 'recursos') { const r = resourceOf(id); legend.set(r, (legend.get(r) || 0) + 1); ctx.fillStyle = resourceColor(r); ctx.globalAlpha = 0.7; }
    else {
      const color = name ? (nation ? S.diplo.nations[nation].color : S.diplo.towns[name].color) || [200, 200, 200] : [20, 20, 20];
      ctx.fillStyle = `rgba(${color},${name ? 0.72 : 0.12})`;
    }
    ctx.fill(g.fill); ctx.globalAlpha = 1;
    if (opt.borders) {
      const strong = ui.view === 'territorios';
      ctx.lineWidth = (strong ? 1.4 : 0.8) * px; ctx.strokeStyle = `rgba(0,0,0,${Math.min(strong ? 0.95 : 0.6, view.scale / (strong ? 3 : 6))})`; ctx.stroke(g.edge);
    }
    if (captured.has(id)) { ctx.lineWidth = 3 * px; ctx.strokeStyle = hex(S.diplo.towns[captured.get(id)].color); ctx.setLineDash([6 * px, 4 * px]); ctx.stroke(g.edge); ctx.setLineDash([]); }
  }
  if (ui.view === 'paises' && opt.borders) { ctx.lineWidth = 2.2 * px; ctx.strokeStyle = '#0a0a0a'; ctx.stroke(frontiers()); }
  for (const [id, g] of visible) {
    if (target && town.get(id) === target) { ctx.lineWidth = 2 * px; ctx.strokeStyle = '#ffd84a'; ctx.stroke(g.edge); }
    if (id === hover) { ctx.fillStyle = '#ffffff38'; ctx.fill(g.fill); }
  }
  if (opt.neighbors && sel.size === 1) for (const n of C.neighbors(S, [...sel][0]).list) {
    ctx.lineWidth = 1.5 * px; ctx.strokeStyle = '#ffffffcc'; ctx.setLineDash([5 * px, 4 * px]); ctx.stroke(geometry(n).edge); ctx.setLineDash([]);
  }
  for (const id of sel) if (S.terr.get(id)?.chunks.size) { const g = geometry(id); ctx.fillStyle = '#ffffff4d'; ctx.fill(g.fill); ctx.lineWidth = 3 * px; ctx.strokeStyle = '#fff'; ctx.stroke(g.edge); }
  if (opt.grid && view.scale >= 8) {   // one square = one chunk, 16 x 16 blocks
    ctx.beginPath();
    for (let x = Math.floor(ax); x <= bx; x++) { ctx.moveTo(x, az); ctx.lineTo(x, bz); }
    for (let z = Math.floor(az); z <= bz; z++) { ctx.moveTo(ax, z); ctx.lineTo(bx, z); }
    ctx.lineWidth = px; ctx.strokeStyle = '#ffffff30'; ctx.stroke();
  }
  // labels in screen space
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const text = (s, x, y, size, color = '#fff') => { ctx.font = `600 ${size}px "Segoe UI", system-ui`; ctx.lineWidth = 3; ctx.strokeStyle = '#000c'; ctx.strokeText(s, x, y); ctx.fillStyle = color; ctx.fillText(s, x, y); };
  const dot = (x, y, r, color) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.stroke(); };
  if (view.scale >= 5) for (const [id, g] of visible) {
    const lines = [];
    if (opt.ids && ui.view === 'territorios') lines.push(String(id));
    if (opt.cost) lines.push('costo ' + C.cost(S, id));
    if (opt.icons) lines.push(...S.terr.get(id).meta.nodes);
    const [x, y] = toScreen(g.core[0] + 0.5, g.core[1] + 0.5);
    lines.forEach((l, i) => text(l, x, y + (ui.view === 'territorios' && !town.has(id) ? 0 : 13) + i * 12, 10, '#f3e6b0'));
  }
  // capitals first; a label that would cover one already drawn is skipped until you zoom in
  const capitals = new Map(Object.entries(S.diplo.nations).map(([n, v]) => [v.capital, n]));
  const used = [];
  for (const [name, t] of Object.entries(S.diplo.towns).sort((a, b) => capitals.has(b[0]) - capitals.has(a[0]))) {
    if (!S.terr.get(t.home)?.chunks.size) continue;
    const cap = capitals.get(name);
    const label = opt.nationNames && cap ? cap : opt.townNames ? name : null, big = cap && (opt.capitals || opt.nationNames);
    const g = geometry(t.home), [x, y] = toScreen(g.core[0] + 0.5, g.core[1] + 0.5);
    if (!label) { if (opt.capitals && cap) dot(x, y, 4, '#ffd84a'); continue; }
    const size = big ? 14 : 12, w = label.length * size * 0.3;
    if (used.some(u => Math.abs(u[0] - x) < u[2] + w && Math.abs(u[1] - y) < size)) continue;
    used.push([x, y, w]);
    if (big && opt.capitals) dot(x, y - 12, 3.5, '#ffd84a');
    text(label, x, y, size);
  }
  if (sel.size === 1) { const id = [...sel][0]; if (S.terr.get(id)?.chunks.size) { const c = geometry(id).core; dot(...toScreen(c[0] + 0.5, c[1] + 0.5), 5, '#fff'); } }
  // brush and contour previews
  const [mx, my] = ui.mouse, [wx, wz] = toWorld(mx, my);
  if (ui.inside && ui.mode === 'pintar') {
    const keys = C.brushChunks(wx, wz, Math.round(ui.brush));
    ctx.fillStyle = ui.drag?.erase || ui.ctrl ? '#ff505077' : '#ffffff66';
    for (const k of keys) { const [x, y] = toScreen(C.kx(k), C.kz(k)); ctx.fillRect(x, y, view.scale + 0.5, view.scale + 0.5); }
  }
  if ((ui.mode === 'contorno' || ui.mode === 'lazo') && ui.points.length) {
    ctx.beginPath();
    ui.points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...toScreen(...p)));
    if (ui.inside && ui.mode === 'contorno') ctx.lineTo(mx, my);
    ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 2; ctx.stroke();
    if (ui.points.length > 2) { ctx.closePath(); ctx.fillStyle = '#ffd84a22'; ctx.fill(); }
    if (ui.mode === 'contorno') ui.points.forEach((p, i) => dot(...toScreen(...p), i ? 3.5 : 7, i ? '#ffd84a' : '#6fd08c'));
  }
  $('hud').textContent = `X ${Math.floor(wx * 16)}\nZ ${Math.floor(wz * 16)}\nchunk ${Math.floor(wx)}, ${Math.floor(wz)}`;
  const legendBox = $('leyenda');
  legendBox.style.display = ui.view === 'recursos' && legend.size ? 'block' : 'none';
  const legendText = JSON.stringify([...legend]);
  if (ui.view === 'recursos' && legendBox.dataset.text !== legendText) {
    legendBox.dataset.text = legendText;
    legendBox.replaceChildren(...[...legend].sort((a, b) => b[1] - a[1]).map(([r, n]) => el('div', { class: 'item', onclick: () => act(() => selectResource(r)) },
      swatch(resourceColor(r)), el('span', { class: 'nombre' }, r || 'sin recurso'), el('span', { class: 'suave' }, String(n)))));
  }
  const tag = $('etiqueta');
  if (hover !== undefined && S.terr.has(hover)) {
    const name = town.get(hover), t = S.terr.get(hover);
    tag.textContent = `${name ? name + (nationOf.get(name) ? ' / ' + nationOf.get(name) : '') : 'Sin dueño'}\nTerritorio ${hover}${t.meta.name ? ' ' + t.meta.name : ''}  (${t.chunks.size} chunks)\n${t.meta.nodes.join(', ') || 'sin recursos'}`;
    tag.style.display = 'block';
    tag.style.left = Math.min(mx + 16, W - tag.offsetWidth - 6) + 'px'; tag.style.top = Math.min(my + 16, H - tag.offsetHeight - 6) + 'px';
  } else tag.style.display = 'none';
  canvas.style.cursor = ui.drag?.pan ? 'grabbing' : ui.mode === 'elegir' || ui.mode === 'pais' ? 'default' : 'crosshair';
}
function fit() {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [id, t] of S.terr) if (t.chunks.size) { const g = geometry(id); x0 = Math.min(x0, g.x0); z0 = Math.min(z0, g.z0); x1 = Math.max(x1, g.x1); z1 = Math.max(z1, g.z1); }
  if (bg.img) { x0 = Math.min(x0, bg.x / 16); z0 = Math.min(z0, bg.z / 16); x1 = Math.max(x1, (bg.x + bg.w) / 16); z1 = Math.max(z1, (bg.z + bg.h) / 16); }
  if (x0 === Infinity) return;
  view.x = (x0 + x1) / 2; view.z = (z0 + z1) / 2;
  view.scale = Math.max(0.2, Math.min(canvas.clientWidth / (x1 - x0), canvas.clientHeight / (z1 - z0)) * 0.96);
  draw();
}
function center(id) {
  if (!S.terr.get(id)?.chunks.size) return;
  const g = geometry(id); view.x = g.core[0]; view.z = g.core[1]; view.scale = Math.max(view.scale, 5);
}
function zoomAt(factor, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
  const [wx, wz] = toWorld(px, py);
  view.scale = Math.max(0.1, Math.min(80, view.scale * factor));
  const [nx, nz] = toWorld(px, py);
  view.x += wx - nx; view.z += wz - nz; draw();
}

// ---------- modes ----------
const brushText = () => { const r = Math.round(ui.brush); return r <= 1 ? '1 chunk (16 bloques)' : `${2 * r - 1} chunks de ancho`; };
function setMode(mode) {
  endDrag();
  ui.mode = ui.mode === mode ? 'elegir' : mode;
  ui.points = []; ui.pendingTown = null; ui.newTerritory = false;
  if (['pintar', 'contorno', 'lazo'].includes(ui.mode)) { ui.tab = 'Territorio'; ui.view = 'territorios'; }
  if (ui.mode === 'pais') { ui.tab = 'Towns'; ui.view = 'paises'; if (ui.paintTown !== '' && !S.diplo.towns[ui.paintTown]) ui.paintTown = S.diplo.towns[ui.town] ? ui.town : null; }
  refresh();
}
function createTerritory() { endDrag(); sel.clear(); ui.newTerritory = true; if (ui.mode !== 'contorno') ui.mode = 'pintar'; ui.tab = 'Territorio'; ui.view = 'territorios'; refresh(); }
function paintTarget() {
  if (!ui.newTerritory && sel.size) return [...sel][0];
  const id = C.createTerritory(S); sel.clear(); sel.add(id); ui.newTerritory = false;
  return id;
}
const cleanSelection = () => { for (const i of [...sel]) if (!S.terr.has(i)) sel.delete(i); };
function stroke(wx, wz) {
  C.paint(S, C.brushChunks(wx, wz, Math.round(ui.brush)), ui.drag.erase ? undefined : ui.drag.target, !ui.drag.erase && ui.onlyEmpty);
}
function giveTo(id) {
  if (id === undefined) return;
  if (ui.paintTown === '') C.unassign(S, [id]);
  else if (owners().town.get(id) !== ui.paintTown) C.assign(S, ui.paintTown, [id]);
  S.version++;   // ownership colors must follow while dragging
}
function applyContour(erase = false) {
  if (ui.points.length < 3) throw new Error('Marcá al menos 3 puntos');
  const keys = C.polygonChunks(ui.points);
  if (!keys.length) throw new Error('El contorno no encierra ningún chunk');
  C.begin(S);
  C.paint(S, keys, erase ? undefined : paintTarget(), !erase && ui.onlyEmpty);
  C.prune(S); C.commit(S);
  cleanSelection(); ui.points = [];
  toast(erase ? `${keys.length} chunks borrados` : `${keys.length} chunks dibujados`);
}
function history(fn) { endDrag(); if (fn(S)) cleanSelection(); refresh(); }
function deleteSelected() {
  act(() => { const ids = need(); for (const i of ids) C.deleteTerritory(S, i); sel.clear(); toast(`${ids.length} territorio(s) eliminado(s). Ctrl+Z para recuperar.`); });
}
function mergeSelected() { const keep = C.mergeTerritories(S, need(2)); sel.clear(); sel.add(keep); toast('Territorios unidos'); }
function selectResource(name) { sel.clear(); for (const [id] of S.terr) if (resourceOf(id) === name || S.terr.get(id).meta.nodes.includes(name)) sel.add(id); }

canvas.oncontextmenu = e => e.preventDefault();
canvas.onpointerdown = e => {
  canvas.setPointerCapture(e.pointerId);
  document.activeElement?.blur();
  if (e.button !== 2) { ui.drag = { pan: true, x: e.clientX, y: e.clientY, moved: 0, button: e.button }; draw(); return; }
  const [wx, wz] = toWorld(e.offsetX, e.offsetY), id = territoryAt(e.offsetX, e.offsetY);
  if (ui.pendingTown) {
    if (id === undefined) return toast('Hacé clic derecho sobre un territorio', true);
    const name = ui.pendingTown;
    return act(() => { C.createTown(S, name, [id]); ui.pendingTown = null; ui.town = ui.paintTown = name; toast(`Town ${name} creada`); });
  }
  if (ui.mode === 'elegir') {
    if (!(e.ctrlKey || e.shiftKey)) sel.clear();
    if (id !== undefined) { if (sel.has(id)) sel.delete(id); else sel.add(id); const t = owners().town.get(id); if (t) ui.town = t; }
    return refresh();
  }
  if (ui.mode === 'pais') {
    if (ui.paintTown === null) return toast('Primero elegí una town en la lista', true);
    C.begin(S); ui.drag = { give: true };
    return act(() => giveTo(id));
  }
  if (ui.mode === 'contorno') { ui.points.pop(); return refresh(); }
  if (ui.mode === 'lazo') { ui.points = [[wx, wz]]; ui.drag = { lasso: true, erase: e.ctrlKey }; return draw(); }
  C.begin(S);
  const erase = e.ctrlKey;
  ui.drag = { paint: true, erase, target: erase ? undefined : paintTarget(), last: [wx, wz] };
  stroke(wx, wz); draw();
};
function contourClick(e) {
  const first = ui.points.length > 2 && toScreen(...ui.points[0]);
  if (first && Math.hypot(first[0] - e.offsetX, first[1] - e.offsetY) < 12) return act(() => applyContour());
  ui.points.push(toWorld(e.offsetX, e.offsetY)); refresh();
}
canvas.ondblclick = () => { if (ui.mode === 'contorno' && ui.points.length > 3) { ui.points.pop(); act(() => applyContour()); } };
canvas.onpointermove = e => {
  const [lx, ly] = ui.screen;
  ui.screen = [e.screenX, e.screenY]; ui.ctrl = e.ctrlKey;
  // Shift + mouse movement resizes the brush (right/up bigger), as in the original editor
  if (ui.mode === 'pintar' && e.shiftKey && !ui.drag) {
    const dx = e.screenX - lx, dy = ly - e.screenY;
    ui.brush = Math.max(1, Math.min(60, ui.brush + 0.1 * (Math.abs(dx) > Math.abs(dy) ? dx : dy)));
    modeBar(); draw(); return;
  }
  ui.mouse = [e.offsetX, e.offsetY]; ui.inside = true;
  const d = ui.drag;
  if (d?.pan) { const mx = e.clientX - d.x, my = e.clientY - d.y; d.moved += Math.abs(mx) + Math.abs(my); view.x -= mx / view.scale; view.z -= my / view.scale; d.x = e.clientX; d.y = e.clientY; }
  if (d?.give) giveTo(territoryAt(e.offsetX, e.offsetY));
  if (d?.lasso) {
    const p = toWorld(e.offsetX, e.offsetY), last = ui.points[ui.points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) * view.scale >= 3) ui.points.push(p);
  }
  if (d?.paint) {
    const [wx, wz] = toWorld(e.offsetX, e.offsetY), [px, pz] = d.last;
    const n = Math.max(1, Math.ceil(Math.hypot(wx - px, wz - pz) / Math.max(1, ui.brush / 2)));   // no gaps on fast moves
    for (let i = 1; i <= n; i++) stroke(px + (wx - px) * i / n, pz + (wz - pz) * i / n);
    d.last = [wx, wz];
  }
  draw();
};
canvas.onpointerleave = () => { ui.inside = false; draw(); };
function endDrag() {
  const d = ui.drag; ui.drag = null;
  if (!d) return;
  if (d.paint) { C.prune(S); C.commit(S); cleanSelection(); }
  if (d.give) C.commit(S);
  if (d.lasso) {
    // releasing the button closes the loop; every loop is a new territory
    if (C.polygonChunks(ui.points).length) act(() => { if (!d.erase) { sel.clear(); ui.newTerritory = true; } applyContour(d.erase); });
    ui.points = [];
  }
  refresh();
}
canvas.onpointerup = e => {
  const click = ui.drag?.pan && ui.drag.button === 0 && ui.drag.moved < 5;
  endDrag();
  if (click && ui.mode === 'contorno') contourClick(e);
};
canvas.onpointercancel = () => { if (ui.drag?.lasso) ui.points = []; endDrag(); };
canvas.onwheel = e => { e.preventDefault(); zoomAt(Math.exp(-(e.deltaY || e.deltaX) * 0.0015), e.offsetX, e.offsetY); };
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !['checkbox', 'range'].includes(document.activeElement.type);
addEventListener('keydown', e => {
  if (e.key === 'Control') { ui.ctrl = true; draw(); }
  if (typing()) return;
  const k = e.key.toLowerCase();
  if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
  if (e.ctrlKey && k === 'z') { e.preventDefault(); history(e.shiftKey ? C.redo : C.undo); }
  else if (e.ctrlKey && k === 'y') { e.preventDefault(); history(C.redo); }
  else if (e.ctrlKey && k === 's') { e.preventDefault(); save(); }
  else if (e.ctrlKey || e.altKey) return;
  else if (e.key === ' ') { e.preventDefault(); if (!e.repeat) setMode('pintar'); }
  else if (k === 'l') setMode('contorno');
  else if (k === 't') setMode('lazo');
  else if (k === 'p') setMode('pais');
  else if (k === 'a') createTerritory();
  else if (e.key === 'Enter' && ui.mode === 'contorno') { e.preventDefault(); act(() => applyContour()); }
  else if (e.key === 'Backspace' && ui.mode === 'contorno') { e.preventDefault(); ui.points.pop(); refresh(); }
  else if (e.key === 'Delete' && sel.size) deleteSelected();
  else if (e.key === 'Escape') { $('ayuda').classList.remove('visible'); ui.mode = 'elegir'; ui.points = []; ui.pendingTown = null; ui.newTerritory = false; sel.clear(); refresh(); }
});
addEventListener('keyup', e => { if (e.key === 'Control') { ui.ctrl = false; draw(); } });
addEventListener('blur', () => { ui.ctrl = false; endDrag(); });
addEventListener('resize', draw);

// ---------- panels ----------
// image still at 1 block per pixel from 0,0: nobody told the editor where it goes
const misplaced = () => !!bg.img && bg.x === 0 && bg.z === 0 && bg.w === bg.img.width && bg.h === bg.img.height;
function need(n = 1) { if (sel.size < n) throw new Error(`Primero seleccioná ${n > 1 ? 'al menos ' + n + ' territorios' : 'un territorio'} con clic derecho (Ctrl suma)`); return [...sel]; }
function choosePaint(town) { ui.paintTown = ui.town = town; ui.nation = owners().nationOf.get(town) || ui.nation; }
const townSize = t => ui.sort === 'jugadores' ? (S.diplo.towns[t]?.residents || []).length : ui.sort === 'territorios' ? S.diplo.towns[t]?.territories.length || 0 : 0;
const bySort = (a, b) => townSize(b) - townSize(a) || a.localeCompare(b);

function countryList() {
  const { nations, towns } = S.diplo, list = el('div', { class: 'lista' });
  const fill = () => {
    const f = ui.filter.toLowerCase(), match = n => n.toLowerCase().includes(f), items = [];
    const townItem = t => el('div', { class: 'item hijo' + (ui.town === t ? ' on' : ''), 'data-town': t, onclick: () => act(() => {
      choosePaint(t); if (ui.mode !== 'pais') center(towns[t]?.home);
    }) }, swatch(towns[t]?.color), el('span', { class: 'nombre' }, t),
      el('span', { class: 'suave' }, ui.sort === 'jugadores' ? `${(towns[t]?.residents || []).length} jug.` : `${towns[t]?.territories.length ?? 0} terr.`));
    for (const n of Object.keys(nations).sort()) {
      const v = nations[n], own = v.towns.filter(t => towns[t]).sort(bySort);
      const hit = own.filter(match);
      if (f && !match(n) && !hit.length) continue;
      const open = f || !ui.closed.has(n);
      items.push(el('div', { class: 'item' + (ui.nation === n && !ui.town ? ' on' : ''), 'data-nation': n, onclick: () => act(() => {
        ui.nation = n; ui.town = null; if (ui.mode === 'pais') ui.paintTown = v.capital; else center(towns[v.capital]?.home);
      }) }, el('button', { class: 'plegar', title: 'Mostrar u ocultar', onclick: e => { e.stopPropagation(); if (!ui.closed.delete(n)) ui.closed.add(n); fill(); } }, open ? '−' : '+'),
        swatch(v.color), el('b', { class: 'nombre' }, n), el('span', { class: 'suave' }, `${own.length} towns, ${own.reduce((a, t) => a + towns[t].territories.length, 0)} terr.`)));
      if (open) items.push(...(f && !match(n) ? hit : own).map(townItem));
    }
    const inNation = new Set(Object.values(nations).flatMap(v => v.towns));
    const free = Object.keys(towns).filter(t => !inNation.has(t) && match(t)).sort(bySort);
    if (free.length) items.push(el('div', { class: 'item suave' }, 'Sin nación'), ...free.map(townItem));
    if (!items.length) items.push(el('div', { class: 'item suave' }, f ? 'Sin resultados' : 'No hay towns'));
    list.replaceChildren(...items);
  };
  const search = el('input', { placeholder: 'Buscar', value: ui.filter, style: 'flex:1', oninput: () => { ui.filter = search.value; fill(); } });
  fill();
  return [row(search, select([['nombre', 'Por nombre'], ['territorios', 'Por territorios'], ['jugadores', 'Por jugadores']], ui.sort, v => ui.sort = v)), list];
}
function townEditor(n) {
  const t = S.diplo.towns[n], { residents, nations } = S.diplo;
  const nation = Object.keys(nations).find(k => nations[k].towns.includes(n));
  const name = el('input', { value: n, style: 'flex:1', onchange: () => act(() => { const v = name.value.trim(); C.renameTown(S, n, v); if (ui.paintTown === n) ui.paintTown = v; ui.town = v; }) });
  const color = el('input', { type: 'color', value: hex(t.color), onchange: () => act(() => C.edit(S, d => d.towns[n].color = unhex(color.value))) });
  const open = el('input', { type: 'checkbox', checked: !!t.open, onchange: () => act(() => C.edit(S, d => d.towns[n].open = open.checked)) });
  const player = el('input', { placeholder: 'Nombre del jugador', style: 'flex:1' }), pid = el('input', { placeholder: 'UUID (vacío si el servidor es sin cuentas)', style: 'flex:1' });
  return [h3('Town ' + n),
    data('Nombre', name, color),
    data('Nación', select(Object.keys(nations).sort(), nation, v => { if (v) C.joinNation(S, v, n); else if (nation) C.leaveNation(S, nation, n); }, '(ninguna)'),
      nation && btn('Editar nación', () => { ui.nation = nation; ui.town = null; })),
    data('Home', `territorio ${t.home}`),
    data('Abierta', open),
    grid(btn('Agregar selección', () => C.assign(S, n, need())), btn('Quitar selección', () => C.unassign(S, need(), n)),
      btn('Home en selección', () => { const id = need()[0]; if (!t.territories.includes(id)) throw new Error('Ese territorio no es de esta town'); C.edit(S, d => d.towns[n].home = id); }),
      btn('Capturar selección', () => C.capture(S, n, need(), true)),
      btn('Seleccionar su tierra', () => { sel.clear(); t.territories.forEach(i => sel.add(i)); center(t.home); }),
      btn('Eliminar town', () => { if (confirm(`¿Eliminar la town ${n}? Sus territorios quedan sin dueño.`)) C.renameTown(S, n, null); })),
    el('details', {}, el('summary', {}, `Jugadores (${(t.residents || []).length})`),
      (t.residents || []).map(id => row(el('span', { title: id, style: 'flex:1' }, residents[id]?.name || id.slice(0, 8)),
        select([['resident', 'residente'], ['officer', 'oficial'], ['leader', 'líder']], t.leader === id ? 'leader' : (t.officers || []).includes(id) ? 'officer' : 'resident', v => C.edit(S, d => {
          const u = d.towns[n]; u.officers = (u.officers || []).filter(x => x !== id); if (u.leader === id) u.leader = null;
          if (v === 'leader') u.leader = id; if (v === 'officer') u.officers.push(id);
        })), btn('x', () => C.removePlayer(S, id), { title: 'Sacar' }))),
      row(player, btn('Agregar', () => C.addPlayer(S, n, player.value.trim(), pid.value))), row(pid))];
}
function nationEditor(n) {
  const v = S.diplo.nations[n], { nations, towns } = S.diplo;
  const name = el('input', { value: n, style: 'flex:1', onchange: () => act(() => { C.renameNation(S, n, name.value.trim()); ui.nation = name.value.trim(); }) });
  const color = el('input', { type: 'color', value: hex(v.color), onchange: () => act(() => C.edit(S, d => d.nations[n].color = unhex(color.value))) });
  return [h3('Nación ' + n),
    data('Nombre', name, color),
    data('Capital', select(v.towns, v.capital, c => C.edit(S, d => d.nations[n].capital = c))),
    data('Sumar town', select(Object.keys(towns).filter(t => !v.towns.includes(t)).sort(), '', t => { if (t) C.joinNation(S, n, t); }, 'elegir')),
    row(v.towns.map(t => el('span', { class: 'chip' }, t, btn('x', () => C.leaveNation(S, n, t), { title: 'Sacar de la nación' })))),
    grid(btn('Color a sus towns', () => C.edit(S, d => d.nations[n].towns.forEach(t => d.towns[t].color = [...d.nations[n].color]))),
      btn('Eliminar nación', () => { if (confirm(`¿Eliminar la nación ${n}? Sus towns se conservan.`)) C.renameNation(S, n, null); })),
    el('details', {}, el('summary', {}, 'Diplomacia'),
      el('div', { class: 'lista', style: 'max-height:220px' }, Object.keys(nations).filter(o => o !== n).sort().map(o => el('div', { class: 'item' }, swatch(nations[o].color), el('span', { class: 'nombre' }, o),
        select([['neutral', 'neutral'], ['allies', 'aliada'], ['enemies', 'enemiga']], (v.allies || []).includes(o) ? 'allies' : (v.enemies || []).includes(o) ? 'enemies' : 'neutral',
          r => C.relate(S, n, o, r === 'neutral' ? null : r))))))];
}
function tools(...list) {
  return el('div', { class: 'herramientas' }, list.map(([id, label, title, fn, on, disabled]) =>
    el('button', { class: on ? 'on' : '', title, disabled: !!disabled, 'data-act': id, onclick: () => act(fn) }, icon(id), label)));
}

const panels = {
  Mundo() {
    const v = checked(), { towns, nations, residents } = S.diplo;
    const problem = (m, color) => el('div', { class: 'item', style: 'color:' + color, onclick: () => act(() => {
      const t = m.match(/^Territory (\d+)/), n = m.match(/^Town "([^"]+)"/), z = m.match(/^Nation "([^"]+)"/);
      if (t) { sel.clear(); sel.add(+t[1]); center(+t[1]); }
      else if (n) { ui.town = n[1]; ui.tab = 'Towns'; } else if (z) { ui.nation = z[1]; ui.town = null; ui.tab = 'Towns'; }
    }) }, es(m));
    return [h3('Resumen'),
      note(`${S.terr.size} territorios, ${Object.keys(towns).length} towns, ${Object.keys(nations).length} naciones, ${Object.keys(residents).length} jugadores`),
      h3('Mostrar en el mapa'),
      el('div', { class: 'botones', style: 'gap:0 10px' }, check('Nombres de towns', opt, 'townNames'), check('Nombres de naciones', opt, 'nationNames'),
        check('Capitales', opt, 'capitals'), check('Bordes', opt, 'borders'), check('Números', opt, 'ids'), check('Costos', opt, 'cost'),
        check('Recursos', opt, 'icons'), check('Imagen de fondo', opt, 'background'), check('Marcar vecinos', opt, 'neighbors'), check('Grilla de chunks', opt, 'grid')),
      note('Números, costos y recursos aparecen al acercar.'),
      h3('Revisión'),
      v.errors.length + v.warnings.length
        ? [note('En rojo lo que impide guardar. Clic para ir.'), el('div', { class: 'lista' }, v.errors.slice(0, 200).map(m => problem(m, '#f29a9a')), v.warnings.slice(0, 200).map(m => problem(m, '#e8c97a')))]
        : note('Sin problemas.')];
  },
  Territorio() {
    return [h3('Herramientas'),
      tools(['crear', 'Crear', 'Territorio nuevo (A)', createTerritory, ui.newTerritory],
        ['pintar', 'Pintar', 'Pintar chunks (Space)', () => setMode('pintar'), ui.mode === 'pintar'],
        ['lazo', 'Trazo', 'Dibujar a mano un node nuevo (T)', () => setMode('lazo'), ui.mode === 'lazo'],
        ['contorno', 'Contorno', 'Dibujar contorno por puntos (L)', () => setMode('contorno'), ui.mode === 'contorno'],
        ['unir', 'Unir', 'Unir los seleccionados', mergeSelected, false, sel.size < 2],
        ['eliminar', 'Eliminar', 'Eliminar (Supr)', deleteSelected, false, !sel.size]),
      el('label', { class: 'dato', style: 'margin-top:10px' }, el('span', {}, 'Pincel'), el('div', { class: 'fila', style: 'margin:0' },
        el('input', { type: 'range', id: 'tamano', min: 1, max: 60, value: Math.round(ui.brush), oninput: e => { ui.brush = +e.target.value; modeBar(); draw(); } }), el('span', { id: 'medida', class: 'suave', style: 'width:100%' }, brushText()))),
      check('Pintar solo donde no hay territorio', ui, 'onlyEmpty'),
      ui.mode === 'contorno' && grid(el('button', { disabled: ui.points.length < 3, onclick: () => act(() => applyContour()) }, 'Cerrar (Enter)'),
        el('button', { disabled: ui.points.length < 3, onclick: () => act(() => applyContour(true)) }, 'Borrar lo de adentro')),
      h3('Controles'),
      el('table', {}, [['Clic derecho', 'Seleccionar (Ctrl suma)'], ['Space', 'Pintar: activar o desactivar'], ['Derecho + arrastrar', 'Pintar'], ['Ctrl + derecho', 'Borrar chunks'],
        ['Shift + mover', 'Tamaño del pincel'], ['A', 'Territorio nuevo'], ['T', 'Trazo a mano: nuevo node'], ['L', 'Contorno por puntos']].map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))))];
  },
  Recursos() {
    const area = el('textarea', { rows: 14, spellcheck: false, value: JSON.stringify(S.nodes, null, 2) });
    const count = {};
    for (const t of S.terr.values()) for (const n of t.meta.nodes) count[n] = (count[n] || 0) + 1;
    return [h3('Recursos'), note('Clic para seleccionar los territorios que lo tienen. La vista Recursos los pinta por color.'),
      el('div', { class: 'lista' }, Object.keys(S.nodes).sort().map(n => el('div', { class: 'item', title: JSON.stringify(S.nodes[n]), onclick: () => act(() => { selectResource(n); ui.view = 'recursos'; }) },
        swatch(resourceColor(n.replace(/_menor$/, ''))), el('span', { class: 'nombre' }, n), el('span', { class: 'suave' }, String(count[n] || 0))))),
      el('details', {}, el('summary', {}, 'Editar definiciones (JSON)'), area,
        row(btn('Aplicar cambios', () => { C.setNodes(S, JSON.parse(area.value)); S.dirty = new Set(S.terr.keys()); toast('Recursos actualizados'); })))];
  },
  Generar() {
    const probs = el('textarea', { rows: 6, spellcheck: false, value: gen.probs, oninput: () => gen.probs = probs.value });
    return [h3('Dividir territorios'), note(`Corta en pedazos los ${sel.size} territorios seleccionados. Cada opción está explicada más abajo.`),
      number('Radio promedio', gen, 'radius'), number('Escala X', gen, 'scaleX', 0.1), number('Escala Z', gen, 'scaleY', 0.1), number('Semilla', gen, 'seed'),
      number('Emparejar tamaños (veces)', gen, 'smooth'), number('Suavizar bordes (veces)', gen, 'corners'), number('Unir menores de', gen, 'mergeBelow'), number('Borrar menores de', gen, 'deleteBelow'),
      check('Copiar el nombre', gen, 'copyName'),
      grid(btn('Dividir selección', () => {
        const ids = need();
        if (!(gen.radius >= 1)) throw new Error('El radio tiene que ser 1 o más');
        const made = []; C.begin(S);
        for (const id of ids) made.push(...C.subdivide(S, id, gen));
        C.commit(S); sel.clear(); made.forEach(i => sel.add(i)); ui.view = 'territorios'; toast(`${made.length} territorios`);
      }), btn('Seleccionar todos', () => { for (const i of S.terr.keys()) sel.add(i); })),
      h3('Repartir recursos'), note('"recurso": probabilidad de 0 a 1. Reemplaza los de la selección.'), probs,
      row(btn('Repartir en selección', () => C.distribute(S, need(), JSON.parse(gen.probs), gen.seed)))];
  },
  Towns() {
    const { towns, nations } = S.diplo;
    if (!towns[ui.town]) ui.town = null;
    if (!nations[ui.nation]) ui.nation = null;
    if (ui.paintTown && !towns[ui.paintTown]) ui.paintTown = null;
    const townName = el('input', { placeholder: 'Nombre sin espacios', style: 'flex:1', id: 'nuevaTown' });
    const nationName = el('input', { placeholder: 'Nombre sin espacios', style: 'flex:1', id: 'nuevaNacion' });
    const capital = el('select', { id: 'capital' }, Object.keys(towns).sort().map(t => el('option', { value: t }, t)));
    if (towns[ui.town]) capital.value = ui.town;
    return [h3('Naciones y towns'), countryList(),
      grid(btn('Pintar país (P)', () => { if (ui.town) ui.paintTown = ui.town; setMode('pais'); }, { class: ui.mode === 'pais' ? 'on' : '', 'data-act': 'pais' }),
        ui.mode === 'pais' && btn('Pintar: sin dueño', () => ui.paintTown = '', { class: ui.paintTown === '' ? 'on' : '' })),
      ui.town ? townEditor(ui.town) : ui.nation ? nationEditor(ui.nation) : note('Elegí una town o nación de la lista para editarla.'),
      el('details', {}, el('summary', {}, 'Crear town'), note('Usa la selección; si no hay, hacés clic derecho en el mapa.'),
        row(townName, btn('Crear', () => {
          const n = townName.value.trim();
          if (!/^\S{1,32}$/.test(n)) throw new Error('Escribí un nombre sin espacios');
          if (Object.keys(S.diplo.towns).some(t => t.toLowerCase() === n.toLowerCase())) throw new Error(`Ya existe "${n}"`);
          if (sel.size) { C.createTown(S, n, [...sel]); ui.town = ui.paintTown = n; toast(`Town ${n} creada`); }
          else { ui.mode = 'elegir'; ui.points = []; ui.pendingTown = n; }
        }, { 'data-act': 'crearTown' }))),
      el('details', {}, el('summary', {}, 'Crear nación'), row(nationName), data('Capital', capital,
        btn('Crear', () => { const n = nationName.value.trim(); C.createNation(S, n, capital.value); ui.nation = n; ui.town = null; toast(`Nación ${n} creada`); }, { 'data-act': 'crearNacion' })))];
  },
  Opciones() {
    const url = el('input', { placeholder: 'Dirección y Enter', value: bg.src.startsWith('data:') ? '' : bg.src, style: 'flex:1', onkeydown: e => { if (e.key === 'Enter') setImage(url.value.trim()); } });
    return [h3('Imagen de fondo'),
      misplaced() && [note('Esta imagen no tiene posición: lo que dibujes quedará corrido y con tamaño equivocado en el juego.'),
        row(btn('Ubicar como mapa de Grecia', () => { Object.assign(bg, { x: -4640, z: -4672, w: 9280, h: 9280 }); S.version++; setTimeout(fit); }, { class: 'on', 'data-act': 'ubicar' }))],
      bg.img && note(`1 píxel de la imagen = ${+(bg.w / bg.img.width).toFixed(2)} bloques. Un chunk son 16 bloques.`),
      row(btn('Elegir archivo', () => openFiles(false)), btn('Quitar', () => { bg.img = null; bg.src = ''; S.version++; })), row(url),
      number('Origin X', bg, 'x'), number('Origin Y (Z del juego)', bg, 'z'), number('Ancho', bg, 'w'), number('Alto', bg, 'h'),
      note('En bloques. Al abrir medidas.txt se completan solos.'),
      h3('Costos de territorio'), number('Base', S.costs, 'base', 1, () => S.version++), number('Escala', S.costs, 'scale', 0.01, () => S.version++),
      number('Claims iniciales de town', S.costs, 'claimsBase', 1, () => S.version++), note('Iguales al config.yml de Nodes.'),
      h3('Autoguardado'), note('Se guarda solo en este navegador. Para el servidor usá Guardar.'),
      row(btn('Borrar todo y empezar de cero', () => { if (confirm('¿Borrar el mapa abierto y el autoguardado?')) reset(); }))];
  },
};
// explanation shown under each tab: [title, text]
const GUIDE = {
  Mundo: [
    ['Qué es un node', 'El mapa está partido en territorios, también llamados nodes. Cada uno es un grupo de chunks (cuadrados de 16 x 16 bloques) con sus recursos. En el juego se conquista un territorio entero.'],
    ['Territorio, town y nación', 'Un territorio puede no tener dueño o ser de una sola town. Una town tiene varios territorios. Una nación agrupa varias towns.'],
    ['Mostrar en el mapa', 'Cada casilla prende o apaga algo del dibujo. No cambia tus archivos.'],
    ['Marcar vecinos', 'Al elegir un territorio, dibuja con línea punteada los que lo tocan. No quedan seleccionados: es solo informativo. En el juego, una town solo puede reclamar tierra que toque la suya.'],
    ['Revisión', 'Lista lo que está mal. Rojo: no deja guardar hasta arreglarlo. Amarillo: aviso. Clic en una línea para ir.'],
  ],
  Territorio: [
    ['Crear', 'Empieza un territorio nuevo: lo próximo que pintes o encierres será otro territorio.'],
    ['Pintar', 'Arrastrando con clic derecho agrega chunks al territorio seleccionado. Si pintás encima de otro, le saca esos chunks. Con Ctrl borra.'],
    ['Tamaño del pincel', 'El mínimo es un chunk (16 x 16 bloques), que es la pieza más chica que existe en Nodes. Vale igual para pintar y borrar. Cambialo con la barra o con Shift + mover el mouse. Acercando el mapa se ve la grilla de chunks.'],
    ['Pintar solo donde no hay territorio', 'Sirve para rellenar huecos sin pisar a los territorios de al lado.'],
    ['Trazo', 'La forma más rápida de crear nodes. Apretá T, mantené el clic derecho, rodeá la zona como con un lápiz y soltá: se cierra sola y queda un territorio nuevo. Seguí con el siguiente. Con Ctrl borra lo encerrado.'],
    ['Contorno', 'Marcás puntos con clic izquierdo rodeando una zona y cerrás con Enter o tocando el primer punto. Todo lo de adentro pasa al territorio.'],
    ['Unir', 'Seleccioná dos o más (Ctrl + clic derecho). Quedan como uno solo, con el nombre y recursos del primero que elegiste.'],
    ['Eliminar', 'Borra los territorios seleccionados. Si una town los tenía, los pierde. Ctrl+Z los recupera.'],
    ['Ficha de abajo', 'Muestra el territorio elegido. Ahí cambiás nombre, dueño y recursos. El costo es cuántos claims le gasta a una town. El core es el chunk central, el que se ataca en guerra.'],
  ],
  Recursos: [
    ['Para qué sirven', 'Definen qué produce cada territorio para su town.'],
    ['La lista', 'El número es cuántos territorios tienen ese recurso. Clic para seleccionarlos y verlos en el mapa. Los terminados en _menor producen menos.'],
    ['Dar un recurso', 'Seleccioná territorios en el mapa y usá "agregar" en la ficha de abajo.'],
    ['Editar definiciones', 'Es el texto que lee el plugin: cuánto produce cada recurso. Cambialo solo si sabés el formato. Si está mal escrito, no se aplica.'],
  ],
  Generar: [
    ['Qué hace', 'Corta automáticamente un territorio grande en muchos chicos. Sirve para no dibujarlos uno por uno.'],
    ['Cómo usarlo', '1. Dibujá una zona grande con Contorno. 2. Dejala seleccionada. 3. Tocá "Dividir selección". Si no te gusta: Ctrl+Z, cambiá la semilla y probá otra vez.'],
    ['Radio promedio', 'Tamaño de cada pedazo. Con 4 salen de unos 64 chunks, con 8 de unos 256. Cuanto más grande el número, menos pedazos.'],
    ['Escala X y Z', 'Con 1 salen parejos. Subir X los hace más angostos de este a oeste. Subir Z, más angostos de norte a sur.'],
    ['Semilla', 'Número que decide el dibujo. Mismo número, mismo resultado. Cambiarlo da otra forma.'],
    ['Emparejar tamaños', 'Cuantas más veces, más parecido el tamaño de los pedazos. Con 0 salen muy desparejos.'],
    ['Suavizar bordes', 'Quita puntas y dientes sueltos de las fronteras.'],
    ['Unir menores de', 'Un pedazo con menos chunks que este número se pega al vecino que más toca.'],
    ['Borrar menores de', 'Un pedazo chico que no se unió, por ejemplo una isla diminuta, queda sin territorio. Con 0 no borra nada.'],
    ['Lo que se conserva', 'Los pedazos nuevos quedan con los mismos recursos y la misma town que el original.'],
    ['Repartir recursos', 'Sortea recursos en los seleccionados. "hierro": 0.2 significa que cada territorio tiene 20 % de probabilidad de tener hierro. Reemplaza los que tenían. Ejemplo: {"trigo": 0.5, "hierro": 0.1}'],
  ],
  Towns: [
    ['La lista', 'Naciones en negrita con sus towns debajo. El signo de la izquierda las pliega. Clic en un nombre para editarlo.'],
    ['Pintar país', 'Elegí una town, apretá P y hacé clic derecho (o arrastrá) sobre territorios para dárselos. "Pintar: sin dueño" los quita.'],
    ['Agregar o quitar selección', 'Lo mismo, pero con territorios que ya seleccionaste.'],
    ['Home', 'Territorio central de la town. Para cambiarlo, seleccioná uno suyo y usá "Home en selección".'],
    ['Capturar selección', 'Marca territorios como ocupados en guerra por esta town. Siguen siendo de su dueño.'],
    ['Crear town', 'Escribí el nombre. Si hay territorios seleccionados nace con ellos. Si no, hacé clic derecho donde querés que nazca.'],
    ['Naciones', 'Necesitan una town como capital. En Diplomacia marcás aliadas y enemigas, y se aplica a las dos.'],
    ['Jugadores', 'Se agregan por nombre. El UUID solo hace falta si el servidor usa cuentas compradas.'],
  ],
  Opciones: [
    ['Imagen de fondo', 'Imagen del mapa para dibujar encima. No se guarda en los archivos del servidor.'],
    ['Origin, ancho y alto', 'Dónde va la imagen, en bloques. Si la costa no coincide con los territorios, ajustá estos números.'],
    ['Costos de territorio', 'Tienen que ser iguales a los del config.yml del plugin, o los claims saldrán mal calculados.'],
    ['Autoguardado', 'El navegador recuerda tu trabajo. Para pasarlo al servidor hay que usar Guardar.'],
  ],
};
const explanation = tab => el('section', { class: 'explica' }, h3('Cómo funciona'), GUIDE[tab].map(([t, x]) => el('div', {}, el('b', {}, t), el('p', {}, x))));

// territory card: always visible, whatever tab is open
function card() {
  const ids = [...sel].filter(i => S.terr.has(i)), first = ids.length ? S.terr.get(ids[0]) : null;
  if (!first) return [h3('Territorio seleccionado'), note('Clic derecho sobre el mapa.')];
  const name = el('input', { value: first.meta.name || '', style: 'flex:1', placeholder: 'sin nombre', onchange: () => act(() => C.setTerritory(S, ids, { name: name.value.trim() })) });
  const { town, nationOf } = owners(), owner = town.get(ids[0]), many = ids.length > 1;
  const chunks = ids.reduce((a, i) => a + S.terr.get(i).chunks.size, 0), core = geometry(ids[0]).core;
  return [h3(many ? `${ids.length} territorios seleccionados` : `Territorio ${ids[0]}`),
    !many && data('Nombre', name),
    data('Tamaño', `${chunks} chunks` + (many ? '' : `, costo ${C.cost(S, ids[0])}`)),
    !many && core && data('Core', `chunk ${core[0]}, ${core[1]}`),
    data('Dueño', select(Object.keys(S.diplo.towns).sort(), many ? '' : owner, t => { if (t) { C.assign(S, t, ids); ui.town = t; } else C.unassign(S, ids); }, many ? 'asignar a' : 'sin dueño'),
      !many && owner && el('span', { class: 'suave' }, nationOf.get(owner) || 'sin nación')),
    data('Recursos', first.meta.nodes.map(n => el('span', { class: 'chip' }, n, btn('x', () => { for (const i of ids) C.setTerritory(S, [i], { nodes: S.terr.get(i).meta.nodes.filter(v => v !== n) }); }))),
      select(Object.keys(S.nodes).sort(), '', n => { if (n) for (const i of ids) C.setTerritory(S, [i], { nodes: [...new Set([...S.terr.get(i).meta.nodes, n])] }); }, 'agregar'))];
}
function reset() {
  S = C.create(); cache.clear(); sel.clear(); bg.img = null; bg.src = ''; Object.assign(bg, { x: 0, z: 0, w: 0, h: 0 });
  ui.loaded.clear(); ui.welcome = true; ui.town = ui.nation = ui.paintTown = null; ui.mode = 'elegir'; savedVersion = 0;
  storage('readwrite', st => st.delete('map')).catch(() => {});
}

const key_ = k => el('kbd', {}, k);
const hint = (k, t) => el('span', {}, key_(k), ' ', el('span', {}, t));
function modeBar() {
  const target = ui.newTerritory || !sel.size ? 'territorio nuevo' : 'territorio ' + [...sel][0];
  let parts;
  if (ui.pendingTown) parts = [el('b', {}, 'Nueva town'), `Clic derecho donde nace ${ui.pendingTown}`, hint('Esc', 'cancelar')];
  else if (ui.mode === 'pintar') parts = [el('b', {}, 'Pintando'), `${target}, pincel: ${brushText()}`, hint('Derecho', 'pintar'), hint('Ctrl', 'borrar'), hint('Shift', 'tamaño'), hint('A', 'nuevo'), hint('Space', 'salir')];
  else if (ui.mode === 'lazo') parts = [el('b', {}, 'Trazo'), 'dibujá la zona y soltá', hint('Derecho', 'dibujar node'), hint('Ctrl', 'borrar zona'), hint('T', 'salir')];
  else if (ui.mode === 'contorno') parts = [el('b', {}, 'Contorno'), target, hint('Clic', 'punto'), hint('Enter', 'cerrar'), hint('Derecho', 'quitar punto'), hint('Esc', 'salir')];
  else if (ui.mode === 'pais') parts = [el('b', {}, 'Pintar país'), ui.paintTown === null ? 'elegí una town en la lista' : ui.paintTown === '' ? 'quitando dueño' : `dando a ${ui.paintTown}`, hint('Derecho', 'aplicar'), hint('P', 'salir')];
  else parts = [el('b', {}, 'Selección'), hint('Derecho', 'seleccionar'), hint('Space', 'pintar'), hint('T', 'trazo'), hint('L', 'contorno'), hint('P', 'pintar país')];
  $('modo').replaceChildren(...parts);
  const slider = $('tamano'); if (slider) { slider.value = Math.round(ui.brush); $('medida').textContent = brushText(); }
}
function welcome() {
  const have = k => ui.loaded.has(k) || (k === 'world' && S.terr.size > 0);
  const file = (k, name, text, required) => el('div', { class: 'archivo' }, el('span', { style: have(k) ? 'color:#86c98b' : 'color:#777' }, have(k) ? 'listo' : required ? 'falta' : 'opc.'), el('span', {}, name), el('span', { class: 'suave' }, text));
  const screen = $('inicio');
  screen.classList.toggle('visible', ui.welcome);
  screen.replaceChildren(el('div', { class: 'ventana' }, el('h2', {}, 'Nodes Editor'), note('Territorios, towns y naciones para el plugin Nodes.'),
    el('div', { class: 'zona' }, note('Arrastrá los archivos acá o elegilos juntos.'),
      file('world', 'world.json', 'territorios y recursos', true), file('towns', 'towns.json', 'towns y naciones', true),
      file('image', 'imagen', 'fondo del mapa'), file('sizes', 'medidas.txt', 'posición de la imagen'),
      row(btn('Elegir archivos', () => openFiles(false), { class: 'on' }))),
    row(S.terr.size > 0 && btn('Ir al mapa', () => { ui.welcome = false; setTimeout(fit); }),
      btn('Mapa vacío', () => { ui.welcome = false; setMode('contorno'); }), btn('Cómo se usa', () => $('ayuda').classList.add('visible')))));
}
function helpScreen() {
  const table = rows => el('table', {}, rows.map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))));
  $('ayuda').replaceChildren(el('div', { class: 'ventana' }, el('h2', {}, 'Cómo se usa'),
    note('El mapa se divide en territorios (nodes). Cada territorio tiene recursos y puede ser de una town. Las towns se agrupan en naciones.'),
    h3('Mouse y teclas'), table([['Arrastrar izquierdo', 'Mover el mapa'], ['Rueda', 'Acercar y alejar'], ['Clic derecho', 'Seleccionar territorio (Ctrl suma)'],
      ['Space', 'Modo pintar'], ['Derecho + arrastrar', 'Pintar el territorio seleccionado'], ['Ctrl + derecho', 'Borrar chunks'], ['Shift + mover mouse', 'Tamaño del pincel'],
      ['A', 'Territorio nuevo'], ['T', 'Trazo: dibujá con clic derecho apretado y soltá; crea un node'], ['L', 'Contorno: clic izquierdo marca puntos, Enter cierra'], ['P', 'Pintar país: dar territorios a una town'], ['Supr', 'Eliminar seleccionados'],
      ['Ctrl+Z / Ctrl+Y', 'Deshacer y rehacer'], ['Ctrl+S', 'Guardar'], ['Esc', 'Salir del modo']]),
    h3('Vistas'), table([['Territorios', 'Cada node con su color y número'], ['Países', 'Color de cada nación, fronteras gruesas'], ['Recursos', 'Color según el recurso principal']]),
    row(el('button', { onclick: () => $('ayuda').classList.remove('visible') }, 'Cerrar'))));
}
function refresh() {
  $('pestanas').replaceChildren(...Object.keys(panels).map(t => el('button', { class: ui.tab === t ? 'on' : '', 'data-tab': t, onclick: () => { ui.tab = t; ui.filter = ''; $('panel').scrollTop = 0; refresh(); } }, icon(t), t)));
  $('vistas').replaceChildren(...[['territorios', 'Territorios'], ['paises', 'Países'], ['recursos', 'Recursos']].map(([id, label]) =>
    el('button', { class: ui.view === id ? 'on' : '', 'data-view': id, onclick: () => { ui.view = id; refresh(); } }, label)));
  const panel = $('panel'), scroll = panel.scrollTop, inner = [...panel.querySelectorAll('.lista')].map(l => l.scrollTop);
  const states = new Map([...panel.querySelectorAll('details')].map(d => [d.firstChild.textContent, d.open]));
  panel.replaceChildren(...[panels[ui.tab](), explanation(ui.tab)].flat(Infinity).filter(Boolean));
  for (const d of panel.querySelectorAll('details')) if (states.has(d.firstChild.textContent)) d.open = states.get(d.firstChild.textContent);
  panel.scrollTop = scroll; [...panel.querySelectorAll('.lista')].forEach((l, i) => l.scrollTop = inner[i] || 0);
  $('ficha').replaceChildren(...card().flat(Infinity).filter(Boolean));
  modeBar();
  $('bDeshacer').disabled = !S.undo.length;
  $('bRehacer').disabled = !S.redo.length;
  $('bGuardar').disabled = !S.terr.size;
  const v = S.terr.size ? checked() : null, status = $('estado');
  status.className = v ? v.errors.length ? 'mal' : 'bien' : '';
  status.textContent = !v ? 'Sin mapa abierto' : v.errors.length ? `${v.errors.length} problema(s) impiden guardar. Ver` : `Listo para guardar${v.warnings.length ? ` (${v.warnings.length} avisos)` : ''}`;
  if (misplaced()) { status.className = 'mal'; status.textContent = 'La imagen está mal ubicada. Clic para arreglar'; }
  status.onclick = () => { ui.tab = misplaced() ? 'Opciones' : 'Mundo'; refresh(); };
  welcome();
  draw();
}

// ---------- files ----------
function setImage(src, after) {
  if (!src) return;
  const img = new Image();
  img.onload = () => {
    bg.img = img; bg.src = src; S.version++; ui.loaded.add('image');
    const guessed = !bg.w || !bg.h;
    if (guessed) { bg.w = img.width; bg.h = img.height; ui.tab = 'Opciones'; }
    refresh(); after?.();
    // without the real position the drawing would end up in the wrong place of the Minecraft world
    if (guessed) toast('La imagen no tiene posición: lo que dibujes quedará corrido en el juego.\nAbrí medidas.txt o completá Origin, ancho y alto en Opciones antes de dibujar.', true);
  };
  img.onerror = () => toast('No pude abrir esa imagen', true);
  img.src = src;
}
const dataUrl = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
async function loadFiles(files, merge) {
  let world = null, towns = null, image = null, sizes = null; const bad = [];
  for (const f of files) {
    try {
      if (f.type.startsWith('image/')) { image = await dataUrl(f); continue; }
      const textContent = await f.text();
      if (/\.txt$/i.test(f.name)) {
        const get = k => Number(textContent.match(new RegExp(k + ':\\s*(-?\\d+)', 'i'))?.[1]);
        sizes = { x: get('Origin X'), z: get('Origin Y'), w: get('Width'), h: get('Height') };
        if (Object.values(sizes).some(Number.isNaN)) { sizes = null; throw new Error('faltan Origin X / Origin Y / Width / Height'); }
        continue;
      }
      const json = JSON.parse(textContent);
      if (json.territories) world = json; else if (json.towns) towns = json; else throw new Error('no es world.json ni towns.json');
    } catch (e) { bad.push(`${f.name}: ${e.message}`); }
  }
  try {
    if (merge && (world || towns)) {
      const r = C.mergeFiles(S, world, towns);
      toast(`Sumados ${r.territories} territorios, ${r.towns} towns, ${r.nations} naciones. Omitidos ${r.skipped.length}.`);
    } else if (world || towns) {
      // parse into a copy first, so a broken file never destroys the open map
      const next = C.create(); next.costs = { ...S.costs };
      C.loadWorld(next, world || C.exportWorld(S));
      C.loadTowns(next, towns || { ...S.townsRaw, ...S.diplo });
      next.version = S.version + 1; S = next; cache.clear(); sel.clear(); ui.town = ui.nation = ui.paintTown = null;
      if (world) ui.loaded.add('world'); if (towns) ui.loaded.add('towns');
      toast(`Abierto: ${[world && 'territorios', towns && 'towns y naciones'].filter(Boolean).join(' y ')}`);
    }
  } catch (e) { bad.push(e.message); }
  if (sizes) { Object.assign(bg, sizes); ui.loaded.add('sizes'); }
  if (ui.welcome && ui.loaded.has('world') && ui.loaded.has('towns')) ui.welcome = false;
  if (bad.length) toast(bad.join('\n'), true);
  refresh();
  if (image) setImage(image, merge ? null : fit);
  if (world && !merge) fit();
}
let merging = false;
function openFiles(merge) { merging = merge; const i = $('file'); i.value = ''; i.click(); }
$('file').onchange = e => loadFiles([...e.target.files], merging);
function download(name, text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function save() {
  endDrag();
  if (!S.terr.size) return toast('No hay nada para guardar', true);
  const v = checked();
  if (v.errors.length) { ui.tab = 'Mundo'; refresh(); return toast(`Arreglá ${v.errors.length} problema(s) antes de guardar:\n` + v.errors.slice(0, 5).map(es).join('\n'), true); }
  download('world.json', JSON.stringify(C.exportWorld(S)));
  download('towns.json', JSON.stringify(C.exportTowns(S), null, 1));
  toast('world.json y towns.json guardados en Descargas' + (v.warnings.length ? `\n${v.warnings.length} aviso(s) en la pestaña Mundo` : ''));
}
for (const [id, name] of [['bDeshacer', 'deshacer'], ['bRehacer', 'rehacer'], ['bSumar', 'sumar'], ['bAbrir', 'abrir'], ['bGuardar', 'guardar'], ['bAyuda', 'ayuda'], ['zTodo', 'todo']]) $(id).append(icon(name));
$('bAbrir').onclick = () => openFiles(false);
$('bSumar').onclick = () => openFiles(true);
$('bGuardar').onclick = save;
$('bDeshacer').onclick = () => history(C.undo);
$('bRehacer').onclick = () => history(C.redo);
$('bAyuda').onclick = () => $('ayuda').classList.add('visible');
$('zMas').onclick = () => zoomAt(1.5);
$('zMenos').onclick = () => zoomAt(1 / 1.5);
$('zTodo').onclick = fit;
addEventListener('dragover', e => { e.preventDefault(); $('soltar').style.display = 'block'; });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('soltar').style.display = 'none'; });
addEventListener('drop', e => { e.preventDefault(); $('soltar').style.display = 'none'; if (e.dataTransfer.files.length) loadFiles([...e.dataTransfer.files], false); });

// ---------- autosave (IndexedDB) ----------
function storage(mode, fn) {
  return new Promise((ok, no) => {
    const open = indexedDB.open('nodes-editor', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('s');
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('s', mode), req = fn(tx.objectStore('s'));
      tx.oncomplete = () => { db.close(); ok(req?.result); };
      tx.onerror = () => { db.close(); no(tx.error); };
    };
  });
}
let savedVersion = 0, autosaveOk = true;
function autosave() {
  if (!autosaveOk || S.version === savedVersion || S.tx || !S.terr.size) return;
  savedVersion = S.version;
  const saved = { world: C.exportWorld(S), towns: { ...S.townsRaw, ...S.diplo }, costs: S.costs, bg: { src: bg.src, x: bg.x, z: bg.z, w: bg.w, h: bg.h }, time: Date.now() };
  storage('readwrite', st => st.put(saved, 'map')).catch(() => { autosaveOk = false; toast('Este navegador no permite autoguardar. Guardá seguido.', true); });
}
setInterval(autosave, 4000);
addEventListener('beforeunload', autosave);
async function restore() {
  try {
    const d = await storage('readonly', st => st.get('map'));
    if (!d || S.terr.size) return;
    C.loadWorld(S, d.world); C.loadTowns(S, d.towns); Object.assign(S.costs, d.costs); Object.assign(bg, d.bg, { img: null });
    savedVersion = S.version; ui.welcome = false; ui.loaded.add('world').add('towns');
    refresh(); fit();
    if (d.bg.src) setImage(d.bg.src, fit);
    toast('Recuperado el trabajo del ' + new Date(d.time).toLocaleString());
  } catch { autosaveOk = false; }
}
helpScreen();
refresh();
restore();
