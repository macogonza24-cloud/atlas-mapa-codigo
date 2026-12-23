'use strict';
const creadas = [], { mkdtempSync: crear } = require('fs'); require('fs').mkdtempSync = (...a) => { const d = crear(...a); creadas.push(d); return d; };
process.on('exit', () => { for (const d of creadas) for (const x of [d, d + '-wt']) try { require('fs').rmSync(x, { recursive: true, force: true }); } catch {} });
process.env.ATLAS_SOLO_CARPETAS = '1'; // que las pruebas no miren las carpetas del usuario
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'); const { execFileSync, spawn, spawnSync } = require('child_process');
const { Indice } = require('../lib/indice'), { Grafo } = require('../lib/grafo'), { Vista } = require('../lib/vista'); const AQUI = path.join(__dirname, '..');
function repo(arch) { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-'))); execFileSync('git', ['init', '-q', d]); for (const [f, t] of Object.entries(arch)) pon(d, f, t); return d; }
const pon = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
const armar = async (d, I = new Indice(d)) => { const r = await I.actualizar(); const G = new Grafo(d, I.arch); return { I, G, V: new Vista(G), r }; };
const foto = (G) => JSON.stringify([G.aristas.map((a) => [a.f, a.s, a.g, a.t, a.l, a.h, a.c].join()).sort(), G.rotos, [...G.tablas].sort((a, b) => a[0] < b[0] ? -1 : 1)]);
const BASE = {
  'package.json': '{"name":"x","dependencies":{"expo-router":"1"}}', 'tsconfig.json': '{ /* c */ "compilerOptions":{"paths":{"@/*":["./*"]}},}',
  'services/api.ts': '/** Trae los pedidos del asesor. */\nexport async function traerPedidos(id: number) {\n  return q(`SELECT p.id FROM tienda.pedidos p JOIN usuarios u ON u.id = p.uid WHERE p.id = ${id}`);\n}\nfunction q(s: string) { return fetch(`${B}/query`, { body: s }); }\nconst B = "x";\nexport const api = {\n  guardar: async (x: string) => {\n    return q(`INSERT INTO pedidos (a) VALUES (${x})`);\n  },\n};\nexport const CLAVE = "supersecreto123";\n',
  'components/index.ts': "export * from './Tarjeta';\nexport { default as Boton } from './Boton';\n",
  'components/Tarjeta.tsx': "import { traerPedidos } from '@/services/api';\nexport function Tarjeta() {\n  const cargar = async () => {\n    await traerPedidos(1);\n  };\n  return <View onPress={cargar} />;\n}\n",
  'components/Boton.tsx': "import { api } from '@/services/api';\nexport default function Boton() { const traerPedidos = 1; return <X a={traerPedidos} b={() => api.guardar('1')} />; }\n",
  'app/(tabs)/home.tsx': "import { Tarjeta, Boton } from '@/components';\nexport default function Home() { return <><Tarjeta /><Boton /></>; }\n",
  'app/index.tsx': "import { router } from 'expo-router';\nexport default function Ini() { router.push('/home'); return null; }\n",
  'docs/api.md': '# Api\nVer `services/api.ts`.\n',
};
test('sigue barrels, alias, tapado de nombres y miembros', async () => {
  const { G, V } = await armar(repo(BASE)); assert.deepEqual(G.rotos, []);
  const [t] = V.ubicar('traerPedidos'), us = G.entrantes(t.f, t.s); assert.deepEqual(us.map((a) => a.f + ':' + a.l), ['components/Tarjeta.tsx:4']); // el local de Boton no cuenta
  const [g] = V.ubicar('api.guardar'); assert.equal(G.entrantes(g.f, g.s)[0].f, 'components/Boton.tsx');
  const imp = V.impacto('traerPedidos'); assert.match(imp, /Pantallas para probar \(1 de 2\): \/home/); assert.match(imp, /docs\/api\.md/);
  assert.match(V.tabla('pedidos'), /La escriben \(1\)/); assert.match(V.ver('ruta:/home'), /Navegan acá:\n\s+app\/index\.tsx/);
});
test('nunca guarda valores de constantes', async () => { const { I } = await armar(repo(BASE)); assert.ok(!fs.readFileSync(I.archivoIndice(), 'utf8').includes('supersecreto')); });
test('no ensucia git status', async () => { const d = repo(BASE); execFileSync('git', ['-C', d, 'add', '-A']); execFileSync('git', ['-C', d, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'x']); await armar(d); assert.equal(execFileSync('git', ['-C', d, 'status', '--porcelain'], { encoding: 'utf8' }), ''); });
test('incremental = desde cero, tras 150 cambios al azar', async () => {
  const d = repo({ ...BASE, 'm.py': 'from n import f\nclass A:\n    def go(self):\n        return f()\n', 'n.py': 'def f():\n    return 1\n', 'p.php': "<?php require_once 'l.php'; function a_b(){ c_d(); }", 'l.php': '<?php function c_d(){}' }); const I = new Indice(d); await I.actualizar(); let z = 7; const az = (n) => (z = (z * 48271) % 2147483647) % n; const orig = { ...BASE };
  for (let i = 0; i < 150; i++) {
    const fs_ = Object.keys(BASE).filter((f) => /tsx?$/.test(f)), f = fs_[az(fs_.length)], p = path.join(d, f), k = az(5);
    if (k === 0 && fs.existsSync(p)) fs.unlinkSync(p); else if (k === 1) pon(d, f, orig[f]); else if (k === 2) pon(d, `services/n${az(6)}.ts`, `import { traerPedidos } from './api';\nexport const z${i} = () => traerPedidos(${i});\n`); else if (k === 3 && fs.existsSync(p)) fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('traerPedidos', 'traerPedido' + az(9))); else if (fs.existsSync(p)) { fs.renameSync(p, p.replace(/\.tsx?$/, (e) => '2' + e)); fs.renameSync(p.replace(/\.tsx?$/, (e) => '2' + e), p); fs.appendFileSync(p, `\nexport const n${i} = ${i};\n`); }
    const r = await I.actualizar(); assert.ok(r.parseados <= 1, 'releyó de más'); if (i % 10 === 0 || i > 140) { const N = new Indice(d); N.dirs = { propia: path.join(os.tmpdir(), 'atlas-cero-' + process.pid + '-' + i) }; await N.actualizar(); assert.equal(foto(new Grafo(d, I.arch)), foto(new Grafo(d, N.arch))); }
  }
});
test('Python/Odoo, PHP y SQL', async () => {
  const { G, V } = await armar(repo({ 'mod/__init__.py': '', 'mod/a.py': "from .b import util\nclass P(models.Model):\n    _name = 'seg.poliza'\n    monto = fields.Float(compute='_monto')\n    def _monto(self):\n        self.renovar_poliza()\n        util()\n    def renovar_poliza(self):\n        self.env.cr.execute('UPDATE seg_poliza SET a=1')\n", 'mod/b.py': "def util():\n    '''Ayuda.'''\n    return 1\nclass Q(models.Model):\n    _inherit = 'seg.poliza'\n    def x(self):\n        self.env['seg.poliza'].search([])\n", 'v.xml': '<odoo>\n<record id="v1" model="ir.ui.view"><field name="model">seg.poliza</field>\n<button name="renovar_poliza" type="object"/></record></odoo>', 'i.php': "<?php\nrequire_once __DIR__ . '/l.php';\n$R = ['x' => ['fn' => 'ops_listar']];\nfunction zz() {}\n$q = 'SELECT a FROM sueltas_t';\n", 'l.php': "<?php\n/** Lista las operaciones. */\nfunction ops_listar($a) { return db(\"SELECT * FROM app_ops WHERE id = $a\"); }\nclass D { static function k() { return self::j(); } static function j() {} }\n" }));
  const n = (q) => { const [u] = V.ubicar(q); return G.entrantes(u.f, u.s).map((a) => a.f + ':' + a.l).sort(); };
  assert.deepEqual(n('util'), ['mod/a.py:7']); assert.deepEqual(n('_monto'), ['mod/a.py:4']); assert.deepEqual(n('renovar_poliza'), ['mod/a.py:6', 'v.xml:3']); assert.deepEqual(n('ops_listar'), ['i.php:3']); assert.deepEqual(n('D.j'), ['l.php:4']);
  assert.equal(G.mod.get('seg.poliza').ext.length, 1); for (const f of G.A) G.sims(f).forEach((x, i) => assert.ok(V.simbolo(f, i))); assert.ok(G.tablas.has('app_ops') && G.tablas.has('seg_poliza'));
});
test('SQL: CTEs, comentarios y texto común no son tablas', () => { const { sql } = require('../lib/comun'); const t = (s) => sql(s, 1).map((x) => x[0]); assert.deepEqual(t('WITH base AS (SELECT 1 FROM pagos), otra AS (SELECT * FROM base) SELECT * FROM otra -- FROM nada'), ['pagos']); assert.deepEqual(t('Update your profile from the settings page'), []); assert.deepEqual(t('select algo de la lista'), []); });
const hook = (e) => { const r = spawnSync('node', [path.join(AQUI, 'hooks/hook.js')], { input: JSON.stringify(e), encoding: 'utf8' }); assert.equal(r.status, 0); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : ''; };
test('hook: calla si está todo bien, avisa una sola vez si se rompe', () => {
  const d = repo(BASE), p = path.join(d, 'services/api.ts'), ed = { hook_event_name: 'PostToolUse', cwd: d, tool_input: { file_path: p } }; assert.match(hook({ hook_event_name: 'SessionStart', cwd: d }), /2 pantallas/); assert.equal(hook(ed), '');
  fs.writeFileSync(p, BASE['services/api.ts'].replace('function traerPedidos', 'function traerLosPedidos')); assert.match(hook(ed), /components\/Tarjeta\.tsx:1 importa «traerPedidos»/); assert.equal(hook(ed), ''); fs.unlinkSync(p); assert.match(hook({ hook_event_name: 'PostToolUse', cwd: d, tool_input: { command: 'rm x' } }), /no existe/); assert.equal(hook({ hook_event_name: 'PostToolUse', cwd: os.tmpdir(), tool_input: {} }), '');
});
test('worktree nuevo: hereda el índice del principal', async () => { const d = repo(BASE); execFileSync('git', ['-C', d, 'add', '-A']); execFileSync('git', ['-C', d, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'x']); await armar(d); const w = d + '-wt'; execFileSync('git', ['-C', d, 'worktree', 'add', '-q', w]); const { r, G } = await armar(w); assert.equal(r.parseados, 0); assert.ok(G.aristas.length > 5); });
test('impacto del diff de git', async () => { const d = repo(BASE); execFileSync('git', ['-C', d, 'add', '-A']); execFileSync('git', ['-C', d, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'x']); const p = path.join(d, 'services/api.ts'); fs.writeFileSync(p, BASE['services/api.ts'].replace('SELECT p.id', 'SELECT p.id, p.b')); const { V } = await armar(d); const t = V.impacto(''); assert.match(t, /services\/api\.ts: traerPedidos\n/); assert.match(t, /\/home/); assert.match(V.impacto('', { base: '--output=x' }), /inválida/); });
test('MCP', async () => {
  const d = repo(BASE), h = spawn('node', [path.join(AQUI, 'server.js')], { env: { ...process.env, CLAUDE_PROJECT_DIR: d } }); let o = ''; h.stdout.on('data', (x) => (o += x)); for (const [id, method, params] of [[1, 'initialize', { protocolVersion: '2025-06-18' }], [undefined, 'notifications/initialized'], [2, 'tools/list'], [3, 'tools/call', { name: 'ver', arguments: { objetivo: 'services/api.ts' } }], [4, 'tools/call', { name: 'constructor', arguments: {} }]]) h.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); h.stdin.end(); await new Promise((r) => h.on('close', r));
  const r = o.trim().split('\n').map(JSON.parse); assert.equal(r.length, 4); assert.equal(r[1].result.tools.length, 5); assert.match(r[2].result.content[0].text, /traerPedidos/); assert.ok(r[3].error);
});
test('repo por nombre', () => { const { ubicarRepo } = require('../lib/atlas'), d = repo(BASE), t = path.dirname(d); process.env.ATLAS_CARPETAS = t + ';' + t; assert.equal(ubicarRepo(path.basename(d).slice(2), '/'), d); assert.equal(ubicarRepo(path.basename(d).toUpperCase(), '/'), d); assert.equal(ubicarRepo('', d), d); assert.throws(() => ubicarRepo('', path.parse(d).root), /falta «repo»/); assert.throws(() => ubicarRepo('zzz-no', path.parse(d).root), /no encontré/); });
test('habilidades: solo las apagadas, última versión, y entrega el texto', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-')); process.env.CLAUDE_CONFIG_DIR = d; const H = require('../lib/habilidades'); const pl = (dir, n, v) => { pon(d, `plugins/synced/c/${dir}/.claude-plugin/plugin.json`, JSON.stringify({ name: n })); pon(d, `plugins/synced/c/${dir}/skills/contract-review/SKILL.md`, `---\nname: x\ndescription: >\n  Review a contract\n  and flag risks\n---\n# ${v} \${CLAUDE_PLUGIN_ROOT}/a.md`); };
  pl('l1', 'legal', 'vieja'); pl('l1~g2', 'legal', 'nueva'); pl('s1', 'sales', 'prendida'); pon(d, 'settings.json', JSON.stringify({ enabledPlugins: { 'legal@synced': false } }));
  assert.deepEqual(H.catalogo().map((x) => x.id), ['legal:contract-review']); assert.match(H.pedir({ nombre: 'legal:contract-review' }), /# nueva .*l1~g2\/a\.md/); assert.match(H.pedir({ tarea: 'revisar un contrato de alquiler' }), /legal:contract-review: Review a contract and flag risks/); assert.match(H.pedir({ tarea: 'zzz' }), /seguir sin skill/); assert.match(H.resumen(), /de: legal\./);
  pon(d, 'settings.json', '{}'); assert.equal(H.resumen(), ''); delete process.env.CLAUDE_CONFIG_DIR;
});
test('alias #, imports de package.json y exportaciones desarmadas', async () => {
  const { G, V } = await armar(repo({ 'package.json': '{"name":"r","imports":{"#int/*":"./src/int/*.ts"}}', 'tsconfig.json': '{"compilerOptions":{"paths":{"#/*":["./src/*"],"raro":["./tipos/raro.d.ts"]}}}', 'src/a.ts': "import { css } from '#/estilos';\nimport { z } from '#int/z';\nimport 'raro';\nexport const x = css(z);\n", 'src/estilos.ts': 'export const { css, flush: [vaciar] } = crear();\n', 'src/int/z.ts': 'export const z = 1;\n' }));
  assert.deepEqual(G.rotos, []); for (const n of ['css', 'z']) { const [u] = V.ubicar(n); assert.deepEqual(G.entrantes(u.f, u.s).map((a) => a.f + ':' + a.l), ['src/a.ts:4']); } assert.equal(V.ubicar('vaciar').length, 1);
});
test('carpeta sin Git, por nombre', async () => {
  const { ubicarRepo, abrir } = require('../lib/atlas'), t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'))); pon(t, 'Mi Proyecto/a.js', 'export function hola() {}\n'); process.env.ATLAS_CARPETAS = t;
  const d = ubicarRepo('mi proyecto', path.parse(t).root); assert.equal(d, path.join(t, 'Mi Proyecto')); const { V } = await abrir(d); assert.match(V.ver('hola'), /a\.js:1/);
});
test('encuentra proyectos solo, también un nivel más adentro', () => {
  const { repos, ubicarRepo } = require('../lib/atlas'), t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'au-'))); pon(t, 'Trabajo/tienda-web/package.json', '{}'); pon(t, 'Fotos/a.txt', ''); process.env.ATLAS_CARPETAS = t;
  assert.equal(ubicarRepo('tienda', path.parse(t).root), path.join(t, 'Trabajo', 'tienda-web')); assert.ok(!repos().filter((r) => r.g).some((r) => r.n === 'Fotos'));
});
