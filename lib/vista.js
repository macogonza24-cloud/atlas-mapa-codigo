'use strict';
// Lo que lee Claude. Regla: máxima información por token, siempre con archivo:línea, y todo recorte se avisa.
const fs = require('fs'), P = require('path');
const { git } = require('./indice');
const K = { 'función': 'fn', 'método': 'mét', clase: 'clase', const: 'const', interfaz: 'interfaz', tipo: 'tipo', enum: 'enum' };
const sin = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const partes = (s) => sin(s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')).split(/[^a-z0-9]+/).filter(Boolean);
// Tu código mezcla español e inglés: "pedido" también encuentra "request".
const PARES = 'pedido request|oferta offer|usuario user|propiedad property|mensaje message|aviso notificacion notification|moneda currency|pago payment|poliza policy|siniestro reclamo claim|cliente client customer|favorito favorite|perfil profile|calculadora calculator|buscar search|buscador search|mapa map|guardar save|borrar eliminar delete remove|crear create|actualizar update|renovar renew|vencer vencimiento vencido expire expired expiration|sesion session|ingreso login|clave contrasena password|archivo file|foto image photo|fecha date|precio price|filtro filter|oficina office|asesor agent advisor|cotizacion quote|cuota installment|compania company|idioma language|tema theme|pantalla screen|boton button|cuenta account|permiso permission|tarea task|enviar send|error exception'.split('|').map((l) => l.split(' '));
const pareja = (t) => { for (const g of PARES) if (g.some((x) => x === t || x + 's' === t || x + 'es' === t)) return g.filter((x) => x !== t); return []; };
const tronco = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
const tope = (a, n, sep = '\n', que = 'más') => a.slice(0, n).join(sep) + (a.length > n ? sep + `… +${a.length - n} ${que}` : '');
const cuenta = (a, f) => { const m = new Map(); for (const x of a) m.set(f(x), (m.get(f(x)) || 0) + 1); return m; };
const rango = (s) => s.l === s.e ? `${s.l}` : `${s.l}-${s.e}`;

class Vista {
  constructor(G) { this.G = G; }
  nom(f, s) { if (s < 0) return '(nivel módulo)'; const S = this.G.sims(f), x = S[s]; return x.p >= 0 ? this.nom(f, x.p) + '.' + x.n : x.n; }
  ref(f, s) { return s < 0 ? f : `${this.nom(f, s)} — ${f}:${this.G.sims(f)[s].l}`; }
  leer(f) { try { return fs.readFileSync(P.join(this.G.raiz, f), 'utf8').split(/\r?\n/); } catch { return []; } }
  usos(f, s) { return new Set(this.G.entrantes(f, s).map((a) => a.f + '#' + this.G.unidad(a.f, a.s))).size; }
  esPrueba(f) { return /(^|\/)(tests?|__tests__|e2e|spec)\/|\.(test|spec)\./.test(f); }

  /** Encuentra a qué se refiere un texto: ruta de archivo, archivo:línea, archivo#símbolo, Clase.método, ruta:/x, tabla:x, modelo:x.y */
  ubicar(q) {
    const G = this.G; q = q.trim().replace(/\\/g, '/').replace(/^\.\//, ''); const raiz = G.raiz.replace(/\\/g, '/') + '/'; if (q.toLowerCase().startsWith(raiz.toLowerCase())) q = q.slice(raiz.length);
    let m;
    if ((m = q.match(/^tabla:\s*(.+)$/i))) return G.tablas.has(m[1].toLowerCase()) ? [{ tabla: m[1].toLowerCase() }] : [];
    if ((m = q.match(/^modelo:\s*(.+)$/i))) return G.mod.has(m[1]) ? [{ modelo: m[1] }] : [];
    if ((m = q.match(/^ruta:\s*(.+)$/i)) || /^\/[\w[(]/.test(q)) { const p = m ? m[1] : q, d = G.pantalla(p) || G.pant.find((r) => r.p === p); const sv = G.servidor(p); return d ? [{ f: d.f, s: d.s, ruta: d.p }] : sv.map((e) => ({ f: e.f, s: e.s, l: e.l })); }
    if ((m = q.match(/^(.+\.\w+)[#:](.+)$/))) {
      const f = G.hay(m[1]) ? m[1] : G.sufijo(m[1]); if (f) {
        if (/^\d+/.test(m[2])) { const l = parseInt(m[2], 10); let b = -1; G.sims(f).forEach((s, i) => { if (s.l <= l && l <= s.e) b = i; }); return [{ f, s: b }]; }
        return this.porNombre(m[2], [f]);
      }
    }
    if (G.hay(q)) return [{ f: q, s: -1 }]; const u = /\.\w+$/.test(q) && G.sufijo(q); if (u) return [{ f: u, s: -1 }];
    const n = this.porNombre(q, G.A); if (n.length) return n;
    if (G.mod.has(q)) return [{ modelo: q }]; if (G.tablas.has(q.toLowerCase())) return [{ tabla: q.toLowerCase() }];
    const b = G.A.filter((f) => P.posix.basename(f).replace(/\.\w+$/, '') === q || f.endsWith('/' + q)); return b.map((f) => ({ f, s: -1 }));
  }
  porNombre(q, fsx) {
    const [a, b] = q.split(/[.#]|::/).slice(-2), out = [];
    for (const f of fsx) this.G.sims(f).forEach((s, i) => { if (b ? s.n === b && s.p >= 0 && this.G.sims(f)[s.p].n === a : s.n === a) out.push({ f, s: i }); });
    return out.sort((x, y) => (this.G.sims(x.f)[x.s].p >= 0) - (this.G.sims(y.f)[y.s].p >= 0) || this.esPrueba(x.f) - this.esPrueba(y.f) || this.usos(y.f, y.s) - this.usos(x.f, x.s));
  }

  buscar(q, { limite = 12 } = {}) {
    const G = this.G, T = [...new Set(partes(q))].filter((t) => t.length > 1 && !/^(de|la|el|los|las|en|un|una|que|the|of|for|to|y|a|con|por|para|donde|como|se)$/.test(t)), Q = sin(q.trim()); if (!T.length) return 'Consulta vacía.';
    const raiz = (t) => t.length > 5 ? t.replace(/(iones|ciones|es|s|ing|ed)$/, '') : t; const R = T.map(raiz), H = [], E = T.map((t) => pareja(t));
    const uno = (i, tx) => { const t = R[i]; let m = 0; { for (const x of tx) { if (E[i].some((e) => x === e || x === e + 's' || x === e + 'es')) m = Math.max(m, 0.7); const c = tronco(x, t); if (c >= 5 && c / Math.max(x.length, t.length) >= 0.5) m = Math.max(m, 0.6); if (x === t) m = Math.max(m, 1); else if (x.startsWith(t) || (t.startsWith(x) && x.length > 3)) m = Math.max(m, 0.75); else if (t.length > 3 && x.includes(t)) m = Math.max(m, 0.5); } } return m; };
    const pts = (tx) => { let p = 0; for (let i = 0; i < R.length; i++) p += uno(i, tx); return p; };
    for (const f of G.A) {
      const pf = pts(partes(f)), S = G.sims(f); let algo = false;
      S.forEach((s, i) => {
        const pn = pts(partes(s.n)), pd = s.d ? pts(partes(s.d)) : 0; if (!pn && !pd) return; let p = pn * 10 + pd * 4 + pf * 3;
        const cj = partes(s.n + ' ' + s.d + ' ' + f), cubre = R.filter((t, j) => uno(j, cj)).length / R.length; p *= 0.4 + cubre * 0.6;
        if (sin(s.n) === Q.replace(/\s/g, '')) p += 40; if (s.p !== -1) p *= 0.75; if (s.k === 'campo' || s.k === 'interfaz' || s.k === 'tipo') p *= 0.8; if (this.esPrueba(f)) p *= 0.4;
        p += Math.min(3, Math.log2(1 + (G.ent.get(f + '#' + i) || []).length)); algo = true; H.push({ p, f, s: i });
      });
      if (pf && !algo) H.push({ p: pf * 7 * (this.esPrueba(f) ? 0.4 : 1), f, s: -1 });
    }
    H.sort((a, b) => b.p - a.p); const piso = H.length ? H[0].p * 0.35 : 0, ok = H.filter((h) => h.p >= piso), out = [];
    for (const h of ok.slice(0, limite)) out.push(this.linea(h.f, h.s, true));
    if (ok.length > limite) out.push(`… +${ok.length - limite} con menos puntaje`);
    const extra = [];
    for (const [k, t] of G.tablas) if (R.some((r) => k.includes(r))) extra.push(`tabla:${t.n} (${t.usos.length} usos)`);
    for (const p of G.pant) if (R.some((r) => sin(p.p).includes(r))) extra.push(`ruta:${p.p} → ${p.f}`);
    for (const v of G.serv) if (R.some((r) => sin(v.p).includes(r))) extra.push(`endpoint ${v.m} ${v.p} → ${v.f}:${v.l}`);
    for (const k of G.mod.keys()) if (R.some((r) => k.includes(r))) extra.push(`modelo:${k}`);
    // Texto literal en el contenido: reemplaza al grep y dice en qué función cae cada línea.
    const tx = []; let total = 0;
    if (Q.length > 2) for (const f of G.A) { if (G.R(f).lang === 'conf') continue; const L = this.leer(f); for (let i = 0; i < L.length; i++) if (sin(L[i]).includes(Q)) { total++; if (tx.length < 400) tx.push([f, i + 1, L[i].trim().slice(0, 110)]); } }
    const ya = new Set(ok.slice(0, limite).map((h) => h.s < 0 ? '' : h.f + ':' + G.sims(h.f)[h.s].l));
    const ts = tx.filter((x) => !ya.has(x[0] + ':' + x[1])).sort((a, b) => a[0].endsWith('.md') - b[0].endsWith('.md') || this.esPrueba(a[0]) - this.esPrueba(b[0]));
    const g = new Map(); for (const x of ts) (g.get(x[0]) || g.set(x[0], []).get(x[0])).push(x);
    const lt = [...g].map(([f, xs]) => `${f}: ` + tope(xs.map((x) => { const u = this.ubicar(f + ':' + x[1])[0]; return `${x[1]}${u && u.s >= 0 ? ' (' + this.nom(f, u.s) + ')' : ''}`; }), 5, ', '));
    return (out.length ? out.join('\n') : 'Sin símbolos que coincidan.') + (extra.length ? '\n\nTambién: ' + tope(extra, 8, ' · ') : '') + (lt.length ? `\n\nTexto "${q.trim()}" (${total} líneas):\n` + tope(lt, 10, '\n', 'archivos') : '');
  }
  linea(f, s, usos) {
    if (s < 0) return `${f} · archivo de ${this.G.R(f).lin} líneas`;
    const x = this.G.sims(f)[s], u = usos ? this.usos(f, s) : 0; return `${f}:${rango(x)} · ${K[x.k] || x.k} ${this.nom(f, s)}${u ? ` ←${u}` : ''}${x.f && x.f !== x.n ? `\n    ${x.f}` : ''}${x.d ? `\n    «${x.d}»` : ''}`;
  }

  ver(q, { codigo = false } = {}) {
    const u = this.ubicar(q); if (!u.length) return `No encontré "${q}". Lo más parecido:\n` + this.buscar(q.replace(/^\w+:/, ''), { limite: 6 });
    if (u[0].tabla) return this.tabla(u[0].tabla); if (u[0].modelo) return this.modelo(u[0].modelo);
    if (u.length > 1 && u.length > 3 && !codigo) return `"${q}" existe en ${u.length} lugares; pedilo como archivo#símbolo:\n` + tope(u.map((x) => this.linea(x.f, x.s, true)), 12);
    const r = u.slice(0, 3).map((x) => x.s < 0 ? this.archivo(x.f, codigo) : this.simbolo(x.f, x.s, codigo)); if (u.length > 3) r.push('Otros: ' + u.slice(3, 12).map((x) => this.ref(x.f, x.s)).join(' · ')); return r.join('\n\n———\n\n');
  }
  agrupa(as, lado) { // aristas → "archivo: quién:líneas"
    const g = new Map(); for (const a of as) { const [f, s] = lado === 'e' ? [a.f, a.s] : [a.g, a.t]; const m = g.get(f) || g.set(f, new Map()).get(f), n = this.nom(f, s) + (a.h ? ' ~' : ''); (m.get(n) || m.set(n, new Set()).get(n)).add(lado === 'e' ? a.l : this.G.sims(f)[s] ? this.G.sims(f)[s].l : 1); }
    return [...g].sort((a, b) => this.esPrueba(a[0]) - this.esPrueba(b[0]) || b[1].size - a[1].size).map(([f, m]) => `  ${f}: ` + tope([...m].map(([n, l]) => `${n}:${tope([...l].sort((a, b) => a - b), 5, ',', '')}`), 8, ' · '));
  }
  simbolo(f, s, codigo) {
    const G = this.G, x = G.sims(f)[s], o = [this.linea(f, s)], S = G.sims(f), dentro = (i) => i === s || (i > s && S[i].l >= x.l && S[i].e <= x.e);
    const ent = G.entrantes(f, s), sal = []; for (let i = s; i < S.length && S[i].l <= x.e; i++) if (dentro(i)) sal.push(...(G.sal.get(f + '#' + i) || []).filter((a) => !(a.g === f && a.t >= 0 && dentro(a.t))));
    const de = (c, l) => l.filter((a) => a.c === c);
    const uso = ent.filter((a) => a.c !== 'nav'); o.push(uso.length ? `Lo usan (${new Set(uso.map((a) => a.f)).size} archivos):\n` + tope(this.agrupa(uso, 'e'), 15, '\n', 'archivos') : 'Nadie lo usa dentro del repo' + (G.pant.some((p) => p.f === f && p.s === s) ? ' (es una pantalla: la abre el router)' : '') + '.');
    if (de('nav', ent).length) o.push('Navegan acá:\n' + tope(this.agrupa(de('nav', ent), 'e'), 8));
    const us = sal.filter((a) => a.c === 'uso' || a.c === 'modelo' || a.c === 'http'); if (us.length) o.push('Usa:\n' + tope(this.agrupa(us, 's'), 12, '\n', 'archivos'));
    if (de('nav', sal).length) o.push('Abre: ' + [...new Set(de('nav', sal).map((a) => a.g))].join(' · '));
    o.push(...this.datos(f, dentro)); const hs = S.filter((h) => h.p === s && h.k !== 'campo'); if (hs.length) o.push('Adentro: ' + tope(hs.map((h) => `${h.n}:${rango(h)}`), 25, ' · '));
    const cs = S.filter((h) => h.p === s && h.k === 'campo'); if (cs.length) o.push('Campos: ' + tope(cs.map((h) => h.f.replace(/ = fields\./, ':')), 40, ' · '));
    if (codigo) o.push(this.codigo(f, x.l, x.e)); return o.join('\n');
  }
  codigo(f, a, b) { const L = this.leer(f), M = 260, h = Math.min(b, a + M - 1); return `Código:\n` + L.slice(a - 1, h).map((l, i) => `${a + i}\t${l}`).join('\n') + (h < b ? `\n… sigue hasta la línea ${b}` : ''); }
  datos(f, dentro) {
    const r = this.G.R(f), o = [], t = (r.tablas || []).filter((x) => dentro(x[2])), h = (r.rutas || []).filter((x) => x[3] === 'http' && dentro(x[1])), m = (r.sirve || []).filter((x) => dentro(x[2]));
    for (const [c, n] of [['L', 'Lee tablas'], ['E', 'Escribe tablas']]) { const a = [...new Set(t.filter((x) => x[1] === c).map((x) => x[0]))]; if (a.length) o.push(`${n}: ${a.join(', ')}`); }
    const hh = [...new Set(h.map((x) => x[0]))]; if (hh.length) o.push('Llama a: ' + tope(hh, 12, ' · ')); if (m.length) o.push('Atiende: ' + tope(m.map((x) => `${x[0]} ${x[1]}:${x[3]}`), 25, ' · ')); return o;
  }
  archivo(f, codigo) {
    const G = this.G, r = G.R(f), S = G.sims(f), o = [`${f} · ${r.lin} líneas` + (r.error ? ` · no se pudo analizar: ${r.error}` : '')]; const p = G.pant.find((x) => x.f === f); if (p) o.push(`Pantalla: ${p.p}`);
    if (r.lang === 'md') { o.push('Menciona: ' + tope([...new Set((r.menc || []).map((x) => G.sufijo(x)).filter(Boolean))], 30, ' · ')); return o.join('\n'); }
    const por = [...new Set(G.impPor.get(f) || [])], de = [...G.imp.values()].filter((e) => e.de === f); if (por.length) o.push(`Lo importan (${por.length}): ` + tope(por, 12, ' · ')); if (de.length) o.push(`Importa (${de.length}): ` + tope(de.map((e) => e.a), 15, ' · '));
    const tops = S.map((s, i) => [s, i]).filter(([s]) => s.p === -1 || (s.p >= 0 && /^(clase|const|trait|enum)$/.test(S[s.p].k) && s.k !== 'campo'));
    if (tops.length) o.push('Símbolos:\n' + tope(tops.map(([s, i]) => `${s.p >= 0 ? '    ' : '  '}${rango(s)} ${s.x ? '⬆' : ''}${s.f || s.n}${this.usos(f, i) ? ` ←${this.usos(f, i)}` : ''}${s.d ? ` «${s.d}»` : ''}`), 70, '\n', 'símbolos'));
    const int = S.filter((s) => s.p >= 0 && s.k === 'función'); if (int.length) o.push('Funciones internas: ' + tope(int.map((s) => `${s.n}:${rango(s)}`), 30, ' · '));
    o.push(...this.datos(f, () => true)); const d = G.docs.get(f); if (d) o.push('Documentado en: ' + tope(d, 6, ' · ')); if (codigo) o.push(this.codigo(f, 1, r.lin)); return o.join('\n');
  }
  tabla(k) {
    const t = this.G.tablas.get(k), g = (m) => { const x = cuenta(t.usos.filter((u) => u.m === m), (u) => `  ${u.f}:${u.l} ${this.nom(u.f, u.s)}`); return [...x.keys()]; }, L = g('L'), E = g('E');
    const ini = t.usos.filter((u) => u.s >= 0).map((u) => [u.f, this.G.unidad(u.f, u.s)]), pan = this.pantallas(ini);
    return [`Tabla ${t.n}`, L.length ? `La leen (${L.length}):\n` + tope(L, 25) : '', E.length ? `La escriben (${E.length}):\n` + tope(E, 25) : '', pan.length ? 'Pantallas que dependen: ' + tope(pan, 25, ' · ') : ''].filter(Boolean).join('\n');
  }
  modelo(m) {
    const x = this.G.mod.get(m), l = (a) => tope([...new Set(a.map((u) => `  ${u.f}:${u.l} ${this.nom(u.f, u.s)}`))], 20); const cs = [...x.def, ...x.ext].flatMap((d) => this.G.sims(d.f).filter((s) => s.p === d.s).map((s) => s.k === 'campo' ? s.f.replace(/ = fields\./, ':') : s.n + '()'));
    return [`Modelo Odoo ${m}`, x.def.length ? 'Se define en:\n' + l(x.def) : 'Definido fuera del repo (Odoo base).', x.ext.length ? 'Lo extienden:\n' + l(x.ext) : '', cs.length ? 'Campos y métodos: ' + tope(cs, 80, ' · ') : '', x.ref.length ? `Lo usan (${x.ref.length}):\n` + l(x.ref) : ''].filter(Boolean).join('\n');
  }
  pantallas(ini) { const G = this.G, v = new Set([...ini.map(([f, s]) => f + '#' + s), ...G.impacto(ini).map((x) => x.f + '#' + x.s)]); return G.pant.filter((p) => v.has(p.f + '#' + p.s)).map((p) => p.p); }

  impacto(q, { base } = {}) {
    if (!q) return this.cambios(base); const u = this.ubicar(q); if (!u.length) return `No encontré "${q}".`; if (u[0].tabla) return this.tabla(u[0].tabla);
    let ini = u[0].modelo ? this.G.mod.get(u[0].modelo).def.map((d) => [d.f, d.s]) : [[u[0].f, u[0].s]]; if (ini.length && ini[0][1] < 0) { const f = ini[0][0]; ini = this.G.sims(f).map((s, i) => [f, i]).filter(([, i]) => this.G.sims(f)[i].p === -1); }
    const t = u[0].modelo ? 'modelo ' + u[0].modelo : this.ref(u[0].f, u[0].s); return `Si cambia ${t}:\n` + this.alcance(ini) + (u.length > 1 && !u[0].modelo ? `\nHay ${u.length - 1} más con ese nombre: ` + tope(u.slice(1).map((x) => this.ref(x.f, x.s)), 4, ' · ') : '');
  }
  alcance(ini) {
    const G = this.G, fuera = new Set(ini.map(([f, s]) => f + '#' + s)), todo = G.impacto(ini).filter((x) => !fuera.has(x.f + '#' + x.s)), prod = todo.filter((x) => !this.esPrueba(x.f)), pru = [...new Set(todo.filter((x) => this.esPrueba(x.f)).map((x) => x.f))];
    const dir = prod.filter((x) => x.d === 1), ind = prod.filter((x) => x.d > 1), o = [], fmt = (xs, n) => { const g = new Map(); for (const x of xs) (g.get(x.f) || g.set(x.f, []).get(x.f)).push(`${this.nom(x.f, x.s)}${x.d === 1 ? ':' + x.l : ''}${x.h ? ' ~' : ''}`); return tope([...g].map(([f, a]) => `  ${f}: ${tope(a, 6, ', ')}`), n, '\n', 'archivos'); };
    o.push(dir.length ? `Directo (${dir.length}):\n${fmt(dir, 25)}` : 'Nadie depende directamente.'); if (ind.length) o.push(`Indirecto (${ind.length} en ${new Set(ind.map((x) => x.f)).size} archivos):\n${fmt(ind, 15)}`);
    const pan = this.pantallas(ini); if (pan.length) o.push(`Pantallas para probar (${pan.length} de ${G.pant.length}): ` + tope(pan, 30, ' · ')); const lay = (G.layouts || []).filter((l) => todo.some((x) => x.f === l)); if (lay.length) o.push('Ojo: llega a ' + lay.join(', ') + ', que envuelve a todas las pantallas de su carpeta.');
    const srv = G.serv.filter((v) => v.s >= 0 && (fuera.has(v.f + '#' + v.s) || prod.some((x) => x.f === v.f && x.s === G.unidad(v.f, v.s)))); if (srv.length) o.push(`Endpoints en el camino: ` + tope([...new Set(srv.map((v) => `${v.m} ${v.p}`))], 20, ' · '));
    if (pru.length) o.push('Tests que lo cubren: ' + tope(pru, 12, ' · ')); const ds = [...new Set(ini.flatMap(([f]) => G.docs.get(f) || []))]; if (ds.length) o.push('Docs que lo mencionan: ' + tope(ds, 8, ' · ')); if (todo.some((x) => x.h)) o.push('(~ = unión por nombre, sin certeza de tipo)'); return o.join('\n');
  }
  cambios(base) {
    const G = this.G; if (base && !/^[\w./@{}^~-]+$/.test(base) || (base || '').startsWith('-')) return 'Referencia de git inválida.';
    const b = base ? (git(G.raiz, ['merge-base', base, 'HEAD']) || base).trim() : 'HEAD', d = git(G.raiz, ['diff', '--no-color', '--no-ext-diff', '-U0', b, '--']); if (d == null) return `No pude leer el diff contra ${base || 'HEAD'}.`;
    const ini = new Map(), arch = new Map(); let f = null, viejo = null; const borr = [];
    for (const l of d.split('\n')) { let m; if ((m = l.match(/^--- (?:a\/)?(.+?)\t?$/))) viejo = m[1]; else if ((m = l.match(/^\+\+\+ (?:b\/)?(.+?)\t?$/))) { f = m[1] === '/dev/null' ? null : m[1]; if (!f) borr.push(viejo); else arch.set(f, []); } else if (f && (m = l.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/))) { const a = +m[1], n = m[2] == null ? 1 : +m[2]; arch.get(f).push([a, a + Math.max(n, 1) - 1]); } }
    for (const x of (git(G.raiz, ['ls-files', '-o', '--exclude-standard', '-z']) || '').split('\0')) if (x && G.hay(x)) arch.set(x, [[1, 1e9]]);
    if (!arch.size && !borr.length) return `Sin cambios contra ${base || 'HEAD'}.`; const o = [];
    for (const [a, hs] of arch) { if (!G.hay(a)) { o.push(`  ${a}`); continue; } const S = G.sims(a), t = new Set(); S.forEach((s, i) => { if (hs.some(([x, y]) => s.l <= y && x <= s.e)) t.add(G.unidad(a, i)); }); for (const i of t) if (i >= 0) ini.set(a + '#' + i, [a, i]); o.push(`  ${a}${t.size ? ': ' + tope([...t].map((i) => this.nom(a, i)), 10, ', ') : ''}`); }
    for (const a of borr) o.push(`  ${a} (borrado)`); const rt = this.rotos(new Set([...arch.keys(), ...borr])); return [`Cambios contra ${base || 'HEAD'} (${o.length} archivos):`, tope(o, 30), '', rt ? '⚠ ROTO:\n' + rt + '\n' : '', this.alcance([...ini.values()])].filter((x) => x !== '').join('\n');
  }
  rotos(solo) { const r = this.G.rotos.filter((x) => !solo || solo.has(x.f) || solo.has((this.G.resolver(x.f, x.de) || {}).f) || !x.n); return tope(r.map((x) => `  ${x.f}:${x.l} ${x.n ? `importa «${x.n}», que ${x.de} ya no exporta` : `importa «${x.de}», que no existe`}`), 20); }

  panorama(sec = 'resumen') {
    const G = this.G; if (sec === 'rutas') return tope([...G.pant.map((p) => `${p.p} → ${p.f}`), ...G.serv.map((v) => `${v.m} ${v.p} → ${v.f}:${v.l}`)], 150) || 'Sin rutas detectadas.';
    if (sec === 'tablas') return tope([...G.tablas.values()].sort((a, b) => b.usos.length - a.usos.length).map((t) => { const e = t.usos.filter((u) => u.m === 'E').length; return `${t.n}: ${t.usos.length - e} lecturas, ${e} escrituras en ${new Set(t.usos.map((u) => u.f)).size} archivos`; }), 80) || 'Sin SQL detectado.';
    if (sec === 'ciclos') return tope(G.ciclos().map((c) => c.slice(0, 12).join(' ↔ ') + (c.length > 12 ? ` … (${c.length})` : '')), 20) || 'Sin ciclos.'; if (sec === 'rotos') return this.rotos() || 'Ningún import roto.';
    if (sec === 'huerfanos') {
      const o = [], pn = new Set(G.pant.map((p) => p.f)); for (const f of G.A) { const r = G.R(f); if (r.lang !== 'ts' || this.esPrueba(f) || /config\.|(^|\/)(_layout|\+[\w-]+|index|root|entry[\w.]*)\.\w+$/.test(f)) continue; const S = G.sims(f), x = S.map((s, i) => [s, i]).filter(([s, i]) => s.p === -1 && !pn.has(f) && !G.entrantes(f, i).some((a) => a.c !== 'nav')).map(([s]) => s); if (r.mod && !(G.impPor.get(f) || []).length && !pn.has(f)) o.push(`${f}: nadie lo importa`); else if (x.length) o.push(`${f}: ` + tope(x.map((s) => `${s.n}:${s.l}`), 12, ', ')); }
      return 'Sin uso dentro del repo (confirmar antes de borrar: puede haber uso dinámico):\n' + (tope(o, 60) || 'nada');
    }
    const cod = G.A.filter((f) => !['md', 'conf'].includes(G.R(f).lang)), dir = cuenta(cod, (f) => f.split('/').slice(0, /^(apps|packages|src)\//.test(f) ? 2 : 1).join('/')); const lin = cod.reduce((a, f) => a + G.R(f).lin, 0), nsim = cod.reduce((a, f) => a + G.sims(f).length, 0);
    const peso = new Map(); for (const a of G.aristas) if (!a.h && a.f !== a.g && a.c !== 'nav' && !this.esPrueba(a.f) && !this.esPrueba(a.g)) { const k = a.g; (peso.get(k) || peso.set(k, new Set()).get(k)).add(a.f); }
    const hub = [...peso].sort((a, b) => b[1].size - a[1].size).slice(0, 8).map(([f, s]) => `${f} ←${s.size}`); const cic = G.ciclos().length;
    return [`${cod.length} archivos de código, ${lin} líneas, ${nsim} símbolos.`, 'Carpetas: ' + tope([...dir].filter(([d]) => !d.includes('.')).sort((a, b) => b[1] - a[1]).map(([d, n]) => `${d} (${n})`), 12, ', '), hub.length ? 'Piezas centrales: ' + hub.join(', ') : '', [G.pant.length && `${G.pant.length} pantallas`, G.serv.length && `${G.serv.length} endpoints`, G.tablas.size && `${G.tablas.size} tablas SQL`, G.mod.size && `${G.mod.size} modelos Odoo`, cic && `${cic} ciclos de imports`, G.rotos.length && `${G.rotos.length} imports rotos`].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
  }
}
module.exports = { Vista };
