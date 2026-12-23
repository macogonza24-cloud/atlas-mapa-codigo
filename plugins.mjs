#!/usr/bin/env node
// Prende o apaga plugins de Claude Code con su propio comando oficial. Uso: node plugins.mjs <estado|ahorrar|restaurar>
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const LISTA = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'atlas-plugins-apagados.json');
const claude = (...a) => spawnSync('claude ' + a.join(' '), { encoding: 'utf8', shell: true, windowsHide: true, maxBuffer: 1 << 26 });
const lista = () => JSON.parse(claude('plugin', 'list', '--json').stdout), op = process.argv[2] || 'estado', valido = (id) => /^[\w.-]+@[\w.-]+$/.test(id), nombre = (p) => p.id.split('@')[0];
const guardados = () => { try { return JSON.parse(fs.readFileSync(LISTA, 'utf8')).filter(valido); } catch { return []; } };
// No se apaga lo que controla acciones antes de que ocurran: puede ser una protección. Si no se puede revisar, tampoco.
function protege(p) {
  const d = p.readFromFolder || p.installPath; if (!d || !fs.existsSync(d)) return true;
  const textos = []; for (const f of ['hooks/hooks.json', '.claude-plugin/plugin.json']) { const a = path.join(d, f); if (fs.existsSync(a)) textos.push(fs.readFileSync(a, 'utf8')); }
  return textos.some((t) => /"(PreToolUse|PermissionRequest)"/.test(t));
}
if (op === 'ahorrar') {
  const P = lista().filter((p) => p.enabled !== false && nombre(p) !== 'atlas'), fijos = P.filter(protege), ok = [];
  for (const p of P.filter((x) => !fijos.includes(x) && valido(x.id))) { const r = claude('plugin', 'disable', p.id); if (r.status === 0) ok.push(p.id); else console.log('No se pudo apagar', p.id + ':', (r.stderr || r.stdout).trim().slice(0, 160)); }
  fs.writeFileSync(LISTA, JSON.stringify([...new Set([...guardados(), ...ok])], null, 2)); console.log(`Apagados: ${ok.length}.`); if (fijos.length) console.log('Quedan prendidos porque controlan acciones:', fijos.map(nombre).join(', '));
} else if (op === 'restaurar') {
  const ids = guardados(), mal = ids.filter((id) => claude('plugin', 'enable', id).status !== 0); fs.writeFileSync(LISTA, JSON.stringify(mal, null, 2)); console.log(`Prendidos: ${ids.length - mal.length} de ${ids.length}.`);
}
const L = lista(); console.log('Activos:', L.filter((p) => p.enabled !== false).map(nombre).join(', ') || 'ninguno'); console.log('Apagados:', L.filter((p) => p.enabled === false).length); if (op !== 'estado') console.log('Reiniciar Claude Code para que tome el cambio.');
