import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bug,
  ChevronDown,
  Code2,
  Download,
  FileJson,
  FolderArchive,
  GitBranch,
  ImageDown,
  KeyRound,
  Moon,
  Share2,
  Sun,
  TerminalSquare,
} from 'lucide-react';
import { Locale, UIThemeMode } from '../types/workspace';
import { StudioMode } from '../types/algorithmStudio';
import { getTranslations } from '../constants/i18n';
import { BrandLogo } from './BrandLogo';

interface HeaderBarProps {
  locale: Locale;
  themeMode: UIThemeMode;
  studioMode: StudioMode;
  showExtendedStudios?: boolean;
  isFlipping?: boolean;
  hasAiKey: boolean;
  keyCount?: number;
  ideAiDisabled?: boolean;
  onToggleThemeMode: () => void;
  onSwitchStudio: (mode: StudioMode) => void;
  onOpenApiKey: () => void;
  onOpenGuide: () => void;
  onOpenTransit: () => void;
  onOpenExport: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  locale,
  themeMode,
  studioMode,
  showExtendedStudios = false,
  isFlipping = false,
  hasAiKey,
  keyCount = 0,
  ideAiDisabled = false,
  onToggleThemeMode,
  onSwitchStudio,
  onOpenApiKey,
  onOpenGuide,
  onOpenTransit,
  onOpenExport,
}) => {
  const t = getTranslations(locale);
  const zh = locale === 'zh-CN';
  const [deckOpen, setDeckOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!deckOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(ev.target as Node)) {
        setDeckOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDeckOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deckOpen]);

  const studioMeta: Array<{
    mode: StudioMode;
    label: string;
    desc: string;
    accentClass: string;
    borderClass: string;
    icon: React.ReactNode;
  }> = [
    {
      mode: 'code',
      label: t.navCanvas,
      desc: zh ? '返回纯净 Code Studio 独立模式' : 'Return to isolated Code Studio',
      accentClass: 'text-blue-600 dark:text-blue-400',
      borderClass: 'border-blue-500/35 bg-blue-600/10 dark:bg-blue-500/15',
      icon: <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />,
    },
    {
      mode: 'algorithm',
      label: t.navAlgoStudio,
      desc: zh ? '算法可视化画布与时间轴单步推演' : 'Interactive algorithm canvas & timeline',
      accentClass: 'text-indigo-600 dark:text-indigo-400',
      borderClass: 'border-indigo-500/35 bg-indigo-600/10 dark:bg-indigo-500/15',
      icon: <GitBranch className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />,
    },
    {
      mode: 'ide',
      label: t.navIdeStudio,
      desc: zh ? '多文件竞赛编程、沙盒运行与样例评测' : 'Multi-file competitive IDE, sandbox run & sample judge',
      accentClass: 'text-emerald-600 dark:text-emerald-400',
      borderClass: 'border-emerald-500/35 bg-emerald-600/10 dark:bg-emerald-500/15',
      icon: <TerminalSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />,
    },
    {
      mode: 'debug',
      label: t.navDebugStudio,
      desc: zh ? '断点单步调试、数据结构可视化与对拍' : 'Breakpoints, step trace, DS visualizer & stress test',
      accentClass: 'text-amber-600 dark:text-amber-400',
      borderClass: 'border-amber-500/35 bg-amber-600/10 dark:bg-amber-500/15',
      icon: <Bug className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />,
    },
  ];

  const activeStudio = studioMeta.find((s) => s.mode === studioMode) || studioMeta[0];

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Icon + Wordmark */}
        <button
          type="button"
          onClick={() => onSwitchStudio('code')}
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md pr-1"
        >
          <BrandLogo className="w-7 h-7 shrink-0" />
          <span>{t.brand}</span>
        </button>

        {/* Zone 2: Only render multi-studio switcher when extended studios are active */}
        {showExtendedStudios || studioMode !== 'code' ? (
          <div ref={switcherRef} className="relative flex items-center justify-center gap-2">
            <button
              data-tour="studio-switcher"
              type="button"
              disabled={isFlipping}
              aria-expanded={deckOpen}
              aria-haspopup="menu"
              onClick={() => setDeckOpen((v) => !v)}
              title={
                zh
                  ? `当前：${activeStudio.label}，点击切换扩展工作台或返回 Code Studio`
                  : `Active: ${activeStudio.label}. Click to switch studios`
              }
              className="group studio-flip-btn-scene w-[196px] h-9 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
            >
              <span
                data-flipped={studioMode === 'algorithm' || studioMode === 'debug'}
                className="studio-flip-btn-card relative block w-full h-full"
              >
                {/* Front Face (Code Studio / IDE Studio) */}
                <span
                  aria-hidden={studioMode === 'algorithm' || studioMode === 'debug'}
                  className={`studio-flip-btn-face absolute inset-0 flex items-center justify-between gap-2 px-3 rounded-lg border text-xs font-semibold text-slate-900 dark:text-white transition-colors whitespace-nowrap ${
                    studioMode === 'ide'
                      ? 'border-emerald-500/35 bg-emerald-600/10 dark:bg-emerald-500/15'
                      : 'border-slate-200 dark:border-white/15 bg-slate-100/80 dark:bg-white/5 group-hover:border-blue-500/50'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {studioMode === 'ide' ? (
                      <TerminalSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {studioMode === 'ide' ? t.navIdeStudio : t.navCanvas}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
                      deckOpen ? 'rotate-180 text-blue-500' : ''
                    }`}
                  />
                </span>

                {/* Back Face (Algorithm Studio / Debug Studio) */}
                <span
                  aria-hidden={studioMode === 'code' || studioMode === 'ide'}
                  className={`studio-flip-btn-face studio-flip-btn-face-back absolute inset-0 flex items-center justify-between gap-2 px-3 rounded-lg border text-xs font-semibold text-slate-900 dark:text-white transition-colors whitespace-nowrap ${
                    studioMode === 'debug'
                      ? 'border-amber-500/35 bg-amber-600/10 dark:bg-amber-500/15'
                      : 'border-indigo-500/35 bg-indigo-600/10 dark:bg-indigo-500/15'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {studioMode === 'debug' ? (
                      <Bug className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : (
                      <GitBranch className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {studioMode === 'debug' ? t.navDebugStudio : t.navAlgoStudio}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${
                      deckOpen ? 'rotate-180 text-blue-500' : ''
                    }`}
                  />
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSwitchStudio('code')}
              className="hidden sm:inline-flex h-8 px-2.5 items-center rounded-lg border border-slate-300 dark:border-white/15 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {zh ? '返回 Code Studio' : 'Back to Code Studio'}
            </button>

            {deckOpen && (
              <div
                role="menu"
                aria-label={zh ? '切换工作室卡片' : 'Switch Studio Card'}
                className="absolute top-full mt-2 w-[310px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141923] shadow-2xl p-2 space-y-1 z-50"
              >
                <div className="px-2 py-1 text-[11px] font-medium text-slate-400 flex items-center justify-between">
                  <span>{zh ? '切换扩展工作台' : 'Switch Studio'}</span>
                  <span className="font-mono">Isolated</span>
                </div>
                {studioMeta.map((item) => {
                  const isCurrent = item.mode === studioMode;
                  return (
                    <button
                      key={item.mode}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isCurrent}
                      onClick={() => {
                        setDeckOpen(false);
                        onSwitchStudio(item.mode);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-start gap-2.5 cursor-pointer ${
                        isCurrent
                          ? `${item.borderClass} text-slate-900 dark:text-white`
                          : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="mt-0.5">{item.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{item.label}</span>
                          {isCurrent && (
                            <span className={`text-[10px] font-mono ${item.accentClass}`}>
                              {zh ? '当前' : 'Active'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="hidden md:flex items-center text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <span>{t.navCanvas}</span>
          </div>
        )}

        {/* Zone 3: Theme Toggle, Studio-Matched Actions & Primary Export CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleThemeMode}
            aria-label={
              zh
                ? themeMode === 'dark'
                  ? '切换为浅色主题'
                  : '切换为深色主题'
                : themeMode === 'dark'
                  ? 'Switch to Light Mode'
                  : 'Switch to Dark Mode'
            }
            title={
              zh
                ? themeMode === 'dark'
                  ? '整个网页：切换浅色模式'
                  : '整个网页：切换深色模式'
                : themeMode === 'dark'
                  ? 'Switch webpage to Light Mode'
                  : 'Switch webpage to Dark Mode'
            }
            className="p-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            {themeMode === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-600" />
            )}
          </button>

          {(studioMode === 'algorithm' || (studioMode === 'ide' && !ideAiDisabled)) && (
            <button
              data-tour="header-apikey-btn"
              type="button"
              onClick={onOpenApiKey}
              title={
                zh
                  ? hasAiKey
                    ? `已配置 ${keyCount} 个模型 API Key（点击管理或切换）`
                    : '配置多模型 API Key（用于当前工作台 AI 助手）'
                  : hasAiKey
                    ? `${keyCount} API Key(s) configured`
                    : 'Configure API Keys'
              }
              className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                hasAiKey
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{hasAiKey ? `API Key (${keyCount})` : 'API Key'}</span>
            </button>
          )}

          <button
            data-tour="header-guide-btn"
            type="button"
            onClick={onOpenGuide}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/15 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-blue-500" />
            <span>{t.guideBtn}</span>
          </button>

          <button
            data-tour="header-transit-btn"
            type="button"
            onClick={onOpenTransit}
            title={
              studioMode === 'algorithm'
                ? zh
                  ? '通过中转码分享当前算法演练场景'
                  : 'Share Algorithm Studio scene via Transit'
                : studioMode === 'ide' || studioMode === 'debug'
                  ? zh
                    ? '通过中转码分享当前源码文件'
                    : 'Share active source file via Transit'
                  : zh
                    ? '打开代码中转中心'
                    : 'Open CodeTransit Hub'
            }
            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/15 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>
              {studioMode === 'algorithm'
                ? zh
                  ? '场景中转'
                  : 'Scene Transit'
                : studioMode === 'ide' || studioMode === 'debug'
                  ? zh
                    ? '源码中转'
                    : 'Code Transit'
                  : t.navTransit}
            </span>
          </button>

          {(() => {
            const exportConfig =
              studioMode === 'algorithm'
                ? {
                    label: zh ? '导出场景' : 'Export Scene',
                    icon: <Download className="w-3.5 h-3.5" />,
                    cls: 'bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 focus-visible:ring-indigo-500',
                  }
                : studioMode === 'ide'
                  ? {
                      label: zh ? '导出工程' : 'Export ZIP',
                      icon: <FolderArchive className="w-3.5 h-3.5" />,
                      cls: 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 focus-visible:ring-emerald-500',
                    }
                  : studioMode === 'debug'
                    ? {
                        label: zh ? '导出调试报告' : 'Export Report',
                        icon: <FileJson className="w-3.5 h-3.5" />,
                        cls: 'bg-amber-600 hover:bg-amber-500 active:bg-amber-700 focus-visible:ring-amber-500',
                      }
                    : {
                        label: t.exportBtn,
                        icon: <ImageDown className="w-3.5 h-3.5" />,
                        cls: 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700 focus-visible:ring-blue-500',
                      };
            return (
              <button
                data-tour="header-export-btn"
                type="button"
                onClick={onOpenExport}
                className={`px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0E14] ${exportConfig.cls}`}
              >
                {exportConfig.icon}
                <span>{exportConfig.label}</span>
              </button>
            );
          })()}
        </div>
      </div>
    </header>
  );
};
