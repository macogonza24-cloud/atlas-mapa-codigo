#!/usr/bin/env node
'use strict';
// Servidor MCP por stdio, sin dependencias.
const { abrir, ubicarRepo, repos, HERRAMIENTAS } = require('./lib/atlas'), { raizDe } = require('./lib/indice');
const BASE = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const manda = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
const INSTR = 'Mapa del código del repo, siempre actualizado (se pone al día solo en cada consulta). Para ubicar código usar buscar; para entender un archivo o función, ver; antes de cambiar algo compartido y antes de cerrar una tarea, impacto. Los números son líneas reales: leer después solo ese rango. En un chat sin carpeta de proyecto, un worktree u otro repo, pasar «repo» (nombre de la carpeta o ruta completa). Si el código está en la PC del usuario, usarlo por defecto sin que lo pida. Para ver qué proyectos hay, llamar a panorama sin «repo».';
const tipos = { limite: 'number', codigo: 'boolean' };
const lista = Object.entries(HERRAMIENTAS).map(([name, h]) => ({ name, description: h.d, annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { ...Object.fromEntries(Object.entries(h.p).map(([k, d]) => [k, { type: tipos[k] || 'string', description: d }])), ...(h.libre ? {} : { repo: { type: 'string', description: 'Nombre de la carpeta o ruta del repo o worktree, si no es el de la sesión' } }) }, required: h.r } }));
let cola = Promise.resolve();
async function atiende(m) {
  if (m.id === undefined) return;
  if (m.method === 'initialize') return manda({ id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'atlas', version: require('./package.json').version }, instructions: INSTR } });
  if (m.method === 'ping') return manda({ id: m.id, result: {} });
  if (m.method === 'tools/list') return manda({ id: m.id, result: { tools: lista } });
  if (m.method === 'tools/call') {
    const { name, arguments: a = {} } = m.params || {}, h = Object.prototype.hasOwnProperty.call(HERRAMIENTAS, name) && HERRAMIENTAS[name]; if (!h) return manda({ id: m.id, error: { code: -32602, message: 'Herramienta desconocida' } });
    try { if (h.libre) return manda({ id: m.id, result: { content: [{ type: 'text', text: h.f(null, a) }] } }); if (name === 'panorama' && !a.repo && !raizDe(BASE)) { const L = [...new Map(repos().filter((r) => r.g).map((r) => [r.d, `${r.n} — ${r.d}`])).values()]; return manda({ id: m.id, result: { content: [{ type: 'text', text: L.length ? `Proyectos encontrados (${L.length}):\n${L.slice(0, 60).join('\n')}${L.length > 60 ? `\n… +${L.length - 60}` : ''}\nPara ver uno: panorama con «repo».` : 'No encontré proyectos en las carpetas habituales. Pedirle al usuario la ruta completa de la carpeta y pasarla en «repo».' }] } }); }
      const x = await abrir(ubicarRepo(a.repo && String(a.repo), BASE)); manda({ id: m.id, result: { content: [{ type: 'text', text: h.f(x.V, a) }] } }); } catch (e) { manda({ id: m.id, result: { isError: true, content: [{ type: 'text', text: 'Atlas: ' + (e && e.message) }] } }); }
    return;
  }
  manda({ id: m.id, error: { code: -32601, message: 'Método no soportado' } });
}
let buf = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { continue; } cola = cola.then(() => atiende(m)).catch(() => {}); } });
process.stdin.on('end', () => cola.then(() => process.exit(0)));
