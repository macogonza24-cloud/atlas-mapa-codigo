'use strict';
// Une los registros de todos los archivos: quién usa qué, qué ruta abre qué pantalla, qué tabla toca cada función.
// Se rearma entero en memoria cuando algo cambia (milisegundos), así nunca puede quedar a medias.
const path = require('path').posix, fs = require('fs'), P = require('path');
const EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'];
const PLAT = ['', '.native', '.ios', '.android', '.web'];
const COMUNES = new Set('push pop map filter reduce forEach find get set has add delete clear then catch finally join split slice splice replace trim test match exec toString valueOf keys values entries sort some every includes indexOf concat append remove open close send json text log error warn info start stop reset update create write read search browse unlink copy exists format parse apply call bind next return emit on off once use end run save load init focus blur items sudo mapped filtered sorted ensure_one strip lower upper encode decode render post put patch abort show hide destroy select insert query fetch execute fetchall fetchone commit rollback connect'.split(' '));
const clave = (f, s) => f + '#' + s;

class Grafo {
  constructor(raiz, arch) {
    this.raiz = raiz; this.arch = arch; this.A = Object.keys(arch).sort(); this.R = (f) => arch[f].r;
    this.aristas = []; this.ent = new Map(); this.sal = new Map(); this.imp = new Map(); this.impPor = new Map();
    this.rotos = []; this.externos = new Map(); this.memo = new Map();
    this.config(); this.nombres(); this.rutasDe(); this.modelos();
    for (const f of this.A) this.importaciones(f);
    for (const f of this.A) this.uniones(f);
    this.tablas = new Map();
    for (const f of this.A) for (const [t, m, s, l] of this.R(f).tablas || []) { const k = t.toLowerCase(); if (!this.tablas.has(k)) this.tablas.set(k, { n: t, usos: [] }); this.tablas.get(k).usos.push({ f, s, l, m }); }
    this.docs = new Map();
    for (const f of this.A) for (const x of this.R(f).menc || []) { const d = this.sufijo(x); if (d) (this.docs.get(d) || this.docs.set(d, []).get(d)).push(f); }
    for (const [k, v] of this.docs) this.docs.set(k, [...new Set(v)]);
  }
  sims(f) { return this.R(f).sims || []; }
  hay(f) { return Object.prototype.hasOwnProperty.call(this.arch, f); }

  config() {
    this.paq = new Map(); this.tsc = new Map(); this.raizExpo = []; this.raizNext = [];
    for (const f of this.A) {
      const r = this.R(f), d = path.dirname(f) === '.' ? '' : path.dirname(f) + '/';
      if (r.pkg) { if (r.pkg.nombre) this.paq.set(r.pkg.nombre, { d, ...r.pkg }); if (r.pkg.expo) this.raizExpo.push(d); if (r.pkg.next) this.raizNext.push(d); }
      if (r.ts) this.tsc.set(d, f);
    }
    this.subrutas = this.A.filter((f) => this.R(f).pkg && this.R(f).pkg.imports).map((f) => [path.dirname(f) === '.' ? '' : path.dirname(f) + '/', this.R(f).pkg.imports]).sort((a, b) => b[0].length - a[0].length);
    this.dirs = [...this.tsc.keys()].sort((a, b) => b.length - a.length);
  }
  opciones(f, vis = 0) { // paths de un tsconfig, siguiendo "extends"
    const r = this.hay(f) && this.R(f).ts; if (!r || vis > 5) return null;
    const d = path.dirname(f) === '.' ? '' : path.dirname(f) + '/';
    if (r.paths) return { d: path.join(d || '.', r.base || '.'), paths: r.paths };
    for (const e of r.ext) if (e.startsWith('.')) { let q = path.join(d || '.', e); if (!q.endsWith('.json')) q += '.json'; const o = this.hay(q) ? this.opciones(q, vis + 1) : this.sueltoTs(q); if (o) return o; }
    return r.base != null ? { d: path.join(d || '.', r.base), paths: { '*': ['*'] }, blando: true } : null;
  }
  sueltoTs(q) { try { const j = require('./ts').jsonc(fs.readFileSync(P.join(this.raiz, q), 'utf8')), c = j.compilerOptions || {}; return c.paths ? { d: path.join(path.dirname(q), c.baseUrl || '.'), paths: c.paths } : null; } catch { return null; } }

  probar(b) {
    b = path.normalize(b).replace(/^\.\//, '').replace(/\/$/, ''); if (b.startsWith('..')) return null;
    if (this.hay(b)) return b;
    const sin = b.replace(/\.(js|jsx|mjs|cjs)$/, '');
    for (const base of sin !== b ? [b, sin] : [b]) for (const q of [base, base === '.' ? 'index' : base + '/index']) for (const p of PLAT) for (const e of EXT) if (this.hay(q + p + e)) return q + p + e;
    return null;
  }
  enDisco(b) { try { return fs.existsSync(P.join(this.raiz, b)) || EXT.concat('.d.ts', '.json').some((e) => fs.existsSync(P.join(this.raiz, b + e))); } catch { return false; } }

  /** → {f} archivo del repo · {ext} paquete externo · {roto} no existe · {otro} existe pero no es código */
  resolver(f, de) {
    const k = path.dirname(f) + '|' + de; if (this.memo.has(k)) return this.memo.get(k);
    const v = this._resolver(f, de); this.memo.set(k, v); return v;
  }
  _resolver(f, de) {
    const lang = this.R(f).lang;
    if (lang === 'py') return this.resolverPy(f, de);
    if (lang === 'php' || (lang === 'html')) { const p = this.probar(path.join(path.dirname(f), de)) || this.probar(de) || this.sufijo(de.replace(/^\.\//, '')); return p ? { f: p } : { otro: 1 }; }
    de = de.replace(/\?.*$/, '');
    if (de.startsWith('.')) { const b = path.join(path.dirname(f), de), p = this.probar(b); return p ? { f: p } : this.enDisco(b) || /\+types|generated|\$/.test(de) ? { otro: 1 } : { roto: 1 }; }
    const td = this.dirs.find((d) => f.startsWith(d)), o = td != null && this.opciones(this.tsc.get(td));
    if (o) for (const [pat, ds] of Object.entries(o.paths)) {
      const i = pat.indexOf('*'), pre = i < 0 ? pat : pat.slice(0, i), suf = i < 0 ? '' : pat.slice(i + 1);
      if (i < 0 ? de !== pat : !(de.startsWith(pre) && de.endsWith(suf) && de.length >= pre.length + suf.length)) continue;
      const mitad = i < 0 ? '' : de.slice(pre.length, de.length - suf.length); let ult;
      for (const d of ds) { ult = path.join(o.d, d.replace('*', mitad)); const p = this.probar(ult); if (p) return { f: p }; if (pat !== '*' && this.enDisco(ult)) return { otro: 1 }; }
      if (i < 0) return { ext: de }; // alias exacto hacia un archivo de tipos o generado
      if (pat !== '*' && !o.blando) return { roto: 1 };
    }
    if (de.startsWith('#')) { // "imports" del package.json más cercano
      for (const [d, im] of this.subrutas) if (f.startsWith(d)) { const x = this.salida({ exports: Object.fromEntries(Object.entries(im).map(([k, v]) => ['./' + k, v])) }, './' + de), p = x && x.startsWith('.') && this.probar(d + x); return p ? { f: p } : { otro: 1 }; }
      return { ext: de };
    }
    const nom = de.startsWith('@') ? de.split('/').slice(0, 2).join('/') : de.split('/')[0], q = this.paq.get(nom);
    if (q) {
      const sub = de.slice(nom.length + 1), x = this.salida(q, sub ? './' + sub : '.');
      for (const c of [x, x && x.replace(/(^|\/)(dist|lib|build)\//, '$1src/').replace(/\.d\.ts$/, ''), sub, sub && 'src/' + sub, !sub && 'src/index', !sub && 'index']) if (c) { const p = this.probar(q.d + c); if (p) return { f: p }; }
      return { otro: 1 };
    }
    return { ext: nom };
  }
  salida(q, sub) {
    const el = (v) => typeof v === 'string' ? v : v && typeof v === 'object' ? el(v.source || v.import || v.default || v.types || v.require) : null;
    const e = q.exports; if (!e) return sub === '.' ? q.main : null;
    if (typeof e === 'string') return sub === '.' ? e : null;
    if (sub === '.' && !e['.']) return el(e);
    if (e[sub]) return el(e[sub]);
    for (const [p, v] of Object.entries(e)) if (p.includes('*')) { const [a, b] = p.split('*'); if (sub.startsWith(a) && sub.endsWith(b)) { const t = el(v); return t && t.replace('*', sub.slice(a.length, sub.length - b.length)); } }
    return null;
  }
  resolverPy(f, de) {
    const m = de.match(/^(\.*)(.*)$/), r = m[2].replace(/\./g, '/'); let bs;
    if (m[1]) { let d = path.dirname(f); for (let i = 1; i < m[1].length; i++) d = path.dirname(d); bs = [path.join(d, r)]; }
    else bs = [r, path.join(path.dirname(f), r), r.replace(/^odoo\/addons\//, '')];
    for (const b of bs) for (const q of [b + '.py', path.join(b, '__init__.py')]) if (this.hay(path.normalize(q))) return { f: path.normalize(q), dir: b };
    return m[1] ? { otro: 1 } : { ext: de.split('.')[0] };
  }
  sufijo(x) { // archivo único del repo que termina así
    if (this.hay(x)) return x;
    if (!this.porBase) { this.porBase = new Map(); for (const f of this.A) { const b = path.basename(f); (this.porBase.get(b) || this.porBase.set(b, []).get(b)).push(f); } }
    const c = (this.porBase.get(path.basename(x)) || []).filter((f) => f.endsWith('/' + x)); return c.length === 1 ? c[0] : null;
  }

  nombres() {
    this.top = new Map(); this.met = new Map(); this.glob = new Map();
    for (const f of this.A) {
      const r = this.R(f), t = new Map(), fam = this.fam(f);
      (r.sims || []).forEach((s, i) => {
        if (s.p === -1) { if (!t.has(s.n)) t.set(s.n, i); if (fam === 'php' || fam === 'xml' || (fam === 'js' && !r.mod)) this.junta(this.glob, fam + ':' + s.n, [f, i]); }
        else if (s.k === 'método' || s.k === 'función' && r.lang === 'py') this.junta(this.met, fam + ':' + s.n, [f, i]);
      });
      this.top.set(f, t);
    }
  }
  junta(m, k, v) { const a = m.get(k); a ? a.push(v) : m.set(k, [v]); }
  fam(f) { const l = this.R(f).lang; return l === 'ts' || l === 'html' ? 'js' : l === 'py' ? 'py' : l; }
  hijo(f, p, n) { const S = this.sims(f); for (let i = p + 1; i < S.length && S[i].l <= S[p].e; i++) if (S[i].p === p && S[i].n === n) return i; return -1; }

  /** Dónde se define lo que un archivo exporta con ese nombre, siguiendo re-exportaciones. */
  expuesto(f, n, vis = new Set()) {
    if (vis.has(f + n)) return null; vis.add(f + n);
    const r = this.R(f), t = this.top.get(f);
    if (r.lang === 'py') {
      if (t.has(n)) return [f, t.get(n)];
      const d = f.endsWith('__init__.py') && path.dirname(f); if (d) for (const q of [d + '/' + n + '.py', d + '/' + n + '/__init__.py']) if (this.hay(q)) return [q, -1];
    } else for (const [e, l] of r.exps || []) if (e === n) {
      if (t.has(l)) return [f, t.get(l)];
      for (const i of r.imps) for (const [a, b] of i.nombres) if (b === l && i.tipo !== 're') { const d = this.resolver(f, i.de); return d.f ? (a === '*' ? [d.f, -1] : this.expuesto(d.f, a, vis)) : [f, -1]; }
      return [f, -1];
    }
    for (const i of r.imps || []) { if (i.tipo !== 're' && r.lang !== 'py') continue; for (const [a, b] of i.nombres) {
      if (b !== n && b !== '*') continue; const d = this.resolver(f, i.de); if (!d.f) { if (d.ext && (b === n || b === '*')) return b === n ? [f, -1] : { talvez: 1 }; continue; }
      if (b === '*') { if (n === 'default') continue; const x = this.expuesto(d.f, n, vis); if (x) return x; } else return a === '*' ? [d.f, -1] : this.expuesto(d.f, a, vis);
    } }
    return null;
  }

  importaciones(f) {
    const r = this.R(f), mapa = new Map(); this.liga = this.liga || new Map(); this.liga.set(f, mapa);
    for (const i of r.imps || []) {
      const d = this.resolver(f, i.de);
      if (d.roto) this.rotos.push({ f, l: i.l, de: i.de, n: null });
      if (d.ext) { this.junta(this.externos, d.ext, f); continue; }
      if (!d.f || d.f === f) continue;
      const k = f + '|' + d.f; if (!this.imp.has(k)) { this.imp.set(k, { de: f, a: d.f, t: i.t, l: i.l }); this.junta(this.impPor, d.f, f); } else if (!i.t) this.imp.get(k).t = 0;
      for (const [a, b] of i.nombres) {
        const x = a === '*' ? [d.f, -1] : this.expuesto(d.f, a);
        if (i.tipo === 'req' && a !== '*' && x && x[0] && !b) this.une(f, i.s ?? -1, x[0], x[1], i.l, 0);
        if (!x) { const q = this.R(d.f); if (q.lang === 'ts' && q.mod && !(q.exps.some((e) => e[0] === 'default') && i.tipo === 'req') && r.lang === 'ts' && !q.error && (q.exps.length || q.imps.length || q.sims.length) && !/exports\b/.test(q.cjs || '') && i.tipo !== 'req' && !d.f.endsWith('.cjs')) this.rotos.push({ f, l: i.l, de: i.de, n: a }); continue; }
        if (x.talvez) continue;
        if (b && b !== '*') mapa.set(b, { f: x[0], s: x[1], ns: a === '*' || x[1] === -1 });
        if (i.tipo === 're' && a !== '*') this.une(f, -1, x[0], x[1], i.l, 0, 're');
        if (a === '*' && b === '*' && r.lang === 'py') for (const [n, s] of this.top.get(d.f)) if (!mapa.has(n)) mapa.set(n, { f: d.f, s });
      }
    }
  }
  une(f, s, g, t, l, h, c = 'uso') {
    if (f === g && (s === t || t < 0)) return; if (t < 0 && c === 'uso') return;
    if (f === g) for (let p = s; p >= 0; p = this.sims(f)[p].p) if (p === t) return; // recursión
    const a = { f, s, g, t, l, h: h ? 1 : 0, c }; const k = clave(g, t), e = this.ent.get(k);
    if (e) { const v = e.find((x) => x.f === f && x.s === s && x.c === c && x.l === l); if (v) { v.h &= a.h; return; } e.push(a); } else this.ent.set(k, [a]);
    this.junta(this.sal, clave(f, s), a); this.aristas.push(a);
  }
  uniones(f) {
    const r = this.R(f), S = this.sims(f), t = this.top.get(f), liga = this.liga.get(f), fam = this.fam(f);
    const miembro = (g, i, m) => { if (!m) return i; const h = this.hijo(g, i, m); return h >= 0 ? h : i; };
    for (const [s, n, m, l, c] of r.refs || []) {
      if (c === 'top' || (c === 'lib' && t.has(n))) { if (t.has(n)) this.une(f, s, f, miembro(f, t.get(n), m), l, 0); continue; }
      if (c === 'imp') {
        const b = liga.get(n); if (!b) continue;
        if (b.ns) { if (m) { const x = this.expuesto(b.f, m); if (x && x[0]) this.une(f, s, x[0], x[1], l, 0); } } else this.une(f, s, b.f, miembro(b.f, b.s, m), l, 0);
        continue;
      }
      if (c === 'mie') {
        let p = s; while (p >= 0 && !/^(clase|trait|enum)$/.test(S[p].k)) p = S[p].p;
        const h = p >= 0 ? this.hijo(f, p, n) : -1; if (h >= 0) { this.une(f, s, f, h, l, 0); continue; }
        this.quizas(f, s, fam, n, l); continue;
      }
      if (c === 'heur') { this.quizas(f, s, fam, n, l); continue; }
      if (c === 'xml') { const g = this.glob.get('xml:' + n); if (g) for (const [a, i] of g.slice(0, 2)) this.une(f, s, a, i, l, 0); continue; }
      const g = this.glob.get(fam + ':' + n);
      if (g && (c !== 'str' || n.includes('_')) && g.length <= 4) for (const [a, i] of g) this.une(f, s, a, miembro(a, i, m), l, c === 'str' || g.length > 1);
    }
    for (const [m, q, s, l] of r.mods || []) if (q !== 'def') for (const d of this.mod.get(m)?.def || []) if (d.f !== f || d.s !== s) this.une(f, s, d.f, d.s, l, 0, 'modelo');
    for (const [p, s, l, tipo] of r.rutas || []) {
      if (tipo !== 'http') { const d = this.pantalla(p); if (d && d.f !== f) this.une(f, s, d.f, d.s, l, 0, 'nav'); if (d || tipo === 'nav') continue; }
      if (tipo === 'txt' && !/\/\w+\/\w/.test(p)) continue;
      for (const e of this.servidor(p)) if (e.f !== f) this.une(f, s, e.f, e.s, l, 1, 'http');
    }
  }
  // Método sobre un objeto cuyo tipo no se conoce: solo se une si el nombre casi no se repite en el repo.
  quizas(f, s, fam, n, l) {
    if (n.length < 4 || COMUNES.has(n)) return; const c = (this.met.get((fam === 'xml' ? 'py' : fam) + ':' + n) || []);
    if (c.length && c.length <= 3) for (const [g, i] of c) this.une(f, s, g, i, l, 1);
  }

  rutasDe() {
    this.pant = []; this.serv = [];
    for (const f of this.A) {
      const r = this.R(f); if (r.lang !== 'ts') continue;
      if (!/(^|\/)(tests?|__tests__|e2e)\/|\.(test|spec)\./.test(f)) for (const [m, p, s, l] of r.sirve || []) this.serv.push({ m, p, seg: this.seg(p), f, s, l });
      for (const d of this.raizExpo) for (const b of [d + 'app/', d + 'src/app/']) if (f.startsWith(b) && /\.(tsx?|jsx?)$/.test(f)) {
        const q = f.slice(b.length).replace(/\.\w+$/, ''), u = path.basename(q); if (/^(_layout|\+)/.test(u) || u.includes('.test')) { if (u === '_layout') this.layouts = (this.layouts || []).concat(f); continue; }
        const p = '/' + q.split('/').filter((x) => !/^\(.*\)$/.test(x)).join('/').replace(/(^|\/)index$/, ''); this.pant.push({ p: p.replace(/\/$/, '') || '/', f, s: this.principal(f), seg: this.seg(p) });
      }
      for (const d of this.raizNext) for (const b of [d + 'app/', d + 'src/app/']) if (f.startsWith(b) && /\/(page|route)\.\w+$/.test('/' + f.slice(b.length))) {
        const p = '/' + path.dirname(f.slice(b.length)).split('/').filter((x) => x !== '.' && !/^\(.*\)$/.test(x)).join('/'); this.pant.push({ p, f, s: this.principal(f), seg: this.seg(p) });
      }
    }
  }
  principal(f) { const e = (this.R(f).exps || []).find((x) => x[0] === 'default'); return e ? this.sims(f).findIndex((s) => s.p === -1 && s.n === e[1]) : -1; }
  seg(p) { return p.split('/').filter((x) => x && !/^\(.*\)$/.test(x)); }
  calza(a, b) { return a.length === b.length && a.every((x, i) => x === b[i] || /^[\[:]/.test(b[i]) || x === '§' || (x.includes('§') && x.split('§').every((y) => b[i].includes(y)))); }
  pantalla(p) { const s = this.seg(p); return this.pant.find((r) => s.length === r.seg.length && s.every((x, i) => x === r.seg[i])) || this.pant.find((r) => this.calza(s, r.seg) && s.some((x) => !x.includes('§'))) || null; }
  servidor(p) { const s = this.seg(p); if (!s.some((x) => !x.includes('§') && x.length > 2)) return []; return this.serv.filter((r) => this.calza(s, r.seg)).slice(0, 4); }
  modelos() {
    this.mod = new Map();
    for (const f of this.A) for (const [m, q, s, l] of this.R(f).mods || []) { if (!m) continue; if (!this.mod.has(m)) this.mod.set(m, { def: [], ext: [], ref: [] }); this.mod.get(m)[q].push({ f, s, l }); }
  }

  /** Símbolo de primer nivel (o método) que contiene a s: es la unidad que "se rompe". */
  unidad(f, s) { const S = this.sims(f); while (s >= 0 && S[s].p >= 0 && !(S[s].k === 'método')) s = S[s].p; return s; }
  entrantes(f, s, conHijos = true) {
    let e = (this.ent.get(clave(f, s)) || []).slice(); const S = this.sims(f);
    if (conHijos && s >= 0) for (let i = s + 1; i < S.length && S[i].l <= S[s].e; i++) if (S[i].p === s && S[i].e <= S[s].e) e = e.concat((this.ent.get(clave(f, i)) || []).filter((a) => !(a.f === f && a.s >= 0 && S[a.s].l >= S[s].l && S[a.s].e <= S[s].e)));
    return e;
  }
  /** Recorre hacia arriba todo lo que depende de estos símbolos. */
  impacto(ini, max = 12) {
    const vis = new Map(), cola = []; for (const [f, s] of ini) { const k = clave(f, s); vis.set(k, { f, s, d: 0 }); cola.push(vis.get(k)); }
    while (cola.length) {
      const n = cola.shift(); if (n.d >= max || n.s < 0) continue;
      let es = this.entrantes(n.f, n.s); const S = this.sims(n.f)[n.s];
      if (S.k === 'método' && S.p >= 0 && this.sims(n.f)[S.p].k === 'const') es = es.concat((this.ent.get(clave(n.f, S.p)) || []).map((a) => ({ ...a, h: 1 }))); // const { listar } = api
      for (const a of es) {
        if (a.c === 'nav') continue; const u = this.unidad(a.f, a.s), k = clave(a.f, u); if (vis.has(k)) continue;
        const x = { f: a.f, s: u, d: n.d + 1, l: a.l, h: a.h || n.h || 0, por: n }; vis.set(k, x); cola.push(x);
      }
    }
    return [...vis.values()].filter((x) => x.d > 0);
  }
  ciclos() { // componentes fuertemente conexas entre archivos (sin contar import type)
    const g = new Map(); for (const e of this.imp.values()) if (!e.t) this.junta(g, e.de, e.a);
    let i = 0; const ix = new Map(), low = new Map(), pila = [], en = new Set(), out = [];
    const v = (n) => { ix.set(n, i); low.set(n, i++); pila.push(n); en.add(n); for (const m of g.get(n) || []) if (!ix.has(m)) { v(m); low.set(n, Math.min(low.get(n), low.get(m))); } else if (en.has(m)) low.set(n, Math.min(low.get(n), ix.get(m))); if (low.get(n) === ix.get(n)) { const c = []; let m; do { m = pila.pop(); en.delete(m); c.push(m); } while (m !== n); if (c.length > 1) out.push(c); } };
    for (const n of g.keys()) if (!ix.has(n)) v(n); return out.sort((a, b) => b.length - a.length);
  }
}
module.exports = { Grafo, clave };
