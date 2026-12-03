// node browser-test.js <folder with world.json, towns.json, medidas.txt, grecia.jpg> [screenshot prefix]
// Drives editor.html in a headless Chromium with real mouse and keyboard events.
const fs = require('fs'), path = require('path'), assert = require('assert'), os = require('os');
const { spawn } = require('child_process');
const data = path.resolve(process.argv[2]), shot = process.argv[3];
const root = path.join(os.homedir(), 'AppData/Local/ms-playwright');
const exe = process.env.CHROME || [
  ...(fs.existsSync(root) ? fs.readdirSync(root).filter(d => d.startsWith('chromium_headless_shell')).flatMap(d =>
    fs.readdirSync(path.join(root, d)).flatMap(s => ['headless_shell.exe', 'chrome-headless-shell.exe'].map(f => path.join(root, d, s, f)))) : []),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(p => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nodes-editor-'));
const downloads = path.join(profile, 'downloads'); fs.mkdirSync(downloads);

(async () => {
  const browser = spawn(exe, ['--headless', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=1400,900', '--no-first-run', 'about:blank']);
  try {
    const port = await new Promise((ok, no) => {
      let log = ''; const t = setTimeout(() => no(new Error('browser did not start: ' + log)), 20000);
      browser.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/127\.0\.0\.1:(\d+)\//); if (m) { clearTimeout(t); ok(m[1]); } });
    });
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.onopen = r);
    let n = 0; const waiting = new Map(), errors = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id) { const [ok, no] = waiting.get(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.description || a.value).join(' '));
    };
    const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })); });
    const js = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(expression + ' -> ' + r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (expr, what) => { for (let i = 0; i < 200; i++) { if (await js(expr)) return; await wait(100); } throw new Error('timeout: ' + what); };
    const mouse = (type, x, y, button = 'none', modifiers = 0) => send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : button === 'right' ? 2 : button === 'left' ? 1 : 0, clickCount: 1, modifiers });
    const key = async (k, code, vk, modifiers = 0) => { const p = { key: k, code, windowsVirtualKeyCode: vk, modifiers }; await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); };
    const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const tool = id => click(`[data-tool=${id}]`);
    const snap = async name => { if (shot) { await wait(300); fs.writeFileSync(`${shot}-${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); } };

    await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads }).catch(() => {});
    await send('Page.navigate', { url: 'file:///' + path.join(__dirname, 'editor.html').replace(/\\/g, '/') });
    await until('document.readyState === "complete" && typeof S !== "undefined"', 'page');
    await wait(300);
    assert.strictEqual(await js('ui.welcome'), true, 'welcome screen on first open');
    await snap('inicio');

    const { root: dom } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: dom.nodeId, selector: '#file' });
    await send('DOM.setFileInputFiles', { nodeId, files: ['world.json', 'towns.json', 'medidas.txt', 'grecia.jpg'].map(f => path.join(data, f)) });
    await until('S.terr.size > 0 && !!bg.img', 'load');
    await wait(500);
    assert.deepStrictEqual(await js('[bg.x, bg.z, bg.w, bg.h]'), [-4640, -4672, 9280, 9280]);
    assert.strictEqual(await js('ui.welcome'), false, 'welcome screen closes after loading');
    const frame = await js('(() => { const t = performance.now(); for (let i = 0; i < 5; i++) render(); return (performance.now() - t) / 5; })()');
    await snap('mapa');

    const origin = async () => await js('(() => { const r = canvas.getBoundingClientRect(); return [r.x, r.y]; })()');
    const box = await origin();
    const P = (x, y) => [box[0] + x, box[1] + y];
    const drag = async (a, b = a, button = 'right', modifiers = 0) => {
      await mouse('mouseMoved', ...a);
      await mouse('mousePressed', ...a, button, modifiers);
      for (let i = 1; i <= 6; i++) await mouse('mouseMoved', a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6, button, modifiers);
      await mouse('mouseReleased', ...b, button, modifiers); await wait(60);
    };
    const space = () => key(' ', 'Space', 32);
    await js('view.x = -250; view.z = 150; view.scale = 8; refresh()'); await wait(100);
    const count = () => js('[S.terr.size, S.owner.size]');
    const start = await count();

    assert.strictEqual(await js('ui.brush'), 1, 'brush starts at one chunk'); await js('ui.brush = 3');
    // Space paints with the right button, Ctrl erases, undo and redo
    await space(); assert.strictEqual(await js('ui.mode'), 'pintar'); await drag(P(250, 200), P(400, 200));
    const painted = await count();
    assert.strictEqual(painted[0], start[0] + 1, 'paint creates a territory'); assert(painted[1] > start[1] + 40, 'paint adds chunks');
    const id = await js('[...sel][0]');
    assert.strictEqual(await js(`C.pieces(S.terr.get(${id}).chunks).length`), 1, 'fast stroke has no gaps');
    await drag(P(310, 200), P(330, 200), 'right', 2); assert((await count())[1] < painted[1], 'ctrl erases');
    await key('z', 'KeyZ', 90, 2); assert.deepStrictEqual(await count(), painted, 'undo erase');
    await click('#bDeshacer'); assert.deepStrictEqual(await count(), start, 'undo button');
    await click('#bRehacer'); assert.deepStrictEqual(await count(), painted, 'redo button');
    const size = await js('ui.brush');
    await mouse('mouseMoved', ...P(300, 300)); for (let i = 1; i <= 5; i++) await mouse('mouseMoved', ...P(300 + i * 20, 300), 'none', 8);
    assert(await js('ui.brush') > size, 'shift + move grows the brush');
    await space(); assert.strictEqual(await js('ui.mode'), 'elegir');

    // left drag always moves the map and changes nothing
    const x = await js('view.x');
    await drag(P(300, 300), P(360, 300), 'left'); assert.notStrictEqual(await js('view.x'), x); assert.deepStrictEqual(await count(), painted);

    // contour with left clicks, closed on the first point; panning in between adds no point
    await key('l', 'KeyL', 76); await js('sel.clear(); view.x = -250; view.z = 150; refresh()'); await wait(60);
    for (const p of [[500, 300], [660, 300], [660, 460], [500, 460], [500, 300]]) await drag(P(...p), P(...p), 'left');
    const contour = await count();
    assert.strictEqual(contour[0], painted[0] + 1, 'contour creates a territory'); assert.strictEqual(contour[1] - painted[1], 400);
    const drawn = await js('[...sel][0]');
    await key('Escape', 'Escape', 27);

    // freehand: drawing a loop with the right button creates a territory on release, twice in a row
    await key('t', 'KeyT', 84); assert.strictEqual(await js('ui.mode'), 'lazo');
    await js('view.x = -250; view.z = 150; refresh()'); await wait(60);
    const loop = async (cx, cy) => {
      const at = i => P(cx + 60 * Math.cos(i / 24 * 6.283), cy + 60 * Math.sin(i / 24 * 6.283));
      await mouse('mouseMoved', ...at(0)); await mouse('mousePressed', ...at(0), 'right');
      for (let i = 1; i <= 21; i++) await mouse('mouseMoved', ...at(i), 'right');
      await mouse('mouseReleased', ...at(21), 'right'); await wait(60);
    };
    await loop(250, 550); await loop(450, 550);
    const looped = await count();
    assert.strictEqual(looped[0], contour[0] + 2, 'each loop is a new territory'); assert(looped[1] - contour[1] > 250, 'loops are filled');
    await drag(P(300, 400), P(300, 400)); assert.deepStrictEqual(await count(), looped, 'a plain click draws nothing');
    await key('z', 'KeyZ', 90, 2); await key('z', 'KeyZ', 90, 2); assert.deepStrictEqual(await count(), contour, 'undo loops');
    await key('Escape', 'Escape', 27);

    // new town placed with a right click, then land given in country mode
    await click('[data-tab="Towns"]');
    await js('document.querySelector("#nuevaTown").value = "Nueva_Town"; sel.clear()');
    await click('[data-act=crearTown]'); assert.strictEqual(await js('ui.pendingTown'), 'Nueva_Town');
    const screen = i => js(`(() => { const c = C.coreChunk(S, ${i}), p = toScreen(c[0] + 0.5, c[1] + 0.5), r = canvas.getBoundingClientRect(); return [p[0] + r.x, p[1] + r.y]; })()`);
    await drag(await screen(drawn));
    assert.deepStrictEqual(await js('S.diplo.towns.Nueva_Town.territories'), [drawn], 'town created by click');
    await key('p', 'KeyP', 80); assert.strictEqual(await js('ui.mode'), 'pais');
    await drag(await screen(id));
    assert.deepStrictEqual(await js('S.diplo.towns.Nueva_Town.territories'), [drawn, id], 'paint country');
    await key('p', 'KeyP', 80);
    await js('document.querySelector("#nuevaNacion").value = "Nueva_Nacion"; document.querySelector("#capital").value = "Nueva_Town"');
    await click('[data-act=crearNacion]');
    assert.strictEqual(await js('S.diplo.nations.Nueva_Nacion.capital'), 'Nueva_Town');
    await click('[data-nation="Atenas"]'); assert.strictEqual(await js('ui.nation'), 'Atenas');
    await click('[data-town="Atenas"]'); assert.strictEqual(await js('ui.town'), 'Atenas');
    await js('fit(); refresh()'); await snap('paises');

    // select two with ctrl and merge
    await js('view.x = -250; view.z = 150; view.scale = 8'); await click('[data-tab="Territorio"]'); await wait(60);
    await drag(await screen(drawn)); await drag(await screen(id), undefined, 'right', 2);
    assert.strictEqual(await js('sel.size'), 2, 'ctrl click adds'); await click('[data-act=unir]');
    assert.strictEqual((await count())[0], contour[0] - 1, 'merge');
    await key('z', 'KeyZ', 90, 2);

    for (const v of ['territorios', 'recursos', 'paises']) { await click(`[data-view=${v}]`); await wait(80); }
    await js('sel.clear(); sel.add([...S.terr.keys()][600]); center([...sel][0]); view.scale = 9; ui.view = "territorios"; refresh()'); await snap('territorios');
    await js('sel.clear(); fit(); ui.view = "recursos"; refresh()'); await snap('recursos');
    for (const t of ['Mundo', 'Territorio', 'Recursos', 'Generar', 'Towns', 'Opciones']) {
      await click(`[data-tab="${t}"]`);
      assert(await js('document.querySelectorAll("#panel .explica p").length > 2'), 'explanation in ' + t);
    }
    await click('[data-tab="Generar"]'); await js('document.querySelector("#panel").scrollTop = 330'); await snap('generar');
    await click('#bAyuda'); await snap('ayuda'); await key('Escape', 'Escape', 27);

    // an image without position is flagged and can be placed with one click
    assert.strictEqual(await js('misplaced()'), false);
    await js('Object.assign(bg, { x: 0, z: 0, w: bg.img.width, h: bg.img.height }); refresh()');
    assert((await js('document.querySelector("#estado").textContent')).includes('mal ubicada'));
    await click('#estado'); await click('[data-act=ubicar]'); await wait(60);
    assert.deepStrictEqual(await js('[bg.x, bg.z, bg.w, bg.h, misplaced()]'), [-4640, -4672, 9280, 9280, false]);

    await click('#bGuardar');
    for (let i = 0; i < 100 && fs.readdirSync(downloads).filter(f => f.endsWith('.json')).length < 2; i++) await wait(100);
    const out = f => JSON.parse(fs.readFileSync(path.join(downloads, f)));
    assert.strictEqual(Object.keys(out('world.json').territories).length, contour[0]);
    assert(out('towns.json').nations.Nueva_Nacion);

    await wait(5000);   // autosave survives a reload
    await send('Page.reload'); await wait(500);
    await until('typeof S !== "undefined" && S.terr.size > 0', 'autosave restore');
    assert.deepStrictEqual(await count(), contour); assert(await js('!!S.diplo.towns.Nueva_Town && !ui.welcome'));
    await until('!!bg.img', 'image restored');

    assert.deepStrictEqual(errors, []);
    console.log(`browser: ok (full map redraw ${frame.toFixed(0)} ms)`);
    ws.close();
  } finally {
    browser.kill();
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {} }, 1500);  // the browser may still hold its log
  }
})().catch(e => { console.error(e.message || e); process.exitCode = 1; });
