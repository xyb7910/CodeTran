import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { IdeTestCase } from '../../../types/ideDebug';
import { compareSampleOutputs } from '../../../utils/sampleDiff';

interface IdeTestCasesPanelProps {
  zh: boolean;
  testCases: IdeTestCase[];
  running: boolean;
  onChangeTestCases: (next: IdeTestCase[]) => void;
  onRunSingleCase: (caseId: string) => void;
  onRunAllCases: () => void;
  onRunFailedCases: () => void;
  onSyncOutputsToCodeStudio: () => void;
}

export const IdeTestCasesPanel: React.FC<IdeTestCasesPanelProps> = ({
  zh,
  testCases,
  running,
  onChangeTestCases,
  onRunSingleCase,
  onRunAllCases,
  onRunFailedCases,
  onSyncOutputsToCodeStudio,
}) => {
  const [selectedId, setSelectedId] = useState<string>(() => testCases[0]?.id || '');

  const activeCase = useMemo(
    () => testCases.find((tc) => tc.id === selectedId) || testCases[0] || null,
    [testCases, selectedId]
  );

  const summary = useMemo(() => {
    let ac = 0;
    let totalScore = 0;
    let earnedScore = 0;
    for (const tc of testCases) {
      totalScore += tc.score || 0;
      if (tc.status === 'AC') {
        ac++;
        earnedScore += tc.score || 0;
      }
    }
    return { ac, total: testCases.length, totalScore, earnedScore };
  }, [testCases]);

  const diffPreview = useMemo(() => {
    if (!activeCase) return null;
    if (!activeCase.actualOutput && activeCase.status === 'Pending') return null;
    return compareSampleOutputs(
      activeCase.expectedOutput,
      activeCase.actualOutput,
      activeCase.diffMode,
      activeCase.epsilon ?? 1e-6
    );
  }, [activeCase]);

  const updateCase = (id: string, patch: Partial<IdeTestCase>) => {
    onChangeTestCases(testCases.map((tc) => (tc.id === id ? { ...tc, ...patch } : tc)));
  };

  const addCase = () => {
    const idx = testCases.length + 1;
    const created: IdeTestCase = {
      id: `tc-${Date.now()}`,
      name: `Case #${idx}`,
      subtask: 'Subtask 1',
      score: 20,
      tags: ['custom'],
      input: '',
      expectedOutput: '',
      actualOutput: '',
      stderr: '',
      status: 'Pending',
      durationMs: 0,
      memoryKb: 0,
      diffMode: 'token',
      epsilon: 1e-6,
    };
    onChangeTestCases([...testCases, created]);
    setSelectedId(created.id);
  };

  const moveCase = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= testCases.length) return;
    const copy = [...testCases];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    onChangeTestCases(copy);
  };

  const statusBadgeClass = (status: IdeTestCase['status']) => {
    switch (status) {
      case 'AC':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'WA':
      case 'RE':
        return 'text-rose-600 dark:text-rose-400';
      case 'TLE':
      case 'CE':
        return 'text-amber-600 dark:text-amber-400';
      case 'MLE':
      case 'OLE':
        return 'text-violet-600 dark:text-violet-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 gap-3 text-xs">
      {/* Header Actions & Subtask Score Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
          <span>
            {summary.ac}/{summary.total} AC
          </span>
          <span>·</span>
          <span>
            {summary.earnedScore}/{summary.totalScore} pts
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={addCase}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{zh ? '新增' : 'Add'}</span>
          </button>
          <button
            type="button"
            disabled={running || testCases.every((t) => t.status === 'AC' || t.status === 'Pending')}
            onClick={onRunFailedCases}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{zh ? '重测失败' : 'Re-run Failed'}</span>
          </button>
          <button
            type="button"
            onClick={onSyncOutputsToCodeStudio}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            {zh ? '导出至 Code Studio' : 'Export to Canvas'}
          </button>
          <button
            type="button"
            disabled={running || testCases.length === 0}
            onClick={onRunAllCases}
            className="h-7 px-2.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{zh ? '全部评测' : 'Run All'}</span>
          </button>
        </div>
      </div>

      {/* Case Selector Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {testCases.map((tc, idx) => (
          <button
            key={tc.id}
            type="button"
            onClick={() => setSelectedId(tc.id)}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
              activeCase?.id === tc.id
                ? 'border-blue-500 bg-blue-500/10 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <span>#{idx + 1}</span>
            <span className={statusBadgeClass(tc.status)}>{tc.status}</span>
            {tc.stale && <span className="text-amber-500">*</span>}
          </button>
        ))}
      </div>

      {/* Selected Case Detail */}
      {!activeCase ? (
        <div className="p-6 text-center text-slate-500 border border-dashed border-slate-200 dark:border-white/10 rounded-lg">
          {zh ? '暂无测试样例，点击「新增」添加。' : 'No test cases yet.'}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={activeCase.name}
                onChange={(e) => updateCase(activeCase.id, { name: e.target.value })}
                className="w-28 h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-transparent font-medium text-xs"
              />
              <input
                type="text"
                value={activeCase.subtask}
                onChange={(e) => updateCase(activeCase.id, { subtask: e.target.value })}
                placeholder="Subtask"
                className="w-24 h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-transparent text-[11px]"
              />
              <input
                type="number"
                value={activeCase.score}
                min={0}
                max={100}
                onChange={(e) => updateCase(activeCase.id, { score: Number(e.target.value) || 0 })}
                title={zh ? '分值' : 'Score'}
                className="w-14 h-7 px-1.5 rounded border border-slate-300 dark:border-white/15 bg-transparent font-mono text-[11px]"
              />
            </div>

            <div className="flex items-center gap-1">
              <select
                value={activeCase.diffMode}
                onChange={(e) =>
                  updateCase(activeCase.id, {
                    diffMode: e.target.value as IdeTestCase['diffMode'],
                  })
                }
                className="h-7 px-1.5 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px]"
              >
                <option value="token">Token Diff</option>
                <option value="line">Line Diff</option>
                <option value="char">Char Diff</option>
                <option value="float">Float ε=1e-6</option>
              </select>

              <button
                type="button"
                disabled={running}
                onClick={() => onRunSingleCase(activeCase.id)}
                title={zh ? '运行此样例' : 'Run this case'}
                className="h-7 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>{zh ? '单测' : 'Run'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateCase(activeCase.id, {
                    input: activeCase.expectedOutput,
                    expectedOutput: activeCase.input,
                  })
                }
                title={zh ? '交换输入与期望输出' : 'Swap Input/Expected'}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const idx = testCases.findIndex((t) => t.id === activeCase.id);
                  moveCase(idx, -1);
                }}
                title={zh ? '上移' : 'Move Up'}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const idx = testCases.findIndex((t) => t.id === activeCase.id);
                  moveCase(idx, 1);
                }}
                title={zh ? '下移' : 'Move Down'}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const clone: IdeTestCase = {
                    ...activeCase,
                    id: `tc-${Date.now()}`,
                    name: `${activeCase.name} (Copy)`,
                  };
                  onChangeTestCases([...testCases, clone]);
                  setSelectedId(clone.id);
                }}
                title={zh ? '复制样例' : 'Duplicate'}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              {testCases.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChangeTestCases(testCases.filter((t) => t.id !== activeCase.id))}
                  title={zh ? '删除样例' : 'Delete'}
                  className="p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <div>
              <div className="text-[11px] text-slate-500 mb-1">Input</div>
              <textarea
                rows={3}
                value={activeCase.input}
                onChange={(e) => updateCase(activeCase.id, { input: e.target.value })}
                className="w-full p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-[11px] resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <div className="text-[11px] text-slate-500 mb-1">Expected Output</div>
                <textarea
                  rows={3}
                  value={activeCase.expectedOutput}
                  onChange={(e) => updateCase(activeCase.id, { expectedOutput: e.target.value })}
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-[11px] resize-y"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                  <span>Actual Output</span>
                  <span className={`font-mono font-bold tabular-nums ${statusBadgeClass(activeCase.status)}`}>
                    {activeCase.status} · {activeCase.durationMs} ms
                    {activeCase.memoryKb > 0
                      ? activeCase.memoryKb >= 1024
                        ? ` · ${(activeCase.memoryKb / 1024).toFixed(1)} MB`
                        : ` · ${activeCase.memoryKb} KB`
                      : ''}
                    {activeCase.stale ? (zh ? ' (已过期)' : ' (stale)') : ''}
                  </span>
                </div>
                <pre className="min-h-[74px] max-h-[140px] overflow-auto p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 font-mono text-[11px] whitespace-pre-wrap">
                  {activeCase.actualOutput || activeCase.stderr || '—'}
                </pre>
              </div>
            </div>

            {diffPreview && diffPreview.hasActual && (
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="flex items-center gap-1">
                    {diffPreview.matched ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : activeCase.status === 'RE' || activeCase.status === 'TLE' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-500" />
                    )}
                    <span>{diffPreview.summary}</span>
                  </span>
                  <span className="text-slate-400">{activeCase.diffMode}</span>
                </div>
                {!diffPreview.matched && (
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <div className="p-1.5 rounded bg-black/15 overflow-auto max-h-24 whitespace-pre-wrap">
                      {diffPreview.expectedParts.map((p, i) => (
                        <span
                          key={i}
                          className={
                            p.status === 'removed'
                              ? 'bg-emerald-500/25 text-emerald-300 underline'
                              : ''
                          }
                        >
                          {p.value}
                        </span>
                      ))}
                    </div>
                    <div className="p-1.5 rounded bg-black/15 overflow-auto max-h-24 whitespace-pre-wrap">
                      {diffPreview.actualParts.map((p, i) => (
                        <span
                          key={i}
                          className={
                            p.status === 'added' ? 'bg-rose-500/25 text-rose-300 underline' : ''
                          }
                        >
                          {p.value}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
