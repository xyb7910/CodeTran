import React from 'react';
import { Locale } from '../types/workspace';
import { StudioMode } from '../types/algorithmStudio';

export type LegalTab = 'terms' | 'license';

interface SiteFooterProps {
  locale: Locale;
  studioMode?: StudioMode;
  onOpenStudio?: (mode: StudioMode) => void;
  onOpenLegal: (tab: LegalTab) => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({
  locale,
  studioMode = 'code',
  onOpenStudio,
  onOpenLegal,
}) => {
  const zh = locale === 'zh-CN';

  return (
    <footer className="border-t border-slate-200 dark:border-white/10 bg-white/70 dark:bg-[#0B0E14]/90 px-6 py-3.5 text-xs text-slate-500 dark:text-slate-400">
      <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {zh ? '作者：Yanpb' : 'Author: Yanpb'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">© 2026 Yanpb CodeTransit</span>
          <span aria-hidden="true">·</span>
          <span>
            {zh
              ? '保留所有权利 · 基于 Carbon (MIT) 开源项目构建'
              : 'All rights reserved · Built on Carbon (MIT)'}
          </span>
        </div>

        <nav
          aria-label={zh ? '扩展工作台与协议' : 'Studios and legal'}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 shrink-0"
        >
          {onOpenStudio && (
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400">
              <span>{zh ? '扩展工作台:' : 'Labs:'}</span>
              <button
                type="button"
                onClick={() => onOpenStudio('algorithm')}
                className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioMode === 'algorithm' ? 'text-indigo-500 font-semibold' : ''
                }`}
              >
                Algorithm Studio
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenStudio('ide')}
                className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioMode === 'ide' ? 'text-emerald-500 font-semibold' : ''
                }`}
              >
                IDE Studio
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenStudio('debug')}
                className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioMode === 'debug' ? 'text-amber-500 font-semibold' : ''
                }`}
              >
                Debug Studio
              </button>
              <span aria-hidden="true" className="text-slate-300 dark:text-white/15">
                |
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            {zh ? '使用协议' : 'Terms of Use'}
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('license')}
            className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            {zh ? '版权与 MIT 许可' : 'Copyright & MIT License'}
          </button>
        </nav>
      </div>
    </footer>
  );
};
