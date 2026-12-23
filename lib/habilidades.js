'use strict';
// Catálogo de lo que está APAGADO en Claude Code (skills, comandos y agentes de plugins), para traerlo solo cuando la tarea lo pide.
// No prende nada: entrega el texto de la skill, leído del disco en ese momento.
const fs = require('fs'), path = require('path'), os = require('os');
const BASE = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const leer = (p) => { try { return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } };
const dirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
const json = (p) => { try { return JSON.parse(leer(p)); } catch { return null; } };
function cabecera(t) { // name y description del frontmatter, también en varias líneas
  const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---/); if (!m) return {}; const o = {}; let k = null;
  for (const l of m[1].split(/\r?\n/)) { const x = l.match(/^([\w-]+):\s*(.*)$/); if (x) { k = x[1]; o[k] = /^[|>][-+]?$/.test(x[2]) ? '' : x[2].replace(/^(["'])([\s\S]*)\1$/, '$2'); } else if (k && /^\s+\S/.test(l)) o[k] += ' ' + l.trim(); }
  return o;
}
function apagados() {
  const b = BASE(), en = (json(path.join(b, 'settings.json')) || {}).enabledPlugins || {}, out = [], raiz = path.join(b, 'plugins');
  for (const c of dirs(path.join(raiz, 'synced'))) { const g = new Map(); // varias generaciones del mismo plugin: vale la última
    for (const d of dirs(path.join(raiz, 'synced', c))) { const [id, n] = d.split('~g'), v = +(n || 0); if (!g.has(id) || g.get(id).v < v) g.set(id, { v, p: path.join(raiz, 'synced', c, d) }); }
    for (const { p } of g.values()) { const n = (json(path.join(p, '.claude-plugin', 'plugin.json')) || {}).name; if (n && en[n + '@synced'] === false) out.push({ n, id: n + '@synced', p }); } }
  for (const id of Object.keys(en)) if (en[id] === false && !id.endsWith('@synced')) { const [n, m] = id.split('@'), c = path.join(raiz, 'cache', m || '', n), v = dirs(c).sort((a, z) => fs.statSync(path.join(c, z)).mtimeMs - fs.statSync(path.join(c, a)).mtimeMs)[0]; if (m && v) out.push({ n, id, p: path.join(c, v) }); }
  return out.sort((a, z) => a.n < z.n ? -1 : 1);
}
function catalogo() {
  const L = []; for (const q of apagados()) {
    const mcp = fs.existsSync(path.join(q.p, '.mcp.json')), pon = (tipo, arch, nom) => { const t = leer(arch); if (!t) return; const c = cabecera(t); if (tipo === 'skill' && /^true$/i.test(c['disable-model-invocation'] || '')) return; L.push({ id: q.n + ':' + nom, tipo, arch, d: (c.description || '').trim(), plugin: q, mcp }); };
    const w = (d, prof) => { if (fs.existsSync(path.join(d, 'SKILL.md'))) return pon('skill', path.join(d, 'SKILL.md'), path.basename(d)); if (prof < 3) for (const s of dirs(d)) if (s !== 'node_modules') w(path.join(d, s), prof + 1); };
    const man = json(path.join(q.p, '.claude-plugin', 'plugin.json')) || {}; for (const s of new Set(['skills', ...[].concat(typeof man.skills === 'string' || Array.isArray(man.skills) ? man.skills : [])])) { const d = path.resolve(q.p, s); if (d.startsWith(q.p)) w(d, 0); }
    for (const [tipo, c] of [['comando', 'commands'], ['agente', 'agents']]) { let es = []; try { es = fs.readdirSync(path.join(q.p, c)); } catch {} for (const f of es) if (f.endsWith('.md')) pon(tipo, path.join(q.p, c, f), f.slice(0, -3)); }
  }
  const v = new Set(); return L.filter((x) => !v.has(x.id) && v.add(x.id));
}
// Las descripciones están en inglés; si la tarea llega en español se traduce lo más común.
const ES = 'depur debugging|sistematic systematic|comercial proposal|contrato contract|legal legal|ley legal compliance|venta sales|cliente customer account|correo email|mail email|presupuesto budget quote proposal|propuesta proposal|factura invoice|cobrar invoice|pago payment bills|sueldo payroll salary|impuesto tax|finanzas finance financial|balance financial|contrat hiring|candidato candidate hiring|entrevista interview|empleado employee|campana campaign|publicidad ads marketing|redes social|contenido content|diseno design ui|pantalla screen ui page|accesib accessibility|boton button ui|color design|base database|tabla schema table|migracion migration|consulta query|lent slow performance|rendimiento performance|error error bug debug|falla bug failing debug|prueba test testing|revis review|seguridad security|vulnerab security vulnerability|arquitectura architecture|despliegue deploy|publicar publish deploy store|tienda store app|actualiza update upgrade|notificacion notification|animacion animation|juego game unreal unity|impresion printing 3d|impresora printing 3d|modelo model|grafico chart visualization|tablero dashboard|datos data|estadist statistical|informe report|investig research|reunion meeting|minuta meeting notes|proceso process|riesgo risk|proveedor vendor|inventario inventory|plan plan|requisito requirements spec|documentacion documentation|video video|landing landing page website|pagina website page|web website|obsidian obsidian|incidente incident|servidor server|disco computer health|app app|navegacion navigation routing router'.split('|').map((x) => x.split(' ')).map(([a, ...b]) => [a, b]);
const VACIAS = new Set('the and for with that this use when user from your into any are not una uno los las del con por para que como este esta hay hacer quiero necesito skill skills claude code asks want wants needs help create make using over'.split(' '));
const pal = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1 && !VACIAS.has(x));
const raiz = (w) => w.length > 4 ? w.replace(/(ations?|ing|ers?|ed|es|s)$/, '') : w;
// Las traducciones de una misma palabra no suman como si fueran varias.
function buscar(tarea, n = 6) {
  const C = catalogo(), T = C.map((x) => ({ x, a: new Set(pal(x.id).map(raiz)), d: new Set(pal(x.d).map(raiz)) })), df = new Map(); for (const t of T) for (const w of new Set([...t.a, ...t.d])) df.set(w, (df.get(w) || 0) + 1);
  const q = new Map(); for (const w of new Set(pal(tarea))) { const v = new Map([[raiz(w), 1]]); for (const [a, b] of ES) if (w.startsWith(a) || (w.length > 4 && a.startsWith(w))) for (const y of b) if (!v.has(raiz(y))) v.set(raiz(y), 0.8); q.set(w, v); }
  return T.map(({ x, a, d }) => { let p = 0, c = 0, enNombre = 0; for (const v of q.values()) { let mejor = 0, resto = 0; for (const [w, k] of v) { const idf = Math.log(1 + Math.max(C.length, 60) / (1 + (df.get(w) || 0))); let g = 0; if (a.has(w)) { g = 2.2 * k * idf; enNombre = Math.max(enNombre, idf); } else if (d.has(w)) g = k * idf; if (g > mejor) { resto += mejor; mejor = g; } else resto += g; } if (mejor) c++; p += mejor + resto * 0.25; } return { x, c, enNombre, p: p / (1 + Math.log(1 + d.size) / 12) }; }).filter((r) => r.p > 2).sort((r, s) => s.p - r.p).slice(0, n);
}
function pedir({ nombre, tarea }) {
  if (nombre) {
    const C = catalogo(), k = String(nombre).trim().toLowerCase(), h = C.filter((x) => x.id.toLowerCase() === k), e = h.length ? h : C.filter((x) => x.id.toLowerCase().split(':')[1] === k); if (!e.length) return `No hay ninguna skill apagada con el nombre «${nombre}».\n` + pedir({ tarea: String(nombre).replace(/[:-]/g, ' ') });
    if (e.length > 1) return 'Hay varias con ese nombre: ' + e.map((x) => x.id).join(', '); const x = e[0], dir = path.dirname(x.arch), t = leer(x.arch).replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, x.plugin.p.replace(/\\/g, '/'));
    return [`${x.tipo} ${x.id}. Carpeta base: ${dir}`, x.tipo === 'agente' ? 'Son las instrucciones de un subagente: seguirlas en esta sesión o pasárselas a un subagente general.' : '', x.mcp ? `Su plugin trae conectores que están apagados. Si la tarea los necesita, avisar al usuario: claude plugin enable ${x.plugin.id}` : '', '', t].filter((l, i) => l || i === 3).join('\n');
  }
  if (!tarea) return 'Falta «tarea» o «nombre».'; const R = buscar(String(tarea)); if (!R.length) return 'Ninguna skill apagada tiene que ver con eso: seguir sin skill.';
  return R.map(({ x }) => `${x.id}${x.tipo === 'skill' ? '' : ` (${x.tipo})`}: ${x.d.length > 170 ? x.d.slice(0, 169) + '…' : x.d}`).join('\n') + '\nSi alguna corresponde a la tarea, traerla con «nombre». Si no, seguir sin skill.';
}
/** Aviso para un mensaje concreto. Solo si la coincidencia es fuerte: una sugerencia de más molesta y se paga. */
const PISO = 7.5;
function sugerir(mensaje) {
  const t = String(mensaje || ''); if (t.length < 15 || t.length > 1500 || /^\s*[/<]/.test(t) ) return '';
  const R = buscar(t.replace(/\S*[\\/]\S*|\S+\.\w{1,4}\b/g, ' '), 3).filter((r) => r.p >= PISO && r.enNombre > 2.5 && r.c >= 2); if (!R.length) return '';
  const top = R.filter((r) => r.p >= R[0].p * 0.8).slice(0, 2); return `Para esto hay una skill guardada: ${top.map(({ x }) => x.id).join(' o ')}. Traerla con la herramienta «habilidad» de atlas (nombre: "${top[0].x.id}") y seguirla, salvo que la tarea sea trivial.`;
}
function resumen() { const a = apagados(); return a.length ? `Hay skills guardadas (no cargadas) de: ${a.map((x) => x.n).join(', ')}. Si la tarea es de alguna de esas áreas, pedirla con la herramienta «habilidad» de atlas antes de empezar; si no, ignorarlas.` : ''; }
module.exports = { apagados, catalogo, buscar, pedir, resumen, sugerir };
