import { Completion, CompletionContext, CompletionResult, CompletionSource, snippetCompletion } from '@codemirror/autocomplete';
import { IdeLanguage } from '../types/ideDebug';

type CppContainerKind = 'vector' | 'string' | 'pair' | 'map' | 'set' | 'queue' | 'pq' | 'stack' | 'deque' | 'unknown';

interface ParsedSymbols {
  completions: Completion[];
  varContainerTypes: Map<string, CppContainerKind>;
}

const CPP_KEYWORDS: Completion[] = [
  { label: 'int', type: 'keyword', detail: '32-bit integer' },
  { label: 'long long', type: 'keyword', detail: '64-bit integer' },
  { label: 'unsigned long long', type: 'keyword', detail: 'unsigned 64-bit integer' },
  { label: 'double', type: 'keyword', detail: '64-bit float' },
  { label: 'bool', type: 'keyword', detail: 'boolean' },
  { label: 'char', type: 'keyword', detail: 'character' },
  { label: 'void', type: 'keyword', detail: 'void type' },
  { label: 'auto', type: 'keyword', detail: 'type deduction' },
  { label: 'const', type: 'keyword', detail: 'constant qualifier' },
  { label: 'constexpr', type: 'keyword', detail: 'compile-time constant' },
  { label: 'using', type: 'keyword', detail: 'type alias / namespace' },
  { label: 'namespace', type: 'keyword', detail: 'namespace declaration' },
  { label: 'struct', type: 'keyword', detail: 'struct definition' },
  { label: 'class', type: 'keyword', detail: 'class definition' },
  { label: 'return', type: 'keyword', detail: 'return from function' },
  { label: 'break', type: 'keyword', detail: 'exit loop/switch' },
  { label: 'continue', type: 'keyword', detail: 'next iteration' },
  { label: 'while', type: 'keyword', detail: 'while loop' },
  { label: 'for', type: 'keyword', detail: 'for loop' },
  { label: 'if', type: 'keyword', detail: 'conditional' },
  { label: 'else', type: 'keyword', detail: 'else branch' },
  { label: 'switch', type: 'keyword', detail: 'switch statement' },
  { label: 'sizeof', type: 'keyword', detail: 'byte size operator' },
  { label: 'nullptr', type: 'constant', detail: 'null pointer' },
  { label: 'true', type: 'constant', detail: 'boolean true' },
  { label: 'false', type: 'constant', detail: 'boolean false' },
  { label: 'INT_MAX', type: 'constant', detail: '2147483647' },
  { label: 'INT_MIN', type: 'constant', detail: '-2147483648' },
  { label: 'LLONG_MAX', type: 'constant', detail: '9e18 (64-bit max)' },
];

const CPP_STL_TYPES_AND_IO: Completion[] = [
  { label: 'cin', type: 'variable', detail: 'std::istream', info: '标准输入流，例如 cin >> n;' },
  { label: 'cout', type: 'variable', detail: 'std::ostream', info: '标准输出流，例如 cout << ans << "\\n";' },
  { label: 'endl', type: 'constant', detail: 'newline + flush' },
  { label: 'fixed', type: 'constant', detail: 'std::fixed float format' },
  snippetCompletion('setprecision(${1:6})', {
    label: 'setprecision',
    type: 'function',
    detail: 'std::setprecision(n)',
    info: '设置浮点数输出精度，常与 fixed 联用',
  }),
  snippetCompletion('vector<${1:int}> ${2:a}(${3:n});', {
    label: 'vector',
    type: 'type',
    detail: 'std::vector<T>',
    info: '动态数组容器，支持 O(1) 随机访问与尾部 push_back',
  }),
  snippetCompletion('vector<vector<${1:int}>> ${2:g}(${3:n});', {
    label: 'vector2d',
    type: 'type',
    detail: '2D std::vector',
    info: '二维动态数组 / 邻接表模板',
  }),
  snippetCompletion('pair<${1:int}, ${2:int}>', {
    label: 'pair',
    type: 'type',
    detail: 'std::pair<A, B>',
    info: '二元组 (.first, .second)',
  }),
  { label: 'string', type: 'type', detail: 'std::string' },
  snippetCompletion('priority_queue<${1:int}>', {
    label: 'priority_queue',
    type: 'type',
    detail: 'std::priority_queue<T>',
    info: '优先队列（默认大根堆）',
  }),
  snippetCompletion('priority_queue<${1:int}, vector<${1:int}>, greater<${1:int}>>', {
    label: 'min_heap',
    type: 'type',
    detail: 'min priority_queue',
    info: '小根堆优先队列',
  }),
  snippetCompletion('unordered_map<${1:int}, ${2:int}>', {
    label: 'unordered_map',
    type: 'type',
    detail: 'hash map O(1)',
  }),
  snippetCompletion('unordered_set<${1:int}>', {
    label: 'unordered_set',
    type: 'type',
    detail: 'hash set O(1)',
  }),
  snippetCompletion('map<${1:int}, ${2:int}>', {
    label: 'map',
    type: 'type',
    detail: 'std::map<K, V> O(log N)',
  }),
  snippetCompletion('set<${1:int}>', {
    label: 'set',
    type: 'type',
    detail: 'std::set<T> O(log N)',
  }),
  { label: 'deque', type: 'type', detail: 'std::deque<T>' },
  { label: 'queue', type: 'type', detail: 'std::queue<T>' },
  { label: 'stack', type: 'type', detail: 'std::stack<T>' },
  { label: 'bitset', type: 'type', detail: 'std::bitset<N>' },
  { label: 'array', type: 'type', detail: 'std::array<T, N>' },
  { label: 'tuple', type: 'type', detail: 'std::tuple<...>' },
];

const CPP_ALGO_FUNCS: Completion[] = [
  snippetCompletion('sort(${1:a}.begin(), ${1:a}.end());', {
    label: 'sort',
    type: 'function',
    detail: 'sort(begin, end)',
    info: '升序排序，平均复杂度 O(N log N)',
  }),
  snippetCompletion('stable_sort(${1:a}.begin(), ${1:a}.end());', {
    label: 'stable_sort',
    type: 'function',
    detail: 'stable_sort(begin, end)',
  }),
  snippetCompletion('lower_bound(${1:a}.begin(), ${1:a}.end(), ${2:x})', {
    label: 'lower_bound',
    type: 'function',
    detail: 'first >= x (O(log N))',
    info: '在有序区间中二分查找第一个大于等于 x 的元素位置',
  }),
  snippetCompletion('upper_bound(${1:a}.begin(), ${1:a}.end(), ${2:x})', {
    label: 'upper_bound',
    type: 'function',
    detail: 'first > x (O(log N))',
    info: '在有序区间中二分查找第一个严格大于 x 的元素位置',
  }),
  snippetCompletion('binary_search(${1:a}.begin(), ${1:a}.end(), ${2:x})', {
    label: 'binary_search',
    type: 'function',
    detail: 'exists in sorted range',
  }),
  snippetCompletion('reverse(${1:a}.begin(), ${1:a}.end());', {
    label: 'reverse',
    type: 'function',
    detail: 'reverse(begin, end)',
  }),
  snippetCompletion('unique(${1:a}.begin(), ${1:a}.end())', {
    label: 'unique',
    type: 'function',
    detail: 'remove adjacent duplicates',
  }),
  snippetCompletion('fill(${1:a}.begin(), ${1:a}.end(), ${2:0});', {
    label: 'fill',
    type: 'function',
    detail: 'fill(begin, end, val)',
  }),
  snippetCompletion('memset(${1:a}, ${2:0}, sizeof(${1:a}));', {
    label: 'memset',
    type: 'function',
    detail: 'memset(ptr, val, bytes)',
    info: '按字节填充数组（常用于 0 或 -1 或 0x3f）',
  }),
  snippetCompletion('max(${1:a}, ${2:b})', { label: 'max', type: 'function', detail: 'max(a, b)' }),
  snippetCompletion('min(${1:a}, ${2:b})', { label: 'min', type: 'function', detail: 'min(a, b)' }),
  snippetCompletion('swap(${1:a}, ${2:b});', { label: 'swap', type: 'function', detail: 'swap(a, b)' }),
  snippetCompletion('abs(${1:x})', { label: 'abs', type: 'function', detail: 'abs(x)' }),
  snippetCompletion('sqrt(${1:x})', { label: 'sqrt', type: 'function', detail: 'sqrt(x)' }),
  snippetCompletion('pow(${1:base}, ${2:exp})', { label: 'pow', type: 'function', detail: 'pow(base, exp)' }),
  snippetCompletion('gcd(${1:a}, ${2:b})', { label: 'gcd', type: 'function', detail: 'std::gcd(a, b) (C++17)' }),
  snippetCompletion('lcm(${1:a}, ${2:b})', { label: 'lcm', type: 'function', detail: 'std::lcm(a, b) (C++17)' }),
  snippetCompletion('make_pair(${1:a}, ${2:b})', { label: 'make_pair', type: 'function', detail: 'make_pair(a, b)' }),
  snippetCompletion('getline(cin, ${1:s});', { label: 'getline', type: 'function', detail: 'getline(cin, s)' }),
  snippetCompletion('printf("${1:%d\\n}", ${2:ans});', { label: 'printf', type: 'function', detail: 'printf(fmt, ...)' }),
  snippetCompletion('scanf("${1:%d}", &${2:n});', { label: 'scanf', type: 'function', detail: 'scanf(fmt, &...)' }),
  { label: 'stoi', type: 'function', detail: 'stoi(str) -> int' },
  { label: 'stoll', type: 'function', detail: 'stoll(str) -> long long' },
  { label: 'to_string', type: 'function', detail: 'to_string(num)' },
  { label: 'next_permutation', type: 'function', detail: 'next_permutation(begin, end)' },
  { label: '__builtin_popcount', type: 'function', detail: 'count 1-bits (int)' },
  { label: '__builtin_popcountll', type: 'function', detail: 'count 1-bits (long long)' },
  { label: 'accumulate', type: 'function', detail: 'accumulate(begin, end, init)' },
  { label: 'nth_element', type: 'function', detail: 'nth_element(begin, nth, end)' },
];

const CPP_SNIPPETS: Completion[] = [
  snippetCompletion(
    '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\tios::sync_with_stdio(false);\n\tcin.tie(nullptr);\n\t${0}\n\treturn 0;\n}',
    {
      label: 'main',
      type: 'snippet',
      detail: '竞赛主程序模板 (Fast I/O)',
      boost: 15,
    }
  ),
  snippetCompletion('for (int ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n\t${0}\n}', {
    label: 'fori',
    type: 'snippet',
    detail: 'for (0 .. n-1)',
    boost: 12,
  }),
  snippetCompletion('for (int ${1:i} = 1; ${1:i} <= ${2:n}; ++${1:i}) {\n\t${0}\n}', {
    label: 'for1',
    type: 'snippet',
    detail: 'for (1 .. n)',
    boost: 10,
  }),
  snippetCompletion('for (int ${1:i} = ${2:n}; ${1:i} >= ${3:1}; --${1:i}) {\n\t${0}\n}', {
    label: 'ford',
    type: 'snippet',
    detail: 'for (n .. 1 倒序)',
  }),
  snippetCompletion('for (auto &${1:x} : ${2:a}) {\n\t${0}\n}', {
    label: 'fora',
    type: 'snippet',
    detail: 'range-based for (auto &x : a)',
  }),
  snippetCompletion('ios::sync_with_stdio(false);\ncin.tie(nullptr);', {
    label: 'fastio',
    type: 'snippet',
    detail: '关闭 cin/cout 同步加速',
  }),
  snippetCompletion('freopen("${1:problem}.in", "r", stdin);\nfreopen("${1:problem}.out", "w", stdout);', {
    label: 'freopen_oi',
    type: 'snippet',
    detail: 'OI 文件读写重定向',
  }),
  snippetCompletion('${1:a}.begin(), ${1:a}.end()', {
    label: 'all',
    type: 'snippet',
    detail: 'a.begin(), a.end()',
  }),
  snippetCompletion('using ll = long long;', {
    label: 'll',
    type: 'snippet',
    detail: 'using ll = long long;',
  }),
  snippetCompletion('using pii = pair<int, int>;', {
    label: 'pii',
    type: 'snippet',
    detail: 'using pii = pair<int, int>;',
  }),
  snippetCompletion('int ${1:l} = ${2:0}, ${3:r} = ${4:n};', {
    label: 'binsearch',
    type: 'snippet',
    detail: '二分查找模板',
    apply: (view, _comp, from, to) => {
      const tpl =
        'int l = 0, r = n - 1, ans = -1;\nwhile (l <= r) {\n\tint mid = l + (r - l) / 2;\n\tif (check(mid)) {\n\t\tans = mid;\n\t\tr = mid - 1;\n\t} else {\n\t\tl = mid + 1;\n\t}\n}';
      view.dispatch({ changes: { from, to, insert: tpl } });
    },
  }),
  snippetCompletion('cout << ${1:ans} << \'\\n\';', {
    label: 'coutln',
    type: 'snippet',
    detail: 'cout << ans << "\\n"',
  }),
  snippetCompletion('cin >> ${1:n};', {
    label: 'cinr',
    type: 'snippet',
    detail: 'cin >> n;',
  }),
];

const CPP_PREPROCESSOR: Completion[] = [
  { label: '#include <bits/stdc++.h>', type: 'keyword', detail: '万能头文件 (GCC)', boost: 20 },
  { label: '#include <iostream>', type: 'keyword', detail: 'cin / cout' },
  { label: '#include <vector>', type: 'keyword', detail: 'std::vector' },
  { label: '#include <algorithm>', type: 'keyword', detail: 'sort / lower_bound / max' },
  { label: '#include <string>', type: 'keyword', detail: 'std::string' },
  { label: '#include <queue>', type: 'keyword', detail: 'queue / priority_queue' },
  { label: '#include <map>', type: 'keyword', detail: 'std::map' },
  { label: '#include <unordered_map>', type: 'keyword', detail: 'std::unordered_map' },
  { label: '#include <set>', type: 'keyword', detail: 'std::set' },
  { label: '#include <cstring>', type: 'keyword', detail: 'memset / memcpy' },
  { label: '#include <cmath>', type: 'keyword', detail: 'sqrt / pow / abs' },
  { label: '#include <iomanip>', type: 'keyword', detail: 'fixed / setprecision' },
  snippetCompletion('#define ${1:NAME} ${2:VALUE}', {
    label: '#define',
    type: 'keyword',
    detail: '宏定义',
  }),
  { label: '#ifdef ONLINE_JUDGE', type: 'keyword', detail: '评测机条件编译' },
  { label: '#ifndef ONLINE_JUDGE', type: 'keyword', detail: '本地调试条件编译' },
];

const CPP_MEMBERS: Array<Completion & { containers?: CppContainerKind[] }> = [
  { label: 'push_back', type: 'method', detail: '(val) 尾部追加元素', apply: 'push_back(', containers: ['vector', 'string', 'deque'] },
  { label: 'emplace_back', type: 'method', detail: '(args...) 原地构造追加', apply: 'emplace_back(', containers: ['vector', 'deque'] },
  { label: 'pop_back', type: 'method', detail: '() 删除末尾元素', apply: 'pop_back()', containers: ['vector', 'string', 'deque'] },
  { label: 'size', type: 'method', detail: '() 返回元素个数', apply: 'size()', containers: ['vector', 'string', 'map', 'set', 'queue', 'pq', 'stack', 'deque'] },
  { label: 'empty', type: 'method', detail: '() 判断是否为空', apply: 'empty()', containers: ['vector', 'string', 'map', 'set', 'queue', 'pq', 'stack', 'deque'] },
  { label: 'clear', type: 'method', detail: '() 清空容器', apply: 'clear()', containers: ['vector', 'string', 'map', 'set', 'deque'] },
  { label: 'begin', type: 'method', detail: '() 起始迭代器', apply: 'begin()', containers: ['vector', 'string', 'map', 'set', 'deque'] },
  { label: 'end', type: 'method', detail: '() 末尾迭代器', apply: 'end()', containers: ['vector', 'string', 'map', 'set', 'deque'] },
  { label: 'front', type: 'method', detail: '() 首元素引用', apply: 'front()', containers: ['vector', 'string', 'queue', 'deque'] },
  { label: 'back', type: 'method', detail: '() 尾元素引用', apply: 'back()', containers: ['vector', 'string', 'deque'] },
  { label: 'resize', type: 'method', detail: '(n, val) 调整大小', apply: 'resize(', containers: ['vector', 'string'] },
  { label: 'assign', type: 'method', detail: '(n, val) 重新赋值', apply: 'assign(', containers: ['vector', 'string'] },
  { label: 'push', type: 'method', detail: '(val) 入队/入栈', apply: 'push(', containers: ['queue', 'pq', 'stack'] },
  { label: 'pop', type: 'method', detail: '() 出队/出栈', apply: 'pop()', containers: ['queue', 'pq', 'stack'] },
  { label: 'top', type: 'method', detail: '() 栈顶/堆顶元素', apply: 'top()', containers: ['pq', 'stack'] },
  { label: 'insert', type: 'method', detail: '(val) 插入元素', apply: 'insert(', containers: ['map', 'set', 'vector'] },
  { label: 'erase', type: 'method', detail: '(key / it) 删除元素', apply: 'erase(', containers: ['map', 'set', 'vector', 'string'] },
  { label: 'find', type: 'method', detail: '(key) 查找元素', apply: 'find(', containers: ['map', 'set', 'string'] },
  { label: 'count', type: 'method', detail: '(key) 计数 0 或 1', apply: 'count(', containers: ['map', 'set'] },
  { label: 'lower_bound', type: 'method', detail: '(key) 首个 >= key', apply: 'lower_bound(', containers: ['map', 'set'] },
  { label: 'upper_bound', type: 'method', detail: '(key) 首个 > key', apply: 'upper_bound(', containers: ['map', 'set'] },
  { label: 'substr', type: 'method', detail: '(pos, len) 截取子串', apply: 'substr(', containers: ['string'] },
  { label: 'length', type: 'method', detail: '() 字符串长度', apply: 'length()', containers: ['string'] },
  { label: 'c_str', type: 'method', detail: '() C 风格字符串', apply: 'c_str()', containers: ['string'] },
  { label: 'first', type: 'property', detail: 'pair 第一个成员', containers: ['pair'] },
  { label: 'second', type: 'property', detail: 'pair 第二个成员', containers: ['pair'] },
];

const PYTHON_COMPLETIONS: Completion[] = [
  snippetCompletion('import sys\ninput = sys.stdin.readline\n\ndef solve():\n\t${0}\n\nif __name__ == "__main__":\n\tsolve()', {
    label: 'main',
    type: 'snippet',
    detail: 'Python 竞赛快速输入模板',
    boost: 15,
  }),
  snippetCompletion('for ${1:i} in range(${2:n}):\n\t${0}', {
    label: 'fori',
    type: 'snippet',
    detail: 'for i in range(n):',
    boost: 12,
  }),
  snippetCompletion('list(map(int, input().split()))', {
    label: 'readlist',
    type: 'snippet',
    detail: '读取一行整数列表',
    boost: 10,
  }),
  snippetCompletion('int(input())', {
    label: 'readint',
    type: 'snippet',
    detail: '读取单个整数',
  }),
  { label: 'sys.stdin.readline', type: 'function', detail: '快速读入一行' },
  { label: 'sys.setrecursionlimit', type: 'function', detail: '设置递归深度上限' },
  { label: 'bisect_left', type: 'function', detail: 'from bisect import bisect_left' },
  { label: 'bisect_right', type: 'function', detail: 'from bisect import bisect_right' },
  { label: 'heappush', type: 'function', detail: 'from heapq import heappush' },
  { label: 'heappop', type: 'function', detail: 'from heapq import heappop' },
  { label: 'deque', type: 'type', detail: 'from collections import deque' },
  { label: 'defaultdict', type: 'type', detail: 'from collections import defaultdict' },
  { label: 'Counter', type: 'type', detail: 'from collections import Counter' },
  { label: 'lru_cache', type: 'function', detail: 'from functools import lru_cache' },
  { label: 'enumerate', type: 'function', detail: 'enumerate(iterable, start=0)' },
  { label: 'sorted', type: 'function', detail: 'sorted(iterable, key=..., reverse=...)' },
  { label: 'range', type: 'function', detail: 'range(start, stop, step)' },
  { label: 'print', type: 'function', detail: 'print(*objects, sep=" ", end="\\n")' },
];

const JS_COMPLETIONS: Completion[] = [
  snippetCompletion('for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}', {
    label: 'fori',
    type: 'snippet',
    detail: 'for loop',
    boost: 12,
  }),
  snippetCompletion('console.log(${1:ans});', {
    label: 'log',
    type: 'snippet',
    detail: 'console.log(...)',
  }),
  { label: 'Array.from', type: 'function', detail: 'Array.from({ length: n }, () => ...)' },
  { label: 'Math.max', type: 'function', detail: 'Math.max(...)' },
  { label: 'Math.min', type: 'function', detail: 'Math.min(...)' },
  { label: 'Math.floor', type: 'function', detail: 'Math.floor(x)' },
  { label: 'Map', type: 'type', detail: 'new Map()' },
  { label: 'Set', type: 'type', detail: 'new Set()' },
  { label: 'BigInt', type: 'function', detail: '64+ bit integer' },
  { label: 'parseInt', type: 'function', detail: 'parseInt(str, 10)' },
];

function inferCppContainer(typeText: string): CppContainerKind {
  const t = typeText.toLowerCase();
  if (t.includes('priority_queue')) return 'pq';
  if (t.includes('deque')) return 'deque';
  if (t.includes('queue')) return 'queue';
  if (t.includes('stack')) return 'stack';
  if (t.includes('vector')) return 'vector';
  if (t.includes('string')) return 'string';
  if (t.includes('pair')) return 'pair';
  if (t.includes('map')) return 'map';
  if (t.includes('set')) return 'set';
  return 'unknown';
}

function extractDocumentSymbols(docText: string, lang: string): ParsedSymbols {
  const seen = new Set<string>();
  const completions: Completion[] = [];
  const varContainerTypes = new Map<string, CppContainerKind>();

  const addSymbol = (label: string, type: string, detail: string, boost = 25) => {
    if (!label || label.length < 2 || seen.has(`${type}:${label}`)) return;
    seen.add(`${type}:${label}`);
    completions.push({ label, type, detail, boost });
  };

  if (lang === 'python') {
    const defRe = /^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/gm;
    let m: RegExpExecArray | null;
    while ((m = defRe.exec(docText)) !== null) {
      addSymbol(m[1], 'function', `def (${m[2].trim()})`, 30);
    }
    const assignRe = /^\s*([A-Za-z_]\w*)\s*=/gm;
    while ((m = assignRe.exec(docText)) !== null) {
      addSymbol(m[1], 'variable', 'local variable', 22);
    }
  } else if (lang === 'javascript' || lang === 'typescript') {
    const fnRe = /\bfunction\s+([A-Za-z_$]\w*)\s*\(([^)]*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = fnRe.exec(docText)) !== null) {
      addSymbol(m[1], 'function', `(${m[2].trim()})`, 30);
    }
    const varRe = /\b(?:const|let|var)\s+([A-Za-z_$]\w*)/g;
    while ((m = varRe.exec(docText)) !== null) {
      addSymbol(m[1], 'variable', 'variable', 22);
    }
  } else {
    // C / C++
    const defRe = /^#define\s+([A-Za-z_]\w*)(?:\s+(.+))?$/gm;
    let m: RegExpExecArray | null;
    while ((m = defRe.exec(docText)) !== null) {
      addSymbol(m[1], 'constant', `#define ${(m[2] || '').trim().slice(0, 24)}`, 28);
    }

    const structRe = /\b(?:struct|class)\s+([A-Za-z_]\w*)/g;
    while ((m = structRe.exec(docText)) !== null) {
      addSymbol(m[1], 'class', 'struct', 28);
    }

    const fnRe =
      /(?:^|\n)\s*(?:inline\s+)?(?:static\s+)?(?:const\s+)?(?:unsigned\s+)?(long\s+long|long|int|double|float|bool|char|string|void|auto)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:\{|$)/g;
    while ((m = fnRe.exec(docText)) !== null) {
      const ret = m[1];
      const fnName = m[2];
      const params = m[3].trim();
      if (fnName !== 'main' && fnName !== 'if' && fnName !== 'for' && fnName !== 'while') {
        addSymbol(fnName, 'function', `${ret} (${params})`, 32);
      }
      // Extract parameter names too
      if (params) {
        for (const p of params.split(',')) {
          const tokens = p.replace(/[&*=].*$/, '').trim().split(/\s+/);
          const pName = tokens[tokens.length - 1];
          if (pName && /^[A-Za-z_]\w*$/.test(pName)) {
            addSymbol(pName, 'variable', `param ${tokens.slice(0, -1).join(' ') || 'auto'}`, 26);
          }
        }
      }
    }

    // Container declarations: vector<int> dp, pair<int,int> p, map<...> mp, etc.
    const containerRe =
      /\b((?:std::)?(?:vector|string|pair|priority_queue|unordered_map|unordered_set|map|set|queue|stack|deque)(?:\s*<[^;{}()\n]+>)?)\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)/g;
    while ((m = containerRe.exec(docText)) !== null) {
      const rawType = m[1].trim();
      const kind = inferCppContainer(rawType);
      const namesPart = m[2];
      for (const piece of namesPart.split(',')) {
        const cleanName = piece.trim().split(/[\s=([]/)[0];
        if (cleanName && /^[A-Za-z_]\w*$/.test(cleanName)) {
          varContainerTypes.set(cleanName, kind);
          addSymbol(cleanName, 'variable', rawType, 26);
        }
      }
    }

    // Scalar variable declarations: int num1, num2; long long ans = 0;
    const scalarRe =
      /\b(?:const\s+)?(?:unsigned\s+)?(long\s+long|long|int|double|float|bool|char|auto)\s+([^;()\n]+);/g;
    while ((m = scalarRe.exec(docText)) !== null) {
      const typeName = m[1].trim();
      const body = m[2];
      for (const piece of body.split(',')) {
        const cleanName = piece.trim().split(/[\s=([]/)[0];
        if (cleanName && /^[A-Za-z_]\w*$/.test(cleanName)) {
          addSymbol(cleanName, 'variable', typeName, 26);
        }
      }
    }
  }

  return { completions, varContainerTypes };
}

export function createIdeCompletionSource(lang: IdeLanguage | 'text' | 'markdown' | 'json'): CompletionSource[] {
  const isCpp = ['c11', 'cpp11', 'cpp14', 'cpp17', 'cpp20', 'cpp23'].includes(lang);

  if (isCpp) {
    const cppSource: CompletionSource = (ctx: CompletionContext): CompletionResult | null => {
      const docText = ctx.state.doc.toString();
      const { completions: localSymbols, varContainerTypes } = extractDocumentSymbols(docText, 'cpp');

      // 1. Preprocessor after '#'
      const hashMatch = ctx.matchBefore(/#[A-Za-z_<>./]*$/);
      if (hashMatch) {
        return {
          from: hashMatch.from,
          options: CPP_PREPROCESSOR,
          validFor: /^#[A-Za-z_<>./]*$/,
        };
      }

      // 2. Member completion after '.' or '->'
      const memberMatch = ctx.matchBefore(/([A-Za-z_]\w*)(?:\.|->)\w*$/);
      if (memberMatch) {
        const dotIdx = Math.max(memberMatch.text.lastIndexOf('.'), memberMatch.text.lastIndexOf('->'));
        const opLen = memberMatch.text.includes('->') && memberMatch.text.lastIndexOf('->') === dotIdx ? 2 : 1;
        const varName = memberMatch.text.slice(0, dotIdx);
        const kind = varContainerTypes.get(varName) || 'unknown';
        const options = CPP_MEMBERS.map((m) => ({
          ...m,
          boost: kind !== 'unknown' && m.containers?.includes(kind) ? 35 : 0,
        }));
        return {
          from: memberMatch.from + dotIdx + opLen,
          options,
          validFor: /^\w*$/,
        };
      }

      // 3. std:: prefix
      const stdMatch = ctx.matchBefore(/std::\w*$/);
      if (stdMatch) {
        return {
          from: stdMatch.from + 5,
          options: [...CPP_STL_TYPES_AND_IO, ...CPP_ALGO_FUNCS],
          validFor: /^\w*$/,
        };
      }

      // 4. General identifier / keyword / STL / snippet completion
      const word = ctx.matchBefore(/\w+/);
      if (!word && !ctx.explicit) return null;

      return {
        from: word ? word.from : ctx.pos,
        options: [
          ...localSymbols,
          ...CPP_SNIPPETS,
          ...CPP_STL_TYPES_AND_IO,
          ...CPP_ALGO_FUNCS,
          ...CPP_KEYWORDS,
        ],
        validFor: /^\w*$/,
      };
    };

    return [cppSource];
  }

  if (lang === 'python') {
    const pySource: CompletionSource = (ctx: CompletionContext): CompletionResult | null => {
      const word = ctx.matchBefore(/[A-Za-z_]\w*/);
      if (!word && !ctx.explicit) return null;
      const { completions: localSymbols } = extractDocumentSymbols(ctx.state.doc.toString(), 'python');
      return {
        from: word ? word.from : ctx.pos,
        options: [...localSymbols, ...PYTHON_COMPLETIONS],
        validFor: /^\w*$/,
      };
    };
    return [pySource];
  }

  if (lang === 'javascript' || lang === 'typescript') {
    const jsSource: CompletionSource = (ctx: CompletionContext): CompletionResult | null => {
      const word = ctx.matchBefore(/[A-Za-z_$]\w*/);
      if (!word && !ctx.explicit) return null;
      const { completions: localSymbols } = extractDocumentSymbols(ctx.state.doc.toString(), lang);
      return {
        from: word ? word.from : ctx.pos,
        options: [...localSymbols, ...JS_COMPLETIONS],
        validFor: /^[A-Za-z_$]\w*$/,
      };
    };
    return [jsSource];
  }

  return [];
}
