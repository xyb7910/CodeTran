import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { X, Lock } from 'lucide-react';
import {
  AlgorithmCategory,
  BlockStyleOverride,
  BlockType,
  CanvasBlock,
  CanvasStyleConfig,
  ContestTier,
  Locale,
  ProgrammingLanguage,
  RepositoryEntry,
  RepositoryItemKind,
  TemplatePresetId,
  UIThemeMode,
  WorkspaceDocument,
  WorkspaceSnapshot,
} from './types/workspace';
import {
  CARBON_LANGUAGES,
  createDefaultWorkspace,
  TEMPLATE_PRESETS,
} from './constants/carbon';
import { getTranslations } from './constants/i18n';
import {
  deleteRepositoryEntry,
  deleteSnapshot,
  flushActiveWorkspaceSync,
  loadActiveWorkspace,
  loadPreferences,
  loadRepositoryEntries,
  loadSnapshots,
  saveActiveWorkspace,
  savePreferences,
  saveRepositoryEntry,
  saveSnapshot,
} from './utils/storage';
import { HeaderBar } from './components/HeaderBar';
import { CanvasToolbar } from './components/CanvasToolbar';
import { TemplateSwitcherBar } from './components/TemplateSwitcherBar';
import { SortableBlockWrapper } from './components/SortableBlockWrapper';
import { CodeEditorBlock } from './components/CodeEditorBlock';
import { ProblemBlock } from './components/ProblemBlock';
import { SampleBlock } from './components/SampleBlock';
import {
  AuthorBlock,
  ComplexityBlock,
  FormulaBlock,
  KeypointsBlock,
  SolutionBlock,
  TeachingBlock,
  TitleBlock,
} from './components/OtherBlocks';
import { ExportModal } from './components/ExportModal';
import { TransitModal } from './components/TransitModal';
import { RepositoryModal } from './components/RepositoryModal';
import { GuideModal, hasDismissedTour } from './components/GuideModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import { TextRecognizeModal } from './components/TextRecognizeModal';
import { SiteFooter, LegalTab } from './components/SiteFooter';
import { LegalModal } from './components/LegalModal';
import { RecognizedWorkspaceResult } from './utils/textAutoRecognizer';
import { relocateCodeAnnotations } from './utils/annotations';
import { AlgorithmStudio } from './components/studio/AlgorithmStudio';
import { IdeStudio } from './components/studio/IdeStudio';
import { DebugStudio } from './components/studio/DebugStudio';
import { SceneSchema, StudioMode } from './types/algorithmStudio';
import {
  DebugWorkspaceTab,
  ExecCapabilities,
  IdeProject,
} from './types/ideDebug';
import {
  createDefaultIdeProject,
  deleteIdeProjectFromDb,
  formatWorkspaceProblemMarkdown,
  getIdeFileExtension,
  loadAllIdeProjects,
  normalizeIdeLanguage,
  saveIdeProject,
  setActiveIdeProjectId as persistActiveIdeProjectId,
  toWorkspaceProgrammingLanguage,
} from './utils/ideProjectStorage';
import { exportProjectToZipBlob } from './utils/ideZip';
import { probeExecutionCapabilities } from './utils/executionService';
import { UserAIConfigStore } from './types/aiConfig';
import {
  clearSessionAiConfig,
  DEFAULT_AI_CONFIG_STORE,
  hasConfiguredAiKey,
  loadSessionAiConfig,
  saveSessionAiConfig,
} from './utils/aiConfig';

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceDocument>(() => createDefaultWorkspace());
  const [locale, setLocale] = useState<Locale>('zh-CN');
  const [themeMode, setThemeMode] = useState<UIThemeMode>('dark');
  const [hydrated, setHydrated] = useState(false);

  const [studioMode, setStudioMode] = useState<StudioMode>(() => {
    if (typeof window === 'undefined') return 'code';
    const param = new URLSearchParams(window.location.search).get('studio');
    return param === 'algorithm' || param === 'ide' || param === 'debug' ? param : 'code';
  });
  const [showExtendedStudios, setShowExtendedStudios] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const param = new URLSearchParams(window.location.search).get('studio');
    return param === 'algorithm' || param === 'ide' || param === 'debug';
  });
  const [flipPhase, setFlipPhase] = useState<'idle' | 'out' | 'in'>('idle');
  const [flipDirection, setFlipDirection] = useState<'forward' | 'backward'>('forward');
  const flipTimersRef = useRef<number[]>([]);
  const [studioExportSignal, setStudioExportSignal] = useState(0);
  const [transitAlgoScene, setTransitAlgoScene] = useState<SceneSchema | null>(null);
  const [externalStudioScene, setExternalStudioScene] = useState<SceneSchema | null>(null);
  const [ideProjects, setIdeProjects] = useState<IdeProject[]>([]);
  const [activeIdeProjectId, setActiveIdeProjectId] = useState<string>('');
  const [ideHydrated, setIdeHydrated] = useState(false);
  const ideLoadingRef = useRef(false);
  const [debugInitialTab, setDebugInitialTab] = useState<DebugWorkspaceTab>('debugger');
  const [execCapabilities, setExecCapabilities] = useState<ExecCapabilities | null>(null);
  const [showTemplatesBar, setShowTemplatesBar] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showTransitModal, setShowTransitModal] = useState(false);
  const [showRepoModal, setShowRepoModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(() => !hasDismissedTour());
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showTextRecognizeModal, setShowTextRecognizeModal] = useState(false);
  const [textRecognizeInitialText, setTextRecognizeInitialText] = useState('');
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [aiStore, setAiStore] = useState<UserAIConfigStore>(() => loadSessionAiConfig());
  const [initialPickupCode, setInitialPickupCode] = useState('');
  const [initialDirectToken, setInitialDirectToken] = useState('');
  const [readOnlyMode, setReadOnlyMode] = useState(false);

  const [repoEntries, setRepoEntries] = useState<RepositoryEntry[]>([]);
  const [snapshots, setSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const t = getTranslations(locale);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  const ensureExtendedIdeReady = useCallback(async (seedWorkspace?: WorkspaceDocument) => {
    if (ideHydrated || ideLoadingRef.current) return;
    ideLoadingRef.current = true;
    try {
      const [ideBundle, caps] = await Promise.all([
        loadAllIdeProjects(seedWorkspace),
        probeExecutionCapabilities(),
      ]);
      setIdeProjects(ideBundle.projects);
      setActiveIdeProjectId(ideBundle.activeProjectId || ideBundle.projects[0]?.id || '');
      setExecCapabilities(caps);
      setIdeHydrated(true);
    } finally {
      ideLoadingRef.current = false;
    }
  }, [ideHydrated]);

  // Hydrate Code Studio IndexedDB & query URL pickup code only (keep IDE/exec lazy & isolated)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [prefs, draft, repo, snaps] = await Promise.all([
        loadPreferences(),
        loadActiveWorkspace(),
        loadRepositoryEntries(),
        loadSnapshots(),
      ]);
      if (!mounted) return;
      setLocale(prefs.locale);
      setThemeMode(prefs.themeMode);
      if (draft) {
        setWorkspace(draft);
      }
      setRepoEntries(repo);
      setSnapshots(snaps);
      setHydrated(true);

      const params = new URLSearchParams(window.location.search);
      const studioParam = params.get('studio');
      if (studioParam === 'ide' || studioParam === 'debug') {
        void ensureExtendedIdeReady(draft || undefined);
      }

      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const directTokenParam = params.get('t') || hashParams.get('t');
      const codeParam = params.get('code') || params.get('transit');
      if (directTokenParam && directTokenParam.trim()) {
        setInitialDirectToken(directTokenParam.trim());
        setShowTransitModal(true);
      } else if (codeParam && /^\d{6}$/.test(codeParam.trim())) {
        setInitialPickupCode(codeParam.trim());
        setShowTransitModal(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [ensureExtendedIdeReady]);

  // Sync <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = locale;
  }, [themeMode, locale]);

  // Persist preferences
  useEffect(() => {
    if (!hydrated) return;
    void savePreferences({ locale, themeMode });
  }, [locale, themeMode, hydrated]);

  const activeIdeProject =
    ideProjects.find((p) => p.id === activeIdeProjectId) || ideProjects[0];

  // Auto-save active workspace draft (debounced IndexedDB + sync flush on tab hide/close)
  useEffect(() => {
    if (!hydrated || readOnlyMode) return;
    const timer = setTimeout(() => {
      void saveActiveWorkspace(workspace);
    }, 300);
    const flushNow = () => {
      flushActiveWorkspaceSync(workspace);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [workspace, hydrated, readOnlyMode]);

  // Auto-save active IDE project only after IDE/Debug studio is hydrated
  useEffect(() => {
    if (!ideHydrated || !activeIdeProject) return;
    const timer = setTimeout(() => {
      void saveIdeProject(activeIdeProject);
    }, 350);
    const flushIdeNow = () => {
      void saveIdeProject(activeIdeProject);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushIdeNow();
    };
    window.addEventListener('pagehide', flushIdeNow);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flushIdeNow);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [activeIdeProject, ideHydrated]);

  const handleUpdateActiveIdeProject = useCallback(
    (updater: (prev: IdeProject) => IdeProject) => {
      setIdeProjects((prevList) =>
        prevList.map((proj) => (proj.id === (activeIdeProjectId || prevList[0]?.id) ? updater(proj) : proj))
      );
    },
    [activeIdeProjectId]
  );

  const syncWorkspaceToActiveIdeProject = useCallback(
    (ws: WorkspaceDocument) => {
      const lang = normalizeIdeLanguage(ws.codeData.language);
      const nextFileName = ws.codeData.fileName || `main.${getIdeFileExtension(lang)}`;
      handleUpdateActiveIdeProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        problemMarkdown: formatWorkspaceProblemMarkdown(ws) || prev.problemMarkdown,
        stdinText: ws.samplesData.cases[0]?.input || prev.stdinText,
        compilerProfile: { ...prev.compilerProfile, language: lang },
        files: prev.files.map((f) =>
          f.role === 'main' || f.id === prev.activeFileId
            ? { ...f, language: lang, path: nextFileName, name: nextFileName, content: ws.codeData.code }
            : f
        ),
        testCases:
          ws.samplesData.cases.length > 0
            ? ws.samplesData.cases.map((c, idx) => ({
                id: c.id || `tc-${idx}`,
                name: c.name || `Sample #${idx + 1}`,
                subtask: 'Subtask 1',
                score: Math.round(100 / ws.samplesData.cases.length),
                tags: [c.type || 'sample'],
                input: c.input,
                expectedOutput: c.expectedOutput,
                actualOutput: c.actualOutput || '',
                stderr: '',
                status: 'Pending',
                durationMs: 0,
                memoryKb: 0,
                diffMode: (ws.samplesData.diffMode || 'token') as 'line' | 'char' | 'token' | 'float',
                epsilon: ws.samplesData.floatEpsilon || 1e-6,
              }))
            : prev.testCases,
      }));
    },
    [handleUpdateActiveIdeProject]
  );

  const handleHeaderExport = useCallback(async () => {
    if (studioMode === 'algorithm') {
      setStudioExportSignal((c) => c + 1);
      return;
    }
    if (studioMode === 'ide' && activeIdeProject) {
      try {
        const blob = await exportProjectToZipBlob(activeIdeProject);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeIdeProject.name || 'codetransit-project'}.zip`;
        a.click();
        URL.revokeObjectURL(url);
        notify(locale === 'zh-CN' ? '已导出 IDE 工程 ZIP 包' : 'Exported IDE project ZIP');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'ZIP export failed');
      }
      return;
    }
    if (studioMode === 'debug' && activeIdeProject) {
      const activeFile =
        activeIdeProject.files.find((f) => f.id === activeIdeProject.activeFileId) ||
        activeIdeProject.files.find((f) => f.role === 'main') ||
        activeIdeProject.files[0];
      const report = {
        exportedAt: new Date().toISOString(),
        projectName: activeIdeProject.name,
        compilerProfile: activeIdeProject.compilerProfile,
        activeFile: activeFile
          ? { path: activeFile.path, language: activeFile.language, content: activeFile.content }
          : null,
        breakpoints: activeIdeProject.breakpoints,
        watches: activeIdeProject.watches,
        counterexamples: activeIdeProject.counterexamples,
        testCases: activeIdeProject.testCases.map((tc) => ({
          name: tc.name,
          status: tc.status,
          durationMs: tc.durationMs,
          memoryKb: tc.memoryKb,
        })),
        recentRuns: activeIdeProject.runHistory.slice(0, 10),
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeIdeProject.name || 'debug'}-report.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify(locale === 'zh-CN' ? '已导出调试分析报告 JSON' : 'Exported Debug Report JSON');
      return;
    }
    setShowExportModal(true);
  }, [studioMode, activeIdeProject, locale, notify]);

  const handleOpenTransitFromHeader = useCallback(() => {
    setTransitAlgoScene(null);
    if ((studioMode === 'ide' || studioMode === 'debug') && activeIdeProject) {
      const activeFile =
        activeIdeProject.files.find(
          (f) => f.id === activeIdeProject.activeFileId && f.kind === 'file'
        ) ||
        activeIdeProject.files.find((f) => f.role === 'main' && f.kind === 'file') ||
        activeIdeProject.files.find((f) => f.kind === 'file');
      if (activeFile) {
        const wsLang = toWorkspaceProgrammingLanguage(activeFile.language);
        setWorkspace((prev) => ({
          ...prev,
          codeData: {
            ...prev.codeData,
            code: activeFile.content,
            language: wsLang,
            fileName: activeFile.name,
          },
          canvasStyle: {
            ...prev.canvasStyle,
            windowTitle: activeFile.name,
          },
        }));
      }
    }
    setShowTransitModal(true);
  }, [studioMode, activeIdeProject]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        void handleHeaderExport();
      } else if (e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        handleOpenTransitFromHeader();
      } else if (studioMode === 'code') {
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault();
          setShowRepoModal(true);
        } else if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          void handleCreateSnapshot();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setWorkspace((prev) => {
      const oldIdx = prev.blocks.findIndex((b) => b.id === active.id);
      const newIdx = prev.blocks.findIndex((b) => b.id === over.id);
      if (oldIdx === -1 || newIdx === -1) return prev;
      return { ...prev, blocks: arrayMove(prev.blocks, oldIdx, newIdx) };
    });
  };

  useEffect(() => {
    return () => {
      flipTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleSwitchStudio = useCallback(
    (mode: StudioMode) => {
      if (mode === 'ide' || mode === 'debug') {
        void ensureExtendedIdeReady();
      }
      if (mode === studioMode) {
        setShowTemplatesBar(false);
        return;
      }
      flipTimersRef.current.forEach((id) => window.clearTimeout(id));
      flipTimersRef.current = [];

      const applyMode = () => {
        setStudioMode(mode);
        setShowExtendedStudios(mode !== 'code');
        setShowTemplatesBar(false);
      };

      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        applyMode();
        setFlipPhase('idle');
        return;
      }

      const order: StudioMode[] = ['code', 'algorithm', 'ide', 'debug'];
      const dir = order.indexOf(mode) >= order.indexOf(studioMode) ? 'forward' : 'backward';
      setFlipDirection(dir);
      setFlipPhase('out');

      const tMid = window.setTimeout(() => {
        applyMode();
        setFlipPhase('in');
      }, 180);

      const tDone = window.setTimeout(() => {
        setFlipPhase('idle');
      }, 420);

      flipTimersRef.current = [tMid, tDone];
    },
    [studioMode, ensureExtendedIdeReady]
  );

  const handleUpdateStyle = (patch: Partial<CanvasStyleConfig>) => {
    setWorkspace((prev) => ({
      ...prev,
      canvasStyle: { ...prev.canvasStyle, ...patch },
    }));
  };

  const handleChangeLanguage = (lang: ProgrammingLanguage) => {
    const ext = CARBON_LANGUAGES.find((l) => l.id === lang)?.ext || 'txt';
    setWorkspace((prev) => {
      const baseName = prev.codeData.fileName.replace(/\.[^.]+$/, '') || 'main';
      return {
        ...prev,
        codeData: {
          ...prev.codeData,
          language: lang,
          fileName: `${baseName}.${ext}`,
        },
        canvasStyle: {
          ...prev.canvasStyle,
          windowTitle: `${baseName}.${ext}`,
        },
      };
    });
  };

  const handleAddBlock = (type: BlockType) => {
    const newBlock: CanvasBlock = {
      id: `blk-${type}-${Date.now()}`,
      type,
      visible: true,
      collapsed: false,
    };
    setWorkspace((prev) => ({
      ...prev,
      blocks: [...prev.blocks, newBlock],
    }));
  };

  const handleApplyRecognizedText = (
    result: RecognizedWorkspaceResult,
    selectedBlocks: BlockType[],
    autoAddMissingBlocks: boolean
  ) => {
    const selectedSet = new Set<BlockType>(selectedBlocks);
    setWorkspace((prev) => {
      let nextBlocks = [...prev.blocks];
      if (autoAddMissingBlocks) {
        const canonicalOrder: BlockType[] = [
          'title',
          'problem',
          'keypoints',
          'code',
          'samples',
          'formula',
          'solution',
          'complexity',
          'teaching',
          'author',
        ];
        nextBlocks = nextBlocks.map((b) =>
          selectedSet.has(b.type) ? { ...b, visible: true, collapsed: false } : b
        );
        const existingTypes = new Set(nextBlocks.map((b) => b.type));
        for (const bt of canonicalOrder) {
          if (selectedSet.has(bt) && !existingTypes.has(bt)) {
            nextBlocks.push({
              id: `blk-${bt}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              type: bt,
              visible: true,
              collapsed: false,
            });
          }
        }
        nextBlocks.sort((a, b) => canonicalOrder.indexOf(a.type) - canonicalOrder.indexOf(b.type));
      }

      const nextCodeData =
        selectedSet.has('code') && result.code
          ? {
              ...prev.codeData,
              language: result.code.language,
              fileName: result.code.fileName,
              code: result.code.code,
              annotations: relocateCodeAnnotations(prev.codeData.annotations, result.code.code),
            }
          : prev.codeData;

      const updated: WorkspaceDocument = {
        ...prev,
        updatedAt: Date.now(),
        blocks: nextBlocks,
        canvasStyle: {
          ...prev.canvasStyle,
          windowTitle:
            selectedSet.has('code') && result.code
              ? result.code.fileName
              : prev.canvasStyle.windowTitle,
        },
        titleData:
          selectedSet.has('title') && result.title
            ? { ...prev.titleData, ...result.title }
            : prev.titleData,
        problemData:
          selectedSet.has('problem') && result.problem
            ? { ...prev.problemData, ...result.problem }
            : prev.problemData,
        keypointsData:
          selectedSet.has('keypoints') && result.keypoints
            ? { items: result.keypoints }
            : prev.keypointsData,
        codeData: nextCodeData,
        samplesData:
          selectedSet.has('samples') && result.samples
            ? { ...prev.samplesData, cases: result.samples }
            : prev.samplesData,
        formulaData:
          selectedSet.has('formula') && result.formula
            ? { ...prev.formulaData, ...result.formula }
            : prev.formulaData,
        solutionData:
          selectedSet.has('solution') && result.solution
            ? { ...prev.solutionData, ...result.solution }
            : prev.solutionData,
        complexityData:
          selectedSet.has('complexity') && result.complexity
            ? { ...prev.complexityData, ...result.complexity }
            : prev.complexityData,
        teachingData:
          selectedSet.has('teaching') && result.teaching
            ? { ...prev.teachingData, ...result.teaching }
            : prev.teachingData,
      };
      return updated;
    });
    notify(
      locale === 'zh-CN'
        ? `文本自动识别完成，已应用 ${selectedBlocks.length} 个模块`
        : `Applied ${selectedBlocks.length} recognized blocks`
    );
  };

  const handleApplyTemplate = (presetId: TemplatePresetId) => {
    const preset = TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const newBlocks: CanvasBlock[] = preset.blockOrder.map((type, idx) => ({
      id: `blk-${type}-${Date.now()}-${idx}`,
      type,
      visible: true,
      collapsed: false,
    }));
    setWorkspace((prev) => ({
      ...prev,
      templatePreset: presetId,
      blocks: newBlocks,
      canvasStyle: {
        ...prev.canvasStyle,
        maxWidth: preset.defaultWidth,
      },
    }));
    notify(
      locale === 'zh-CN'
        ? `已切换至「${preset.nameZh}」模板`
        : `Switched to ${preset.nameEn}`
    );
  };

  const handleCreateSnapshot = async () => {
    const snap: WorkspaceSnapshot = {
      id: `snap-${Date.now()}`,
      workspaceId: workspace.id,
      label: `${workspace.titleData.problemTitle || workspace.name} (${new Date().toLocaleTimeString()})`,
      createdAt: Date.now(),
      code: workspace.codeData.code,
      workspace: structuredClone(workspace),
    };
    await saveSnapshot(snap);
    setSnapshots((prev) => [snap, ...prev]);
    notify(locale === 'zh-CN' ? '已保存版本快照' : 'Snapshot saved');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.titleData.problemCode || 'yanpb-workspace'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceDocument;
      if (parsed && parsed.codeData && Array.isArray(parsed.blocks)) {
        setReadOnlyMode(false);
        setWorkspace(parsed);
        notify(locale === 'zh-CN' ? '工作区 JSON 导入成功' : 'Workspace imported');
      }
    } catch {
      notify(locale === 'zh-CN' ? '无效的工作区 JSON 文件' : 'Invalid JSON file');
    }
  };

  const handleSaveCurrentToRepo = async (
    tier: ContestTier,
    category: AlgorithmCategory,
    kind: RepositoryItemKind
  ) => {
    const entry: RepositoryEntry = {
      id: `repo-custom-${Date.now()}`,
      title: workspace.titleData.problemTitle || workspace.name,
      tier,
      category,
      kind,
      difficulty: workspace.titleData.difficulty || '自定义',
      stars: 5,
      favorite: true,
      tags: workspace.titleData.tags.length > 0 ? workspace.titleData.tags : [tier],
      summary: workspace.teachingData.explanation || workspace.formulaData.caption || '用户收藏模板',
      workspace: structuredClone(workspace),
      updatedAt: Date.now(),
    };
    await saveRepositoryEntry(entry);
    setRepoEntries((prev) => [entry, ...prev]);
    notify(locale === 'zh-CN' ? '已归档到算法仓库' : 'Saved to Repository');
  };

  const handleToggleFavorite = async (id: string) => {
    const target = repoEntries.find((e) => e.id === id);
    if (!target) return;
    const updated = { ...target, favorite: !target.favorite };
    await saveRepositoryEntry(updated);
    setRepoEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
  };

  const isClassicOnly =
    workspace.blocks.length === 1 && workspace.blocks[0].type === 'code';

  const renderBlock = (block: CanvasBlock) => {
    switch (block.type) {
      case 'title':
        return (
          <TitleBlock
            data={workspace.titleData}
            locale={locale}
            onChange={(titleData) => setWorkspace((p) => ({ ...p, titleData }))}
          />
        );
      case 'problem':
        return (
          <ProblemBlock
            data={workspace.problemData}
            locale={locale}
            onChange={(problemData) => setWorkspace((p) => ({ ...p, problemData }))}
            onImportSamples={(newSamples) =>
              setWorkspace((p) => ({
                ...p,
                samplesData: {
                  ...p.samplesData,
                  cases: [...p.samplesData.cases, ...newSamples],
                },
              }))
            }
            onImportTitleMeta={(meta) =>
              setWorkspace((p) => ({
                ...p,
                titleData: {
                  ...p.titleData,
                  problemTitle: meta.title || p.titleData.problemTitle,
                  platform: meta.platform || p.titleData.platform,
                },
              }))
            }
          />
        );
      case 'keypoints':
        return (
          <KeypointsBlock
            data={workspace.keypointsData}
            problemHighlights={workspace.problemData.highlights}
            locale={locale}
            onChange={(keypointsData) => setWorkspace((p) => ({ ...p, keypointsData }))}
          />
        );
      case 'code':
        return (
          <CodeEditorBlock
            data={workspace.codeData}
            canvasStyle={workspace.canvasStyle}
            locale={locale}
            readOnly={readOnlyMode}
            onChange={(codeData) => setWorkspace((p) => ({ ...p, codeData }))}
            onNotify={notify}
            onOpenTextRecognize={(initialText) => {
              setTextRecognizeInitialText(initialText);
              setShowTextRecognizeModal(true);
            }}
          />
        );
      case 'samples':
        return (
          <SampleBlock
            data={workspace.samplesData}
            locale={locale}
            onChange={(samplesData) => setWorkspace((p) => ({ ...p, samplesData }))}
          />
        );
      case 'formula':
        return (
          <FormulaBlock
            data={workspace.formulaData}
            locale={locale}
            onChange={(formulaData) => setWorkspace((p) => ({ ...p, formulaData }))}
          />
        );
      case 'solution':
        return (
          <SolutionBlock
            data={workspace.solutionData}
            locale={locale}
            onChange={(solutionData) => setWorkspace((p) => ({ ...p, solutionData }))}
          />
        );
      case 'complexity':
        return (
          <ComplexityBlock
            data={workspace.complexityData}
            locale={locale}
            onChange={(complexityData) => setWorkspace((p) => ({ ...p, complexityData }))}
          />
        );
      case 'teaching':
        return (
          <TeachingBlock
            data={workspace.teachingData}
            locale={locale}
            onChange={(teachingData) => setWorkspace((p) => ({ ...p, teachingData }))}
          />
        );
      case 'author':
        return (
          <AuthorBlock
            data={workspace.authorData}
            locale={locale}
            onChange={(authorData) => setWorkspace((p) => ({ ...p, authorData }))}
          />
        );
    }
  };

  const hasAiKey = hasConfiguredAiKey(aiStore);

  const stageFlipClass =
    flipPhase === 'out'
      ? flipDirection === 'forward'
        ? 'studio-stage-flip-out-forward'
        : 'studio-stage-flip-out-backward'
      : flipPhase === 'in'
        ? flipDirection === 'forward'
          ? 'studio-stage-flip-in-forward'
          : 'studio-stage-flip-in-backward'
        : '';

  const isIdeViewportLocked = studioMode === 'ide' && Boolean(activeIdeProject);

  return (
    <div
      className={`${
        isIdeViewportLocked
          ? 'h-[100dvh] max-h-[100dvh] overflow-hidden'
          : 'min-h-screen overflow-x-hidden'
      } flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100`}
    >
      <HeaderBar
        locale={locale}
        themeMode={themeMode}
        studioMode={studioMode}
        showExtendedStudios={showExtendedStudios}
        isFlipping={flipPhase !== 'idle'}
        hasAiKey={hasAiKey}
        keyCount={aiStore.profiles.length}
        ideAiDisabled={studioMode === 'ide' && Boolean(activeIdeProject?.contestConfig.disableAi)}
        onToggleThemeMode={() => setThemeMode((m) => (m === 'dark' ? 'light' : 'dark'))}
        onSwitchStudio={handleSwitchStudio}
        onOpenApiKey={() => setShowApiKeyModal(true)}
        onOpenGuide={() => setShowGuideModal(true)}
        onOpenTransit={handleOpenTransitFromHeader}
        onOpenExport={() => void handleHeaderExport()}
      />

      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 ${
          isIdeViewportLocked ? 'overflow-hidden' : ''
        } ${stageFlipClass}`}
      >
        {studioMode === 'algorithm' ? (
        <AlgorithmStudio
          locale={locale}
          authorName={workspace.authorData.name || 'Yanpb'}
          aiStore={aiStore}
          codeStudioSamples={workspace.samplesData.cases}
          externalSceneSignal={externalStudioScene}
          openExportSignal={studioExportSignal}
          onSwitchAiProfile={(profileId) => {
            setAiStore((prev) => {
              const next = { ...prev, activeProfileId: profileId };
              saveSessionAiConfig(next);
              return next;
            });
          }}
          onOpenApiKeyModal={() => setShowApiKeyModal(true)}
          onSyncSampleToCodeStudio={(inputText, label) => {
            setWorkspace((prev) => ({
              ...prev,
              samplesData: {
                ...prev.samplesData,
                cases: [
                  ...prev.samplesData.cases,
                  {
                    id: `sample-studio-${Date.now()}`,
                    name: `${label} 样例`,
                    type: 'custom',
                    input: inputText,
                    expectedOutput: '',
                    actualOutput: '',
                    explanation: '从 Algorithm Studio 同步导出',
                    collapsed: false,
                  },
                ],
              },
            }));
          }}
          onShareViaTransit={(scene) => {
            setTransitAlgoScene(scene);
            setShowTransitModal(true);
          }}
          onNotify={notify}
        />
      ) : studioMode === 'ide' && activeIdeProject ? (
        <IdeStudio
          locale={locale}
          themeMode={themeMode}
          workspace={workspace}
          projects={ideProjects}
          project={activeIdeProject}
          aiStore={aiStore}
          capabilities={execCapabilities}
          onRefreshCapabilities={() => {
            void probeExecutionCapabilities(true).then((caps) => {
              setExecCapabilities(caps);
              notify(locale === 'zh-CN' ? '已刷新编译与运行环境状态' : 'Capabilities refreshed');
            });
          }}
          onUpdateProject={handleUpdateActiveIdeProject}
          onSelectProject={(id) => {
            setActiveIdeProjectId(id);
            void persistActiveIdeProjectId(id);
          }}
          onCreateProject={() => {
            const created = createDefaultIdeProject();
            setIdeProjects((prev) => [created, ...prev]);
            setActiveIdeProjectId(created.id);
            void saveIdeProject(created);
            void persistActiveIdeProjectId(created.id);
            notify(locale === 'zh-CN' ? '已创建新竞赛工程' : 'Created new project');
          }}
          onDuplicateProject={() => {
            const copy: IdeProject = {
              ...structuredClone(activeIdeProject),
              id: `proj-${Date.now()}`,
              name: `${activeIdeProject.name}-Copy`,
              updatedAt: Date.now(),
            };
            setIdeProjects((prev) => [copy, ...prev]);
            setActiveIdeProjectId(copy.id);
            void saveIdeProject(copy);
            void persistActiveIdeProjectId(copy.id);
            notify(locale === 'zh-CN' ? '已复制当前工程' : 'Project duplicated');
          }}
          onDeleteProject={(id) => {
            if (ideProjects.length <= 1) return;
            void deleteIdeProjectFromDb(id);
            setIdeProjects((prev) => {
              const next = prev.filter((p) => p.id !== id);
              if (activeIdeProjectId === id && next[0]) {
                setActiveIdeProjectId(next[0].id);
                void persistActiveIdeProjectId(next[0].id);
              }
              return next;
            });
          }}
          onPullFromCodeStudio={() => {
            syncWorkspaceToActiveIdeProject(workspace);
            notify(locale === 'zh-CN' ? '已从 Code Studio 导入代码与样例' : 'Imported code & samples from Code Studio');
          }}
          onSyncCodeToWorkspace={(code, lang, fileName) => {
            setWorkspace((prev) => ({
              ...prev,
              codeData: {
                ...prev.codeData,
                code,
                language: lang,
                fileName,
              },
              canvasStyle: {
                ...prev.canvasStyle,
                windowTitle: fileName,
              },
            }));
          }}
          onSyncSampleActuals={(updates) => {
            setWorkspace((prev) => ({
              ...prev,
              samplesData: {
                ...prev.samplesData,
                cases: prev.samplesData.cases.map((c) => {
                  const found = updates.find((u) => u.sampleId === c.id);
                  return found ? { ...c, actualOutput: found.actualOutput } : c;
                }),
              },
            }));
          }}
          onOpenDebuggerTab={(tab) => {
            setDebugInitialTab(tab);
            handleSwitchStudio('debug');
          }}
          onOpenApiKeyModal={() => setShowApiKeyModal(true)}
          onNotify={notify}
        />
      ) : studioMode === 'debug' && activeIdeProject ? (
        <DebugStudio
          locale={locale}
          themeMode={themeMode}
          workspace={workspace}
          project={activeIdeProject}
          capabilities={execCapabilities}
          initialTab={debugInitialTab}
          onUpdateProject={handleUpdateActiveIdeProject}
          onOpenInIde={() => handleSwitchStudio('ide')}
          onSyncCodeToWorkspace={(code, lang, fileName) => {
            setWorkspace((prev) => ({
              ...prev,
              codeData: {
                ...prev.codeData,
                code,
                language: lang,
                fileName,
              },
              canvasStyle: {
                ...prev.canvasStyle,
                windowTitle: fileName,
              },
            }));
          }}
          onNotify={notify}
        />
      ) : (studioMode === 'ide' || studioMode === 'debug') && !activeIdeProject ? (
        <div className="flex-1 flex items-center justify-center p-12 text-xs text-slate-500">
          {locale === 'zh-CN' ? '正在初始化独立编程与调试工作台...' : 'Initializing isolated workbench...'}
        </div>
      ) : (
        <>
          <CanvasToolbar
            locale={locale}
            themeMode={themeMode}
            canvasStyle={workspace.canvasStyle}
            language={workspace.codeData.language}
            onToggleLocale={() => setLocale((l) => (l === 'zh-CN' ? 'en-US' : 'zh-CN'))}
            onToggleThemeMode={() => setThemeMode((m) => (m === 'dark' ? 'light' : 'dark'))}
            onUpdateStyle={handleUpdateStyle}
            onChangeLanguage={handleChangeLanguage}
            onAddBlock={handleAddBlock}
            onSaveSnapshot={() => void handleCreateSnapshot()}
            onExportJson={handleExportJson}
            onImportJson={(file) => void handleImportJson(file)}
            showTemplates={showTemplatesBar}
            onToggleTemplates={() => setShowTemplatesBar((v) => !v)}
            onOpenRepository={() => setShowRepoModal(true)}
            onOpenTextRecognize={() => {
              setTextRecognizeInitialText('');
              setShowTextRecognizeModal(true);
            }}
            onResetClassic={() => handleApplyTemplate('carbon-classic')}
            onOpenShortcuts={() => setShowShortcutsModal(true)}
          />

          {showTemplatesBar && (
            <TemplateSwitcherBar
              locale={locale}
              activeTemplate={workspace.templatePreset}
              onSelectTemplate={(id) => {
                handleApplyTemplate(id);
                setShowTemplatesBar(false);
              }}
              onClose={() => {
                setShowTemplatesBar(false);
              }}
            />
          )}

          {/* Read-only notice banner */}
          {readOnlyMode && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-2 text-xs text-amber-300 flex items-center justify-center gap-3">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {locale === 'zh-CN'
                  ? '当前处于只读分享视图，修改不会覆盖本地草稿。'
                  : 'Read-only shared view active.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setReadOnlyMode(false);
                  notify(locale === 'zh-CN' ? '已克隆为可编辑本地草稿' : 'Cloned to editable draft');
                }}
                className="underline font-semibold cursor-pointer"
              >
                {locale === 'zh-CN' ? '克隆为可编辑草稿' : 'Clone & Edit'}
              </button>
            </div>
          )}

          {/* Central Carbon Canvas */}
          <main className="w-full min-w-0 flex-1 px-4 sm:px-8 py-8 flex flex-col items-center">
            {isClassicOnly && (
              <div className="mb-4 text-xs text-slate-500 dark:text-slate-400 text-center flex flex-wrap items-center justify-center gap-2">
                <span>{t.classicBanner}</span>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(true)}
                  className="text-blue-500 hover:underline font-medium cursor-pointer"
                >
                  {locale === 'zh-CN' ? '查看制作与使用指引 →' : 'View Guide →'}
                </button>
              </div>
            )}

            <div
              data-tour="code-canvas-area"
              style={{
                maxWidth: `${workspace.canvasStyle.maxWidth}px`,
                padding: `${workspace.canvasStyle.paddingVertical}px ${workspace.canvasStyle.paddingHorizontal}px`,
                background:
                  workspace.canvasStyle.backgroundMode === 'transparent'
                    ? undefined
                    : workspace.canvasStyle.backgroundValue,
              }}
              className={`w-full min-w-0 overflow-hidden rounded-2xl transition-all ${
                workspace.canvasStyle.backgroundMode === 'transparent' ? 'bg-checkerboard' : ''
              }`}
            >
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={workspace.blocks.map((b) => b.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="w-full min-w-0 space-y-4">
                    {workspace.blocks.map((block) => (
                      <SortableBlockWrapper
                        key={block.id}
                        block={block}
                        locale={locale}
                        isClassicOnly={isClassicOnly}
                        onToggleCollapse={(id) =>
                          setWorkspace((p) => ({
                            ...p,
                            blocks: p.blocks.map((b) =>
                              b.id === id ? { ...b, collapsed: !b.collapsed } : b
                            ),
                          }))
                        }
                        onToggleVisible={(id) =>
                          setWorkspace((p) => ({
                            ...p,
                            blocks: p.blocks.map((b) =>
                              b.id === id ? { ...b, visible: !b.visible } : b
                            ),
                          }))
                        }
                        onDuplicate={(id) =>
                          setWorkspace((p) => {
                            const idx = p.blocks.findIndex((b) => b.id === id);
                            if (idx === -1) return p;
                            const copy: CanvasBlock = {
                              ...p.blocks[idx],
                              id: `blk-${p.blocks[idx].type}-${Date.now()}`,
                            };
                            const next = [...p.blocks];
                            next.splice(idx + 1, 0, copy);
                            return { ...p, blocks: next };
                          })
                        }
                        onDelete={(id) =>
                          setWorkspace((p) => ({
                            ...p,
                            blocks:
                              p.blocks.length <= 1
                                ? p.blocks
                                : p.blocks.filter((b) => b.id !== id),
                          }))
                        }
                        onUpdateStyleOverride={(id, styleOverride: BlockStyleOverride) =>
                          setWorkspace((p) => ({
                            ...p,
                            blocks: p.blocks.map((b) =>
                              b.id === id ? { ...b, styleOverride } : b
                            ),
                          }))
                        }
                      >
                        {renderBlock(block)}
                      </SortableBlockWrapper>
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          </main>
        </>
      )}
      </div>

      {!isIdeViewportLocked && (
        <SiteFooter
          locale={locale}
          studioMode={studioMode}
          onOpenStudio={handleSwitchStudio}
          onOpenLegal={(tab) => setLegalModalTab(tab)}
        />
      )}

      {/* Modals */}
      {showTextRecognizeModal && (
        <TextRecognizeModal
          locale={locale}
          initialText={textRecognizeInitialText}
          onApply={handleApplyRecognizedText}
          onClose={() => {
            setShowTextRecognizeModal(false);
            setTextRecognizeInitialText('');
          }}
        />
      )}

      {showExportModal && (
        <ExportModal
          workspace={workspace}
          locale={locale}
          onApplyTemplate={handleApplyTemplate}
          onClose={() => setShowExportModal(false)}
        />
      )}

      {showTransitModal && (
        <TransitModal
          workspace={workspace}
          algoScene={transitAlgoScene}
          locale={locale}
          initialPickupCode={initialPickupCode}
          initialDirectToken={initialDirectToken}
          onLocalBackupImported={async () => {
            const [repo, snaps] = await Promise.all([loadRepositoryEntries(), loadSnapshots()]);
            setRepoEntries(repo);
            setSnapshots(snaps);
          }}
          onLoadCodeOnly={(codeText, lang) => {
            const nextLang = (lang as ProgrammingLanguage) || workspace.codeData.language;
            setWorkspace((p) => ({
              ...p,
              codeData: {
                ...p.codeData,
                code: codeText,
                language: nextLang,
              },
            }));
            notify(locale === 'zh-CN' ? '已提取源码到当前画布' : 'Source loaded');
          }}
          onLoadWorkspace={(ws, isRO) => {
            setReadOnlyMode(isRO);
            setWorkspace(ws);
            handleSwitchStudio('code');
            notify(locale === 'zh-CN' ? '已提取完整工作区' : 'Workspace loaded');
          }}
          onLoadAlgoScene={(sc) => {
            setExternalStudioScene(sc);
            handleSwitchStudio('algorithm');
            notify(locale === 'zh-CN' ? '已提取 Algorithm Studio 场景' : 'Algorithm Studio scene loaded');
          }}
          onTransitGenerated={(code) =>
            setWorkspace((p) => ({
              ...p,
              authorData: { ...p.authorData, lastTransitCode: code },
            }))
          }
          onClose={() => {
            setShowTransitModal(false);
            setTransitAlgoScene(null);
            setInitialPickupCode('');
            setInitialDirectToken('');
          }}
        />
      )}

      {showRepoModal && (
        <RepositoryModal
          locale={locale}
          currentWorkspace={workspace}
          entries={repoEntries}
          snapshots={snapshots}
          onLoadWorkspace={(ws) => {
            setReadOnlyMode(false);
            setWorkspace(ws);
            notify(locale === 'zh-CN' ? '已载入模板到画布' : 'Loaded to Canvas');
          }}
          onToggleFavorite={(id) => void handleToggleFavorite(id)}
          onSaveCurrentToRepo={(tier, cat, kind) => void handleSaveCurrentToRepo(tier, cat, kind)}
          onDeleteRepoEntry={(id) => {
            void deleteRepositoryEntry(id);
            setRepoEntries((prev) => prev.filter((e) => e.id !== id));
          }}
          onRestoreSnapshot={(snap) => {
            setReadOnlyMode(false);
            setWorkspace(snap.workspace);
            notify(locale === 'zh-CN' ? '已恢复至历史版本' : 'Snapshot restored');
          }}
          onDeleteSnapshot={(id) => {
            void deleteSnapshot(id);
            setSnapshots((prev) => prev.filter((s) => s.id !== id));
          }}
          onClose={() => {
            setShowRepoModal(false);
          }}
        />
      )}

      {showGuideModal && (
        <GuideModal
          locale={locale}
          activeMode={studioMode}
          showExtendedStudios={showExtendedStudios}
          hasAiKey={hasAiKey}
          onSwitchMode={(m) => handleSwitchStudio(m)}
          onOpenTransit={() => {
            setTransitAlgoScene(null);
            setShowTransitModal(true);
          }}
          onSkip={() => {
            notify(locale === 'zh-CN' ? '已跳过操作指引，可随时点击顶部「使用指引」重新开启' : 'Guide skipped');
          }}
          onClose={() => setShowGuideModal(false)}
        />
      )}

      {showApiKeyModal && (
        <ApiKeyModal
          locale={locale}
          store={aiStore}
          onUpdateStore={(next) => {
            setAiStore(next);
            saveSessionAiConfig(next);
            if (hasConfiguredAiKey(next)) {
              notify(
                locale === 'zh-CN'
                  ? `已更新模型密钥配置（共 ${next.profiles.length} 个）`
                  : `Updated ${next.profiles.length} model key(s)`
              );
            }
          }}
          onClearAll={() => {
            setAiStore({ ...DEFAULT_AI_CONFIG_STORE });
            clearSessionAiConfig();
            notify(
              locale === 'zh-CN'
                ? '已清空全部前端 API Key 并隐藏 AI 功能'
                : 'All API Keys cleared and AI features hidden'
            );
          }}
          onClose={() => setShowApiKeyModal(false)}
        />
      )}

      {showShortcutsModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#151A24] p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{t.toolbar.shortcuts}</h3>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5">
              {[
                ['Ctrl / Cmd + Shift + E', locale === 'zh-CN' ? '打开图片导出中心' : 'Open Export Studio'],
                ['Ctrl / Cmd + Shift + T', locale === 'zh-CN' ? '打开代码中转中心' : 'Open CodeTransit Hub'],
                ['Ctrl / Cmd + K', locale === 'zh-CN' ? '搜索算法模板与题库' : 'Search Repository'],
                ['Ctrl / Cmd + S', locale === 'zh-CN' ? '保存当前工作区快照' : 'Save Snapshot'],
              ].map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">{desc}</span>
                  <kbd className="px-2 py-0.5 rounded border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-black/30 font-mono">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {legalModalTab && (
        <LegalModal
          locale={locale}
          initialTab={legalModalTab}
          onClose={() => setLegalModalTab(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
