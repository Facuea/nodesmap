// node test.js [folder with world.json and towns.json]
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, 'editor.html'), 'utf8');
const m = { exports: {} };
new Function('module', html.match(/<script id="core">([\s\S]*?)<\/script>/)[1])(m);
new Function(html.match(/<script id="ui">([\s\S]*?)<\/script>/)[1]); // syntax check of the interface
const C = m.exports;
const norm = o => JSON.parse(JSON.stringify(o));
const pairs = c => { const s = []; for (let i = 0; i < c.length; i += 2) s.push(c[i] + ',' + c[i + 1]); return s.sort(); };

// ---------- small world: two 4x4 territories side by side and one apart ----------
const square = (x0, z0, n) => { const c = []; for (let x = x0; x < x0 + n; x++) for (let z = z0; z < z0 + n; z++) c.push(x, z); return c; };
function sample() {
  const s = C.create(); s.costs.scale = 0.25;
  C.loadWorld(s, { meta: { type: 'world' }, extra: 1, nodes: { iron: { cost: { constant: 2, scale: 2 } }, wheat: {} }, territories: {
    0: { name: 'a', chunks: square(0, 0, 4), nodes: ['iron'], color: 0, mine: true }, 1: { chunks: square(4, 0, 4), nodes: [], color: 0 }, 2: { chunks: square(-10, -10, 3), nodes: [] } } });
  C.loadTowns(s, { meta: { type: 'towns' }, residents: {}, towns: { Alpha: { uuid: 'u1', home: 0, territories: [0], custom: 5 }, Beta: { uuid: 'u2', home: 1, territories: [1] } }, nations: {} });
  return s;
}
const snapshot = s => { // chunk order inside a territory is irrelevant
  const w = C.exportWorld(s); for (const t of Object.values(w.territories)) t.chunks = pairs(t.chunks);
  return JSON.stringify([w, s.diplo, [...s.owner].sort((a, b) => a[0] - b[0])]); };
/** Runs an operation, checks undo restores everything and redo repeats it. */
function reversible(s, name, op) {
  const before = snapshot(s); op(); const after = snapshot(s);
  assert.notStrictEqual(after, before, name + ' changed nothing');
  assert(C.undo(s), name + ' undo'); assert.strictEqual(snapshot(s), before, name + ' undo restores');
  assert(C.redo(s), name + ' redo'); assert.strictEqual(snapshot(s), after, name + ' redo repeats');
}

let s = sample();
for (const [x, z] of [[0, 0], [-1, -1], [-4640, 4000], [32000, -32000]]) assert.deepStrictEqual([C.kx(C.key(x, z)), C.kz(C.key(x, z))], [x, z]);
let w = C.exportWorld(s);
assert.strictEqual(w.extra, 1); assert.strictEqual(w.territories[0].mine, true);
assert.deepStrictEqual(w.territories[0].neighbors, [1]); assert.notStrictEqual(w.territories[0].color, w.territories[1].color);
assert.strictEqual(w.territories[2].size, 9); assert(w.territories[2].isEdge);
assert.strictEqual(C.cost(s, 0), 10 + 2 + Math.round(0.25 * 2 * 16));

reversible(s, 'paint', () => C.paint(s, [C.key(4, 0), C.key(20, 20)], 0));
assert.strictEqual(s.terr.get(0).chunks.size, 18);
reversible(s, 'erase', () => C.paint(s, [C.key(20, 20)], undefined));
s = sample();
reversible(s, 'only empty', () => C.paint(s, [C.key(4, 0), C.key(50, 50)], 0, true));
assert.strictEqual(s.owner.get(C.key(4, 0)), 1);

s = sample();
reversible(s, 'delete', () => C.deleteTerritory(s, 0));
assert.deepStrictEqual(s.diplo.towns.Alpha.territories, []); assert(C.validate(s).errors.some(e => e.includes('Alpha')));
s = sample();
reversible(s, 'erase whole territory', () => { C.begin(s); C.paint(s, [...s.terr.get(2).chunks], undefined); C.prune(s); C.commit(s); });
assert(!s.terr.has(2));
s = sample(); C.assign(s, 'Alpha', [1]);
reversible(s, 'merge', () => C.mergeTerritories(s, [0, 1]));
assert.strictEqual(s.terr.get(0).chunks.size, 32); assert.deepStrictEqual(s.diplo.towns.Alpha.territories, [0]);
s = sample(); C.assign(s, 'Alpha', [1]); C.edit(s, d => d.towns.Alpha.home = 1);
C.mergeTerritories(s, [0, 1]); assert.strictEqual(s.diplo.towns.Alpha.home, 0);
s = sample();
reversible(s, 'set resources', () => C.setTerritory(s, [1, 2], { nodes: ['wheat'] }));

// contour and brush
const square5 = C.polygonChunks([[0, 0], [5, 0], [5, 5], [0, 5]]);
assert.strictEqual(square5.length, 25);
assert.strictEqual(C.polygonChunks([[0, 0], [10, 0], [0, 10]]).length, 45);
assert.strictEqual(C.polygonChunks([[-3, -3], [-1, -3], [-1, -1], [-3, -1]]).length, 4);
assert.strictEqual(C.brushChunks(0.5, 0.5, 1).length, 1); assert.strictEqual(C.brushChunks(0.5, 0.5, 3).length, 25);

// generation
s = sample(); C.paint(s, C.polygonChunks([[100, 100], [140, 100], [140, 140], [100, 140]]), 2);
const total = s.owner.size, land = s.terr.get(2).chunks.size;
reversible(s, 'subdivide', () => C.subdivide(s, 2, { radius: 4, seed: 3, smooth: 2, corners: 1, mergeBelow: 8, deleteBelow: 0, scaleX: 1, scaleY: 1 }));
assert.strictEqual(s.owner.size, total); assert(s.terr.size > 10);
assert.strictEqual([...s.terr.values()].reduce((a, t) => a + t.chunks.size, 0), total);
for (const [id, t] of s.terr) if (id > 1) assert(C.pieces(t.chunks).length >= 1 && t.chunks.size <= land);
s = sample(); const ids = C.subdivide(s, 0, { radius: 1, seed: 1, mergeBelow: 0 });
assert(ids.length > 1 && ids.every(i => s.diplo.towns.Alpha.territories.includes(i)));
reversible(s, 'distribute', () => C.distribute(s, [0, 1], { wheat: 1 }, 1));
assert.throws(() => C.distribute(s, [0], { nothing: 1 }, 1), /unknown/);
reversible(s, 'resources', () => C.setNodes(s, { ...s.nodes, gold: {} }));

// towns and nations
s = sample();
reversible(s, 'create town', () => C.createTown(s, 'Gamma', [2]));
assert.throws(() => C.createTown(s, 'gamma', [1]), /exists/); assert.throws(() => C.createTown(s, 'two words', [1]), /spaces/);
assert.throws(() => C.createTown(s, 'Empty', []), /territory/);
const clean = snapshot(s); assert.throws(() => C.createNation(s, 'N', 'Nobody')); assert.strictEqual(snapshot(s), clean);
reversible(s, 'create nation', () => C.createNation(s, 'North', 'Alpha'));
reversible(s, 'join', () => C.joinNation(s, 'North', 'Beta'));
C.createNation(s, 'South', 'Gamma');
reversible(s, 'ally', () => C.relate(s, 'North', 'South', 'allies'));
assert.deepStrictEqual(s.diplo.nations.South.allies, ['North']);
C.relate(s, 'South', 'North', 'enemies'); assert.deepStrictEqual([s.diplo.nations.North.allies, s.diplo.nations.North.enemies], [[], ['South']]);
reversible(s, 'player', () => C.addPlayer(s, 'Alpha', 'facuea_'));
assert.strictEqual(C.offlineUuid('facuea_'), 'ada47a28-b862-3cd9-a6ee-ee9764c7cf8a');
reversible(s, 'rename town', () => C.renameTown(s, 'Alpha', 'Omega'));
assert.deepStrictEqual([s.diplo.nations.North.capital, s.diplo.residents[C.offlineUuid('facuea_')].town, s.diplo.towns.Omega.custom], ['Omega', 'Omega', 5]);
reversible(s, 'rename nation', () => C.renameNation(s, 'North', 'Norte'));
assert.deepStrictEqual(s.diplo.nations.South.enemies, ['Norte']);
reversible(s, 'delete town', () => C.renameTown(s, 'Omega', null));
assert.strictEqual(s.diplo.nations.Norte.capital, 'Beta');
reversible(s, 'delete capital of single town nation', () => C.renameTown(s, 'Gamma', null));
assert(!s.diplo.nations.South); assert.deepStrictEqual(s.diplo.nations.Norte.enemies, []);
s = sample();
reversible(s, 'assign', () => C.assign(s, 'Alpha', [1, 2]));
assert.deepStrictEqual(s.diplo.towns.Beta, { uuid: 'u2', home: -1, territories: [] });
reversible(s, 'unassign', () => C.unassign(s, [2], 'Alpha'));
reversible(s, 'capture', () => C.capture(s, 'Beta', [0], true));
reversible(s, 'uncapture', () => C.capture(s, null, [0], false));

// claims: raised only when the town cannot afford its land
s = sample(); s.costs = { base: 10, scale: 1, claimsBase: 20 };
let t = C.exportTowns(s); assert(t.towns.Alpha.claimsBonus > 0);
C.edit(s, d => d.towns.Alpha.claimsBonus = 999); assert.strictEqual(C.exportTowns(s).towns.Alpha.claimsBonus, 999);

// merge files
s = sample(); const other = sample();
C.paint(other, [...other.terr.get(0).chunks].map(k => C.key(C.kx(k) + 100, C.kz(k))), 0);
C.edit(other, d => { d.towns.Delta = { uuid: 'u9', home: 0, territories: [0] }; delete d.towns.Alpha; });
const ow = C.exportWorld(other), ot = C.exportTowns(other);
reversible(s, 'merge files', () => C.mergeFiles(s, ow, ot));
assert(s.diplo.towns.Delta); assert.strictEqual(s.terr.size, 4);

assert.throws(() => C.loadWorld(C.create(), {}), /world/); assert.throws(() => C.loadTowns(C.create(), {}), /towns/);
console.log('operations: ok');

// ---------- real files ----------
const dir = process.argv[2];
if (dir) {
  const world = JSON.parse(fs.readFileSync(path.join(dir, 'world.json'))), towns = JSON.parse(fs.readFileSync(path.join(dir, 'towns.json')));
  const r = C.create(); r.costs.scale = 0.0772;
  let t0 = Date.now(); C.loadWorld(r, world); C.loadTowns(r, towns);
  const v = C.validate(r), out = C.exportWorld(r), outT = C.exportTowns(r), ms = Date.now() - t0;
  assert.deepStrictEqual(v.errors, []);
  assert.deepStrictEqual(Object.keys(out.territories), Object.keys(world.territories));
  assert.deepStrictEqual(out.nodes, world.nodes);
  const changed = {};
  for (const [id, a] of Object.entries(world.territories)) {
    const b = out.territories[id];
    assert.deepStrictEqual(pairs(b.chunks), pairs(a.chunks));
    for (const f of Object.keys(a)) if (f !== 'chunks' && JSON.stringify(a[f]) !== JSON.stringify(b[f])) changed[f] = (changed[f] || 0) + 1;
  }
  for (const name of Object.keys(towns.towns)) {
    const a = norm(towns.towns[name]), b = norm(outT.towns[name]);
    if (a.claimsBonus !== b.claimsBonus) { changed.claimsBonus = (changed.claimsBonus || 0) + 1; b.claimsBonus = a.claimsBonus; }
    assert.deepStrictEqual(b, a, name);
  }
  assert.deepStrictEqual(outT.nations, towns.nations);
  console.log(`real files: ${r.terr.size} territories, ${r.owner.size} chunks, ${Object.keys(outT.towns).length} towns, load+check+export ${ms} ms`);
  console.log('recalculated fields:', changed, '| warnings:', v.warnings.length);
}
