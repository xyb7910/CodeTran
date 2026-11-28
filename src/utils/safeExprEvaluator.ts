import { parseExpressionAt } from 'acorn';

type AstNode = {
  type: string;
  [key: string]: unknown;
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function evaluateAst(node: AstNode, scope: Record<string, unknown>, depth = 0): unknown {
  if (depth > 32) {
    throw new Error('Expression nesting too deep');
  }
  switch (node.type) {
    case 'Literal':
      return node.value;

    case 'Identifier': {
      const name = String(node.name);
      if (name === 'undefined') return undefined;
      if (name === 'Infinity') return Infinity;
      if (name === 'NaN') return NaN;
      if (name === 'Math') return Math;
      if (Object.prototype.hasOwnProperty.call(scope, name)) {
        return scope[name];
      }
      return undefined;
    }

    case 'ArrayExpression': {
      const elements = (node.elements as Array<AstNode | null>) || [];
      return elements.map((el) => (el ? evaluateAst(el, scope, depth + 1) : undefined));
    }

    case 'MemberExpression': {
      const obj = evaluateAst(node.object as AstNode, scope, depth + 1);
      if (obj === null || obj === undefined) return undefined;
      let prop: unknown;
      if (node.computed) {
        prop = evaluateAst(node.property as AstNode, scope, depth + 1);
      } else {
        prop = (node.property as AstNode).name;
      }
      const key = String(prop);
      if (FORBIDDEN_KEYS.has(key)) return undefined;
      if (typeof obj === 'object' || typeof obj === 'string' || Array.isArray(obj)) {
        if (key === 'length' && (Array.isArray(obj) || typeof obj === 'string')) {
          return obj.length;
        }
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          return (obj as Record<string, unknown>)[key];
        }
        if (obj === Math && typeof (Math as unknown as Record<string, unknown>)[key] === 'function') {
          return (Math as unknown as Record<string, unknown>)[key];
        }
      }
      return undefined;
    }

    case 'CallExpression': {
      const callee = node.callee as AstNode;
      const args = ((node.arguments as AstNode[]) || []).map((a) => evaluateAst(a, scope, depth + 1));
      if (callee.type === 'Identifier') {
        const name = String(callee.name);
        if (name === 'min' || name === 'Math_min') return Math.min(...args.map(Number));
        if (name === 'max' || name === 'Math_max') return Math.max(...args.map(Number));
        if (name === 'abs') return Math.abs(Number(args[0]));
        if (name === 'len') {
          const v = args[0];
          return Array.isArray(v) || typeof v === 'string'
            ? v.length
            : v && typeof v === 'object'
              ? Object.keys(v).length
              : 0;
        }
      }
      if (callee.type === 'MemberExpression') {
        const obj = evaluateAst(callee.object as AstNode, scope, depth + 1);
        const propName = callee.computed
          ? String(evaluateAst(callee.property as AstNode, scope, depth + 1))
          : String((callee.property as AstNode).name);
        if (FORBIDDEN_KEYS.has(propName)) return undefined;
        if (obj === Math) {
          const fn = (Math as unknown as Record<string, unknown>)[propName];
          if (typeof fn === 'function') return fn(...args);
        }
        if (Array.isArray(obj)) {
          if (propName === 'slice') return obj.slice(Number(args[0] ?? 0), args[1] !== undefined ? Number(args[1]) : undefined);
          if (propName === 'includes') return obj.includes(args[0]);
          if (propName === 'join') return obj.join(args[0] !== undefined ? String(args[0]) : ',');
        }
      }
      throw new Error('Unsupported function call in watch expression');
    }

    case 'UnaryExpression': {
      const arg = evaluateAst(node.argument as AstNode, scope, depth + 1);
      switch (node.operator) {
        case '+':
          return +Number(arg);
        case '-':
          return -Number(arg);
        case '!':
          return !arg;
        case '~':
          return ~Number(arg);
        case 'typeof':
          return typeof arg;
        default:
          return undefined;
      }
    }

    case 'BinaryExpression': {
      const l = evaluateAst(node.left as AstNode, scope, depth + 1);
      const r = evaluateAst(node.right as AstNode, scope, depth + 1);
      switch (node.operator) {
        case '+':
          return typeof l === 'string' || typeof r === 'string'
            ? `${String(l)}${String(r)}`
            : Number(l) + Number(r);
        case '-':
          return Number(l) - Number(r);
        case '*':
          return Number(l) * Number(r);
        case '/':
          return Number(l) / Number(r);
        case '%':
          return Number(l) % Number(r);
        case '**':
          return Number(l) ** Number(r);
        case '<<':
          return Number(l) << Number(r);
        case '>>':
          return Number(l) >> Number(r);
        case '&':
          return Number(l) & Number(r);
        case '|':
          return Number(l) | Number(r);
        case '^':
          return Number(l) ^ Number(r);
        case '==':
          return l == r;
        case '!=':
          return l != r;
        case '===':
          return l === r;
        case '!==':
          return l !== r;
        case '<':
          return Number(l) < Number(r);
        case '<=':
          return Number(l) <= Number(r);
        case '>':
          return Number(l) > Number(r);
        case '>=':
          return Number(l) >= Number(r);
        default:
          return undefined;
      }
    }

    case 'LogicalExpression': {
      const l = evaluateAst(node.left as AstNode, scope, depth + 1);
      if (node.operator === '&&') return l ? evaluateAst(node.right as AstNode, scope, depth + 1) : l;
      if (node.operator === '||') return l ? l : evaluateAst(node.right as AstNode, scope, depth + 1);
      if (node.operator === '??') return l ?? evaluateAst(node.right as AstNode, scope, depth + 1);
      return undefined;
    }

    case 'ConditionalExpression': {
      const test = evaluateAst(node.test as AstNode, scope, depth + 1);
      return test
        ? evaluateAst(node.consequent as AstNode, scope, depth + 1)
        : evaluateAst(node.alternate as AstNode, scope, depth + 1);
    }

    case 'ParenthesizedExpression':
      return evaluateAst(node.expression as AstNode, scope, depth + 1);

    default:
      throw new Error(`Unsupported syntax: ${node.type}`);
  }
}

export function evaluateWatchExpression(
  expression: string,
  scope: Record<string, unknown>
): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, error: 'Empty expression' };
  }
  try {
    const ast = parseExpressionAt(trimmed, 0, { ecmaVersion: 2022 }) as unknown as AstNode & {
      end?: number;
    };
    if (typeof ast.end === 'number' && trimmed.slice(ast.end).trim().length > 0) {
      return { ok: false, error: 'Unexpected trailing tokens' };
    }
    const value = evaluateAst(ast, scope);
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid expression',
    };
  }
}
