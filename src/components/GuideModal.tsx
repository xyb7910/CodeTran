import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  SkipForward,
  X,
} from 'lucide-react';
import { Locale } from '../types/workspace';
import { StudioMode } from '../types/algorithmStudio';

interface GuideModalProps {
  locale: Locale;
  activeMode: StudioMode;
  showExtendedStudios?: boolean;
  hasAiKey?: boolean;
  onSwitchMode: (mode: StudioMode) => void;
  onOpenTransit: () => void;
  onSkip?: () => void;
  onClose: () => void;
}

interface TourStep {
  id: string;
  chapter: 'code' | 'algorithm' | 'global';
  chapterZh: string;
  chapterEn: string;
  targetMode?: StudioMode;
  selector: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  actionHintZh?: string;
  actionHintEn?: string;
  actionType?: 'open-transit';
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const TOUR_STORAGE_KEY = 'codetransit_interactive_tour_dismissed_v1';

export function hasDismissedTour(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTourDismissed(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore
  }
}

export const GuideModal: React.FC<GuideModalProps> = ({
  locale,
  activeMode,
  showExtendedStudios = false,
  hasAiKey = false,
  onSwitchMode,
  onOpenTransit,
  onSkip,
  onClose,
}) => {
  const zh = locale === 'zh-CN';

  const steps = useMemo<TourStep[]>(() => {
    const codeSteps: TourStep[] = [
      ...(showExtendedStudios
        ? [
            {
              id: 'switcher',
              chapter: 'code' as const,
              chapterZh: '工作区导航',
              chapterEn: 'Navigation',
              selector: '[data-tour="studio-switcher"]',
              titleZh: '扩展工作台切换',
              titleEn: 'Extended Studio Switcher',
              bodyZh:
                '当前已开启扩展工作台视图，可通过顶部切换器在 Code Studio、Algorithm Studio、IDE Studio 与 Debug Studio 之间切换。',
              bodyEn:
                'Extended studios are enabled. Use the top switcher to move between Code Studio, Algorithm Studio, IDE Studio, and Debug Studio.',
            },
          ]
        : []),
      {
        id: 'carbon-style',
        chapter: 'code',
        chapterZh: 'Code Studio',
        chapterEn: 'Code Studio',
        targetMode: 'code',
        selector: '[data-tour="carbon-style-controls"]',
        titleZh: '定制 Carbon 代码外观',
        titleEn: 'Carbon Style Controls',
        bodyZh:
          '在这里可以即时切换 16 种代码高亮主题、编程语言、渐变或透明背景、窗口边框样式，点击「样式参数」还能精调字体、字号、行距与阴影圆角。',
        bodyEn:
          'Adjust syntax themes, languages, gradients, window chrome, and typography controls with live preview.',
      },
      {
        id: 'add-block',
        chapter: 'code',
        chapterZh: 'Code Studio',
        chapterEn: 'Code Studio',
        targetMode: 'code',
        selector: '[data-tour="add-block-btn"]',
        titleZh: '按需添加并编排模块',
        titleEn: 'Modular Block Composer',
        bodyZh:
          '默认处于简洁的 Carbon Classic 视图。点击「添加模块」可随时追加标题、题目描述、6 色重点、多组输入输出样例、KaTeX 公式、解题思路与教学批注。',
        bodyEn:
          'Expand modular blocks including Problem Statements, 6-color Keypoints, Multi-Sample Diffs, KaTeX, and Solution Notes.',
      },
      {
        id: 'code-canvas',
        chapter: 'code',
        chapterZh: 'Code Studio',
        chapterEn: 'Code Studio',
        targetMode: 'code',
        selector: '[data-tour="code-canvas-area"]',
        titleZh: '交互式画布：划词重点与样例比对',
        titleEn: 'Interactive Highlights & Sample Diff',
        bodyZh:
          '拖动模块左侧手柄可自由排序；在题面中选中文字会弹出 6 色重点标记条；在样例区填写实际输出即可实时显示 PASS / FAIL 与逐行差异对比。',
        bodyEn:
          'Drag block handles to reorder, highlight problem text in 6 colors, and compare expected vs. actual sample outputs.',
      },
      {
        id: 'repo-snapshot',
        chapter: 'code',
        chapterZh: 'Code Studio',
        chapterEn: 'Code Studio',
        targetMode: 'code',
        selector: '[data-tour="repo-snapshot-group"]',
        titleZh: '画布模板、竞赛题库与快照',
        titleEn: 'Templates, Repository & Snapshots',
        bodyZh:
          '使用「画布模板」一键套用讲义排版，打开「算法题库」(Ctrl/Cmd+K) 载入竞赛经典模板，或随时保存当前快照与 JSON 备份。',
        bodyEn:
          'Apply layout presets, browse the algorithm repository (Ctrl/Cmd+K), or save snapshots and JSON backups.',
      },
    ];

    const algoSteps: TourStep[] = showExtendedStudios
      ? [
          {
            id: 'algo-templates',
            chapter: 'algorithm',
            chapterZh: 'Algorithm Studio',
            chapterEn: 'Algorithm Studio',
            targetMode: 'algorithm',
            selector: '[data-tour="algo-templates-panel"]',
            titleZh: '算法模板引擎与专业组件库',
            titleEn: 'Algorithm Templates & Component Library',
            bodyZh:
              '左侧包含 10 大类算法数据结构组件与 20 个 CSP-J/S/NOIP/ACM 模板。修改输入数据后点击生成，步骤轨迹将按真实逻辑重算。',
            bodyEn:
              'Browse 10 component families and 20 real-execution CSP/NOIP/ACM templates on the left panel.',
          },
          {
            id: 'algo-dock',
            chapter: 'algorithm',
            chapterZh: 'Algorithm Studio',
            chapterEn: 'Algorithm Studio',
            targetMode: 'algorithm',
            selector: '[data-tour="algo-tool-dock"]',
            titleZh: '专业画布工具栏 (V/H/R/O/A/L/T/P/M)',
            titleEn: 'Canvas Tool Dock',
            bodyZh:
              '使用左侧工具条或单键切换：选择(V)、抓手平移(H)、矩形/椭圆(R/O)、箭头与智能连线(A/L)、文本(T)、画笔与荧光重点(P/M)。按住 Space 可随时拖拽平移画布。',
            bodyEn:
              'Switch tools via single keys (V/H/R/O/A/L/T/P/M) to draw shapes, smart connectors, text, and ink highlights.',
          },
          {
            id: 'algo-canvas',
            chapter: 'algorithm',
            chapterZh: 'Algorithm Studio',
            chapterEn: 'Algorithm Studio',
            targetMode: 'algorithm',
            selector: '[data-tour="algo-canvas-stage"]',
            titleZh: '自由编辑、双击内部与光标缩放',
            titleEn: 'Freeform Canvas & Inner Editing',
            bodyZh:
              '支持框选、8 方向缩放、旋转、右键上下文菜单与智能连线；双击数组、矩阵、DP 表单元格或图节点可直接修改语义值，Ctrl/Cmd+滚轮以鼠标光标为中心无漂移缩放。',
            bodyEn:
              'Box-select, resize, rotate, right-click for actions, double-click cells/nodes for inner editing, and zoom around cursor.',
          },
          {
            id: 'algo-timeline',
            chapter: 'algorithm',
            chapterZh: 'Algorithm Studio',
            chapterEn: 'Algorithm Studio',
            targetMode: 'algorithm',
            selector: '[data-tour="algo-timeline-bar"]',
            titleZh: '时间轴推演与全屏课堂演示',
            titleEn: 'Execution Timeline & Presentation',
            bodyZh:
              '拖动底部时间轴或播放步骤，画布元素状态与右侧代码高亮行会精确同步回放；也可通过顶部的「规则设计器」与「DSL」编写自定义算法规则。',
            bodyEn:
              'Scrub or play step snapshots synced with linked code lines, or author custom rules with Builder and DSL.',
          },
          ...(hasAiKey
            ? [
                {
                  id: 'algo-ai',
                  chapter: 'algorithm' as const,
                  chapterZh: 'Algorithm Studio',
                  chapterEn: 'Algorithm Studio',
                  targetMode: 'algorithm' as const,
                  selector: '[data-tour="studio-ai-btn"]',
                  titleZh: 'AI 辅助创作抽屉',
                  titleEn: 'AI Copilot Drawer',
                  bodyZh:
                    '检测到您已配置前端模型 API Key。点击「AI 创作」可使用自然语言、C++ 源码或题解生成可审核设计方案与局部修改补丁。',
                  bodyEn:
                    'Your frontend API key is active. Open AI Studio to draft plans and patch scenes from natural language or C++.',
                },
              ]
            : []),
        ]
      : [];

    const globalSteps: TourStep[] = [
      {
        id: 'transit',
        chapter: 'global',
        chapterZh: '中转与导出',
        chapterEn: 'Transit & Export',
        selector: '[data-tour="header-transit-btn"]',
        titleZh: '离线直传分享与本地存档',
        titleEn: 'Direct Sharing & Local Vault',
        bodyZh:
          '点击「中转」可将作品编码为免存储直传链接与二维码，支持 AES-256 密码保护；同时内置浏览器本地存档库与全量 JSON 备份恢复。',
        bodyEn:
          'Generate self-contained direct share links and QR codes (with optional AES-256 encryption), or manage named local archives and JSON backups.',
        actionHintZh: '点击下方按钮可立即打开本地存档与直传窗口。',
        actionHintEn: 'Open Transit & Local Vault directly from here.',
        actionType: 'open-transit',
      },
      {
        id: 'export',
        chapter: 'global',
        chapterZh: '中转与导出',
        chapterEn: 'Transit & Export',
        selector: '[data-tour="header-export-btn"]',
        titleZh: '高清图片与讲义导出',
        titleEn: 'High-Res Export',
        bodyZh:
          '点击右上角「导出图片」：在 Code Studio 支持 1x–4x PNG/SVG/JPEG、自定义文件名、一键复制到剪贴板与 A4 分页讲义导出。祝创作顺利！',
        bodyEn:
          'Export 1x–4x PNG/SVG/JPEG, custom filenames, clipboard image copy, and A4 paginated sheets.',
      },
    ];
    return [...codeSteps, ...algoSteps, ...globalSteps];
  }, [hasAiKey, showExtendedStudios]);

  const initialStepIndex = useMemo(() => {
    if (activeMode === 'algorithm') {
      const idx = steps.findIndex((s) => s.targetMode === 'algorithm');
      return idx >= 0 ? idx : 0;
    }
    return 0;
  }, [activeMode, steps]);

  const [stepIndex, setStepIndex] = useState<number>(initialStepIndex);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  const safeIndex = Math.min(Math.max(stepIndex, 0), steps.length - 1);
  const currentStep = steps[safeIndex];

  // Switch Studio mode automatically when step requires a different workspace
  useEffect(() => {
    if (currentStep?.targetMode && currentStep.targetMode !== activeMode) {
      onSwitchMode(currentStep.targetMode);
    }
  }, [currentStep, activeMode, onSwitchMode]);

  const measureTarget = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    if (!currentStep) return;
    const el = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setTargetRect(null);
      return;
    }
    const pad = 6;
    setTargetRect({
      top: Math.max(4, rect.top - pad),
      left: Math.max(4, rect.left - pad),
      width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
      height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
    });
  }, [currentStep]);

  useLayoutEffect(() => {
    if (!currentStep) return;
    const scrollAndMeasure = () => {
      const el = document.querySelector(currentStep.selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      measureTarget();
    };
    scrollAndMeasure();
    const t1 = window.setTimeout(scrollAndMeasure, 80);
    const t2 = window.setTimeout(measureTarget, 260);
    const t3 = window.setTimeout(measureTarget, 460);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [currentStep, activeMode, measureTarget]);

  const handleSkip = useCallback(() => {
    markTourDismissed();
    if (onSkip) onSkip();
    onClose();
  }, [onClose, onSkip]);

  const handleFinish = useCallback(() => {
    markTourDismissed();
    onClose();
  }, [onClose]);

  const handleNext = useCallback(() => {
    if (safeIndex >= steps.length - 1) {
      handleFinish();
    } else {
      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
    }
  }, [safeIndex, steps.length, handleFinish]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSkip, handleNext, handlePrev]);

  // Compute floating tooltip card coordinates so it never overlaps the spotlight target or clips viewport
  const cardWidth = Math.min(396, viewport.w - 24);
  const estimatedCardHeight = 250;
  const gap = 14;

  const cardPos = useMemo(() => {
    if (!targetRect) {
      return {
        top: Math.max(16, (viewport.h - estimatedCardHeight) / 2),
        left: Math.max(12, (viewport.w - cardWidth) / 2),
      };
    }

    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const spaceRight = viewport.w - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;

    let top = targetRect.top + targetRect.height + gap;
    let left = targetRect.left;

    if (spaceBelow >= estimatedCardHeight + gap) {
      top = targetRect.top + targetRect.height + gap;
      left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    } else if (spaceAbove >= estimatedCardHeight + gap) {
      top = targetRect.top - estimatedCardHeight - gap;
      left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    } else if (spaceRight >= cardWidth + gap) {
      top = targetRect.top;
      left = targetRect.left + targetRect.width + gap;
    } else if (spaceLeft >= cardWidth + gap) {
      top = targetRect.top;
      left = targetRect.left - cardWidth - gap;
    } else {
      top = Math.max(16, viewport.h - estimatedCardHeight - 20);
      left = Math.max(12, (viewport.w - cardWidth) / 2);
    }

    return {
      top: Math.max(12, Math.min(top, viewport.h - estimatedCardHeight - 12)),
      left: Math.max(12, Math.min(left, viewport.w - cardWidth - 12)),
    };
  }, [targetRect, viewport, cardWidth]);

  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100);

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto" role="dialog" aria-modal="true">
      {/* 4-Panel Spotlight Backdrop so highlighted element stays sharp & unobstructed */}
      {targetRect ? (
        <>
          <div
            onClick={handleSkip}
            style={{ top: 0, left: 0, right: 0, height: `${targetRect.top}px` }}
            className="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-200"
          />
          <div
            onClick={handleSkip}
            style={{
              top: `${targetRect.top}px`,
              left: 0,
              width: `${targetRect.left}px`,
              height: `${targetRect.height}px`,
            }}
            className="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-200"
          />
          <div
            onClick={handleSkip}
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left + targetRect.width}px`,
              right: 0,
              height: `${targetRect.height}px`,
            }}
            className="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-200"
          />
          <div
            onClick={handleSkip}
            style={{
              top: `${targetRect.top + targetRect.height}px`,
              left: 0,
              right: 0,
              bottom: 0,
            }}
            className="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-200"
          />

          {/* Spotlight Highlight Frame */}
          <div
            style={{
              top: `${targetRect.top}px`,
              left: `${targetRect.left}px`,
              width: `${targetRect.width}px`,
              height: `${targetRect.height}px`,
            }}
            className="fixed rounded-lg ring-2 ring-blue-500 shadow-[0_0_0_4px_rgba(59,130,246,0.22)] pointer-events-none transition-all duration-200"
          />
        </>
      ) : (
        <div onClick={handleSkip} className="fixed inset-0 bg-slate-950/70 backdrop-blur-[1px]" />
      )}

      {/* Floating Dynamic Guidance Card */}
      <div
        style={{
          top: `${cardPos.top}px`,
          left: `${cardPos.left}px`,
          width: `${cardWidth}px`,
        }}
        className="fixed rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#121722] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden transition-all duration-200 text-xs"
      >
        {/* Top Progress Hairline */}
        <div className="h-1 w-full bg-slate-200 dark:bg-white/10">
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full bg-blue-600 transition-all duration-200"
          />
        </div>

        {/* Header Row */}
        <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Compass className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {zh ? currentStep.chapterZh : currentStep.chapterEn}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {safeIndex + 1} / {steps.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSkip}
              className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <SkipForward className="w-3 h-3" />
              <span>{zh ? '跳过指引' : 'Skip Guide'}</span>
            </button>
            <button
              type="button"
              onClick={handleSkip}
              aria-label={zh ? '关闭指引' : 'Close Guide'}
              className="p-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Step Content */}
        <div className="px-4 pb-3 space-y-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {zh ? currentStep.titleZh : currentStep.titleEn}
          </h3>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {zh ? currentStep.bodyZh : currentStep.bodyEn}
          </p>

          {(currentStep.actionHintZh || currentStep.actionType) && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-600 dark:text-blue-400">
              <span>{zh ? currentStep.actionHintZh : currentStep.actionHintEn}</span>
              {currentStep.actionType === 'open-transit' && (
                <button
                  type="button"
                  onClick={() => {
                    markTourDismissed();
                    onClose();
                    onOpenTransit();
                  }}
                  className="px-2.5 py-1 rounded border border-blue-500/40 hover:bg-blue-500/10 font-semibold whitespace-nowrap cursor-pointer"
                >
                  {zh ? '立即打开中转' : 'Open Transit'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Chapter Quick Jump + Navigation Controls */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex flex-col gap-2.5">
          {/* Interactive Step Dots */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {steps.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  title={zh ? st.titleZh : st.titleEn}
                  onClick={() => setStepIndex(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === safeIndex
                      ? 'w-5 bg-blue-600'
                      : idx < safeIndex
                        ? 'w-2 bg-blue-400/70 hover:bg-blue-500'
                        : 'w-2 bg-slate-300 dark:bg-white/20 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>

            {showExtendedStudios && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const idx = steps.findIndex((s) => s.chapter === 'code');
                    if (idx >= 0) setStepIndex(idx);
                  }}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentStep.chapter === 'code'
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Code
                </button>
                <span className="text-slate-300 dark:text-white/15">/</span>
                <button
                  type="button"
                  onClick={() => {
                    const idx = steps.findIndex((s) => s.chapter === 'algorithm');
                    if (idx >= 0) setStepIndex(idx);
                  }}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    currentStep.chapter === 'algorithm'
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Algorithm
                </button>
              </div>
            )}
          </div>

          {/* Prev / Next Buttons */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={handlePrev}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-40 font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{zh ? '上一步' : 'Back'}</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {safeIndex >= steps.length - 1 ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{zh ? '完成指引' : 'Finish'}</span>
                </>
              ) : (
                <>
                  <span>{zh ? '下一步' : 'Next'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
