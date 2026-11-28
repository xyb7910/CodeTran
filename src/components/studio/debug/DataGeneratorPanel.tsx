import React, { useMemo, useState } from 'react';
import { Code2, Copy, Download, FilePlus2, RefreshCw, Sparkles } from 'lucide-react';
import {
  DataGenConfig,
  DEFAULT_DATA_GEN_CONFIG,
  generateCppGeneratorSource,
  generateTestDataText,
  GeneratorCategory,
  validateDataGenConfig,
} from '../../../utils/dataGenerator';

interface DataGeneratorPanelProps {
  zh: boolean;
  onSaveToSampleIn: (dataText: string) => void;
  onAddAsTestCase: (dataText: string, name: string) => void;
  onOverwriteGenCpp: (cppCode: string) => void;
  onNotify: (msg: string) => void;
}

export const DataGeneratorPanel: React.FC<DataGeneratorPanelProps> = ({
  zh,
  onSaveToSampleIn,
  onAddAsTestCase,
  onOverwriteGenCpp,
  onNotify,
}) => {
  const [config, setConfig] = useState<DataGenConfig>(DEFAULT_DATA_GEN_CONFIG);
  const [previewNonce, setPreviewNonce] = useState(0);

  const validationError = useMemo(() => validateDataGenConfig(config), [config]);

  const generatedData = useMemo(() => {
    void previewNonce;
    const res = generateTestDataText(config);
    return res.ok ? res.text : '';
  }, [config, previewNonce]);

  const cppSource = useMemo(() => generateCppGeneratorSource(config), [config]);

  const categories: Array<{ id: GeneratorCategory; label: string }> = [
    { id: 'array', label: zh ? '整数 / 序列 / 锯齿波' : 'Array & Patterns' },
    { id: 'matrix', label: zh ? '二维网格 / 矩阵' : '2D Matrix / Grid' },
    { id: 'string', label: zh ? '随机字符串' : 'String' },
    { id: 'knapsack', label: zh ? '0/1 背包数据' : 'Knapsack' },
    { id: 'tree', label: zh ? '树结构 (随机/链/菊花/完全二叉树)' : 'Tree Topologies' },
    { id: 'graph', label: zh ? '图结构 (连通图/DAG/二分图/环/网格)' : 'Graph Topologies' },
  ];

  const handleDownloadTxt = () => {
    const blob = new Blob([generatedData], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.category}-${config.seed}.in`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0 text-xs">
      {/* Config Builder */}
      <section className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm">{zh ? '竞赛测试数据生成器' : 'Contest Data Generator'}</h3>
          <button
            type="button"
            onClick={() => {
              setConfig((c) => ({ ...c, seed: Math.floor(Math.random() * 900000) + 100000 }));
              setPreviewNonce((n) => n + 1);
            }}
            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{zh ? '随机换种子' : 'Randomize Seed'}</span>
          </button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="font-semibold text-slate-600 dark:text-slate-300">{zh ? '数据模型类别' : 'Category'}</label>
            <select
              value={config.category}
              onChange={(e) => setConfig({ ...config, category: e.target.value as GeneratorCategory })}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">{config.category === 'knapsack' ? 'Items n' : 'n (Nodes / Len)'}</span>
              <input
                type="number"
                min={1}
                max={2000}
                value={config.n}
                onChange={(e) => setConfig({ ...config, n: Number(e.target.value) || 1 })}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">{config.category === 'graph' ? 'Edges m' : 'm (Cols / Cap)'}</span>
              <input
                type="number"
                min={0}
                max={5000}
                value={config.m}
                onChange={(e) => setConfig({ ...config, m: Number(e.target.value) || 0 })}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">{zh ? '最小值 minVal' : 'Min Value'}</span>
              <input
                type="number"
                value={config.minVal}
                onChange={(e) => setConfig({ ...config, minVal: Number(e.target.value) || 0 })}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">{zh ? '最大值 maxVal' : 'Max Value'}</span>
              <input
                type="number"
                value={config.maxVal}
                onChange={(e) => setConfig({ ...config, maxVal: Number(e.target.value) || 0 })}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
              />
            </label>
          </div>

          {config.category === 'array' && (
            <label className="space-y-1 block">
              <span className="text-slate-500">{zh ? '序列分布形态' : 'Array Pattern'}</span>
              <select
                value={config.arrayPattern}
                onChange={(e) =>
                  setConfig({ ...config, arrayPattern: e.target.value as DataGenConfig['arrayPattern'] })
                }
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
              >
                <option value="random">Random Uniform</option>
                <option value="ascending">Sorted Ascending</option>
                <option value="descending">Sorted Descending</option>
                <option value="nearly_sorted">Nearly Sorted (few swaps)</option>
                <option value="zigzag">ZigZag Alternating</option>
                <option value="all_equal">All Equal</option>
                <option value="heavy_duplicates">Heavy Duplicates</option>
                <option value="pos_neg">With Negatives / Zeroes</option>
                <option value="extremes">Extreme Boundary Values</option>
              </select>
            </label>
          )}

          {config.category === 'tree' && (
            <label className="space-y-1 block">
              <span className="text-slate-500">{zh ? '树拓扑形态' : 'Tree Pattern'}</span>
              <select
                value={config.treePattern}
                onChange={(e) =>
                  setConfig({ ...config, treePattern: e.target.value as DataGenConfig['treePattern'] })
                }
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
              >
                <option value="random">Random Tree</option>
                <option value="chain">Chain (退化成链)</option>
                <option value="star">Star (菊花图)</option>
                <option value="complete_binary">Complete Binary Tree</option>
                <option value="balanced">Balanced Tree</option>
              </select>
            </label>
          )}

          {config.category === 'graph' && (
            <label className="space-y-1 block">
              <span className="text-slate-500">{zh ? '图拓扑形态' : 'Graph Pattern'}</span>
              <select
                value={config.graphPattern}
                onChange={(e) =>
                  setConfig({ ...config, graphPattern: e.target.value as DataGenConfig['graphPattern'] })
                }
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
              >
                <option value="undirected_connected">Connected Undirected</option>
                <option value="undirected_disconnected">General Undirected</option>
                <option value="directed_dag">Directed Acyclic Graph (DAG)</option>
                <option value="bipartite">Bipartite Graph (二分图)</option>
                <option value="cycle">Simple Cycle (环)</option>
                <option value="grid">Grid Graph (网格图)</option>
              </select>
            </label>
          )}

          {(config.category === 'tree' || config.category === 'graph') && (
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.weighted}
                  onChange={(e) => setConfig({ ...config, weighted: e.target.checked })}
                  className="rounded accent-blue-500"
                />
                <span>{zh ? '带边权' : 'Weighted Edges'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowMultiEdge}
                  onChange={(e) => setConfig({ ...config, allowMultiEdge: e.target.checked })}
                  className="rounded accent-blue-500"
                />
                <span>{zh ? '允许重边' : 'Allow Multi-edge'}</span>
              </label>
            </div>
          )}

          <label className="space-y-1 block">
            <span className="text-slate-500">{zh ? '确定性随机种子 (Seed)' : 'Deterministic Seed'}</span>
            <input
              type="number"
              value={config.seed}
              onChange={(e) => setConfig({ ...config, seed: Number(e.target.value) || 1 })}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
            />
          </label>
        </div>

        {validationError && (
          <div role="alert" className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300">
            {validationError}
          </div>
        )}

        <div className="pt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(validationError)}
            onClick={() => {
              onSaveToSampleIn(generatedData);
              onNotify(zh ? '已写入 sample.in 与调试标准输入' : 'Saved to sample.in & Stdin');
            }}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{zh ? '写入 sample.in' : 'Save to sample.in'}</span>
          </button>

          <button
            type="button"
            disabled={Boolean(validationError)}
            onClick={() => {
              onAddAsTestCase(generatedData, `Gen-${config.category}-${config.seed}`);
              onNotify(zh ? '已添加到项目测试用例集' : 'Added as test case');
            }}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>{zh ? '添加为测试样例' : 'Add Test Case'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOverwriteGenCpp(cppSource);
              onNotify(zh ? '已导出独立 C++ 生成器到 gen.cpp' : 'Exported C++ generator to gen.cpp');
            }}
            className="h-8 px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{zh ? '覆盖 gen.cpp' : 'Sync to gen.cpp'}</span>
          </button>
        </div>
      </section>

      {/* Preview Data & C++ Source */}
      <section className="lg:col-span-7 flex flex-col gap-4 min-h-0">
        <div className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col overflow-hidden min-h-[220px]">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
            <span className="font-semibold">{zh ? '生成数据预览 (.in)' : 'Generated Input Preview'}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(generatedData);
                  onNotify(zh ? '已复制测试数据' : 'Copied data');
                }}
                className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{zh ? '复制' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTxt}
                className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>.in</span>
              </button>
            </div>
          </div>
          <pre className="flex-1 p-3 font-mono text-xs whitespace-pre-wrap overflow-auto bg-slate-50 dark:bg-black/25">
            {generatedData || '—'}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col overflow-hidden max-h-60">
          <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 font-semibold text-slate-600 dark:text-slate-300">
            {zh ? '对应标准 C++17 (mt19937) 生成器源码' : 'Equivalent C++17 (mt19937) Generator'}
          </div>
          <pre className="p-3 font-mono text-[11px] whitespace-pre overflow-auto text-slate-700 dark:text-slate-300">
            {cppSource}
          </pre>
        </div>
      </section>
    </div>
  );
};
