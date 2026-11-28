import React, { useMemo, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Loader2,
  Play,
  Scissors,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { CounterexampleRecord, IdeProject } from '../../../types/ideDebug';
import { shrinkCounterexample } from '../../../utils/deltaDebugger';
import { codeTransitExecutionProvider } from '../../../utils/executionService';
import { compareSampleOutputs } from '../../../utils/sampleDiff';

interface CounterexampleLabPanelProps {
  zh: boolean;
  project: IdeProject;
  onUpdateProject: (updater: (prev: IdeProject) => IdeProject) => void;
  onLoadInputToDebugger: (input: string) => void;
  onNotify: (msg: string) => void;
}

export const CounterexampleLabPanel: React.FC<CounterexampleLabPanelProps> = ({
  zh,
  project,
  onUpdateProject,
  onLoadInputToDebugger,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(project.counterexamples[0]?.id || '');
  const [shrinkingId, setShrinkingId] = useState<string | null>(null);
  const [retestingId, setRetestingId] = useState<string | null>(null);

  const bruteCode =
    project.files.find((f) => f.kind === 'file' && f.role === 'brute')?.content || '';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return project.counterexamples.filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.note.toLowerCase().includes(q) ||
        c.errorType.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [project.counterexamples, search]);

  const selected: CounterexampleRecord | undefined =
    filtered.find((c) => c.id === selectedId) || filtered[0];

  const handleShrink = async (rec: CounterexampleRecord) => {
    if (shrinkingId) return;
    setShrinkingId(rec.id);
    try {
      const result = await shrinkCounterexample({
        project,
        initialInput: rec.input,
        bruteCode,
      });
      if (result.reduced) {
        onUpdateProject((prev) => ({
          ...prev,
          updatedAt: Date.now(),
          counterexamples: prev.counterexamples.map((c) =>
            c.id === rec.id
              ? {
                  ...c,
                  reducedFromBytes: c.reducedFromBytes || rec.input.length,
                  input: result.reducedInput,
                  expectedOutput: result.expectedOutput || c.expectedOutput,
                  actualOutput: result.actualOutput || c.actualOutput,
                }
              : c
          ),
        }));
        onNotify(
          zh
            ? `缩减成功：${rec.input.length}B → ${result.reducedInput.length}B (尝试 ${result.attempts} 次)`
            : `Shrunk ${rec.input.length}B -> ${result.reducedInput.length}B (${result.attempts} tries)`
        );
      } else {
        onNotify(
          zh
            ? `已尝试 ${result.attempts} 次缩减，当前反例已是最小可复现形态`
            : `Already minimal after ${result.attempts} attempts`
        );
      }
    } finally {
      setShrinkingId(null);
    }
  };

  const handleRetest = async (rec: CounterexampleRecord) => {
    if (retestingId) return;
    setRetestingId(rec.id);
    try {
      const res = await codeTransitExecutionProvider.compileAndRun({
        project,
        cases: [{ id: rec.id, input: rec.input, expectedOutput: rec.expectedOutput }],
      });
      const actual = res.caseResults?.[0]?.stdout ?? res.stdout;
      const caseStatus = res.caseResults?.[0]?.status ?? res.status;
      const matched =
        res.ok &&
        caseStatus !== 'RE' &&
        caseStatus !== 'TLE' &&
        (rec.expectedOutput.trim()
          ? compareSampleOutputs(rec.expectedOutput, actual, 'token').matched
          : true);

      onUpdateProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        counterexamples: prev.counterexamples.map((c) =>
          c.id === rec.id
            ? {
                ...c,
                fixed: matched,
                actualOutput: actual,
              }
            : c
        ),
      }));
      onNotify(
        matched
          ? zh
            ? '回归测试通过！已标记为 Fixed'
            : 'Regression passed! Marked Fixed'
          : zh
            ? `当前正解仍未通过 (${caseStatus || 'WA'})`
            : `Still failing (${caseStatus || 'WA'})`
      );
    } finally {
      setRetestingId(null);
    }
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[460px] text-xs">
      {/* Left List */}
      <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col overflow-hidden">
        <div className="p-3 border-b border-slate-200 dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm">{zh ? '反例实验室' : 'Counterexample Lab'}</span>
            <span className="font-mono text-slate-500">
              {project.counterexamples.filter((c) => c.fixed).length}/{project.counterexamples.length} Fixed
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={zh ? '筛选反例标题、状态、备注...' : 'Filter counterexamples...'}
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              {zh
                ? '暂无收藏反例。在对拍发现 WA/RE 后点击「收藏反例」，即可在此使用 Delta Debugging 自动最小化与回归验证。'
                : 'No counterexamples yet. Save failing cases from Stress Test to shrink & regress-test them here.'}
            </div>
          ) : (
            filtered.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`p-3 cursor-pointer flex items-center justify-between gap-2 ${
                  selected?.id === c.id
                    ? 'bg-blue-500/10'
                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold truncate">
                    {c.starred && <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />}
                    <span className="truncate">{c.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {c.errorType} · {c.input.length}B
                    {c.reducedFromBytes ? ` (was ${c.reducedFromBytes}B)` : ''}
                  </div>
                </div>
                <span
                  className={`font-mono text-[11px] font-bold shrink-0 ${
                    c.fixed ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {c.fixed ? 'FIXED' : c.errorType}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Right Detail */}
      <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col overflow-hidden">
        {!selected ? (
          <div className="flex-1 flex items-center justify-center p-6 text-slate-400">
            {zh ? '在左侧选择一条反例查看详情、自动缩减或回归测试。' : 'Select a counterexample from the left list.'}
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">{selected.title}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      counterexamples: prev.counterexamples.map((c) =>
                        c.id === selected.id ? { ...c, starred: !c.starred } : c
                      ),
                    }))
                  }
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      selected.starred ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={shrinkingId === selected.id}
                  onClick={() => void handleShrink(selected)}
                  className="h-8 px-3 rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {shrinkingId === selected.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Scissors className="w-3.5 h-3.5" />
                  )}
                  <span>{zh ? 'Delta 自动缩减' : 'Shrink (ddmin)'}</span>
                </button>

                <button
                  type="button"
                  disabled={retestingId === selected.id}
                  onClick={() => void handleRetest(selected)}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {retestingId === selected.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{zh ? '回归重测正解' : 'Re-run Main'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onLoadInputToDebugger(selected.input)}
                  className="h-8 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Bug className="w-3.5 h-3.5" />
                  <span>{zh ? '送入单步调试' : 'Debug'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      counterexamples: prev.counterexamples.filter((c) => c.id !== selected.id),
                    }))
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {selected.fixed && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{zh ? '该反例已通过当前正解回归验证 (Fixed)。' : 'Regression verified fixed.'}</span>
              </div>
            )}

            <div>
              <div className="text-slate-500 mb-1 font-semibold">{zh ? '输入数据 (Input)' : 'Input'}</div>
              <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 font-mono text-[11px] whitespace-pre-wrap max-h-40 overflow-auto">
                {selected.input}
              </pre>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
              <div>
                <div className="text-emerald-600 dark:text-emerald-400 mb-1 font-sans font-semibold">
                  {zh ? '期望输出' : 'Expected'}
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 whitespace-pre-wrap max-h-36 overflow-auto">
                  {selected.expectedOutput || '(empty)'}
                </pre>
              </div>
              <div>
                <div className="text-rose-600 dark:text-rose-400 mb-1 font-sans font-semibold">
                  {zh ? '实际输出' : 'Actual'}
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 whitespace-pre-wrap max-h-36 overflow-auto">
                  {selected.actualOutput || '(empty)'}
                </pre>
              </div>
            </div>

            <div>
              <label className="text-slate-500 mb-1 block font-semibold">{zh ? '错误归因笔记' : 'Notes'}</label>
              <textarea
                rows={3}
                value={selected.note}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateProject((prev) => ({
                    ...prev,
                    counterexamples: prev.counterexamples.map((c) =>
                      c.id === selected.id ? { ...c, note: val } : c
                    ),
                  }));
                }}
                placeholder={zh ? '记录边界条件、溢出原因或状态转移漏洞...' : 'Record root cause...'}
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 text-xs"
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
