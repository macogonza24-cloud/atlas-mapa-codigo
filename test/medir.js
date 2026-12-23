'use strict';
// Cuánto lee Claude con y sin Atlas para las dos preguntas más comunes. Tokens ≈ caracteres / 4.
const { abrir } = require('../lib/atlas'), { git } = require('../lib/indice');
(async () => {
  const a = await abrir(process.argv[2]), { G, V } = a, tk = (s) => Math.round(s.length / 4), med = (x) => x.sort((p, q) => p - q)[x.length >> 1], num = (f) => V.leer(f).map((l, i) => `${i + 1}\t${l}`).join('\n');
  const fs_ = G.A.filter((f) => !['md', 'conf', 'xml', 'sql'].includes(G.R(f).lang) && G.R(f).lin > 150 && !V.esPrueba(f)); let s1 = 0, a1 = 0; for (const f of fs_) { s1 += tk(num(f)); a1 += tk(V.ver(f)); }
  console.log(`Entender un archivo (${fs_.length} de más de 150 líneas): leerlo entero ${Math.round(s1 / fs_.length)} tokens de promedio, ficha ${Math.round(a1 / fs_.length)} → ${(100 - a1 / s1 * 100).toFixed(0)}% menos`);
  const S = G.A.flatMap((f) => fs_.includes(f) || G.R(f).lang === 'ts' ? G.sims(f).map((s, i) => [f, s, i]) : []).filter(([f, s, i]) => s.p === -1 && s.x && /función|clase/.test(s.k) && s.n !== 'default' && !V.esPrueba(f) && G.entrantes(f, i).length), sin = [], con = [];
  for (const [f, s] of S.filter((_, i) => i % Math.max(1, Math.floor(S.length / 60)) === 0)) { const g = git(G.raiz, ['grep', '-nw', s.n, '--', '*.ts', '*.tsx', '*.js', '*.php', '*.py']) || ''; sin.push(tk(g) + tk(V.codigo(f, s.l, s.e))); con.push(tk(V.ver(f + '#' + s.n))); }
  const t = (x) => x.reduce((p, q) => p + q, 0); console.log(`Quién usa una función y qué toca (${sin.length} al azar): grep + leer la función ${Math.round(t(sin) / sin.length)}, ficha ${Math.round(t(con) / con.length)} → ${(100 - t(con) / t(sin) * 100).toFixed(0)}% menos`);
  console.log(`Resumen que se carga al abrir sesión: ${tk(V.panorama()) + 130} tokens`);
})();
