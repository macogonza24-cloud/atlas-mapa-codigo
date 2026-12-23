'use strict';
// PHP y Python con tree-sitter (WebAssembly: no compila nada, anda igual en Windows y Linux).
const path = require('path');
const { nuevo, recorta, doc, sql } = require('./comun');
const V = path.join(__dirname, '..', 'vendor');
let W, listo; const parsers = {};
async function preparar(langs) {
  if (!langs.length) return;
  W = W || require('../vendor/web-tree-sitter.cjs');
  await (listo = listo || W.Parser.init({ locateFile: (f) => path.join(V, f) }));
  for (const g of langs) if (!parsers[g]) {
    const p = new W.Parser(); p.setLanguage(await W.Language.load(path.join(V, `tree-sitter-${g}.wasm`))); parsers[g] = p;
  }
}
const lin = (n) => n.startPosition.row + 1, fin = (n) => n.endPosition.row + 1;
const campo = (n, c) => n.childForFieldName(c);
const hijos = (n) => n.namedChildren;
const quita = (s) => s.replace(/^[a-zA-Z]*("""|'''|"|')/, '').replace(/("""|'''|"|')$/, '');
const comentarioAntes = (n) => {
  let p = n.previousNamedSibling, out = [], fila = n.startPosition.row;
  while (p && p.type === 'comment' && fila - p.endPosition.row <= 1) { out.unshift(p.text); fila = p.startPosition.row; p = p.previousNamedSibling; }
  return doc(out.join('\n'));
};

function python(archivo, txt) {
  const arbol = parsers.python.parse(txt), r = nuevo('py');
  const agrega = (n, k, nodo, f, d, p) => (r.sims.push({ n, k, l: lin(nodo), e: fin(nodo), x: p === -1 && !n.startsWith('_') ? 1 : 0, f, d, p }), r.sims.length - 1);
  const importados = new Set(), topes = new Set();
  const docstring = (cuerpo) => { const e = cuerpo && cuerpo.firstNamedChild; return e && e.type === 'expression_statement' && e.firstNamedChild && e.firstNamedChild.type === 'string' ? doc(quita(e.firstNamedChild.text)) : ''; };
  const cadena = (n) => (n.type === 'string' || n.type === 'concatenated_string') ? (n.type === 'string' ? [n] : hijos(n)).map((s) => hijos(s).map((c) => c.type === 'string_content' ? c.text : c.type === 'interpolation' ? '§' : '').join('')).join('') : null;
  const locales = (fn) => { // parámetros y asignaciones: tapan a los nombres de afuera
    const s = new Set(), ps = campo(fn, 'parameters');
    if (ps) for (const p of hijos(ps)) { const i = p.type === 'identifier' ? p : campo(p, 'name') || p.firstNamedChild; if (i && i.type === 'identifier') s.add(i.text); }
    const w = (n) => { for (const c of hijos(n)) {
      if (c.type === 'function_definition' || c.type === 'class_definition') continue;
      if (c.type === 'assignment' || c.type === 'for_statement' || c.type === 'for_in_clause') { const l = campo(c, 'left'); if (l) for (const i of l.type === 'identifier' ? [l] : /list|tuple/.test(l.type) ? hijos(l) : []) if (i.type === 'identifier') s.add(i.text); }
      w(c); } };
    w(campo(fn, 'body')); return s;
  };
  const w = (n, dentro, clase, loc) => {
    switch (n.type) {
      case 'import_statement': for (const c of hijos(n)) { const m = c.type === 'aliased_import' ? campo(c, 'name').text : c.text, a = c.type === 'aliased_import' ? campo(c, 'alias').text : m.split('.')[0]; importados.add(a); r.imps.push({ de: m, nombres: [['*', a]], l: lin(n), tipo: 'imp', t: 0 }); } return;
      case 'import_from_statement': {
        const m = campo(n, 'module_name'), ns = [];
        for (const c of hijos(n)) { if (c.startIndex === m.startIndex) continue; if (c.type === 'aliased_import') ns.push([campo(c, 'name').text, campo(c, 'alias').text]); else if (c.type === 'dotted_name') ns.push([c.text, c.text]); else if (c.type === 'wildcard_import') ns.push(['*', '*']); }
        for (const x of ns) importados.add(x[1]);
        r.imps.push({ de: m.text, nombres: ns, l: lin(n), tipo: 'imp', t: 0 }); return;
      }
      case 'class_definition': {
        const b = campo(n, 'body'), i = agrega(campo(n, 'name').text, 'clase', n, recorta(txt.slice(n.startIndex, b.startIndex)).replace(/:$/, ''), docstring(b), dentro);
        const sup = campo(n, 'superclasses'); if (sup) w(sup, i, i, loc);
        let nombre = null, hereda = [];
        for (const e of hijos(b)) {
          const a = e.type === 'expression_statement' && e.firstNamedChild; if (!a || a.type !== 'assignment') continue;
          const izq = campo(a, 'left').text, der = campo(a, 'right'); if (!der) continue;
          if (izq === '_name') nombre = [cadena(der), lin(e)];
          if (izq === '_inherit') hereda = (der.type === 'list' || der.type === 'tuple' ? hijos(der) : [der]).map((x) => [cadena(x), lin(e)]).filter((x) => x[0]);
          if (izq === '_inherits' && der.type === 'dictionary') for (const q of hijos(der)) r.mods.push([cadena(campo(q, 'key')), 'ref', i, lin(q)]);
          if (/^fields\.\w+$/.test((campo(der, 'function') || {}).text || '')) {
            const j = agrega(izq, 'campo', e, recorta(izq + ' = ' + campo(der, 'function').text), '', i);
            for (const g of hijos(campo(der, 'arguments'))) if (g.type === 'keyword_argument' && /^(compute|inverse|search|default|domain)$/.test(campo(g, 'name').text)) { const v = cadena(campo(g, 'value')); if (v && /^_?\w+$/.test(v)) r.refs.push([j, v, 0, lin(g), 'mie']); }
          }
        }
        if (nombre && nombre[0]) r.mods.push([nombre[0], hereda.some((h) => h[0] === nombre[0]) ? 'ext' : 'def', i, nombre[1]]);
        for (const [h, l] of hereda) if (!nombre || h !== nombre[0]) r.mods.push([h, nombre ? 'ref' : 'ext', i, l]);
        for (const c of hijos(b)) w(c, i, i, loc); return;
      }
      case 'function_definition': {
        const b = campo(n, 'body'), nom = campo(n, 'name').text;
        const i = agrega(nom, clase >= 0 && dentro === clase ? 'método' : 'función', n, recorta(txt.slice(n.startIndex, b.startIndex)).replace(/:$/, ''), docstring(b) || comentarioAntes(n), dentro);
        const l2 = new Set([...(loc || []), ...locales(n)]);
        for (const c of hijos(n)) if (c.type !== 'identifier' || c.startIndex !== campo(n, 'name').startIndex) w(c, i, clase, l2); return;
      }
      case 'string': case 'concatenated_string': {
        const s = cadena(n); if (s) for (const [t, m, l] of sql(s, lin(n))) r.tablas.push([t, m, dentro, l]);
        for (const c of n.descendantsOfType('interpolation')) for (const h of hijos(c)) w(h, dentro, clase, loc); return;
      }
      case 'keyword_argument': w(campo(n, 'value'), dentro, clase, loc); return;
      case 'subscript': {
        const v = campo(n, 'value'), s = campo(n, 'subscript');
        if (/(^|\.)env$/.test(v.text) && s) { const m = cadena(s); if (m) { r.mods.push([m, 'ref', dentro, lin(n)]); return; } } break;
      }
      case 'attribute': {
        const o = campo(n, 'object'), a = campo(n, 'attribute').text, llamada = n.parent.type === 'call' && campo(n.parent, 'function').startIndex === n.startIndex && campo(n.parent, 'function').endIndex === n.endIndex;
        if (o.type === 'identifier' && (o.text === 'self' || o.text === 'cls')) r.refs.push([dentro, a, 0, lin(n), 'mie']);
        else if (o.type === 'identifier' && !(loc && loc.has(o.text)) && (importados.has(o.text) || topes.has(o.text))) r.refs.push([dentro, o.text, a, lin(n), importados.has(o.text) ? 'imp' : 'top']);
        else { if (llamada) r.refs.push([dentro, a, 0, lin(n), 'heur']); w(o, dentro, clase, loc); } return;
      }
      case 'identifier': if (!(loc && loc.has(n.text))) r.refs.push([dentro, n.text, 0, lin(n), importados.has(n.text) ? 'imp' : 'top']); return;
      case 'expression_statement': {
        const a = n.firstNamedChild;
        if (dentro === -1 && a && a.type === 'assignment' && campo(a, 'left').type === 'identifier') { const i = agrega(campo(a, 'left').text, 'const', n, campo(a, 'left').text, comentarioAntes(n), -1); if (campo(a, 'right')) w(campo(a, 'right'), i, clase, loc); return; }
        break;
      }
    }
    for (const c of hijos(n)) w(c, dentro, clase, loc);
  };
  for (const c of hijos(arbol.rootNode)) { const d = c.type === 'decorated_definition' ? campo(c, 'definition') : c; if (/^(class|function)_definition$/.test(d.type)) topes.add(campo(d, 'name').text); else if (c.type === 'expression_statement' && c.firstNamedChild && c.firstNamedChild.type === 'assignment') topes.add(campo(c.firstNamedChild, 'left').text); }
  w(arbol.rootNode, -1, -1, null);
  r.refs = r.refs.filter((x) => x[4] !== 'top' || topes.has(x[1]));
  arbol.delete(); return r;
}

function php(archivo, txt) {
  const arbol = parsers.php.parse(txt), r = nuevo('php');
  const agrega = (n, k, nodo, f, p) => (r.sims.push({ n, k, l: lin(nodo), e: fin(nodo), x: p === -1 ? 1 : 0, f, d: comentarioAntes(nodo), p }), r.sims.length - 1);
  const corto = (s) => s.replace(/^\\/, '').split('\\').pop();
  const cadena = (n) => n.type === 'string' || n.type === 'encapsed_string' || n.type === 'heredoc' || n.type === 'nowdoc'
    ? (n.type === 'heredoc' || n.type === 'nowdoc' ? (campo(n, 'value') ? partes(campo(n, 'value')) : n.text) : partes(n))
    : n.type === 'binary_expression' && n.text.includes('.') && campo(n, 'operator') && campo(n, 'operator').text === '.' ? (cadena(campo(n, 'left')) ?? '§') + (cadena(campo(n, 'right')) ?? '§') : null;
  const partes = (n) => hijos(n).map((c) => /string_content|escape_sequence|nowdoc_string|string_value/.test(c.type) ? c.text : '§').join('') || (hijos(n).length ? '' : quita(n.text));
  const ref = (d, n, m, nodo, c) => r.refs.push([d, n, m || 0, lin(nodo), c]);
  const w = (n, dentro, clase) => {
    switch (n.type) {
      case 'function_definition': case 'method_declaration': {
        const b = campo(n, 'body'), i = agrega(campo(n, 'name').text, n.type[0] === 'm' ? 'método' : 'función', n, recorta(txt === undefined ? '' : n.text.slice(0, b ? b.startIndex - n.startIndex : undefined)), dentro);
        const ps = campo(n, 'parameters'); if (ps) w(ps, i, clase); if (campo(n, 'return_type')) w(campo(n, 'return_type'), i, clase); if (b) w(b, i, clase); return;
      }
      case 'class_declaration': case 'interface_declaration': case 'trait_declaration': case 'enum_declaration': {
        const b = campo(n, 'body'), i = agrega(campo(n, 'name').text, n.type[0] === 'c' ? 'clase' : n.type.split('_')[0], n, recorta(n.text.slice(0, b.startIndex - n.startIndex)), dentro);
        for (const c of hijos(n)) if (/base_clause|interface_clause/.test(c.type)) for (const x of hijos(c)) ref(i, corto(x.text), 0, x, 'lib');
        for (const c of hijos(b)) w(c, i, i); return;
      }
      case 'const_declaration': for (const c of hijos(n)) if (c.type === 'const_element') { const i = agrega(c.firstNamedChild.text, 'const', n, 'const ' + c.firstNamedChild.text, dentro); if (hijos(c)[1]) w(hijos(c)[1], i, clase); } return;
      case 'function_call_expression': {
        const f = campo(n, 'function'), a = campo(n, 'arguments');
        if (/name$/.test(f.type) && f.type !== 'variable_name') {
          const nom = corto(f.text); ref(dentro, nom, 0, n, 'lib');
          if (nom === 'define' && a.firstNamedChild) { const c = cadena(a.firstNamedChild.firstNamedChild || a.firstNamedChild); if (c && /^\w+$/.test(c)) agrega(c, 'const', n, 'define ' + c, -1); }
        } else w(f, dentro, clase);
        w(a, dentro, clase); return;
      }
      case 'object_creation_expression': { const c = n.firstNamedChild; if (c && /name$/.test(c.type) && c.type !== 'variable_name') ref(dentro, corto(c.text), 0, n, 'lib'); break; }
      case 'scoped_call_expression': case 'class_constant_access_expression': {
        const s = campo(n, 'scope') || n.firstNamedChild, m = campo(n, 'name') || hijos(n)[1];
        if (/^(self|static|parent)$/.test(s.text)) ref(dentro, m.text, 0, n, 'mie'); else if (/name$/.test(s.type) && s.type !== 'variable_name') ref(dentro, corto(s.text), m ? m.text : 0, n, 'lib');
        if (campo(n, 'arguments')) w(campo(n, 'arguments'), dentro, clase); return;
      }
      case 'member_call_expression': case 'nullsafe_member_call_expression': {
        const o = campo(n, 'object'), m = campo(n, 'name'); if (m.type === 'name') ref(dentro, m.text, 0, n, o.text === '$this' ? 'mie' : 'heur');
        w(o, dentro, clase); w(campo(n, 'arguments'), dentro, clase); return;
      }
      case 'require_once_expression': case 'require_expression': case 'include_expression': case 'include_once_expression': {
        const t = cadena(n.firstNamedChild) || cadena(n.firstNamedChild.firstNamedChild || n.firstNamedChild); const s = t && t.split('§').pop();
        if (s && /\.\w+$/.test(s)) r.imps.push({ de: './' + s.replace(/^\.?\//, ''), nombres: [], l: lin(n), tipo: 'req', t: 0, blando: t.includes('§§') ? 1 : 0 }); return;
      }
      case 'named_type': ref(dentro, corto(n.text), 0, n, 'lib'); return;
      case 'name': if (!/^(true|false|null|__\w+__)$/i.test(n.text)) ref(dentro, n.text, 0, n, 'lib'); return;
      case 'comment': case 'text': case 'namespace_use_declaration': case 'namespace_name': return;
      case 'binary_expression': case 'string': case 'encapsed_string': case 'heredoc': case 'nowdoc': {
        const s = cadena(n); if (s == null) break;
        for (const [t, m, l] of sql(s, lin(n))) r.tablas.push([t, m, dentro, l]);
        // 'fn' => 'ingresos_listar': PHP llama funciones por nombre.
        if (/^[a-z_]\w{3,}$/i.test(s)) ref(dentro, s, 0, n, 'str');
        const sub = (x) => { for (const c of hijos(x)) if (cadena(c) != null) { if (/^[a-z_]\w{3,}$/i.test(cadena(c))) ref(dentro, cadena(c), 0, c, 'str'); sub(c); } else w(c, dentro, clase); };
        sub(n); return;
      }
    }
    for (const c of hijos(n)) w(c, dentro, clase);
  };
  w(arbol.rootNode, -1, -1); arbol.delete(); return r;
}

// SQL suelto: las tablas y rutinas que se crean pasan a ser símbolos.
function sqlArchivo(archivo, txt) {
  const r = nuevo('sql'), L = (i) => txt.slice(0, i).split('\n').length;
  for (const m of txt.matchAll(/\bcreate\s+(?:or\s+replace\s+)?(?:definer\s*=\s*\S+\s+)?(table|view|procedure|function|trigger)\s+(?:if\s+not\s+exists\s+)?([`"\w.]+)/gi)) {
    const n = m[2].replace(/[`"]/g, '').split('.').pop(), f = txt.indexOf(';', m.index);
    r.sims.push({ n, k: m[1].toLowerCase() === 'table' ? 'tabla' : m[1].toLowerCase(), l: L(m.index), e: L(f < 0 ? txt.length : f), x: 1, f: recorta(m[0]), d: '', p: -1 });
  }
  let i = 0;
  for (const s of txt.split(';')) { const b = L(i); for (const [t, m, l] of sql(s, b)) r.tablas.push([t, m, r.sims.findIndex((x) => x.l <= l && l <= x.e), l]); i += s.length + 1; }
  return r;
}

// XML de Odoo: vistas, acciones y reglas, con el modelo y los métodos que llaman.
function xml(archivo, txt) {
  const r = nuevo('xml'), corte = []; let p = 0, l = 1;
  const L = (i) => { if (i < p) { p = 0; l = 1; } for (; p < i; p++) if (txt.charCodeAt(p) === 10) l++; return l; };
  for (const m of txt.matchAll(/<(record|template|menuitem)\b([^>]*)>/g)) {
    const id = (m[2].match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
    const mod = (m[2].match(/\bmodel="([^"]+)"/) || [])[1], cierre = m[2].endsWith('/') ? m.index : txt.indexOf(`</${m[1]}>`, m.index);
    const a = L(m.index), f = L(cierre < 0 ? m.index : cierre);
    r.sims.push({ n: id, k: 'xml', l: a, e: f, x: 1, f: recorta(`<${m[1]} id="${id}"${mod ? ` model="${mod}"` : ''}>`), d: '', p: -1 }); corte.push([m.index, cierre]);
  }
  const de = (i) => corte.findIndex((c) => c[0] <= i && i <= c[1]);
  for (const m of txt.matchAll(/<field\s+name="(?:model|res_model|binding_model_id)"[^>]*>([\w.]+)<|<button\b[^>]*>|<field\s+name="inherit_id"[^>]*ref="([^"]+)"|\baction="([\w.]+)"/g)) {
    const s = de(m.index), n = L(m.index);
    if (m[1] && m[1].includes('.')) r.mods.push([m[1], 'ref', s, n]);
    else if (m[2] || m[3]) r.refs.push([s, (m[2] || m[3]).split('.').pop(), 0, n, 'xml']);
    else if (/type="object"/.test(m[0])) { const b = m[0].match(/\bname="(\w+)"/); if (b) r.refs.push([s, b[1], 0, n, 'heur']); }
  }
  return r;
}
module.exports = { preparar, python, php, sqlArchivo, xml };
