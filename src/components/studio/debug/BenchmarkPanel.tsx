import React, { useMemo, useState } from 'react';
import { Activity, Info, Loader2, Play } from 'lucide-react';
import { BenchmarkPoint, IdeProject } from '../../../types/ideDebug';
import { DEFAULT_DATA_GEN_CONFIG, generateTestDataText, GeneratorCategory } from '../../../utils/dataGenerator';
import { runCodeInSandbox } from '../../../utils/codeSandbox';
import { probeExecutionCapabilities } from '../../../utils/executionService';

interface BenchmarkPanelProps {
  zh: boolean;
  project: IdeProject;
  onNotify: (msg: string) => void;
}

export const BenchmarkPanel: React.FC<BenchmarkPanelProps> = ({ zh, project, onNotify }) => {
  const [scalesInput, setScalesInput] = useState('10, 50, 100, 250, 500');
  const [repeats, setRepeats] = useState(3);
  const [category, setCategory] = useState<GeneratorCategory>('array');
  const [compareBrute, setCompareBrute] = useState(true);
  const [showRefCurve, setShowRefCurve] = useState<'none' | 'n' | 'nlogn' | 'n2'>('nlogn');
  const [running, setRunning] = useState(false);
  const [points, setPoints] = useState<BenchmarkPoint[]>([]);

  const mainFile =
    project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
    project.files.find((f) => f.id === project.activeFileId) ||
    project.files[0];
  const bruteFile = project.files.find((f) => f.kind === 'file' && f.role === 'brute');

  const handleRunBenchmark = async () => {
    if (running || !mainFile) return;
    const scales = scalesInput
      .split(/[,，\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 2000)
      .slice(0, 8);

    if (scales.length === 0) {
      onNotify(zh ? '请输入有效的规模列表 (1..2000)' : 'Enter valid scale sizes (1..2000)');
      return;
    }

    setRunning(true);
    setPoints([]);
    try {
      const caps = await probeExecutionCapabilities();
      const lang = project.compilerProfile.language;
      const useNative =
        lang === 'python'
          ? caps.pythonAvailable
          : lang === 'javascript'
            ? caps.nodeAvailable
            : lang !== 'typescript' && caps.nativeCppAvailable;

      const results: BenchmarkPoint[] = [];
      for (const n of scales) {
        const inputs = Array.from({ length: repeats }, (_, idx) => {
          const gen = generateTestDataText({
            ...DEFAULT_DATA_GEN_CONFIG,
            category,
            n,
            m: category === 'knapsack' ? Math.max(2, Math.min(n, 60)) : n,
            seed: 4000 + n + idx * 17,
          });
          return gen.ok ? gen.text : '1\n0\n';
        });

        let mainTimes: number[] = [];
        let bruteTimes: number[] = [];

        if (useNative) {
          const mainRes = await fetch('/api/exec/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              files: [{ path: mainFile.path, content: mainFile.content }],
              profile: project.compilerProfile,
              cases: inputs.map((inp, idx) => ({ id: `b-${idx}`, input: inp })),
            }),
          }).then((r) => (r.ok ? r.json() : null));
          mainTimes = (mainRes?.results || []).map((r: { durationMs: number }) => r.durationMs);

          if (compareBrute && bruteFile) {
            const bruteRes = await fetch('/api/exec/run', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                files: [{ path: bruteFile.path, content: bruteFile.content }],
                profile: project.compilerProfile,
                cases: inputs.map((inp, idx) => ({ id: `br-${idx}`, input: inp })),
              }),
            }).then((r) => (r.ok ? r.json() : null));
            bruteTimes = (bruteRes?.results || []).map((r: { durationMs: number }) => r.durationMs);
          }
        } else {
          for (const inp of inputs) {
            const m = await runCodeInSandbox(mainFile.content, lang, inp, 3000);
            mainTimes.push(m.durationMs);
            if (compareBrute && bruteFile) {
              const b = await runCodeInSandbox(bruteFile.content, lang, inp, 3000);
              bruteTimes.push(b.durationMs);
            }
          }
        }

        const sorted = [...mainTimes].sort((a, b) => a - b);
        const avg = mainTimes.reduce((s, x) => s + x, 0) / Math.max(1, mainTimes.length);
        const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
        const bruteAvg =
          bruteTimes.length > 0
            ? +(bruteTimes.reduce((s, x) => s + x, 0) / bruteTimes.length).toFixed(2)
            : undefined;

        results.push({
          n,
          mainAvgMs: +avg.toFixed(2),
          mainMedianMs: +median.toFixed(2),
          mainP95Ms: +p95.toFixed(2),
          mainMinMs: +(sorted[0] ?? 0).toFixed(2),
          mainMaxMs: +(sorted[sorted.length - 1] ?? 0).toFixed(2),
          bruteAvgMs: bruteAvg,
        });
        setPoints([...results]);
      }
    } finally {
      setRunning(false);
    }
  };

  const chartGeometry = useMemo(() => {
    if (points.length === 0) return null;
    const width = 560;
    const height = 220;
    const padL = 44;
    const padR = 20;
    const padT = 16;
    const padB = 30;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const maxN = Math.max(...points.map((p) => p.n), 1);
    const maxY = Math.max(
      1,
      ...points.map((p) => Math.max(p.mainMaxMs, p.bruteAvgMs ?? 0))
    );

    const toX = (n: number) =>
      points.length === 1 ? padL + innerW / 2 : padL + (n / maxN) * innerW;
    const toY = (ms: number) => padT + innerH - (ms / maxY) * innerH;

    const mainLine = points.map((p) => `${toX(p.n)},${toY(p.mainAvgMs)}`).join(' ');
    const bruteLine = points
      .filter((p) => p.bruteAvgMs !== undefined)
      .map((p) => `${toX(p.n)},${toY(p.bruteAvgMs!)}`)
      .join(' ');

    const refFn = (n: number) => {
      if (showRefCurve === 'n') return n;
      if (showRefCurve === 'nlogn') return n * Math.log2(Math.max(2, n));
      if (showRefCurve === 'n2') return n * n;
      return 0;
    };
    const lastPt = points[points.length - 1];
    const scaleFactor =
      showRefCurve !== 'none' && refFn(lastPt.n) > 0
        ? Math.max(1, lastPt.mainAvgMs) / refFn(lastPt.n)
        : 0;
    const refLine =
      showRefCurve !== 'none'
        ? points.map((p) => `${toX(p.n)},${toY(Math.min(maxY, refFn(p.n) * scaleFactor))}`).join(' ')
        : '';

    return { width, height, padL, padT, innerW, innerH, maxY, toX, toY, mainLine, bruteLine, refLine };
  }, [points, showRefCurve]);

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0 text-xs">
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">{zh ? '数据规模 N' : 'Scales N'}</span>
            <input
              type="text"
              value={scalesInput}
              onChange={(e) => setScalesInput(e.target.value)}
              className="w-44 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
            />
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">{zh ? '每档重复' : 'Repeats'}</span>
            <input
              type="number"
              min={1}
              max={10}
              value={repeats}
              onChange={(e) => setRepeats(Math.max(1, Math.min(10, Number(e.target.value) || 3)))}
              className="w-16 h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
            />
          </label>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as GeneratorCategory)}
            className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
          >
            <option value="array">Array Data</option>
            <option value="knapsack">Knapsack Data</option>
            <option value="tree">Tree Data</option>
            <option value="graph">Graph Data</option>
          </select>

          <select
            value={showRefCurve}
            onChange={(e) => setShowRefCurve(e.target.value as 'none' | 'n' | 'nlogn' | 'n2')}
            className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
          >
            <option value="none">{zh ? '不显示拟合参考线' : 'No Reference Curve'}</option>
            <option value="n">O(n) Reference</option>
            <option value="nlogn">O(n log n) Reference</option>
            <option value="n2">O(n²) Reference</option>
          </select>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={compareBrute}
              onChange={(e) => setCompareBrute(e.target.checked)}
              className="rounded accent-blue-500"
            />
            <span>{zh ? '对比 brute.cpp' : 'Compare Brute'}</span>
          </label>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunBenchmark()}
          className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{zh ? '运行多规模实测' : 'Run Benchmark'}</span>
        </button>
      </div>

      <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 flex items-center gap-2 text-[11px]">
        <Info className="w-3.5 h-3.5 text-blue-500 shrink-0" />
        <span>
          {zh
            ? '注：以下数据基于当前执行器真实墙上时钟耗时实测；受进程启动/JIT 与硬件负载影响，实测趋势仅供性能对比参考，不等价于数学渐进复杂度严格证明。'
            : 'Empirical wall-clock measurements only; trends are indicative and do not constitute formal asymptotic complexity proof.'}
        </span>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <span className="font-semibold flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-blue-500" />
              <span>{zh ? '运行耗时趋势曲线 (ms vs N)' : 'Latency Curve (ms vs N)'}</span>
            </span>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1 text-blue-500 font-semibold">● main</span>
              {compareBrute && bruteFile && (
                <span className="flex items-center gap-1 text-amber-500 font-semibold">● brute</span>
              )}
              {showRefCurve !== 'none' && (
                <span className="flex items-center gap-1 text-slate-400">┈ {showRefCurve}</span>
              )}
            </div>
          </div>

          {chartGeometry ? (
            <svg viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`} className="w-full h-56 overflow-visible">
              <line
                x1={chartGeometry.padL}
                y1={chartGeometry.padT}
                x2={chartGeometry.padL}
                y2={chartGeometry.padT + chartGeometry.innerH}
                stroke="currentColor"
                strokeOpacity={0.2}
              />
              <line
                x1={chartGeometry.padL}
                y1={chartGeometry.padT + chartGeometry.innerH}
                x2={chartGeometry.padL + chartGeometry.innerW}
                y2={chartGeometry.padT + chartGeometry.innerH}
                stroke="currentColor"
                strokeOpacity={0.2}
              />
              <text x={4} y={chartGeometry.padT + 8} fontSize={10} fill="#94A3B8">
                {chartGeometry.maxY.toFixed(0)}ms
              </text>
              <text x={4} y={chartGeometry.padT + chartGeometry.innerH} fontSize={10} fill="#94A3B8">
                0ms
              </text>

              {chartGeometry.refLine && (
                <polyline
                  fill="none"
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  points={chartGeometry.refLine}
                />
              )}
              {chartGeometry.bruteLine && (
                <polyline
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  points={chartGeometry.bruteLine}
                />
              )}
              <polyline fill="none" stroke="#3B82F6" strokeWidth={2.5} points={chartGeometry.mainLine} />
              {points.map((p) => (
                <g key={p.n}>
                  <circle cx={chartGeometry.toX(p.n)} cy={chartGeometry.toY(p.mainAvgMs)} r={3.5} fill="#3B82F6" />
                  <text
                    x={chartGeometry.toX(p.n)}
                    y={chartGeometry.padT + chartGeometry.innerH + 14}
                    fontSize={10}
                    fill="#94A3B8"
                    textAnchor="middle"
                  >
                    {p.n}
                  </text>
                </g>
              ))}
            </svg>
          ) : (
            <div className="flex-1 flex items-center justify-center text-slate-400">
              {zh ? '点击「运行多规模实测」生成耗时分布曲线与统计表。' : 'Click "Run Benchmark" to measure latencies.'}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-auto">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] text-slate-500">
              <tr>
                <th className="p-2.5">N</th>
                <th className="p-2.5">Avg</th>
                <th className="p-2.5">Med</th>
                <th className="p-2.5">P95</th>
                <th className="p-2.5">Brute</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {points.map((p) => (
                <tr key={p.n}>
                  <td className="p-2.5 font-bold">{p.n}</td>
                  <td className="p-2.5 text-blue-600 dark:text-blue-400">{p.mainAvgMs}ms</td>
                  <td className="p-2.5">{p.mainMedianMs}ms</td>
                  <td className="p-2.5">{p.mainP95Ms}ms</td>
                  <td className="p-2.5 text-amber-600 dark:text-amber-400">
                    {p.bruteAvgMs !== undefined ? `${p.bruteAvgMs}ms` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
