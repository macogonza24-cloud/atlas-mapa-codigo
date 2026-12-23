#!/usr/bin/env node
'use strict';
// Lo mismo que ve Claude, desde la terminal:  node cli.js <buscar|ver|impacto|panorama|habilidad|reindexar> [texto] [--repo carpeta] [--codigo] [--base main]
const { abrir, ubicarRepo, HERRAMIENTAS } = require('./lib/atlas'); const v = process.argv.slice(2), op = {}, pos = [];
for (let i = 0; i < v.length; i++) if (v[i] === '--codigo') op.codigo = true; else if (/^--(repo|base|limite)$/.test(v[i])) op[v[i].slice(2)] = v[++i]; else pos.push(v[i]);
(async () => {
  const c = pos.shift(), t = pos.join(' '), h = Object.prototype.hasOwnProperty.call(HERRAMIENTAS, c || '') && HERRAMIENTAS[c]; if (!h && c !== 'reindexar') { console.log('Uso: node cli.js <buscar|ver|impacto|panorama|habilidad|reindexar> [texto] [--repo carpeta] [--codigo] [--base main]'); process.exit(c ? 1 : 0); }
  if (h && h.libre) return console.log(h.f(null, /^[\w-]+:[\w-]+$/.test(t) ? { nombre: t } : { tarea: t }));
  const a = await abrir(ubicarRepo(op.repo, process.cwd()), { total: c === 'reindexar' }); if (!h) return console.log(`${a.ultimo.total} archivos en ${a.ultimo.ms} ms`);
  console.log(h.f(a.V, { ...op, consulta: t, objetivo: t, seccion: t }));
})().catch((e) => { console.error(e.message); process.exit(1); });
