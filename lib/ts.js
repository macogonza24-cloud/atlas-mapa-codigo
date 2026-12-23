'use strict';
// JS/TS/JSX/TSX con el parser oficial de TypeScript (solo sintaxis + alcances, sin tipos).
const path = require('path');
const { nuevo, recorta, doc, sql } = require('./comun');
let ts;
const cargar = () => ts || (ts = require('../vendor/typescript.js'));

const METODOS = new Set(['get', 'post', 'put', 'patch', 'delete', 'all']);
const NAVEGA = new Set(['push', 'replace', 'navigate', 'dismissTo', 'prefetch', 'redirect']);
const PIDE = /^(fetch|\w*[fF]etch\w*|axios|request|pedir|llamar|api\w*|\w*Api)$/;

function extraer(archivo, txt) {
  cargar();
  const ext = path.extname(archivo).toLowerCase();
  const kind = { '.tsx': ts.ScriptKind.TSX, '.jsx': ts.ScriptKind.JSX, '.ts': ts.ScriptKind.TS, '.mts': ts.ScriptKind.TS, '.cts': ts.ScriptKind.TS }[ext] || ts.ScriptKind.JSX;
  const sf = ts.createSourceFile(archivo, txt, ts.ScriptTarget.Latest, true, kind);
  ts.bindSourceFile(sf, { target: ts.ScriptTarget.Latest, allowJs: true });
  const r = nuevo('ts'), K = ts.SyntaxKind;
  const lin = (p) => sf.getLineAndCharacterOfPosition(p).line + 1;
  const ini = (n) => lin(n.getStart(sf));
  const importados = new Set();
  r.mod = !!sf.externalModuleIndicator;

  const docDe = (n) => {
    const rs = ts.getLeadingCommentRanges(txt, n.pos);
    if (!rs || !rs.length) return '';
    let i = rs.length - 1;
    while (i > 0 && !txt.slice(rs[i - 1].end, rs[i].pos).match(/\n\s*\n/)) i--;
    return doc(rs.slice(i).map((c) => txt.slice(c.pos, c.end)).join('\n'));
  };
  const firma = (n, hasta) => recorta(txt.slice(n.getStart(sf), hasta));
  const finFirma = (n) => (n.body ? n.body.getStart(sf) : n.end);
  const mods = (n) => ts.getCombinedModifierFlags(n);
  const agrega = (n, k, nodo, x, f, d, p) => {
    r.sims.push({ n, k, l: ini(nodo), e: lin(nodo.end), x: x ? 1 : 0, f, d, p });
    return r.sims.length - 1;
  };
  const esFn = (e) => e && (e.kind === K.ArrowFunction || e.kind === K.FunctionExpression);
  // Desenvuelve memo(...), forwardRef(...), useCallback(...), "as const", etc.
  const pelar = (e) => {
    for (let i = 0; e && i < 5; i++) {
      if (e.kind === K.AsExpression || e.kind === K.SatisfiesExpression || e.kind === K.ParenthesizedExpression) e = e.expression;
      else if (e.kind === K.CallExpression && e.arguments.length && esFn(e.arguments[0]) && /(memo|forwardRef|useCallback|create|cache|debounce)$/.test(e.expression.getText(sf))) e = e.arguments[0];
      else break;
    }
    return e;
  };
  const texto = (n) => {
    if (n.kind === K.StringLiteral || n.kind === K.NoSubstitutionTemplateLiteral) return n.text;
    if (n.kind === K.TemplateExpression) return n.head.text + n.templateSpans.map((s) => '§' + s.literal.text).join('');
    if (n.kind === K.BinaryExpression && n.operatorToken.kind === K.PlusToken) {
      const a = texto(n.left), b = texto(n.right);
      return a == null && b == null ? null : (a ?? '§') + (b ?? '§');
    }
    return null;
  };

  // ¿A qué apunta este nombre? Sube por los alcances hasta encontrar quién lo declara.
  const origen = (id) => {
    for (let p = id.parent; p; p = p.parent) {
      if (p.locals && p.locals.has(id.escapedText)) return p === sf ? 'top' : 'loc';
      if ((p.kind === K.ClassExpression || p.kind === K.FunctionExpression) && p.name && p.name.escapedText === id.escapedText) return 'loc';
    }
    return 'lib';
  };

  const exportaciones = (st, nombre) => {
    const m = mods(st);
    if (m & ts.ModifierFlags.Export) r.exps.push([m & ts.ModifierFlags.Default ? 'default' : nombre, nombre]);
    return !!(m & ts.ModifierFlags.Export);
  };

  const esArriba = (n) => n.kind === K.VariableDeclaration && n.parent.parent && n.parent.parent.parent === sf;
  function declara(n, dentro) {
    // Devuelve el índice del símbolo si este nodo declara uno que vale la pena mapear.
    const top = n.parent === sf, padre = dentro < 0 && !(top || esArriba(n)) ? -2 : dentro; // -2: suelto dentro de un bloque
    if (n.kind === K.FunctionDeclaration) {
      if (!n.body && !(mods(n) & ts.ModifierFlags.Ambient)) return -1; // firma de sobrecarga: vale la implementación
      const nom = n.name ? n.name.text : 'default';
      if (!top && lin(n.end) - ini(n) < 2) return -1;
      const x = top && exportaciones(n, nom);
      return agrega(nom, 'función', n, x, firma(n, finFirma(n)), docDe(n), padre);
    }
    if (top && n.kind === K.ModuleDeclaration && n.name.kind === K.Identifier) {
      const x = exportaciones(n, n.name.text); return agrega(n.name.text, 'namespace', n, x, 'namespace ' + n.name.text, docDe(n), padre);
    }
    if (n.kind === K.ClassDeclaration) {
      const nom = n.name ? n.name.text : 'default';
      const x = top && exportaciones(n, nom);
      return agrega(nom, 'clase', n, x, firma(n, n.members.length ? n.members.pos : n.end).replace(/\s*\{$/, ''), docDe(n), padre);
    }
    if (top && (n.kind === K.InterfaceDeclaration || n.kind === K.TypeAliasDeclaration || n.kind === K.EnumDeclaration)) {
      const x = exportaciones(n, n.name.text);
      return agrega(n.name.text, n.kind === K.InterfaceDeclaration ? 'interfaz' : n.kind === K.EnumDeclaration ? 'enum' : 'tipo', n, x, firma(n, n.end), docDe(n), padre);
    }
    if ((n.kind === K.MethodDeclaration || n.kind === K.Constructor || n.kind === K.GetAccessor || n.kind === K.SetAccessor) && ts.isClassLike(n.parent))
      return agrega(n.name ? n.name.getText(sf) : 'constructor', 'método', n, 0, firma(n, finFirma(n)), docDe(n), padre);
    if (n.kind === K.PropertyDeclaration && esFn(n.initializer))
      return agrega(n.name.getText(sf), 'método', n, 0, firma(n, finFirma(n.initializer)), docDe(n), padre);
    if (n.kind === K.VariableDeclaration && n.name.kind === K.Identifier) {
      const st = n.parent.parent, arriba = st && st.kind === K.VariableStatement && st.parent === sf;
      const v = pelar(n.initializer);
      if (!arriba) {
        if (!esFn(v) || lin(n.end) - ini(n) < 2) return -1;
        return agrega(n.name.text, 'función', n, 0, firma(n, finFirma(v)), docDe(st), padre);
      }
      const x = exportaciones(st, n.name.text);
      // El valor de una constante no se guarda nunca: podría ser un secreto.
      if (esFn(v)) return agrega(n.name.text, 'función', n, x, firma(n, finFirma(v)), docDe(st), padre);
      const f = 'const ' + n.name.text + (n.type ? ': ' + recorta(n.type.getText(sf), 100) : v && v.kind === K.ObjectLiteralExpression ? ' = {…}' : '');
      return agrega(n.name.text, 'const', n, x, f, docDe(st), padre);
    }
    // const { a, b } = crear(): cada nombre es un símbolo propio
    if (n.kind === K.VariableDeclaration && n.name.kind !== K.Identifier && esArriba(n)) {
      const st = n.parent.parent, junta = (b) => { for (const e of b.elements) if (e.name) { if (e.name.kind !== K.Identifier) junta(e.name); else { const x = exportaciones(st, e.name.text); r.sims.push({ n: e.name.text, k: 'const', l: ini(e), e: lin(e.end), x: x ? 1 : 0, f: 'const ' + e.name.text + (n.initializer ? ' (de ' + recorta(n.initializer.kind === K.CallExpression ? n.initializer.expression.getText(sf) + '()' : n.initializer.kind === K.Identifier ? n.initializer.text : 'objeto', 60) + ')' : ''), d: docDe(st), p: -1 }); } } };
      junta(n.name); return -1;
    }
    // Funciones dentro de un objeto de primer nivel: api = { listar() {}, crear: async () => {} }
    if ((n.kind === K.MethodDeclaration || (n.kind === K.PropertyAssignment && esFn(pelar(n.initializer)))) && n.parent.kind === K.ObjectLiteralExpression &&
      padre >= 0 && r.sims[padre].k === 'const' && n.name)
      return agrega(n.name.getText(sf), 'método', n, 0, firma(n, finFirma(n.kind === K.MethodDeclaration ? n : pelar(n.initializer))), docDe(n), padre);
    return -1;
  }

  const ref = (dentro, nom, mie, nodo, c) => r.refs.push([dentro, nom, mie || 0, ini(nodo), c]);
  const importa = (spec, nombres, nodo, tipo, t) => {
    r.imps.push({ de: spec, nombres, l: ini(nodo), tipo, t: t ? 1 : 0 });
    if (tipo !== 're') for (const [, loc] of nombres) importados.add(loc);
  };

  function visita(n, dentro) {
    if (n.kind === K.ImportDeclaration) {
      if (n.moduleSpecifier.kind !== K.StringLiteral) return;
      const c = n.importClause, ns = [];
      if (c) {
        if (c.name) ns.push(['default', c.name.text]);
        if (c.namedBindings) {
          if (c.namedBindings.kind === K.NamespaceImport) ns.push(['*', c.namedBindings.name.text]);
          else for (const e of c.namedBindings.elements) ns.push([(e.propertyName || e.name).text, e.name.text]);
        }
      }
      return importa(n.moduleSpecifier.text, ns, n, 'imp', c && c.isTypeOnly);
    }
    if (n.kind === K.ExportDeclaration) {
      if (n.moduleSpecifier) {
        const ns = !n.exportClause ? [['*', '*']] : n.exportClause.kind === K.NamespaceExport ? [['*', n.exportClause.name.text]] : n.exportClause.elements.map((e) => [(e.propertyName || e.name).text, e.name.text]);
        importa(n.moduleSpecifier.text, ns, n, 're', n.isTypeOnly);
      } else for (const e of n.exportClause.elements) {
        const loc = (e.propertyName || e.name).text;
        r.exps.push([e.name.text, loc]);
        if (importados.has(loc)) ref(-1, loc, 0, e, 'imp');
      }
      return;
    }
    if (n.kind === K.ExportAssignment) {
      if (n.expression.kind === K.Identifier) { r.exps.push(['default', n.expression.text]); return; }
      else {
        const e = pelar(n.expression);
        const i = agrega('default', esFn(e) ? 'función' : 'const', n, 1, esFn(e) ? firma(n, finFirma(e)) : 'export default …', docDe(n), -1);
        r.exps.push(['default', 'default']);
        return ts.forEachChild(n, (h) => visita(h, i));
      }
    }
    if (n.kind === K.CallExpression) {
      const f = n.expression, a0 = n.arguments[0];
      if (a0 && a0.kind === K.StringLiteral && (f.kind === K.ImportKeyword || (f.kind === K.Identifier && f.text === 'require'))) {
        const ns = [], v = n.parent.kind === K.AwaitExpression ? n.parent.parent : n.parent;
        if (v && v.kind === K.VariableDeclaration && (v.initializer === n || v.initializer === n.parent)) {
          if (v.name.kind === K.Identifier) ns.push(['*', v.name.text]);
          else if (v.name.kind === K.ObjectBindingPattern) for (const e of v.name.elements) if (e.name.kind === K.Identifier) ns.push([(e.propertyName || e.name).getText(sf), e.name.text]);
        } else if (n.parent.kind === K.PropertyAccessExpression) ns.push([n.parent.name.text, '']);
        // Un require/import() dentro de una función liga nombres locales; se cuentan como uso del módulo.
        r.imps.push({ de: a0.text, nombres: ns, l: ini(n), tipo: 'req', t: 0, s: dentro });
        if (v && v.parent && v.parent.parent && v.parent.parent.parent === sf) for (const [, l] of ns) if (l) importados.add(l);
        return;
      }
      if (f.kind === K.PropertyAccessExpression && a0) {
        const t = texto(a0), m = f.name.text;
        if (t && METODOS.has(m) && t.startsWith('/') && n.arguments.length > 1 && [...n.arguments].slice(1).some((x) => esFn(x) || x.kind === K.Identifier || x.kind === K.PropertyAccessExpression))
          r.sirve.push([m.toUpperCase(), t.replace(/§/g, ':x'), dentro, ini(n)]);
      }
    }
    if (n.kind === K.ImportType && n.argument.literal && n.argument.literal.text) { // import('./x').Tipo
      const q = n.qualifier && (n.qualifier.kind === K.Identifier ? n.qualifier.text : n.qualifier.getText(sf).split('.')[0]);
      r.imps.push({ de: n.argument.literal.text, nombres: q ? [[q, '']] : [], l: ini(n), tipo: 'req', t: 1, s: dentro });
      for (const a of n.typeArguments || []) visita(a, dentro);
      return;
    }
    const t = texto(n);
    if (t != null) {
      for (const [tb, modo, l] of sql(t, ini(n))) r.tablas.push([tb, modo, dentro, l]);
      ruta(n, t, dentro);
      if (n.kind !== K.TemplateExpression && n.kind !== K.BinaryExpression) return;
      if (n.kind === K.BinaryExpression) { // ya se leyó entera: solo faltan los nombres de adentro
        const sueltos = (h) => { if (texto(h) == null) visita(h, dentro); else ts.forEachChild(h, sueltos); };
        ts.forEachChild(n, sueltos);
        return;
      }
    }
    if (n.kind === K.JsxText || n.kind === K.JsxClosingElement || n.kind === K.JsxAttribute && !n.initializer) return;
    if (n.kind === K.Identifier) return identificador(n, dentro);
    const i = declara(n, dentro);
    const d = i >= 0 ? i : dentro;
    ts.forEachChild(n, (h) => visita(h, d));
  }

  function ruta(n, t, dentro) {
    if (t.length > 200 || /\s/.test(t)) return;
    let p = n.parent;
    while (p && (p.kind === K.ParenthesizedExpression || p.kind === K.AsExpression || p.kind === K.JsxExpression || p.kind === K.ConditionalExpression)) p = p.parent;
    let tipo = 'txt';
    if (p.kind === K.CallExpression) {
      const f = p.expression, nom = f.kind === K.PropertyAccessExpression ? f.name.text : f.getText(sf);
      const obj = f.kind === K.PropertyAccessExpression ? f.expression.getText(sf) : '';
      if (NAVEGA.has(nom) && /rout|nav/i.test(obj)) tipo = 'nav';
      else if (PIDE.test(nom) || /(axios|http|api|cliente?)$/i.test(obj)) tipo = 'http';
    } else if (p.kind === K.JsxAttribute && /^(href|to)$/.test(p.name.getText(sf))) tipo = 'nav';
    else if (p.kind === K.PropertyAssignment && p.name.getText(sf) === 'pathname') tipo = 'nav';
    const m = t.match(/^(?:§|https?:\/\/[^/]+)?(\/[\w\-./()\[\]§:+]*)(\?.*)?$/);
    if (m && m[1].length > 1) {
      if (tipo === 'txt' && t[0] !== '/') tipo = 'http';
      r.rutas.push([m[1].replace(/\/$/, ''), dentro, ini(n), tipo]);
    } else if (tipo === 'nav' && t === '/') r.rutas.push(['/', dentro, ini(n), tipo]);
  }

  function identificador(n, dentro) {
    const p = n.parent, nom = n.text;
    if (nom === 'undefined') return;
    // this.x / super.x
    if (p.kind === K.PropertyAccessExpression && p.name === n) {
      if (p.expression.kind === K.ThisKeyword) ref(dentro, nom, 0, n, 'mie');
      else if (p.parent.kind === K.CallExpression && p.parent.expression === p && !(p.expression.kind === K.Identifier && origen(p.expression) !== 'loc')) ref(dentro, nom, 0, n, 'heur');
      return;
    }
    if (p.kind === K.QualifiedName && p.right === n) return;
    if (p.name === n && p.kind !== K.ShorthandPropertyAssignment && p.kind !== K.PropertyAccessExpression) return; // declaración, clave o atributo
    if (p.kind === K.BindingElement && p.propertyName === n) return;
    if (p.kind === K.LabeledStatement || p.kind === K.BreakStatement || p.kind === K.ContinueStatement || p.kind === K.JsxNamespacedName) return;
    if (/^[a-z]/.test(nom) && (ts.isJsxOpeningLikeElement(p) || p.kind === K.JsxClosingElement) && p.tagName === n) return; // <div>
    if (p.kind === K.JsxClosingElement) return;
    const o = origen(n);
    if (o === 'loc') return;
    const mie = (p.kind === K.PropertyAccessExpression && p.expression === n) ? p.name.text : (p.kind === K.QualifiedName && p.left === n) ? p.right.text : 0;
    ref(dentro, nom, mie, n, o === 'lib' ? 'lib' : importados.has(nom) ? 'imp' : 'top');
  }

  // Los import pueden venir después de su uso: se leen primero.
  for (const st of sf.statements) if (st.kind === K.ImportDeclaration) visita(st, -1);
  for (const st of sf.statements) if (st.kind !== K.ImportDeclaration) visita(st, -1);
  if (/\.exports\b/.test(txt)) commonjs(sf);
  const exps = new Set(r.exps.map((e) => e[1]));
  for (const s of r.sims) if (s.p === -1 && exps.has(s.n)) s.x = 1;
  return r;

  function commonjs() {
    r.mod = true;
    for (const st of sf.statements) {
      if (st.kind !== K.ExpressionStatement || st.expression.kind !== K.BinaryExpression) continue;
      const { left, right } = st.expression, i = left.getText(sf);
      if (i === 'module.exports' && right.kind === K.ObjectLiteralExpression) {
        for (const q of right.properties) if (q.name) r.exps.push([q.name.getText(sf), q.initializer && q.initializer.kind === K.Identifier ? q.initializer.text : q.name.getText(sf)]);
      } else if (i === 'module.exports' && right.kind === K.Identifier) r.exps.push(['default', right.text]);
      else { const m = i.match(/^(?:module\.)?exports\.(\w+)$/); if (m) r.exps.push([m[1], right.kind === K.Identifier ? right.text : m[1]]); }
    }
  }
}

// HTML: se analizan los <script> propios conservando los números de línea.
function html(archivo, txt) {
  let js = '', i = 0;
  for (const m of txt.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const d = m.index + m[0].indexOf('>') + 1;
    js += txt.slice(i, d).replace(/[^\n]/g, '');
    if (!/\bsrc\s*=|json|template|importmap/i.test(m[1])) js += m[2] + '\n;'.slice(1); else js += m[2].replace(/[^\n]/g, '');
    i = d + m[2].length;
  }
  const r = extraer(archivo + '.js', js);
  for (const m of txt.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"'?]+)[^>]*>/gi)) if (!/^(https?:)?\/\//.test(m[1])) r.imps.push({ de: './' + m[1].replace(/^\.?\//, ''), nombres: [], l: txt.slice(0, m.index).split('\n').length, tipo: 'html', t: 0 });
  // onclick="guardar()" y parecidos
  for (const m of txt.matchAll(/\son\w+\s*=\s*"([^"]*)"/g)) for (const c of m[1].matchAll(/(?<![.\w])([A-Za-z_$][\w$]*)\s*(?:\.\s*(\w+)\s*)?\(/g)) r.refs.push([-1, c[1], c[2] || 0, txt.slice(0, m.index).split('\n').length, 'lib']);
  r.lang = 'html';
  return r;
}
const jsonc = (t) => { cargar(); return ts.parseConfigFileTextToJson('x.json', t).config || {}; };
module.exports = { extraer, html, jsonc };
