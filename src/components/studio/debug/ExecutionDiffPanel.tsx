import React, { useMemo, useState } from 'react';
import { GitCompare, Loader2, Play } from 'lucide-react';
import { DebugTraceResult, IdeProject } from '../../../types/ideDebug';
import { traceCodeInSandbox } from '../../../utils/codeSandbox';
import { compareSampleOutputs } from '../../../utils/sampleDiff';

interface ExecutionDiffPanelProps {
  zh: boolean;
  project: IdeProject;
}

export const ExecutionDiffPanel: React.FC<ExecutionDiffPanelProps> = ({ zh, project }) => {
  const mainFile =
    project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
    project.files.find((f) => f.id === project.activeFileId) ||
    project.files[0];
  const bruteFile = project.files.find((f) => f.kind === 'file' && f.role === 'brute');

  const [inputText, setInputText] = useState(project.stdinText || '');
  const [running, setRunning] = useState(false);
  const [refTrace, setRefTrace] = useState<DebugTraceResult | null>(null);
  const [candTrace, setCandTrace] = useState<DebugTraceResult | null>(null);
  const [stepIdx, setStepIdx] = useState(0);

  const handleRunDiff = async () => {
    if (running || !mainFile) return;
    setRunning(true);
    try {
      const lang = project.compilerProfile.language;
      const [refRes, candRes] = await Promise.all([
        traceCodeInSandbox(bruteFile?.content || mainFile.content, lang, inputText, 2500),
        traceCodeInSandbox(mainFile.content, lang, inputText, 2500),
      ]);
      setRefTrace(refRes);
      setCandTrace(candRes);

      // Find first step where outputs or shared variable values diverge
      const maxLen = Math.min(refRes.steps.length, candRes.steps.length);
      let firstDiv = 0;
      for (let i = 0; i < maxLen; i++) {
        if (refRes.steps[i].stdout !== candRes.steps[i].stdout) {
          firstDiv = i;
          break;
        }
        firstDiv = i;
      }
      setStepIdx(firstDiv);
    } finally {
      setRunning(false);
    }
  };

  const maxSteps = Math.max(refTrace?.steps.length ?? 0, candTrace?.steps.length ?? 0);
  const refStep = refTrace?.steps[Math.min(stepIdx, Math.max(0, (refTrace?.steps.length ?? 1) - 1))];
  const candStep = candTrace?.steps[Math.min(stepIdx, Math.max(0, (candTrace?.steps.length ?? 1) - 1))];

  const outputDiff = useMemo(() => {
    if (!refTrace || !candTrace) return null;
    return compareSampleOutputs(refTrace.finalStdout, candTrace.finalStdout, 'token');
  }, [refTrace, candTrace]);

  const divergedVars = useMemo(() => {
    if (!refStep || !candStep) return [];
    const keys = Array.from(
      new Set([...Object.keys(refStep.locals || {}), ...Object.keys(candStep.locals || {})])
    );
    return keys
      .map((k) => {
        const v1 = JSON.stringify(refStep.locals[k]);
        const v2 = JSON.stringify(candStep.locals[k]);
        return { key: k, refVal: v1 ?? '—', candVal: v2 ?? '—', same: v1 === v2 };
      })
      .filter((x) => !x.same);
  }, [refStep, candStep]);

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0 text-xs">
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-semibold">
          <GitCompare className="w-4 h-4 text-blue-500" />
          <span>
            {zh
              ? `同输入双版本执行轨迹比对：${bruteFile?.path || 'brute.cpp'} vs ${mainFile?.path || 'main.cpp'}`
              : `Execution Diff: ${bruteFile?.path || 'brute.cpp'} vs ${mainFile?.path || 'main.cpp'}`}
          </span>
        </div>

        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunDiff()}
          className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{zh ? '对比双程序轨迹' : 'Compare Executions'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] space-y-2">
          <div className="font-semibold text-slate-600 dark:text-slate-300">
            {zh ? '共享对比输入 (Stdin)' : 'Shared Input'}
          </div>
          <textarea
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-xs"
          />
        </div>

        <div className="lg:col-span-7 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{zh ? '最终输出一致性' : 'Final Output Match'}</span>
            {outputDiff && (
              <span
                className={`font-mono font-bold ${
                  outputDiff.matched ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {outputDiff.matched ? 'MATCHED (AC)' : `DIVERGED (${outputDiff.summary})`}
              </span>
            )}
          </div>

          {maxSteps > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                <span>
                  Step {stepIdx + 1} / {maxSteps}
                </span>
                <span>
                  Ref Ln {refStep?.line ?? '—'} · Cand Ln {candStep?.line ?? '—'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, maxSteps - 1)}
                value={stepIdx}
                onChange={(e) => setStepIdx(Number(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Variable & Output Divergence */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[260px]">
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-3 flex flex-col overflow-hidden">
          <div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-2">
            {zh ? '参考版本 (Brute)' : 'Reference (Brute)'}
          </div>
          <pre className="p-2 rounded bg-slate-50 dark:bg-black/30 font-mono text-[11px] whitespace-pre-wrap mb-2 max-h-32 overflow-auto">
            {refStep?.stdout || refTrace?.finalStdout || '(empty)'}
          </pre>
          <div className="flex-1 overflow-auto font-mono text-[11px] space-y-1">
            {Object.entries(refStep?.locals || {}).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <span className="text-blue-500">{k}</span>
                <span className="truncate">{JSON.stringify(v)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-3 flex flex-col overflow-hidden">
          <div className="font-semibold text-amber-600 dark:text-amber-400 mb-2">
            {zh ? '当前步差异变量' : 'Diverged Variables at Step'}
          </div>
          {divergedVars.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 text-center">
              {refTrace && candTrace
                ? zh
                  ? '当前步同名变量状态一致，或两程序变量命名不同。'
                  : 'Matching variable names agree at this step.'
                : zh
                  ? '点击「对比双程序轨迹」开始分析。'
                  : 'Run comparison to inspect variable divergence.'}
            </div>
          ) : (
            <div className="flex-1 overflow-auto divide-y divide-slate-200 dark:divide-white/10 font-mono text-[11px]">
              {divergedVars.map((d) => (
                <div key={d.key} className="py-1.5 space-y-0.5">
                  <div className="font-bold text-rose-500">{d.key}</div>
                  <div className="text-emerald-600 dark:text-emerald-400 truncate">ref: {d.refVal}</div>
                  <div className="text-rose-600 dark:text-rose-400 truncate">cand: {d.candVal}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-3 flex flex-col overflow-hidden">
          <div className="font-semibold text-blue-600 dark:text-blue-400 mb-2">
            {zh ? '候选版本 (Main)' : 'Candidate (Main)'}
          </div>
          <pre className="p-2 rounded bg-slate-50 dark:bg-black/30 font-mono text-[11px] whitespace-pre-wrap mb-2 max-h-32 overflow-auto">
            {candStep?.stdout || candTrace?.finalStdout || '(empty)'}
          </pre>
          <div className="flex-1 overflow-auto font-mono text-[11px] space-y-1">
            {Object.entries(candStep?.locals || {}).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <span className="text-blue-500">{k}</span>
                <span className="truncate">{JSON.stringify(v)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
