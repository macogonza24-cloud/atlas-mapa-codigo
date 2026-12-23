'use strict';
// Pide la ficha y el impacto de TODO lo que hay en un repo: ninguna consulta puede fallar.
const { abrir } = require('../lib/atlas');
(async () => { for (const d of process.argv.slice(2)) { const { G, V } = await abrir(d); let n = 0, max = 0, mal = []; const t = Date.now(), va = (q, f) => { try { const r = f(); n++; if (typeof r !== 'string' || !r) mal.push(q + ' vacío'); if (/undefined|NaN|\[object/.test(r) && !/ver/.test(q)) mal.push(q + ' raro'); max = Math.max(max, r.length); } catch (e) { mal.push(q + ' ' + e.message); } };
  for (const f of G.A) { va('ver ' + f, () => V.ver(f)); G.sims(f).forEach((s, i) => { va('ver ' + f + '#' + s.n, () => V.simbolo(f, i, false)); if (s.p === -1) va('imp ' + f + '#' + s.n, () => V.impacto(f + '#' + s.n)); }); }
  for (const k of G.tablas.keys()) va('tabla', () => V.ver('tabla:' + k)); for (const k of G.mod.keys()) va('modelo', () => V.ver('modelo:' + k)); for (const s of ['resumen', 'rutas', 'tablas', 'huerfanos', 'ciclos', 'rotos']) va(s, () => V.panorama(s));
  console.log(d, n, 'consultas,', ((Date.now() - t) / n).toFixed(1), 'ms c/u, la más larga', Math.round(max / 4), 'tokens, fallas', mal.length, mal.slice(0, 5)); } })();
