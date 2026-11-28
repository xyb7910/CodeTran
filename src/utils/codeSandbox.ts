import { parse as acornParse } from 'acorn';
import {
  DebugStepSnapshot,
  DebugTraceResult,
  IdeLanguage,
  IdeRunResult,
} from '../types/ideDebug';
import { transpileSourceToJs, TranspileError } from './langTranspiler';

type AstNode = {
  type: string;
  start: number;
  end: number;
  loc?: { start: { line: number; column: number }; end: { line: number; column: number } };
  [key: string]: unknown;
};

const WORKER_PRELUDE = `
const __stdinText = String(__INPUT__ || '');
const __stdinLines = __stdinText.length ? __stdinText.split(/\\r?\\n/) : [];
let __stdinLineIdx = 0;
const __stdinTokens = __stdinText.trim().length ? __stdinText.trim().split(/\\s+/) : [];
let __stdinTokenIdx = 0;
let __stdout = '';

function __emitOut(str) {
  __stdout += str;
  if (__stdout.length > 200000) {
    __stdout = __stdout.slice(0, 200000);
  }
}

function __formatArg(v) {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (typeof v === 'object') {
    if (v && typeof v === 'object' && 'first' in v && 'second' in v) {
      return '(' + __formatArg(v.first) + ', ' + __formatArg(v.second) + ')';
    }
    try { return JSON.stringify(v); } catch { return String(v); }
  }
  return String(v);
}

const console = {
  log: (...args) => __emitOut(args.map(__formatArg).join(' ') + '\\n'),
  info: (...args) => __emitOut(args.map(__formatArg).join(' ') + '\\n'),
  warn: (...args) => __emitOut(args.map(__formatArg).join(' ') + '\\n'),
  error: (...args) => __emitOut(args.map(__formatArg).join(' ') + '\\n'),
};

function print(...args) {
  __emitOut(args.map(__formatArg).join(' ') + '\\n');
}

function input() {
  if (__stdinLineIdx >= __stdinLines.length) return '';
  return __stdinLines[__stdinLineIdx++];
}

function readline() {
  return input();
}

function __stdinReadLine() {
  if (__stdinLineIdx >= __stdinLines.length) return null;
  return __stdinLines[__stdinLineIdx++];
}

function __cinRead(targets) {
  for (let i = 0; i < targets.length; i++) {
    if (__stdinTokenIdx >= __stdinTokens.length) return false;
    const tok = __stdinTokens[__stdinTokenIdx++];
    targets[i].set(tok);
  }
  return true;
}

function __coutWrite(...args) {
  __emitOut(args.map((a) => (a === null ? 'null' : a === undefined ? '' : String(a))).join(''));
}

function printf(fmt, ...args) {
  let idx = 0;
  const out = String(fmt).replace(/%(?:\\.[0-9]+)?[dfsScu]/g, (spec) => {
    const val = args[idx++];
    if (spec.endsWith('f') && typeof val === 'number') {
      const m = spec.match(/\\.([0-9]+)/);
      return m ? val.toFixed(Number(m[1])) : String(val);
    }
    return val === undefined ? '' : String(val);
  });
  __emitOut(out);
}

function scanf(fmt, ...setters) {
  // Best-effort helper if setters passed
  void fmt; void setters;
  return 0;
}

function __makePair(first, second) {
  return { first, second };
}

function swap(arr, i, j) {
  if (Array.isArray(arr)) {
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

const min = Math.min;
const max = Math.max;
const abs = Math.abs;
const sqrt = Math.sqrt;
const pow = Math.pow;
const floor = Math.floor;
const ceil = Math.ceil;
const stoi = (s) => parseInt(String(s), 10);
const stoll = (s) => parseInt(String(s), 10);
const to_string = (v) => String(v);
const int = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : parseInt(String(v), 10));
const float = (v) => parseFloat(String(v));
const str = (v) => String(v);
const bool = (v) => Boolean(v);
const len = (x) => (Array.isArray(x) || typeof x === 'string' ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);
const sum = (arr) => (Array.isArray(arr) ? arr.reduce((a, b) => a + Number(b), 0) : 0);
const sorted = (arr, reverse = false) => {
  const copy = [...arr].sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))));
  return reverse ? copy.reverse() : copy;
};
const reversed = (arr) => [...arr].reverse();
const list = (x) => (x === undefined ? [] : Array.from(x));
function range(a, b, step = 1) {
  const start = b === undefined ? 0 : a;
  const stop = b === undefined ? a : b;
  const out = [];
  if (step > 0) {
    for (let i = start; i < stop; i += step) out.push(i);
  } else if (step < 0) {
    for (let i = start; i > stop; i += step) out.push(i);
  }
  return out;
}
function enumerate(arr, start = 0) {
  return Array.from(arr).map((v, idx) => [idx + start, v]);
}
function zip(...arrs) {
  if (!arrs.length) return [];
  const n = Math.min(...arrs.map((a) => a.length));
  const out = [];
  for (let i = 0; i < n; i++) out.push(arrs.map((a) => a[i]));
  return out;
}
function map(fn, arr) {
  return Array.from(arr).map((v) => fn(v));
}
`;

function buildWorkerShell(innerCode: string): { src: string; innerCodeStartLine: number } {
  const prefix = `
'use strict';
const __post = self.postMessage.bind(self);
// Block network/worker side-channels inside user execution scope
const fetch = () => { throw new Error('Network disabled in CodeTransit sandbox'); };
const XMLHttpRequest = function() { throw new Error('Network disabled in CodeTransit sandbox'); };
const WebSocket = function() { throw new Error('Network disabled in CodeTransit sandbox'); };
const EventSource = function() { throw new Error('Network disabled in CodeTransit sandbox'); };
const importScripts = () => { throw new Error('importScripts disabled in CodeTransit sandbox'); };

self.onmessage = function(ev) {
  const __INPUT__ = ev.data && typeof ev.data.stdin === 'string' ? ev.data.stdin : '';
  const __t0 = performance.now();
  try {
    ${WORKER_PRELUDE}
    `;
  const innerCodeStartLine = prefix.split('\n').length;
  const src = `${prefix}${innerCode}
    __post({ ok: true, stdout: __stdout, durationMs: Math.max(0, Math.round(performance.now() - __t0)), __steps: typeof __steps !== 'undefined' ? __steps : undefined, __truncated: typeof __truncated !== 'undefined' ? __truncated : false });
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    const lineMatch = err && err.stack ? String(err.stack).match(/<anonymous>:(\\d+):/) : null;
    __post({
      ok: false,
      stdout: typeof __stdout === 'string' ? __stdout : '',
      errorMessage: msg,
      jsLine: lineMatch ? Number(lineMatch[1]) : undefined,
      durationMs: Math.max(0, Math.round(performance.now() - __t0)),
      __steps: typeof __steps !== 'undefined' ? __steps : undefined,
      __truncated: typeof __truncated !== 'undefined' ? __truncated : false,
    });
  }
};
`;
  return { src, innerCodeStartLine };
}

export async function runCodeInSandbox(
  source: string,
  language: IdeLanguage | string,
  stdin: string,
  timeoutMs = 3000
): Promise<IdeRunResult> {
  let transpiled;
  try {
    transpiled = transpileSourceToJs(source, language);
  } catch (err) {
    const line = err instanceof TranspileError ? err.line : 1;
    const msg = err instanceof Error ? err.message : 'Syntax error';
    return {
      ok: false,
      status: 'CE',
      isCompileError: true,
      stdout: '',
      stderr: `Line ${line}: ${msg}`,
      durationMs: 0,
      exitCode: 1,
      errorLine: line,
      errorMessage: msg,
    };
  }

  const { src: workerSrc, innerCodeStartLine } = buildWorkerShell(transpiled.jsCode);
  const blob = new Blob([workerSrc], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  return new Promise<IdeRunResult>((resolve) => {
    const worker = new Worker(blobUrl);
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        status: 'TLE',
        stdout: '',
        stderr: `Execution timed out after ${timeoutMs} ms (possible infinite loop).`,
        durationMs: timeoutMs,
        exitCode: 124,
        errorMessage: 'Time Limit Exceeded',
      });
    }, timeoutMs);

    worker.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      const data = ev.data as {
        ok: boolean;
        stdout?: string;
        errorMessage?: string;
        jsLine?: number;
        durationMs?: number;
      };
      if (data.ok) {
        resolve({
          ok: true,
          status: 'AC',
          stdout: data.stdout ?? '',
          stderr: '',
          durationMs: data.durationMs ?? 0,
          exitCode: 0,
        });
      } else {
        let errorLine: number | undefined;
        if (typeof data.jsLine === 'number') {
          const innerLine = data.jsLine - innerCodeStartLine + 1;
          if (innerLine >= 1 && innerLine <= transpiled.lineMap.length) {
            errorLine = transpiled.lineMap[innerLine - 1];
          }
        }
        const errMsg = data.errorMessage || 'Runtime error';
        const formattedStderr =
          errorLine && !/^Line\s+\d+:/i.test(errMsg) ? `Line ${errorLine}: ${errMsg}` : errMsg;
        resolve({
          ok: false,
          status: 'RE',
          stdout: data.stdout ?? '',
          stderr: formattedStderr,
          durationMs: data.durationMs ?? 0,
          exitCode: 1,
          errorLine,
          errorMessage: errMsg,
        });
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        status: 'RE',
        stdout: '',
        stderr: err.message || 'Worker execution error',
        durationMs: 0,
        exitCode: 1,
        errorMessage: err.message || 'Worker execution error',
      });
    };

    worker.postMessage({ stdin });
  });
}

function collectPatternNames(pattern: AstNode | null | undefined, out: Set<string>) {
  if (!pattern) return;
  switch (pattern.type) {
    case 'Identifier':
      out.add(String(pattern.name));
      break;
    case 'ArrayPattern':
      for (const el of (pattern.elements as Array<AstNode | null>) || []) {
        collectPatternNames(el, out);
      }
      break;
    case 'ObjectPattern':
      for (const prop of (pattern.properties as AstNode[]) || []) {
        collectPatternNames((prop.value as AstNode) || (prop.argument as AstNode), out);
      }
      break;
    case 'AssignmentPattern':
      collectPatternNames(pattern.left as AstNode, out);
      break;
    case 'RestElement':
      collectPatternNames(pattern.argument as AstNode, out);
      break;
  }
}

function buildScopeReaderCode(varNames: string[]): string {
  if (varNames.length === 0) return '() => ({})';
  const reads = varNames
    .map((name) => `try { __s[${JSON.stringify(name)}] = __cloneVal(${name}); } catch {}`)
    .join(' ');
  return `() => { const __s = {}; ${reads} return __s; }`;
}

function instrumentJsForDebug(jsCode: string, lineMap: number[]): string {
  const ast = acornParse(jsCode, { ecmaVersion: 2022, locations: true }) as unknown as {
    body: AstNode[];
  };

  const toOrigLine = (node: AstNode): number => {
    const jsLine = node.loc?.start.line ?? 1;
    return lineMap[Math.max(0, jsLine - 1)] ?? jsLine;
  };

  const sliceRaw = (node: AstNode): string => jsCode.slice(node.start, node.end);

  function collectDirectDecls(stmts: AstNode[], scope: Set<string>) {
    for (const s of stmts) {
      if (s.type === 'VariableDeclaration') {
        for (const decl of (s.declarations as AstNode[]) || []) {
          collectPatternNames(decl.id as AstNode, scope);
        }
      }
    }
  }

  function instrumentStatement(node: AstNode, visibleVars: string[]): string {
    const origLine = toOrigLine(node);
    const scopeFn = buildScopeReaderCode(visibleVars);

    switch (node.type) {
      case 'EmptyStatement':
        return '';

      case 'BlockStatement': {
        const body = (node.body as AstNode[]) || [];
        return `{\n${instrumentStatements(body, visibleVars)}\n}`;
      }

      case 'FunctionDeclaration': {
        const fnId = (node.id as AstNode | null)?.name ? String((node.id as AstNode).name) : 'anonymous';
        const paramSet = new Set<string>();
        for (const p of (node.params as AstNode[]) || []) {
          collectPatternNames(p, paramSet);
        }
        const paramsRaw = ((node.params as AstNode[]) || []).map(sliceRaw).join(', ');
        const bodyNode = node.body as AstNode;
        const bodyStmts = (bodyNode.body as AstNode[]) || [];
        const fnScopeSet = new Set<string>([...visibleVars, ...paramSet]);
        collectDirectDecls(bodyStmts, fnScopeSet);
        const fnVars = Array.from(fnScopeSet);
        const paramReader = buildScopeReaderCode(Array.from(paramSet));
        const instrumentedBody = instrumentStatements(bodyStmts, fnVars);
        return `function ${fnId}(${paramsRaw}) {\n__enter(${JSON.stringify(fnId)}, ${origLine}, ${paramReader});\ntry {\n${instrumentedBody}\n} finally {\n__exit();\n}\n}`;
      }

      case 'IfStatement': {
        const testRaw = sliceRaw(node.test as AstNode);
        const consNode = node.consequent as AstNode;
        const consCode =
          consNode.type === 'BlockStatement'
            ? instrumentStatement(consNode, visibleVars)
            : `{\n${instrumentStatement(consNode, visibleVars)}\n}`;
        let altCode = '';
        if (node.alternate) {
          const altNode = node.alternate as AstNode;
          altCode =
            altNode.type === 'BlockStatement' || altNode.type === 'IfStatement'
              ? ` else ${instrumentStatement(altNode, visibleVars)}`
              : ` else {\n${instrumentStatement(altNode, visibleVars)}\n}`;
        }
        return `__step(${origLine}, ${scopeFn});\nif (${testRaw}) ${consCode}${altCode}`;
      }

      case 'ForStatement': {
        const loopSet = new Set<string>(visibleVars);
        const initNode = node.init as AstNode | null;
        if (initNode && initNode.type === 'VariableDeclaration') {
          for (const decl of (initNode.declarations as AstNode[]) || []) {
            collectPatternNames(decl.id as AstNode, loopSet);
          }
        }
        const loopVars = Array.from(loopSet);
        const initRaw = initNode ? sliceRaw(initNode).replace(/;$/, '') : '';
        const testRaw = node.test ? sliceRaw(node.test as AstNode) : '';
        const updateRaw = node.update ? sliceRaw(node.update as AstNode) : '';
        const bodyNode = node.body as AstNode;
        const bodyStmts =
          bodyNode.type === 'BlockStatement' ? ((bodyNode.body as AstNode[]) || []) : [bodyNode];
        const loopScopeFn = buildScopeReaderCode(loopVars);
        const innerBody = instrumentStatements(bodyStmts, loopVars);
        return `__step(${origLine}, ${scopeFn});\nfor (${initRaw}; ${testRaw}; ${updateRaw}) {\n__step(${origLine}, ${loopScopeFn});\n${innerBody}\n}`;
      }

      case 'ForOfStatement':
      case 'ForInStatement': {
        const kw = node.type === 'ForOfStatement' ? 'of' : 'in';
        const loopSet = new Set<string>(visibleVars);
        const leftNode = node.left as AstNode;
        if (leftNode.type === 'VariableDeclaration') {
          for (const decl of (leftNode.declarations as AstNode[]) || []) {
            collectPatternNames(decl.id as AstNode, loopSet);
          }
        } else {
          collectPatternNames(leftNode, loopSet);
        }
        const loopVars = Array.from(loopSet);
        const leftRaw = sliceRaw(leftNode);
        const rightRaw = sliceRaw(node.right as AstNode);
        const bodyNode = node.body as AstNode;
        const bodyStmts =
          bodyNode.type === 'BlockStatement' ? ((bodyNode.body as AstNode[]) || []) : [bodyNode];
        const loopScopeFn = buildScopeReaderCode(loopVars);
        const innerBody = instrumentStatements(bodyStmts, loopVars);
        return `__step(${origLine}, ${scopeFn});\nfor (${leftRaw} ${kw} ${rightRaw}) {\n__step(${origLine}, ${loopScopeFn});\n${innerBody}\n}`;
      }

      case 'WhileStatement': {
        const testRaw = sliceRaw(node.test as AstNode);
        const bodyNode = node.body as AstNode;
        const bodyStmts =
          bodyNode.type === 'BlockStatement' ? ((bodyNode.body as AstNode[]) || []) : [bodyNode];
        const innerBody = instrumentStatements(bodyStmts, visibleVars);
        return `__step(${origLine}, ${scopeFn});\nwhile (${testRaw}) {\n__step(${origLine}, ${scopeFn});\n${innerBody}\n}`;
      }

      case 'DoWhileStatement': {
        const testRaw = sliceRaw(node.test as AstNode);
        const bodyNode = node.body as AstNode;
        const bodyStmts =
          bodyNode.type === 'BlockStatement' ? ((bodyNode.body as AstNode[]) || []) : [bodyNode];
        const innerBody = instrumentStatements(bodyStmts, visibleVars);
        return `do {\n__step(${origLine}, ${scopeFn});\n${innerBody}\n} while (${testRaw});`;
      }

      default:
        return `__step(${origLine}, ${scopeFn});\n${sliceRaw(node)}`;
    }
  }

  function instrumentStatements(stmts: AstNode[], outerVars: string[]): string {
    const scopeSet = new Set<string>(outerVars);
    collectDirectDecls(stmts, scopeSet);
    const activeVars = Array.from(scopeSet);
    return stmts.map((stmt) => instrumentStatement(stmt, activeVars)).filter(Boolean).join('\n');
  }

  return instrumentStatements(ast.body, []);
}

const DEBUG_TRACER_HELPERS = `
const __MAX_STEPS = 3000;
const __steps = [];
const __traceEvents = [];
let __truncated = false;
const __callStack = [{ id: 'f0', name: '<top-level>', line: 1, locals: {} }];
let __frameSeq = 1;
let __prevLocals = {};
let __eventSeq = 1;
const __runId = 'run-' + Date.now();

function __enter(name, line, argsFn) {
  const args = argsFn ? argsFn() : {};
  __callStack.push({ id: 'f' + (__frameSeq++), name, line, locals: args });
  __traceEvents.push({
    id: 'ev-' + (__eventSeq++),
    runId: __runId,
    step: __steps.length,
    timestamp: Date.now(),
    type: name === 'dfs' || name === 'solve' ? 'RECURSION_ENTER' : 'FUNCTION_ENTER',
    line,
    target: name,
    after: args,
  });
}

function __exit() {
  const popped = __callStack.length > 1 ? __callStack.pop() : null;
  if (popped) {
    __traceEvents.push({
      id: 'ev-' + (__eventSeq++),
      runId: __runId,
      step: __steps.length,
      timestamp: Date.now(),
      type: popped.name === 'dfs' || popped.name === 'solve' ? 'RECURSION_EXIT' : 'FUNCTION_EXIT',
      line: popped.line,
      target: popped.name,
    });
  }
}

function __cloneVal(val, depth = 0) {
  if (val === null || val === undefined) return val;
  const t = typeof val;
  if (t === 'number' || t === 'string' || t === 'boolean') return val;
  if (t === 'function') return '[Function]';
  if (depth >= 2) return Array.isArray(val) ? '[Array(' + val.length + ')]' : '[Object]';
  if (Array.isArray(val)) {
    const cap = Math.min(val.length, 48);
    const out = [];
    for (let i = 0; i < cap; i++) out.push(__cloneVal(val[i], depth + 1));
    if (val.length > cap) out.push('... +' + (val.length - cap));
    return out;
  }
  if (t === 'object') {
    const out = {};
    const keys = Object.keys(val);
    const cap = Math.min(keys.length, 24);
    for (let i = 0; i < cap; i++) {
      out[keys[i]] = __cloneVal(val[keys[i]], depth + 1);
    }
    return out;
  }
  return String(val);
}

function __step(line, scopeFn) {
  if (__steps.length >= __MAX_STEPS) {
    __truncated = true;
    throw new Error('__STEP_LIMIT_REACHED__');
  }
  const locals = scopeFn ? scopeFn() : {};
  const topFrame = __callStack[__callStack.length - 1];
  if (topFrame) {
    topFrame.line = line;
    topFrame.locals = locals;
  }
  const changedKeys = [];
  const stepEvents = [{
    id: 'ev-' + (__eventSeq++),
    runId: __runId,
    step: __steps.length,
    timestamp: Date.now(),
    type: 'LINE_EXECUTE',
    line,
  }];
  for (const k of Object.keys(locals)) {
    const prevVal = Object.prototype.hasOwnProperty.call(__prevLocals, k) ? __prevLocals[k] : undefined;
    const prevSer = prevVal !== undefined ? JSON.stringify(prevVal) : undefined;
    const curSer = JSON.stringify(locals[k]);
    if (prevSer !== curSer) {
      changedKeys.push(k);
      stepEvents.push({
        id: 'ev-' + (__eventSeq++),
        runId: __runId,
        step: __steps.length,
        timestamp: Date.now(),
        type: Array.isArray(locals[k]) ? 'ARRAY_WRITE' : 'VARIABLE_UPDATE',
        line,
        target: k,
        before: prevVal,
        after: locals[k],
      });
    }
  }
  for (const ev of stepEvents) __traceEvents.push(ev);
  __prevLocals = locals;
  __steps.push({
    stepIndex: __steps.length,
    line,
    stdout: __stdout,
    callStack: __callStack.map((f) => ({ id: f.id, name: f.name, line: f.line, locals: f.locals })),
    locals,
    changedKeys,
    events: stepEvents,
  });
}
`;

export async function traceCodeInSandbox(
  source: string,
  language: IdeLanguage | string,
  stdin: string,
  timeoutMs = 2500
): Promise<DebugTraceResult> {
  let transpiled;
  try {
    transpiled = transpileSourceToJs(source, language);
  } catch (err) {
    const line = err instanceof TranspileError ? err.line : 1;
    const msg = err instanceof Error ? err.message : 'Syntax error';
    return {
      ok: false,
      steps: [],
      finalStdout: '',
      durationMs: 0,
      truncated: false,
      errorLine: line,
      errorMessage: msg,
    };
  }

  let instrumentedCode: string;
  try {
    instrumentedCode = instrumentJsForDebug(transpiled.jsCode, transpiled.lineMap);
  } catch (err) {
    return {
      ok: false,
      steps: [],
      finalStdout: '',
      durationMs: 0,
      truncated: false,
      errorMessage: err instanceof Error ? err.message : 'Failed to instrument code for debugging',
    };
  }

  const { src: workerSrc } = buildWorkerShell(`${DEBUG_TRACER_HELPERS}\n${instrumentedCode}\nconst __extraEvents = __traceEvents;`);
  const blob = new Blob([workerSrc], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);

  return new Promise<DebugTraceResult>((resolve) => {
    const worker = new Worker(blobUrl);
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        steps: [],
        finalStdout: '',
        durationMs: timeoutMs,
        truncated: true,
        errorMessage: `Debug trace timed out after ${timeoutMs} ms (possible infinite loop).`,
      });
    }, timeoutMs);

    worker.onmessage = (ev) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);

      const data = ev.data as {
        ok: boolean;
        stdout?: string;
        durationMs?: number;
        errorMessage?: string;
        __steps?: DebugStepSnapshot[];
        __truncated?: boolean;
      };

      const steps = Array.isArray(data.__steps) ? data.__steps : [];
      const hitStepLimit = data.errorMessage === '__STEP_LIMIT_REACHED__';
      const events = steps.flatMap((s) => s.events || []);

      resolve({
        ok: data.ok || hitStepLimit,
        runId: `run-${Date.now()}`,
        steps,
        events,
        finalStdout: data.stdout ?? '',
        durationMs: data.durationMs ?? 0,
        truncated: Boolean(data.__truncated || hitStepLimit),
        errorMessage: hitStepLimit ? undefined : data.errorMessage,
        errorLine: !data.ok && !hitStepLimit && steps.length > 0 ? steps[steps.length - 1].line : undefined,
      });
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve({
        ok: false,
        steps: [],
        finalStdout: '',
        durationMs: 0,
        truncated: false,
        errorMessage: err.message || 'Debugger worker error',
      });
    };

    worker.postMessage({ stdin });
  });
}
