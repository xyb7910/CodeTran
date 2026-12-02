import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bug,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  Maximize2,
  Minimize2,
  Play,
  ShieldAlert,
  Terminal,
  TerminalSquare,
  Trash2,
  X,
} from 'lucide-react';
import {
  IdeBottomTab,
  IdeDiagnostic,
  IdeProject,
  IdeRunResult,
} from '../../../types/ideDebug';
import { evaluateWatchExpression } from '../../../utils/safeExprEvaluator';

interface IdeBottomConsoleProps {
  zh: boolean;
  project: IdeProject;
  activeTab: IdeBottomTab;
  maximized: boolean;
  lastRunResult: IdeRunResult | null;
  diagnostics: IdeDiagnostic[];
  debugLocals: Record<string, unknown>;
  onChangeTab: (tab: IdeBottomTab) => void;
  onToggleMaximize: () => void;
  onClosePanel: () => void;
  onUpdateStdin: (stdin: string) => void;
  onRunWithStdin: () => void;
  onRunWithSanitizer?: () => void;
  onJumpToDiagnostic: (diag: IdeDiagnostic) => void;
  onOpenDebugStudioTab: (tab: 'stress' | 'benchmark' | 'debugger') => void;
}

function formatMemoryUsage(memoryKb?: number): string | null {
  if (!memoryKb || memoryKb <= 0) return null;
  if (memoryKb >= 1024) return `${(memoryKb / 1024).toFixed(1)} MB`;
  return `${memoryKb} KB`;
}

export const IdeBottomConsole: React.FC<IdeBottomConsoleProps> = ({
  zh,
  project,
  activeTab,
  maximized,
  lastRunResult,
  diagnostics,
  debugLocals,
  onChangeTab,
  onToggleMaximize,
  onClosePanel,
  onUpdateStdin,
  onRunWithStdin,
  onRunWithSanitizer,
  onJumpToDiagnostic,
  onOpenDebugStudioTab,
}) => {
  const [termCmd, setTermCmd] = useState('');
  const [termLog, setTermLog] = useState<string[]>([
    'CodeTransit Interactive Runner Ready. Type "run", "clear", or stdin command.',
  ]);
  const [debugExpr, setDebugExpr] = useState('');
  const [debugConsoleLog, setDebugConsoleLog] = useState<Array<{ expr: string; output: string; isErr: boolean }>>([]);
  const [copiedStdout, setCopiedStdout] = useState(false);

  const tabs: Array<{ id: IdeBottomTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'output', label: 'Output', icon: <TerminalSquare className="w-3.5 h-3.5" /> },
    {
      id: 'problems',
      label: 'Problems',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      count: diagnostics.length,
    },
    {
      id: 'testcases',
      label: 'Test Cases',
      icon: <FlaskConical className="w-3.5 h-3.5" />,
      count: project.testCases.length,
    },
    { id: 'terminal', label: 'Terminal', icon: <Terminal className="w-3.5 h-3.5" /> },
    { id: 'debugconsole', label: 'Debug Console', icon: <Bug className="w-3.5 h-3.5" /> },
    { id: 'stress', label: 'Stress Test', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'performance', label: 'Performance', icon: <Activity className="w-3.5 h-3.5" /> },
  ];

  const handleTermSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = termCmd.trim();
    if (!cmd) return;
    setTermCmd('');
    if (cmd === 'clear') {
      setTermLog([]);
      return;
    }
    if (cmd === 'run') {
      setTermLog((prev) => [...prev, '$ run', 'Triggering execution with current stdin...']);
      onRunWithStdin();
      return;
    }
    if (cmd === 'help') {
      setTermLog((prev) => [
        ...prev,
        '$ help',
        'Commands: run (execute active file), clear (clear terminal), stdin <text> (set stdin)',
      ]);
      return;
    }
    if (cmd.startsWith('stdin ')) {
      const nextStdin = cmd.slice(6);
      onUpdateStdin(nextStdin);
      setTermLog((prev) => [...prev, `$ stdin ${nextStdin}`, 'Updated stdin buffer.']);
      return;
    }
    setTermLog((prev) => [
      ...prev,
      `$ ${cmd}`,
      zh ? '提示：安全沙盒仅支持内建指令 (run / stdin <text> / clear / help)。' : 'Sandbox supports built-ins: run, stdin <text>, clear, help.',
    ]);
  };

  const handleDebugExprSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expr = debugExpr.trim();
    if (!expr) return;
    setDebugExpr('');
    const res = evaluateWatchExpression(expr, debugLocals);
    setDebugConsoleLog((prev) => [
      ...prev,
      {
        expr,
        output: res.ok ? JSON.stringify(res.value) : res.error,
        isErr: !res.ok,
      },
    ]);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#0F131C] border-t border-slate-200 dark:border-white/10">
      {/* Console Tab Bar */}
      <div className="px-3 h-9 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-white/[0.02]">
        <div className="flex items-center gap-3 overflow-x-auto text-xs font-medium">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`h-9 border-b-2 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="font-mono text-[10px] tabular-nums opacity-75">({tab.count})</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMaximize}
            title={maximized ? (zh ? '还原高度' : 'Restore') : zh ? '最大化底部面板' : 'Maximize'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
          >
            {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClosePanel}
            title={zh ? '收起控制台 (Ctrl+J)' : 'Close Panel (Ctrl+J)'}
            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
          >
            {maximized ? <ChevronDown className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Console Body */}
      <div className="flex-1 overflow-auto p-3 text-xs">
        {activeTab === 'output' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 h-full min-h-[120px]">
            <div className="md:col-span-4 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                <span>{zh ? '标准输入 (Stdin)' : 'Standard Input'}</span>
                <div className="flex items-center gap-1.5">
                  {project.testCases.slice(0, 4).map((tc, idx) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => onUpdateStdin(tc.input)}
                      title={tc.name}
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 font-mono text-[10px] cursor-pointer"
                    >
                      #{idx + 1}
                    </button>
                  ))}
                  {project.stdinText.trim() && (
                    <button
                      type="button"
                      onClick={() => onUpdateStdin('')}
                      title={zh ? '清空输入' : 'Clear stdin'}
                      className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRunWithStdin}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold flex items-center gap-1 cursor-pointer ml-1"
                  >
                    <Play className="w-3 h-3" />
                    <span>{zh ? '运行' : 'Run'}</span>
                  </button>
                </div>
              </div>
              <textarea
                value={project.stdinText}
                onChange={(e) => onUpdateStdin(e.target.value)}
                className="flex-1 min-h-[96px] p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-[11px] resize-none"
                placeholder={zh ? '输入 Stdin 测试数据，或点击上方 #1/#2 快速填充样例...' : 'Enter stdin or pick #1/#2 sample...'}
              />
            </div>

            <div className="md:col-span-8 flex flex-col gap-1.5 min-h-[100px]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-500 truncate max-w-[340px]">
                  {lastRunResult?.compileCommand ? (
                    <span className="font-mono">{lastRunResult.compileCommand}</span>
                  ) : (
                    zh ? '标准输出与编译日志' : 'Stdout & Build Log'
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {lastRunResult && (
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        lastRunResult.ok
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {lastRunResult.status || (lastRunResult.ok ? 'AC' : 'RE')} · {lastRunResult.durationMs} ms
                      {formatMemoryUsage(lastRunResult.memoryKb)
                        ? ` · ${formatMemoryUsage(lastRunResult.memoryKb)}`
                        : ''}
                      {' · '}
                      {lastRunResult.engine || 'sandbox'}
                    </span>
                  )}
                  {lastRunResult?.stdout && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(lastRunResult.stdout);
                        setCopiedStdout(true);
                        setTimeout(() => setCopiedStdout(false), 1400);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedStdout ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedStdout ? (zh ? '已复制' : 'Copied') : zh ? '复制' : 'Copy'}</span>
                    </button>
                  )}
                  {lastRunResult && !lastRunResult.ok && lastRunResult.status !== 'CE' && (
                    <>
                      {onRunWithSanitizer && (
                        <button
                          type="button"
                          onClick={onRunWithSanitizer}
                          className="px-1.5 py-0.5 rounded border border-rose-500/35 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldAlert className="w-3 h-3" />
                          <span>{zh ? 'ASan 重测' : 'Run ASan'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDebugStudioTab('debugger')}
                        className="px-1.5 py-0.5 rounded border border-amber-500/35 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 flex items-center gap-1 cursor-pointer"
                      >
                        <Bug className="w-3 h-3" />
                        <span>{zh ? '单步追踪' : 'Step Trace'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1 flex flex-col gap-2 min-h-[96px]">
                {lastRunResult?.stderr && (
                  <pre className="p-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-mono text-[11px] whitespace-pre-wrap max-h-28 overflow-auto">
                    {lastRunResult.stderr}
                  </pre>
                )}
                <pre className="flex-1 p-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 font-mono text-[11px] whitespace-pre-wrap overflow-auto">
                  {lastRunResult
                    ? lastRunResult.stdout || (lastRunResult.ok ? (zh ? '(程序无输出)' : '(empty stdout)') : '')
                    : zh
                      ? '按 Ctrl/Cmd + Enter 或 F9 编译并运行当前程序。'
                      : 'Press Ctrl/Cmd + Enter or F9 to compile and run.'}
                </pre>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'problems' && (
          <div className="space-y-1.5">
            {diagnostics.length === 0 ? (
              <div className="p-4 text-center text-slate-500">
                {zh ? '当前无编译错误或警告。' : 'No compile errors or warnings detected.'}
              </div>
            ) : (
              diagnostics.map((d, idx) => (
                <button
                  key={idx}
                  type="button"
                  onDoubleClick={() => onJumpToDiagnostic(d)}
                  onClick={() => onJumpToDiagnostic(d)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/[0.04] flex items-start justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {d.severity === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    )}
                    <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                      {d.message}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                    {d.file}:{d.line}:{d.column}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {activeTab === 'testcases' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500">
                  <th className="py-1.5 px-2">Case</th>
                  <th className="py-1.5 px-2">Subtask</th>
                  <th className="py-1.5 px-2">Status</th>
                  <th className="py-1.5 px-2">Time</th>
                  <th className="py-1.5 px-2">Memory</th>
                  <th className="py-1.5 px-2">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {project.testCases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <td className="py-1.5 px-2 font-medium">{tc.name}</td>
                    <td className="py-1.5 px-2 text-slate-500">{tc.subtask}</td>
                    <td
                      className={`py-1.5 px-2 font-bold ${
                        tc.status === 'AC'
                          ? 'text-emerald-500'
                          : tc.status === 'WA' || tc.status === 'RE' || tc.status === 'MLE'
                            ? 'text-rose-500'
                            : 'text-amber-500'
                      }`}
                    >
                      {tc.status}
                    </td>
                    <td className="py-1.5 px-2">{tc.durationMs} ms</td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {formatMemoryUsage(tc.memoryKb) || '—'}
                    </td>
                    <td className="py-1.5 px-2">{tc.status === 'AC' ? tc.score : 0} / {tc.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'terminal' && (
          <div className="flex flex-col h-full min-h-[120px] gap-2 font-mono text-[11px]">
            <div className="flex-1 overflow-auto p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-200 space-y-1">
              {termLog.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
              {lastRunResult?.stdout && (
                <pre className="text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap pt-1">{lastRunResult.stdout}</pre>
              )}
            </div>
            <form onSubmit={handleTermSubmit} className="flex items-center gap-2">
              <span className="text-blue-500 font-bold">$</span>
              <input
                type="text"
                value={termCmd}
                onChange={(e) => setTermCmd(e.target.value)}
                placeholder="run | stdin <data> | clear | help"
                className="flex-1 h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-transparent font-mono text-[11px]"
              />
            </form>
          </div>
        )}

        {activeTab === 'debugconsole' && (
          <div className="flex flex-col h-full min-h-[120px] gap-2 font-mono text-[11px]">
            <div className="flex-1 overflow-auto p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 space-y-1">
              {debugConsoleLog.length === 0 ? (
                <div className="text-slate-500">
                  {zh
                    ? '输入变量或安全表达式在当前调试作用域中求值（先在 Debug Studio 启动单步调试）。'
                    : 'Evaluate expressions against the active debug frame scope.'}
                </div>
              ) : (
                debugConsoleLog.map((entry, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-blue-500">&gt; {entry.expr}</span>
                    <span className={entry.isErr ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                      = {entry.output}
                    </span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleDebugExprSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={debugExpr}
                onChange={(e) => setDebugExpr(e.target.value)}
                placeholder="dp[T] + 1"
                className="flex-1 h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-transparent font-mono text-[11px]"
              />
              <button
                type="submit"
                className="h-7 px-2.5 rounded bg-amber-600 text-white font-sans font-medium cursor-pointer"
              >
                {zh ? '求值' : 'Eval'}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'stress' && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-2">
            <div className="space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                {zh
                  ? `已收集反例 ${project.counterexamples.length} 组 · 共享 main.cpp / brute.cpp / gen.cpp`
                  : `${project.counterexamples.length} counterexample(s) saved`}
              </div>
              <p className="text-slate-500">
                {zh
                  ? '在 Debug Studio 的「自动对拍」与「反例实验室」中可执行批量对拍并缩减反例。'
                  : 'Run automated gen vs brute vs main stress tests in Debug Studio.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenDebugStudioTab('stress')}
              className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
            >
              {zh ? '进入自动对拍工作台' : 'Open Stress Test Lab'}
            </button>
          </div>
        )}

        {activeTab === 'performance' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                {zh ? '最近运行耗时记录' : 'Recent Execution Timings'}
              </span>
              <button
                type="button"
                onClick={() => onOpenDebugStudioTab('benchmark')}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
              >
                {zh ? '打开完整性能实验台 →' : 'Open Benchmark Lab →'}
              </button>
            </div>
            {project.runHistory.length === 0 ? (
              <div className="text-slate-500">{zh ? '暂无运行记录' : 'No run history yet'}</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                {project.runHistory.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="px-3 py-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums"
                  >
                    <span>
                      {r.filePath} · {r.engine}
                    </span>
                    <span className={r.status === 'AC' ? 'text-emerald-500' : 'text-rose-500'}>
                      {r.status} · {r.durationMs} ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
