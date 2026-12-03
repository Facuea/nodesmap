// node dynmap/test.js [screenshot.png]
// Runs the viewer in a headless browser with Dynmap's own jQuery and Leaflet, a stand-in DynMap object and real data.
const fs = require('fs'), path = require('path'), assert = require('assert'), os = require('os'), http = require('http');
const { spawn } = require('child_process');
const web = 'C:/ServidorMinecraft/plugins/dynmap/web';
const root = path.join(os.homedir(), 'AppData/Local/ms-playwright');
const exe = process.env.CHROME || [...(fs.existsSync(root) ? fs.readdirSync(root).filter(d => d.startsWith('chromium_headless_shell'))
    .flatMap(d => fs.readdirSync(path.join(root, d)).flatMap(s => ['headless_shell.exe', 'chrome-headless-shell.exe'].map(f => path.join(root, d, s, f)))) : []),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="css/leaflet.css">
<style>body{margin:0;background:#123}#m{width:1000px;height:1000px;background:#123}</style><div id="m"></div>
<script src="js/jquery-3.5.1.js"></script><script src="js/leaflet.js"></script><script src="nodes-viewer.js"></script>
<script>
const projection = { fromLocationToLatLng: l => L.latLng(-l.z / 16, l.x / 16) };
window.dynmap = { world: { name: 'grecia' }, maptype: {}, getProjection: () => projection,
  map: L.map('m', { crs: L.CRS.Simple, center: [0, 0], zoom: 1, minZoom: -3 }) };
</script>`;
const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/') return res.end(page);
    const file = url === '/nodes-viewer.js' ? path.join(__dirname, 'nodes-viewer.js') : path.join(web, path.normalize(url));
    if (!file.startsWith(path.normalize(web)) && url !== '/nodes-viewer.js' || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/json');
    fs.createReadStream(file).pipe(res);
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nodes-dynmap-'));

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const browser = spawn(exe, ['--headless', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=1000,1000', 'about:blank']);
    try {
        const port = await new Promise((ok, no) => { let log = ''; setTimeout(() => no(new Error('browser did not start')), 20000).unref();
            browser.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) ok(m[1]); }); });
        const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page');
        const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
        let n = 0; const waiting = new Map(), errors = [];
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) waiting.get(m.id)(m.result);
            if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); };
        const send = (method, params = {}) => new Promise(ok => { waiting.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
        const js = async expression => {
            const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
            if (!r) return undefined;   // page still loading
            if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
            return r.result.value;
        };
        const wait = ms => new Promise(r => setTimeout(r, ms));
        await send('Runtime.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
        const layers = 'Object.values(window.dynmap?.map._layers || {})';
        const count = () => js(`({ polygons: ${layers}.filter(l => l instanceof L.Polygon).length, names: ${layers}.filter(l => l instanceof L.Marker).length })`);
        for (let i = 0; i < 100 && !(await count())?.polygons; i++) await wait(100);
        const data = JSON.parse(fs.readFileSync(path.join(web, 'nodes/world.json'))), towns = JSON.parse(fs.readFileSync(path.join(web, 'nodes/towns.json')));
        const all = { polygons: Object.keys(data.territories).length, names: Object.keys(towns.towns).length };
        assert.deepStrictEqual(await count(), all);
        // the outline must enclose exactly the chunks of each territory (area check)
        const area = await js(`${layers}.filter(l => l instanceof L.Polygon).reduce((sum, p) => { let a = 0;
            for (const r of p.getLatLngs()) r.forEach((q, i) => { const s = r[(i + 1) % r.length]; a += q.lng * s.lat - s.lng * q.lat; });
            return sum + Math.abs(a / 2); }, 0)`);
        const chunks = Object.values(data.territories).reduce((a, t) => a + t.chunks.length / 2, 0);
        assert.strictEqual(Math.round(area), chunks, 'outline area');
        const tip = await js(`(() => { const p = ${layers}.find(l => l instanceof L.Polygon); p.openTooltip(p.getBounds().getCenter()); return p.getTooltip().getContent()().textContent; })()`);
        assert(tip.includes('Territory'));
        if (process.argv[2]) { await wait(800); fs.writeFileSync(process.argv[2], Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); }
        await js(`document.querySelectorAll('#nodes-controls input')[0].click()`);
        assert.deepStrictEqual(await count(), { polygons: 0, names: all.names });
        await js(`window.dynmap.world = { name: 'other' }; $(window.dynmap).trigger('mapchanged')`);
        assert.deepStrictEqual(await count(), { polygons: 0, names: 0 }, 'hidden on other worlds');
        assert.deepStrictEqual(errors, []);
        console.log(`viewer: ok (${all.polygons} territories, ${all.names} town names)`);
        ws.close();
    } finally {
        browser.kill(); server.close();
        setTimeout(() => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }), 800);
    }
})().catch(e => { console.error(e.message || e); process.exitCode = 1; });
