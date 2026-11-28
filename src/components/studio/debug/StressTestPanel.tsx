import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Bug,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Square,
  XCircle,
} from 'lucide-react';
import { CounterexampleRecord, IdeProject, StressRoundOutcome } from '../../../types/ideDebug';
import { runStressBatch } from '../../../utils/executionService';
import { DEFAULT_COMPETITIVE_BRUTE_CPP, DEFAULT_COMPETITIVE_GEN_CPP } from '../../../constants/cppTemplates';

interface StressTestPanelProps {
  zh: boolean;
  project: IdeProject;
  onUpdateProject: (updater: (prev: IdeProject) => IdeProject) => void;
  onLoadFailingInputToDebugger: (input: string) => void;
  onOpenCounterexampleLab: () => void;
  onNotify: (msg: string) => void;
}

export const StressTestPanel: React.FC<StressTestPanelProps> = ({
  zh,
  project,
  onUpdateProject,
  onLoadFailingInputToDebugger,
  onOpenCounterexampleLab,
  onNotify,
}) => {
  const mainFile =
    project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
    project.files.find((f) => f.id === project.activeFileId) ||
    project.files[0];
  const bruteFile = project.files.find((f) => f.kind === 'file' && f.role === 'brute');
  const genFile = project.files.find((f) => f.kind === 'file' && f.role === 'gen');
  const checkerFile = project.files.find((f) => f.kind === 'file' && f.role === 'checker');

  const [activeCodeTab, setActiveCodeTab] = useState<'main' | 'brute' | 'gen' | 'checker'>('brute');
  const [totalRounds, setTotalRounds] = useState(50);
  const [baseSeed, setBaseSeed] = useState(202601);
  const [stopOnFailure, setStopOnFailure] = useState(true);
  const [diffMode, setDiffMode] = useState<'token' | 'line' | 'float'>('token');

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [engineUsed, setEngineUsed] = useState<string>('');
  const [compileErr, setCompileErr] = useState<string | null>(null);
  const [rounds, setRounds] = useState<StressRoundOutcome[]>([]);
  const [selectedRound, setSelectedRound] = useState<StressRoundOutcome | null>(null);

  const stopRef = useRef(false);
  const pauseRef = useRef(false);

  const editedFile = useMemo(() => {
    if (activeCodeTab === 'main') return mainFile;
    if (activeCodeTab === 'brute') return bruteFile;
    if (activeCodeTab === 'gen') return genFile;
    return checkerFile;
  }, [activeCodeTab, mainFile, bruteFile, genFile, checkerFile]);

  const updateRoleFileContent = (role: 'main' | 'brute' | 'gen' | 'checker', content: string) => {
    onUpdateProject((prev) => {
      const existing = prev.files.find((f) => f.kind === 'file' && f.role === role);
      if (existing) {
        return {
          ...prev,
          updatedAt: Date.now(),
          files: prev.files.map((f) =>
            f.id === existing.id ? { ...f, content, updatedAt: Date.now() } : f
          ),
        };
      }
      const newFile = {
        id: `vf-${role}-${Date.now()}`,
        path: `${role}.cpp`,
        name: `${role}.cpp`,
        kind: 'file' as const,
        language: 'cpp17' as const,
        role,
        content,
        savedContent: content,
        updatedAt: Date.now(),
      };
      return {
        ...prev,
        updatedAt: Date.now(),
        files: [...prev.files, newFile],
      };
    });
  };

  const stats = useMemo(() => {
    let ac = 0;
    let wa = 0;
    let re = 0;
    let tle = 0;
    let err = 0;
    for (const r of rounds) {
      if (r.status === 'AC') ac++;
      else if (r.status === 'WA') wa++;
      else if (r.status === 'RE') re++;
      else if (r.status === 'TLE') tle++;
      else err++;
    }
    return { ac, wa, re, tle, err };
  }, [rounds]);

  const handleStartStress = async () => {
    if (running || !mainFile) return;
    const bruteCode = bruteFile?.content ?? DEFAULT_COMPETITIVE_BRUTE_CPP;
    const genCode = genFile?.content ?? DEFAULT_COMPETITIVE_GEN_CPP;

    stopRef.current = false;
    pauseRef.current = false;
    setRunning(true);
    setPaused(false);
    setCompileErr(null);
    setRounds([]);
    setSelectedRound(null);

    const batchSize = 10;
    let completed = 0;
    const allOutcomes: StressRoundOutcome[] = [];

    try {
      while (completed < totalRounds && !stopRef.current) {
        while (pauseRef.current && !stopRef.current) {
          await new Promise((r) => setTimeout(r, 150));
        }
        if (stopRef.current) break;

        const count = Math.min(batchSize, totalRounds - completed);
        const batch = await runStressBatch({
          jobId: `stress-${Date.now()}-${completed}`,
          mainCode: mainFile.content,
          bruteCode,
          genCode,
          checkerCode: checkerFile?.content,
          language: project.compilerProfile.language,
          optimization: project.compilerProfile.optimization,
          rounds: count,
          startRound: completed + 1,
          baseSeed: baseSeed + completed,
          timeLimitMs: project.compilerProfile.timeLimitMs,
          stopOnFailure,
          diffMode,
        });

        setEngineUsed(batch.engine);
        if (!batch.ok) {
          setCompileErr(batch.compileError || 'Stress compile error');
          break;
        }

        allOutcomes.push(...batch.rounds);
        setRounds([...allOutcomes]);
        const failRound = batch.rounds.find((r) => r.status !== 'AC');
        if (failRound) {
          setSelectedRound(failRound);
          if (stopOnFailure) break;
        }
        completed += batch.rounds.length;
        if (batch.rounds.length === 0) break;
      }
    } finally {
      setRunning(false);
      setPaused(false);
    }
  };

  const handleSaveCounterexample = (round: StressRoundOutcome) => {
    const rec: CounterexampleRecord = {
      id: `ce-${Date.now()}`,
      projectId: project.id,
      title: `Stress #${round.round} (seed=${round.seed})`,
      input: round.input,
      expectedOutput: round.expectedOutput,
      actualOutput: round.actualOutput,
      errorType: round.status === 'TLE' ? 'TLE' : round.status === 'RE' ? 'RE' : 'WA',
      seed: round.seed,
      compilerLabel: `${project.compilerProfile.language} ${project.compilerProfile.optimization}`,
      createdAt: Date.now(),
      fixed: false,
      tags: ['stress', round.status],
      note: round.detail || '',
    };
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      counterexamples: [rec, ...prev.counterexamples],
    }));
    onNotify(zh ? '已保存至反例实验室' : 'Saved to Counterexample Lab');
    onOpenCounterexampleLab();
  };

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0">
      {/* Control Header */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">{zh ? '对拍轮数' : 'Rounds'}</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={totalRounds}
              onChange={(e) => setTotalRounds(Math.max(1, Math.min(1000, Number(e.target.value) || 10)))}
              className="w-20 h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono tabular-nums"
            />
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-slate-500">{zh ? '起始种子' : 'Seed'}</span>
            <input
              type="number"
              value={baseSeed}
              onChange={(e) => setBaseSeed(Number(e.target.value) || 1)}
              className="w-24 h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono tabular-nums"
            />
          </label>

          <select
            value={diffMode}
            onChange={(e) => setDiffMode(e.target.value as 'token' | 'line' | 'float')}
            className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
          >
            <option value="token">{zh ? '忽略末尾空格/换行 (Token)' : 'Token Diff'}</option>
            <option value="line">{zh ? '逐行比对 (Line)' : 'Line Diff'}</option>
            <option value="float">{zh ? '浮点误差比对 (1e-6)' : 'Float Diff (1e-6)'}</option>
          </select>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={stopOnFailure}
              onChange={(e) => setStopOnFailure(e.target.checked)}
              className="rounded accent-blue-500"
            />
            <span>{zh ? '遇错即停' : 'Stop on first fail'}</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          {!running ? (
            <button
              type="button"
              onClick={() => void handleStartStress()}
              className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{zh ? '开始自动对拍' : 'Start Stress Test'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  pauseRef.current = !pauseRef.current;
                  setPaused(pauseRef.current);
                }}
                className="h-8 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>{paused ? (zh ? '继续' : 'Resume') : zh ? '暂停' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopRef.current = true;
                }}
                className="h-8 px-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>{zh ? '终止' : 'Stop'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Stats Progress Bar */}
      <div className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
            <CheckCircle2 className="w-3.5 h-3.5" /> AC: {stats.ac}
          </span>
          <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
            <XCircle className="w-3.5 h-3.5" /> WA: {stats.wa}
          </span>
          <span className="text-amber-600 dark:text-amber-400">RE: {stats.re}</span>
          <span className="text-violet-600 dark:text-violet-400">TLE: {stats.tle}</span>
          {engineUsed && <span className="text-slate-400">Engine: {engineUsed}</span>}
        </div>
        <div className="flex items-center gap-2">
          {running && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />}
          <span>
            {rounds.length} / {totalRounds}
          </span>
        </div>
      </div>

      {compileErr && (
        <div role="alert" className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300 font-mono text-xs whitespace-pre-wrap">
          {compileErr}
        </div>
      )}

      {/* Split Layout: Left 4-role source editor | Right rounds & failure diff */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[420px]">
        <section className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-hidden">
          <div className="px-3 pt-2 border-b border-slate-200 dark:border-white/10 flex items-center gap-2 text-xs overflow-x-auto">
            {([
              ['main', zh ? '正解 (main)' : 'Main'],
              ['brute', zh ? '暴力 (brute)' : 'Brute'],
              ['gen', zh ? '生成器 (gen)' : 'Generator'],
              ['checker', zh ? '特判 (可选 checker)' : 'Checker (Opt)'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveCodeTab(id)}
                className={`pb-2 px-2 border-b-2 font-medium whitespace-nowrap cursor-pointer ${
                  activeCodeTab === id
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <textarea
            value={editedFile?.content || ''}
            onChange={(e) => updateRoleFileContent(activeCodeTab, e.target.value)}
            placeholder={
              activeCodeTab === 'checker'
                ? zh
                  ? '// 可选 Special Judge C++ 源码：通过 stdin/命令行或对比文件检查输出，返回 0 表示 AC'
                  : '// Optional checker code...'
                : ''
            }
            spellCheck={false}
            className="flex-1 w-full p-3 bg-transparent font-mono text-xs leading-6 resize-none focus:outline-none min-h-[340px]"
          />
        </section>

        <section className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between text-xs font-semibold">
            <span>{zh ? '对拍轮次明细与反例比对' : 'Round Results & Diff'}</span>
            {selectedRound && selectedRound.status !== 'AC' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveCounterexample(selectedRound)}
                  className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <BookmarkPlus className="w-3 h-3" />
                  <span>{zh ? '收藏反例' : 'Save Counterexample'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLoadFailingInputToDebugger(selectedRound.input)}
                  className="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Bug className="w-3 h-3" />
                  <span>{zh ? '单步调试此反例' : 'Debug Input'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-0">
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10 border-b border-slate-200 dark:border-white/10 text-xs font-mono">
              {rounds.length === 0 ? (
                <div className="p-6 text-center text-slate-400 font-sans">
                  {zh ? '配置正解/暴力/生成器后点击「开始自动对拍」。' : 'Click "Start Stress Test" to run randomized differential tests.'}
                </div>
              ) : (
                rounds.map((r) => (
                  <button
                    key={r.round}
                    type="button"
                    onClick={() => setSelectedRound(r)}
                    className={`w-full px-3 py-1.5 flex items-center justify-between text-left cursor-pointer ${
                      selectedRound?.round === r.round
                        ? 'bg-blue-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <span>
                      #{r.round} · seed={r.seed}
                    </span>
                    <span className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate-400">
                        main {r.mainTimeMs}ms / brute {r.bruteTimeMs}ms
                      </span>
                      <span
                        className={`font-bold ${
                          r.status === 'AC'
                            ? 'text-emerald-500'
                            : r.status === 'WA'
                              ? 'text-rose-500'
                              : 'text-amber-500'
                        }`}
                      >
                        {r.status}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>

            {selectedRound ? (
              <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-[11px] font-mono">
                {selectedRound.detail && (
                  <div className="p-2 rounded bg-amber-500/10 text-amber-600 dark:text-amber-300 flex items-center gap-1.5 font-sans">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{selectedRound.detail}</span>
                  </div>
                )}
                <div>
                  <div className="text-slate-500 mb-1 font-sans font-semibold">{zh ? '生成器输入 (Input)' : 'Input'}</div>
                  <pre className="p-2 rounded bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 whitespace-pre-wrap max-h-28 overflow-auto">
                    {selectedRound.input}
                  </pre>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <div className="text-emerald-600 dark:text-emerald-400 mb-1 font-sans font-semibold">
                      {zh ? '暴力标准输出 (Expected)' : 'Expected (Brute)'}
                    </div>
                    <pre className="p-2 rounded bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 whitespace-pre-wrap max-h-28 overflow-auto">
                      {selectedRound.expectedOutput || '(empty)'}
                    </pre>
                  </div>
                  <div>
                    <div className="text-rose-600 dark:text-rose-400 mb-1 font-sans font-semibold">
                      {zh ? '正解实际输出 (Actual)' : 'Actual (Main)'}
                    </div>
                    <pre className="p-2 rounded bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 whitespace-pre-wrap max-h-28 overflow-auto">
                      {selectedRound.actualOutput || '(empty)'}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-4 text-xs text-slate-400">
                {zh ? '点击上方任一对拍轮次查看详细输入与输出比对。' : 'Select a round above to inspect input and output diff.'}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
