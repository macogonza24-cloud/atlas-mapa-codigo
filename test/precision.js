'use strict';
// Compara las referencias de Atlas con "Find all references" de TypeScript (el motor de VS Code).
// Uso: node precision.js <repo> [carpeta-del-tsconfig] [1 de cada N símbolos]
const path = require('path'), fs = require('fs');
const { Indice } = require('../lib/indice'), { Grafo } = require('../lib/grafo'); const ts = require('../vendor/typescript.js');
(async () => {
  const raiz = path.resolve(process.argv[2]), sub = process.argv[3] || '', cada = +process.argv[4] || 1; let vez = 0; const I = new Indice(raiz); await I.actualizar(); const G = new Grafo(raiz, I.arch);
  const cfg = ts.getParsedCommandLineOfConfigFile(path.join(raiz, sub, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} });
  const files = G.A.filter((f) => G.R(f).lang === 'ts' && f.startsWith(sub) && /\.tsx?$/.test(f)).map((f) => path.join(raiz, f));
  const host = { getScriptFileNames: () => files, getScriptVersion: () => '1', getScriptSnapshot: (f) => fs.existsSync(f) ? ts.ScriptSnapshot.fromString(fs.readFileSync(f, 'utf8')) : undefined, getCurrentDirectory: () => raiz, getCompilationSettings: () => ({ ...cfg.options, noLib: true, types: [], jsx: 1, allowJs: true }), getDefaultLibFileName: () => 'lib.d.ts', realpath: ts.sys.realpath, fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory, directoryExists: ts.sys.directoryExists, getDirectories: ts.sys.getDirectories };
  const ls = ts.createLanguageService(host); let ok = 0, falta = [], sobra = [], n = 0;
  const rel = (f) => path.relative(raiz, f).split(path.sep).join('/');
  for (const f of files) {
    const r = rel(f), S = G.sims(r), sf = ls.getProgram().getSourceFile(f); if (!sf) continue;
    S.forEach((s, i) => {
      if (s.p !== -1 || s.n === 'default' || vez++ % cada) return; n++;
      const ini = sf.getPositionOfLineAndCharacter(s.l - 1, 0), re = new RegExp('(?<![\\w$])' + s.n.replace(/\$/g, '\\$') + '(?![\\w$])'); const m = re.exec(sf.text.slice(ini)); if (!m) return;
      const refs = ls.findReferences(f, ini + m.index) || [], real = new Set();
      for (const g of refs) for (const x of g.references) { const q = ls.getProgram().getSourceFile(x.fileName); if (!q) continue; const p = rel(x.fileName), l = q.getLineAndCharacterOfPosition(x.textSpan.start).line + 1; if (p === r && l >= s.l && l <= s.e) continue; const L = q.text.split('\n')[l - 1]; if (/^\s*(\/?\*|\/\/)/.test(L) || esImport(q, x.textSpan.start)) continue; real.add(p + ':' + l); }
      const dir = new Set(G.entrantes(r, i).map((a) => a.f + ':' + a.l)), mios = new Set(G.entrantes(r, i).filter((a) => a.c === 'uso' && a.t === i && !(a.f === r && a.l >= s.l && a.l <= s.e)).map((a) => a.f + ':' + a.l));
      for (const x of real) dir.has(x) ? ok++ : falta.push(r + '#' + s.n + ' ← ' + x); for (const x of mios) if (!real.has(x)) sobra.push(r + '#' + s.n + ' ← ' + x);
    });
  }
  function esImport(sf, pos) { let h = null; const v = (n) => { if (pos >= n.pos && pos < n.end) { if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isExportAssignment(n) || ts.isJsxClosingElement(n)) h = n; ts.forEachChild(n, v); } }; v(sf); return !!h; }
  console.log({ simbolos: n, iguales: ok, faltan: falta.length, sobran: sobra.length, cobertura: (ok / (ok + falta.length) * 100).toFixed(2) + '%', precision: (ok / (ok + sobra.length) * 100).toFixed(2) + '%' });
  console.log('FALTAN', falta.slice(0, 12)); console.log('SOBRAN', sobra.slice(0, 12));
})();
