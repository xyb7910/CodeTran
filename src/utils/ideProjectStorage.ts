import { openDB } from 'idb';
import {
  DEFAULT_COMPETITIVE_BRUTE_CPP,
  DEFAULT_COMPETITIVE_CPP_MAIN,
  DEFAULT_COMPETITIVE_GEN_CPP,
} from '../constants/cppTemplates';
import { IdeLanguage, IdeProject, IdeVirtualFile } from '../types/ideDebug';
import { ProgrammingLanguage, WorkspaceDocument } from '../types/workspace';

const DB_NAME = 'yanpb-codetransit-ide-v1';
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';
const ACTIVE_PROJECT_KEY = 'activeProjectId';
const KEYBINDINGS_KEY = 'customKeybindings';

async function getIdeDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    },
  });
}

export function normalizeIdeLanguage(lang: string): IdeLanguage {
  switch (lang) {
    case 'c':
    case 'c11':
      return 'c11';
    case 'cpp11':
    case 'cpp14':
    case 'cpp17':
    case 'cpp20':
    case 'cpp23':
      return lang;
    case 'python':
      return 'python';
    case 'typescript':
      return 'typescript';
    case 'javascript':
      return 'javascript';
    default:
      return 'cpp17';
  }
}

export function toWorkspaceProgrammingLanguage(lang: string): ProgrammingLanguage {
  if (lang === 'c11' || lang === 'c') return 'c';
  if (lang === 'python' || lang === 'javascript' || lang === 'typescript') return lang;
  if (lang === 'markdown' || lang === 'json') return lang;
  return 'cpp17';
}

export function formatWorkspaceProblemMarkdown(workspace?: WorkspaceDocument): string {
  if (!workspace) return '';
  const p = workspace.problemData;
  return [
    p.description,
    p.inputFormat ? `## 输入格式\n${p.inputFormat}` : '',
    p.outputFormat ? `## 输出格式\n${p.outputFormat}` : '',
    p.constraints ? `## 数据范围与提示\n${p.constraints}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function getIdeFileExtension(lang: IdeLanguage): string {
  if (lang === 'c11') return 'c';
  if (lang === 'python') return 'py';
  if (lang === 'typescript') return 'ts';
  if (lang === 'javascript') return 'js';
  return 'cpp';
}

export function createDefaultIdeProject(workspace?: WorkspaceDocument): IdeProject {
  const now = Date.now();
  const lang = workspace ? normalizeIdeLanguage(workspace.codeData.language) : 'cpp17';
  const mainName =
    workspace?.codeData.fileName && /\.\w+$/.test(workspace.codeData.fileName)
      ? workspace.codeData.fileName
      : `main.${getIdeFileExtension(lang)}`;
  const mainCode = workspace?.codeData.code || DEFAULT_COMPETITIVE_CPP_MAIN;

  const files: IdeVirtualFile[] = [
    {
      id: 'vf-main',
      path: mainName,
      name: mainName,
      kind: 'file',
      language: lang,
      role: 'main',
      content: mainCode,
      savedContent: mainCode,
      updatedAt: now,
    },
    {
      id: 'vf-brute',
      path: 'brute.cpp',
      name: 'brute.cpp',
      kind: 'file',
      language: 'cpp17',
      role: 'brute',
      content: DEFAULT_COMPETITIVE_BRUTE_CPP,
      savedContent: DEFAULT_COMPETITIVE_BRUTE_CPP,
      updatedAt: now,
    },
    {
      id: 'vf-gen',
      path: 'gen.cpp',
      name: 'gen.cpp',
      kind: 'file',
      language: 'cpp17',
      role: 'gen',
      content: DEFAULT_COMPETITIVE_GEN_CPP,
      savedContent: DEFAULT_COMPETITIVE_GEN_CPP,
      updatedAt: now,
    },
    {
      id: 'vf-sample-in',
      path: 'sample.in',
      name: 'sample.in',
      kind: 'file',
      language: 'text',
      role: 'input',
      content: workspace?.samplesData.cases[0]?.input || '70 3\n71 100\n69 1\n1 2',
      savedContent: workspace?.samplesData.cases[0]?.input || '70 3\n71 100\n69 1\n1 2',
      updatedAt: now,
    },
    {
      id: 'vf-sample-out',
      path: 'sample.out',
      name: 'sample.out',
      kind: 'file',
      language: 'text',
      role: 'output',
      content: workspace?.samplesData.cases[0]?.expectedOutput || '3',
      savedContent: workspace?.samplesData.cases[0]?.expectedOutput || '3',
      updatedAt: now,
    },
    {
      id: 'vf-readme',
      path: 'README.md',
      name: 'README.md',
      kind: 'file',
      language: 'markdown',
      role: 'doc',
      content: `# ${workspace?.titleData.problemTitle || 'Algorithm Workspace'}\n\n${formatWorkspaceProblemMarkdown(workspace) || '在此编写解题笔记与数据范围记录。'}\n`,
      savedContent: `# ${workspace?.titleData.problemTitle || 'Algorithm Workspace'}\n\n${formatWorkspaceProblemMarkdown(workspace) || '在此编写解题笔记与数据范围记录。'}\n`,
      updatedAt: now,
    },
  ];

  const testCases =
    workspace?.samplesData.cases.length
      ? workspace.samplesData.cases.map((c, i) => ({
          id: c.id || `tc-${i + 1}`,
          name: c.name || `Sample #${i + 1}`,
          subtask: 'Subtask 1',
          score: Math.round(100 / workspace.samplesData.cases.length),
          tags: [c.type || 'sample'],
          input: c.input,
          expectedOutput: c.expectedOutput,
          actualOutput: c.actualOutput || '',
          stderr: '',
          status: 'Pending' as const,
          durationMs: 0,
          memoryKb: 0,
          diffMode: (workspace.samplesData.diffMode || 'token') as 'line' | 'char' | 'token' | 'float',
          epsilon: workspace.samplesData.floatEpsilon || 1e-6,
          stale: false,
          note: c.explanation || '',
        }))
      : [
          {
            id: 'tc-1',
            name: 'Sample #1',
            subtask: 'Subtask 1',
            score: 100,
            tags: ['sample'],
            input: '70 3\n71 100\n69 1\n1 2',
            expectedOutput: '3',
            actualOutput: '',
            stderr: '',
            status: 'Pending' as const,
            durationMs: 0,
            memoryKb: 0,
            diffMode: 'token' as const,
            epsilon: 1e-6,
            stale: false,
          },
        ];

  return {
    id: `proj-${now}`,
    name: workspace?.titleData.problemCode
      ? `${workspace.titleData.problemCode}-Project`
      : 'Competitive-Project',
    updatedAt: now,
    activeFileId: 'vf-main',
    splitFileId: null,
    openTabIds: ['vf-main', 'vf-brute', 'vf-gen', 'vf-sample-in'],
    files,
    problemMarkdown: formatWorkspaceProblemMarkdown(workspace),
    compilerProfile: {
      language: lang,
      preset: 'release',
      optimization: '-O2',
      warnings: true,
      sanitizer: false,
      debugInfo: false,
      defines: ['LOCAL'],
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      outputLimitKb: 256,
    },
    contestConfig: {
      mode: 'free',
      problemId: workspace?.titleData.problemCode || 'A',
      ioFilePrefix: 'sample',
      useFreopen: false,
      disableAi: false,
      countdownMinutes: 120,
      countdownStartedAt: null,
      gespLevel: 4,
      acmMultiTest: false,
    },
    testCases,
    stdinText: testCases[0]?.input || '',
    breakpoints: [],
    watches: [
      { id: 'w-1', expression: 'dp' },
      { id: 'w-2', expression: 'i' },
    ],
    counterexamples: [],
    snapshots: [],
    runHistory: [],
    editorSettings: {
      themeId: 'codetransit-auto',
      followPageTheme: true,
      fontFamily: 'jetbrains',
      fontSize: 14,
      lineHeight: 1.65,
      tabSize: 4,
      wordWrap: false,
      minimap: true,
      showWhitespace: false,
      bracketPairColors: true,
      autoSave: true,
      density: 'standard',
    },
    layout: {
      showLeft: true,
      showRight: true,
      showBottom: true,
      leftWidth: 256,
      rightWidth: 340,
      bottomHeight: 220,
      activeLeft: 'explorer',
      activeRight: 'samples',
      activeBottom: 'output',
    },
  };
}

export async function loadAllIdeProjects(fallbackWorkspace?: WorkspaceDocument): Promise<{
  projects: IdeProject[];
  activeProjectId: string;
}> {
  try {
    const db = await getIdeDb();
    const all = (await db.getAll(STORE_PROJECTS)) as IdeProject[];
    const savedActiveId = (await db.get(STORE_META, ACTIVE_PROJECT_KEY)) as string | undefined;
    if (all.length === 0) {
      const def = createDefaultIdeProject(fallbackWorkspace);
      await db.put(STORE_PROJECTS, def);
      await db.put(STORE_META, def.id, ACTIVE_PROJECT_KEY);
      return { projects: [def], activeProjectId: def.id };
    }
    const sorted = [...all].sort((a, b) => b.updatedAt - a.updatedAt);
    const activeId = sorted.some((p) => p.id === savedActiveId) ? savedActiveId! : sorted[0].id;
    return { projects: sorted, activeProjectId: activeId };
  } catch {
    const def = createDefaultIdeProject(fallbackWorkspace);
    return { projects: [def], activeProjectId: def.id };
  }
}

export async function saveIdeProject(project: IdeProject): Promise<void> {
  try {
    const db = await getIdeDb();
    await db.put(STORE_PROJECTS, project);
    await db.put(STORE_META, project.id, ACTIVE_PROJECT_KEY);
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export async function deleteIdeProjectFromDb(projectId: string): Promise<void> {
  try {
    const db = await getIdeDb();
    await db.delete(STORE_PROJECTS, projectId);
  } catch {
    // ignore
  }
}

export async function setActiveIdeProjectId(projectId: string): Promise<void> {
  try {
    const db = await getIdeDb();
    await db.put(STORE_META, projectId, ACTIVE_PROJECT_KEY);
  } catch {
    // ignore
  }
}

export async function loadCustomKeybindings(): Promise<Record<string, string>> {
  try {
    const db = await getIdeDb();
    return ((await db.get(STORE_META, KEYBINDINGS_KEY)) as Record<string, string>) || {};
  } catch {
    return {};
  }
}

export async function saveCustomKeybindings(map: Record<string, string>): Promise<void> {
  try {
    const db = await getIdeDb();
    await db.put(STORE_META, map, KEYBINDINGS_KEY);
  } catch {
    // ignore
  }
}
