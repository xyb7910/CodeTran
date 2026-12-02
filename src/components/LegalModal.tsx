import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Locale } from '../types/workspace';
import { LegalTab } from './SiteFooter';

interface LegalModalProps {
  locale: Locale;
  initialTab: LegalTab;
  onClose: () => void;
}

const MIT_LICENSE_TEXT = `MIT License

Copyright (c) 2017-present Carbon (Dawn Labs)
Copyright (c) 2026 Yanpb CodeTransit

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export const LegalModal: React.FC<LegalModalProps> = ({ locale, initialTab, onClose }) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);
  const zh = locale === 'zh-CN';

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#11151E] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h2 id="legal-modal-title" className="text-base font-bold">
              {zh ? '作者、版权与使用协议' : 'Author, Copyright & Terms of Use'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {zh
                ? 'Yanpb CodeTransit · 作者：Yanpb · © 2026'
                : 'Yanpb CodeTransit · Author: Yanpb · © 2026'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={zh ? '关闭' : 'Close'}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'terms'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {zh ? '使用协议' : 'Terms of Use'}
          </button>
          <button
            type="button"
            onClick={() => setTab('license')}
            className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'license'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {zh ? '版权与 MIT 开源协议' : 'Copyright & MIT License'}
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto text-xs leading-relaxed space-y-5 text-slate-700 dark:text-slate-300">
          {tab === 'terms' ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {zh ? '1. 平台定位与作者信息' : '1. Platform & Author'}
                </h3>
                <p>
                  {zh
                    ? 'Yanpb CodeTransit 由作者 Yanpb 设计与维护，面向算法竞赛选手、信息学竞赛教练与开发者，提供代码美化排版、题目标注、多样例对比、算法可视化创作及代码中转功能。'
                    : 'Yanpb CodeTransit is created and maintained by Yanpb for competitive programmers, coaches, and developers, providing code styling, problem highlighting, sample diffing, algorithm visualization, and code transit sharing.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {zh ? '2. 本地数据持久化与直传规范' : '2. Local Data Storage & Direct Transit'}
                </h3>
                <p>
                  {zh
                    ? '工作区草稿、本地存档、模板收藏、历史快照与 IDE 工程默认全部保存在您的浏览器本地存储（IndexedDB 与 localStorage）中，不会上传至第三方云端数据库。使用直传链接分享时，内容在本地压缩编码并支持可选 AES-256 密码加密；请勿通过分享链接传播涉密凭证、个人隐私或违反法律法规的内容。'
                    : 'Drafts, saved workspaces, favorites, snapshots, and IDE projects stay locally in your browser (IndexedDB & localStorage) with no cloud database upload. Direct transit links encode payloads client-side with optional AES-256 encryption. Do not share sensitive secrets, private credentials, or unlawful material.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {zh ? '3. 自带模型密钥与 AI 辅助使用说明' : '3. User-Supplied AI Keys'}
                </h3>
                <p>
                  {zh
                    ? '平台默认不启用 AI 功能，亦不内置任何服务端公共模型密钥。当您在前端主动填入自有 API Key 并手动触发 AI 创作时，相关题面或代码内容仅会发送至您所选定的模型接口，请遵守对应模型服务商的使用条款。'
                    : 'AI features remain hidden until you provide your own API key in the browser. When invoked, prompts and code snippets are forwarded strictly to your chosen model provider endpoint under your own account terms.'}
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {zh ? '4. 版权归属与免责声明' : '4. Intellectual Property & Disclaimer'}
                </h3>
                <p>
                  {zh
                    ? '用户自行创作的代码、题解批注与导出的图片作品版权归原创作人所有。本软件按「现状」提供，算法推演与教学步骤展示仅供学习与教学参考，正式比赛或生产环境使用前请自行核实准确性。'
                    : 'You retain full rights to your code, annotations, and exported visuals. The software is provided "as is" without warranty; always verify algorithm correctness before contest or production use.'}
                </p>
              </section>
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1 text-slate-600 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {zh ? '版权声明' : 'Copyright Notice'}
                </p>
                <p>© 2026 Yanpb CodeTransit · Author: Yanpb</p>
                <p>
                  {zh
                    ? '本项目在 Carbon (Dawn Labs) 开源项目基础上进行二次设计与增量开发，遵循 MIT 开源协议发布。'
                    : 'Derived from and extending Carbon (Dawn Labs) under the MIT License.'}
                </p>
              </div>
              <pre className="p-4 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/35 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                {MIT_LICENSE_TEXT}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
          >
            {zh ? '我已了解' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
