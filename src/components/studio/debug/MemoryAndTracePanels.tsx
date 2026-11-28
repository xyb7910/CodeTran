import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { DebugTraceResult, ExecCapabilities, IdeProject, IdeRunResult, TraceEvent } from '../../../types/ideDebug';
import { codeTransitExecutionProvider } from '../../../utils/executionService';

interface MemoryInspectorPanelProps {
  zh: boolean;
  project: IdeProject;
  capabilities: ExecCapabilities | null;
  lastRunResult: IdeRunResult | null;
  onSaveRunResult: (res: IdeRunResult) => void;
}

export const MemoryInspectorPanel: React.FC<MemoryInspectorPanelProps> = ({
  zh,
  project,
  capabilities,
  lastRunResult,
  onSaveRunResult,
}) => {
  const [checking, setChecking] = useState(false);

  const handleRunSanitizer = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const sanProject: IdeProject = {
        ...project,
        compilerProfile: {
          ...project.compilerProfile,
          preset: 'sanitizer',
          optimization: '-O1',
          debugInfo: true,
          warnings: true,
          sanitizer: true,
        },
      };
      const res = await codeTransitExecutionProvider.compileAndRun({
        project: sanProject,
        cases: [{ id: 'san-check', input: project.stdinText || '' }],
      });
      onSaveRunResult(res);
    } finally {
      setChecking(false);
    }
  };

  const findings = lastRunResult?.sanitizerFindings || [];
  const warnings = (lastRunResult?.diagnostics || []).filter((d) => d.severity !== 'note');

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0 text-xs">
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-sm flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            <span>{zh ? 'ASan / UBSan 运行时内存与未定义行为检查' : 'ASan / UBSan Runtime Check'}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {capabilities?.asanAvailable
              ? zh
                ? '本地编译器支持 AddressSanitizer 与 UndefinedBehaviorSanitizer，可捕获真实数组越界、UAF、整数溢出与除以零。'
                : 'ASan & UBSan active on native compiler toolchain.'
              : zh
                ? '当前为浏览器隔离沙盒模式，未连接原生 ASan 工具链，仅显示脚本/沙盒静态诊断。'
                : 'Browser sandbox active; native ASan requires local GCC/Clang execution.'}
          </p>
        </div>

        <button
          type="button"
          disabled={checking || !capabilities?.asanAvailable}
          onClick={() => void handleRunSanitizer()}
          className="h-8 px-4 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
          <span>{zh ? '运行 Sanitizer 检测' : 'Run Sanitizer Check'}</span>
        </button>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[300px]">
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-4 space-y-3 overflow-y-auto">
          <div className="font-semibold">
            {zh ? `Sanitizer 捕获项 (${findings.length})` : `Sanitizer Findings (${findings.length})`}
          </div>
          {findings.length === 0 ? (
            <div className="p-6 rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-center text-slate-400">
              {lastRunResult?.status === 'AC' && capabilities?.asanAvailable ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  {zh ? '在当前输入下未触发 ASan / UBSan 运行时告警' : 'No sanitizer violations on current stdin'}
                </span>
              ) : (
                zh ? '运行「Sanitizer 检测」以验证指针越界、堆损坏与未定义行为。' : 'Run Sanitizer Check to inspect runtime memory diagnostics.'
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {findings.map((f, idx) => (
                <div key={idx} className="p-3 rounded-lg border border-rose-500/35 bg-rose-500/10 space-y-1.5">
                  <div className="font-bold text-rose-600 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      [{f.kind.toUpperCase()}] {f.summary}
                    </span>
                  </div>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-rose-700 dark:text-rose-200">
                    {f.rawExcerpt}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-4 space-y-3 overflow-y-auto">
          <div className="font-semibold">
            {zh ? `编译期警告与静态诊断 (-Wall -Wextra, ${warnings.length})` : `Compiler Warnings (${warnings.length})`}
          </div>
          {warnings.length === 0 ? (
            <div className="p-6 rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-center text-slate-400">
              {zh ? '当前无编译器诊断条目。' : 'No compiler warnings or errors.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 font-mono text-[11px]">
              {warnings.map((d, idx) => (
                <div key={idx} className="py-2 space-y-0.5">
                  <div className="font-semibold text-amber-600 dark:text-amber-300">
                    {d.file}:{d.line}:{d.column} [{d.severity}]
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">{d.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

interface TraceExplorerPanelProps {
  zh: boolean;
  trace: DebugTraceResult | null;
  currentStepIndex: number;
  onJumpToStep: (idx: number) => void;
}

export const TraceExplorerPanel: React.FC<TraceExplorerPanelProps> = ({
  zh,
  trace,
  currentStepIndex,
  onJumpToStep,
}) => {
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const events: TraceEvent[] = useMemo(() => {
    if (!trace?.events) return [];
    if (typeFilter === 'ALL') return trace.events;
    return trace.events.filter((e) => e.type === typeFilter);
  }, [trace, typeFilter]);

  const handleExportTraceJson = () => {
    if (!trace) return;
    const blob = new Blob([JSON.stringify(trace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trace-${trace.runId || Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 text-xs">
      <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold">{zh ? '结构化执行事件流' : 'Structured Trace Events'}</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px]"
          >
            <option value="ALL">ALL ({trace?.events?.length ?? 0})</option>
            <option value="VARIABLE_UPDATE">VARIABLE_UPDATE</option>
            <option value="ARRAY_WRITE">ARRAY_WRITE</option>
            <option value="FUNCTION_ENTER">FUNCTION_ENTER</option>
            <option value="FUNCTION_EXIT">FUNCTION_EXIT</option>
            <option value="RECURSION_ENTER">RECURSION_ENTER</option>
          </select>
        </div>

        <button
          type="button"
          disabled={!trace}
          onClick={handleExportTraceJson}
          className="h-7 px-2.5 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-45 flex items-center gap-1 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{zh ? '导出 Trace JSON' : 'Export JSON'}</span>
        </button>
      </div>

      <div className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-auto">
        {events.length === 0 ? (
          <div className="p-8 text-center text-slate-400">
            {zh
              ? '在调试器中点击「启动调试」后，此处将记录每步变量变更、数组写入与函数递归调用事件。'
              : 'Start a debugging session to inspect structured execution trace events.'}
          </div>
        ) : (
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] text-slate-500">
              <tr>
                <th className="p-2">Step</th>
                <th className="p-2">Line</th>
                <th className="p-2">Type</th>
                <th className="p-2">Target</th>
                <th className="p-2">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {events.slice(0, 500).map((ev) => (
                <tr
                  key={ev.id}
                  onClick={() => onJumpToStep(ev.step)}
                  className={`cursor-pointer ${
                    ev.step === currentStepIndex
                      ? 'bg-amber-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <td className="p-2 font-bold">{ev.step + 1}</td>
                  <td className="p-2">{ev.line ?? '—'}</td>
                  <td className="p-2 text-blue-600 dark:text-blue-400">{ev.type}</td>
                  <td className="p-2 font-semibold">{ev.target || '—'}</td>
                  <td className="p-2 truncate max-w-[280px]">
                    {ev.before !== undefined ? `${JSON.stringify(ev.before)} → ` : ''}
                    {ev.after !== undefined ? JSON.stringify(ev.after) : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
