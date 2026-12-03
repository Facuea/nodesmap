// node instalar.js [plugins/dynmap/web]
// Adds nodes.html + nodes-viewer.js to Dynmap. index.html is left alone: Dynmap rewrites its own files on startup.
const fs = require('fs'), path = require('path');
const web = process.argv[2] || 'C:/ServidorMinecraft/plugins/dynmap/web';
const index = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
if (!index.includes('</head>')) throw new Error('unexpected index.html');
fs.copyFileSync(path.join(__dirname, 'nodes-viewer.js'), path.join(web, 'nodes-viewer.js'));
fs.writeFileSync(path.join(web, 'nodes.html'),
    index.replace('</head>', '\t<script type="text/javascript" src="nodes-viewer.js"></script>\n</head>'));
console.log('installed: nodes.html in ' + web);
