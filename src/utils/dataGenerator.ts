export type GeneratorCategory = 'array' | 'matrix' | 'string' | 'tree' | 'graph' | 'knapsack';

export type ArrayPattern =
  | 'random'
  | 'ascending'
  | 'descending'
  | 'all_equal'
  | 'nearly_sorted'
  | 'heavy_duplicates'
  | 'pos_neg'
  | 'extremes'
  | 'zigzag';

export type TreePattern = 'random' | 'chain' | 'star' | 'complete_binary' | 'balanced';

export type GraphPattern =
  | 'undirected_connected'
  | 'undirected_disconnected'
  | 'directed_dag'
  | 'bipartite'
  | 'cycle'
  | 'grid';

export interface DataGenConfig {
  category: GeneratorCategory;
  seed: number;
  testCount: number;
  includeTestCountHeader: boolean;
  n: number;
  m: number;
  minVal: number;
  maxVal: number;
  arrayPattern: ArrayPattern;
  treePattern: TreePattern;
  graphPattern: GraphPattern;
  weighted: boolean;
  allowMultiEdge: boolean;
  allowSelfLoop: boolean;
  charset: string;
}

export const DEFAULT_DATA_GEN_CONFIG: DataGenConfig = {
  category: 'array',
  seed: 202604,
  testCount: 1,
  includeTestCountHeader: false,
  n: 8,
  m: 12,
  minVal: 1,
  maxVal: 50,
  arrayPattern: 'random',
  treePattern: 'random',
  graphPattern: 'undirected_connected',
  weighted: true,
  allowMultiEdge: false,
  allowSelfLoop: false,
  charset: 'abcde',
};

function createRng(seed: number) {
  let state = (seed >>> 0) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, lo: number, hi: number): number {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return a + Math.floor(rng() * (b - a + 1));
}

export function validateDataGenConfig(cfg: DataGenConfig): string | null {
  if (cfg.n < 1 || cfg.n > 5000) return '规模 n 必须在 1 到 5000 之间';
  if (cfg.minVal > cfg.maxVal) return '最小值不能大于最大值';
  if (cfg.testCount < 1 || cfg.testCount > 20) return '单次生成组数 t 限制为 1～20';
  if (cfg.category === 'string' && !cfg.charset.trim()) return '字符集不能为空';
  if (cfg.category === 'graph' && !cfg.allowMultiEdge && !cfg.allowSelfLoop) {
    const maxSimpleEdges =
      cfg.graphPattern === 'directed_dag'
        ? Math.floor((cfg.n * (cfg.n - 1)) / 2)
        : Math.floor((cfg.n * (cfg.n - 1)) / 2);
    if (cfg.graphPattern !== 'grid' && cfg.graphPattern !== 'cycle' && cfg.m > maxSimpleEdges) {
      return `简单图最多只能包含 ${maxSimpleEdges} 条边（当前 m=${cfg.m}）`;
    }
  }
  return null;
}

export function generateTestDataText(cfg: DataGenConfig): { ok: true; text: string } | { ok: false; error: string } {
  const err = validateDataGenConfig(cfg);
  if (err) return { ok: false, error: err };

  const rng = createRng(cfg.seed);
  const blocks: string[] = [];
  if (cfg.includeTestCountHeader) {
    blocks.push(String(cfg.testCount));
  }

  for (let tc = 0; tc < cfg.testCount; tc++) {
    if (cfg.category === 'array') {
      const arr: number[] = [];
      for (let i = 0; i < cfg.n; i++) {
        if (cfg.arrayPattern === 'all_equal') {
          arr.push(cfg.minVal);
        } else if (cfg.arrayPattern === 'heavy_duplicates') {
          const choices = [cfg.minVal, Math.floor((cfg.minVal + cfg.maxVal) / 2), cfg.maxVal];
          arr.push(choices[randInt(rng, 0, choices.length - 1)]);
        } else if (cfg.arrayPattern === 'extremes') {
          arr.push(rng() < 0.5 ? cfg.minVal : cfg.maxVal);
        } else if (cfg.arrayPattern === 'pos_neg') {
          const span = Math.max(1, Math.abs(cfg.maxVal));
          arr.push(randInt(rng, -span, span));
        } else {
          arr.push(randInt(rng, cfg.minVal, cfg.maxVal));
        }
      }
      if (cfg.arrayPattern === 'ascending') arr.sort((a, b) => a - b);
      if (cfg.arrayPattern === 'descending') arr.sort((a, b) => b - a);
      if (cfg.arrayPattern === 'nearly_sorted') {
        arr.sort((a, b) => a - b);
        const swaps = Math.max(1, Math.floor(cfg.n / 5));
        for (let s = 0; s < swaps; s++) {
          const i = randInt(rng, 0, cfg.n - 1);
          const j = randInt(rng, 0, cfg.n - 1);
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
      }
      if (cfg.arrayPattern === 'zigzag') {
        arr.sort((a, b) => a - b);
        for (let i = 1; i + 1 < arr.length; i += 2) {
          [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
        }
      }
      blocks.push(`${cfg.n}\n${arr.join(' ')}`);
    } else if (cfg.category === 'matrix') {
      const rows = Math.min(cfg.n, 60);
      const cols = Math.min(Math.max(1, cfg.m), 60);
      const lines = [`${rows} ${cols}`];
      for (let r = 0; r < rows; r++) {
        const rowVals: number[] = [];
        for (let c = 0; c < cols; c++) rowVals.push(randInt(rng, cfg.minVal, cfg.maxVal));
        lines.push(rowVals.join(' '));
      }
      blocks.push(lines.join('\n'));
    } else if (cfg.category === 'string') {
      const chars = cfg.charset.trim();
      let s = '';
      for (let i = 0; i < cfg.n; i++) {
        s += chars[randInt(rng, 0, chars.length - 1)];
      }
      blocks.push(`${cfg.n}\n${s}`);
    } else if (cfg.category === 'knapsack') {
      const cap = Math.max(5, cfg.m);
      const lines = [`${cap} ${cfg.n}`];
      for (let i = 0; i < cfg.n; i++) {
        const w = randInt(rng, 1, Math.max(1, cap));
        const v = randInt(rng, cfg.minVal, cfg.maxVal);
        lines.push(`${w} ${v}`);
      }
      blocks.push(lines.join('\n'));
    } else if (cfg.category === 'tree') {
      const lines = [String(cfg.n)];
      for (let u = 2; u <= cfg.n; u++) {
        let p = 1;
        if (cfg.treePattern === 'chain') p = u - 1;
        else if (cfg.treePattern === 'star') p = 1;
        else if (cfg.treePattern === 'complete_binary') p = Math.floor(u / 2);
        else if (cfg.treePattern === 'balanced') p = randInt(rng, Math.max(1, Math.floor(u / 2)), u - 1);
        else p = randInt(rng, 1, u - 1);
        const w = cfg.weighted ? ` ${randInt(rng, cfg.minVal, cfg.maxVal)}` : '';
        lines.push(`${p} ${u}${w}`);
      }
      blocks.push(lines.join('\n'));
    } else if (cfg.category === 'graph') {
      const edges: Array<[number, number, number]> = [];
      const seen = new Set<string>();
      const addEdge = (u: number, v: number) => {
        if (!cfg.allowSelfLoop && u === v) return false;
        const key =
          cfg.graphPattern === 'directed_dag'
            ? `${u}->${v}`
            : `${Math.min(u, v)}-${Math.max(u, v)}`;
        if (!cfg.allowMultiEdge && seen.has(key)) return false;
        seen.add(key);
        edges.push([u, v, randInt(rng, cfg.minVal, cfg.maxVal)]);
        return true;
      };

      if (cfg.graphPattern === 'cycle') {
        for (let u = 1; u <= cfg.n; u++) addEdge(u, u === cfg.n ? 1 : u + 1);
      } else if (cfg.graphPattern === 'grid') {
        const cols = Math.max(1, Math.floor(Math.sqrt(cfg.n)));
        for (let i = 0; i < cfg.n; i++) {
          if ((i % cols) + 1 < cols && i + 1 < cfg.n) addEdge(i + 1, i + 2);
          if (i + cols < cfg.n) addEdge(i + 1, i + cols + 1);
        }
      } else {
        if (cfg.graphPattern === 'undirected_connected') {
          for (let u = 2; u <= cfg.n; u++) addEdge(randInt(rng, 1, u - 1), u);
        }
        const targetM = Math.max(edges.length, cfg.m);
        let guard = 0;
        while (edges.length < targetM && guard < targetM * 15) {
          guard++;
          if (cfg.graphPattern === 'directed_dag' && cfg.n >= 2) {
            const u = randInt(rng, 1, cfg.n - 1);
            const v = randInt(rng, u + 1, cfg.n);
            addEdge(u, v);
          } else if (cfg.graphPattern === 'bipartite' && cfg.n >= 2) {
            const leftCap = Math.max(1, Math.floor(cfg.n / 2));
            const u = randInt(rng, 1, leftCap);
            const v = randInt(rng, leftCap + 1, cfg.n);
            addEdge(u, v);
          } else {
            const u = randInt(rng, 1, cfg.n);
            const v = randInt(rng, 1, cfg.n);
            addEdge(u, v);
          }
        }
      }

      const lines = [`${cfg.n} ${edges.length}`];
      for (const [u, v, w] of edges) {
        lines.push(cfg.weighted ? `${u} ${v} ${w}` : `${u} ${v}`);
      }
      blocks.push(lines.join('\n'));
    }
  }

  return { ok: true, text: blocks.join('\n') };
}

export function generateCppGeneratorSource(cfg: DataGenConfig): string {
  if (cfg.category === 'knapsack') {
    return `#include <bits/stdc++.h>
using namespace std;

int main(int argc, char** argv) {
    unsigned int seed = argc > 1 ? stoul(argv[1]) : ${cfg.seed}u;
    mt19937 rng(seed);
    int T = ${Math.max(5, cfg.m)}, M = ${cfg.n};
    cout << T << ' ' << M << '\\n';
    for (int i = 0; i < M; ++i) {
        int cost = uniform_int_distribution<int>(1, T)(rng);
        int val = uniform_int_distribution<int>(${cfg.minVal}, ${cfg.maxVal})(rng);
        cout << cost << ' ' << val << '\\n';
    }
    return 0;
}`;
  }
  if (cfg.category === 'tree') {
    return `#include <bits/stdc++.h>
using namespace std;

int main(int argc, char** argv) {
    unsigned int seed = argc > 1 ? stoul(argv[1]) : ${cfg.seed}u;
    mt19937 rng(seed);
    int n = ${cfg.n};
    cout << n << '\\n';
    for (int u = 2; u <= n; ++u) {
        int p = uniform_int_distribution<int>(1, u - 1)(rng);
        ${cfg.weighted ? `int w = uniform_int_distribution<int>(${cfg.minVal}, ${cfg.maxVal})(rng);\n        cout << p << ' ' << u << ' ' << w << '\\n';` : `cout << p << ' ' << u << '\\n';`}
    }
    return 0;
}`;
  }
  return `#include <bits/stdc++.h>
using namespace std;

int main(int argc, char** argv) {
    unsigned int seed = argc > 1 ? stoul(argv[1]) : ${cfg.seed}u;
    mt19937 rng(seed);
    int n = ${cfg.n};
    cout << n << '\\n';
    for (int i = 0; i < n; ++i) {
        cout << uniform_int_distribution<int>(${cfg.minVal}, ${cfg.maxVal})(rng) << (i + 1 == n ? '\\n' : ' ');
    }
    return 0;
}`;
}
