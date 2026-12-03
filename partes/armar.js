// node partes/armar.js  ->  editor.html = pagina.html + bloque "core" de editor.html + interfaz.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'editor.html'), 'utf8').match(/<script id="core">[\s\S]*?<\/script>/)[0];
const page = fs.readFileSync(path.join(__dirname, 'pagina.html'), 'utf8');
const ui = fs.readFileSync(path.join(__dirname, 'interfaz.js'), 'utf8');
fs.writeFileSync(path.join(root, 'editor.html'), page.replace('__CORE__', () => core).replace('__UI__', () => ui.trimEnd()));
