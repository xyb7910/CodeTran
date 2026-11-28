import { parse as acornParse } from 'acorn';
import { IdeLanguage } from '../types/ideDebug';

export interface TranspiledProgram {
  jsCode: string;
  /** 0-indexed array: lineMap[jsLine - 1] = 1-indexed original source line */
  lineMap: number[];
  /** True if language ran through the browser subset translator (C++/Python) */
  isSubsetRuntime: boolean;
}

export class TranspileError extends Error {
  readonly line: number;

  constructor(message: string, line: number) {
    super(message);
    this.name = 'TranspileError';
    this.line = line;
  }
}

export function stripTypeScriptToJs(source: string): TranspiledProgram {
  const srcLines = source.split(/\r?\n/);
  const outLines: string[] = [];
  const lineMap: number[] = [];

  let inInterfaceOrTypeBlock = false;
  let braceDepth = 0;

  for (let i = 0; i < srcLines.length; i++) {
    const raw = srcLines[i];
    const trimmed = raw.trim();
    lineMap.push(i + 1);

    if (inInterfaceOrTypeBlock) {
      for (const ch of raw) {
        if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth--;
      }
      outLines.push('');
      if (braceDepth <= 0) {
        inInterfaceOrTypeBlock = false;
        braceDepth = 0;
      }
      continue;
    }

    if (/^(export\s+)?(interface|type)\s+[A-Za-z_$][\w$]*/.test(trimmed)) {
      if (trimmed.includes('{') && !trimmed.includes('}')) {
        inInterfaceOrTypeBlock = true;
        braceDepth = 1;
      }
      outLines.push('');
      continue;
    }

    let line = raw;
    // Remove import type lines
    if (/^\s*import\s+type\s+/.test(line)) {
      outLines.push('');
      continue;
    }
    line = line.replace(/\bexport\s+(?=(async\s+)?(function|const|let|var|class)\b)/g, '');
    // Function generic parameters: function foo<T, U>( -> function foo(
    line = line.replace(/(function\s+[A-Za-z_$][\w$]*)\s*<[^>()]+>\s*\(/g, '$1(');
    // Function return type annotations: ): ReturnType { -> ) {
    line = line.replace(/\)\s*:\s*[A-Za-z_$][\w$<>\[\]\s|&.,?]*(\s*(?:=>|\{))/g, ')$1');
    // Variable type annotations outside ternaries: const x: number = 1 -> const x = 1
    line = line.replace(
      /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[A-Za-z_$][\w$<>\[\]\s|&.,?]*=/g,
      '$1 $2 ='
    );
    // Typed parameters: (a: number, b: string) -> (a, b)
    line = line.replace(
      /([,(]\s*[A-Za-z_$][\w$]*)\s*\??:\s*(?:Record<[^>]+>|Array<[^>]+>|[A-Za-z_$][\w$<>\[\]|&\s.]*)(?=\s*[,)=])/g,
      '$1'
    );
    // `expr as Type` -> `expr`
    line = line.replace(/\s+as\s+[A-Za-z_$][\w$<>\[\]|&.]+/g, '');
    outLines.push(line);
  }

  return {
    jsCode: outLines.join('\n'),
    lineMap,
    isSubsetRuntime: false,
  };
}

function splitTopLevelArgs(expr: string, sep = ','): string[] {
  const parts: string[] = [];
  let cur = '';
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let angle = 0;
  let quote: string | null = null;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && i + 1 < expr.length) {
        cur += expr[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '<' && sep === ',') {
      // Only treat < > as template brackets when not spaced comparison
      const prev = expr[i - 1] ?? '';
      const next = expr[i + 1] ?? '';
      if (/[A-Za-z0-9_>]/.test(prev) || /[A-Za-z_]/.test(next)) angle++;
    } else if (ch === '>' && angle > 0) {
      angle--;
    }

    if (
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      angle === 0 &&
      expr.slice(i, i + sep.length) === sep
    ) {
      parts.push(cur.trim());
      cur = '';
      i += sep.length - 1;
      continue;
    }
    cur += ch;
  }
  if (cur.trim() || parts.length > 0) {
    parts.push(cur.trim());
  }
  return parts;
}

function replaceOutsideStrings(
  line: string,
  replacer: (codeSegment: string) => string
): string {
  let out = '';
  let buf = '';
  let quote: string | null = null;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < line.length) {
        out += line[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (buf) {
        out += replacer(buf);
        buf = '';
      }
      quote = ch;
      out += ch;
      continue;
    }
    buf += ch;
  }
  if (buf) out += replacer(buf);
  return out;
}

function stripCppLineComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i);
    }
  }
  return line;
}

function stripPythonComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function translatePythonExpr(expr: string): string {
  let s = expr.trim();
  // f-strings f"hello {x}" -> `hello ${x}`
  s = s.replace(/\bf(['"])((?:\\.|(?!\1).)*)\1/g, (_m, _q, inner: string) => {
    const converted = inner.replace(/\{([^}]+)\}/g, (_m2, e: string) => `\${${translatePythonExpr(e)}}`);
    return `\`${converted}\``;
  });

  // List comprehension: [expr for v in iter if cond]
  const compMatch = s.match(/^\[(.+?)\s+for\s+([A-Za-z_]\w*)\s+in\s+(.+?)(?:\s+if\s+(.+))?\]$/);
  if (compMatch) {
    const [, bodyExpr, varName, iterExpr, filterExpr] = compMatch;
    const jsIter = translatePythonExpr(iterExpr);
    const jsBody = translatePythonExpr(bodyExpr);
    if (filterExpr) {
      return `(${jsIter}).filter((${varName}) => ${translatePythonExpr(filterExpr)}).map((${varName}) => ${jsBody})`;
    }
    return `(${jsIter}).map((${varName}) => ${jsBody})`;
  }

  return replaceOutsideStrings(s, (seg) => {
    let out = seg;
    out = out.replace(/\bTrue\b/g, 'true');
    out = out.replace(/\bFalse\b/g, 'false');
    out = out.replace(/\bNone\b/g, 'null');
    out = out.replace(/\band\b/g, '&&');
    out = out.replace(/\bor\b/g, '||');
    out = out.replace(/\bnot\s+in\b/g, '/*notin*/');
    out = out.replace(/\bnot\b/g, '!');
    out = out.replace(/\/\/=/g, '/*fdiv=*/=');
    // Simple a // b -> Math.trunc((a) / (b))
    out = out.replace(/([A-Za-z0-9_)\]]+)\s*\/\/\s*([A-Za-z0-9_(\[]+)/g, 'Math.floor(($1) / ($2))');
    out = out.replace(/\.append\(/g, '.push(');
    out = out.replace(/\.extend\(([^)]+)\)/g, '.push(...$1)');
    out = out.replace(/\.lower\(/g, '.toLowerCase(');
    out = out.replace(/\.upper\(/g, '.toUpperCase(');
    out = out.replace(/\.strip\(/g, '.trim(');
    out = out.replace(/\.split\(\s*\)/g, '.trim().split(/\\s+/).filter(Boolean)');
    return out;
  });
}

export function transpilePythonToJs(source: string): TranspiledProgram {
  const rawLines = source.split(/\r?\n/);
  const outLines: string[] = [];
  const lineMap: number[] = [];
  const indentStack: number[] = [0];
  const scopeStack: Array<Set<string>> = [new Set()];

  const pushLine = (code: string, origLine: number) => {
    outLines.push(code);
    lineMap.push(origLine);
  };

  const closeBlocksTo = (targetIndent: number, origLine: number) => {
    while (indentStack.length > 1 && targetIndent < indentStack[indentStack.length - 1]) {
      indentStack.pop();
      scopeStack.pop();
      pushLine('}', origLine);
    }
    if (targetIndent !== indentStack[indentStack.length - 1]) {
      throw new TranspileError('Indentation error: inconsistent indentation level', origLine);
    }
  };

  let inTripleQuote: string | null = null;

  for (let i = 0; i < rawLines.length; i++) {
    const origLine = i + 1;
    const raw = rawLines[i];

    if (inTripleQuote) {
      if (raw.includes(inTripleQuote)) inTripleQuote = null;
      continue;
    }
    const strippedRaw = raw.trim();
    if (strippedRaw.startsWith('"""') || strippedRaw.startsWith("'''")) {
      const q = strippedRaw.slice(0, 3);
      if (strippedRaw.slice(3).indexOf(q) === -1) inTripleQuote = q;
      continue;
    }

    const noComment = stripPythonComment(raw);
    if (!noComment.trim()) continue;

    const expanded = noComment.replace(/\t/g, '    ');
    const indentMatch = expanded.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    const stmt = expanded.trim();

    if (indent < indentStack[indentStack.length - 1]) {
      closeBlocksTo(indent, origLine);
    } else if (indent > indentStack[indentStack.length - 1]) {
      throw new TranspileError('Unexpected indentation', origLine);
    }

    const currentScope = scopeStack[scopeStack.length - 1];

    // Ignore import lines cleanly or warn on unsupported third-party libraries
    if (/^(from\s+\S+\s+)?import\s+/.test(stmt)) {
      const allowedModules = /^(import\s+(sys|math|collections|bisect|heapq|itertools)|from\s+(sys|math|collections|bisect|heapq|itertools)\s+import)/;
      if (!allowedModules.test(stmt)) {
        throw new TranspileError(`Browser Python subset does not support "${stmt}"`, origLine);
      }
      continue;
    }

    if (stmt === 'pass') {
      pushLine('/* pass */', origLine);
      continue;
    }

    if (stmt.startsWith('def ') && stmt.endsWith(':')) {
      const m = stmt.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:$/);
      if (!m) throw new TranspileError('Invalid function definition', origLine);
      const [, fnName, rawParams] = m;
      const params = rawParams
        .split(',')
        .map((p) => p.trim().split(':')[0].trim())
        .filter(Boolean);
      currentScope.add(fnName);
      const fnScope = new Set(params);
      pushLine(`function ${fnName}(${params.join(', ')}) {`, origLine);
      indentStack.push(indent + 4); // placeholder, overridden on next line if different
      indentStack[indentStack.length - 1] = findNextIndent(rawLines, i + 1, indent);
      scopeStack.push(fnScope);
      continue;
    }

    if (stmt.startsWith('if ') && stmt.endsWith(':')) {
      const cond = translatePythonExpr(stmt.slice(3, -1));
      pushLine(`if (${cond}) {`, origLine);
      indentStack.push(findNextIndent(rawLines, i + 1, indent));
      scopeStack.push(new Set(currentScope));
      continue;
    }

    if (stmt.startsWith('elif ') && stmt.endsWith(':')) {
      const cond = translatePythonExpr(stmt.slice(5, -1));
      pushLine(`else if (${cond}) {`, origLine);
      indentStack.push(findNextIndent(rawLines, i + 1, indent));
      scopeStack.push(new Set(currentScope));
      continue;
    }

    if (stmt === 'else:') {
      pushLine('else {', origLine);
      indentStack.push(findNextIndent(rawLines, i + 1, indent));
      scopeStack.push(new Set(currentScope));
      continue;
    }

    if (stmt.startsWith('while ') && stmt.endsWith(':')) {
      const cond = translatePythonExpr(stmt.slice(6, -1));
      pushLine(`while (${cond}) {`, origLine);
      indentStack.push(findNextIndent(rawLines, i + 1, indent));
      scopeStack.push(new Set(currentScope));
      continue;
    }

    if (stmt.startsWith('for ') && stmt.endsWith(':')) {
      const m = stmt.match(/^for\s+(.+?)\s+in\s+(.+):$/);
      if (!m) throw new TranspileError('Invalid for-loop syntax', origLine);
      const [, lhsRaw, iterRaw] = m;
      const lhs = lhsRaw.trim();
      const iterJs = translatePythonExpr(iterRaw);
      const loopScope = new Set(currentScope);
      if (lhs.includes(',')) {
        const vars = lhs.split(',').map((v) => v.trim());
        vars.forEach((v) => loopScope.add(v));
        pushLine(`for (const [${vars.join(', ')}] of (${iterJs})) {`, origLine);
      } else {
        loopScope.add(lhs);
        pushLine(`for (const ${lhs} of (${iterJs})) {`, origLine);
      }
      indentStack.push(findNextIndent(rawLines, i + 1, indent));
      scopeStack.push(loopScope);
      continue;
    }

    if (stmt === 'break' || stmt === 'continue') {
      pushLine(`${stmt};`, origLine);
      continue;
    }

    if (stmt === 'return' || stmt.startsWith('return ')) {
      const expr = stmt.slice(6).trim();
      pushLine(expr ? `return ${translatePythonExpr(expr)};` : 'return;', origLine);
      continue;
    }

    // Augmented assignment: x += expr
    const augMatch = stmt.match(/^([A-Za-z_]\w*(?:\[[^\]]+\])?)\s*(\+=|-=|\*=|\/=|%=)\s*(.+)$/);
    if (augMatch) {
      const [, lhs, op, rhs] = augMatch;
      pushLine(`${lhs} ${op} ${translatePythonExpr(rhs)};`, origLine);
      continue;
    }

    // Tuple destructuring assignment: a, b = expr1, expr2 or a, b = map(...)
    const tupleAssignMatch = stmt.match(/^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)\s*=\s*(.+)$/);
    if (tupleAssignMatch) {
      const [, lhsRaw, rhsRaw] = tupleAssignMatch;
      const vars = lhsRaw.split(',').map((v) => v.trim());
      const rhsParts = splitTopLevelArgs(rhsRaw);
      const rhsExpr =
        rhsParts.length > 1
          ? `[${rhsParts.map(translatePythonExpr).join(', ')}]`
          : translatePythonExpr(rhsRaw);
      const allNew = vars.every((v) => !currentScope.has(v));
      if (allNew) {
        vars.forEach((v) => currentScope.add(v));
        pushLine(`let [${vars.join(', ')}] = ${rhsExpr};`, origLine);
      } else {
        for (const v of vars) {
          if (!currentScope.has(v)) {
            currentScope.add(v);
            pushLine(`let ${v};`, origLine);
          }
        }
        pushLine(`[${vars.join(', ')}] = ${rhsExpr};`, origLine);
      }
      continue;
    }

    // Simple assignment: var = expr or arr[idx] = expr
    const assignMatch = stmt.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (assignMatch && !stmt.includes('==')) {
      const [, lhs, rhs] = assignMatch;
      const jsRhs = translatePythonExpr(rhs);
      if (!currentScope.has(lhs)) {
        currentScope.add(lhs);
        pushLine(`let ${lhs} = ${jsRhs};`, origLine);
      } else {
        pushLine(`${lhs} = ${jsRhs};`, origLine);
      }
      continue;
    }

    pushLine(`${translatePythonExpr(stmt)};`, origLine);
  }

  closeBlocksTo(0, rawLines.length);

  return {
    jsCode: outLines.join('\n'),
    lineMap,
    isSubsetRuntime: true,
  };
}

function findNextIndent(lines: string[], startIdx: number, parentIndent: number): number {
  for (let j = startIdx; j < lines.length; j++) {
    const noComment = stripPythonComment(lines[j]);
    if (!noComment.trim()) continue;
    const expanded = noComment.replace(/\t/g, '    ');
    const m = expanded.match(/^(\s*)/);
    const nextInd = m ? m[1].length : 0;
    if (nextInd > parentIndent) return nextInd;
    break;
  }
  return parentIndent + 4;
}

type CppVarKind = 'num' | 'str' | 'bool' | 'arr';

function cppDefaultValue(typeName: string): { value: string; kind: CppVarKind } {
  const t = typeName.trim();
  if (t === 'string' || t === 'std::string' || t === 'char') return { value: '""', kind: 'str' };
  if (t === 'bool') return { value: 'false', kind: 'bool' };
  if (t.startsWith('vector') || t.startsWith('std::vector') || t.startsWith('stack') || t.startsWith('queue') || t.startsWith('deque')) {
    return { value: '[]', kind: 'arr' };
  }
  return { value: '0', kind: 'num' };
}

function translateCppExpr(expr: string, varTypes: Map<string, CppVarKind>): string {
  let s = expr.trim();
  // Replace C++ casts like (long long)x or (double)x
  s = s.replace(/\(\s*(?:unsigned\s+)?(?:long\s+long|long|int|double|float|char)\s*\)/g, '');
  s = s.replace(/\bstatic_cast\s*<[^>]+>\s*\(([^)]+)\)/g, '($1)');

  // Replace single-char C++ literals like '\n' cleanly (valid in JS too)
  return replaceOutsideStrings(s, (seg) => {
    let out = seg;
    // make_pair(a, b) -> { first: a, second: b }
    out = out.replace(/\bmake_pair\s*\(/g, '__makePair(');
    out = out.replace(/\bNULL\b|\bnullptr\b/g, 'null');
    out = out.replace(/\bINT_MAX\b/g, '2147483647');
    out = out.replace(/\bINT_MIN\b/g, '-2147483648');
    out = out.replace(/\bLLONG_MAX\b|\bLONG_LONG_MAX\b/g, 'Number.MAX_SAFE_INTEGER');
    out = out.replace(/(\d+)LL\b/gi, '$1');
    out = out.replace(/\bstd::/g, '');
    out = out.replace(/\.push_back\(/g, '.push(');
    out = out.replace(/\.emplace_back\(/g, '.push(');
    out = out.replace(/\.pop_back\(/g, '.pop(');
    out = out.replace(/\.size\(\)/g, '.length');
    out = out.replace(/\.length\(\)/g, '.length');
    out = out.replace(/\.empty\(\)/g, '.length === 0');
    out = out.replace(/\.back\(\)/g, '.at(-1)');
    out = out.replace(/\.front\(\)/g, '[0]');
    out = out.replace(/\.clear\(\)/g, '.splice(0)');
    out = out.replace(/\.substr\(/g, '.substring(');
    out = out.replace(/\bsort\s*\(\s*([A-Za-z_]\w*)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '$1.sort((a, b) => a - b)');
    out = out.replace(/\breverse\s*\(\s*([A-Za-z_]\w*)\.begin\(\)\s*,\s*\1\.end\(\)\s*\)/g, '$1.reverse()');
    out = out.replace(/\bendl\b/g, '"\\n"');
    // Numeric division helper check is skipped for readability; handle simple mid/half integer shifts cleanly
    void varTypes;
    return out;
  });
}

function translateCinExpr(expr: string, varTypes: Map<string, CppVarKind>): string {
  // Replace `cin >> a >> b[i] >> c` (possibly inside `!(cin >> T >> M)`)
  return expr.replace(/\b(?:std::)?cin\s*((?:>>\s*[^)&|;]+)+)/g, (_m, chain: string) => {
    const targets = chain
      .split('>>')
      .map((t) => t.trim())
      .filter(Boolean);
    const readers = targets.map((target) => {
      const rootName = target.split(/[.\[]/)[0].trim();
      const kind = varTypes.get(rootName) || 'num';
      const setter =
        kind === 'str'
          ? `(_v) => { ${target} = _v; }`
          : kind === 'bool'
            ? `(_v) => { ${target} = _v !== '0' && _v !== 'false'; }`
            : `(_v) => { ${target} = Number(_v); }`;
      return `{ kind: '${kind}', set: ${setter} }`;
    });
    return `__cinRead([${readers.join(', ')}])`;
  });
}

function translateCoutStmt(stmt: string, varTypes: Map<string, CppVarKind>): string {
  // stmt starts with cout << ...
  const body = stmt.replace(/^(?:std::)?cout\s*<<\s*/, '').replace(/;$/, '');
  const rawParts = splitTopLevelArgs(body, '<<');
  let precision: number | null = null;
  let isFixed = false;
  const outArgs: string[] = [];

  for (const rawPart of rawParts) {
    const p = rawPart.trim();
    if (!p) continue;
    if (p === 'fixed' || p === 'std::fixed') {
      isFixed = true;
      continue;
    }
    const precMatch = p.match(/^(?:std::)?setprecision\s*\(\s*(\d+)\s*\)$/);
    if (precMatch) {
      precision = Number(precMatch[1]);
      continue;
    }
    const expr = translateCppExpr(p, varTypes);
    if (isFixed && precision !== null && !/^["'`]/.test(expr)) {
      outArgs.push(`Number(${expr}).toFixed(${precision})`);
    } else {
      outArgs.push(expr);
    }
  }
  return `__coutWrite(${outArgs.join(', ')});`;
}

function splitCppLineIntoStatements(line: string): string[] {
  const rawChunks: string[] = [];
  let cur = '';
  let paren = 0;
  let bracket = 0;
  let initBrace = 0;
  let quote: string | null = null;

  const pushCur = () => {
    const t = cur.trim();
    if (t) rawChunks.push(t);
    cur = '';
  };

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && i + 1 < line.length) {
        cur += line[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') {
      paren++;
      cur += ch;
      continue;
    }
    if (ch === ')') {
      paren = Math.max(0, paren - 1);
      cur += ch;
      continue;
    }
    if (ch === '[') {
      bracket++;
      cur += ch;
      continue;
    }
    if (ch === ']') {
      bracket = Math.max(0, bracket - 1);
      cur += ch;
      continue;
    }

    if (paren === 0 && bracket === 0) {
      if (ch === '{') {
        const beforeTrimmed = cur.trimEnd();
        const prevChar = beforeTrimmed[beforeTrimmed.length - 1] || '';
        const isInitializer =
          initBrace > 0 ||
          prevChar === '=' ||
          prevChar === ',' ||
          prevChar === '(' ||
          prevChar === '[' ||
          /\breturn$/.test(beforeTrimmed);
        if (isInitializer) {
          initBrace++;
          cur += ch;
        } else {
          cur += ch;
          pushCur();
        }
        continue;
      }
      if (ch === '}') {
        if (initBrace > 0) {
          initBrace--;
          cur += ch;
        } else {
          pushCur();
          rawChunks.push('}');
        }
        continue;
      }
      if (ch === ';' && initBrace === 0) {
        cur += ch;
        pushCur();
        continue;
      }
    }

    cur += ch;
  }
  pushCur();

  // Expand single-line control statements without braces (e.g. `for (...) cin >> a[i];` or `if (x) y = 1;`)
  const expanded: string[] = [];
  const expandChunk = (chunk: string) => {
    const ctrlMatch = chunk.match(/^(else\s+if|if|for|while)\s*\(/);
    if (ctrlMatch) {
      let depth = 0;
      let q: string | null = null;
      let closeIdx = -1;
      const openIdx = chunk.indexOf('(');
      for (let i = openIdx; i < chunk.length; i++) {
        const ch = chunk[i];
        if (q) {
          if (ch === '\\') i++;
          else if (ch === q) q = null;
          continue;
        }
        if (ch === '"' || ch === "'") {
          q = ch;
          continue;
        }
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) {
            closeIdx = i;
            break;
          }
        }
      }
      if (closeIdx !== -1) {
        const header = chunk.slice(0, closeIdx + 1).trim();
        const tail = chunk.slice(closeIdx + 1).trim();
        if (tail && tail !== '{') {
          expanded.push(`${header} {`);
          expandChunk(tail);
          expanded.push('}');
          return;
        }
      }
    } else if (/^else\b(?!\s+if\b)/.test(chunk)) {
      const tail = chunk.slice(4).trim();
      if (tail && tail !== '{') {
        expanded.push('else {');
        expandChunk(tail);
        expanded.push('}');
        return;
      }
    }
    expanded.push(chunk);
  };

  for (const ch of rawChunks) {
    expandChunk(ch);
  }
  return expanded;
}

export function transpileCppToJs(source: string): TranspiledProgram {
  const rawLines = source.split(/\r?\n/);
  const outLines: string[] = [];
  const lineMap: number[] = [];
  const varTypes = new Map<string, CppVarKind>();
  const defines = new Map<string, string>();
  let hasMainFn = false;
  let mainLine = 1;

  const pushLine = (code: string, origLine: number) => {
    let resolved = code;
    for (const [k, v] of defines.entries()) {
      resolved = resolved.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
    }
    outLines.push(resolved);
    lineMap.push(origLine);
  };

  let inBlockComment = false;

  for (let i = 0; i < rawLines.length; i++) {
    const origLine = i + 1;
    let raw = rawLines[i];

    if (inBlockComment) {
      const endIdx = raw.indexOf('*/');
      if (endIdx === -1) continue;
      raw = raw.slice(endIdx + 2);
      inBlockComment = false;
    }
    raw = raw.replace(/\/\*[\s\S]*?\*\//g, '');
    const startBlockIdx = raw.indexOf('/*');
    if (startBlockIdx !== -1) {
      raw = raw.slice(0, startBlockIdx);
      inBlockComment = true;
    }

    const trimmedLine = stripCppLineComment(raw).trim();
    if (!trimmedLine) continue;

    // Preprocessor
    if (trimmedLine.startsWith('#')) {
      const defMatch = trimmedLine.match(/^#define\s+([A-Za-z_]\w*)\s+(.+)$/);
      if (defMatch) {
        defines.set(defMatch[1], defMatch[2].trim());
      }
      continue;
    }

    const statements = splitCppLineIntoStatements(trimmedLine);

    for (const line of statements) {
      if (
        /^using\s+namespace\s+std\s*;$/.test(line) ||
        /^ios(_base)?::sync_with_stdio\s*\([^)]*\)\s*;$/.test(line) ||
        /^cin\.tie\s*\([^)]*\)\s*;$/.test(line) ||
        /^cout\.tie\s*\([^)]*\)\s*;$/.test(line)
      ) {
        continue;
      }

      // Function signature: `int main() {` or `int main()` (Allman style) or `int dfs(int u, int p) {`
      const fnMatch = line.match(
        /^(?:inline\s+)?(?:static\s+)?(?:unsigned\s+)?(?:long\s+long|long|int|double|float|bool|char|string|void|auto)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(\{?)$/
      );
      if (fnMatch) {
        const [, fnName, rawParams, openBrace] = fnMatch;
        if (fnName === 'main') {
          hasMainFn = true;
          mainLine = origLine;
        }
        const params = splitTopLevelArgs(rawParams)
          .filter(Boolean)
          .map((p) => {
            const tokens = p.replace(/&|\*/g, ' ').trim().split(/\s+/);
            const pName = tokens[tokens.length - 1];
            const pType = tokens.slice(0, -1).join(' ');
            varTypes.set(pName, cppDefaultValue(pType).kind);
            return pName;
          });
        pushLine(`function ${fnName}(${params.join(', ')})${openBrace ? ' {' : ''}`, origLine);
        continue;
      }

      // for (...) { or for (...)
      const forMatch = line.match(/^for\s*\((.+)\)\s*(\{?)$/);
      if (forMatch) {
        const [, inner, brace] = forMatch;
        // Range-based for: `auto &x : vec` or `int x : vec`
        const rangeMatch = inner.match(
          /^(?:const\s+)?(?:auto|int|long\s+long|double|char|string|bool)\s*[&*]?\s*([A-Za-z_]\w*)\s*:\s*(.+)$/
        );
        if (rangeMatch) {
          const [, varName, iterExpr] = rangeMatch;
          pushLine(
            `for (let ${varName} of ${translateCppExpr(iterExpr, varTypes)})${brace ? ' {' : ''}`,
            origLine
          );
          continue;
        }
        const clauses = splitTopLevelArgs(inner, ';');
        if (clauses.length === 3) {
          const initClause = translateCppDeclarationInline(clauses[0], varTypes);
          const condClause = translateCppExpr(translateCinExpr(clauses[1], varTypes), varTypes);
          const incClause = translateCppExpr(clauses[2], varTypes);
          pushLine(`for (${initClause}; ${condClause}; ${incClause})${brace ? ' {' : ''}`, origLine);
          continue;
        }
      }

      // pair<T1, T2> p = {a, b}; or pair<T1, T2> p;
      const pairMatch = line.match(
        /^(?:std::)?pair\s*<[^>]+>\s+([A-Za-z_]\w*)(?:\s*=\s*\{([^}]*)\}|\s*\(([^)]*)\))?\s*;$/
      );
      if (pairMatch) {
        const [, name, braceInit, parenInit] = pairMatch;
        const initRaw = braceInit ?? parenInit;
        if (initRaw !== undefined) {
          const parts = splitTopLevelArgs(initRaw);
          const first = parts[0] ? translateCppExpr(parts[0], varTypes) : '0';
          const second = parts[1] ? translateCppExpr(parts[1], varTypes) : '0';
          pushLine(`let ${name} = { first: ${first}, second: ${second} };`, origLine);
        } else {
          pushLine(`let ${name} = { first: 0, second: 0 };`, origLine);
        }
        continue;
      }

      // 2D vector: vector<vector<int>> dp(n, vector<int>(m, val));
      const vec2dMatch = line.match(
        /^(?:std::)?vector\s*<\s*(?:std::)?vector\s*<([^>]+)>\s*>\s+([A-Za-z_]\w*)\s*\(\s*([^,]+)\s*,\s*(?:std::)?vector\s*<[^>]+>\s*\(\s*([^,)]+)(?:\s*,\s*([^)]+))?\)\s*\)\s*;$/
      );
      if (vec2dMatch) {
        const [, innerType, name, rowsExpr, colsExpr, fillExpr] = vec2dMatch;
        varTypes.set(name, 'arr');
        const def = fillExpr
          ? translateCppExpr(fillExpr, varTypes)
          : cppDefaultValue(innerType).value;
        pushLine(
          `let ${name} = Array.from({ length: ${translateCppExpr(rowsExpr, varTypes)} }, () => Array(${translateCppExpr(colsExpr, varTypes)}).fill(${def}));`,
          origLine
        );
        continue;
      }

      // 1D vector: vector<int> dp(T + 1, 0); or vector<int> a = {1, 2}; or vector<int> a;
      const vec1dMatch = line.match(
        /^(?:std::)?vector\s*<([^>]+)>\s+([A-Za-z_]\w*)(?:\s*\(([^)]+)\)|\s*=\s*\{([^}]*)\})?\s*;$/
      );
      if (vec1dMatch) {
        const [, innerType, name, ctorArgs, initList] = vec1dMatch;
        varTypes.set(name, 'arr');
        if (ctorArgs !== undefined) {
          const args = splitTopLevelArgs(ctorArgs);
          const sizeJs = translateCppExpr(args[0], varTypes);
          const fillJs =
            args[1] !== undefined
              ? translateCppExpr(args[1], varTypes)
              : cppDefaultValue(innerType).value;
          pushLine(`let ${name} = Array(${sizeJs}).fill(${fillJs});`, origLine);
        } else if (initList !== undefined) {
          const items = splitTopLevelArgs(initList).filter(Boolean).map((x) => translateCppExpr(x, varTypes));
          pushLine(`let ${name} = [${items.join(', ')}];`, origLine);
        } else {
          pushLine(`let ${name} = [];`, origLine);
        }
        continue;
      }

      // C-style 1D/2D array: int dp[105] = {0}; or int g[10][10];
      const arr2dMatch = line.match(
        /^(?:int|long\s+long|double|bool|char|string)\s+([A-Za-z_]\w*)\s*\[([^\]]+)\]\s*\[([^\]]+)\](?:\s*=\s*\{[^;]*\})?\s*;$/
      );
      if (arr2dMatch) {
        const [, name, rExpr, cExpr] = arr2dMatch;
        varTypes.set(name, 'arr');
        pushLine(
          `let ${name} = Array.from({ length: ${translateCppExpr(rExpr, varTypes)} }, () => Array(${translateCppExpr(cExpr, varTypes)}).fill(0));`,
          origLine
        );
        continue;
      }

      const arr1dMatch = line.match(
        /^(?:int|long\s+long|double|bool|char|string)\s+([A-Za-z_]\w*)\s*\[([^\]]*)\](?:\s*=\s*\{([^}]*)\})?\s*;$/
      );
      if (arr1dMatch) {
        const [, name, sizeExpr, initList] = arr1dMatch;
        varTypes.set(name, 'arr');
        if (initList !== undefined) {
          const items = splitTopLevelArgs(initList).filter(Boolean).map((x) => translateCppExpr(x, varTypes));
          if (!sizeExpr.trim()) {
            pushLine(`let ${name} = [${items.join(', ')}];`, origLine);
          } else {
            const sz = translateCppExpr(sizeExpr, varTypes);
            if (items.length <= 1 && (items[0] === undefined || items[0] === '0')) {
              pushLine(`let ${name} = Array(${sz}).fill(0);`, origLine);
            } else {
              pushLine(
                `let ${name} = (() => { const __a = [${items.join(', ')}]; const __n = ${sz}; while (__a.length < __n) __a.push(0); return __a; })();`,
                origLine
              );
            }
          }
        } else {
          const sz = sizeExpr.trim() ? translateCppExpr(sizeExpr, varTypes) : '0';
          pushLine(`let ${name} = Array(${sz}).fill(0);`, origLine);
        }
        continue;
      }

      // stack / queue / deque / set / map declarations
      const stlMatch = line.match(
        /^(?:std::)?(stack|queue|deque|set|unordered_set|map|unordered_map)\s*<[^>]+>\s+([A-Za-z_]\w*)\s*;$/
      );
      if (stlMatch) {
        const [, kind, name] = stlMatch;
        varTypes.set(name, 'arr');
        if (kind === 'map' || kind === 'unordered_map') {
          pushLine(`let ${name} = {};`, origLine);
        } else {
          pushLine(`let ${name} = [];`, origLine);
        }
        continue;
      }

      // Typed scalar declarations: `int T, M;` or `long long ans = 0;` or `int a(1), b(2);`
      const declStmtMatch = line.match(
        /^(?:const\s+)?(?:unsigned\s+)?(long\s+long|long|int|double|float|bool|char|string|auto)\s+(.+);$/
      );
      if (declStmtMatch) {
        pushLine(`${translateCppDeclarationInline(line.slice(0, -1), varTypes)};`, origLine);
        continue;
      }

      // cout statement
      if (/^(?:std::)?cout\s*<</.test(line)) {
        pushLine(translateCoutStmt(line, varTypes), origLine);
        continue;
      }

      // cin statement or general statement (may contain cin >> ... inside if/while!)
      let jsStmt = translateCinExpr(line, varTypes);
      jsStmt = translateCppExpr(jsStmt, varTypes);
      pushLine(jsStmt, origLine);
    }
  }

  if (hasMainFn) {
    pushLine('if (typeof main === "function") main();', mainLine);
  }

  return {
    jsCode: outLines.join('\n'),
    lineMap,
    isSubsetRuntime: true,
  };
}

function translateCppDeclarationInline(clause: string, varTypes: Map<string, CppVarKind>): string {
  const m = clause
    .trim()
    .match(/^(?:const\s+)?(?:unsigned\s+)?(long\s+long|long|int|double|float|bool|char|string|auto)\s+(.+)$/);
  if (!m) return translateCppExpr(clause, varTypes);
  const [, rawType, rest] = m;
  const def = cppDefaultValue(rawType);
  const decls = splitTopLevelArgs(rest).map((part) => {
    const eqIdx = part.indexOf('=');
    if (eqIdx !== -1) {
      const name = part.slice(0, eqIdx).trim();
      const val = translateCppExpr(part.slice(eqIdx + 1), varTypes);
      varTypes.set(name, def.kind);
      return `${name} = ${val}`;
    }
    // Support C++ direct initialization `int a(5)`
    const parenInitMatch = part.trim().match(/^([A-Za-z_]\w*)\s*\((.+)\)$/);
    if (parenInitMatch) {
      const name = parenInitMatch[1];
      const val = translateCppExpr(parenInitMatch[2], varTypes);
      varTypes.set(name, def.kind);
      return `${name} = ${val}`;
    }
    const name = part.trim();
    varTypes.set(name, def.kind);
    return `${name} = ${def.value}`;
  });
  return `let ${decls.join(', ')}`;
}

export function transpileSourceToJs(
  source: string,
  language: IdeLanguage | string
): TranspiledProgram {
  let result: TranspiledProgram;
  if (
    language === 'c11' ||
    language === 'cpp11' ||
    language === 'cpp14' ||
    language === 'cpp17' ||
    language === 'cpp20' ||
    language === 'cpp23' ||
    language === 'cpp' ||
    language === 'c'
  ) {
    result = transpileCppToJs(source);
  } else if (language === 'python') {
    result = transpilePythonToJs(source);
  } else if (language === 'typescript') {
    result = stripTypeScriptToJs(source);
  } else {
    const lines = source.split(/\r?\n/);
    result = {
      jsCode: source,
      lineMap: lines.map((_, idx) => idx + 1),
      isSubsetRuntime: false,
    };
  }

  // Validate syntax cleanly with acorn so compile errors report accurate original source lines
  try {
    acornParse(result.jsCode, { ecmaVersion: 2022, locations: true });
  } catch (err) {
    const loc = (err as { loc?: { line?: number } }).loc;
    const jsLine = loc?.line ?? 1;
    const origLine = result.lineMap[Math.max(0, jsLine - 1)] ?? jsLine;
    const msg = err instanceof Error ? err.message : 'Syntax error';
    throw new TranspileError(msg, origLine);
  }

  return result;
}
