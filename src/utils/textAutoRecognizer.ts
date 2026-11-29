import {
  BlockType,
  ComplexityBlockData,
  FormulaBlockData,
  KeypointItem,
  ProblemBlockData,
  ProgrammingLanguage,
  SampleCase,
  SolutionBlockData,
  TeachingBlockData,
  TitleBlockData,
} from '../types/workspace';
import { CARBON_LANGUAGES } from '../constants/carbon';
import { parseProblemAuto } from './ojParser';

export interface LanguageDetectionResult {
  language: ProgrammingLanguage;
  confidence: number;
  label: string;
  ext: string;
  signals: string[];
}

export interface RecognizedWorkspaceResult {
  detectedKind: 'full-article' | 'problem-and-samples' | 'code-only' | 'solution-note' | 'mixed';
  recognizedBlocks: BlockType[];
  title?: Partial<TitleBlockData>;
  problem?: Partial<ProblemBlockData>;
  keypoints?: KeypointItem[];
  code?: {
    language: ProgrammingLanguage;
    confidence: number;
    signals: string[];
    fileName: string;
    code: string;
  };
  samples?: SampleCase[];
  formula?: Partial<FormulaBlockData>;
  solution?: Partial<SolutionBlockData>;
  complexity?: Partial<ComplexityBlockData>;
  teaching?: Partial<TeachingBlockData>;
}

const FENCE_LANG_MAP: Record<string, ProgrammingLanguage> = {
  cpp: 'cpp17',
  'c++': 'cpp17',
  cc: 'cpp17',
  cxx: 'cpp17',
  cpp17: 'cpp17',
  cpp20: 'cpp17',
  c: 'c',
  py: 'python',
  python: 'python',
  python3: 'python',
  java: 'java',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'typescript',
  go: 'go',
  golang: 'go',
  rs: 'rust',
  rust: 'rust',
  sql: 'sql',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
  html: 'html',
  xml: 'html',
  css: 'css',
  scss: 'css',
};

interface LangRule {
  lang: ProgrammingLanguage;
  patterns: Array<{ re: RegExp; weight: number; signal: string }>;
}

const LANGUAGE_RULES: LangRule[] = [
  {
    lang: 'cpp17',
    patterns: [
      { re: /#include\s*<bits\/stdc\+\+\.h>/, weight: 45, signal: 'bits/stdc++.h' },
      { re: /#include\s*<(?:iostream|vector|algorithm|queue|map|set|unordered_map|cstring|cmath)>/, weight: 32, signal: 'C++ STL header' },
      { re: /\busing\s+namespace\s+std\s*;/, weight: 35, signal: 'using namespace std' },
      { re: /\b(?:cin|cout)\s*(?:>>|<<)/, weight: 28, signal: 'cin/cout stream' },
      { re: /\bstd::/, weight: 24, signal: 'std::' },
      { re: /\b(?:vector|pair|priority_queue|unordered_map|set)<[^>]+>/, weight: 26, signal: 'STL template' },
      { re: /\b(?:long\s+long|constexpr|nullptr|emplace_back|push_back)\b/, weight: 18, signal: 'C++ keyword' },
    ],
  },
  {
    lang: 'c',
    patterns: [
      { re: /#include\s*<(?:stdio|stdlib|string|math)\.h>/, weight: 34, signal: 'C std header' },
      { re: /\b(?:scanf|printf|malloc|calloc|free)\s*\(/, weight: 24, signal: 'scanf/printf/malloc' },
      { re: /\btypedef\s+struct\b/, weight: 22, signal: 'typedef struct' },
      { re: /\bint\s+main\s*\(/, weight: 12, signal: 'int main()' },
    ],
  },
  {
    lang: 'python',
    patterns: [
      { re: /^\s*def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(?:->\s*[^:]+)?:/m, weight: 36, signal: 'def fn():' },
      { re: /^\s*(?:from\s+\S+\s+import|import\s+[a-zA-Z_]\w*)/m, weight: 26, signal: 'import statement' },
      { re: /\belif\b/, weight: 30, signal: 'elif' },
      { re: /\bprint\s*\(/, weight: 20, signal: 'print()' },
      { re: /\bsys\.stdin\b|\binput\s*\(\)\.split\(/, weight: 28, signal: 'sys.stdin / input().split()' },
      { re: /\brange\s*\(/, weight: 18, signal: 'range()' },
      { re: /\bself\./, weight: 18, signal: 'self.' },
      { re: /\blambda\s+[^:]+:/, weight: 16, signal: 'lambda' },
    ],
  },
  {
    lang: 'java',
    patterns: [
      { re: /\bpublic\s+class\s+\w+/, weight: 38, signal: 'public class' },
      { re: /\bpublic\s+static\s+void\s+main\s*\(\s*String/, weight: 45, signal: 'PSVM' },
      { re: /\bSystem\.out\.print(?:ln)?\s*\(/, weight: 32, signal: 'System.out' },
      { re: /\bimport\s+java\./, weight: 35, signal: 'import java.*' },
      { re: /\b(?:ArrayList|HashMap|Scanner|BufferedReader)\b/, weight: 22, signal: 'Java std class' },
    ],
  },
  {
    lang: 'typescript',
    patterns: [
      { re: /\b(?:interface|type)\s+[A-Z]\w*(?:<[^>]+>)?\s*(?:=|\{)/, weight: 34, signal: 'interface/type' },
      { re: /:\s*(?:number|string|boolean|void|unknown|never|Record<|Array<)/, weight: 30, signal: 'TS type annotation' },
      { re: /\bas\s+(?:const|number|string|Record)/, weight: 22, signal: 'TS type assertion' },
      { re: /\b(?:export|import)\s+type\b/, weight: 28, signal: 'import/export type' },
    ],
  },
  {
    lang: 'javascript',
    patterns: [
      { re: /\b(?:const|let)\s+\w+\s*=\s*(?:\([^)]*\)|[a-zA-Z_]\w*)\s*=>/, weight: 28, signal: 'arrow function' },
      { re: /\bconsole\.log\s*\(/, weight: 26, signal: 'console.log()' },
      { re: /\bfunction\s+[a-zA-Z_]\w*\s*\(/, weight: 22, signal: 'function decl' },
      { re: /\b(?:const|let|var)\s+/, weight: 14, signal: 'const/let' },
      { re: /\b(?:module\.exports|require\(|document\.|window\.)/, weight: 22, signal: 'JS runtime API' },
    ],
  },
  {
    lang: 'go',
    patterns: [
      { re: /^\s*package\s+main\b/m, weight: 42, signal: 'package main' },
      { re: /^\s*func\s+(?:\([^)]+\)\s*)?\w+\s*\(/m, weight: 34, signal: 'func decl' },
      { re: /\bfmt\.(?:Print|Scan)/, weight: 34, signal: 'fmt.*' },
      { re: /:=/, weight: 20, signal: ':= short decl' },
    ],
  },
  {
    lang: 'rust',
    patterns: [
      { re: /\bfn\s+main\s*\(\s*\)/, weight: 42, signal: 'fn main()' },
      { re: /\blet\s+mut\s+/, weight: 34, signal: 'let mut' },
      { re: /\b(?:println!|vec!|eprintln!)/, weight: 34, signal: 'Rust macro!' },
      { re: /\b(?:impl|pub\s+fn|match\s+\w+|Vec<|Option<|Result<)/, weight: 24, signal: 'Rust syntax' },
    ],
  },
  {
    lang: 'sql',
    patterns: [
      { re: /\bSELECT\b[\s\S]{1,160}\bFROM\b/i, weight: 44, signal: 'SELECT ... FROM' },
      { re: /\b(?:CREATE\s+TABLE|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/i, weight: 40, signal: 'SQL DDL/DML' },
      { re: /\b(?:INNER\s+JOIN|LEFT\s+JOIN|GROUP\s+BY|ORDER\s+BY|WHERE)\b/i, weight: 20, signal: 'SQL clause' },
    ],
  },
  {
    lang: 'html',
    patterns: [
      { re: /<!DOCTYPE\s+html>/i, weight: 50, signal: '<!DOCTYPE html>' },
      { re: /<(?:html|head|body|div|span|section|script|style)[\s>]/i, weight: 28, signal: 'HTML tag' },
    ],
  },
  {
    lang: 'css',
    patterns: [
      { re: /[.#]?[a-zA-Z_-][\w-]*\s*\{[^}]*(?:color|background|display|flex|grid|margin|padding|font-size)\s*:/, weight: 36, signal: 'CSS rule' },
      { re: /@(?:media|keyframes|import)\b/, weight: 28, signal: '@media/@keyframes' },
    ],
  },
  {
    lang: 'markdown',
    patterns: [
      { re: /^#{1,4}\s+.+$/m, weight: 18, signal: 'Markdown heading' },
      { re: /\[[^\]]+\]\([^)]+\)/, weight: 18, signal: 'Markdown link' },
      { re: /^\s*[-*]\s+.+$/m, weight: 10, signal: 'Bullet list' },
    ],
  },
];

export function detectProgrammingLanguage(
  code: string,
  hintTag?: string
): LanguageDetectionResult {
  const normalizedHint = (hintTag || '').trim().toLowerCase();
  if (normalizedHint && FENCE_LANG_MAP[normalizedHint]) {
    const lang = FENCE_LANG_MAP[normalizedHint];
    const meta = CARBON_LANGUAGES.find((l) => l.id === lang);
    return {
      language: lang,
      confidence: 98,
      label: meta?.label || lang,
      ext: meta?.ext || 'txt',
      signals: [`fence:${normalizedHint}`],
    };
  }

  const trimmed = code.trim();
  if (!trimmed) {
    const meta = CARBON_LANGUAGES[0];
    return { language: meta.id, confidence: 0, label: meta.label, ext: meta.ext, signals: [] };
  }

  // Check valid JSON first
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      const meta = CARBON_LANGUAGES.find((l) => l.id === 'json')!;
      return {
        language: 'json',
        confidence: 96,
        label: meta.label,
        ext: meta.ext,
        signals: ['Valid JSON'],
      };
    } catch {
      // not valid JSON
    }
  }

  let bestLang: ProgrammingLanguage = 'cpp17';
  let bestScore = 0;
  let bestSignals: string[] = [];

  for (const rule of LANGUAGE_RULES) {
    let score = 0;
    const signals: string[] = [];
    for (const p of rule.patterns) {
      if (p.re.test(trimmed)) {
        score += p.weight;
        signals.push(p.signal);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestLang = rule.lang;
      bestSignals = signals;
    }
  }

  // Disambiguate TypeScript vs JavaScript when both match
  if (bestLang === 'javascript' && /:\s*(?:number|string|boolean|void)\b|\binterface\s+[A-Z]/.test(trimmed)) {
    bestLang = 'typescript';
  }
  // Disambiguate C vs C++ when C headers appear alongside C++ STL
  if (bestLang === 'c' && /#include\s*<(?:iostream|vector|algorithm|bits\/stdc\+\+\.h)>|\busing\s+namespace\s+std\b/.test(trimmed)) {
    bestLang = 'cpp17';
  }

  const meta = CARBON_LANGUAGES.find((l) => l.id === bestLang) || CARBON_LANGUAGES[0];
  const confidence = Math.min(99, Math.max(bestScore > 0 ? 45 : 20, bestScore));

  return {
    language: bestLang,
    confidence,
    label: meta.label,
    ext: meta.ext,
    signals: bestSignals,
  };
}

function looksLikeSourceCodeBlock(text: string): boolean {
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return false;
  const det = detectProgrammingLanguage(text);
  if (det.language !== 'markdown' && det.confidence >= 45 && det.signals.length >= 2) {
    return true;
  }
  const codeLineCount = lines.filter((l) =>
    /[;{}]$|^\s*(?:#include|using\s+namespace|def\s+|class\s+|import\s+|from\s+\S+\s+import|public\s+static|fn\s+main|package\s+main|SELECT\s+|return\s+)/i.test(
      l.trim()
    )
  ).length;
  return codeLineCount / lines.length >= 0.45;
}

function extractSamplesBroad(raw: string): SampleCase[] {
  const samples: SampleCase[] = [];
  const seen = new Set<string>();
  const addSample = (input: string, expectedOutput: string, explanation = '', name?: string) => {
    const cleanIn = input.trim();
    const cleanOut = expectedOutput.trim();
    if (!cleanIn && !cleanOut) return;
    const key = `${cleanIn}\n===\n${cleanOut}`;
    if (seen.has(key)) return;
    seen.add(key);
    samples.push({
      id: `smp-auto-${Date.now()}-${samples.length}`,
      name: name || `识别样例 #${samples.length + 1}`,
      type: 'official',
      input: cleanIn,
      expectedOutput: cleanOut,
      actualOutput: '',
      explanation: explanation.trim(),
      collapsed: false,
    });
  };

  // 1. Luogu / Chinese OJ numbered format: 输入 #1 ... 输出 #1
  const luoguRegex =
    /(?:输入\s*#?\s*(\d*)|样例输入\s*#?\s*(\d*)|输入样例\s*#?\s*(\d*)|Sample\s+Input\s*#?\s*(\d*))\s*[:：]?\s*\n([\s\S]*?)(?=\n\s*(?:输出\s*#?\s*\d*|样例输出\s*#?\s*\d*|输出样例\s*#?\s*\d*|Sample\s+Output\s*#?\s*\d*))\n\s*(?:输出\s*#?\s*\d*|样例输出\s*#?\s*\d*|输出样例\s*#?\s*\d*|Sample\s+Output\s*#?\s*\d*)\s*[:：]?\s*\n([\s\S]*?)(?=\n\s*(?:输入\s*#?\s*\d*|样例输入|输入样例|Sample\s+Input|说明|提示|数据范围|Note|Constraints|解题思路|题解|```|$))/gi;
  let m: RegExpExecArray | null;
  while ((m = luoguRegex.exec(raw)) !== null) {
    const idxStr = m[1] || m[2] || m[3] || m[4];
    addSample(
      m[5].replace(/^```\w*\n?|\n?```$/g, ''),
      m[6].replace(/^```\w*\n?|\n?```$/g, ''),
      '',
      idxStr ? `样例 #${idxStr}` : undefined
    );
  }

  // 2. LeetCode style: 示例 1: 输入：... 输出：... (解释：...)
  const leetRegex =
    /示例\s*(\d*)\s*[:：]?\s*\n?\s*输入\s*[:：]\s*([\s\S]*?)\s*\n?\s*输出\s*[:：]\s*([\s\S]*?)(?=\n\s*(?:解释\s*[:：]|示例\s*\d+|提示|约束|$))/gi;
  while ((m = leetRegex.exec(raw)) !== null) {
    addSample(m[2], m[3], '', m[1] ? `示例 #${m[1]}` : undefined);
  }

  // 3. Fallback to ojParser (Markdown fenced samples / CF plain)
  if (samples.length === 0) {
    const ojParsed = parseProblemAuto(raw);
    for (const s of ojParsed.samples) {
      addSample(s.input, s.expectedOutput);
    }
  }

  // 4. Plain Codeforces/AtCoder Input / Output blocks inside Examples
  if (samples.length === 0) {
    const cfRegex =
      /(?:^|\n)Input\s*\n([\s\S]*?)\nOutput\s*\n([\s\S]*?)(?=\n(?:Input|Note|Explanation|Constraints|Solution|Approach|##)|$)/gi;
    while ((m = cfRegex.exec(raw)) !== null) {
      const inPart = m[1].trim();
      const outPart = m[2].trim();
      // Ensure this wasn't the "Input Format" prose paragraph (sample inputs are usually short/numeric)
      if (inPart.length < 300 && outPart.length < 300 && !/[。，；]/.test(inPart)) {
        addSample(inPart, outPart);
      }
    }
  }

  return samples;
}

const KNOWN_TAG_KEYWORDS: Array<{ re: RegExp; tag: string }> = [
  { re: /动态规划|\bDP\b|背包|状态转移/i, tag: '动态规划' },
  { re: /图论|最短路|Dijkstra|Floyd|Bellman|SPFA|拓扑排序/i, tag: '图论' },
  { re: /贪心|Greedy/i, tag: '贪心' },
  { re: /二分查找|二分答案|Binary Search/i, tag: '二分' },
  { re: /\bDFS\b|深度优先|搜索|回溯/i, tag: 'DFS/搜索' },
  { re: /\bBFS\b|广度优先/i, tag: 'BFS' },
  { re: /线段树|Segment Tree/i, tag: '线段树' },
  { re: /树状数组|Fenwick|BIT\b/i, tag: '树状数组' },
  { re: /并查集|DSU|Union Find/i, tag: '并查集' },
  { re: /前缀和|差分/i, tag: '前缀和/差分' },
  { re: /单调栈|单调队列/i, tag: '单调结构' },
  { re: /双指针|滑动窗口|Two Pointers/i, tag: '双指针' },
  { re: /数论|素数|质数|最大公约数|gcd|快速幂|同余|逆元/i, tag: '数论' },
  { re: /字符串|KMP|Trie|字典树|哈希/i, tag: '字符串' },
  { re: /模拟|Simulation/i, tag: '模拟' },
];

export function recognizeStructuredText(rawInput: string): RecognizedWorkspaceResult {
  const raw = rawInput.replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return {
      detectedKind: 'mixed',
      recognizedBlocks: [],
    };
  }

  // Extract fenced code blocks first
  const fencedCodes: Array<{ langTag: string; code: string; fullMatch: string }> = [];
  const fenceRe = /```([a-zA-Z0-9+#_-]*)\n([\s\S]*?)```/g;
  let fm: RegExpExecArray | null;
  while ((fm = fenceRe.exec(raw)) !== null) {
    const tag = (fm[1] || '').trim().toLowerCase();
    const content = fm[2].trim();
    // Skip empty or pure numeric sample fences
    if (!content) continue;
    const isLikelySample = !tag && /^[\d\s.\-+]+$/.test(content) && content.length < 180;
    if (!isLikelySample) {
      fencedCodes.push({ langTag: tag, code: content, fullMatch: fm[0] });
    }
  }

  // If the entire input is pure source code (no prose headers / fenced markdown)
  const hasProseSignals =
    /题目描述|输入格式|输出格式|解题思路|题解|时间复杂度|空间复杂度|数据范围|示例\s*\d+|输入\s*#\d+|Sample Input|^#{1,3}\s+/im.test(
      raw
    );

  if (fencedCodes.length === 0 && !hasProseSignals && looksLikeSourceCodeBlock(raw)) {
    const langDet = detectProgrammingLanguage(raw);
    return {
      detectedKind: 'code-only',
      recognizedBlocks: ['code'],
      code: {
        language: langDet.language,
        confidence: langDet.confidence,
        signals: langDet.signals,
        fileName: `main.${langDet.ext}`,
        code: raw,
      },
    };
  }

  // Pick main code block (prefer tagged or longest fenced code block; else scan unfenced code snippet)
  let extractedCode: RecognizedWorkspaceResult['code'];
  let textWithoutCode = raw;

  if (fencedCodes.length > 0) {
    const scored = fencedCodes
      .map((fc) => {
        const det = detectProgrammingLanguage(fc.code, fc.langTag);
        return { fc, det, score: det.confidence + Math.min(40, fc.code.split('\n').length * 2) };
      })
      .sort((a, b) => b.score - a.score);
    const best = scored[0];
    extractedCode = {
      language: best.det.language,
      confidence: best.det.confidence,
      signals: best.det.signals,
      fileName: `main.${best.det.ext}`,
      code: best.fc.code,
    };
    for (const fc of fencedCodes) {
      textWithoutCode = textWithoutCode.replace(fc.fullMatch, '\n');
    }
  } else {
    // Attempt to find contiguous unfenced code block (e.g., starts with #include or def or public class)
    const codeStartMatch = raw.match(
      /(?:^|\n)((?:#include\s*<|using\s+namespace\s+std|import\s+\w+|from\s+\w+\s+import|def\s+\w+\(|public\s+class\s+|package\s+main|fn\s+main\(\))[\s\S]+?)(?=\n\s*(?:##|解题思路|题解|时间复杂度|空间复杂度|说明|注意|易错点)|$)/
    );
    if (codeStartMatch) {
      const candidate = codeStartMatch[1].trim();
      const det = detectProgrammingLanguage(candidate);
      if (det.confidence >= 50) {
        extractedCode = {
          language: det.language,
          confidence: det.confidence,
          signals: det.signals,
          fileName: `main.${det.ext}`,
          code: candidate,
        };
        textWithoutCode = raw.replace(codeStartMatch[1], '\n');
      }
    }
  }

  // Extract Title / Metadata
  const codeMatch =
    raw.match(/\b(P\d{4}|B\d{4}|CF\d+[A-Z]\d?|ABC\d+[A-Z]|ARC\d+[A-Z]|AGC\d+[A-Z])\b/i) ||
    raw.match(/(?:力扣|LeetCode)\s*#?\s*(\d+)/i);
  const problemCode = codeMatch
    ? codeMatch[0].replace(/力扣|LeetCode/i, 'LC').replace(/\s+/g, '')
    : undefined;

  let platform: string | undefined;
  if (/洛谷|luogu|\bP\d{4}\b/i.test(raw)) platform = '洛谷';
  else if (/codeforces|\bCF\d+[A-Z]/i.test(raw)) platform = 'Codeforces';
  else if (/atcoder|\b(?:ABC|ARC|AGC)\d+[A-Z]/i.test(raw)) platform = 'AtCoder';
  else if (/力扣|leetcode/i.test(raw)) platform = 'LeetCode';
  else if (/CSP-J/i.test(raw)) platform = 'CSP-J';
  else if (/CSP-S/i.test(raw)) platform = 'CSP-S';
  else if (/NOIP/i.test(raw)) platform = 'NOIP';
  else if (/GESP/i.test(raw)) platform = 'GESP';

  const diffMatch = raw.match(
    /(入门|普及-|普及\/提高-|普及\+\/提高|提高\+\/省选-|省选\/NOI-|NOI\/NOI\+\/CTSC|Easy|Medium|Hard|Div\.\s*[1-4]|\*\d{3,4})/i
  );
  const difficulty = diffMatch ? diffMatch[1] : undefined;

  const detectedTags = KNOWN_TAG_KEYWORDS.filter((k) => k.re.test(raw)).map((k) => k.tag).slice(0, 6);

  const headingTitleMatch =
    raw.match(/^#\s+(.+)$/m) ||
    raw.match(/(?:题目名称|题目标题|标题|Title)\s*[:：]\s*(.+)$/im);
  let problemTitle = headingTitleMatch ? headingTitleMatch[1].trim() : undefined;
  if (!problemTitle) {
    const firstNonEmpty = textWithoutCode
      .split('\n')
      .map((l) => l.trim())
      .find(
        (l) =>
          l.length > 0 &&
          l.length <= 60 &&
          !/^(?:题目描述|输入格式|输出格式|输入输出样例|数据范围|解题思路|题解|时间复杂度|空间复杂度|Input|Output|Examples?|Constraints)/i.test(
            l
          )
      );
    if (firstNonEmpty && (problemCode || hasProseSignals)) {
      problemTitle = firstNonEmpty.replace(/^#+\s*/, '');
    }
  }

  if (extractedCode && problemCode) {
    const ext = CARBON_LANGUAGES.find((l) => l.id === extractedCode!.language)?.ext || 'cpp';
    extractedCode.fileName = `${problemCode}.${ext}`;
  }

  const title: Partial<TitleBlockData> | undefined =
    problemTitle || problemCode || platform || difficulty || detectedTags.length > 0
      ? {
          ...(problemTitle ? { problemTitle } : {}),
          ...(problemCode ? { problemCode } : {}),
          ...(platform ? { platform } : {}),
          ...(difficulty ? { difficulty } : {}),
          ...(detectedTags.length > 0 ? { tags: detectedTags, algorithmName: detectedTags[0] } : {}),
        }
      : undefined;

  // Extract Solution / Approach section
  const solutionMatch = textWithoutCode.match(
    /(?:^|\n)(?:#{1,3}\s*)?(?:解题思路|题解|思路分析|算法思路|做法|解法|Approach|Solution)\s*[:：]?\s*\n([\s\S]*?)(?=\n(?:#{1,3}\s*(?:代码|参考代码|AC\s*代码|复杂度|时空复杂度|易错点|注意事项|总结|Code|Complexity)|时间复杂度|空间复杂度|易错点|坑点)|$)/i
  );
  const solutionMarkdown = solutionMatch ? solutionMatch[1].trim() : '';

  // Extract Complexity
  const timeCompMatch = raw.match(/(?:时间复杂度|Time\s*Complexity)\s*[:：]?\s*\$?([OΩΘ]\([^$\n]+\))\$?/i);
  const spaceCompMatch = raw.match(/(?:空间复杂度|Space\s*Complexity)\s*[:：]?\s*\$?([OΩΘ]\([^$\n]+\))\$?/i);
  const complexity: Partial<ComplexityBlockData> | undefined =
    timeCompMatch || spaceCompMatch
      ? {
          ...(timeCompMatch ? { timeComplexity: timeCompMatch[1].trim() } : {}),
          ...(spaceCompMatch ? { spaceComplexity: spaceCompMatch[1].trim() } : {}),
        }
      : undefined;

  // Extract Formula
  const displayMathMatch =
    raw.match(/\$\$([\s\S]{2,260}?)\$\$/) ||
    raw.match(/\\\[([\s\S]{2,260}?)\\\]/) ||
    raw.match(/(?:状态转移方程|转移方程|递推式|核心公式|公式)\s*[:：]\s*\$?([^\n$]{3,160})\$?/i);
  const formula: Partial<FormulaBlockData> | undefined = displayMathMatch
    ? {
        title: /转移|递推|dp/i.test(raw) ? '状态转移方程' : '核心数学公式',
        latex: displayMathMatch[1].trim(),
      }
    : undefined;

  // Extract Teaching / Pitfalls
  const pitfallMatch = textWithoutCode.match(
    /(?:^|\n)(?:#{1,3}\s*)?(?:易错点|坑点|注意事项|常见错误|总结与提示|Pitfalls?|Tips?)\s*[:：]?\s*\n([\s\S]*?)(?=\n#{1,3}\s+|$)/i
  );
  const teaching: Partial<TeachingBlockData> | undefined = pitfallMatch
    ? {
        pitfalls: pitfallMatch[1].trim(),
        checklist: pitfallMatch[1]
          .split('\n')
          .map((l) => l.replace(/^\s*(?:[-*]|\d+\.)\s*/, '').trim())
          .filter((l) => l.length > 2 && l.length <= 80)
          .slice(0, 6),
      }
    : undefined;

  // Extract Problem Statement (strip solution/complexity/pitfall tail first so description stays clean)
  let problemSourceText = textWithoutCode;
  for (const seg of [solutionMatch?.[0], pitfallMatch?.[0]]) {
    if (seg) problemSourceText = problemSourceText.replace(seg, '\n');
  }
  const ojParsed = parseProblemAuto(problemSourceText);
  const hasProblemSections = Boolean(
    ojParsed.inputFormat ||
      ojParsed.outputFormat ||
      ojParsed.constraints ||
      /题目描述|输入格式|输出格式|数据范围|Description|Constraints/i.test(problemSourceText)
  );
  const cleanedDescription =
    ojParsed.description && ojParsed.description !== problemTitle
      ? ojParsed.description
      : '';

  const problem: Partial<ProblemBlockData> | undefined =
    hasProblemSections || (cleanedDescription.length > 20 && !extractedCode)
      ? {
          ...(cleanedDescription ? { description: cleanedDescription } : {}),
          ...(ojParsed.inputFormat ? { inputFormat: ojParsed.inputFormat } : {}),
          ...(ojParsed.outputFormat ? { outputFormat: ojParsed.outputFormat } : {}),
          ...(ojParsed.constraints ? { constraints: ojParsed.constraints } : {}),
        }
      : undefined;

  // Extract Keypoints from constraints / time-memory limits / problem conditions
  const keypoints: KeypointItem[] = [];
  const limitMatches = raw.match(/(?:时间限制|Time Limit)\s*[:：]?\s*[^\n]+|(?:内存限制|空间限制|Memory Limit)\s*[:：]?\s*[^\n]+/gi) || [];
  for (const lm of limitMatches.slice(0, 2)) {
    keypoints.push({
      id: `kp-auto-${Date.now()}-${keypoints.length}`,
      category: 'range',
      text: lm.trim(),
    });
  }
  const rangeLines = (ojParsed.constraints || raw)
    .split('\n')
    .map((l) => l.replace(/^\s*[-*]\s*/, '').trim())
    .filter((l) => /[≤<>]=?|\\le|\\ge|10\^\d|1e\d/.test(l) && l.length <= 120)
    .slice(0, 4);
  for (const rl of rangeLines) {
    if (!keypoints.some((k) => k.text === rl)) {
      keypoints.push({
        id: `kp-auto-${Date.now()}-${keypoints.length}`,
        category: 'range',
        text: rl,
      });
    }
  }
  const condMatch = raw.match(/(?:保证|满足|注意|输出答案对)\s*[^。\n]{4,60}/g) || [];
  for (const cm of condMatch.slice(0, 2)) {
    keypoints.push({
      id: `kp-auto-${Date.now()}-${keypoints.length}`,
      category: 'condition',
      text: cm.trim(),
    });
  }

  // Extract Samples
  const samples = extractSamplesBroad(raw);

  const recognizedBlocks: BlockType[] = [];
  if (title) recognizedBlocks.push('title');
  if (problem) recognizedBlocks.push('problem');
  if (keypoints.length > 0) recognizedBlocks.push('keypoints');
  if (extractedCode) recognizedBlocks.push('code');
  if (samples.length > 0) recognizedBlocks.push('samples');
  if (formula) recognizedBlocks.push('formula');
  if (solutionMarkdown) recognizedBlocks.push('solution');
  if (complexity) recognizedBlocks.push('complexity');
  if (teaching) recognizedBlocks.push('teaching');

  let detectedKind: RecognizedWorkspaceResult['detectedKind'] = 'mixed';
  if (extractedCode && !problem && samples.length === 0 && !solutionMarkdown) {
    detectedKind = 'code-only';
  } else if (problem && samples.length > 0 && !solutionMarkdown && !extractedCode) {
    detectedKind = 'problem-and-samples';
  } else if (solutionMarkdown && (extractedCode || complexity || formula) && !problem) {
    detectedKind = 'solution-note';
  } else if (recognizedBlocks.length >= 4) {
    detectedKind = 'full-article';
  }

  return {
    detectedKind,
    recognizedBlocks,
    title,
    problem,
    keypoints: keypoints.length > 0 ? keypoints : undefined,
    code: extractedCode,
    samples: samples.length > 0 ? samples : undefined,
    formula,
    solution: solutionMarkdown ? { markdown: solutionMarkdown } : undefined,
    complexity,
    teaching,
  };
}
