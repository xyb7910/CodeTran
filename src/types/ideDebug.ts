export type IdeLanguage =
  | 'c11'
  | 'cpp11'
  | 'cpp14'
  | 'cpp17'
  | 'cpp20'
  | 'cpp23'
  | 'python'
  | 'javascript'
  | 'typescript';

export type ContestMode = 'free' | 'oi' | 'acm' | 'gesp';

export type ExecVerdictStatus =
  | 'Pending'
  | 'Compiling'
  | 'Running'
  | 'AC'
  | 'WA'
  | 'CE'
  | 'RE'
  | 'TLE'
  | 'MLE'
  | 'OLE'
  | 'SE'
  | 'Cancelled';

export type CompilerPreset = 'release' | 'debug' | 'sanitizer' | 'custom';

export interface IdeFile {
  id: string;
  name: string;
  language: IdeLanguage;
  code: string;
}

export interface IdeVirtualFile {
  id: string;
  path: string; // e.g. 'main.cpp', 'tests/01.in', 'README.md'
  name: string;
  kind: 'file' | 'folder';
  language: IdeLanguage | 'text' | 'markdown' | 'json';
  content: string;
  role?: 'main' | 'brute' | 'gen' | 'checker' | 'input' | 'output' | 'doc' | 'other';
  updatedAt: number;
  savedContent?: string;
}

export interface CompilerProfile {
  language: IdeLanguage;
  preset: CompilerPreset;
  optimization: '-O0' | '-O1' | '-O2' | '-O3' | '-Os';
  warnings: boolean;
  sanitizer: boolean;
  debugInfo: boolean;
  defines: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  outputLimitKb: number;
}

export interface ContestConfig {
  mode: ContestMode;
  problemId: string;
  ioFilePrefix: string;
  useFreopen: boolean;
  disableAi: boolean;
  countdownMinutes: number;
  countdownStartedAt: number | null;
  gespLevel: number;
  acmMultiTest: boolean;
}

export interface IdeDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'note';
  message: string;
}

export interface SanitizerFinding {
  kind: 'asan' | 'ubsan' | 'runtime';
  summary: string;
  file?: string;
  line?: number;
  rawExcerpt: string;
}

export interface IdeTestCase {
  id: string;
  name: string;
  subtask: string;
  score: number;
  tags: string[];
  input: string;
  expectedOutput: string;
  actualOutput: string;
  stderr: string;
  status: ExecVerdictStatus;
  durationMs: number;
  memoryKb: number;
  diffMode: 'line' | 'char' | 'token' | 'float';
  epsilon?: number;
  stale?: boolean;
  note?: string;
}

export interface IdeRunResult {
  ok: boolean;
  status?: ExecVerdictStatus;
  engine?: 'native-gcc' | 'native-python' | 'native-node' | 'browser-sandbox' | 'external-judge';
  stdout: string;
  stderr: string;
  compileStderr?: string;
  compileCommand?: string;
  durationMs: number;
  memoryKb?: number;
  exitCode: number | null;
  isCompileError?: boolean;
  errorLine?: number;
  errorMessage?: string;
  diagnostics?: IdeDiagnostic[];
  sanitizerFindings?: SanitizerFinding[];
}

export interface SampleRunVerdict {
  sampleId: string;
  sampleName: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  status: 'AC' | 'WA' | 'RE' | 'TLE';
  durationMs: number;
  errorMessage?: string;
}

export interface DebugBreakpoint {
  line: number;
  fileId?: string;
  enabled: boolean;
  condition?: string;
  hitCountTarget?: number;
  logMessage?: string;
  temporary?: boolean;
}

export interface DebugStackFrame {
  id: string;
  name: string;
  line: number;
  locals: Record<string, unknown>;
}

export type TraceEventType =
  | 'LINE_EXECUTE'
  | 'VARIABLE_UPDATE'
  | 'ARRAY_READ'
  | 'ARRAY_WRITE'
  | 'COMPARE'
  | 'SWAP'
  | 'FUNCTION_ENTER'
  | 'FUNCTION_EXIT'
  | 'RECURSION_ENTER'
  | 'RECURSION_EXIT'
  | 'NODE_VISIT'
  | 'EDGE_RELAX'
  | 'QUEUE_PUSH'
  | 'QUEUE_POP'
  | 'STACK_PUSH'
  | 'STACK_POP'
  | 'DP_TRANSITION'
  | 'UNION'
  | 'FIND'
  | 'RANGE_QUERY'
  | 'RANGE_UPDATE'
  | 'CUSTOM_EVENT';

export interface TraceEvent {
  id: string;
  runId: string;
  step: number;
  timestamp: number;
  type: TraceEventType;
  file?: string;
  line?: number;
  target?: string;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
}

export interface DebugStepSnapshot {
  stepIndex: number;
  line: number;
  stdout: string;
  callStack: DebugStackFrame[];
  locals: Record<string, unknown>;
  changedKeys: string[];
  events?: TraceEvent[];
}

export interface DebugTraceResult {
  ok: boolean;
  runId?: string;
  steps: DebugStepSnapshot[];
  events?: TraceEvent[];
  finalStdout: string;
  durationMs: number;
  truncated: boolean;
  errorLine?: number;
  errorMessage?: string;
}

export interface WatchItem {
  id: string;
  expression: string;
}

export interface StressRoundOutcome {
  round: number;
  seed: number;
  status: 'AC' | 'WA' | 'RE' | 'TLE' | 'GEN_ERR' | 'BRUTE_ERR' | 'CHECKER_ERR';
  input: string;
  expectedOutput: string;
  actualOutput: string;
  mainTimeMs: number;
  bruteTimeMs: number;
  detail?: string;
}

export interface CounterexampleRecord {
  id: string;
  projectId: string;
  title: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  errorType: 'WA' | 'RE' | 'TLE' | 'MLE' | 'OLE';
  seed: number;
  compilerLabel: string;
  createdAt: number;
  fixed: boolean;
  starred?: boolean;
  tags: string[];
  note: string;
  reducedFromBytes?: number;
}

export interface BenchmarkPoint {
  n: number;
  mainAvgMs: number;
  mainMedianMs: number;
  mainP95Ms: number;
  mainMinMs: number;
  mainMaxMs: number;
  bruteAvgMs?: number;
}

export interface IdeProjectSnapshot {
  id: string;
  label: string;
  createdAt: number;
  files: IdeVirtualFile[];
  activeFileId: string;
}

export interface IdeEditorSettings {
  themeId: string;
  followPageTheme?: boolean;
  customThemeJson?: string;
  customBgColor?: string;
  fontFamily: 'jetbrains' | 'fira' | 'cascadia' | 'consolas';
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
  showWhitespace: boolean;
  bracketPairColors: boolean;
  autoSave: boolean;
  autoComplete?: boolean;
  density: 'compact' | 'standard' | 'comfortable';
}

export type IdeLeftActivity =
  | 'explorer'
  | 'search'
  | 'templates'
  | 'testcases'
  | 'run'
  | 'history'
  | 'oj'
  | 'settings';

export type IdeRightTab = 'problem' | 'samples' | 'templates' | 'watch' | 'ai';

export type IdeBottomTab =
  | 'output'
  | 'problems'
  | 'testcases'
  | 'terminal'
  | 'debugconsole'
  | 'stress'
  | 'performance';

export type DebugWorkspaceTab =
  | 'debugger'
  | 'inspector'
  | 'trace'
  | 'stress'
  | 'generator'
  | 'counterexamples'
  | 'benchmark'
  | 'memory'
  | 'diff';

export interface IdeLayoutState {
  showLeft: boolean;
  showRight: boolean;
  showBottom: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  activeLeft: IdeLeftActivity;
  activeRight: IdeRightTab;
  activeBottom: IdeBottomTab;
}

export interface IdeRunHistoryItem {
  id: string;
  timestamp: number;
  filePath: string;
  language: IdeLanguage;
  engine: string;
  status: ExecVerdictStatus;
  durationMs: number;
  stdoutPreview: string;
  stderrPreview: string;
}

export interface IdeProject {
  id: string;
  name: string;
  updatedAt: number;
  activeFileId: string;
  splitFileId: string | null;
  openTabIds: string[];
  files: IdeVirtualFile[];
  problemMarkdown: string;
  compilerProfile: CompilerProfile;
  contestConfig: ContestConfig;
  testCases: IdeTestCase[];
  stdinText: string;
  breakpoints: DebugBreakpoint[];
  watches: WatchItem[];
  counterexamples: CounterexampleRecord[];
  snapshots: IdeProjectSnapshot[];
  runHistory: IdeRunHistoryItem[];
  editorSettings: IdeEditorSettings;
  layout: IdeLayoutState;
}

export interface ExecCapabilities {
  hosted: boolean;
  nativeCppAvailable: boolean;
  pythonAvailable: boolean;
  nodeAvailable: boolean;
  asanAvailable: boolean;
  clangdAvailable: boolean;
  gdbAvailable: boolean;
  externalJudgeConfigured: boolean;
  gccVersion: string | null;
  pythonVersion: string | null;
  nodeVersion: string | null;
  reasonIfUnavailable?: string;
}

export interface ExecutionProvider {
  probeCapabilities(): Promise<ExecCapabilities>;
  compileAndRun(params: {
    project: IdeProject;
    cases: Array<{ id: string; input: string; expectedOutput?: string; diffMode?: 'line' | 'char' | 'token' | 'float'; epsilon?: number }>;
    compileOnly?: boolean;
    jobId?: string;
  }): Promise<IdeRunResult & { caseResults?: Array<{ id: string; status: ExecVerdictStatus; stdout: string; stderr: string; durationMs: number; memoryKb?: number; sanitizerFindings?: SanitizerFinding[] }> }>;
  cancel(jobId: string): Promise<void>;
}

export interface DebugProvider {
  trace(source: string, language: IdeLanguage, stdin: string, timeoutMs?: number): Promise<DebugTraceResult>;
}
