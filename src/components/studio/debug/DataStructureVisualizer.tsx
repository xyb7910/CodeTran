import React, { useMemo, useRef, useState } from 'react';
import { Download, Eye, ZoomIn, ZoomOut } from 'lucide-react';
import { DebugStepSnapshot } from '../../../types/ideDebug';

type VizRole = 'auto' | 'array' | 'matrix' | 'stack' | 'queue' | 'bitset' | 'graph' | 'raw';

interface DataStructureVisualizerProps {
  zh: boolean;
  currentStep: DebugStepSnapshot | null;
  activeScope: Record<string, unknown>;
}

function is2DArray(val: unknown): val is unknown[][] {
  return Array.isArray(val) && val.length > 0 && Array.isArray(val[0]);
}

function isEdgeArray(val: unknown): val is Array<[number, number, number?]> {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    Array.isArray(val[0]) &&
    val[0].length >= 2 &&
    val[0].length <= 3 &&
    typeof val[0][0] === 'number' &&
    typeof val[0][1] === 'number'
  );
}

function detectDefaultRole(name: string, val: unknown): Exclude<VizRole, 'auto'> {
  const lower = name.toLowerCase();
  if (typeof val === 'number' && (lower.includes('mask') || lower.includes('bit') || lower.includes('state'))) {
    return 'bitset';
  }
  if (is2DArray(val)) {
    if ((lower.includes('edge') || lower === 'e' || lower === 'edges') && isEdgeArray(val)) {
      return 'graph';
    }
    return 'matrix';
  }
  if (Array.isArray(val)) {
    if (lower.includes('st') || lower.includes('stack')) return 'stack';
    if (lower === 'q' || lower.includes('que')) return 'queue';
    return 'array';
  }
  return 'raw';
}

export const DataStructureVisualizer: React.FC<DataStructureVisualizerProps> = ({
  zh,
  currentStep,
  activeScope,
}) => {
  const entries = useMemo(() => Object.entries(activeScope), [activeScope]);
  const visualizableEntries = useMemo(
    () =>
      entries.filter(([, v]) => Array.isArray(v) || typeof v === 'number' || typeof v === 'string'),
    [entries]
  );

  const [selectedVar, setSelectedVar] = useState<string>('');
  const [roleOverride, setRoleOverride] = useState<VizRole>('auto');
  const [oneBasedView, setOneBasedView] = useState(false);
  const [zoom, setZoom] = useState(1);
  const svgRef = useRef<SVGSVGElement>(null);

  const effectiveVar = useMemo(() => {
    if (selectedVar && selectedVar in activeScope) return selectedVar;
    const arrayCandidate = visualizableEntries.find(([, v]) => Array.isArray(v));
    return arrayCandidate?.[0] || visualizableEntries[0]?.[0] || '';
  }, [selectedVar, activeScope, visualizableEntries]);

  const value = effectiveVar ? activeScope[effectiveVar] : undefined;
  const effectiveRole: Exclude<VizRole, 'auto'> =
    roleOverride === 'auto' ? detectDefaultRole(effectiveVar, value) : roleOverride;

  // Common index pointers present in current scope
  const activePointers = useMemo(() => {
    const ptrNames = ['i', 'j', 'k', 'l', 'r', 'left', 'right', 'mid', 'u', 'v', 'top', 'head', 'tail', 'idx'];
    const found: Array<{ name: string; val: number }> = [];
    for (const p of ptrNames) {
      const raw = activeScope[p];
      if (typeof raw === 'number' && Number.isInteger(raw)) {
        found.push({ name: p, val: raw });
      }
    }
    return found;
  }, [activeScope]);

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${effectiveVar || 'visualizer'}-step${currentStep?.stepIndex ?? 0}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!currentStep) {
    return (
      <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
        <Eye className="w-7 h-7 mb-2 opacity-40" />
        <p>
          {zh
            ? '启动调试后，将自动识别 DP 数组、二维矩阵、栈/队列、位掩码与边集并在每步高亮状态变化。'
            : 'Start debugging to inspect live 1D/2D arrays, stacks, queues, bitmasks, and graph edges.'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 text-xs">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={zh ? '选择可视化变量' : 'Variable'}
            value={effectiveVar}
            onChange={(e) => {
              setSelectedVar(e.target.value);
              setRoleOverride('auto');
            }}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] font-mono text-[11px]"
          >
            {visualizableEntries.map(([name]) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label={zh ? '结构映射方式' : 'Structure Role'}
            value={roleOverride}
            onChange={(e) => setRoleOverride(e.target.value as VizRole)}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px]"
          >
            <option value="auto">{zh ? '自动识别' : 'Auto Detect'}</option>
            <option value="array">{zh ? '一维数组 / DP' : '1D Array'}</option>
            <option value="matrix">{zh ? '二维矩阵 / 网格' : '2D Matrix'}</option>
            <option value="stack">{zh ? '栈 (Stack)' : 'Stack'}</option>
            <option value="queue">{zh ? '队列 (Queue)' : 'Queue'}</option>
            <option value="bitset">{zh ? '二进制 / 位掩码' : 'Bitmask'}</option>
            <option value="graph">{zh ? '图 / 边表' : 'Graph Edges'}</option>
            <option value="raw">{zh ? '原始 JSON' : 'Raw JSON'}</option>
          </select>

          {activePointers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500">
              {activePointers.slice(0, 5).map((p) => (
                <span key={p.name} className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-300">
                  {p.name}={p.val}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {(effectiveRole === 'array' || effectiveRole === 'matrix') && (
            <button
              type="button"
              onClick={() => setOneBasedView((v) => !v)}
              title={zh ? '切换是否隐藏第 0 位哨兵元素，便于观察 1-indexed (1..n) 数组与 DP 表' : 'Toggle 1..n view (skip index 0)'}
              className={`h-7 px-2 rounded border font-mono text-[11px] cursor-pointer transition-colors ${
                oneBasedView
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold'
                  : 'border-slate-300 dark:border-white/15 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {oneBasedView ? '1..n' : '0..n-1'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
            className="p-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums text-[10px] w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
            className="p-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {effectiveRole === 'graph' && (
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="p-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              title="Export SVG"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Render Stage */}
      <div className="flex-1 overflow-auto p-2 rounded-lg bg-slate-50 dark:bg-black/25 border border-slate-200 dark:border-white/10">
        <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
          {effectiveRole === 'array' && Array.isArray(value) && (() => {
            const startIdx = oneBasedView && value.length > 1 ? 1 : 0;
            const visibleItems = value.slice(startIdx, startIdx + 64);
            return (
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-slate-500">
                  {effectiveVar}[{startIdx}..{Math.max(startIdx, value.length - 1)}] ({value.length} items)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleItems.map((item, offset) => {
                    const realIdx = startIdx + offset;
                    const matchedPtrs = activePointers.filter((p) => p.val === realIdx);
                    const isChanged = currentStep.changedKeys.includes(effectiveVar);
                    return (
                      <div key={realIdx} className="flex flex-col items-center">
                        <div
                          className={`min-w-[40px] px-2 py-1.5 rounded border text-center font-mono text-xs font-semibold tabular-nums ${
                            matchedPtrs.length > 0
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : isChanged
                                ? 'border-blue-500/40 bg-blue-500/10 text-slate-800 dark:text-slate-100'
                                : 'border-slate-300 dark:border-white/15 bg-white dark:bg-[#161B26] text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {typeof item === 'object' ? JSON.stringify(item) : String(item)}
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 mt-0.5">{realIdx}</span>
                        {matchedPtrs.length > 0 && (
                          <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400">
                            ↑{matchedPtrs.map((p) => p.name).join(',')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {value.length - startIdx > 64 && (
                    <span className="self-center text-[11px] text-slate-400 px-2">
                      +{value.length - startIdx - 64} more
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {effectiveRole === 'matrix' && is2DArray(value) && (() => {
            const rowStart = oneBasedView && value.length > 1 ? 1 : 0;
            const colStart = oneBasedView && value[0].length > 1 ? 1 : 0;
            const rows = value.slice(rowStart, rowStart + 24);
            const cols = value[0].slice(colStart, colStart + 24);
            return (
              <div className="overflow-auto">
                <table className="border-collapse font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr>
                      <th className="p-1 text-slate-400" />
                      {cols.map((_, cOffset) => {
                        const cIdx = colStart + cOffset;
                        return (
                          <th key={cIdx} className="px-2 py-1 text-slate-400 font-normal">
                            {cIdx}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rOffset) => {
                      const rIdx = rowStart + rOffset;
                      return (
                        <tr key={rIdx}>
                          <td className="px-2 py-1 text-slate-400 text-right">{rIdx}</td>
                          {row.slice(colStart, colStart + 24).map((cell, cOffset) => {
                            const cIdx = colStart + cOffset;
                            const iHit = activePointers.some((p) => (p.name === 'i' || p.name === 'r') && p.val === rIdx);
                            const jHit = activePointers.some((p) => (p.name === 'j' || p.name === 'c') && p.val === cIdx);
                            return (
                              <td
                                key={cIdx}
                                className={`px-2 py-1 border border-slate-200 dark:border-white/10 text-center min-w-[32px] ${
                                  iHit && jHit
                                    ? 'bg-amber-500/25 font-bold text-amber-700 dark:text-amber-200'
                                    : iHit || jHit
                                      ? 'bg-blue-500/10'
                                      : 'bg-white dark:bg-[#161B26]'
                                }`}
                              >
                                {typeof cell === 'object' ? JSON.stringify(cell) : String(cell)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {(effectiveRole === 'stack' || effectiveRole === 'queue') && Array.isArray(value) && (
            <div className="space-y-2">
              <div className="text-[11px] font-mono text-slate-500">
                {effectiveRole === 'stack'
                  ? zh
                    ? '栈底 → 栈顶 (Top)'
                    : 'Bottom → Top'
                  : zh
                    ? '队首 (Front) → 队尾 (Back)'
                    : 'Front → Back'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {value.slice(0, 48).map((item, idx) => {
                  const isEdge =
                    effectiveRole === 'stack' ? idx === value.length - 1 : idx === 0;
                  return (
                    <div
                      key={idx}
                      className={`px-3 py-1.5 rounded border font-mono text-xs ${
                        isEdge
                          ? 'border-emerald-500 bg-emerald-500/15 font-bold text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-300 dark:border-white/15 bg-white dark:bg-[#161B26]'
                      }`}
                    >
                      {typeof item === 'object' ? JSON.stringify(item) : String(item)}
                    </div>
                  );
                })}
                {value.length === 0 && (
                  <span className="text-slate-400 font-mono">[] ({zh ? '空' : 'empty'})</span>
                )}
              </div>
            </div>
          )}

          {effectiveRole === 'bitset' && typeof value === 'number' && (
            <div className="space-y-2">
              <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                {effectiveVar} = {value} (0b{(value >>> 0).toString(2)})
              </div>
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: Math.min(32, Math.max(8, value.toString(2).length)) })
                  .map((_, i, arr) => arr.length - 1 - i)
                  .map((bitIdx) => {
                    const set = ((value >>> bitIdx) & 1) === 1;
                    return (
                      <div key={bitIdx} className="flex flex-col items-center">
                        <div
                          className={`w-7 h-7 flex items-center justify-center rounded border font-mono text-xs font-bold ${
                            set
                              ? 'border-blue-500 bg-blue-600 text-white'
                              : 'border-slate-300 dark:border-white/15 bg-white dark:bg-[#161B26] text-slate-400'
                          }`}
                        >
                          {set ? 1 : 0}
                        </div>
                        <span className="text-[9px] font-mono text-slate-400">{bitIdx}</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {effectiveRole === 'graph' && isEdgeArray(value) && (() => {
            const nodes = Array.from(new Set(value.flatMap((e) => [e[0], e[1]]))).slice(0, 20);
            const R = 90;
            const cx = 140;
            const cy = 120;
            const pos = new Map<number, { x: number; y: number }>();
            nodes.forEach((n, idx) => {
              const angle = (2 * Math.PI * idx) / Math.max(1, nodes.length) - Math.PI / 2;
              pos.set(n, { x: cx + R * Math.cos(angle), y: cy + R * Math.sin(angle) });
            });
            return (
              <svg ref={svgRef} width={300} height={250} className="overflow-visible">
                {value.slice(0, 40).map(([u, v, w], idx) => {
                  const p1 = pos.get(u);
                  const p2 = pos.get(v);
                  if (!p1 || !p2) return null;
                  return (
                    <g key={idx}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#64748B"
                        strokeWidth={1.5}
                      />
                      {w !== undefined && (
                        <text
                          x={(p1.x + p2.x) / 2}
                          y={(p1.y + p2.y) / 2 - 4}
                          fontSize={10}
                          fill="#F59E0B"
                          textAnchor="middle"
                        >
                          {w}
                        </text>
                      )}
                    </g>
                  );
                })}
                {nodes.map((n) => {
                  const p = pos.get(n)!;
                  const active = activePointers.some((ptr) => (ptr.name === 'u' || ptr.name === 'v') && ptr.val === n);
                  return (
                    <g key={n}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={15}
                        fill={active ? '#F59E0B' : '#2563EB'}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <text
                        x={p.x}
                        y={p.y + 4}
                        fontSize={11}
                        fontWeight="bold"
                        fill="#FFFFFF"
                        textAnchor="middle"
                      >
                        {n}
                      </text>
                    </g>
                  );
                })}
              </svg>
            );
          })()}

          {effectiveRole === 'raw' && (
            <pre className="font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {JSON.stringify(value, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
