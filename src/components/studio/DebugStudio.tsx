import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BookmarkCheck,
  Bug,
  Circle,
  Code2,
  CornerDownRight,
  CornerUpLeft,
  Database,
  Edit3,
  Eye,
  FastForward,
  GitCompare,
  Keyboard,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Square,
  StepBack,
  StepForward,
  Terminal,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { Locale, ProgrammingLanguage, UIThemeMode, WorkspaceDocument } from '../../types/workspace';
import {
  DebugBreakpoint,
  DebugStepSnapshot,
  DebugTraceResult,
  DebugWorkspaceTab,
  ExecCapabilities,
  IdeLanguage,
  IdeProject,
  IdeRunResult,
} from '../../types/ideDebug';
import {
  IDE_STARTER_TEMPLATES,
} from '../../constants/ideStarters';
import { IDE_THEME_PRESETS, resolveIdeThemePreset } from '../../constants/ideThemes';
import { getIdeFileExtension, toWorkspaceProgrammingLanguage } from '../../utils/ideProjectStorage';
import { traceCodeInSandbox } from '../../utils/codeSandbox';
import { codeTransitExecutionProvider } from '../../utils/executionService';
import { evaluateWatchExpression } from '../../utils/safeExprEvaluator';
import { tokenizeCodeLine } from '../../utils/syntaxTokenizer';
import { isTextInputTarget, matchesKeybinding } from '../../utils/ideShortcuts';
import { IdeCodeEditor, formatSourceCode } from './ide/IdeCodeEditor';
import { IdeShortcutsModal } from './ide/IdeDialogs';
import { DataStructureVisualizer } from './debug/DataStructureVisualizer';
import { StressTestPanel } from './debug/StressTestPanel';
import { DataGeneratorPanel } from './debug/DataGeneratorPanel';
import { CounterexampleLabPanel } from './debug/CounterexampleLabPanel';
import { BenchmarkPanel } from './debug/BenchmarkPanel';
import { ExecutionDiffPanel } from './debug/ExecutionDiffPanel';
import { MemoryInspectorPanel, TraceExplorerPanel } from './debug/MemoryAndTracePanels';

interface DebugStudioProps {
  locale: Locale;
  themeMode: UIThemeMode;
  workspace?: WorkspaceDocument;
  project: IdeProject;
  capabilities: ExecCapabilities | null;
  initialTab?: DebugWorkspaceTab;
  onUpdateProject: (updater: (prev: IdeProject) => IdeProject) => void;
  onOpenInIde: () => void;
  onSyncCodeToWorkspace: (code: string, lang: ProgrammingLanguage, fileName: string) => void;
  onNotify: (msg: string) => void;
}

type InspectorSubTab = 'variables' | 'watch' | 'callstack' | 'breakpoints';

function formatDebugValue(val: unknown): { text: string; typeLabel: string } {
  if (val === null) return { text: 'null', typeLabel: 'null' };
  if (val === undefined) return { text: 'undefined', typeLabel: 'undefined' };
  if (typeof val === 'number') return { text: String(val), typeLabel: 'number' };
  if (typeof val === 'boolean') return { text: String(val), typeLabel: 'boolean' };
  if (typeof val === 'string') return { text: JSON.stringify(val), typeLabel: 'string' };
  if (Array.isArray(val)) {
    try {
      const s = JSON.stringify(val);
      return {
        text: s.length > 96 ? `${s.slice(0, 93)}...` : s,
        typeLabel: `array[${val.length}]`,
      };
    } catch {
      return { text: `[Array(${val.length})]`, typeLabel: `array[${val.length}]` };
    }
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('first' in obj && 'second' in obj) {
      return {
        text: `(${formatDebugValue(obj.first).text}, ${formatDebugValue(obj.second).text})`,
        typeLabel: 'pair',
      };
    }
    try {
      const s = JSON.stringify(val);
      return {
        text: s.length > 96 ? `${s.slice(0, 93)}...` : s,
        typeLabel: 'object',
      };
    } catch {
      return { text: '[Object]', typeLabel: 'object' };
    }
  }
  return { text: String(val), typeLabel: typeof val };
}

export const DebugStudio: React.FC<DebugStudioProps> = ({
  locale,
  themeMode,
  project,
  capabilities,
  initialTab = 'debugger',
  onUpdateProject,
  onOpenInIde,
  onSyncCodeToWorkspace,
  onNotify,
}) => {
  const zh = locale === 'zh-CN';
  const resolvedCodeTheme = useMemo(
    () => resolveIdeThemePreset(project.editorSettings, themeMode),
    [project.editorSettings, themeMode]
  );

  const [activeTab, setActiveTab] = useState<DebugWorkspaceTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [trace, setTrace] = useState<DebugTraceResult | null>(null);
  const [tracing, setTracing] = useState(false);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2 | 5>(1);
  const [runningAsan, setRunningAsan] = useState(false);
  const [selectedFrameIdx, setSelectedFrameIdx] = useState<number>(0);
  const [inspectorTab, setInspectorTab] = useState<InspectorSubTab>('variables');
  const [editMode, setEditMode] = useState(false);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [newWatchExpr, setNewWatchExpr] = useState('');
  const [lastSanitizerResult, setLastSanitizerResult] = useState<IdeRunResult | null>(null);

  const codeContainerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const activeFile = useMemo(
    () =>
      project.files.find((f) => f.id === project.activeFileId && f.kind === 'file') ||
      project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
      project.files[0],
    [project.files, project.activeFileId]
  );

  const fileLanguage = useMemo<IdeLanguage>(
    () =>
      activeFile &&
      activeFile.language !== 'text' &&
      activeFile.language !== 'markdown' &&
      activeFile.language !== 'json'
        ? activeFile.language
        : project.compilerProfile.language,
    [activeFile, project.compilerProfile.language]
  );

  const codeLines = useMemo(() => (activeFile?.content || '').split(/\r?\n/), [activeFile?.content]);

  const currentStep: DebugStepSnapshot | null = useMemo(() => {
    if (!trace || trace.steps.length === 0) return null;
    const safeIdx = Math.min(Math.max(stepIndex, 0), trace.steps.length - 1);
    return trace.steps[safeIdx];
  }, [trace, stepIndex]);

  const reversedStack = useMemo(() => {
    if (!currentStep) return [];
    return [...currentStep.callStack].reverse();
  }, [currentStep]);

  const activeFrame = useMemo(() => {
    if (reversedStack.length === 0) return null;
    return reversedStack[Math.min(selectedFrameIdx, reversedStack.length - 1)] || reversedStack[0];
  }, [reversedStack, selectedFrameIdx]);

  const activeScope: Record<string, unknown> = useMemo(() => {
    if (activeFrame) return activeFrame.locals || {};
    return currentStep?.locals || {};
  }, [activeFrame, currentStep]);

  const fileBreakpoints = useMemo(
    () => project.breakpoints.filter((b) => !b.fileId || b.fileId === activeFile?.id),
    [project.breakpoints, activeFile?.id]
  );

  const breakpointMap = useMemo(() => {
    const map = new Map<number, DebugBreakpoint>();
    for (const bp of fileBreakpoints) {
      map.set(bp.line, bp);
    }
    return map;
  }, [fileBreakpoints]);

  useEffect(() => {
    setSelectedFrameIdx(0);
  }, [stepIndex]);

  useEffect(() => {
    if (editMode || !currentStep) return;
    const el = lineRefs.current[currentStep.line];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [currentStep, editMode]);

  const shouldHitBreakpoint = useCallback(
    (step: DebugStepSnapshot, hitCounter?: Map<number, number>): boolean => {
      const bp = breakpointMap.get(step.line);
      if (!bp || !bp.enabled) return false;
      if (bp.logMessage && !bp.condition) {
        // Logpoint still traces without forced halt unless conditional
      }
      if (bp.condition && bp.condition.trim()) {
        const topLocals =
          step.callStack.length > 0
            ? step.callStack[step.callStack.length - 1].locals
            : step.locals;
        const res = evaluateWatchExpression(bp.condition, topLocals);
        if (!res.ok || !res.value) return false;
      }
      if (bp.hitCountTarget && bp.hitCountTarget > 1 && hitCounter) {
        const count = (hitCounter.get(step.line) || 0) + 1;
        hitCounter.set(step.line, count);
        if (count < bp.hitCountTarget) return false;
      }
      return true;
    },
    [breakpointMap]
  );

  const runDebugWithInput = useCallback(
    async (customStdin?: string) => {
      if (tracing || !activeFile) return;
      setTracing(true);
      setAutoPlaying(false);
      setEditMode(false);
      try {
        const stdin = customStdin !== undefined ? customStdin : project.stdinText;
        const res = await traceCodeInSandbox(activeFile.content, fileLanguage, stdin, 2500);
        setTrace(res);
        if (res.steps.length > 0) {
          const hits = new Map<number, number>();
          const firstHitIdx = res.steps.findIndex((s) => shouldHitBreakpoint(s, hits));
          setStepIndex(firstHitIdx >= 0 ? firstHitIdx : 0);
        } else {
          setStepIndex(0);
        }
        if (!res.ok && res.errorMessage) {
          onNotify(res.errorMessage);
        }
      } finally {
        setTracing(false);
      }
    },
    [tracing, activeFile, fileLanguage, project.stdinText, shouldHitBreakpoint, onNotify]
  );

  const handleStopDebug = useCallback(() => {
    setAutoPlaying(false);
    setTrace(null);
    setStepIndex(0);
    setSelectedFrameIdx(0);
  }, []);

  const handleStepInto = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    setStepIndex((idx) => Math.min(trace.steps.length - 1, idx + 1));
  }, [trace]);

  const handleStepBack = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    setStepIndex((idx) => Math.max(0, idx - 1));
  }, [trace]);

  const handleStepOver = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    const baseDepth = trace.steps[stepIndex]?.callStack.length ?? 1;
    for (let i = stepIndex + 1; i < trace.steps.length; i++) {
      const s = trace.steps[i];
      if (s.callStack.length <= baseDepth || shouldHitBreakpoint(s)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(trace.steps.length - 1);
  }, [trace, stepIndex, shouldHitBreakpoint]);

  const handleStepOut = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    const baseDepth = trace.steps[stepIndex]?.callStack.length ?? 1;
    for (let i = stepIndex + 1; i < trace.steps.length; i++) {
      const s = trace.steps[i];
      if (s.callStack.length < baseDepth || shouldHitBreakpoint(s)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(trace.steps.length - 1);
  }, [trace, stepIndex, shouldHitBreakpoint]);

  const handleContinue = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    const hits = new Map<number, number>();
    for (let i = stepIndex + 1; i < trace.steps.length; i++) {
      if (shouldHitBreakpoint(trace.steps[i], hits)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(trace.steps.length - 1);
  }, [trace, stepIndex, shouldHitBreakpoint]);

  const handleStepToNextChange = useCallback(() => {
    if (!trace || trace.steps.length === 0) return;
    for (let i = stepIndex + 1; i < trace.steps.length; i++) {
      const s = trace.steps[i];
      if (s.changedKeys.length > 0 || shouldHitBreakpoint(s)) {
        setStepIndex(i);
        return;
      }
    }
    setStepIndex(trace.steps.length - 1);
  }, [trace, stepIndex, shouldHitBreakpoint]);

  const handleRunToLine = useCallback(
    async (targetLine: number) => {
      setAutoPlaying(false);
      if (trace && trace.steps.length > 0) {
        const nextIdx = trace.steps.findIndex((s, i) => i > stepIndex && s.line === targetLine);
        if (nextIdx >= 0) {
          setStepIndex(nextIdx);
          return;
        }
        const wrapIdx = trace.steps.findIndex((s) => s.line === targetLine);
        if (wrapIdx >= 0) {
          setStepIndex(wrapIdx);
          return;
        }
        onNotify(zh ? `当前输入执行路径未经过第 ${targetLine} 行` : `Line ${targetLine} was not executed`);
        return;
      }
      if (tracing || !activeFile) return;
      setTracing(true);
      setEditMode(false);
      try {
        const res = await traceCodeInSandbox(activeFile.content, fileLanguage, project.stdinText, 2500);
        setTrace(res);
        const hit = res.steps.findIndex((s) => s.line === targetLine);
        setStepIndex(hit >= 0 ? hit : 0);
        if (res.ok && hit < 0) {
          onNotify(zh ? `当前输入执行路径未经过第 ${targetLine} 行` : `Line ${targetLine} was not executed`);
        }
      } finally {
        setTracing(false);
      }
    },
    [trace, stepIndex, tracing, activeFile, fileLanguage, project.stdinText, zh, onNotify]
  );

  const handleRunAsanCheck = useCallback(async () => {
    if (runningAsan) return;
    setRunningAsan(true);
    try {
      const res = await codeTransitExecutionProvider.compileAndRun({
        project: {
          ...project,
          compilerProfile: {
            ...project.compilerProfile,
            sanitizer: true,
            debugInfo: true,
            optimization: project.compilerProfile.optimization === '-O0' ? '-O1' : project.compilerProfile.optimization,
          },
        },
        cases: [{ id: 'asan-debug', input: project.stdinText || '' }],
      });
      setLastSanitizerResult(res);
      if (!res.ok || (res.sanitizerFindings && res.sanitizerFindings.length > 0)) {
        setActiveTab('memory');
        onNotify(
          zh
            ? `ASan 检测到异常：${res.sanitizerFindings?.[0]?.summary || res.status || 'RE'}`
            : `ASan found issue: ${res.sanitizerFindings?.[0]?.summary || res.status}`
        );
      } else {
        onNotify(
          zh
            ? `ASan + UBSan 检查通过 (${res.durationMs} ms)`
            : `ASan + UBSan passed (${res.durationMs} ms)`
        );
      }
    } finally {
      setRunningAsan(false);
    }
  }, [runningAsan, project, zh, onNotify]);

  // Auto-play trace stepper
  useEffect(() => {
    if (!autoPlaying || !trace || trace.steps.length === 0) return;
    if (stepIndex >= trace.steps.length - 1) {
      setAutoPlaying(false);
      return;
    }
    const intervalMs = playSpeed === 5 ? 95 : playSpeed === 2 ? 230 : 480;
    const id = window.setTimeout(() => {
      const nextIdx = stepIndex + 1;
      if (nextIdx >= trace.steps.length) {
        setAutoPlaying(false);
        return;
      }
      setStepIndex(nextIdx);
      if (shouldHitBreakpoint(trace.steps[nextIdx])) {
        setAutoPlaying(false);
      }
    }, intervalMs);
    return () => window.clearTimeout(id);
  }, [autoPlaying, trace, stepIndex, playSpeed, shouldHitBreakpoint]);

  const toggleBreakpoint = useCallback(
    (line: number) => {
      if (!activeFile) return;
      onUpdateProject((prev) => {
        const exists = prev.breakpoints.some(
          (bp) => bp.line === line && (!bp.fileId || bp.fileId === activeFile.id)
        );
        return {
          ...prev,
          breakpoints: exists
            ? prev.breakpoints.filter(
                (bp) => !(bp.line === line && (!bp.fileId || bp.fileId === activeFile.id))
              )
            : [...prev.breakpoints, { line, fileId: activeFile.id, enabled: true }].sort(
                (a, b) => a.line - b.line
              ),
        };
      });
    },
    [activeFile, onUpdateProject]
  );

  const handleFormatDebugCode = useCallback(() => {
    if (!activeFile) return;
    const formatted = formatSourceCode(activeFile.content, activeFile.language, project.editorSettings.tabSize);
    setTrace(null);
    setStepIndex(0);
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      files: prev.files.map((f) =>
        f.id === activeFile.id ? { ...f, content: formatted, updatedAt: Date.now() } : f
      ),
    }));
    onNotify(zh ? '代码格式化完成' : 'Formatted active file');
  }, [activeFile, project.editorSettings.tabSize, onUpdateProject, onNotify, zh]);

  const handleSaveDebugProject = useCallback(() => {
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      files: prev.files.map((f) => (f.kind === 'file' ? { ...f, savedContent: f.content } : f)),
    }));
    onNotify(zh ? '已保存工程全部修改到本地缓存' : 'Project saved');
  }, [onUpdateProject, onNotify, zh]);

  useEffect(() => {
    const tabOrder: DebugWorkspaceTab[] = [
      'debugger',
      'inspector',
      'trace',
      'stress',
      'generator',
      'counterexamples',
      'benchmark',
      'memory',
      'diff',
    ];
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (matchesKeybinding(e, 'F1') || (e.key === '?' && e.shiftKey && !isTextInputTarget(e.target))) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }
      if (matchesKeybinding(e, 'Ctrl+E')) {
        e.preventDefault();
        setEditMode((v) => !v);
        return;
      }
      if (matchesKeybinding(e, 'Shift+Alt+F')) {
        e.preventDefault();
        handleFormatDebugCode();
        return;
      }
      if (matchesKeybinding(e, 'Ctrl+S')) {
        e.preventDefault();
        handleSaveDebugProject();
        return;
      }
      for (let i = 0; i < tabOrder.length; i++) {
        if (matchesKeybinding(e, `Alt+${i + 1}`)) {
          e.preventDefault();
          setActiveTab(tabOrder[i]);
          return;
        }
      }

      if (activeTab !== 'debugger' && activeTab !== 'inspector') return;
      const inTextInput = isTextInputTarget(e.target);

      if (matchesKeybinding(e, 'Ctrl+Enter / Ctrl+Shift+F5')) {
        e.preventDefault();
        void runDebugWithInput();
      } else if (matchesKeybinding(e, 'Shift+F5')) {
        e.preventDefault();
        handleStopDebug();
      } else if (matchesKeybinding(e, 'F5')) {
        e.preventDefault();
        if (!trace || trace.steps.length === 0) {
          void runDebugWithInput();
        } else {
          handleContinue();
        }
      } else if (matchesKeybinding(e, 'F9')) {
        e.preventDefault();
        const targetLine = selectedLine || currentStep?.line || 1;
        toggleBreakpoint(targetLine);
      } else if (matchesKeybinding(e, 'Shift+F10') || (!inTextInput && matchesKeybinding(e, 'Alt+ArrowLeft'))) {
        e.preventDefault();
        handleStepBack();
      } else if (matchesKeybinding(e, 'F10')) {
        e.preventDefault();
        handleStepOver();
      } else if (matchesKeybinding(e, 'Shift+F11')) {
        e.preventDefault();
        handleStepOut();
      } else if (matchesKeybinding(e, 'F11')) {
        e.preventDefault();
        handleStepInto();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    trace,
    selectedLine,
    currentStep?.line,
    runDebugWithInput,
    handleStopDebug,
    handleContinue,
    handleStepBack,
    handleStepOver,
    handleStepOut,
    handleStepInto,
    toggleBreakpoint,
    handleFormatDebugCode,
    handleSaveDebugProject,
  ]);

  const handleSelectLanguage = (lang: IdeLanguage) => {
    if (!activeFile) return;
    const ext = getIdeFileExtension(lang);
    const base = activeFile.path.replace(/\.[^.]+$/, '') || 'main';
    const nextPath = `${base}.${ext}`;
    setTrace(null);
    onUpdateProject((prev) => ({
      ...prev,
      compilerProfile: { ...prev.compilerProfile, language: lang },
      files: prev.files.map((f) =>
        f.id === activeFile.id
          ? { ...f, language: lang, path: nextPath, name: nextPath.split('/').pop() || nextPath }
          : f
      ),
    }));
  };

  const handleLoadStarter = (templateId: string) => {
    const tpl = IDE_STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl || !activeFile) return;
    setTrace(null);
    setStepIndex(0);
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      stdinText: tpl.stdin,
      breakpoints: [],
      compilerProfile: { ...prev.compilerProfile, language: tpl.language },
      files: prev.files.map((f) =>
        f.id === activeFile.id
          ? { ...f, language: tpl.language, path: tpl.fileName, name: tpl.fileName, content: tpl.code }
          : f
      ),
    }));
    onNotify(zh ? `已载入调试示例「${tpl.nameZh}」` : `Loaded debug starter: ${tpl.nameEn}`);
  };

  const handleAddWatch = (e: React.FormEvent) => {
    e.preventDefault();
    const expr = newWatchExpr.trim();
    if (!expr) return;
    onUpdateProject((prev) => ({
      ...prev,
      watches: [...prev.watches, { id: `w-${Date.now()}`, expression: expr }],
    }));
    setNewWatchExpr('');
  };

  const hasSteps = Boolean(trace && trace.steps.length > 0);
  const variableEntries = Object.entries(activeScope);

  const navTabs: Array<{ id: DebugWorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'debugger', label: zh ? '单步调试器' : 'Debugger', icon: <Bug className="w-3.5 h-3.5" /> },
    { id: 'inspector', label: zh ? '数据结构可视化' : 'Data Visualizer', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'trace', label: zh ? '执行事件追踪' : 'Trace Explorer', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'stress', label: zh ? '自动对拍系统' : 'Stress Test', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'generator', label: zh ? '数据生成器' : 'Data Generator', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'counterexamples', label: zh ? '反例实验室' : 'Counterexamples', icon: <BookmarkCheck className="w-3.5 h-3.5" /> },
    { id: 'benchmark', label: zh ? '性能与复杂度对比' : 'Benchmark', icon: <Play className="w-3.5 h-3.5" /> },
    { id: 'memory', label: zh ? 'ASan 内存诊断' : 'Memory Inspector', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'diff', label: zh ? '双版本执行 Diff' : 'Execution Diff', icon: <GitCompare className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="flex-1 flex flex-col max-w-[1520px] w-full mx-auto px-4 sm:px-6 py-4 gap-3 min-h-[calc(100vh-8rem)]">
      {/* Top 9-Module Workbench Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E]">
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          {navTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-600 text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
          <span className="text-[11px] font-mono text-slate-500 hidden xl:inline">
            {project.name} · {capabilities?.gdbAvailable ? 'GDB Connected' : 'Sandbox Trace'}
          </span>

          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            title={zh ? '查看 Debug Studio 快捷键 (F1)' : 'Shortcuts Help (F1)'}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden sm:inline">{zh ? '快捷键' : 'Keys'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenInIde}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>{zh ? '返回 IDE 编辑' : 'Open in IDE'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!activeFile) return;
              const mappedLang: ProgrammingLanguage = toWorkspaceProgrammingLanguage(fileLanguage);
              onSyncCodeToWorkspace(activeFile.content, mappedLang, activeFile.name);
              onNotify(zh ? '已同步代码至 Code Studio' : 'Synced code to Code Studio');
            }}
            className="h-8 px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
            <span>{zh ? '同步回画布' : 'Sync Canvas'}</span>
          </button>
        </div>
      </div>

      {/* Specialized Sub-Workbenches */}
      {activeTab === 'stress' && (
        <StressTestPanel
          zh={zh}
          project={project}
          onUpdateProject={onUpdateProject}
          onLoadFailingInputToDebugger={(inp) => {
            onUpdateProject((p) => ({ ...p, stdinText: inp }));
            setActiveTab('debugger');
            void runDebugWithInput(inp);
          }}
          onOpenCounterexampleLab={() => setActiveTab('counterexamples')}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'generator' && (
        <DataGeneratorPanel
          zh={zh}
          onSaveToSampleIn={(dataText) =>
            onUpdateProject((prev) => ({
              ...prev,
              stdinText: dataText,
              updatedAt: Date.now(),
              files: prev.files.map((f) =>
                f.path === 'sample.in' ? { ...f, content: dataText, updatedAt: Date.now() } : f
              ),
            }))
          }
          onAddAsTestCase={(dataText, name) =>
            onUpdateProject((prev) => ({
              ...prev,
              updatedAt: Date.now(),
              testCases: [
                ...prev.testCases,
                {
                  id: `tc-gen-${Date.now()}`,
                  name,
                  subtask: 'Generated',
                  score: 0,
                  tags: ['generated'],
                  input: dataText,
                  expectedOutput: '',
                  actualOutput: '',
                  stderr: '',
                  status: 'Pending',
                  durationMs: 0,
                  memoryKb: 0,
                  diffMode: 'token',
                },
              ],
            }))
          }
          onOverwriteGenCpp={(cppCode) =>
            onUpdateProject((prev) => ({
              ...prev,
              updatedAt: Date.now(),
              files: prev.files.map((f) =>
                f.role === 'gen' ? { ...f, content: cppCode, updatedAt: Date.now() } : f
              ),
            }))
          }
          onNotify={onNotify}
        />
      )}

      {activeTab === 'counterexamples' && (
        <CounterexampleLabPanel
          zh={zh}
          project={project}
          onUpdateProject={onUpdateProject}
          onLoadInputToDebugger={(inp) => {
            onUpdateProject((p) => ({ ...p, stdinText: inp }));
            setActiveTab('debugger');
            void runDebugWithInput(inp);
          }}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'benchmark' && (
        <BenchmarkPanel zh={zh} project={project} onNotify={onNotify} />
      )}

      {activeTab === 'memory' && (
        <MemoryInspectorPanel
          zh={zh}
          project={project}
          capabilities={capabilities}
          lastRunResult={lastSanitizerResult}
          onSaveRunResult={setLastSanitizerResult}
        />
      )}

      {activeTab === 'diff' && <ExecutionDiffPanel zh={zh} project={project} />}

      {activeTab === 'trace' && (
        <TraceExplorerPanel
          zh={zh}
          trace={trace}
          currentStepIndex={stepIndex}
          onJumpToStep={(idx) => {
            setStepIndex(idx);
            setActiveTab('debugger');
          }}
        />
      )}

      {/* Interactive Single-Step Debugger & Structure Inspector */}
      {(activeTab === 'debugger' || activeTab === 'inspector') && (
        <>
          {/* Stepping Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E]">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <select
                aria-label={zh ? '调试文件' : 'Debug File'}
                value={activeFile?.id || ''}
                onChange={(e) => {
                  setTrace(null);
                  onUpdateProject((p) => ({ ...p, activeFileId: e.target.value }));
                }}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs font-mono font-medium"
              >
                {project.files
                  .filter((f) => f.kind === 'file' && f.language !== 'text' && f.language !== 'markdown')
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.path}
                    </option>
                  ))}
              </select>

              <select
                aria-label={zh ? '调试语言' : 'Debug Runtime'}
                value={fileLanguage}
                onChange={(e) => handleSelectLanguage(e.target.value as IdeLanguage)}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs font-medium"
              >
                <option value="cpp17">C++17 (Trace Sandbox)</option>
                <option value="cpp20">C++20 (Trace Sandbox)</option>
                <option value="python">Python 3 (Trace Sandbox)</option>
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
              </select>

              <select
                aria-label={zh ? '载入调试示例' : 'Load debug starter'}
                value=""
                onChange={(e) => {
                  if (e.target.value) handleLoadStarter(e.target.value);
                }}
                className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs font-medium"
              >
                <option value="">{zh ? '载入调试示例...' : 'Load Starter...'}</option>
                {IDE_STARTER_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {zh ? tpl.nameZh : tpl.nameEn}
                  </option>
                ))}
              </select>

              <div className="h-5 w-px bg-slate-200 dark:bg-white/10 hidden sm:block" />

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={tracing}
                  onClick={() => void runDebugWithInput()}
                  title={hasSteps ? 'Restart Debug (Ctrl+Enter)' : 'Start Debug (F5)'}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {tracing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : hasSteps ? (
                    <RotateCcw className="w-3.5 h-3.5" />
                  ) : (
                    <Bug className="w-3.5 h-3.5" />
                  )}
                  <span>{hasSteps ? (zh ? '重新调试' : 'Restart') : zh ? '启动调试' : 'Start Debug'}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex >= (trace?.steps.length ?? 1) - 1}
                  onClick={handleContinue}
                  title="Continue (F5)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="hidden xl:inline">{zh ? '继续' : 'Continue'}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex <= 0}
                  onClick={handleStepBack}
                  title={zh ? '单步后退 (Shift+F10 / Alt+←)' : 'Step Back (Shift+F10)'}
                  className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-xs flex items-center gap-1 cursor-pointer"
                >
                  <StepBack className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex >= (trace?.steps.length ?? 1) - 1}
                  onClick={handleStepOver}
                  title="Step Over (F10)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <StepForward className="w-3.5 h-3.5 text-blue-500" />
                  <span className="hidden xl:inline">{zh ? '步过' : 'Over'}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex >= (trace?.steps.length ?? 1) - 1}
                  onClick={handleStepInto}
                  title="Step Into (F11)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <CornerDownRight className="w-3.5 h-3.5 text-cyan-500" />
                  <span className="hidden xl:inline">{zh ? '步入' : 'Into'}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex >= (trace?.steps.length ?? 1) - 1}
                  onClick={handleStepOut}
                  title="Step Out (Shift+F11)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <CornerUpLeft className="w-3.5 h-3.5 text-violet-500" />
                  <span className="hidden xl:inline">{zh ? '步出' : 'Out'}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasSteps || stepIndex >= (trace?.steps.length ?? 1) - 1}
                  onClick={handleStepToNextChange}
                  title={zh ? '跳到下次变量突变（跳过无关循环迭代）' : 'Jump to next variable change'}
                  className="h-8 px-2.5 rounded-lg border border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-35 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span className="hidden 2xl:inline">{zh ? '变量突变' : 'Next Diff'}</span>
                </button>

                {hasSteps && (
                  <div className="flex items-center border border-slate-300 dark:border-white/15 rounded-lg overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setAutoPlaying((p) => !p)}
                      title={autoPlaying ? (zh ? '暂停回放' : 'Pause') : zh ? '自动逐步回放' : 'Auto-Play Steps'}
                      className="h-8 px-2 hover:bg-slate-100 dark:hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      {autoPlaying ? (
                        <Pause className="w-3.5 h-3.5 text-amber-500" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-emerald-500" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPlaySpeed((s) => (s === 1 ? 2 : s === 2 ? 5 : 1))
                      }
                      className="h-8 px-1.5 border-l border-slate-300 dark:border-white/15 font-mono text-[10px] tabular-nums hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      title={zh ? '切换回放速度' : 'Toggle playback speed'}
                    >
                      {playSpeed}x
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={runningAsan}
                  onClick={() => void handleRunAsanCheck()}
                  title={zh ? '使用原生 GCC ASan + UBSan 检查数组越界与未定义行为' : 'Run Native ASan + UBSan Check'}
                  className="h-8 px-2.5 rounded-lg border border-rose-500/35 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 disabled:opacity-45 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  {runningAsan ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden xl:inline">ASan</span>
                </button>

                {hasSteps && (
                  <button
                    type="button"
                    onClick={handleStopDebug}
                    title={zh ? '停止调试 (Shift+F5)' : 'Stop (Shift+F5)'}
                    className="h-8 px-2 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Step Execution Timeline Scrubber */}
          {hasSteps && trace && (
            <div className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center gap-4 text-xs">
              <div className="flex items-center gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {zh ? '步骤' : 'Step'} {stepIndex + 1} / {trace.steps.length}
                </span>
                <span className="text-slate-400">·</span>
                <span>
                  {zh ? '第' : 'Ln'} {currentStep?.line ?? 1} {zh ? '行' : ''}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500">{trace.durationMs} ms</span>
                {trace.truncated && (
                  <span className="text-amber-600 dark:text-amber-400">
                    · {zh ? '已达 3000 步追踪上限' : 'Truncated at 3000 steps'}
                  </span>
                )}
              </div>

              <input
                type="range"
                aria-label={zh ? '单步执行时间轴' : 'Execution step timeline'}
                min={0}
                max={Math.max(0, trace.steps.length - 1)}
                value={stepIndex}
                onChange={(e) => setStepIndex(Number(e.target.value))}
                className="flex-1 min-w-[180px] accent-amber-500 cursor-pointer"
              />
            </div>
          )}

          {trace && !trace.ok && trace.errorMessage && (
            <div
              role="alert"
              className="px-4 py-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-mono flex items-center justify-between gap-2"
            >
              <span>
                {trace.errorLine ? `${zh ? `第 ${trace.errorLine} 行` : `Line ${trace.errorLine}`}: ` : ''}
                {trace.errorMessage}
              </span>
              <button
                type="button"
                onClick={() => setEditMode(true)}
                className="underline font-sans font-semibold shrink-0 cursor-pointer"
              >
                {zh ? '编辑源码修复' : 'Edit Code'}
              </button>
            </div>
          )}

          {activeTab === 'inspector' ? (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[480px]">
              <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-4 flex flex-col overflow-hidden">
                <div className="font-bold text-xs mb-2">{zh ? '当前作用域与变化高亮' : 'Active Scope Variables'}</div>
                {!currentStep ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    {zh ? '点击「启动调试」查看变量与数据结构图。' : 'Start debugging to inspect variables.'}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10 font-mono text-xs">
                    {variableEntries.map(([name, val]) => {
                      const fmt = formatDebugValue(val);
                      const isChanged = currentStep.changedKeys.includes(name);
                      return (
                        <div key={name} className={`py-2 px-2 flex justify-between gap-2 ${isChanged ? 'bg-amber-500/10' : ''}`}>
                          <span className="font-semibold text-blue-600 dark:text-blue-400">{name}</span>
                          <span className="text-right break-all">{fmt.text}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
              <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-4 flex flex-col overflow-hidden">
                <DataStructureVisualizer zh={zh} currentStep={currentStep} activeScope={activeScope} />
              </section>
            </div>
          ) : (
            /* Main Debugger Split */
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[500px]">
              <section className="lg:col-span-7 flex flex-col rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-hidden min-h-[420px]">
                <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-white/[0.02] text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {activeFile?.path}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {editMode
                        ? zh
                          ? '实时同步回工程缓冲区'
                          : 'Live synced to shared project'
                        : zh
                          ? '点击行号设置/取消断点'
                          : 'Click line numbers to toggle breakpoints'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      aria-label={zh ? '调试代码主题' : 'Code Theme'}
                      value={
                        project.editorSettings.themeId === 'codetransit-auto' ||
                        (project.editorSettings.followPageTheme !== false &&
                          (project.editorSettings.themeId === 'codetransit-dark' ||
                            project.editorSettings.themeId === 'codetransit-light'))
                          ? 'codetransit-auto'
                          : project.editorSettings.themeId
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        onUpdateProject((p) => ({
                          ...p,
                          editorSettings: {
                            ...p.editorSettings,
                            themeId: val,
                            followPageTheme: val === 'codetransit-auto',
                          },
                        }));
                      }}
                      className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181D29] text-[11px] font-medium"
                    >
                      <option value="codetransit-auto">{zh ? '跟随网页亮暗' : 'Auto Theme'}</option>
                      {IDE_THEME_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleFormatDebugCode}
                      title={zh ? '格式化代码 (Shift+Alt+F)' : 'Format Code (Shift+Alt+F)'}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Wand2 className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditMode((v) => !v)}
                      title={zh ? '切换编辑 / 断点视图 (Ctrl+E)' : 'Toggle Edit Mode (Ctrl+E)'}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0 ${
                        editMode
                          ? 'border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          : 'border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{editMode ? (zh ? '断点视图' : 'Breakpoints') : zh ? '快速改代码' : 'Edit Code'}</span>
                    </button>
                  </div>
                </div>

                {editMode && activeFile ? (
                  <div className="flex-1 flex flex-col min-h-[360px]">
                    <IdeCodeEditor
                      fileId={`debug-${activeFile.id}`}
                      filePath={activeFile.path}
                      code={activeFile.content}
                      language={activeFile.language}
                      themeMode={themeMode}
                      settings={project.editorSettings}
                      diagnostics={
                        trace && !trace.ok && trace.errorLine
                          ? [
                              {
                                file: activeFile.path,
                                line: trace.errorLine,
                                column: 1,
                                severity: 'error',
                                message: trace.errorMessage || 'Trace error',
                              },
                            ]
                          : []
                      }
                      breakpoints={fileBreakpoints}
                      activeDebugLine={currentStep?.line || null}
                      disableAutocompletion={
                        project.contestConfig.mode === 'oi' && project.contestConfig.disableAi
                      }
                      onChangeCode={(nextContent) => {
                        setTrace(null);
                        setStepIndex(0);
                        onUpdateProject((prev) => ({
                          ...prev,
                          updatedAt: Date.now(),
                          files: prev.files.map((f) =>
                            f.id === activeFile.id ? { ...f, content: nextContent, updatedAt: Date.now() } : f
                          ),
                        }));
                      }}
                      onToggleBreakpoint={toggleBreakpoint}
                      onRunCode={() => void runDebugWithInput()}
                      onSave={handleSaveDebugProject}
                      onFormat={handleFormatDebugCode}
                    />
                  </div>
                ) : (
                  <div
                    ref={codeContainerRef}
                    style={{
                      backgroundColor: resolvedCodeTheme.background,
                      color: resolvedCodeTheme.foreground,
                    }}
                    className="flex-1 overflow-auto font-mono text-[13px] leading-6 py-2 select-text"
                  >
                    {codeLines.map((lineText, idx) => {
                      const lineNum = idx + 1;
                      const bp = breakpointMap.get(lineNum);
                      const isActive = currentStep?.line === lineNum;
                      const isSelected = selectedLine === lineNum;
                      const isErrLine = trace && !trace.ok && trace.errorLine === lineNum;
                      const tokens = tokenizeCodeLine(lineText, fileLanguage, resolvedCodeTheme);

                      return (
                        <div
                          key={lineNum}
                          ref={(el) => {
                            lineRefs.current[lineNum] = el;
                          }}
                          onClick={() => setSelectedLine(lineNum)}
                          style={{
                            backgroundColor: isErrLine
                              ? 'rgba(244, 63, 94, 0.16)'
                              : isActive
                                ? 'rgba(245, 158, 11, 0.18)'
                                : isSelected
                                  ? 'rgba(59, 130, 246, 0.12)'
                                  : undefined,
                          }}
                          className="group flex items-stretch min-h-[24px] px-2 transition-colors hover:bg-slate-500/10 cursor-pointer"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLine(lineNum);
                              toggleBreakpoint(lineNum);
                            }}
                            style={{
                              backgroundColor: resolvedCodeTheme.gutterBg,
                              color: isActive ? '#F59E0B' : resolvedCodeTheme.gutterText,
                              borderColor: resolvedCodeTheme.isDark
                                ? 'rgba(255,255,255,0.08)'
                                : 'rgba(15,23,42,0.08)',
                            }}
                            className="w-16 shrink-0 flex items-center justify-end gap-1.5 pr-3 select-none border-r cursor-pointer"
                          >
                            <span className="w-3.5 flex items-center justify-center">
                              {bp ? (
                                <Circle
                                  className={`w-3 h-3 ${
                                    bp.enabled
                                      ? 'fill-rose-500 text-rose-500'
                                      : 'fill-rose-500/30 text-rose-400'
                                  }`}
                                />
                              ) : isActive ? (
                                <Play className="w-3 h-3 fill-amber-500 text-amber-500" />
                              ) : null}
                            </span>
                            <span
                              className={`tabular-nums text-[11px] ${
                                isActive ? 'font-bold text-amber-500' : ''
                              }`}
                            >
                              {lineNum}
                            </span>
                          </button>

                          <span className="w-4 shrink-0 flex items-center justify-center text-amber-500">
                            {isActive && bp ? <Play className="w-2.5 h-2.5 fill-amber-500" /> : null}
                          </span>

                          <pre className="flex-1 whitespace-pre overflow-x-visible pr-2">
                            {tokens.map((tok, tIdx) => (
                              <span
                                key={tIdx}
                                style={{
                                  color: tok.color || resolvedCodeTheme.foreground,
                                  fontStyle: tok.italic ? 'italic' : undefined,
                                  fontWeight: tok.fontWeight,
                                }}
                              >
                                {tok.text}
                              </span>
                            ))}
                          </pre>

                          {lineText.trim() && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRunToLine(lineNum);
                              }}
                              title={zh ? `运行到第 ${lineNum} 行` : `Run to line ${lineNum}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity px-1.5 my-0.5 rounded bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 text-[10px] font-sans font-medium shrink-0 cursor-pointer"
                            >
                              {zh ? '到此行' : 'Here'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="px-4 py-1.5 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>
                    {fileBreakpoints.length} {zh ? '个断点' : 'breakpoints'}
                    {selectedLine ? ` · Ln ${selectedLine}` : ''}
                  </span>
                  <span className="hidden sm:inline text-[10px]">
                    {editMode
                      ? zh
                        ? 'Alt+/ 代码提示 · Ctrl+/ 注释 · Ctrl+D 多光标 · Ctrl+E 返回断点视图'
                        : 'Alt+/ Hints · Ctrl+/ Comment · Ctrl+D Multi-cursor · Ctrl+E Breakpoints'
                      : zh
                        ? 'F5 运行/继续 · F9 断点 · F10/F11 单步 · Ctrl+E 改代码 · F1 快捷键'
                        : 'F5 Run · F9 Breakpoint · F10/F11 Step · Ctrl+E Edit · F1 Keys'}
                  </span>
                  <span>
                    {codeLines.length} {zh ? '行' : 'lines'}
                  </span>
                </div>
              </section>

              {/* Right: Inspector + Embedded Data Structure Preview + Stdin/Stdout */}
              <section className="lg:col-span-5 flex flex-col gap-4 min-h-[420px]">
                <div className="flex-1 flex flex-col rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-hidden min-h-[280px]">
                  <div className="px-4 pt-2.5 border-b border-slate-200 dark:border-white/10 flex items-center gap-4 overflow-x-auto text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('variables')}
                      className={`pb-2 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        inspectorTab === 'variables'
                          ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>
                        {zh ? '变量' : 'Variables'} ({variableEntries.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('watch')}
                      className={`pb-2 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        inspectorTab === 'watch'
                          ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {zh ? '监视' : 'Watch'} ({project.watches.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('callstack')}
                      className={`pb-2 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        inspectorTab === 'callstack'
                          ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>
                        {zh ? '调用栈' : 'Call Stack'} ({reversedStack.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('breakpoints')}
                      className={`pb-2 border-b-2 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        inspectorTab === 'breakpoints'
                          ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <Circle className="w-3 h-3 fill-rose-500 text-rose-500" />
                      <span>
                        {zh ? '断点' : 'Breakpoints'} ({fileBreakpoints.length})
                      </span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 text-xs">
                    {inspectorTab === 'variables' && (
                      <>
                        {!currentStep ? (
                          <div className="h-full flex items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
                            {zh
                              ? '点击「启动调试」后，此处实时展示作用域变量及变化高亮。'
                              : 'Click "Start Debug" to inspect live variables.'}
                          </div>
                        ) : variableEntries.length === 0 ? (
                          <div className="p-4 text-center text-slate-500">
                            {zh ? '当前作用域暂无变量' : 'No locals in scope'}
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                            {variableEntries.map(([name, val]) => {
                              const fmt = formatDebugValue(val);
                              const isChanged =
                                selectedFrameIdx === 0 && currentStep.changedKeys.includes(name);
                              const prevVal =
                                isChanged && stepIndex > 0 && trace
                                  ? trace.steps[stepIndex - 1]?.locals[name]
                                  : undefined;
                              const prevFmt =
                                isChanged && prevVal !== undefined ? formatDebugValue(prevVal) : null;
                              return (
                                <div
                                  key={name}
                                  className={`px-3 py-2 flex items-start justify-between gap-3 font-mono ${
                                    isChanged ? 'bg-amber-500/10' : ''
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0 shrink-0">
                                    <span
                                      className={`font-semibold ${
                                        isChanged
                                          ? 'text-amber-600 dark:text-amber-300'
                                          : 'text-blue-600 dark:text-blue-400'
                                      }`}
                                    >
                                      {name}
                                    </span>
                                    <span className="text-[10px] text-slate-400">{fmt.typeLabel}</span>
                                  </div>
                                  <span className="text-right break-all text-slate-800 dark:text-slate-200 tabular-nums">
                                    {prevFmt && (
                                      <span className="text-slate-400 line-through mr-1.5 text-[11px]">
                                        {prevFmt.text}
                                      </span>
                                    )}
                                    {prevFmt && <span className="text-amber-500 mr-1.5">→</span>}
                                    {fmt.text}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}

                    {inspectorTab === 'watch' && (
                      <div className="space-y-3">
                        <form onSubmit={handleAddWatch} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newWatchExpr}
                            onChange={(e) => setNewWatchExpr(e.target.value)}
                            placeholder={zh ? '输入表达式，如 dp[T] 或 i + 1' : 'Expression e.g. dp[T]'}
                            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-xs"
                          />
                          <button
                            type="submit"
                            className="h-8 px-2.5 rounded-lg bg-slate-800 dark:bg-white/10 text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{zh ? '添加' : 'Add'}</span>
                          </button>
                        </form>

                        <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                          {project.watches.map((w) => {
                            const evalRes = currentStep
                              ? evaluateWatchExpression(w.expression, activeScope)
                              : null;
                            const fmt = evalRes && evalRes.ok ? formatDebugValue(evalRes.value) : null;
                            return (
                              <div key={w.id} className="px-3 py-2 flex items-center justify-between gap-2 font-mono">
                                <span className="text-blue-600 dark:text-blue-400 truncate">{w.expression}</span>
                                <div className="flex items-center gap-2">
                                  <span className={evalRes && !evalRes.ok ? 'text-rose-500' : ''}>
                                    {!currentStep ? '—' : evalRes?.ok ? fmt?.text : evalRes?.error}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateProject((p) => ({
                                        ...p,
                                        watches: p.watches.filter((item) => item.id !== w.id),
                                      }))
                                    }
                                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {inspectorTab === 'callstack' && (
                      <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                        {reversedStack.length === 0 ? (
                          <div className="p-4 text-center text-slate-400">
                            {zh ? '启动调试后显示调用栈' : 'Start debugging to inspect call stack'}
                          </div>
                        ) : (
                          reversedStack.map((frame, idx) => (
                            <button
                              key={frame.id}
                              type="button"
                              onClick={() => {
                                setSelectedFrameIdx(idx);
                                setInspectorTab('variables');
                              }}
                              className={`w-full px-3 py-2 flex items-center justify-between text-left cursor-pointer ${
                                idx === selectedFrameIdx ? 'bg-amber-500/10 font-semibold' : ''
                              }`}
                            >
                              <span className="font-mono">{frame.name}()</span>
                              <span className="font-mono text-[11px] text-slate-500">Ln {frame.line}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}

                    {inspectorTab === 'breakpoints' && (
                      <div className="space-y-2">
                        {fileBreakpoints.length === 0 ? (
                          <div className="p-4 text-center text-slate-400">
                            {zh ? '点击左侧行号添加条件/命中次数断点' : 'Click line numbers to add breakpoints'}
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
                            {fileBreakpoints.map((bp) => (
                              <div key={bp.line} className="p-2.5 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="flex items-center gap-2 cursor-pointer font-mono font-semibold">
                                    <input
                                      type="checkbox"
                                      checked={bp.enabled}
                                      onChange={(e) =>
                                        onUpdateProject((p) => ({
                                          ...p,
                                          breakpoints: p.breakpoints.map((item) =>
                                            item.line === bp.line
                                              ? { ...item, enabled: e.target.checked }
                                              : item
                                          ),
                                        }))
                                      }
                                      className="rounded accent-rose-500"
                                    />
                                    <span>
                                      {activeFile?.name}:{bp.line}
                                    </span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => toggleBreakpoint(bp.line)}
                                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  <input
                                    type="text"
                                    value={bp.condition || ''}
                                    onChange={(e) =>
                                      onUpdateProject((p) => ({
                                        ...p,
                                        breakpoints: p.breakpoints.map((item) =>
                                          item.line === bp.line
                                            ? { ...item, condition: e.target.value }
                                            : item
                                        ),
                                      }))
                                    }
                                    placeholder={zh ? '条件 (如 j==70)' : 'Condition'}
                                    className="col-span-2 h-7 px-2 rounded border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 font-mono text-[11px]"
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    value={bp.hitCountTarget || ''}
                                    onChange={(e) =>
                                      onUpdateProject((p) => ({
                                        ...p,
                                        breakpoints: p.breakpoints.map((item) =>
                                          item.line === bp.line
                                            ? {
                                                ...item,
                                                hitCountTarget: e.target.value ? Number(e.target.value) : undefined,
                                              }
                                            : item
                                        ),
                                      }))
                                    }
                                    placeholder="Hit #"
                                    className="h-7 px-2 rounded border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/30 font-mono text-[11px]"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Stdin & Live Step Stdout */}
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] overflow-hidden flex flex-col">
                  <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{zh ? '标准输入与实时单步输出' : 'Stdin & Live Step Stdout'}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {project.testCases.slice(0, 3).map((tc, idx) => (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => {
                            setTrace(null);
                            onUpdateProject((p) => ({ ...p, stdinText: tc.input }));
                          }}
                          className="text-[11px] font-mono font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {zh ? `样例 #${idx + 1}` : `#${idx + 1}`}
                        </button>
                      ))}
                      {project.counterexamples.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setTrace(null);
                            onUpdateProject((p) => ({
                              ...p,
                              stdinText: project.counterexamples[0].input,
                            }));
                          }}
                          className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer ml-1"
                        >
                          {zh ? '载入反例 #1' : 'Counterexample #1'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="text-[11px] text-slate-500 mb-1">Stdin</div>
                      <textarea
                        aria-label={zh ? '调试标准输入' : 'Debug Stdin'}
                        rows={4}
                        value={project.stdinText}
                        onChange={(e) => {
                          setTrace(null);
                          onUpdateProject((p) => ({ ...p, stdinText: e.target.value }));
                        }}
                        className="w-full p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-xs resize-none"
                      />
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 mb-1">
                        {zh ? '截止当前步 Stdout' : 'Stdout up to step'}
                      </div>
                      <pre className="h-[92px] p-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 font-mono text-xs whitespace-pre-wrap overflow-auto">
                        {currentStep ? currentStep.stdout || '(empty)' : '—'}
                      </pre>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {showShortcutsModal && (
        <IdeShortcutsModal
          zh={zh}
          mode="debug"
          onClose={() => setShowShortcutsModal(false)}
        />
      )}
    </div>
  );
};
