'use strict';
// Piezas compartidas por los extractores. Cada extractor recibe el texto de UN archivo y
// devuelve un registro que depende solo de ese contenido: por eso se puede guardar y reusar.

/**
 * Registro de un archivo:
 *  sims:   [{n nombre, k tipo, l línea, e línea final, x exportado, f firma, d doc, p índice del padre}]
 *  imps:   [{de, nombres:[[importado, local]], l, tipo:'imp'|'re'|'req', t soloTipos}]
 *  refs:   [[índice del símbolo que contiene, nombre, miembro|0, línea, clase]]
 *          clase: 'top' símbolo del archivo · 'imp' importado · 'lib' libre/global · 'mie' miembro de clase propia ·
 *                 'heur' método sobre un objeto de tipo desconocido · 'str' nombre dentro de un string (PHP)
 *  exps:   [[nombre exportado, nombre local]]
 *  tablas: [[tabla, 'L'|'E', símbolo, línea]]
 *  rutas:  [[texto, símbolo, línea, 'nav'|'http'|'txt']]
 *  sirve:  [[MÉTODO, ruta, símbolo, línea]]
 *  mods:   [[modelo Odoo, 'def'|'ext'|'ref', símbolo, línea]]
 */
const nuevo = (lang) => ({ lang, sims: [], imps: [], refs: [], exps: [], tablas: [], rutas: [], sirve: [], mods: [] });

const recorta = (s, n = 160) => {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

// Primera frase de un comentario, sin asteriscos ni separadores decorativos.
function doc(txt) {
  if (!txt) return '';
  const l = txt.split('\n').map((x) => x.replace(/^\s*(\/\*\*?|\*\/|\*|\/\/+|#+|"""|''')\s?/, '').replace(/(\*\/|"""|''')\s*$/, '').trim())
    .filter((x) => x && !/^[-=─━*_#\s]+$/.test(x) && !/^@/.test(x));
  if (!l.length) return '';
  const j = l.slice(0, 3).join(' ');
  const m = j.match(/^.{15,}?\.(?=\s|$)/);
  return recorta(m ? m[0] : j, 140);
}

const NO_TABLA = new Set(['select', 'set', 'where', 'values', 'dual', 'lateral', 'unnest', 'if', 'not', 'exists', 'only', 'table', 'as', 'on', 'the', 'information_schema']);
// Tablas de un texto SQL. Lo interpolado llega como §.
function sql(txt, base = 0) {
  if (txt.length < 12) return [];
  const es = /\bselect\b[\s\S]+?\bfrom\b/i.test(txt) || /\binsert\s+(ignore\s+)?into\b/i.test(txt) || /\bupdate\s+\S+(\s+\w+)?\s+set\b/i.test(txt) ||
    /\bdelete\s+from\b/i.test(txt) || /\b(JOIN)\s+\S+[\s\S]*?\bON\b/.test(txt) || /\bcreate\s+(table|view|or\s+replace\s+view)\b/i.test(txt) || /\balter\s+table\b/i.test(txt);
  if (!es) return [];
  // Los comentarios se vacían sin perder los saltos de línea.
  txt = txt.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const ctes = new Set();
  for (const m of txt.matchAll(/(?:\bwith\s+(?:recursive\s+)?|,\s*)([a-z_]\w*)\s*(?:\([^()]*\)\s*)?as\s*(?:not\s+)?(?:materialized\s*)?\(/gi)) ctes.add(m[1].toLowerCase());
  const out = [], vistos = new Set();
  const re = /\b(from|join|insert\s+(?:ignore\s+)?into|replace\s+into|update|delete\s+from|alter\s+table|truncate\s+(?:table\s+)?|create\s+table(?:\s+if\s+not\s+exists)?|create\s+(?:or\s+replace\s+)?view|references)\s+([`"\[\]\w§$.\-]+)(\s*\()?((?:\s+(?:as\s+)?\w+)?\s*,\s*[`"\w§.]+(?=\s|$))?/gi;
  for (const m of txt.matchAll(re)) {
    const op = m[1].toLowerCase().replace(/\s+/g, ' ');
    if (m[3] && /^(from|join|update)$/.test(op)) continue; // función, no tabla
    if (op === 'from' && /\b(extract|trim|substring|year|month|day|leading|trailing|both)\s*(\(|\s)[^()]*$/i.test(txt.slice(Math.max(0, m.index - 40), m.index)) && !/\bselect\b[^()]*$/i.test(txt.slice(Math.max(0, m.index - 40), m.index))) continue;
    for (const crudo of [m[2], m[4] && op === 'from' ? m[4].split(',')[1] : null]) {
      if (!crudo) continue;
      if (/information_schema/i.test(crudo)) continue;
      const t = crudo.trim().replace(/[`"\[\]]/g, '').replace(/^\.+|\.+$/g, '').split('.').pop();
      if (!t || t.includes('§') || !/^[a-z_][\w$-]*$/i.test(t) || t.length < 3 || ctes.has(t.toLowerCase()) || NO_TABLA.has(t.toLowerCase())) continue;
      const modo = /^(from|join|references)$/.test(op) ? 'L' : 'E';
      const l = base + (txt.slice(0, m.index).match(/\n/g) || []).length;
      if (vistos.has(t + modo)) continue;
      vistos.add(t + modo);
      out.push([t, modo, l]);
    }
  }
  return out;
}

const lineas = (txt) => txt.split('\n').length;
module.exports = { nuevo, recorta, doc, sql, lineas };
