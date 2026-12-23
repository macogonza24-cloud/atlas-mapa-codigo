'use strict';
// Fachada: un índice y un grafo por repo, siempre al día antes de contestar.
const { Indice, raizDe } = require('./indice'), { Grafo } = require('./grafo'), { Vista } = require('./vista');
const fs = require('fs'), path = require('path');
const abiertos = new Map();
const { homedir } = require('os');
// Dónde buscar proyectos por nombre: ATLAS_CARPETAS, la carpeta que contiene a Atlas y los lugares de siempre de cada sistema.
function CARPETAS() {
  const h = homedir(), nubes = [h, path.join(h, 'OneDrive')], comunes = ['Desktop', 'Escritorio', 'Documents', 'Documentos', 'Projects', 'Proyectos', 'dev', 'code', 'repos', 'GitHub', 'source/repos', 'Documents/GitHub', 'Sites'];
  const fijas = [...(process.env.ATLAS_CARPETAS || '').split(';').filter((c) => c && !c.includes('${')), ...(/[\\/](AppData|Temp|tmp|\.claude|Library|node_modules)([\\/]|$)/i.test(__dirname) ? [] : [path.resolve(__dirname, '..', '..')])], auto = process.env.ATLAS_SOLO_CARPETAS ? [] : [...nubes.flatMap((n) => comunes.map((c) => path.join(n, c))), ...(process.platform === 'win32' ? ['C:\\dev', 'C:\\proyectos', 'C:\\projects', 'C:\\repos', 'C:\\xampp\\htdocs', 'C:\\laragon\\www', 'C:\\wamp64\\www'] : ['/var/www'])];
  const v = new Map(); for (const c of [...fijas, ...auto]) { const r = path.resolve(c), k = process.platform === 'win32' ? r.toLowerCase() : r; if (!v.has(k)) v.set(k, r); } return [...v.values()];
}
const MARCAS = ['.git', 'package.json', 'composer.json', 'pyproject.toml', 'requirements.txt', 'manage.py', 'index.php', 'index.html', 'tsconfig.json', '__manifest__.py'];
/** Proyectos que se ven en esas carpetas, hasta un nivel más adentro. Una carpeta sin marca de proyecto sirve por nombre, pero no se lista. */
function repos() {
  const o = [], vistos = new Set(), lee = (c) => { try { return fs.readdirSync(c, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^[._$~]|^(node_modules|vendor|AppData|Library)$/i.test(e.name)).slice(0, 2000); } catch { return []; } };
  const pon = (c, e) => { const d = path.join(c, e.name), k = d.toLowerCase(); if (vistos.has(k)) return true; vistos.add(k); const m = MARCAS.findIndex((x) => fs.existsSync(path.join(d, x))); o.push({ n: e.name, d, g: m === 0 ? 2 : m > 0 ? 1 : 0 }); return m >= 0; };
  for (const c of CARPETAS()) for (const e of lee(c)) if (!pon(c, e) && o.length < 3000) for (const s of lee(path.join(c, e.name))) pon(path.join(c, e.name), s);
  return o.sort((a, b) => b.g - a.g);
}
/** Acepta una ruta o el nombre del repo. Sin nada, el de la sesión; si la sesión no está en un repo, explica cuáles hay. */
function ubicarRepo(q, base) {
  if (!q) { const r = raizDe(base); if (r) return r; }
  else {
    if (path.isAbsolute(q) && fs.existsSync(q)) return q;
    const limpio = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, ''), R = repos(), k = limpio(q), parecidos = R.filter((r) => r.g && limpio(r.n).includes(k)), e = R.find((r) => limpio(r.n) === k) || (parecidos.length === 1 && parecidos[0]);
    if (k && e) return e.d; const s = path.resolve(base, q); if (fs.existsSync(s) && raizDe(s)) return s;
  }
  throw new Error(`${q ? `no encontré el repo «${q}»` : 'falta «repo»'}. Proyectos encontrados: ${[...new Set(repos().filter((r) => r.g).map((r) => r.n))].slice(0, 40).join(', ') || 'ninguno'}. Si no está, pedirle al usuario la ruta completa de la carpeta.`);
}
async function abrir(dir, op) {
  const raiz = raizDe(dir) || require('path').resolve(dir); let a = abiertos.get(raiz); if (!a) abiertos.set(raiz, (a = { I: new Indice(raiz), gen: -1 }));
  const r = await a.I.actualizar(op); if (a.gen !== a.I.gen || !a.G) { a.G = new Grafo(raiz, a.I.arch); a.V = new Vista(a.G); a.gen = a.I.gen; } a.ultimo = r; return a;
}
const HERRAMIENTAS = {
  buscar: { d: 'Busca en el mapa del código por nombre, concepto o texto literal. Devuelve archivo:línea, firma, para qué sirve y cuántos lo usan. Usar antes que Grep/Glob.', p: { consulta: 'Nombre, palabras clave o texto', limite: 'Máximo de símbolos (12)' }, r: ['consulta'], f: (v, a) => v.buscar(String(a.consulta), { limite: Math.min(50, +a.limite || 12) }) },
  ver: { d: 'Ficha de un archivo o símbolo: estructura con líneas, quién lo usa, qué usa, tablas SQL, endpoints y docs. Usar antes de leer un archivo entero: después se lee solo el rango necesario. Acepta ruta, archivo:línea, archivo#símbolo, Clase.método, ruta:/pantalla, tabla:nombre, modelo:odoo.modelo.', p: { objetivo: 'Qué ver', codigo: 'true para incluir el código fuente del símbolo' }, r: ['objetivo'], f: (v, a) => v.ver(String(a.objetivo), { codigo: a.codigo === true || a.codigo === 'true' }) },
  impacto: { d: 'Qué se ve afectado por un cambio: dependientes directos e indirectos, pantallas para probar, endpoints, tests y docs. Sin objetivo analiza el diff actual de git y avisa si dejó imports rotos.', p: { objetivo: 'Símbolo, archivo o tabla; vacío = cambios de git', base: 'Rama para comparar (ej. main); por defecto HEAD' }, r: [], f: (v, a) => v.impacto(a.objetivo ? String(a.objetivo) : '', { base: a.base && String(a.base) }) },
  panorama: { d: 'Vista general del repo. seccion: resumen, rutas, tablas, huerfanos (código sin uso), ciclos o rotos.', p: { seccion: 'resumen | rutas | tablas | huerfanos | ciclos | rotos' }, r: [], f: (v, a) => v.panorama(a.seccion || 'resumen') },
  habilidad: { d: 'Trae una skill guardada (apagada para no gastar contexto) cuando la tarea la necesita: diseño, Expo, ventas, legal, finanzas, marketing, depuración, video, etc. Con «tarea» sugiere cuáles sirven; con «nombre» entrega sus instrucciones para seguirlas.', p: { tarea: 'Qué hay que hacer, en pocas palabras y mejor en inglés', nombre: 'plugin:skill exacto' }, r: [], libre: true, f: (v, a) => require('./habilidades').pedir(a) },
};
module.exports = { ubicarRepo, repos, abrir, HERRAMIENTAS };
