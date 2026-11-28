import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  BookOpen,
  Code2,
  Eye,
  FlaskConical,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { CPP_TEMPLATE_LIBRARY } from '../../../constants/cppTemplates';
import { UserAIConfigStore } from '../../../types/aiConfig';
import {
  IdeDiagnostic,
  IdeProject,
  IdeRightTab,
  IdeRunResult,
  IdeTestCase,
} from '../../../types/ideDebug';
import { hasConfiguredAiKey } from '../../../utils/aiConfig';
import { IdeAiAssistResponse, requestIdeAiAssist } from '../../../utils/executionService';
import { renderSafeMarkdownWithMath } from '../../../utils/markdown';
import { IdeTestCasesPanel } from './IdeTestCasesPanel';

interface IdeRightPanelProps {
  zh: boolean;
  project: IdeProject;
  activeTab: IdeRightTab;
  aiStore: UserAIConfigStore;
  selectedEditorText: string;
  diagnostics: IdeDiagnostic[];
  lastRunResult: IdeRunResult | null;
  runningCases: boolean;
  debugLocals: Record<string, unknown>;
  onChangeTab: (tab: IdeRightTab) => void;
  onUpdateTestCases: (cases: IdeTestCase[]) => void;
  onRunSingleCase: (id: string) => void;
  onRunAllCases: () => void;
  onRunFailedCases: () => void;
  onSyncOutputsToCodeStudio: () => void;
  onInsertSnippet: (code: string, replaceAll?: boolean) => void;
  onOpenOjModal: () => void;
  onOpenApiKeyModal: () => void;
  onAddWatch: (expr: string) => void;
  onNotify: (msg: string) => void;
}

export const IdeRightPanel: React.FC<IdeRightPanelProps> = ({
  zh,
  project,
  activeTab,
  aiStore,
  selectedEditorText,
  diagnostics,
  lastRunResult,
  runningCases,
  debugLocals,
  onChangeTab,
  onUpdateTestCases,
  onRunSingleCase,
  onRunAllCases,
  onRunFailedCases,
  onSyncOutputsToCodeStudio,
  onInsertSnippet,
  onOpenOjModal,
  onOpenApiKeyModal,
  onAddWatch,
  onNotify,
}) => {
  const [tplSearch, setTplSearch] = useState('');
  const [tplCategory, setTplCategory] = useState('ALL');
  const [watchInput, setWatchInput] = useState('');

  // AI Assistant state
  const [aiTask, setAiTask] = useState<'explain' | 'diagnose' | 'refactor' | 'generate_brute' | 'generate_gen' | 'fix_diff'>('explain');
  const [aiLevel, setAiLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<IdeAiAssistResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const aiDisabledByContest = project.contestConfig.mode === 'oi' && project.contestConfig.disableAi;
  const hasKey = hasConfiguredAiKey(aiStore);

  const activeFile = project.files.find((f) => f.id === project.activeFileId) || project.files[0];

  const problemHtml = useMemo(() => {
    const raw = renderSafeMarkdownWithMath(project.problemMarkdown || '');
    return DOMPurify.sanitize(raw);
  }, [project.problemMarkdown]);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(CPP_TEMPLATE_LIBRARY.map((t) => t.category)))],
    []
  );

  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return CPP_TEMPLATE_LIBRARY.filter((t) => {
      if (tplCategory !== 'ALL' && t.category !== tplCategory) return false;
      if (!q) return true;
      return (
        t.titleZh.toLowerCase().includes(q) ||
        t.titleEn.toLowerCase().includes(q) ||
        t.trigger.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [tplSearch, tplCategory]);

  const handleRunAi = async () => {
    if (!hasKey) {
      onOpenApiKeyModal();
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestIdeAiAssist(aiStore, {
        task: aiTask,
        assistLevel: aiLevel,
        language: project.compilerProfile.language,
        code: activeFile?.content || '',
        selectedCode: selectedEditorText || undefined,
        problemStatement: project.problemMarkdown || undefined,
        diagnosticsText: diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`).join('\n') || undefined,
        stderrText: lastRunResult?.stderr || undefined,
        customPrompt: aiPrompt.trim() || undefined,
      });
      setAiResponse(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 请求失败');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#11151E]">
      {/* Tab Strip */}
      <div className="px-3 pt-2 border-b border-slate-200 dark:border-white/10 flex items-center gap-3 overflow-x-auto text-xs font-medium">
        <button
          type="button"
          onClick={() => onChangeTab('samples')}
          className={`pb-2 border-b-2 flex items-center gap-1 whitespace-nowrap cursor-pointer ${
            activeTab === 'samples'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>{zh ? '样例测试' : 'Samples'}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('problem')}
          className={`pb-2 border-b-2 flex items-center gap-1 whitespace-nowrap cursor-pointer ${
            activeTab === 'problem'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>{zh ? '题面' : 'Problem'}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('templates')}
          className={`pb-2 border-b-2 flex items-center gap-1 whitespace-nowrap cursor-pointer ${
            activeTab === 'templates'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{zh ? '算法模板' : 'Templates'}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('watch')}
          className={`pb-2 border-b-2 flex items-center gap-1 whitespace-nowrap cursor-pointer ${
            activeTab === 'watch'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{zh ? '变量' : 'Watch'}</span>
        </button>

        {!aiDisabledByContest && (
          <button
            type="button"
            onClick={() => onChangeTab('ai')}
            className={`pb-2 border-b-2 flex items-center gap-1 whitespace-nowrap cursor-pointer ${
              activeTab === 'ai'
                ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{zh ? 'AI 助手' : 'AI Assist'}</span>
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col">
        {activeTab === 'samples' && (
          <IdeTestCasesPanel
            zh={zh}
            testCases={project.testCases}
            running={runningCases}
            onChangeTestCases={onUpdateTestCases}
            onRunSingleCase={onRunSingleCase}
            onRunAllCases={onRunAllCases}
            onRunFailedCases={onRunFailedCases}
            onSyncOutputsToCodeStudio={onSyncOutputsToCodeStudio}
          />
        )}

        {activeTab === 'problem' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {zh ? '题目描述 (Markdown + KaTeX)' : 'Problem Statement'}
              </span>
              <button
                type="button"
                onClick={onOpenOjModal}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>{zh ? '导入 OJ 题面' : 'Import OJ'}</span>
              </button>
            </div>
            {project.problemMarkdown.trim() ? (
              <div
                className="prose-oi text-slate-700 dark:text-slate-200"
                dangerouslySetInnerHTML={{ __html: problemHtml }}
              />
            ) : (
              <div className="p-6 text-center rounded-lg border border-dashed border-slate-200 dark:border-white/10 text-slate-500">
                {zh
                  ? '暂无题面内容，点击右上角「导入 OJ 题面」可粘贴洛谷/Codeforces/AtCoder 文本自动解析题目与样例。'
                  : 'No problem statement yet. Click Import OJ to parse statements and samples.'}
              </div>
            )}
          </div>
        )}

        {activeTab === 'templates' && (
          <div className="space-y-3 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder={zh ? '搜索模板或缩写 (如 cp_dsu, dijkstra)...' : 'Search template or trigger...'}
                className="w-full h-8 pl-8 pr-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 text-xs"
              />
            </div>

            <select
              value={tplCategory}
              onChange={(e) => setTplCategory(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? (zh ? '全部分类' : 'All Categories') : c}
                </option>
              ))}
            </select>

            <div className="space-y-2">
              {filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {zh ? tpl.titleZh : tpl.titleEn}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{tpl.trigger}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{tpl.summaryZh}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onInsertSnippet(tpl.code, false);
                        onNotify(zh ? `已插入「${tpl.titleZh}」` : `Inserted ${tpl.titleEn}`);
                      }}
                      className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium cursor-pointer"
                    >
                      {zh ? '插入代码' : 'Insert'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onInsertSnippet(tpl.code, true);
                        onNotify(zh ? `已替换为「${tpl.titleZh}」` : `Replaced with ${tpl.titleEn}`);
                      }}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] cursor-pointer"
                    >
                      {zh ? '覆盖当前文件' : 'Replace File'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'watch' && (
          <div className="space-y-3 text-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (watchInput.trim()) {
                  onAddWatch(watchInput.trim());
                  setWatchInput('');
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={watchInput}
                onChange={(e) => setWatchInput(e.target.value)}
                placeholder={zh ? '添加监视变量名...' : 'Add watch expression...'}
                className="flex-1 h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-xs"
              />
              <button
                type="submit"
                className="h-8 px-2.5 rounded-lg bg-slate-800 dark:bg-white/10 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg">
              {Object.keys(debugLocals).length === 0 ? (
                <div className="p-4 text-center text-slate-500">
                  {zh
                    ? '在 Debug Studio 启动单步调试后，此面板将实时显示局部变量快照。'
                    : 'Run a debug trace in Debug Studio to see live variable values here.'}
                </div>
              ) : (
                Object.entries(debugLocals).map(([k, v]) => (
                  <div key={k} className="px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">{k}</span>
                    <span className="truncate max-w-[180px]">{JSON.stringify(v)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'ai' && !aiDisabledByContest && (
          <div className="space-y-3 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {zh ? '分级 AI 编程辅助' : 'Graded AI Coding Assistant'}
                </span>
                {!hasKey && (
                  <button
                    type="button"
                    onClick={onOpenApiKeyModal}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    {zh ? '配置 API Key' : 'Set API Key'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={aiTask}
                  onChange={(e) => setAiTask(e.target.value as typeof aiTask)}
                  className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs"
                >
                  <option value="explain">{zh ? '代码与算法解释' : 'Explain Code'}</option>
                  <option value="diagnose">{zh ? '诊断报错 / Bug' : 'Diagnose Error'}</option>
                  <option value="fix_diff">{zh ? '生成修复方案 Diff' : 'Fix Suggestion'}</option>
                  <option value="generate_brute">{zh ? '生成暴力参考解' : 'Generate Brute'}</option>
                  <option value="generate_gen">{zh ? '生成随机数据器' : 'Generate gen.cpp'}</option>
                  <option value="refactor">{zh ? '重构与边界检查' : 'Refactor & Edge Cases'}</option>
                </select>

                <select
                  value={aiLevel}
                  onChange={(e) => setAiLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  className="h-8 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29] text-xs"
                >
                  <option value={1}>{zh ? 'L1 思考方向' : 'L1 Direction'}</option>
                  <option value={2}>{zh ? 'L2 算法提示' : 'L2 Algorithm Hint'}</option>
                  <option value={3}>{zh ? 'L3 状态设计' : 'L3 State Design'}</option>
                  <option value={4}>{zh ? 'L4 实现提示' : 'L4 Snippet Hint'}</option>
                  <option value={5}>{zh ? 'L5 完整代码解析' : 'L5 Full Code'}</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  selectedEditorText
                    ? zh
                      ? '已附带当前选中的代码片段，可补充提问...'
                      : 'Selected snippet attached. Optional question...'
                    : zh
                      ? '可选补充问题，例如：为什么样本数据会 WA？'
                      : 'Optional note...'
                }
                className="w-full p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 text-xs resize-none"
              />

              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleRunAi()}
                className="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{zh ? '分析当前代码上下文' : 'Analyze Code Context'}</span>
              </button>
            </div>

            {aiError && (
              <div className="p-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300">
                {aiError}
              </div>
            )}

            {aiResponse && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/10 space-y-2.5">
                <div className="font-semibold text-slate-900 dark:text-white">{aiResponse.summary}</div>
                <div className="text-[11px] font-mono text-slate-500">
                  {aiResponse.algorithm} · {aiResponse.complexity}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
                  {aiResponse.analysisMarkdown}
                </div>
                {aiResponse.edgeCases?.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {aiResponse.edgeCases.map((ec, i) => (
                      <li key={i}>{ec}</li>
                    ))}
                  </ul>
                )}
                {aiResponse.suggestedCode && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      {zh ? '建议代码预览（应用前请运行评测验证）' : 'Suggested Code Preview'}
                    </div>
                    <pre className="p-2 rounded bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 font-mono text-[11px] max-h-40 overflow-auto">
                      {aiResponse.suggestedCode}
                    </pre>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onInsertSnippet(aiResponse.suggestedCode!, true);
                          onNotify(zh ? '已应用建议代码，请重新运行评测' : 'Applied suggestion; re-run to verify');
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                      >
                        {zh ? '应用到当前文件' : 'Apply to File'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiResponse((prev) => (prev ? { ...prev, suggestedCode: null } : null))}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/15 cursor-pointer"
                      >
                        {zh ? '忽略' : 'Dismiss'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
