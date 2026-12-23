'use strict';
// Índice incremental. En cada consulta se compara fecha y tamaño de cada archivo con lo guardado
// y se vuelve a leer SOLO lo que cambió. No depende de hooks ni de que alguien "avise".
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const T = require('./ts'), A = require('./arbol');
const { doc } = require('./comun');

const LANG = { '.ts': 'ts', '.tsx': 'ts', '.js': 'ts', '.jsx': 'ts', '.mjs': 'ts', '.cjs': 'ts', '.mts': 'ts', '.cts': 'ts', '.py': 'python', '.php': 'php', '.html': 'html', '.sql': 'sql', '.xml': 'xml', '.md': 'md' };
const IGNORA = /(^|\/)(node_modules|vendor|dist|build|out|coverage|__pycache__|\.next|\.expo|\.venv|venv|_to_delete|\.git)(\/|$)|\.min\.js$|\.d\.ts$|\.bundle\.js$/;
const MAX = 1024 * 1024;
const sha = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 16);
// Si cambia el propio Atlas, los registros viejos dejan de valer solos.
const VERSION = sha(['comun', 'ts', 'arbol', 'indice'].map((f) => fs.readFileSync(path.join(__dirname, f + '.js'))).join('').replace(/\r/g, ''));

function raizDe(dir) {
  let d = path.resolve(dir);
  try { if (!fs.statSync(d).isDirectory()) d = path.dirname(d); } catch { d = path.dirname(d); }
  for (let p = d; ; p = path.dirname(p)) { if (fs.existsSync(path.join(p, '.git'))) return p; if (path.dirname(p) === p) return null; }
}
// El índice vive dentro de .git: no aparece en `git status` ni se puede commitear. Cada worktree tiene el suyo.
function carpetas(raiz) {
  const g = path.join(raiz, '.git'); let dir = null, comun = null;
  try {
    if (fs.statSync(g).isDirectory()) dir = g;
    else {
      const m = fs.readFileSync(g, 'utf8').match(/gitdir:\s*(.+)/); const c = m && path.resolve(raiz, m[1].trim());
      if (c && fs.existsSync(c)) { dir = c; try { comun = path.resolve(c, fs.readFileSync(path.join(c, 'commondir'), 'utf8').trim()); } catch {} }
    }
  } catch {}
  return { propia: dir ? path.join(dir, 'atlas') : path.join(os.tmpdir(), 'atlas', sha(raiz)), comun: comun && path.join(comun, 'atlas') };
}
const git = (raiz, args) => { const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true }); return r.status === 0 ? r.stdout : null; };

const esConf = (f) => /(^|\/)(package|tsconfig)\.json$/.test(f);
function listar(raiz) {
  const s = git(raiz, ['ls-files', '-co', '--exclude-standard', '-z']);
  let fs_ = s != null ? [...new Set(s.split('\0'))].filter(Boolean) : [];
  if (s == null) { const w = (d) => { let es = []; try { es = fs.readdirSync(path.join(raiz, d), { withFileTypes: true }); } catch {} for (const e of es) { const p = d ? d + '/' + e.name : e.name; if (IGNORA.test(p)) continue; if (e.isDirectory()) { if (!fs.existsSync(path.join(raiz, p, '.git'))) w(p); } else fs_.push(p); } }; w(''); }
  return fs_.filter((f) => (LANG[path.extname(f).toLowerCase()] || esConf(f)) && !IGNORA.test(f));
}

function md(txt) {
  const m = new Set(); for (const x of txt.matchAll(/[\w\-./()\[\]+]*[\w\])]\.(?:tsx?|jsx?|mjs|cjs|php|py|sql|xml|html)\b/g)) m.add(x[0].replace(/^[(./]+(?=\w)/, (c) => (c.includes('(') && /^\([\w-]+\)/.test(x[0]) ? '(' : '')));
  return { lang: 'md', menc: [...m], titulo: doc((txt.match(/^#+\s*(.+)$/m) || [])[1] || '') };
}
function conf(f, txt) {
  try {
    const j = T.jsonc(txt);
    if (f.endsWith('tsconfig.json')) return { lang: 'conf', ts: { ext: [].concat(j.extends || []), base: (j.compilerOptions || {}).baseUrl, paths: (j.compilerOptions || {}).paths } };
    const d = { ...j.dependencies, ...j.devDependencies };
    return { lang: 'conf', pkg: { nombre: j.name, main: j.source || j.module || j.main, exports: j.exports, imports: j.imports, expo: !!d['expo-router'], next: !!d.next } };
  } catch { return { lang: 'conf' }; }
}
function leer(f, txt) {
  const g = LANG[path.extname(f).toLowerCase()]; let r;
  try {
    r = esConf(f) ? conf(f, txt) : g === 'ts' ? T.extraer(f, txt) : g === 'html' ? T.html(f, txt) : g === 'python' ? A.python(f, txt) : g === 'php' ? A.php(f, txt) : g === 'sql' ? A.sqlArchivo(f, txt) : g === 'xml' ? A.xml(f, txt) : md(txt);
  } catch (e) { r = { lang: g || 'conf', error: String(e && e.message).slice(0, 120) }; }
  r.lin = txt.split('\n').length; return r;
}

class Indice {
  constructor(raiz) { this.raiz = raiz; this.dirs = carpetas(raiz); this.arch = {}; this.gen = 0; this.cargado = false; }
  archivoIndice() { return path.join(this.dirs.propia, 'indice.json'); }
  static lee(p) { try { const j = JSON.parse(fs.readFileSync(p, 'utf8')); return j.v === VERSION ? j : null; } catch { return null; } }
  cargar() {
    let m = 0; try { m = fs.statSync(this.archivoIndice()).mtimeMs; } catch {}
    if (this.cargado && m === this.mIdx) return;
    const j = Indice.lee(this.archivoIndice());
    // Otra sesión pudo haber actualizado el mismo índice: se aprovecha su trabajo.
    if (j) { this.arch = j.arch; this.t = j.t; this.gen++; }
    else if (!this.cargado && this.dirs.comun) { const c = Indice.lee(path.join(this.dirs.comun, 'indice.json')); if (c) this.semilla = c.arch; } // worktree nuevo: arranca del principal
    this.cargado = true; this.mIdx = m;
  }
  /** Pone el índice al día. Devuelve qué cambió. */
  async actualizar({ total = false } = {}) {
    const t0 = Date.now(); this.cargar();
    if (total) this.arch = {};
    const lista = listar(this.raiz), hay = new Set(lista), porLeer = [], viejo = this.arch;
    const res = { leidos: [], nuevos: [], borrados: [], ms: 0, total: lista.length };
    for (const f of lista) {
      let st; try { st = fs.statSync(path.join(this.raiz, f)); } catch { hay.delete(f); continue; }
      if (!st.isFile() || st.size > MAX) { hay.delete(f); continue; }
      const a = viejo[f];
      // Un archivo tocado casi a la vez que se guardó el índice se verifica por contenido.
      if (a && a.m === st.mtimeMs && a.s === st.size && st.mtimeMs < (this.t || 0) - 2000) continue;
      porLeer.push([f, st]);
    }
    const pend = []; let tocado = false;
    for (const [f, st] of porLeer) {
      let b; try { b = fs.readFileSync(path.join(this.raiz, f)); } catch { hay.delete(f); continue; }
      const txt = b.toString('utf8').replace(/^\uFEFF/, ''), h = sha(txt.replace(/\r\n/g, '\n')), a = viejo[f] || (this.semilla && this.semilla[f]);
      if (a && a.h === h) { if (viejo[f] !== a || a.m !== st.mtimeMs) tocado = true; if (viejo[f] !== a) { this.arch[f] = { ...a }; res.nuevos.push(f); } this.arch[f].m = st.mtimeMs; this.arch[f].s = st.size; continue; }
      pend.push([f, st, h, txt]);
    }
    await A.preparar([...new Set(pend.map((p) => LANG[path.extname(p[0]).toLowerCase()]))].filter((g) => g === 'python' || g === 'php'));
    for (const [f, st, h, txt] of pend) { (viejo[f] ? res.leidos : res.nuevos).push(f); this.arch[f] = { h, m: st.mtimeMs, s: st.size, r: leer(f, txt) }; }
    res.parseados = pend.length;
    for (const f of Object.keys(this.arch)) if (!hay.has(f)) { delete this.arch[f]; res.borrados.push(f); }
    this.semilla = null;
    if (pend.length || res.borrados.length || res.nuevos.length) this.gen++;
    if (tocado || pend.length || res.borrados.length) this.guardar();
    res.ms = Date.now() - t0; return res;
  }
  guardar() {
    try {
      this.t = Date.now(); fs.mkdirSync(this.dirs.propia, { recursive: true });
      const tmp = this.archivoIndice() + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: VERSION, t: this.t, arch: this.arch }));
      for (let i = 0; ; i++) try { fs.renameSync(tmp, this.archivoIndice()); break; } catch (e) { if (i > 4) { try { fs.unlinkSync(tmp); } catch {} throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); }
      this.mIdx = fs.statSync(this.archivoIndice()).mtimeMs;
    } catch { /* sin permiso de escritura: sigue andando en memoria */ }
  }
}
module.exports = { Indice, raizDe, carpetas, git, leer, LANG, VERSION };
