'use strict';
// Fachada: un índice y un grafo por repo, siempre al día antes de contestar.
const { Indice, raizDe } = require('./indice'), { Grafo } = require('./grafo'), { Vista } = require('./vista');
const fs = require('fs'), path = require('path');
const abiertos = new Map();
// Carpetas donde buscar repos por nombre: las de ATLAS_CARPETAS y la carpeta que contiene a Atlas.
const CARPETAS = () => [...new Map([...(process.env.ATLAS_CARPETAS || '').split(';').filter(Boolean), path.resolve(__dirname, '..', '..')].map((c) => path.resolve(c)).map((c) => [process.platform === 'win32' ? c.toLowerCase() : c, c])).values()];
function repos() {
  const o = []; for (const c of CARPETAS()) { let es = []; try { es = fs.readdirSync(c, { withFileTypes: true }); } catch {} for (const e of es) if (e.isDirectory() && !/^[._$]|^node_modules$/.test(e.name)) o.push({ n: e.name, d: path.join(c, e.name), g: fs.existsSync(path.join(c, e.name, '.git')) }); }
  return o.sort((a, b) => b.g - a.g); // primero los que usan Git; las carpetas comunes también valen
}
/** Acepta una ruta o el nombre del repo. Sin nada, el de la sesión; si la sesión no está en un repo, explica cuáles hay. */
function ubicarRepo(q, base) {
  if (!q) { const r = raizDe(base); if (r) return r; }
  else {
    if (path.isAbsolute(q) && fs.existsSync(q)) return q;
    const limpio = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, ''), R = repos(), k = limpio(q), e = R.find((r) => limpio(r.n) === k) || (R.filter((r) => limpio(r.n).includes(k)).length === 1 && R.find((r) => limpio(r.n).includes(k)));
    if (k && e) return e.d; const s = path.resolve(base, q); if (fs.existsSync(s) && raizDe(s)) return s;
  }
  throw new Error(`${q ? `no encontré el repo «${q}»` : 'falta «repo»'}. Hay: ${repos().slice(0, 40).map((r) => r.n).join(', ') || 'ninguno'}. También sirve la ruta completa.`);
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
