import { IdeProject } from '../types/ideDebug';
import { codeTransitExecutionProvider, probeExecutionCapabilities } from './executionService';
import { runCodeInSandbox } from './codeSandbox';
import { compareSampleOutputs } from './sampleDiff';

/**
 * Delta Debugging (ddmin) style counterexample reducer.
 * Only accepts smaller inputs that genuinely continue to fail verification.
 */
export async function shrinkCounterexample(params: {
  project: IdeProject;
  initialInput: string;
  bruteCode?: string;
  onProgress?: (candidateInput: string, attempt: number) => void;
}): Promise<{
  reducedInput: string;
  expectedOutput: string;
  actualOutput: string;
  attempts: number;
  reduced: boolean;
}> {
  const mainFile =
    params.project.files.find((f) => f.kind === 'file' && f.role === 'main') ||
    params.project.files.find((f) => f.id === params.project.activeFileId);

  if (!mainFile) {
    return {
      reducedInput: params.initialInput,
      expectedOutput: '',
      actualOutput: '',
      attempts: 0,
      reduced: false,
    };
  }

  const caps = await probeExecutionCapabilities();
  const lang = params.project.compilerProfile.language;
  const bruteSource = params.bruteCode?.trim() || '';

  const testCandidate = async (
    candidateInput: string
  ): Promise<{ fails: boolean; expected: string; actual: string }> => {
    if (!candidateInput.trim()) return { fails: false, expected: '', actual: '' };

    if (bruteSource) {
      if (caps.nativeCppAvailable && lang !== 'python' && lang !== 'javascript' && lang !== 'typescript') {
        const [bruteRes, mainRes] = await Promise.all([
          fetch('/api/exec/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              files: [{ path: 'brute.cpp', content: bruteSource }],
              profile: { language: lang, optimization: '-O2', timeLimitMs: 1200 },
              cases: [{ id: 's', input: candidateInput }],
            }),
          }).then((r) => (r.ok ? r.json() : null)),
          fetch('/api/exec/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              files: [{ path: mainFile.path, content: mainFile.content }],
              profile: { language: lang, optimization: '-O2', timeLimitMs: 1200 },
              cases: [{ id: 's', input: candidateInput }],
            }),
          }).then((r) => (r.ok ? r.json() : null)),
        ]);

        const bCase = bruteRes?.results?.[0];
        const mCase = mainRes?.results?.[0];
        if (!bCase || !mCase || !bruteRes?.compile?.ok || !mainRes?.compile?.ok) {
          return { fails: false, expected: '', actual: '' };
        }
        if (bCase.status !== 'AC') return { fails: false, expected: '', actual: '' };
        const mismatch =
          mCase.status !== 'AC' ||
          !compareSampleOutputs(bCase.stdout, mCase.stdout, 'token').matched;
        return { fails: mismatch, expected: bCase.stdout, actual: mCase.stdout };
      }

      const [bSand, mSand] = await Promise.all([
        runCodeInSandbox(bruteSource, lang, candidateInput, 1500),
        runCodeInSandbox(mainFile.content, lang, candidateInput, 1500),
      ]);
      if (!bSand.ok) return { fails: false, expected: '', actual: '' };
      const mismatch =
        !mSand.ok || !compareSampleOutputs(bSand.stdout, mSand.stdout, 'token').matched;
      return { fails: mismatch, expected: bSand.stdout, actual: mSand.stdout };
    }

    // Without brute.cpp, shrink only if main continues to crash/timeout
    const res = await codeTransitExecutionProvider.compileAndRun({
      project: params.project,
      cases: [{ id: 'shrink', input: candidateInput }],
    });
    return {
      fails: !res.ok || res.status === 'RE' || res.status === 'TLE',
      expected: '',
      actual: res.stdout,
    };
  };

  let bestInput = params.initialInput;
  let bestExpected = '';
  let bestActual = '';
  let attempts = 0;

  const initialVerdict = await testCandidate(bestInput);
  attempts++;
  if (!initialVerdict.fails) {
    return {
      reducedInput: bestInput,
      expectedOutput: '',
      actualOutput: '',
      attempts,
      reduced: false,
    };
  }
  bestExpected = initialVerdict.expected;
  bestActual = initialVerdict.actual;

  // Phase 1: Line-level ddmin reduction (drop 2nd half, or drop individual lines > line 1)
  let lines = bestInput.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length > 2) {
    // Also handle common "header + item lines" (like knapsack / edges) where header count must adjust
    const firstHeaderTokens = lines[0].trim().split(/\s+/);
    const maybeCountIdx = firstHeaderTokens.length === 2 ? 1 : 0;
    const maybeCount = Number(firstHeaderTokens[maybeCountIdx]);
    const isCountHeader =
      Number.isInteger(maybeCount) && maybeCount === lines.length - 1 && maybeCount > 1;

    let step = Math.max(1, Math.floor((lines.length - 1) / 2));
    while (step >= 1 && attempts < 24 && lines.length > 2) {
      let improved = false;
      for (let idx = lines.length - 1; idx >= 1 && attempts < 24; idx -= step) {
        const start = Math.max(1, idx - step + 1);
        const candidateLines = [...lines.slice(0, start), ...lines.slice(idx + 1)];
        if (candidateLines.length < 2) continue;
        if (isCountHeader) {
          const hdr = [...firstHeaderTokens];
          hdr[maybeCountIdx] = String(candidateLines.length - 1);
          candidateLines[0] = hdr.join(' ');
        }
        const candStr = candidateLines.join('\n');
        attempts++;
        params.onProgress?.(candStr, attempts);
        const v = await testCandidate(candStr);
        if (v.fails) {
          lines = candidateLines;
          bestInput = candStr;
          bestExpected = v.expected;
          bestActual = v.actual;
          improved = true;
          break;
        }
      }
      if (!improved) {
        step = step === 1 ? 0 : Math.floor(step / 2);
      }
    }
  }

  // Phase 2: Try halving large numeric tokens inside lines (keeps positive bounds >= 1)
  const tokenLines = bestInput.split('\n').map((l) => l.trim().split(/\s+/));
  for (let r = 0; r < tokenLines.length && attempts < 32; r++) {
    for (let c = 0; c < tokenLines[r].length && attempts < 32; c++) {
      const n = Number(tokenLines[r][c]);
      if (!Number.isInteger(n) || Math.abs(n) <= 4) continue;
      const halved = Math.sign(n) * Math.max(1, Math.floor(Math.abs(n) / 2));
      const copy = tokenLines.map((row) => [...row]);
      copy[r][c] = String(halved);
      const candStr = copy.map((row) => row.join(' ')).join('\n');
      attempts++;
      params.onProgress?.(candStr, attempts);
      const v = await testCandidate(candStr);
      if (v.fails) {
        tokenLines[r][c] = String(halved);
        bestInput = candStr;
        bestExpected = v.expected;
        bestActual = v.actual;
      }
    }
  }

  return {
    reducedInput: bestInput,
    expectedOutput: bestExpected,
    actualOutput: bestActual,
    attempts,
    reduced: bestInput.length < params.initialInput.length,
  };
}
