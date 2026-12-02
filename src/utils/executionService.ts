import { UserAIConfigStore } from '../types/aiConfig';
import {
  DebugProvider,
  DebugTraceResult,
  ExecCapabilities,
  ExecutionProvider,
  ExecVerdictStatus,
  IdeDiagnostic,
  IdeLanguage,
  IdeProject,
  IdeRunResult,
  SanitizerFinding,
  StressRoundOutcome,
} from '../types/ideDebug';
import { getActiveAiProfile } from './aiConfig';
import { runCodeInSandbox, traceCodeInSandbox } from './codeSandbox';
import { transpileSourceToJs, TranspileError } from './langTranspiler';
import { compareSampleOutputs } from './sampleDiff';

let cachedCapabilities: ExecCapabilities | null = null;

export async function probeExecutionCapabilities(force = false): Promise<ExecCapabilities> {
  if (cachedCapabilities && !force) return cachedCapabilities;
  try {
    const res = await fetch('/api/exec/capabilities', { cache: 'no-store' });
    if (res.ok) {
      const caps = (await res.json()) as ExecCapabilities;
      cachedCapabilities = caps;
      return caps;
    }
  } catch {
    // Offline or static preview
  }
  const fallback: ExecCapabilities = {
    hosted: true,
    nativeCppAvailable: false,
    pythonAvailable: false,
    nodeAvailable: false,
    asanAvailable: false,
    clangdAvailable: false,
    gdbAvailable: false,
    externalJudgeConfigured: false,
    gccVersion: null,
    pythonVersion: null,
    nodeVersion: null,
    reasonIfUnavailable: 'Execution server unreachable; browser Web Worker sandbox active.',
  };
  cachedCapabilities = fallback;
  return fallback;
}

export function getMainFileFromProject(project: IdeProject) {
  return (
    project.files.find((f) => f.id === project.activeFileId && f.kind === 'file') ||
    project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
    project.files.find((f) => f.kind === 'file')
  );
}

function canUseNativeEngine(caps: ExecCapabilities, lang: IdeLanguage): boolean {
  if (lang === 'python') return caps.pythonAvailable;
  if (lang === 'javascript') return caps.nodeAvailable;
  if (lang === 'typescript') return false; // Always handled in TS stripper + browser worker unless server TS runner added
  return caps.nativeCppAvailable;
}

export const codeTransitExecutionProvider: ExecutionProvider = {
  probeCapabilities: () => probeExecutionCapabilities(),

  async compileAndRun({ project, cases, compileOnly = false, jobId }) {
    const caps = await probeExecutionCapabilities();
    const activeFile = getMainFileFromProject(project);
    if (!activeFile) {
      return {
        ok: false,
        status: 'SE',
        stdout: '',
        stderr: 'No active source file selected.',
        durationMs: 0,
        exitCode: 1,
      };
    }

    const lang = project.compilerProfile.language;
    const useNative = canUseNativeEngine(caps, lang);

    if (useNative) {
      const compileSources = project.files
        .filter(
          (f) =>
            f.kind === 'file' &&
            (f.id === activeFile.id ||
              /\.(h|hpp)$/i.test(f.path) ||
              (project.contestConfig.mode === 'free' &&
                /\.(cpp|c|cc)$/i.test(f.path) &&
                f.role !== 'brute' &&
                f.role !== 'gen' &&
                f.role !== 'checker'))
        )
        .map((f) => ({ path: f.path, content: f.content }));

      const res = await fetch('/api/exec/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          files: compileSources,
          profile: {
            ...project.compilerProfile,
            ioFilePrefix: project.contestConfig.useFreopen
              ? project.contestConfig.ioFilePrefix
              : undefined,
          },
          compileOnly,
          cases,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          jobId: string;
          engine: 'native-gcc' | 'native-python' | 'native-node' | 'external-judge';
          compile: {
            ok: boolean;
            commandPreview: string;
            stderr: string;
            durationMs: number;
            diagnostics: IdeDiagnostic[];
          };
          results: Array<{
            id: string;
            status: ExecVerdictStatus;
            stdout: string;
            stderr: string;
            exitCode: number | null;
            durationMs: number;
            memoryKb?: number;
            sanitizerFindings: SanitizerFinding[];
          }>;
        };

        if (!data.compile.ok) {
          return {
            ok: false,
            status: 'CE',
            engine: data.engine,
            stdout: '',
            stderr: data.compile.stderr || 'Compilation failed',
            compileStderr: data.compile.stderr,
            compileCommand: data.compile.commandPreview,
            durationMs: data.compile.durationMs,
            exitCode: 1,
            errorLine: data.compile.diagnostics[0]?.line,
            errorMessage: data.compile.diagnostics[0]?.message || 'Compile Error',
            diagnostics: data.compile.diagnostics,
            caseResults: [],
          };
        }

        const first = data.results[0];
        return {
          ok: compileOnly ? true : Boolean(first && (first.status === 'AC' || first.status === 'WA')),
          status: compileOnly ? 'AC' : first?.status || 'AC',
          engine: data.engine,
          stdout: first?.stdout || '',
          stderr: first?.stderr || '',
          compileStderr: data.compile.stderr,
          compileCommand: data.compile.commandPreview,
          durationMs: first ? first.durationMs : data.compile.durationMs,
          memoryKb: first?.memoryKb ?? 0,
          exitCode: first ? first.exitCode : 0,
          diagnostics: data.compile.diagnostics,
          sanitizerFindings: first?.sanitizerFindings || [],
          caseResults: data.results,
        };
      }
    }

    // Fallback: isolated browser Web Worker sandbox
    if (compileOnly) {
      try {
        transpileSourceToJs(activeFile.content, lang);
        return {
          ok: true,
          status: 'AC',
          engine: 'browser-sandbox',
          stdout: '',
          stderr: '',
          compileCommand: 'Browser Web Worker Syntax Check',
          durationMs: 0,
          exitCode: 0,
          diagnostics: [],
          caseResults: [],
        };
      } catch (err) {
        const line = err instanceof TranspileError ? err.line : 1;
        const msg = err instanceof Error ? err.message : 'Syntax error';
        const stderr = `Line ${line}: ${msg}`;
        return {
          ok: false,
          status: 'CE',
          isCompileError: true,
          engine: 'browser-sandbox',
          stdout: '',
          stderr,
          compileStderr: stderr,
          compileCommand: 'Browser Web Worker Syntax Check',
          durationMs: 0,
          exitCode: 1,
          errorLine: line,
          errorMessage: msg,
          diagnostics: [{ file: activeFile.path, line, column: 1, severity: 'error', message: stderr }],
          caseResults: [],
        };
      }
    }

    const caseResults: Array<{
      id: string;
      status: ExecVerdictStatus;
      stdout: string;
      stderr: string;
      durationMs: number;
      sanitizerFindings?: SanitizerFinding[];
    }> = [];

    let firstErrorLine: number | undefined;
    let firstErrorMessage: string | undefined;
    let firstIsCompileError = false;

    for (const c of cases) {
      const r = await runCodeInSandbox(
        activeFile.content,
        lang,
        c.input,
        Math.min(Math.max(project.compilerProfile.timeLimitMs, 300), 4500)
      );
      let status: ExecVerdictStatus = 'AC';
      if (!r.ok) {
        status = r.exitCode === 124 ? 'TLE' : r.isCompileError ? 'CE' : 'RE';
      } else if (typeof c.expectedOutput === 'string' && c.expectedOutput.trim().length > 0) {
        const diff = compareSampleOutputs(
          c.expectedOutput,
          r.stdout,
          c.diffMode || 'token',
          c.epsilon ?? 1e-6
        );
        status = diff.matched ? 'AC' : 'WA';
      }
      if (caseResults.length === 0) {
        firstErrorLine = r.errorLine;
        firstErrorMessage = r.errorMessage;
        firstIsCompileError = Boolean(r.isCompileError);
      }
      caseResults.push({
        id: c.id,
        status,
        stdout: r.stdout,
        stderr: r.stderr,
        durationMs: r.durationMs,
      });
      if (r.isCompileError) break;
    }

    const first = caseResults[0];
    const resolvedStatus: ExecVerdictStatus = firstIsCompileError ? 'CE' : first?.status || 'AC';
    const hasDiagnostic =
      first && (resolvedStatus === 'CE' || resolvedStatus === 'RE') && first.stderr;

    return {
      ok: Boolean(first && (first.status === 'AC' || first.status === 'WA')),
      status: resolvedStatus,
      isCompileError: firstIsCompileError,
      engine: 'browser-sandbox',
      stdout: first?.stdout || '',
      stderr: first?.stderr || '',
      compileStderr: firstIsCompileError ? first?.stderr : undefined,
      durationMs: first?.durationMs || 0,
      exitCode: resolvedStatus === 'CE' || resolvedStatus === 'RE' || resolvedStatus === 'TLE' ? 1 : 0,
      errorLine: firstErrorLine,
      errorMessage: firstErrorMessage,
      diagnostics: hasDiagnostic
        ? [
            {
              file: activeFile.path,
              line: firstErrorLine || 1,
              column: 1,
              severity: 'error',
              message: first.stderr,
            },
          ]
        : [],
      caseResults,
    };
  },

  async cancel(jobId: string) {
    try {
      await fetch('/api/exec/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });
    } catch {
      // ignore
    }
  },
};

export const codeTransitDebugProvider: DebugProvider = {
  trace: (source, language, stdin, timeoutMs = 2500) =>
    traceCodeInSandbox(source, language, stdin, timeoutMs),
};

export async function runStressBatch(params: {
  jobId: string;
  mainCode: string;
  bruteCode: string;
  genCode: string;
  checkerCode?: string;
  language: IdeLanguage;
  optimization: '-O0' | '-O1' | '-O2' | '-O3' | '-Os';
  rounds: number;
  startRound: number;
  baseSeed: number;
  timeLimitMs: number;
  stopOnFailure: boolean;
  diffMode: 'line' | 'token' | 'float';
}): Promise<{
  ok: boolean;
  engine: 'native-gcc' | 'browser-sandbox';
  compileError?: string;
  rounds: StressRoundOutcome[];
}> {
  const caps = await probeExecutionCapabilities();
  if (caps.nativeCppAvailable) {
    const res = await fetch('/api/exec/stress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: params.jobId,
        mainFiles: [{ path: 'main.cpp', content: params.mainCode }],
        bruteFiles: [{ path: 'brute.cpp', content: params.bruteCode }],
        genFiles: [{ path: 'gen.cpp', content: params.genCode }],
        checkerFiles:
          params.checkerCode && params.checkerCode.trim()
            ? [{ path: 'checker.cpp', content: params.checkerCode }]
            : undefined,
        language: params.language,
        optimization: params.optimization,
        rounds: params.rounds,
        startRound: params.startRound,
        baseSeed: params.baseSeed,
        timeLimitMs: params.timeLimitMs,
        stopOnFailure: params.stopOnFailure,
        diffMode: params.diffMode,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        compileOk: boolean;
        compileError?: { role: string; stderr: string };
        rounds: StressRoundOutcome[];
      };
      if (!data.compileOk && data.compileError) {
        return {
          ok: false,
          engine: 'native-gcc',
          compileError: `[${data.compileError.role}] ${data.compileError.stderr}`,
          rounds: [],
        };
      }
      return { ok: true, engine: 'native-gcc', rounds: data.rounds };
    }
  }

  // Fallback in browser sandbox (runs gen -> brute & main via isolated Web Worker)
  const rounds: StressRoundOutcome[] = [];
  for (let i = 0; i < params.rounds; i++) {
    const round = params.startRound + i;
    const seed = params.baseSeed + i;
    const genRes = await runCodeInSandbox(params.genCode, params.language, `${seed}\n`, 2000);
    if (!genRes.ok) {
      rounds.push({
        round,
        seed,
        status: 'GEN_ERR',
        input: genRes.stdout,
        expectedOutput: '',
        actualOutput: '',
        mainTimeMs: 0,
        bruteTimeMs: 0,
        detail: genRes.stderr || 'Generator failed in browser sandbox',
      });
      if (params.stopOnFailure) break;
      continue;
    }

    const input = genRes.stdout;
    const [bruteRes, mainRes] = await Promise.all([
      runCodeInSandbox(params.bruteCode, params.language, input, params.timeLimitMs),
      runCodeInSandbox(params.mainCode, params.language, input, params.timeLimitMs),
    ]);

    if (!bruteRes.ok) {
      rounds.push({
        round,
        seed,
        status: 'BRUTE_ERR',
        input,
        expectedOutput: bruteRes.stdout,
        actualOutput: mainRes.stdout,
        mainTimeMs: mainRes.durationMs,
        bruteTimeMs: bruteRes.durationMs,
        detail: bruteRes.stderr || 'Reference failed',
      });
      if (params.stopOnFailure) break;
      continue;
    }

    let status: StressRoundOutcome['status'] = 'AC';
    let detail: string | undefined;
    if (!mainRes.ok) {
      status = mainRes.exitCode === 124 ? 'TLE' : 'RE';
      detail = mainRes.stderr;
    } else {
      const cmp = compareSampleOutputs(bruteRes.stdout, mainRes.stdout, params.diffMode);
      if (!cmp.matched) status = 'WA';
    }

    rounds.push({
      round,
      seed,
      status,
      input,
      expectedOutput: bruteRes.stdout,
      actualOutput: mainRes.stdout,
      mainTimeMs: mainRes.durationMs,
      bruteTimeMs: bruteRes.durationMs,
      detail,
    });
    if (status !== 'AC' && params.stopOnFailure) break;
  }

  return { ok: true, engine: 'browser-sandbox', rounds };
}

export interface IdeAiAssistResponse {
  summary: string;
  algorithm: string;
  complexity: string;
  analysisMarkdown: string;
  edgeCases: string[];
  suggestedCode?: string | null;
}

export async function requestIdeAiAssist(
  aiStore: UserAIConfigStore,
  payload: {
    task: 'explain' | 'diagnose' | 'refactor' | 'generate_brute' | 'generate_gen' | 'fix_diff';
    assistLevel: 1 | 2 | 3 | 4 | 5;
    language: string;
    code: string;
    selectedCode?: string;
    problemStatement?: string;
    diagnosticsText?: string;
    stderrText?: string;
    failingInput?: string;
    expectedOutput?: string;
    actualOutput?: string;
    customPrompt?: string;
  }
): Promise<IdeAiAssistResponse> {
  const profile = getActiveAiProfile(aiStore);
  if (!profile || !profile.apiKey.trim()) {
    throw new Error('请先在顶部「API Key」中配置模型密钥。');
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-ai-provider': profile.provider,
    'x-ai-api-key': profile.apiKey,
    'x-ai-model': profile.model,
  };
  if (profile.baseUrl) headers['x-ai-base-url'] = profile.baseUrl;

  const res = await fetch('/api/ai/ide-assist', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...payload, userConsent: true }),
  });
  const data = (await res.json()) as { assist?: IdeAiAssistResponse; message?: string };
  if (!res.ok || !data.assist) {
    throw new Error(data.message || 'AI 编程辅助请求失败');
  }
  return data.assist;
}
