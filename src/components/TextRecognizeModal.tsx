import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Code2,
  FileText,
  FileUp,
  RotateCcw,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react';
import { BlockType, Locale } from '../types/workspace';
import { getTranslations } from '../constants/i18n';
import { CARBON_LANGUAGES } from '../constants/carbon';
import {
  RecognizedWorkspaceResult,
  recognizeStructuredText,
} from '../utils/textAutoRecognizer';

interface TextRecognizeModalProps {
  locale: Locale;
  initialText?: string;
  onApply: (
    result: RecognizedWorkspaceResult,
    selectedBlocks: BlockType[],
    autoAddMissingBlocks: boolean
  ) => void;
  onClose: () => void;
}

const DEMO_SNIPPETS = {
  luogu: `# P1001 A+B Problem
平台：洛谷 | 难度：入门

## 题目描述
输入两个整数 a, b，输出它们的和（|a|, |b| <= 10^9）。

## 输入格式
两个以空格分开的整数。

## 输出格式
一个整数，表示 a 与 b 的和。

## 样例
输入 #1
20 30
输出 #1
50

## 解题思路
直接读入两个整数并输出相加结果即可，注意题目保证结果在 int 范围内。
时间复杂度：O(1)
空间复杂度：O(1)

\`\`\`cpp
#include <iostream>
using namespace std;

int main() {
    long long a, b;
    cin >> a >> b;
    cout << a + b << '\\n';
    return 0;
}
\`\`\``,
  leetcode: `# LC 53 最大子数组和
难度：Medium · 动态规划

## 题目描述
给你一个整数数组 nums，请你找出一个具有最大和的连续子数组，返回其最大和。

示例 1：
输入：nums = [-2,1,-3,4,-1,2,1,-5,4]
输出：6

## 解题思路
使用动态规划维护以第 i 个元素结尾的最大连续子数组和。
状态转移方程：$$dp[i] = \\max(nums[i], dp[i-1] + nums[i])$$
时间复杂度：O(n)
空间复杂度：O(1)

## 易错点
- 答案初始化应为 nums[0]，不能初始化为 0（数组可能全为负数）。

\`\`\`python
def maxSubArray(nums: list[int]) -> int:
    cur = ans = nums[0]
    for x in nums[1:]:
        cur = max(x, cur + x)
        ans = max(ans, cur)
    return ans
\`\`\``,
  codeOnly: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    vector<int> a(n);
    for (int &x : a) cin >> x;
    sort(a.begin(), a.end());
    for (int i = 0; i < n; ++i) {
        cout << a[i] << (i + 1 == n ? '\\n' : ' ');
    }
    return 0;
}`,
};

export const TextRecognizeModal: React.FC<TextRecognizeModalProps> = ({
  locale,
  initialText = '',
  onApply,
  onClose,
}) => {
  const t = getTranslations(locale);
  const zh = locale === 'zh-CN';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawText, setRawText] = useState(initialText);
  const [autoAddMissing, setAutoAddMissing] = useState(true);
  const [clipboardErr, setClipboardErr] = useState<string | null>(null);

  const recognized = useMemo(() => recognizeStructuredText(rawText), [rawText]);
  const [selectedBlocks, setSelectedBlocks] = useState<BlockType[]>(
    () => recognized.recognizedBlocks
  );

  useEffect(() => {
    setSelectedBlocks(recognized.recognizedBlocks);
  }, [recognized.recognizedBlocks.join(',')]);

  const toggleBlock = (bt: BlockType) => {
    setSelectedBlocks((prev) =>
      prev.includes(bt) ? prev.filter((x) => x !== bt) : [...prev, bt]
    );
  };

  const handlePasteClipboard = async () => {
    setClipboardErr(null);
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setRawText(text);
      } else {
        setClipboardErr(zh ? '剪贴板为空，请先复制文本' : 'Clipboard is empty');
      }
    } catch {
      setClipboardErr(
        zh
          ? '浏览器未授予读取剪贴板权限，请直接在左侧输入框按 Ctrl+V 粘贴'
          : 'Clipboard access blocked; press Ctrl+V inside the box'
      );
    }
  };

  const handleFileUpload = async (file: File) => {
    const content = await file.text();
    setRawText(content);
  };

  const kindLabel = useMemo(() => {
    switch (recognized.detectedKind) {
      case 'full-article':
        return zh ? '完整题目与题解文档' : 'Full Problem & Solution';
      case 'problem-and-samples':
        return zh ? '题面与样例数据' : 'Problem & Samples';
      case 'code-only':
        return zh ? '纯源代码片段' : 'Source Code Snippet';
      case 'solution-note':
        return zh ? '解题思路与代码笔记' : 'Solution & Code Note';
      default:
        return zh ? '混合文本结构' : 'Mixed Structured Text';
    }
  }, [recognized.detectedKind, zh]);

  const detectedLangMeta = recognized.code
    ? CARBON_LANGUAGES.find((l) => l.id === recognized.code?.language)
    : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl h-[86vh] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11151E] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <ScanText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {zh ? 'Code Studio 文本自动识别' : 'Code Studio Auto Text Recognition'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {zh
                  ? '粘贴洛谷 / Codeforces / LeetCode / Markdown 题解或纯代码，自动识别语言、题面、样例、公式、复杂度与源码并拆入画布'
                  : 'Paste OJ problems, Markdown notes, or raw code to auto-detect language, statement, samples, formulas, complexity & code'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Left: Raw Input */}
          <div className="lg:col-span-6 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 p-4 flex flex-col gap-3 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePasteClipboard()}
                  className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>{zh ? '读取剪贴板' : 'Paste Clipboard'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{zh ? '导入文件' : 'Import File'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.cpp,.cc,.c,.py,.java,.js,.ts,.go,.rs,.sql,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFileUpload(f);
                    e.target.value = '';
                  }}
                />
                {rawText && (
                  <button
                    type="button"
                    onClick={() => setRawText('')}
                    className="px-2 py-1.5 rounded-md border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{zh ? '清空' : 'Clear'}</span>
                  </button>
                )}
              </div>

              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {rawText.length} {zh ? '字符' : 'chars'}
              </span>
            </div>

            {clipboardErr && (
              <div className="px-3 py-1.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
                {clipboardErr}
              </div>
            )}

            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                zh
                  ? '直接粘贴任意题目、题解笔记、Markdown 或源代码...\n\n支持自动识别：\n• 题号 / 平台 / 难度 / 算法标签\n• 题目描述 / 输入输出格式 / 数据范围\n• 多组输入输出样例\n• 源代码及编程语言自动判定 (C++/Python/Java/JS/TS/Go/Rust/SQL 等)\n• 数学公式、解题思路、时空复杂度与易错点'
                  : 'Paste any problem statement, Markdown solution, or raw code here...'
              }
              className="flex-1 min-h-0 w-full p-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] font-mono text-xs leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />

            {/* Quick Sample Tryouts */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span>{zh ? '示例测试：' : 'Quick try:'}</span>
              <button
                type="button"
                onClick={() => setRawText(DEMO_SNIPPETS.luogu)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {zh ? '洛谷题面+代码' : 'Luogu + Code'}
              </button>
              <button
                type="button"
                onClick={() => setRawText(DEMO_SNIPPETS.leetcode)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {zh ? 'LeetCode 题解' : 'LeetCode Note'}
              </button>
              <button
                type="button"
                onClick={() => setRawText(DEMO_SNIPPETS.codeOnly)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {zh ? '纯源码识别' : 'Raw Code'}
              </button>
            </div>
          </div>

          {/* Right: Recognition Preview */}
          <div className="lg:col-span-6 p-4 flex flex-col gap-3 min-h-0 overflow-y-auto bg-slate-50/60 dark:bg-[#0E121A]/60">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs">
                <Sparkles className="w-4 h-4 text-blue-500" />
                <span className="font-semibold">
                  {zh ? '实时结构化识别结果' : 'Live Recognition Result'}
                </span>
              </div>
              {rawText.trim() && (
                <span className="px-2 py-0.5 rounded bg-blue-600/15 text-blue-600 dark:text-blue-400 text-[11px] font-medium">
                  {kindLabel} · {recognized.recognizedBlocks.length}{' '}
                  {zh ? '个模块' : 'blocks'}
                </span>
              )}
            </div>

            {!rawText.trim() ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-400 text-xs space-y-2">
                <FileText className="w-10 h-10 opacity-35" />
                <p>
                  {zh
                    ? '在左侧粘贴或导入文本后，此处将即时展示识别出的各模块结构与语言类型。'
                    : 'Paste or import text on the left to inspect recognized modules and language detection.'}
                </p>
              </div>
            ) : recognized.recognizedBlocks.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-400 text-xs space-y-2">
                <FileText className="w-9 h-9 opacity-35" />
                <p>
                  {zh
                    ? '暂未匹配到明确的题目/代码结构，可尝试补充标题、代码块或标准题面关键词。'
                    : 'No clear structure matched yet. Try pasting code or standard problem sections.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {recognized.title && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('title')}
                          onChange={() => toggleBlock('title')}
                          className="accent-blue-600"
                        />
                        <span>{t.blocks.title}</span>
                      </span>
                      {recognized.title.platform && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[11px]">
                          {recognized.title.platform}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 truncate">
                      {[recognized.title.problemCode, recognized.title.problemTitle, recognized.title.difficulty]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {recognized.title.tags && recognized.title.tags.length > 0 && (
                      <p className="text-[11px] text-blue-500 pl-6">
                        {recognized.title.tags.join(' / ')}
                      </p>
                    )}
                  </label>
                )}

                {recognized.problem && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('problem')}
                          onChange={() => toggleBlock('problem')}
                          className="accent-blue-600"
                        />
                        <span>{t.blocks.problem}</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {[
                          recognized.problem.description ? (zh ? '题干' : 'Desc') : '',
                          recognized.problem.inputFormat ? (zh ? '输入格式' : 'In') : '',
                          recognized.problem.outputFormat ? (zh ? '输出格式' : 'Out') : '',
                          recognized.problem.constraints ? (zh ? '范围' : 'Limits') : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 line-clamp-2">
                      {recognized.problem.description || recognized.problem.inputFormat}
                    </p>
                  </label>
                )}

                {recognized.keypoints && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('keypoints')}
                          onChange={() => toggleBlock('keypoints')}
                          className="accent-blue-600"
                        />
                        <span>{t.blocks.keypoints}</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {recognized.keypoints.length} {zh ? '条' : 'items'}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 truncate">
                      {recognized.keypoints.map((k) => k.text).join('；')}
                    </p>
                  </label>
                )}

                {recognized.code && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('code')}
                          onChange={() => toggleBlock('code')}
                          className="accent-blue-600"
                        />
                        <Code2 className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t.blocks.code}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[11px] font-mono">
                        {detectedLangMeta?.label || recognized.code.language} · {recognized.code.confidence}%
                      </span>
                    </div>
                    <pre className="ml-6 p-2 rounded bg-slate-100 dark:bg-black/35 font-mono text-[11px] max-h-24 overflow-hidden text-slate-700 dark:text-slate-300">
                      {recognized.code.code.split('\n').slice(0, 6).join('\n')}
                    </pre>
                  </label>
                )}

                {recognized.samples && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('samples')}
                          onChange={() => toggleBlock('samples')}
                          className="accent-blue-600"
                        />
                        <span>{t.blocks.samples}</span>
                      </span>
                      <span className="text-[11px] text-blue-500 font-medium">
                        {recognized.samples.length} {zh ? '组样例' : 'cases'}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 font-mono text-[11px] truncate">
                      In: {recognized.samples[0].input.replace(/\n/g, ' ')} → Out:{' '}
                      {recognized.samples[0].expectedOutput.replace(/\n/g, ' ')}
                    </p>
                  </label>
                )}

                {recognized.formula && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={selectedBlocks.includes('formula')}
                          onChange={() => toggleBlock('formula')}
                          className="accent-blue-600"
                        />
                        <span>{t.blocks.formula}</span>
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 font-mono text-[11px] truncate">
                      {recognized.formula.latex}
                    </p>
                  </label>
                )}

                {recognized.solution && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={selectedBlocks.includes('solution')}
                        onChange={() => toggleBlock('solution')}
                        className="accent-blue-600"
                      />
                      <span>{t.blocks.solution}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 line-clamp-2">
                      {recognized.solution.markdown}
                    </p>
                  </label>
                )}

                {recognized.complexity && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={selectedBlocks.includes('complexity')}
                        onChange={() => toggleBlock('complexity')}
                        className="accent-blue-600"
                      />
                      <span>{t.blocks.complexity}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 font-mono text-[11px]">
                      Time: {recognized.complexity.timeComplexity || '-'} · Space:{' '}
                      {recognized.complexity.spaceComplexity || '-'}
                    </p>
                  </label>
                )}

                {recognized.teaching && (
                  <label className="block p-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141923] cursor-pointer space-y-1">
                    <div className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={selectedBlocks.includes('teaching')}
                        onChange={() => toggleBlock('teaching')}
                        className="accent-blue-600"
                      />
                      <span>{t.blocks.teaching}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 pl-6 line-clamp-2">
                      {recognized.teaching.pitfalls}
                    </p>
                  </label>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#11151E]">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAddMissing}
              onChange={(e) => setAutoAddMissing(e.target.checked)}
              className="accent-blue-600"
            />
            <span>
              {zh
                ? '自动在画布中添加/显示识别出的新模块'
                : 'Auto-add missing recognized blocks to canvas'}
            </span>
          </label>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              {zh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={selectedBlocks.length === 0}
              onClick={() => {
                onApply(recognized, selectedBlocks, autoAddMissing);
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {zh
                  ? `应用到 Code Studio (${selectedBlocks.length})`
                  : `Apply to Code Studio (${selectedBlocks.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
