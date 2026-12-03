// Read-only Nodes layer for Dynmap. Loaded by nodes.html; data comes from web/nodes/ (written by the Nodes plugin).
(() => {
    'use strict';
    const WORLD = 'grecia';          // world configured in plugins/nodes/config.yml
    const REFRESH_MS = 30000;
    const show = { territories: true, names: true, nations: false };
    let world = null, towns = null, townsText = '', layer = null, renderer = null;

    // outline of a set of chunks as closed rings of block coordinates (outer borders and holes)
    function rings(chunks) {
        const set = new Set();
        for (let i = 0; i < chunks.length; i += 2) set.add(chunks[i] + ',' + chunks[i + 1]);
        const edges = new Map();     // start point -> end points, walking with the chunk on one side
        const add = (ax, az, bx, bz) => { const k = ax + ',' + az; (edges.get(k) || edges.set(k, []).get(k)).push([bx, bz]); };
        for (let i = 0; i < chunks.length; i += 2) {
            const x = chunks[i], z = chunks[i + 1];
            if (!set.has(x + ',' + (z - 1))) add(x, z, x + 1, z);
            if (!set.has((x + 1) + ',' + z)) add(x + 1, z, x + 1, z + 1);
            if (!set.has(x + ',' + (z + 1))) add(x + 1, z + 1, x, z + 1);
            if (!set.has((x - 1) + ',' + z)) add(x, z + 1, x, z);
        }
        const out = [];
        for (const [start, list] of edges) {
            while (list.length) {
                let [x, z] = start.split(',').map(Number);
                const ring = [];
                let next = list.pop();
                let px = null, pz = null;
                while (next) {
                    const [nx, nz] = next;
                    // skip points in the middle of a straight line
                    if (!((px === x && nx === x) || (pz === z && nz === z))) ring.push([x * 16, z * 16]);
                    px = x; pz = z; x = nx; z = nz;
                    next = edges.get(x + ',' + z)?.pop();
                }
                out.push(ring);
            }
        }
        return out;
    }

    function ownership() {
        const town = new Map(), occupier = new Map(), nation = new Map();
        for (const [name, n] of Object.entries(towns.nations || {})) for (const t of n.towns) nation.set(t, name);
        for (const [name, t] of Object.entries(towns.towns || {})) {
            for (const id of t.territories || []) town.set(id, name);
            for (const id of t.captured || []) occupier.set(id, name);
        }
        return { town, occupier, nation };
    }
    const rgb = c => `rgb(${(c || [150, 150, 150]).join(',')})`;
    function element(lines) {         // text only: names come from players
        const div = document.createElement('div');
        for (const line of lines) div.appendChild(document.createElement('div')).textContent = line;
        return div;
    }

    function draw() {
        const dynmap = window.dynmap;
        if (!dynmap?.map || !dynmap.maptype || !world || !towns) return;
        if (!layer) {
            const pane = dynmap.map.createPane('nodes');
            pane.style.zIndex = 350;
            renderer = L.canvas({ pane: 'nodes', padding: 0.3 });
            layer = L.layerGroup().addTo(dynmap.map);
        }
        layer.clearLayers();
        if (dynmap.world?.name !== WORLD) return;
        const projection = dynmap.getProjection();
        const point = (x, z) => projection.fromLocationToLatLng({ x, y: 64, z });
        const { town, occupier, nation } = ownership();
        if (show.territories) for (const [id, t] of Object.entries(world.territories)) {
            const name = town.get(Number(id)), of = name && nation.get(name), taken = occupier.get(Number(id));
            const color = name ? rgb(show.nations && of ? towns.nations[of].color : towns.towns[name].color) : '#bbb';
            if (!t.ringsCache) t.ringsCache = rings(t.chunks);
            L.polygon(t.ringsCache.map(r => r.map(p => point(p[0], p[1]))), {
                renderer, pane: 'nodes', fillRule: 'evenodd', fillColor: color, fillOpacity: name ? 0.45 : 0.06,
                color: taken ? rgb(towns.towns[taken].color) : '#111', weight: taken ? 3 : 0.7, dashArray: taken ? '6 4' : null,
            }).bindTooltip(() => element([
                name ? name + (of ? ` (${of})` : '') : 'Unclaimed',
                `Territory ${id}${t.name ? ' · ' + t.name : ''}`,
                'Resources: ' + ((t.nodes || []).join(', ') || 'none'),
                ...(taken ? ['Occupied by ' + taken] : []),
            ]), { sticky: true }).addTo(layer);
        }
        if (show.names) {
            const capitals = new Set(Object.values(towns.nations || {}).map(n => n.capital));
            for (const [name, t] of Object.entries(towns.towns || {})) {
                const home = world.territories[t.home];
                if (!home) continue;
                const label = element([(capitals.has(name) ? '★ ' : '') + name]);
                label.style.cssText = 'transform:translate(-50%,-50%);display:inline-block;white-space:nowrap;color:#fff;' +
                    `font:600 ${capitals.has(name) ? 14 : 11}px sans-serif;text-shadow:0 0 3px #000,0 0 3px #000,0 0 3px #000`;
                L.marker(point(home.core[0], home.core[1]), { interactive: false, keyboard: false,
                    icon: L.divIcon({ className: '', iconSize: [0, 0], html: label }) }).addTo(layer);
            }
        }
    }

    async function load() {
        const get = async file => { const r = await fetch(`nodes/${file}?t=${Date.now()}`); if (!r.ok) throw new Error(file + ' ' + r.status); return r.text(); };
        try {
            if (!world) world = JSON.parse(await get('world.json'));
            const text = await get('towns.json');
            if (text !== townsText) { towns = JSON.parse(text); townsText = text; draw(); }
        } catch (e) { console.warn('Nodes layer:', e.message); }   // the plugin may be writing the file; retry later
    }

    function controls() {
        const box = document.createElement('div');
        box.id = 'nodes-controls';
        box.style.cssText = 'position:fixed;right:10px;bottom:24px;z-index:2000;background:#000b;color:#fff;padding:8px 10px;border-radius:6px;font:12px sans-serif';
        for (const [key, text] of [['territories', 'Territories'], ['names', 'Town names'], ['nations', 'Nation colors']]) {
            const label = box.appendChild(document.createElement('label'));
            label.style.display = 'block';
            const input = label.appendChild(document.createElement('input'));
            input.type = 'checkbox'; input.checked = show[key];
            input.onchange = () => { show[key] = input.checked; draw(); };
            label.append(' ' + text);
        }
        document.body.appendChild(box);
    }

    $(() => {
        controls();
        // DynMap is created by the page script; wait for it and redraw whenever the map or world changes
        const wait = setInterval(() => {
            if (!window.dynmap) return;
            clearInterval(wait);
            $(window.dynmap).bind('mapchanged', draw);
            load();
            setInterval(load, REFRESH_MS);
            const first = setInterval(() => { if (window.dynmap.map && window.dynmap.maptype && world && towns) { clearInterval(first); draw(); } }, 300);
        }, 100);
    });
})();
