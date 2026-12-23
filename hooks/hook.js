#!/usr/bin/env node
'use strict';
// SessionStart: indexa y deja un resumen corto. PostToolUse: habla SOLO si el cambio rompió un import.
const fs = require('fs'), path = require('path'); const { abrir } = require('../lib/atlas'), { raizDe } = require('../lib/indice');
let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => (s += d));
process.stdin.on('end', async () => {
  try {
    const e = JSON.parse(s || '{}'), t = e.tool_input || {}, donde = t.file_path || t.notebook_path || e.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd(); const inicio = e.hook_event_name === 'SessionStart', hab = inicio ? require('../lib/habilidades').resumen() : '';
    const di = (x) => x && process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: e.hook_event_name, additionalContext: x } }));
    if (e.hook_event_name === 'UserPromptSubmit') return di(require('../lib/habilidades').sugerir(e.prompt));
    if (!raizDe(donde)) return di(hab);
    const a = await abrir(donde), av = path.join(a.I.dirs.propia, 'avisos.json'), G = a.G; if (!G.A.length) return di(hab);
    const k = (r) => `${r.f}|${r.de}|${r.n}`, ahora = G.rotos.map(k); let antes = null; try { antes = new Set(JSON.parse(fs.readFileSync(av, 'utf8'))); } catch {}
    if (inicio || !antes || ahora.length !== antes.size || ahora.some((x) => !antes.has(x))) try { fs.mkdirSync(path.dirname(av), { recursive: true }); fs.writeFileSync(av, JSON.stringify(ahora)); } catch {}
    let txt = '';
    if (inicio) txt = `Atlas, mapa del código de ${G.raiz} (siempre al día):\n${a.V.panorama()}\nEn este equipo el código se ubica y se entiende con Atlas (buscar, ver, impacto) antes que con grep o leyendo archivos enteros. Ya está instalado y al día: no hace falta verificarlo ni reindexar. Es lo mismo por herramienta MCP o por terminal: node "${path.join(__dirname, '..', 'cli.js').replace(/\\/g, '/')}" ver <archivo|símbolo|tabla:x>`;
    else if (antes) { const n = G.rotos.filter((r) => !antes.has(k(r))); if (n.length) txt = 'Atlas: después de este cambio hay imports rotos:\n' + n.slice(0, 10).map((x) => `${x.f}:${x.l} ${x.n ? `importa «${x.n}», que ${x.de} no exporta` : `importa «${x.de}», que no existe`}`).join('\n') + (n.length > 10 ? `\n… +${n.length - 10}` : ''); }
    di([txt, hab].filter(Boolean).join('\n'));
  } catch { /* un mapa nunca debe frenar el trabajo */ }
});
