# Editor de Nodes: diseño

## Objetivo

Armar a mano territorios, towns y naciones del mapa de Grecia, sin los errores del editor publicado. La salida son
`world.json` y `towns.json` que el plugin Nodes carga sin retoques.

## Forma

Un solo archivo, `editor.html`: JavaScript sin dependencias, mapa en canvas. Se abre con doble clic y funciona sin
internet. Textos en inglés, como el editor original. Mismas pestañas (World, Territory, Towns, Nodes, Generation,
Options) más Nations. Mismos atajos de pintado.

Dentro del archivo hay dos bloques: `core` (datos y operaciones, sin tocar la página, para poder probarlo con Node) y
la interfaz.

## Reglas

- Los campos que el editor no entiende se conservan al exportar.
- Núcleo, tamaño, vecinos, borde y color de cada territorio se recalculan solos.
- `claimsBonus` de una town solo se sube si no le alcanzan los claims; nunca se baja.
- Cada acción se puede deshacer y rehacer.
- No se exporta con errores (town sin territorios o sin home válida, nación sin capital propia, territorio en dos
  towns). Un territorio partido en pedazos solo genera aviso.
- Autoguardado en el navegador (IndexedDB).

## Fuera de esta versión

Puertos, edición entre varias personas, integración con Dynmap.

## Pruebas

`node test.js`: lectura y escritura de los archivos reales sin cambios de datos, cada operación y su deshacer.
`node browser-test.js`: abre la página en un navegador sin ventana y usa pincel, contorno y exportación.
