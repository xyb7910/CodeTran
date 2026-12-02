import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export type ExecLanguage =
  | 'c11'
  | 'cpp11'
  | 'cpp14'
  | 'cpp17'
  | 'cpp20'
  | 'cpp23'
  | 'python'
  | 'javascript';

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

export interface ExecDiagnostic {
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

export interface ExecSourceFile {
  path: string;
  content: string;
}

export interface ExecCompilerProfile {
  language: ExecLanguage;
  optimization?: '-O0' | '-O1' | '-O2' | '-O3' | '-Os';
  warnings?: boolean;
  sanitizer?: boolean;
  debugInfo?: boolean;
  defines?: string[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  outputLimitKb?: number;
  ioFilePrefix?: string;
}

export interface ExecRunCaseInput {
  id: string;
  input: string;
  expectedOutput?: string;
  diffMode?: 'line' | 'char' | 'token' | 'float';
  epsilon?: number;
}

export interface ExecRunCaseResult {
  id: string;
  status: ExecVerdictStatus;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  memoryKb: number;
  sanitizerFindings: SanitizerFinding[];
}

export interface ExecRunResponse {
  jobId: string;
  engine: 'native-gcc' | 'native-python' | 'native-node' | 'external-judge';
  compile: {
    ok: boolean;
    commandPreview: string;
    stderr: string;
    durationMs: number;
    diagnostics: ExecDiagnostic[];
  };
  results: ExecRunCaseResult[];
}

export interface StressBatchRequest {
  jobId?: string;
  mainFiles: ExecSourceFile[];
  bruteFiles: ExecSourceFile[];
  genFiles: ExecSourceFile[];
  checkerFiles?: ExecSourceFile[];
  language?: ExecLanguage;
  optimization?: '-O0' | '-O1' | '-O2' | '-O3' | '-Os';
  rounds: number;
  startRound: number;
  baseSeed: number;
  timeLimitMs?: number;
  stopOnFailure?: boolean;
  diffMode?: 'line' | 'token' | 'float';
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

export interface StressBatchResponse {
  jobId: string;
  compileOk: boolean;
  compileError?: { role: 'main' | 'brute' | 'gen' | 'checker'; stderr: string; diagnostics: ExecDiagnostic[] };
  rounds: StressRoundOutcome[];
  haltedReason?: 'failure_found' | 'cancelled' | 'completed';
}

const ALLOWED_OPTIMIZATIONS = new Set(['-O0', '-O1', '-O2', '-O3', '-Os']);
const CPP_STD_MAP: Record<string, string> = {
  c11: '-std=c11',
  cpp11: '-std=c++11',
  cpp14: '-std=c++14',
  cpp17: '-std=c++17',
  cpp20: '-std=c++20',
  cpp23: '-std=c++23',
};
const VALID_DEFINE_RE = /^[A-Za-z_][A-Za-z0-9_]{0,31}(=[A-Za-z0-9_.-]{1,32})?$/;
const VALID_IO_PREFIX_RE = /^[A-Za-z0-9_-]{1,32}$/;

const MAX_CONCURRENT_JOBS = 4;
const MAX_SOURCE_FILES = 24;
const MAX_TOTAL_SOURCE_BYTES = 512 * 1024;
const DEFAULT_OUTPUT_LIMIT_BYTES = 256 * 1024;

let cachedProbe: {
  gccVersion: string | null;
  pythonVersion: string | null;
  nodeVersion: string | null;
  clangdAvailable: boolean;
  gdbAvailable: boolean;
  asanAvailable: boolean;
} | null = null;

function probeBinaryVersion(cmd: string, args: string[]): string | null {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf-8', timeout: 2500, stdio: ['ignore', 'pipe', 'pipe'] });
    return out.split(/\r?\n/)[0]?.trim() || 'available';
  } catch {
    return null;
  }
}

export function detectExecutionCapabilities(hosted: boolean): ExecCapabilities {
  if (!cachedProbe) {
    const gccVersion = probeBinaryVersion('g++', ['--version']);
    const pythonVersion = probeBinaryVersion('python3', ['--version']);
    const nodeVersion = probeBinaryVersion('node', ['--version']);
    const clangdAvailable = Boolean(probeBinaryVersion('clangd', ['--version']));
    const gdbAvailable = Boolean(probeBinaryVersion('gdb', ['--version']));
    let asanAvailable = false;
    if (gccVersion) {
      const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-asan-'));
      try {
        const src = path.join(probeDir, 'probe.cpp');
        const bin = path.join(probeDir, 'probe');
        fs.writeFileSync(src, 'int main(){return 0;}');
        execFileSync('g++', ['-x', 'c++', src, '-fsanitize=address,undefined', '-o', bin], {
          timeout: 5000,
          stdio: 'ignore',
        });
        asanAvailable = true;
      } catch {
        asanAvailable = false;
      } finally {
        fs.rmSync(probeDir, { recursive: true, force: true });
      }
    }
    cachedProbe = { gccVersion, pythonVersion, nodeVersion, clangdAvailable, gdbAvailable, asanAvailable };
  }

  const externalJudgeUrl = (process.env.EXECUTION_SERVICE_URL || '').trim();
  const localAllowed = !hosted || process.env.LOCAL_EXECUTION_ENABLED === 'true';

  return {
    hosted,
    nativeCppAvailable: Boolean(localAllowed && cachedProbe.gccVersion),
    pythonAvailable: Boolean(localAllowed && cachedProbe.pythonVersion),
    nodeAvailable: Boolean(localAllowed && cachedProbe.nodeVersion),
    asanAvailable: Boolean(localAllowed && cachedProbe.asanAvailable),
    clangdAvailable: Boolean(localAllowed && cachedProbe.clangdAvailable),
    gdbAvailable: Boolean(localAllowed && cachedProbe.gdbAvailable),
    externalJudgeConfigured: Boolean(externalJudgeUrl),
    gccVersion: localAllowed ? cachedProbe.gccVersion : null,
    pythonVersion: localAllowed ? cachedProbe.pythonVersion : null,
    nodeVersion: localAllowed ? cachedProbe.nodeVersion : null,
    reasonIfUnavailable: !localAllowed
      ? 'Hosted serverless environment does not execute native binaries directly; configure EXECUTION_SERVICE_URL or run locally.'
      : !cachedProbe.gccVersion
        ? 'g++ compiler not detected on host PATH.'
        : undefined,
  };
}

// Active job registry for cancellation
const activeJobRegistry = new Map<string, { cancelled: boolean; procs: Set<ChildProcess> }>();

export function cancelExecutionJob(jobId: string): boolean {
  const entry = activeJobRegistry.get(jobId);
  if (!entry) return false;
  entry.cancelled = true;
  for (const proc of entry.procs) {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  return true;
}

function resolveSafeJobPath(jobDir: string, relPath: string): string {
  const cleaned = String(relPath || '').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('\\')) {
    throw new Error(`Invalid file path: ${relPath}`);
  }
  const segments = cleaned.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..')) {
    throw new Error(`Unsafe path segment in: ${relPath}`);
  }
  const resolved = path.resolve(jobDir, cleaned);
  if (resolved !== jobDir && !resolved.startsWith(jobDir + path.sep)) {
    throw new Error(`Path escapes sandbox directory: ${relPath}`);
  }
  return resolved;
}

function writeValidatedFiles(jobDir: string, files: ExecSourceFile[]): string[] {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_SOURCE_FILES) {
    throw new Error(`File count must be between 1 and ${MAX_SOURCE_FILES}`);
  }
  let totalBytes = 0;
  const writtenPaths: string[] = [];
  for (const f of files) {
    if (typeof f.path !== 'string' || typeof f.content !== 'string') {
      throw new Error('Invalid source file payload');
    }
    totalBytes += Buffer.byteLength(f.content, 'utf-8');
    if (totalBytes > MAX_TOTAL_SOURCE_BYTES) {
      throw new Error('Total source size exceeds 512KB limit');
    }
    const target = resolveSafeJobPath(jobDir, f.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.content, 'utf-8');
    writtenPaths.push(target);
  }
  return writtenPaths;
}

export function parseGccDiagnostics(stderr: string, jobDir: string): ExecDiagnostic[] {
  const diags: ExecDiagnostic[] = [];
  const normDir = jobDir.endsWith(path.sep) ? jobDir : jobDir + path.sep;
  const lines = stderr.split(/\r?\n/);
  const diagRe = /^(.+?):(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$/;
  for (const line of lines) {
    const m = diagRe.exec(line);
    if (!m) continue;
    let file = m[1];
    if (file.startsWith(normDir)) {
      file = file.slice(normDir.length);
    } else {
      file = path.basename(file);
    }
    const rawSev = m[4];
    const severity: ExecDiagnostic['severity'] =
      rawSev === 'warning' ? 'warning' : rawSev === 'note' ? 'note' : 'error';
    diags.push({
      file,
      line: Math.max(1, Number(m[2])),
      column: Math.max(1, Number(m[3])),
      severity,
      message: m[5].trim(),
    });
  }
  return diags;
}

export function parseSanitizerFindings(stderr: string, jobDir: string): SanitizerFinding[] {
  const findings: SanitizerFinding[] = [];
  if (!stderr) return findings;
  const cleanStderr = stderr.replaceAll(jobDir + path.sep, '');

  const asanMatch = /==\d+==ERROR:\s*AddressSanitizer:\s*([^\n]+)/.exec(cleanStderr);
  if (asanMatch) {
    const locMatch = /#0\s+0x[0-9a-f]+\s+in\s+.+?\s+([^\s:]+):(\d+)/.exec(cleanStderr);
    findings.push({
      kind: 'asan',
      summary: `AddressSanitizer: ${asanMatch[1].trim()}`,
      file: locMatch ? path.basename(locMatch[1]) : undefined,
      line: locMatch ? Number(locMatch[2]) : undefined,
      rawExcerpt: cleanStderr.slice(0, 1400),
    });
  }

  const ubsanRe = /([^:\s]+):(\d+):\d+:\s*runtime error:\s*([^\n]+)/g;
  let ubm: RegExpExecArray | null;
  while ((ubm = ubsanRe.exec(cleanStderr)) !== null && findings.length < 8) {
    findings.push({
      kind: 'ubsan',
      summary: `UndefinedBehavior: ${ubm[3].trim()}`,
      file: path.basename(ubm[1]),
      line: Number(ubm[2]),
      rawExcerpt: ubm[0],
    });
  }

  return findings;
}

interface SpawnOutcome {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  durationMs: number;
  memoryKb: number;
  timedOut: boolean;
  memoryExceeded: boolean;
  outputExceeded: boolean;
  cancelled: boolean;
}

function readLinuxProcessMemoryKb(pid: number | undefined): number {
  if (!pid || process.platform !== 'linux') return 0;
  try {
    const statusText = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
    const hwm = /VmHWM:\s*(\d+)\s*kB/i.exec(statusText);
    if (hwm) return Number(hwm[1]) || 0;
    const rss = /VmRSS:\s*(\d+)\s*kB/i.exec(statusText);
    if (rss) return Number(rss[1]) || 0;
  } catch {
    // Process already exited
  }
  return 0;
}

function runSpawnedProcess(
  cmd: string,
  args: string[],
  options: {
    cwd: string;
    stdin?: string;
    timeoutMs: number;
    memoryLimitKb?: number;
    outputLimitBytes: number;
    jobId?: string;
  }
): Promise<SpawnOutcome> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const jobEntry = options.jobId ? activeJobRegistry.get(options.jobId) : undefined;
    if (jobEntry?.cancelled) {
      resolve({
        stdout: '',
        stderr: 'Job cancelled',
        exitCode: null,
        signal: 'SIGKILL',
        durationMs: 0,
        memoryKb: 0,
        timedOut: false,
        memoryExceeded: false,
        outputExceeded: false,
        cancelled: true,
      });
      return;
    }

    const child = spawn(cmd, args, {
      cwd: options.cwd,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        LANG: 'C.UTF-8',
      },
    });

    if (jobEntry) {
      jobEntry.procs.add(child);
    }

    let stdoutBytes = 0;
    let stderrBytes = 0;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let timedOut = false;
    let memoryExceeded = false;
    let outputExceeded = false;
    let settled = false;
    let peakMemoryKb = readLinuxProcessMemoryKb(child.pid);

    const memSampler =
      process.platform === 'linux'
        ? setInterval(() => {
            const mem = readLinuxProcessMemoryKb(child.pid);
            if (mem > peakMemoryKb) peakMemoryKb = mem;
            if (options.memoryLimitKb && options.memoryLimitKb > 0 && mem > options.memoryLimitKb) {
              memoryExceeded = true;
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
            }
          }, 15)
        : null;

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, options.timeoutMs);

    const cleanupTimers = () => {
      clearTimeout(timer);
      if (memSampler) clearInterval(memSampler);
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      if (outputExceeded) return;
      stdoutBytes += chunk.length;
      if (stdoutBytes > options.outputLimitBytes) {
        outputExceeded = true;
        outChunks.push(chunk.subarray(0, Math.max(0, options.outputLimitBytes - (stdoutBytes - chunk.length))));
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        return;
      }
      outChunks.push(chunk);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderrBytes > options.outputLimitBytes) return;
      stderrBytes += chunk.length;
      errChunks.push(chunk.subarray(0, Math.min(chunk.length, options.outputLimitBytes)));
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanupTimers();
      if (jobEntry) jobEntry.procs.delete(child);
      resolve({
        stdout: Buffer.concat(outChunks).toString('utf-8'),
        stderr: err.message,
        exitCode: 1,
        signal: null,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
        memoryKb: peakMemoryKb,
        timedOut: false,
        memoryExceeded: false,
        outputExceeded: false,
        cancelled: Boolean(jobEntry?.cancelled),
      });
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      const finalMem = readLinuxProcessMemoryKb(child.pid);
      if (finalMem > peakMemoryKb) peakMemoryKb = finalMem;
      cleanupTimers();
      if (jobEntry) jobEntry.procs.delete(child);
      resolve({
        stdout: Buffer.concat(outChunks).toString('utf-8'),
        stderr: Buffer.concat(errChunks).toString('utf-8'),
        exitCode: code,
        signal: signal || null,
        durationMs: Math.max(0, Math.round(performance.now() - t0)),
        memoryKb: peakMemoryKb,
        timedOut,
        memoryExceeded,
        outputExceeded,
        cancelled: Boolean(jobEntry?.cancelled),
      });
    });

    if (child.stdin) {
      child.stdin.on('error', () => {
        // Process exited before consuming full stdin
      });
      if (options.stdin) {
        child.stdin.write(options.stdin);
      }
      child.stdin.end();
    }
  });
}

export function compareExecutionOutputs(
  expectedRaw: string,
  actualRaw: string,
  mode: 'line' | 'char' | 'token' | 'float' = 'token',
  epsilon = 1e-6
): boolean {
  const norm = (s: string) => s.replace(/\r\n/g, '\n');
  const expected = norm(expectedRaw);
  const actual = norm(actualRaw);

  if (mode === 'char') return expected === actual;
  if (mode === 'line') {
    const eLines = expected.replace(/\n+$/, '').split('\n').map((l) => l.trimEnd());
    const aLines = actual.replace(/\n+$/, '').split('\n').map((l) => l.trimEnd());
    return eLines.length === aLines.length && eLines.every((v, i) => v === aLines[i]);
  }
  const eTok = expected.trim().split(/\s+/).filter(Boolean);
  const aTok = actual.trim().split(/\s+/).filter(Boolean);
  if (eTok.length !== aTok.length) return false;
  return eTok.every((et, idx) => {
    const at = aTok[idx];
    if (et === at) return true;
    if (mode === 'float') {
      const en = Number(et);
      const an = Number(at);
      if (Number.isFinite(en) && Number.isFinite(an)) {
        const absErr = Math.abs(en - an);
        return absErr <= epsilon || absErr / Math.max(1, Math.abs(en)) <= epsilon;
      }
    }
    return false;
  });
}

function buildGccArgs(
  profile: ExecCompilerProfile,
  sourceAbsPaths: string[],
  outBinaryPath: string
): { compiler: string; args: string[]; preview: string } {
  const isC = profile.language === 'c11';
  const compiler = isC ? 'gcc' : 'g++';
  const stdFlag = CPP_STD_MAP[profile.language] || '-std=c++17';
  const optFlag = ALLOWED_OPTIMIZATIONS.has(profile.optimization || '') ? profile.optimization! : '-O2';

  const args: string[] = [stdFlag, optFlag];
  if (profile.warnings !== false) {
    args.push('-Wall', '-Wextra');
  }
  if (profile.debugInfo) {
    args.push('-g');
  }
  if (profile.sanitizer) {
    args.push('-fsanitize=address,undefined', '-fno-omit-frame-pointer');
    if (!profile.debugInfo) args.push('-g');
  }
  for (const def of (profile.defines || []).slice(0, 8)) {
    const trimmed = String(def || '').trim();
    if (trimmed && VALID_DEFINE_RE.test(trimmed)) {
      args.push(`-D${trimmed}`);
    }
  }
  const compileTargets = sourceAbsPaths.filter((p) => /\.(cpp|cc|cxx|c)$/i.test(p));
  args.push(...compileTargets, '-o', outBinaryPath);

  const preview = `${compiler} ${args
    .map((a) => (a === outBinaryPath ? 'main' : a.startsWith('/') ? path.basename(a) : a))
    .join(' ')}`;

  return { compiler, args, preview };
}

export async function executeNativeRun(params: {
  hosted: boolean;
  jobId?: string;
  files: ExecSourceFile[];
  profile: ExecCompilerProfile;
  compileOnly?: boolean;
  cases: ExecRunCaseInput[];
}): Promise<ExecRunResponse> {
  const caps = detectExecutionCapabilities(params.hosted);
  const isCppFamily = params.profile.language in CPP_STD_MAP;

  if (isCppFamily && !caps.nativeCppAvailable) {
    throw new Error(caps.reasonIfUnavailable || 'Native C/C++ compiler unavailable');
  }
  if (params.profile.language === 'python' && !caps.pythonAvailable) {
    throw new Error(caps.reasonIfUnavailable || 'Python 3 runtime unavailable');
  }
  if (params.profile.language === 'javascript' && !caps.nodeAvailable) {
    throw new Error(caps.reasonIfUnavailable || 'Node.js runtime unavailable');
  }
  if (activeJobRegistry.size >= MAX_CONCURRENT_JOBS) {
    throw new Error('Execution queue busy; please retry shortly.');
  }

  const jobId = params.jobId || `job-${crypto.randomBytes(6).toString('hex')}`;
  activeJobRegistry.set(jobId, { cancelled: false, procs: new Set() });
  const jobDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-run-'));

  try {
    const written = writeValidatedFiles(jobDir, params.files);
    const timeLimitMs = Math.min(Math.max(Number(params.profile.timeLimitMs) || 2000, 200), 5000);
    const outputLimitBytes = Math.min(
      Math.max((Number(params.profile.outputLimitKb) || 256) * 1024, 16 * 1024),
      DEFAULT_OUTPUT_LIMIT_BYTES
    );

    let execCmd = '';
    let execArgs: string[] = [];
    let compileRes: ExecRunResponse['compile'] = {
      ok: true,
      commandPreview: params.profile.language === 'python' ? 'python3 main.py' : 'node main.js',
      stderr: '',
      durationMs: 0,
      diagnostics: [],
    };
    let engine: ExecRunResponse['engine'] =
      params.profile.language === 'python' ? 'native-python' : 'native-node';

    if (isCppFamily) {
      engine = 'native-gcc';
      const outBin = path.join(jobDir, 'main_bin');
      const gccPlan = buildGccArgs(params.profile, written, outBin);
      const compOutcome = await runSpawnedProcess(gccPlan.compiler, gccPlan.args, {
        cwd: jobDir,
        timeoutMs: 12000,
        outputLimitBytes: 128 * 1024,
        jobId,
      });

      const diagnostics = parseGccDiagnostics(compOutcome.stderr, jobDir);
      compileRes = {
        ok: !compOutcome.cancelled && compOutcome.exitCode === 0,
        commandPreview: gccPlan.preview,
        stderr: compOutcome.stderr.replaceAll(jobDir + path.sep, ''),
        durationMs: compOutcome.durationMs,
        diagnostics,
      };

      if (!compileRes.ok || params.compileOnly) {
        return { jobId, engine, compile: compileRes, results: [] };
      }

      execCmd = outBin;
      execArgs = [];
    } else if (params.profile.language === 'python') {
      const entry = written.find((p) => p.endsWith('.py')) || written[0];
      execCmd = 'python3';
      execArgs = [entry];
    } else {
      const entry = written.find((p) => /\.(mjs|js)$/.test(p)) || written[0];
      execCmd = 'node';
      execArgs = [entry];
    }

    const ioPrefix =
      params.profile.ioFilePrefix && VALID_IO_PREFIX_RE.test(params.profile.ioFilePrefix)
        ? params.profile.ioFilePrefix
        : null;

    const memoryLimitKb =
      params.profile.memoryLimitMb && !params.profile.sanitizer
        ? Math.min(Math.max(Number(params.profile.memoryLimitMb) || 256, 32), 2048) * 1024
        : undefined;

    const results: ExecRunCaseResult[] = [];
    for (const c of params.cases.slice(0, 25)) {
      if (ioPrefix) {
        fs.writeFileSync(path.join(jobDir, `${ioPrefix}.in`), c.input || '', 'utf-8');
        const outPath = path.join(jobDir, `${ioPrefix}.out`);
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      }

      const outcome = await runSpawnedProcess(execCmd, execArgs, {
        cwd: jobDir,
        stdin: c.input || '',
        timeoutMs: timeLimitMs,
        memoryLimitKb,
        outputLimitBytes,
        jobId,
      });

      let actualStdout = outcome.stdout;
      if (ioPrefix && !actualStdout.trim()) {
        const outPath = path.join(jobDir, `${ioPrefix}.out`);
        if (fs.existsSync(outPath)) {
          actualStdout = fs.readFileSync(outPath, 'utf-8').slice(0, outputLimitBytes);
        }
      }

      const cleanErr = outcome.stderr.replaceAll(jobDir + path.sep, '');
      const sanitizerFindings = parseSanitizerFindings(outcome.stderr, jobDir);

      let status: ExecVerdictStatus = 'AC';
      if (outcome.cancelled) {
        status = 'Cancelled';
      } else if (outcome.memoryExceeded) {
        status = 'MLE';
      } else if (outcome.outputExceeded) {
        status = 'OLE';
      } else if (outcome.timedOut) {
        status = 'TLE';
      } else if (outcome.exitCode !== 0 || outcome.signal || sanitizerFindings.length > 0) {
        status = 'RE';
      } else if (typeof c.expectedOutput === 'string' && c.expectedOutput.trim().length > 0) {
        const matched = compareExecutionOutputs(
          c.expectedOutput,
          actualStdout,
          c.diffMode || 'token',
          c.epsilon ?? 1e-6
        );
        status = matched ? 'AC' : 'WA';
      }

      results.push({
        id: c.id,
        status,
        stdout: actualStdout,
        stderr: cleanErr,
        exitCode: outcome.exitCode,
        signal: outcome.signal,
        durationMs: outcome.durationMs,
        memoryKb: outcome.memoryKb,
        sanitizerFindings,
      });
    }

    return { jobId, engine, compile: compileRes, results };
  } finally {
    activeJobRegistry.delete(jobId);
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}

export async function executeNativeStressBatch(
  hosted: boolean,
  req: StressBatchRequest
): Promise<StressBatchResponse> {
  const caps = detectExecutionCapabilities(hosted);
  if (!caps.nativeCppAvailable) {
    throw new Error(caps.reasonIfUnavailable || 'Native C++ compiler unavailable for stress testing');
  }
  if (activeJobRegistry.size >= MAX_CONCURRENT_JOBS) {
    throw new Error('Execution queue busy; please retry shortly.');
  }

  const jobId = req.jobId || `stress-${crypto.randomBytes(6).toString('hex')}`;
  activeJobRegistry.set(jobId, { cancelled: false, procs: new Set() });
  const jobDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-stress-'));

  try {
    const compileRole = async (
      role: 'main' | 'brute' | 'gen' | 'checker',
      files: ExecSourceFile[]
    ): Promise<{ ok: boolean; binPath: string; stderr: string; diagnostics: ExecDiagnostic[] }> => {
      const subDir = path.join(jobDir, role);
      fs.mkdirSync(subDir, { recursive: true });
      const written = writeValidatedFiles(subDir, files);
      const binPath = path.join(subDir, `${role}_bin`);
      const profile: ExecCompilerProfile = {
        language: req.language || 'cpp17',
        optimization: role === 'main' ? req.optimization || '-O2' : '-O2',
        warnings: false,
      };
      const gccPlan = buildGccArgs(profile, written, binPath);
      const outcome = await runSpawnedProcess(gccPlan.compiler, gccPlan.args, {
        cwd: subDir,
        timeoutMs: 12000,
        outputLimitBytes: 128 * 1024,
        jobId,
      });
      return {
        ok: !outcome.cancelled && outcome.exitCode === 0,
        binPath,
        stderr: outcome.stderr.replaceAll(subDir + path.sep, ''),
        diagnostics: parseGccDiagnostics(outcome.stderr, subDir),
      };
    };

    const [mainComp, bruteComp, genComp] = await Promise.all([
      compileRole('main', req.mainFiles),
      compileRole('brute', req.bruteFiles),
      compileRole('gen', req.genFiles),
    ]);

    for (const [role, comp] of [
      ['gen', genComp],
      ['brute', bruteComp],
      ['main', mainComp],
    ] as const) {
      if (!comp.ok) {
        return {
          jobId,
          compileOk: false,
          compileError: { role, stderr: comp.stderr, diagnostics: comp.diagnostics },
          rounds: [],
        };
      }
    }

    let checkerBin: string | null = null;
    if (req.checkerFiles && req.checkerFiles.length > 0 && req.checkerFiles[0].content.trim()) {
      const chkComp = await compileRole('checker', req.checkerFiles);
      if (!chkComp.ok) {
        return {
          jobId,
          compileOk: false,
          compileError: { role: 'checker', stderr: chkComp.stderr, diagnostics: chkComp.diagnostics },
          rounds: [],
        };
      }
      checkerBin = chkComp.binPath;
    }

    const timeLimitMs = Math.min(Math.max(Number(req.timeLimitMs) || 1500, 200), 4000);
    const totalRounds = Math.min(Math.max(Number(req.rounds) || 10, 1), 50);
    const rounds: StressRoundOutcome[] = [];
    let haltedReason: StressBatchResponse['haltedReason'] = 'completed';

    for (let i = 0; i < totalRounds; i++) {
      const entry = activeJobRegistry.get(jobId);
      if (entry?.cancelled) {
        haltedReason = 'cancelled';
        break;
      }

      const roundNum = (req.startRound || 1) + i;
      const seed = (Number(req.baseSeed) || 2026) + i;

      const genOut = await runSpawnedProcess(genComp.binPath, [String(seed)], {
        cwd: path.join(jobDir, 'gen'),
        stdin: `${seed}\n`,
        timeoutMs: timeLimitMs,
        outputLimitBytes: DEFAULT_OUTPUT_LIMIT_BYTES,
        jobId,
      });

      if (genOut.cancelled) {
        haltedReason = 'cancelled';
        break;
      }
      if (genOut.timedOut || genOut.exitCode !== 0) {
        rounds.push({
          round: roundNum,
          seed,
          status: 'GEN_ERR',
          input: genOut.stdout,
          expectedOutput: '',
          actualOutput: '',
          mainTimeMs: 0,
          bruteTimeMs: 0,
          detail: genOut.stderr || `Generator exited ${genOut.exitCode}`,
        });
        if (req.stopOnFailure !== false) {
          haltedReason = 'failure_found';
          break;
        }
        continue;
      }

      const generatedInput = genOut.stdout;

      const [bruteOut, mainOut] = await Promise.all([
        runSpawnedProcess(bruteComp.binPath, [], {
          cwd: path.join(jobDir, 'brute'),
          stdin: generatedInput,
          timeoutMs: timeLimitMs,
          outputLimitBytes: DEFAULT_OUTPUT_LIMIT_BYTES,
          jobId,
        }),
        runSpawnedProcess(mainComp.binPath, [], {
          cwd: path.join(jobDir, 'main'),
          stdin: generatedInput,
          timeoutMs: timeLimitMs,
          outputLimitBytes: DEFAULT_OUTPUT_LIMIT_BYTES,
          jobId,
        }),
      ]);

      if (bruteOut.cancelled || mainOut.cancelled) {
        haltedReason = 'cancelled';
        break;
      }

      if (bruteOut.timedOut || bruteOut.exitCode !== 0) {
        rounds.push({
          round: roundNum,
          seed,
          status: 'BRUTE_ERR',
          input: generatedInput,
          expectedOutput: bruteOut.stdout,
          actualOutput: mainOut.stdout,
          mainTimeMs: mainOut.durationMs,
          bruteTimeMs: bruteOut.durationMs,
          detail: bruteOut.timedOut ? 'Reference program TLE' : bruteOut.stderr || `Exit ${bruteOut.exitCode}`,
        });
        if (req.stopOnFailure !== false) {
          haltedReason = 'failure_found';
          break;
        }
        continue;
      }

      let status: StressRoundOutcome['status'] = 'AC';
      let detail: string | undefined;

      if (mainOut.timedOut) {
        status = 'TLE';
        detail = `Exceeded ${timeLimitMs} ms`;
      } else if (mainOut.exitCode !== 0 || mainOut.signal) {
        status = 'RE';
        detail = mainOut.stderr || `Exited with code ${mainOut.exitCode}`;
      } else if (checkerBin) {
        const chkDir = path.join(jobDir, 'checker');
        fs.writeFileSync(path.join(chkDir, 'input.txt'), generatedInput, 'utf-8');
        fs.writeFileSync(path.join(chkDir, 'expected.txt'), bruteOut.stdout, 'utf-8');
        fs.writeFileSync(path.join(chkDir, 'actual.txt'), mainOut.stdout, 'utf-8');
        const chkOut = await runSpawnedProcess(
          checkerBin,
          ['input.txt', 'actual.txt', 'expected.txt'],
          {
            cwd: chkDir,
            stdin: `${generatedInput}\n---EXPECTED---\n${bruteOut.stdout}\n---ACTUAL---\n${mainOut.stdout}`,
            timeoutMs: 2000,
            outputLimitBytes: 64 * 1024,
            jobId,
          }
        );
        if (chkOut.exitCode !== 0) {
          status = 'WA';
          detail = chkOut.stderr || chkOut.stdout || 'Custom checker rejected output';
        }
      } else if (!compareExecutionOutputs(bruteOut.stdout, mainOut.stdout, req.diffMode || 'token')) {
        status = 'WA';
      }

      rounds.push({
        round: roundNum,
        seed,
        status,
        input: generatedInput,
        expectedOutput: bruteOut.stdout,
        actualOutput: mainOut.stdout,
        mainTimeMs: mainOut.durationMs,
        bruteTimeMs: bruteOut.durationMs,
        detail,
      });

      if (status !== 'AC' && req.stopOnFailure !== false) {
        haltedReason = 'failure_found';
        break;
      }
    }

    return { jobId, compileOk: true, rounds, haltedReason };
  } finally {
    activeJobRegistry.delete(jobId);
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}
