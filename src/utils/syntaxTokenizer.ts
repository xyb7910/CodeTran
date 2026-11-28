import { IdeThemePreset } from '../constants/ideThemes';
import { IdeLanguage } from '../types/ideDebug';

export interface SyntaxToken {
  text: string;
  color?: string;
  italic?: boolean;
  fontWeight?: number;
}

const CPP_KEYWORDS = new Set([
  'alignas', 'alignof', 'and', 'and_eq', 'asm', 'auto', 'bitand', 'bitor', 'break', 'case',
  'catch', 'class', 'compl', 'concept', 'const', 'consteval', 'constexpr', 'constinit',
  'const_cast', 'continue', 'co_await', 'co_return', 'co_yield', 'decltype', 'default',
  'delete', 'do', 'dynamic_cast', 'else', 'enum', 'explicit', 'export', 'extern', 'for',
  'friend', 'goto', 'if', 'inline', 'mutable', 'namespace', 'new', 'noexcept', 'not',
  'not_eq', 'operator', 'or', 'or_eq', 'private', 'protected', 'public', 'register',
  'reinterpret_cast', 'requires', 'return', 'sizeof', 'static', 'static_assert',
  'static_cast', 'struct', 'switch', 'template', 'this', 'thread_local', 'throw', 'try',
  'typedef', 'typeid', 'typename', 'union', 'using', 'virtual', 'volatile', 'while', 'xor',
]);

const CPP_TYPES = new Set([
  'bool', 'char', 'char8_t', 'char16_t', 'char32_t', 'double', 'float', 'int', 'long',
  'short', 'signed', 'unsigned', 'void', 'wchar_t', 'size_t', 'int64_t', 'uint64_t',
  'int32_t', 'uint32_t', 'i64', 'u64', 'll', 'ull', 'pii', 'vi', 'vvi',
  'std', 'string', 'vector', 'pair', 'map', 'unordered_map', 'set', 'unordered_set',
  'multiset', 'deque', 'queue', 'priority_queue', 'stack', 'bitset', 'array', 'tuple',
  'cin', 'cout', 'cerr', 'endl', 'ios', 'mt19937', 'mt19937_64',
]);

const PY_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class',
  'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return',
  'try', 'while', 'with', 'yield',
]);

const PY_TYPES = new Set([
  'int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'range', 'len', 'print',
  'input', 'min', 'max', 'sum', 'sorted', 'enumerate', 'zip', 'map', 'filter', 'abs', 'pow',
]);

const JS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'finally', 'for',
  'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new',
  'of', 'package', 'private', 'protected', 'public', 'return', 'static', 'super', 'switch',
  'this', 'throw', 'try', 'type', 'typeof', 'var', 'void', 'while', 'with', 'yield',
]);

const JS_TYPES = new Set([
  'Array', 'Map', 'Set', 'Math', 'Number', 'String', 'Boolean', 'Object', 'Promise',
  'BigInt', 'JSON', 'console', 'number', 'string', 'boolean', 'unknown', 'any', 'never',
]);

const BOOL_LITERALS = new Set(['true', 'false', 'nullptr', 'NULL', 'null', 'undefined', 'True', 'False', 'None']);

export function tokenizeCodeLine(
  line: string,
  language: IdeLanguage | string,
  theme: IdeThemePreset
): SyntaxToken[] {
  if (!line) return [{ text: ' ' }];

  const isPy = language === 'python';
  const isJs = language === 'javascript' || language === 'typescript';
  const keywords = isPy ? PY_KEYWORDS : isJs ? JS_KEYWORDS : CPP_KEYWORDS;
  const types = isPy ? PY_TYPES : isJs ? JS_TYPES : CPP_TYPES;

  // C/C++ preprocessor directive line
  if (!isPy && !isJs && /^\s*#/.test(line)) {
    const match = line.match(/^(\s*#\s*[A-Za-z_]\w*)(.*)$/);
    if (match) {
      const tokens: SyntaxToken[] = [
        { text: match[1], color: theme.macro || theme.keyword, fontWeight: 600 },
      ];
      let rest = match[2];
      let trailingComment = '';
      const commentIdx = rest.indexOf('//');
      if (commentIdx !== -1) {
        trailingComment = rest.slice(commentIdx);
        rest = rest.slice(0, commentIdx);
      }
      const incMatch = rest.match(/^(\s*)(<[^>]+>|"[^"]+")(.*)$/);
      if (incMatch) {
        if (incMatch[1]) tokens.push({ text: incMatch[1] });
        tokens.push({ text: incMatch[2], color: theme.string });
        if (incMatch[3]) tokens.push({ text: incMatch[3], color: theme.foreground });
      } else if (rest) {
        if (/^\s*#/.test(rest)) {
          tokens.push({ text: rest, color: theme.foreground });
        } else {
          tokens.push(...tokenizeCodeLine(rest, language, theme));
        }
      }
      if (trailingComment) {
        tokens.push({ text: trailingComment, color: theme.comment, italic: true });
      }
      return tokens;
    }
  }

  const tokens: SyntaxToken[] = [];
  let i = 0;
  const n = line.length;

  const pushPlain = (text: string, color?: string, extra?: Partial<SyntaxToken>) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (
      prev &&
      prev.color === color &&
      prev.italic === extra?.italic &&
      prev.fontWeight === extra?.fontWeight
    ) {
      prev.text += text;
    } else {
      tokens.push({ text, color, ...extra });
    }
  };

  while (i < n) {
    const ch = line[i];

    // Comments
    if ((!isPy && ch === '/' && line[i + 1] === '/') || (isPy && ch === '#')) {
      pushPlain(line.slice(i), theme.comment, { italic: true });
      break;
    }
    if (!isPy && ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      const sliceEnd = end === -1 ? n : end + 2;
      pushPlain(line.slice(i, sliceEnd), theme.comment, { italic: true });
      i = sliceEnd;
      continue;
    }

    // Strings / chars
    if (ch === '"' || ch === "'" || (isJs && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      pushPlain(line.slice(i, j), theme.string);
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
      let j = i;
      while (j < n && /[0-9a-fA-FxXoObB._'uUlLfF]/.test(line[j])) j++;
      pushPlain(line.slice(i, j), theme.number);
      i = j;
      continue;
    }

    // Identifiers / keywords / types / function calls
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (BOOL_LITERALS.has(word)) {
        pushPlain(word, theme.bool || theme.number, { fontWeight: 600 });
      } else if (keywords.has(word)) {
        pushPlain(word, theme.keyword, { fontWeight: 600 });
      } else if (types.has(word)) {
        pushPlain(word, theme.type);
      } else {
        // Check if followed by '(' (ignoring spaces) -> function call
        let k = j;
        while (k < n && line[k] === ' ') k++;
        if (line[k] === '(') {
          pushPlain(word, theme.func);
        } else {
          pushPlain(word, theme.foreground);
        }
      }
      i = j;
      continue;
    }

    // Operators
    if ('+-*/%=<>!&|^~?:'.includes(ch)) {
      pushPlain(ch, theme.operator);
      i++;
      continue;
    }

    // Punctuation / Whitespace
    if ('()[]{},.;'.includes(ch)) {
      pushPlain(ch, theme.punctuation || theme.operator);
      i++;
      continue;
    }

    pushPlain(ch, theme.foreground);
    i++;
  }

  return tokens.length > 0 ? tokens : [{ text: ' ' }];
}
