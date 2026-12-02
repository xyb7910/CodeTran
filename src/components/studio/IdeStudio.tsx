import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bug,
  Check,
  CheckCircle2,
  Code2,
  Columns,
  Command,
  Download,
  FileCode2,
  Files,
  FlaskConical,
  FolderCog,
  History,
  Keyboard,
  Loader2,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Save,
  Search,
  Server,
  Settings,
  Sliders,
  Square,
  Timer,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Locale, ProgrammingLanguage, UIThemeMode, WorkspaceDocument } from '../../types/workspace';
import {
  CompilerPreset,
  ContestMode,
  DebugWorkspaceTab,
  ExecCapabilities,
  ExecVerdictStatus,
  IdeBottomTab,
  IdeDiagnostic,
  IdeLanguage,
  IdeLeftActivity,
  IdeProject,
  IdeRunResult,
  IdeTestCase,
  IdeVirtualFile,
} from '../../types/ideDebug';
import {
  codeTransitExecutionProvider,
  getMainFileFromProject,
  probeExecutionCapabilities,
} from '../../utils/executionService';
import {
  getIdeFileExtension,
  loadCustomKeybindings,
  saveCustomKeybindings,
  toWorkspaceProgrammingLanguage,
} from '../../utils/ideProjectStorage';
import { exportProjectToZipBlob, importProjectFromZipFile } from '../../utils/ideZip';
import { compareSampleOutputs } from '../../utils/sampleDiff';
import { IdeCodeEditor, formatSourceCode } from './ide/IdeCodeEditor';
import { IdeFileExplorer } from './ide/IdeFileExplorer';
import { IdeRightPanel } from './ide/IdeRightPanel';
import { IdeBottomConsole } from './ide/IdeBottomConsole';
import {
  IdeCommandPaletteModal,
  IdeOjImportModal,
  IdeSettingsModal,
  IdeShortcutsModal,
} from './ide/IdeDialogs';
import { isTextInputTarget, matchesKeybinding } from '../../utils/ideShortcuts';
import { UserAIConfigStore } from '../../types/aiConfig';
import { IDE_STARTER_TEMPLATES } from '../../constants/ideStarters';

interface IdeStudioProps {
  locale: Locale;
  themeMode: UIThemeMode;
  workspace?: WorkspaceDocument;
  projects: IdeProject[];
  project: IdeProject;
  aiStore: UserAIConfigStore;
  capabilities: ExecCapabilities | null;
  onRefreshCapabilities: () => void;
  onUpdateProject: (updater: (prev: IdeProject) => IdeProject) => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  onDuplicateProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onPullFromCodeStudio?: () => void;
  onSyncCodeToWorkspace: (code: string, lang: ProgrammingLanguage, fileName: string) => void;
  onSyncSampleActuals: (updates: Array<{ sampleId: string; actualOutput: string }>) => void;
  onOpenDebuggerTab: (tab: DebugWorkspaceTab) => void;
  onOpenApiKeyModal: () => void;
  onNotify: (msg: string) => void;
}

export const IdeStudio: React.FC<IdeStudioProps> = ({
  locale,
  themeMode,
  projects,
  project,
  aiStore,
  capabilities,
  onRefreshCapabilities,
  onUpdateProject,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onDeleteProject,
  onPullFromCodeStudio,
  onSyncCodeToWorkspace,
  onSyncSampleActuals,
  onOpenDebuggerTab,
  onOpenApiKeyModal,
  onNotify,
}) => {
  const zh = locale === 'zh-CN';

  const [execStatus, setExecStatus] = useState<ExecVerdictStatus | 'Idle'>('Idle');
  const [lastRunResult, setLastRunResult] = useState<IdeRunResult | null>(null);
  const [diagnostics, setDiagnostics] = useState<IdeDiagnostic[]>([]);
  const [runningCases, setRunningCases] = useState(false);
  const [cursorInfo, setCursorInfo] = useState({ line: 1, col: 1, selectedText: '' });
  const [jumpSignal, setJumpSignal] = useState<{ line: number; nonce: number } | null>(null);
  const [searchSignal, setSearchSignal] = useState(0);
  const [bottomMaximized, setBottomMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showOjModal, setShowOjModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [customKeybindings, setCustomKeybindings] = useState<Record<string, string>>({});

  useEffect(() => {
    void loadCustomKeybindings().then((map) => setCustomKeybindings(map));
  }, []);

  // Contest countdown ticker
  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    if (!project.contestConfig.countdownStartedAt) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [project.contestConfig.countdownStartedAt]);

  const activeJobIdRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeFile = useMemo(
    () =>
      project.files.find((f) => f.id === project.activeFileId && f.kind === 'file') ||
      getMainFileFromProject(project) ||
      project.files[0],
    [project]
  );

  const splitFile = useMemo(
    () =>
      project.splitFileId
        ? project.files.find((f) => f.id === project.splitFileId && f.kind === 'file') || null
        : null,
    [project.splitFileId, project.files]
  );

  const openTabFiles = useMemo(() => {
    const map = new Map(project.files.map((f) => [f.id, f]));
    const list = project.openTabIds.map((id) => map.get(id)).filter((f): f is IdeVirtualFile => Boolean(f && f.kind === 'file'));
    if (activeFile && !list.some((f) => f.id === activeFile.id)) {
      list.unshift(activeFile);
    }
    return list;
  }, [project.files, project.openTabIds, activeFile]);

  const dirtyCount = useMemo(
    () => project.files.filter((f) => f.kind === 'file' && f.savedContent !== undefined && f.savedContent !== f.content).length,
    [project.files]
  );

  const errWarnCounts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const d of diagnostics) {
      if (d.severity === 'error') errors++;
      else if (d.severity === 'warning') warnings++;
    }
    return { errors, warnings };
  }, [diagnostics]);

  // Helper to update layout safely
  const updateLayout = useCallback(
    (patch: Partial<IdeProject['layout']>) => {
      onUpdateProject((prev) => ({
        ...prev,
        layout: { ...prev.layout, ...patch },
      }));
    },
    [onUpdateProject]
  );

  const handleOpenFile = useCallback(
    (fileId: string) => {
      onUpdateProject((prev) => ({
        ...prev,
        activeFileId: fileId,
        openTabIds: prev.openTabIds.includes(fileId) ? prev.openTabIds : [...prev.openTabIds, fileId],
      }));
    },
    [onUpdateProject]
  );

  const handleCloseTab = (fileId: string) => {
    onUpdateProject((prev) => {
      const nextTabs = prev.openTabIds.filter((id) => id !== fileId);
      const nextActive =
        prev.activeFileId === fileId
          ? nextTabs[nextTabs.length - 1] || prev.files.find((f) => f.kind === 'file')?.id || ''
          : prev.activeFileId;
      return {
        ...prev,
        openTabIds: nextTabs,
        activeFileId: nextActive,
        splitFileId: prev.splitFileId === fileId ? null : prev.splitFileId,
      };
    });
  };

  const handleSaveAll = useCallback(() => {
    const snapId = `snap-${Date.now()}`;
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      files: prev.files.map((f) =>
        f.kind === 'file' ? { ...f, savedContent: f.content } : f
      ),
    }));
    onNotify(zh ? '已保存工程全部修改到本地缓存' : 'All files saved');
    void snapId;
  }, [onUpdateProject, onNotify, zh]);

  const handleFormatActive = useCallback(() => {
    if (!activeFile) return;
    const formatted = formatSourceCode(activeFile.content, activeFile.language, project.editorSettings.tabSize);
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      files: prev.files.map((f) =>
        f.id === activeFile.id ? { ...f, content: formatted, updatedAt: Date.now() } : f
      ),
    }));
    onNotify(zh ? '代码格式化完成' : 'Formatted active file');
  }, [activeFile, project.editorSettings.tabSize, onUpdateProject, onNotify, zh]);

  const recordRunHistory = useCallback(
    (res: IdeRunResult, filePath: string) => {
      onUpdateProject((prev) => ({
        ...prev,
        runHistory: [
          {
            id: `run-${Date.now()}`,
            timestamp: Date.now(),
            filePath,
            language: prev.compilerProfile.language,
            engine: res.engine || 'sandbox',
            status: res.status || (res.ok ? 'AC' : 'RE'),
            durationMs: res.durationMs,
            stdoutPreview: (res.stdout || '').slice(0, 120),
            stderrPreview: (res.stderr || '').slice(0, 120),
          },
          ...prev.runHistory.slice(0, 29),
        ],
      }));
    },
    [onUpdateProject]
  );

  const handleCompileOrRun = useCallback(
    async (compileOnly = false, forceSanitizer = false) => {
      if (execStatus === 'Compiling' || execStatus === 'Running') return;
      const jobId = `ide-${Date.now()}`;
      activeJobIdRef.current = jobId;
      setExecStatus(compileOnly ? 'Compiling' : 'Running');

      try {
        const effectiveProject: IdeProject = forceSanitizer
          ? {
              ...project,
              compilerProfile: {
                ...project.compilerProfile,
                sanitizer: true,
                debugInfo: true,
                optimization: project.compilerProfile.optimization === '-O0' ? '-O1' : project.compilerProfile.optimization,
              },
            }
          : project;

        const res = await codeTransitExecutionProvider.compileAndRun({
          project: effectiveProject,
          cases: compileOnly ? [] : [{ id: 'stdin', input: project.stdinText || '' }],
          compileOnly,
          jobId,
        });
        setLastRunResult(res);
        setDiagnostics(res.diagnostics || []);
        const status: ExecVerdictStatus = res.status || (res.ok ? 'AC' : 'RE');
        setExecStatus(status);
        recordRunHistory(res, activeFile?.path || 'main.cpp');

        onUpdateProject((prev) => ({
          ...prev,
          layout: {
            ...prev.layout,
            showBottom: true,
            activeBottom: !res.ok && (res.diagnostics?.length || 0) > 0 ? 'problems' : 'output',
          },
        }));
      } finally {
        activeJobIdRef.current = null;
      }
    },
    [execStatus, project, activeFile, recordRunHistory, onUpdateProject]
  );

  const handleCancelRun = useCallback(async () => {
    if (!activeJobIdRef.current) return;
    await codeTransitExecutionProvider.cancel(activeJobIdRef.current);
    setExecStatus('Cancelled');
    activeJobIdRef.current = null;
  }, []);

  const executeTestCaseSubset = useCallback(
    async (targetCases: IdeTestCase[]) => {
      if (runningCases || targetCases.length === 0) return;
      setRunningCases(true);
      setExecStatus('Running');
      const jobId = `cases-${Date.now()}`;
      activeJobIdRef.current = jobId;

      try {
        const res = await codeTransitExecutionProvider.compileAndRun({
          project,
          cases: targetCases.map((c) => ({
            id: c.id,
            input: c.input,
            expectedOutput: c.expectedOutput,
            diffMode: c.diffMode,
            epsilon: c.epsilon,
          })),
          jobId,
        });
        setLastRunResult(res);
        setDiagnostics(res.diagnostics || []);

        if (res.status === 'CE') {
          setExecStatus('CE');
          onUpdateProject((prev) => ({
            ...prev,
            testCases: prev.testCases.map((tc) =>
              targetCases.some((t) => t.id === tc.id)
                ? { ...tc, status: 'CE', stderr: res.compileStderr || res.stderr, stale: false }
                : tc
            ),
            layout: { ...prev.layout, showBottom: true, activeBottom: 'problems' },
          }));
          return;
        }

        const resultMap = new Map((res.caseResults || []).map((r) => [r.id, r]));
        let overallStatus: ExecVerdictStatus = 'AC';

        onUpdateProject((prev) => ({
          ...prev,
          testCases: prev.testCases.map((tc) => {
            const cr = resultMap.get(tc.id);
            if (!cr) return tc;
            let status = cr.status;
            if (status === 'AC' && tc.expectedOutput.trim().length > 0) {
              const cmp = compareSampleOutputs(tc.expectedOutput, cr.stdout, tc.diffMode, tc.epsilon);
              status = cmp.matched ? 'AC' : 'WA';
            }
            if (status !== 'AC' && overallStatus === 'AC') overallStatus = status;
            return {
              ...tc,
              actualOutput: cr.stdout.trimEnd(),
              stderr: cr.stderr,
              status,
              durationMs: cr.durationMs,
              memoryKb: cr.memoryKb ?? tc.memoryKb ?? 0,
              stale: false,
            };
          }),
        }));
        setExecStatus(overallStatus);
      } finally {
        setRunningCases(false);
        activeJobIdRef.current = null;
      }
    },
    [runningCases, project, onUpdateProject]
  );

  const handleSelectLanguage = (lang: IdeLanguage) => {
    const ext = getIdeFileExtension(lang);
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      compilerProfile: { ...prev.compilerProfile, language: lang },
      files: prev.files.map((f) => {
        if (f.id !== prev.activeFileId) return f;
        const base = f.path.replace(/\.[^.]+$/, '') || 'main';
        const nextPath = `${base}.${ext}`;
        return { ...f, language: lang, path: nextPath, name: nextPath.split('/').pop() || nextPath };
      }),
    }));
  };

  const handleSelectPreset = (preset: CompilerPreset) => {
    onUpdateProject((prev) => {
      const next = { ...prev.compilerProfile, preset };
      if (preset === 'release') {
        next.optimization = '-O2';
        next.warnings = true;
        next.debugInfo = false;
        next.sanitizer = false;
      } else if (preset === 'debug') {
        next.optimization = '-O0';
        next.warnings = true;
        next.debugInfo = true;
        next.sanitizer = false;
      } else if (preset === 'sanitizer') {
        next.optimization = '-O1';
        next.warnings = true;
        next.debugInfo = true;
        next.sanitizer = true;
      }
      return { ...prev, updatedAt: Date.now(), compilerProfile: next };
    });
  };

  const handleChangeContestMode = (mode: ContestMode) => {
    onUpdateProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      contestConfig: {
        ...prev.contestConfig,
        mode,
        useFreopen: mode === 'oi' ? true : false,
        disableAi: mode === 'oi' ? prev.contestConfig.disableAi : false,
      },
    }));
    onNotify(
      zh
        ? `已切换竞赛模式：${mode.toUpperCase()}`
        : `Contest mode switched to ${mode.toUpperCase()}`
    );
  };

  const handleInsertOiFreopen = () => {
    if (!activeFile) return;
    const prefix = project.contestConfig.ioFilePrefix || 'sample';
    const snippet = `    freopen("${prefix}.in", "r", stdin);\n    freopen("${prefix}.out", "w", stdout);\n`;
    if (activeFile.content.includes('freopen(')) {
      onNotify(zh ? '当前源码已包含 freopen 文件重定向语句' : 'freopen already present in active file');
      return;
    }
    const inserted = activeFile.content.includes('int main()')
      ? activeFile.content.replace(/(int\s+main\s*\([^)]*\)\s*\{\s*\n?)/, `$1${snippet}`)
      : `${snippet}\n${activeFile.content}`;
    onUpdateProject((prev) => {
      const hasIn = prev.files.some((f) => f.path === `${prefix}.in`);
      const hasOut = prev.files.some((f) => f.path === `${prefix}.out`);
      const extraFiles: IdeVirtualFile[] = [];
      if (!hasIn) {
        extraFiles.push({
          id: `vf-in-${Date.now()}`,
          path: `${prefix}.in`,
          name: `${prefix}.in`,
          kind: 'file',
          language: 'text',
          role: 'input',
          content: prev.stdinText || '',
          savedContent: prev.stdinText || '',
          updatedAt: Date.now(),
        });
      }
      if (!hasOut) {
        extraFiles.push({
          id: `vf-out-${Date.now() + 1}`,
          path: `${prefix}.out`,
          name: `${prefix}.out`,
          kind: 'file',
          language: 'text',
          role: 'output',
          content: '',
          savedContent: '',
          updatedAt: Date.now(),
        });
      }
      return {
        ...prev,
        updatedAt: Date.now(),
        files: [
          ...prev.files.map((f) => (f.id === activeFile.id ? { ...f, content: inserted } : f)),
          ...extraFiles,
        ],
      };
    });
    onNotify(zh ? `已自动插入 ${prefix}.in/.out 的 freopen 代码并补齐测试文件` : `Inserted freopen for ${prefix}`);
  };

  const handleExportZip = async () => {
    const blob = await exportProjectToZipBlob(project);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name || 'codetransit-project'}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(zh ? '工程 ZIP 已导出' : 'Exported ZIP project');
  };

  const handleImportZip = async (file: File) => {
    try {
      const imported = await importProjectFromZipFile(file);
      onUpdateProject((prev) => ({
        ...prev,
        name: imported.projectName || file.name.replace(/\.zip$/i, '') || prev.name,
        updatedAt: Date.now(),
        files: imported.files,
        activeFileId: imported.files[0]?.id || '',
        openTabIds: imported.files.slice(0, 4).map((f) => f.id),
      }));
      onNotify(
        zh
          ? `已导入 ZIP (${imported.files.length} 个文件${imported.skippedUnsafe > 0 ? `，已拦截 ${imported.skippedUnsafe} 个不安全路径` : ''})`
          : `Imported ${imported.files.length} files`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP import failed');
    }
  };

  const handleToggleFullscreen = async () => {
    if (!document.fullscreenElement && rootRef.current) {
      await rootRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Drag-resize handlers
  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = project.layout.leftWidth;
    const onMove = (ev: MouseEvent) => {
      updateLayout({ leftWidth: Math.max(180, Math.min(440, startW + (ev.clientX - startX))) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = project.layout.rightWidth;
    const onMove = (ev: MouseEvent) => {
      updateLayout({ rightWidth: Math.max(240, Math.min(540, startW - (ev.clientX - startX))) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeBottom = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = project.layout.bottomHeight;
    const onMove = (ev: MouseEvent) => {
      updateLayout({ bottomHeight: Math.max(120, Math.min(480, startH - (ev.clientY - startY))) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleToggleSplitEditor = useCallback(() => {
    onUpdateProject((prev) => ({
      ...prev,
      splitFileId: prev.splitFileId
        ? null
        : prev.files.find((f) => f.kind === 'file' && f.id !== prev.activeFileId)?.id || prev.activeFileId,
    }));
  }, [onUpdateProject]);

  const commands = useMemo(
    () => [
      { id: 'run', label: zh ? '编译并运行 (Run)' : 'Compile & Run', shortcut: 'Ctrl+Enter / F9', run: () => void handleCompileOrRun(false) },
      { id: 'compile', label: zh ? '仅编译检查 (Compile Only)' : 'Compile Only', shortcut: 'F8', run: () => void handleCompileOrRun(true) },
      { id: 'samples', label: zh ? '运行全部测试样例' : 'Run All Samples', shortcut: 'Ctrl+Shift+Enter', run: () => void executeTestCaseSubset(project.testCases) },
      { id: 'debug', label: zh ? '跳转到 Debug Studio 单步调试' : 'Open Debug Studio', shortcut: 'F5', run: () => onOpenDebuggerTab('debugger') },
      { id: 'stress', label: zh ? '启动自动对拍 (Stress Test)' : 'Open Stress Test', shortcut: 'Alt+S', run: () => onOpenDebuggerTab('stress') },
      { id: 'format', label: zh ? '格式化当前代码' : 'Format Active File', shortcut: 'Shift+Alt+F', run: handleFormatActive },
      { id: 'save', label: zh ? '保存工程与快照' : 'Save Project', shortcut: 'Ctrl+S', run: handleSaveAll },
      { id: 'find', label: zh ? '在编辑器中查找与替换' : 'Find & Replace', shortcut: 'Ctrl+F', run: () => setSearchSignal((n) => n + 1) },
      { id: 'toggleLeft', label: zh ? '切换左侧文件边栏' : 'Toggle Left Sidebar', shortcut: 'Ctrl+B', run: () => updateLayout({ showLeft: !project.layout.showLeft }) },
      { id: 'toggleBottom', label: zh ? '切换底部控制台' : 'Toggle Bottom Console', shortcut: 'Ctrl+J', run: () => updateLayout({ showBottom: !project.layout.showBottom }) },
      { id: 'toggleSplit', label: zh ? '切换左右分屏编辑' : 'Toggle Split Editor', shortcut: 'Ctrl+\\', run: handleToggleSplitEditor },
      { id: 'oj', label: zh ? '导入 OJ 题目与样例' : 'Import OJ Problem', shortcut: 'Alt+O', run: () => setShowOjModal(true) },
      { id: 'settings', label: zh ? '打开 IDE 设置与主题' : 'Open IDE Settings', shortcut: 'Ctrl+,', run: () => setShowSettingsModal(true) },
      { id: 'shortcuts', label: zh ? '查看代码提示与快捷键速查' : 'Shortcuts Help', shortcut: 'F1', run: () => setShowShortcutsModal((v) => !v) },
    ],
    [
      zh,
      handleCompileOrRun,
      executeTestCaseSubset,
      project.testCases,
      project.layout.showLeft,
      project.layout.showBottom,
      updateLayout,
      handleToggleSplitEditor,
      onOpenDebuggerTab,
      handleFormatActive,
      handleSaveAll,
    ]
  );

  // Global IDE shortcuts (respecting customKeybindings and avoiding duplicate execution if CodeMirror handled it)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowCommandPalette(true);
        return;
      }
      if (e.key === '?' && e.shiftKey && !isTextInputTarget(e.target)) {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }
      for (const cmd of commands) {
        const spec = customKeybindings[cmd.id] || cmd.shortcut;
        if (matchesKeybinding(e, spec)) {
          e.preventDefault();
          cmd.run();
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commands, customKeybindings]);

  const countdownRemaining = useMemo(() => {
    const start = project.contestConfig.countdownStartedAt;
    if (!start) return null;
    const totalMs = project.contestConfig.countdownMinutes * 60 * 1000;
    const leftMs = Math.max(0, totalMs - (nowTick - start));
    const mins = Math.floor(leftMs / 60000);
    const secs = Math.floor((leftMs % 60000) / 1000);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [project.contestConfig.countdownStartedAt, project.contestConfig.countdownMinutes, nowTick]);

  const activityItems: Array<{ id: IdeLeftActivity; title: string; icon: React.ReactNode }> = [
    { id: 'explorer', title: zh ? '文件资源管理器' : 'Explorer', icon: <Files className="w-4 h-4" /> },
    { id: 'search', title: zh ? '全局搜索' : 'Global Search', icon: <Search className="w-4 h-4" /> },
    { id: 'templates', title: zh ? '算法模板库' : 'Templates', icon: <Code2 className="w-4 h-4" /> },
    { id: 'testcases', title: zh ? '测试样例管理' : 'Test Cases', icon: <FlaskConical className="w-4 h-4" /> },
    { id: 'run', title: zh ? '编译配置与限制' : 'Compiler Config', icon: <Sliders className="w-4 h-4" /> },
    { id: 'history', title: zh ? '历史版本与运行记录' : 'History & Runs', icon: <History className="w-4 h-4" /> },
    { id: 'oj', title: zh ? 'OJ 题目导入' : 'OJ Import', icon: <Upload className="w-4 h-4" /> },
    { id: 'settings', title: zh ? '全局设置' : 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const handleActivityClick = (id: IdeLeftActivity) => {
    if (id === 'templates') {
      updateLayout({ showRight: true, activeRight: 'templates' });
      return;
    }
    if (id === 'testcases') {
      updateLayout({ showRight: true, activeRight: 'samples' });
      return;
    }
    if (id === 'oj') {
      setShowOjModal(true);
      return;
    }
    if (id === 'settings') {
      setShowSettingsModal(true);
      return;
    }
    if (project.layout.showLeft && project.layout.activeLeft === id) {
      updateLayout({ showLeft: false });
    } else {
      updateLayout({ showLeft: true, activeLeft: id });
    }
  };

  const renderMenuDropdown = (id: string, label: string, items: Array<{ label: string; onClick: () => void }>) => (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpenMenu((m) => (m === id ? null : id))}
        className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
          openMenu === id
            ? 'bg-slate-200 dark:bg-white/15'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
        }`}
      >
        {label}
      </button>
      {openMenu === id && (
        <div
          onMouseLeave={() => setOpenMenu(null)}
          className="absolute left-0 top-full mt-1 w-48 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161B26] shadow-xl z-40 text-xs"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setOpenMenu(null);
                item.onClick();
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const engineLabel = useMemo(() => {
    const lang = project.compilerProfile.language;
    if (lang === 'python') {
      return capabilities?.pythonAvailable ? `Native ${capabilities.pythonVersion || 'Python 3'}` : 'Browser Sandbox (Py Subset)';
    }
    if (lang === 'javascript' || lang === 'typescript') {
      return lang === 'javascript' && capabilities?.nodeAvailable ? `Node ${capabilities.nodeVersion || ''}` : 'Browser ES2022 Worker';
    }
    return capabilities?.nativeCppAvailable
      ? `Native ${capabilities.gccVersion?.split(' ').slice(0, 2).join(' ') || 'GCC C++'}`
      : 'Browser Sandbox (C++ Subset)';
  }, [capabilities, project.compilerProfile.language]);

  return (
    <div
      ref={rootRef}
      className="flex-1 flex flex-col w-full h-full min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100"
    >
      {/* 1. Desktop IDE Top Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Left: Menus + Project + Compiler Selector */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="hidden md:flex items-center gap-0.5 pr-2 border-r border-slate-200 dark:border-white/10">
            {renderMenuDropdown('file', zh ? '文件' : 'File', [
              { label: zh ? '新建竞赛工程' : 'New Project', onClick: onCreateProject },
              { label: zh ? '保存工程 (Ctrl+S)' : 'Save All', onClick: handleSaveAll },
              { label: zh ? '导出为 ZIP 压缩包' : 'Export Project ZIP', onClick: () => void handleExportZip() },
              ...(onPullFromCodeStudio
                ? [
                    {
                      label: zh ? '从 Code Studio 导入源码与样例' : 'Import from Code Studio',
                      onClick: onPullFromCodeStudio,
                    },
                  ]
                : []),
              {
                label: zh ? '导出主代码至 Code Studio' : 'Export to Code Studio',
                onClick: () => {
                  if (!activeFile) return;
                  onSyncCodeToWorkspace(activeFile.content, toWorkspaceProgrammingLanguage(project.compilerProfile.language), activeFile.name);
                  onNotify(zh ? '已导出至 Code Studio' : 'Exported to Code Studio');
                },
              },
            ])}
            {renderMenuDropdown('edit', zh ? '编辑' : 'Edit', [
              { label: zh ? '查找与替换 (Ctrl+F)' : 'Find / Replace', onClick: () => setSearchSignal((n) => n + 1) },
              { label: zh ? '格式化代码' : 'Format Code', onClick: handleFormatActive },
            ])}
            {renderMenuDropdown('view', zh ? '视图' : 'View', [
              { label: zh ? '切换左侧栏' : 'Toggle Left Sidebar', onClick: () => updateLayout({ showLeft: !project.layout.showLeft }) },
              { label: zh ? '切换右侧辅助栏' : 'Toggle Right Panel', onClick: () => updateLayout({ showRight: !project.layout.showRight }) },
              { label: zh ? '切换底部控制台' : 'Toggle Bottom Console', onClick: () => updateLayout({ showBottom: !project.layout.showBottom }) },
              {
                label: zh ? '切换分屏编辑' : 'Toggle Split Editor',
                onClick: () =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    splitFileId: prev.splitFileId
                      ? null
                      : prev.files.find((f) => f.kind === 'file' && f.id !== prev.activeFileId)?.id || prev.activeFileId,
                  })),
              },
            ])}
            {renderMenuDropdown('run', zh ? '运行' : 'Run', [
              { label: zh ? '编译并运行 (F9)' : 'Compile & Run', onClick: () => void handleCompileOrRun(false) },
              { label: zh ? '带 ASan/UBSan 运行' : 'Run with ASan + UBSan', onClick: () => void handleCompileOrRun(false, true) },
              { label: zh ? '仅编译检查 (F8)' : 'Compile Only', onClick: () => void handleCompileOrRun(true) },
              { label: zh ? '运行全部测试样例' : 'Run All Samples', onClick: () => void executeTestCaseSubset(project.testCases) },
              { label: zh ? '进入 Debug Studio' : 'Open Debugger', onClick: () => onOpenDebuggerTab('debugger') },
              { label: zh ? '启动自动对拍' : 'Start Stress Test', onClick: () => onOpenDebuggerTab('stress') },
            ])}
            {renderMenuDropdown('tools', zh ? '工具' : 'Tools', [
              { label: zh ? '命令面板 (Ctrl+Shift+P)' : 'Command Palette', onClick: () => setShowCommandPalette(true) },
              { label: zh ? '导入 OJ 题目文本' : 'Import OJ Problem', onClick: () => setShowOjModal(true) },
              { label: zh ? '竞赛数据生成器' : 'Data Generator', onClick: () => onOpenDebuggerTab('generator') },
              { label: zh ? '编辑器与主题设置' : 'IDE Settings', onClick: () => setShowSettingsModal(true) },
            ])}
            {renderMenuDropdown('help', zh ? '帮助' : 'Help', [
              { label: zh ? '检查执行能力探针' : 'Refresh Capabilities', onClick: onRefreshCapabilities },
              { label: zh ? '快捷键与代码提示速查 (F1)' : 'Shortcuts & Hints (F1)', onClick: () => setShowShortcutsModal(true) },
              { label: zh ? '命令面板与键位绑定 (Ctrl+Shift+P)' : 'Command Palette', onClick: () => setShowCommandPalette(true) },
            ])}
          </div>

          <span className="font-bold text-slate-800 dark:text-white truncate max-w-[140px]" title={project.name}>
            {project.name}
          </span>

          <select
            aria-label={zh ? '编程语言标准' : 'Language Standard'}
            value={project.compilerProfile.language}
            onChange={(e) => handleSelectLanguage(e.target.value as IdeLanguage)}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px] font-medium"
          >
            <option value="cpp17">C++17 (Default)</option>
            <option value="cpp20">C++20</option>
            <option value="cpp23">C++23</option>
            <option value="cpp14">C++14</option>
            <option value="cpp11">C++11</option>
            <option value="c11">C11</option>
            <option value="python">Python 3</option>
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
          </select>

          <select
            aria-label={zh ? '编译预设配置' : 'Compiler Preset'}
            value={project.compilerProfile.preset}
            onChange={(e) => handleSelectPreset(e.target.value as CompilerPreset)}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px]"
          >
            <option value="release">Release (-O2 -Wall)</option>
            <option value="debug">Debug (-O0 -g)</option>
            <option value="sanitizer">Sanitizer (ASan + UBSan)</option>
            <option value="custom">Custom</option>
          </select>

          {project.compilerProfile.language !== 'python' &&
            project.compilerProfile.language !== 'javascript' &&
            project.compilerProfile.language !== 'typescript' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const hasLocal = project.compilerProfile.defines.includes('LOCAL');
                    onUpdateProject((p) => ({
                      ...p,
                      updatedAt: Date.now(),
                      compilerProfile: {
                        ...p.compilerProfile,
                        defines: hasLocal
                          ? p.compilerProfile.defines.filter((d) => d !== 'LOCAL')
                          : ['LOCAL', ...p.compilerProfile.defines],
                      },
                    }));
                  }}
                  title={zh ? '切换 -DLOCAL 宏定义（支持 #ifdef LOCAL 调试输出）' : 'Toggle -DLOCAL macro'}
                  className={`h-7 px-2 rounded border font-mono text-[11px] font-medium cursor-pointer transition-colors ${
                    project.compilerProfile.defines.includes('LOCAL')
                      ? 'border-blue-500/45 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                      : 'border-slate-300 dark:border-white/15 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  -DLOCAL
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject((p) => ({
                      ...p,
                      updatedAt: Date.now(),
                      compilerProfile: {
                        ...p.compilerProfile,
                        preset: !p.compilerProfile.sanitizer ? 'sanitizer' : 'release',
                        sanitizer: !p.compilerProfile.sanitizer,
                        debugInfo: !p.compilerProfile.sanitizer || p.compilerProfile.debugInfo,
                      },
                    }))
                  }
                  title={zh ? '一键开关 ASan + UBSan 越界/未定义检测' : 'Toggle ASan + UBSan'}
                  className={`h-7 px-2 rounded border font-mono text-[11px] font-medium cursor-pointer transition-colors ${
                    project.compilerProfile.sanitizer
                      ? 'border-rose-500/45 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                      : 'border-slate-300 dark:border-white/15 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  ASan
                </button>
              </div>
            )}

          <select
            aria-label={zh ? '竞赛模式' : 'Contest Mode'}
            value={project.contestConfig.mode}
            onChange={(e) => handleChangeContestMode(e.target.value as ContestMode)}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px] font-medium"
          >
            <option value="free">{zh ? '自由开发模式' : 'Free Mode'}</option>
            <option value="oi">OI / CSP / NOIP</option>
            <option value="acm">ACM / ICPC</option>
            <option value="gesp">GESP</option>
          </select>

          <select
            aria-label={zh ? '载入竞赛起始模板' : 'Load competitive starter'}
            value=""
            onChange={(e) => {
              const tpl = IDE_STARTER_TEMPLATES.find((t) => t.id === e.target.value);
              if (!tpl || !activeFile) return;
              onUpdateProject((prev) => ({
                ...prev,
                updatedAt: Date.now(),
                stdinText: tpl.stdin,
                compilerProfile: { ...prev.compilerProfile, language: tpl.language },
                files: prev.files.map((f) =>
                  f.id === activeFile.id
                    ? { ...f, language: tpl.language, path: tpl.fileName, name: tpl.fileName, content: tpl.code }
                    : f
                ),
              }));
              onNotify(zh ? `已载入模板「${tpl.nameZh}」` : `Loaded ${tpl.nameEn}`);
            }}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-[11px] hidden lg:block"
          >
            <option value="">{zh ? '竞赛起始模板...' : 'Starters...'}</option>
            {IDE_STARTER_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {zh ? tpl.nameZh : tpl.nameEn}
              </option>
            ))}
          </select>

          {project.contestConfig.mode === 'oi' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleInsertOiFreopen}
                className="h-7 px-2 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium cursor-pointer"
                title={zh ? '自动生成 freopen 重定向代码及 .in/.out 文件' : 'Insert freopen'}
              >
                freopen ({project.contestConfig.ioFilePrefix || 'sample'})
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    contestConfig: {
                      ...prev.contestConfig,
                      countdownStartedAt: prev.contestConfig.countdownStartedAt ? null : Date.now(),
                    },
                  }))
                }
                className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 text-[11px] flex items-center gap-1 font-mono tabular-nums cursor-pointer"
              >
                <Timer className="w-3 h-3" />
                <span>{countdownRemaining || `${project.contestConfig.countdownMinutes}m`}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Primary Build/Run/Debug/Stress/Save/View Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={execStatus === 'Compiling' || execStatus === 'Running'}
            onClick={() => void handleCompileOrRun(true)}
            className="h-7 px-2.5 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-45 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            title="Compile Only (F8)"
          >
            <Check className="w-3.5 h-3.5 text-blue-500" />
            <span>{zh ? '编译' : 'Build'}</span>
          </button>

          {execStatus === 'Compiling' || execStatus === 'Running' ? (
            <button
              type="button"
              onClick={() => void handleCancelRun()}
              className="h-7 px-3 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{zh ? '停止' : 'Stop'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleCompileOrRun(false)}
              className="h-7 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Run (Ctrl+Enter / F9)"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{zh ? '运行' : 'Run'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenDebuggerTab('debugger')}
            className="h-7 px-2.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Bug className="w-3.5 h-3.5" />
            <span>{zh ? '调试' : 'Debug'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenDebuggerTab('stress')}
            className="h-7 px-2.5 rounded border border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/15 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{zh ? '自动对拍' : 'Stress'}</span>
          </button>

          <button
            type="button"
            onClick={handleFormatActive}
            title={zh ? '格式化代码' : 'Format'}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateProject((prev) => ({
                ...prev,
                splitFileId: prev.splitFileId
                  ? null
                  : prev.files.find((f) => f.kind === 'file' && f.id !== prev.activeFileId)?.id || prev.activeFileId,
              }))
            }
            title={zh ? '左右分屏编辑' : 'Split Editor'}
            className={`h-7 px-2 rounded border cursor-pointer ${
              project.splitFileId
                ? 'border-blue-500 bg-blue-500/10 text-blue-500'
                : 'border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            title={zh ? '保存全部 (Ctrl+S)' : 'Save All'}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleExportZip()}
            title={zh ? '导出工程 ZIP' : 'Export ZIP'}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!activeFile) return;
              onSyncCodeToWorkspace(activeFile.content, toWorkspaceProgrammingLanguage(project.compilerProfile.language), activeFile.name);
              onNotify(zh ? '已导出至 Code Studio' : 'Exported to Code Studio');
            }}
            title={zh ? '手动导出当前代码到 Code Studio' : 'Export to Code Studio'}
            className="h-7 px-2.5 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{zh ? '导出画布' : 'Export'}</span>
          </button>

          <div className="flex items-center border border-slate-300 dark:border-white/15 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => updateLayout({ showLeft: !project.layout.showLeft })}
              className={`h-7 px-1.5 cursor-pointer ${project.layout.showLeft ? 'bg-blue-500/15 text-blue-500' : ''}`}
              title="Toggle Left Panel"
            >
              <PanelLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateLayout({ showBottom: !project.layout.showBottom })}
              className={`h-7 px-1.5 border-x border-slate-300 dark:border-white/15 cursor-pointer ${project.layout.showBottom ? 'bg-blue-500/15 text-blue-500' : ''}`}
              title="Toggle Bottom Panel"
            >
              <PanelBottom className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateLayout({ showRight: !project.layout.showRight })}
              className={`h-7 px-1.5 cursor-pointer ${project.layout.showRight ? 'bg-blue-500/15 text-blue-500' : ''}`}
              title="Toggle Right Panel"
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            title={zh ? '快捷键与代码提示速查 (F1)' : 'Keyboard Shortcuts (F1)'}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer flex items-center gap-1 text-[11px]"
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">{zh ? '快捷键' : 'Keys'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title="Ctrl+Shift+P"
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <Command className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title={zh ? '全屏工作区' : 'Fullscreen'}
            className="h-7 px-2 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* 2. Main IDE Workbench Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Activity Bar */}
        <aside className="w-11 shrink-0 border-r border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-[#0E121A] flex flex-col items-center py-2 gap-1.5">
          {activityItems.map((item) => {
            const active = project.layout.showLeft && project.layout.activeLeft === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleActivityClick(item.id)}
                title={item.title}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </aside>

        {/* Collapsible & Resizable Left Sidebar */}
        {project.layout.showLeft && (
          <>
            <aside
              style={{ width: `${project.layout.leftWidth}px`, maxWidth: '32vw' }}
              className="shrink-0 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] flex flex-col min-h-0 overflow-hidden"
            >
              {project.layout.activeLeft === 'run' ? (
                <div className="p-3 space-y-3 text-xs overflow-y-auto">
                  <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <FolderCog className="w-4 h-4 text-blue-500" />
                    <span>{zh ? '编译配置与竞赛参数' : 'Compiler & Contest Config'}</span>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-slate-500">{zh ? '优化等级' : 'Optimization'}</span>
                    <select
                      value={project.compilerProfile.optimization}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          compilerProfile: {
                            ...p.compilerProfile,
                            preset: 'custom',
                            optimization: e.target.value as IdeProject['compilerProfile']['optimization'],
                          },
                        }))
                      }
                      className="w-full h-8 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
                    >
                      <option value="-O0">-O0 (No Opt)</option>
                      <option value="-O1">-O1</option>
                      <option value="-O2">-O2 (Contest Std)</option>
                      <option value="-O3">-O3</option>
                      <option value="-Os">-Os</option>
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-500">TLE (ms)</span>
                      <input
                        type="number"
                        min={200}
                        max={10000}
                        value={project.compilerProfile.timeLimitMs}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            compilerProfile: {
                              ...p.compilerProfile,
                              timeLimitMs: Number(e.target.value) || 1000,
                            },
                          }))
                        }
                        className="w-full h-8 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">MLE (MB)</span>
                      <input
                        type="number"
                        min={64}
                        max={1024}
                        value={project.compilerProfile.memoryLimitMb}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            compilerProfile: {
                              ...p.compilerProfile,
                              memoryLimitMb: Number(e.target.value) || 256,
                            },
                          }))
                        }
                        className="w-full h-8 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.compilerProfile.warnings}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          compilerProfile: { ...p.compilerProfile, warnings: e.target.checked },
                        }))
                      }
                      className="rounded accent-blue-500"
                    />
                    <span>-Wall -Wextra</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.compilerProfile.sanitizer}
                      onChange={(e) =>
                        onUpdateProject((p) => ({
                          ...p,
                          compilerProfile: { ...p.compilerProfile, sanitizer: e.target.checked },
                        }))
                      }
                      className="rounded accent-blue-500"
                    />
                    <span>ASan + UBSan</span>
                  </label>

                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
                    <label className="block space-y-1">
                      <span className="text-slate-500">{zh ? 'OI 文件读写前缀' : 'OI File I/O Prefix'}</span>
                      <input
                        type="text"
                        value={project.contestConfig.ioFilePrefix}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            contestConfig: { ...p.contestConfig, ioFilePrefix: e.target.value },
                          }))
                        }
                        className="w-full h-8 px-2 rounded border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={project.contestConfig.disableAi}
                        onChange={(e) =>
                          onUpdateProject((p) => ({
                            ...p,
                            contestConfig: { ...p.contestConfig, disableAi: e.target.checked },
                          }))
                        }
                        className="rounded accent-blue-500"
                      />
                      <span>{zh ? '禁用 AI 编程提示 (模拟考场)' : 'Disable AI (Exam Mode)'}</span>
                    </label>
                  </div>
                </div>
              ) : (
                <IdeFileExplorer
                  zh={zh}
                  activity={project.layout.activeLeft}
                  projects={projects}
                  project={project}
                  onSelectProject={onSelectProject}
                  onCreateProject={onCreateProject}
                  onDuplicateProject={onDuplicateProject}
                  onRenameProject={(name) =>
                    onUpdateProject((p) => ({ ...p, name, updatedAt: Date.now() }))
                  }
                  onDeleteProject={onDeleteProject}
                  onOpenFile={handleOpenFile}
                  onCreateFile={(path, role) => {
                    const ext = path.split('.').pop()?.toLowerCase() || '';
                    const lang =
                      ext === 'py'
                        ? 'python'
                        : ext === 'ts'
                          ? 'typescript'
                          : ext === 'js'
                            ? 'javascript'
                            : ext === 'md'
                              ? 'markdown'
                              : ext === 'in' || ext === 'out' || ext === 'txt'
                                ? 'text'
                                : project.compilerProfile.language;
                    const created: IdeVirtualFile = {
                      id: `vf-${Date.now()}`,
                      path,
                      name: path.split('/').pop() || path,
                      kind: 'file',
                      language: lang,
                      role: role || 'other',
                      content: '',
                      savedContent: '',
                      updatedAt: Date.now(),
                    };
                    onUpdateProject((p) => ({
                      ...p,
                      updatedAt: Date.now(),
                      files: [...p.files, created],
                      activeFileId: created.id,
                      openTabIds: [...p.openTabIds, created.id],
                    }));
                  }}
                  onRenameFile={(fileId, newPath) =>
                    onUpdateProject((p) => ({
                      ...p,
                      updatedAt: Date.now(),
                      files: p.files.map((f) =>
                        f.id === fileId
                          ? { ...f, path: newPath, name: newPath.split('/').pop() || newPath }
                          : f
                      ),
                    }))
                  }
                  onDuplicateFile={(fileId) => {
                    const src = project.files.find((f) => f.id === fileId);
                    if (!src) return;
                    const copy: IdeVirtualFile = {
                      ...src,
                      id: `vf-copy-${Date.now()}`,
                      path: src.path.replace(/(\.[^.]+)?$/, '_copy$1'),
                      name: src.name.replace(/(\.[^.]+)?$/, '_copy$1'),
                      role: 'other',
                      updatedAt: Date.now(),
                    };
                    onUpdateProject((p) => ({
                      ...p,
                      files: [...p.files, copy],
                      activeFileId: copy.id,
                      openTabIds: [...p.openTabIds, copy.id],
                    }));
                  }}
                  onDeleteFile={(fileId) =>
                    onUpdateProject((p) => ({
                      ...p,
                      files: p.files.length <= 1 ? p.files : p.files.filter((f) => f.id !== fileId),
                      openTabIds: p.openTabIds.filter((id) => id !== fileId),
                      activeFileId:
                        p.activeFileId === fileId
                          ? p.files.find((f) => f.id !== fileId && f.kind === 'file')?.id || ''
                          : p.activeFileId,
                    }))
                  }
                  onExportZip={() => void handleExportZip()}
                  onImportZip={(f) => void handleImportZip(f)}
                  onBatchImportSamples={async (filesList) => {
                    const arr = Array.from(filesList);
                    const inFiles = arr.filter((f) => f.name.endsWith('.in'));
                    const added: IdeTestCase[] = [];
                    for (const inf of inFiles) {
                      const base = inf.name.replace(/\.in$/, '');
                      const outf = arr.find((f) => f.name === `${base}.out` || f.name === `${base}.ans`);
                      added.push({
                        id: `tc-batch-${Date.now()}-${base}`,
                        name: base,
                        subtask: 'Batch Import',
                        score: 20,
                        tags: ['imported'],
                        input: await inf.text(),
                        expectedOutput: outf ? await outf.text() : '',
                        actualOutput: '',
                        stderr: '',
                        status: 'Pending',
                        durationMs: 0,
                        memoryKb: 0,
                        diffMode: 'token',
                      });
                    }
                    if (added.length > 0) {
                      onUpdateProject((p) => ({
                        ...p,
                        testCases: [...p.testCases, ...added],
                      }));
                      onNotify(zh ? `已批量导入 ${added.length} 组样例` : `Imported ${added.length} samples`);
                    }
                  }}
                  onJumpToMatch={(fileId, line) => {
                    handleOpenFile(fileId);
                    setJumpSignal({ line, nonce: Date.now() });
                  }}
                  onCreateSnapshot={() => {
                    onUpdateProject((p) => ({
                      ...p,
                      snapshots: [
                        {
                          id: `snap-${Date.now()}`,
                          label: `${p.name} @ ${new Date().toLocaleTimeString()}`,
                          createdAt: Date.now(),
                          files: structuredClone(p.files),
                          activeFileId: p.activeFileId,
                        },
                        ...p.snapshots,
                      ],
                    }));
                    onNotify(zh ? '已保存工程快照' : 'Snapshot saved');
                  }}
                  onRestoreSnapshot={(snapId) => {
                    const snap = project.snapshots.find((s) => s.id === snapId);
                    if (!snap) return;
                    onUpdateProject((p) => ({
                      ...p,
                      files: structuredClone(snap.files),
                      activeFileId: snap.activeFileId,
                    }));
                    onNotify(zh ? '已恢复至历史版本快照' : 'Snapshot restored');
                  }}
                />
              )}
            </aside>
            <div
              onMouseDown={startResizeLeft}
              className="w-1 cursor-col-resize hover:bg-blue-500/40 transition-colors shrink-0"
            />
          </>
        )}

        {/* Center: Multi-tab Editor + Split Pane + Bottom Console */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {!bottomMaximized && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* Editor Tab Bar */}
              <div className="shrink-0 px-2 py-1 border-b border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-[#0E121A] flex items-center gap-1 overflow-x-auto text-xs">
                {openTabFiles.map((file) => {
                  const isActive = file.id === activeFile?.id;
                  const dirty = file.savedContent !== undefined && file.savedContent !== file.content;
                  return (
                    <div
                      key={file.id}
                      className={`flex items-center gap-1.5 rounded-md border shrink-0 transition-colors ${
                        isActive
                          ? 'bg-white dark:bg-[#171C28] border-slate-300 dark:border-white/20 text-slate-900 dark:text-white font-semibold'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenFile(file.id)}
                        className="px-2.5 py-1 font-mono text-[11px] flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileCode2 className="w-3 h-3 text-blue-500" />
                        <span>{file.path}</span>
                        {dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                      </button>
                      {openTabFiles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleCloseTab(file.id)}
                          className="pr-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Primary & Optional Split Editors */}
              <div className={`flex-1 flex min-h-0 overflow-hidden ${splitFile ? 'divide-x divide-slate-200 dark:divide-white/10' : ''}`}>
                {activeFile && (
                  <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                    <IdeCodeEditor
                      fileId={activeFile.id}
                      filePath={activeFile.path}
                      code={activeFile.content}
                      language={activeFile.language}
                      themeMode={themeMode}
                      settings={project.editorSettings}
                      diagnostics={diagnostics.filter((d) => !d.file || activeFile.path.endsWith(d.file))}
                      breakpoints={project.breakpoints.filter((b) => !b.fileId || b.fileId === activeFile.id)}
                      jumpToLineSignal={jumpSignal}
                      openSearchSignal={searchSignal}
                      disableAutocompletion={project.contestConfig.mode === 'oi' && project.contestConfig.disableAi}
                      onChangeCode={(nextCode) => {
                        if (diagnostics.length > 0) {
                          setDiagnostics((prev) =>
                            prev.filter(
                              (d) =>
                                Boolean(d.file) &&
                                !activeFile.path.endsWith(d.file) &&
                                !d.file.endsWith(activeFile.name)
                            )
                          );
                        }
                        onUpdateProject((p) => ({
                          ...p,
                          updatedAt: Date.now(),
                          files: p.files.map((f) =>
                            f.id === activeFile.id ? { ...f, content: nextCode, updatedAt: Date.now() } : f
                          ),
                        }));
                      }}
                      onToggleBreakpoint={(line) =>
                        onUpdateProject((p) => {
                          const exists = p.breakpoints.some((b) => b.line === line);
                          return {
                            ...p,
                            breakpoints: exists
                              ? p.breakpoints.filter((b) => b.line !== line)
                              : [...p.breakpoints, { line, fileId: activeFile.id, enabled: true }],
                          };
                        })
                      }
                      onCursorChange={setCursorInfo}
                      onRunCode={() => void handleCompileOrRun(false)}
                      onRunAllSamples={() => void executeTestCaseSubset(project.testCases)}
                      onSave={handleSaveAll}
                      onFormat={handleFormatActive}
                    />
                  </div>
                )}

                {splitFile && (
                  <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                    <div className="shrink-0 px-2.5 py-1 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] flex items-center justify-between text-[11px]">
                      <select
                        value={splitFile.id}
                        onChange={(e) =>
                          onUpdateProject((p) => ({ ...p, splitFileId: e.target.value }))
                        }
                        className="bg-white dark:bg-[#181D29] text-slate-800 dark:text-slate-100 rounded px-1.5 py-0.5 font-mono font-semibold focus:outline-none"
                      >
                        {project.files
                          .filter((f) => f.kind === 'file')
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.path}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onUpdateProject((p) => ({ ...p, splitFileId: null }))}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                      <IdeCodeEditor
                        fileId={`split-${splitFile.id}`}
                        filePath={splitFile.path}
                        code={splitFile.content}
                        language={splitFile.language}
                        themeMode={themeMode}
                        settings={project.editorSettings}
                        diagnostics={[]}
                        breakpoints={[]}
                        onChangeCode={(nextCode) =>
                          onUpdateProject((p) => ({
                            ...p,
                            updatedAt: Date.now(),
                            files: p.files.map((f) =>
                              f.id === splitFile.id ? { ...f, content: nextCode, updatedAt: Date.now() } : f
                            ),
                          }))
                        }
                        onToggleBreakpoint={() => {}}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Resizable Console */}
          {project.layout.showBottom && (
            <>
              {!bottomMaximized && (
                <div
                  onMouseDown={startResizeBottom}
                  className="h-1 cursor-row-resize hover:bg-blue-500/40 transition-colors shrink-0"
                />
              )}
              <div
                style={
                  bottomMaximized
                    ? undefined
                    : { height: `${project.layout.bottomHeight}px`, maxHeight: '45vh' }
                }
                className={`${
                  bottomMaximized ? 'flex-1' : 'shrink-0'
                } flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#11151E]`}
              >
                <IdeBottomConsole
                  zh={zh}
                  project={project}
                  activeTab={project.layout.activeBottom}
                  maximized={bottomMaximized}
                  lastRunResult={lastRunResult}
                  diagnostics={diagnostics}
                  debugLocals={{}}
                  onChangeTab={(tab: IdeBottomTab) => updateLayout({ activeBottom: tab })}
                  onToggleMaximize={() => setBottomMaximized((v) => !v)}
                  onClosePanel={() => {
                    setBottomMaximized(false);
                    updateLayout({ showBottom: false });
                  }}
                  onUpdateStdin={(stdinText) =>
                    onUpdateProject((p) => ({ ...p, stdinText, updatedAt: Date.now() }))
                  }
                  onRunWithStdin={() => void handleCompileOrRun(false)}
                  onRunWithSanitizer={() => void handleCompileOrRun(false, true)}
                  onJumpToDiagnostic={(diag) => setJumpSignal({ line: diag.line, nonce: Date.now() })}
                  onOpenDebugStudioTab={(tab) => onOpenDebuggerTab(tab)}
                />
              </div>
            </>
          )}
        </div>

        {/* Resizable Right Auxiliary Panel */}
        {project.layout.showRight && (
          <>
            <div
              onMouseDown={startResizeRight}
              className="w-1 cursor-col-resize hover:bg-blue-500/40 transition-colors shrink-0"
            />
            <aside
              style={{ width: `${project.layout.rightWidth}px`, maxWidth: '34vw' }}
              className="shrink-0 flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#11151E]"
            >
              <IdeRightPanel
                zh={zh}
                project={project}
                activeTab={project.layout.activeRight}
                aiStore={aiStore}
                selectedEditorText={cursorInfo.selectedText}
                diagnostics={diagnostics}
                lastRunResult={lastRunResult}
                runningCases={runningCases}
                debugLocals={{}}
                onChangeTab={(tab) => updateLayout({ activeRight: tab })}
                onUpdateTestCases={(cases) =>
                  onUpdateProject((p) => ({ ...p, testCases: cases, updatedAt: Date.now() }))
                }
                onRunSingleCase={(id) => {
                  const found = project.testCases.find((tc) => tc.id === id);
                  if (found) void executeTestCaseSubset([found]);
                }}
                onRunAllCases={() => void executeTestCaseSubset(project.testCases)}
                onRunFailedCases={() =>
                  void executeTestCaseSubset(project.testCases.filter((tc) => tc.status !== 'AC'))
                }
                onSyncOutputsToCodeStudio={() => {
                  onSyncSampleActuals(
                    project.testCases.map((tc) => ({ sampleId: tc.id, actualOutput: tc.actualOutput }))
                  );
                  onNotify(zh ? '已同步全部样例实际输出至 Code Studio' : 'Synced sample outputs');
                }}
                onInsertSnippet={(code, replaceAll) => {
                  if (!activeFile) return;
                  const nextContent = replaceAll ? code : `${activeFile.content.trimEnd()}\n\n${code}\n`;
                  onUpdateProject((p) => ({
                    ...p,
                    updatedAt: Date.now(),
                    files: p.files.map((f) =>
                      f.id === activeFile.id ? { ...f, content: nextContent } : f
                    ),
                  }));
                  onNotify(zh ? '已写入源码缓冲区' : 'Inserted into active file');
                }}
                onOpenOjModal={() => setShowOjModal(true)}
                onOpenApiKeyModal={onOpenApiKeyModal}
                onAddWatch={(expr) =>
                  onUpdateProject((p) => ({
                    ...p,
                    watches: [...p.watches, { id: `w-${Date.now()}`, expression: expr }],
                  }))
                }
                onNotify={onNotify}
              />
            </aside>
          </>
        )}
      </div>

      {/* 3. Desktop IDE Status Bar */}
      <footer className="shrink-0 px-3 py-1 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E121A] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
            <Server className="w-3 h-3" />
            <span>{engineLabel}</span>
          </span>
          <span>Mode: {project.contestConfig.mode.toUpperCase()}</span>
          <button
            type="button"
            onClick={() => updateLayout({ showBottom: true, activeBottom: 'problems' })}
            className="flex items-center gap-2 hover:underline cursor-pointer"
          >
            <span className="flex items-center gap-0.5 text-rose-500">
              <AlertCircle className="w-3 h-3" /> {errWarnCounts.errors}
            </span>
            <span className="flex items-center gap-0.5 text-amber-500">
              <AlertTriangle className="w-3 h-3" /> {errWarnCounts.warnings}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            className="text-slate-500 dark:text-slate-400 hover:text-blue-500 cursor-pointer"
            title={zh ? '点击查看全部快捷键与代码提示说明 (F1)' : 'View shortcuts & code hints (F1)'}
          >
            {capabilities?.clangdAvailable
              ? 'clangd LSP Ready'
              : project.contestConfig.mode === 'oi' && project.contestConfig.disableAi
                ? zh
                  ? 'OI 模式已禁用提示'
                  : 'Hints Disabled (OI)'
                : project.editorSettings.autoComplete === false
                  ? zh
                    ? '代码提示已关闭'
                    : 'Hints Off'
                  : zh
                    ? '智能代码提示 · Alt+/'
                    : 'Smart Hints · Alt+/'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>
            {dirtyCount > 0
              ? zh
                ? `${dirtyCount} 处未手动建快照`
                : `${dirtyCount} unsaved`
              : zh
                ? '已本地持久化'
                : 'Saved'}
          </span>
          <span>
            Ln {cursorInfo.line}, Col {cursorInfo.col}
          </span>
          <span>UTF-8</span>
          <span>Spaces: {project.editorSettings.tabSize}</span>
          <span
            className={`font-semibold flex items-center gap-1 ${
              execStatus === 'AC'
                ? 'text-emerald-500'
                : execStatus === 'Compiling' || execStatus === 'Running'
                  ? 'text-blue-500'
                  : execStatus === 'Idle'
                    ? 'text-slate-400'
                    : 'text-rose-500'
            }`}
          >
            {(execStatus === 'Compiling' || execStatus === 'Running') && (
              <Loader2 className="w-3 h-3 animate-spin" />
            )}
            {execStatus === 'AC' && <CheckCircle2 className="w-3 h-3" />}
            <span>{execStatus}</span>
          </span>
        </div>
      </footer>

      {/* Modals */}
      {showSettingsModal && (
        <IdeSettingsModal
          zh={zh}
          settings={project.editorSettings}
          capabilities={capabilities}
          onUpdateSettings={(next) =>
            onUpdateProject((p) => ({ ...p, editorSettings: next, updatedAt: Date.now() }))
          }
          onRefreshCapabilities={onRefreshCapabilities}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showCommandPalette && (
        <IdeCommandPaletteModal
          zh={zh}
          commands={commands}
          customBindings={customKeybindings}
          onSaveBinding={(id, shortcut) => {
            const next = { ...customKeybindings, [id]: shortcut };
            setCustomKeybindings(next);
            saveCustomKeybindings(next);
          }}
          onResetBindings={() => {
            setCustomKeybindings({});
            saveCustomKeybindings({});
          }}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {showOjModal && (
        <IdeOjImportModal
          zh={zh}
          onImportParsed={(md, samples, title) => {
            onUpdateProject((p) => ({
              ...p,
              name: title ? title.slice(0, 32) : p.name,
              problemMarkdown: md,
              testCases:
                samples.length > 0
                  ? samples.map((s, idx) => ({
                      id: `tc-oj-${Date.now()}-${idx}`,
                      name: `Sample #${idx + 1}`,
                      subtask: 'OJ Sample',
                      score: Math.round(100 / samples.length),
                      tags: ['oj'],
                      input: s.input,
                      expectedOutput: s.expectedOutput,
                      actualOutput: '',
                      stderr: '',
                      status: 'Pending',
                      durationMs: 0,
                      memoryKb: 0,
                      diffMode: 'token',
                    }))
                  : p.testCases,
              stdinText: samples[0]?.input || p.stdinText,
              layout: { ...p.layout, showRight: true, activeRight: 'problem' },
            }));
            onNotify(zh ? `已导入题目及 ${samples.length} 组样例` : `Imported ${samples.length} samples`);
          }}
          onClose={() => setShowOjModal(false)}
        />
      )}

      {showShortcutsModal && (
        <IdeShortcutsModal
          zh={zh}
          mode="ide"
          onClose={() => setShowShortcutsModal(false)}
        />
      )}
    </div>
  );
};
