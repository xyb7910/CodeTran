import React, { useEffect, useState } from 'react';
import { Check, Command, Keyboard, RotateCcw, Server, Settings, Upload, X } from 'lucide-react';
import { IDE_THEME_PRESETS, parseVsCodeThemeJson } from '../../../constants/ideThemes';
import { ExecCapabilities, IdeEditorSettings } from '../../../types/ideDebug';
import { DEBUG_SHORTCUT_GROUPS, IDE_SHORTCUT_GROUPS } from '../../../utils/ideShortcuts';
import { parseProblemAuto } from '../../../utils/ojParser';

interface IdeSettingsModalProps {
  zh: boolean;
  settings: IdeEditorSettings;
  capabilities: ExecCapabilities | null;
  onUpdateSettings: (next: IdeEditorSettings) => void;
  onRefreshCapabilities: () => void;
  onClose: () => void;
}

export const IdeSettingsModal: React.FC<IdeSettingsModalProps> = ({
  zh,
  settings,
  capabilities,
  onUpdateSettings,
  onRefreshCapabilities,
  onClose,
}) => {
  const [vsCodeThemeInput, setVsCodeThemeInput] = useState(settings.customThemeJson || '');
  const [themeMsg, setThemeMsg] = useState<string | null>(null);

  const handleImportVsCodeTheme = () => {
    const parsed = parseVsCodeThemeJson(vsCodeThemeInput);
    if (!parsed) {
      setThemeMsg(zh ? '无效的 VS Code 主题 JSON（需包含 colors["editor.background"]）' : 'Invalid VS Code theme JSON');
      return;
    }
    onUpdateSettings({
      ...settings,
      themeId: 'custom-vscode',
      customThemeJson: vsCodeThemeInput,
    });
    setThemeMsg(zh ? `已导入主题「${parsed.name}」` : `Imported theme "${parsed.name}"`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#131822] shadow-2xl overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Settings className="w-4 h-4 text-blue-500" />
            <span>{zh ? 'IDE 工作台设置与执行服务状态' : 'IDE Settings & Capabilities'}</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-5">
          {/* Theme & Typography */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200">{zh ? '编辑器主题 (自适应 + 12 套预设)' : 'Editor Theme'}</label>
              <select
                value={
                  settings.themeId === 'codetransit-auto' ||
                  (settings.followPageTheme !== false &&
                    (settings.themeId === 'codetransit-dark' || settings.themeId === 'codetransit-light'))
                    ? 'codetransit-auto'
                    : settings.themeId
                }
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateSettings({
                    ...settings,
                    themeId: val,
                    followPageTheme: val === 'codetransit-auto',
                  });
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
              >
                <option value="codetransit-auto">
                  {zh ? 'CodeTransit 自适应 (跟随网页亮暗)' : 'CodeTransit Adaptive (Follow Page)'}
                </option>
                {IDE_THEME_PRESETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                {settings.customThemeJson && <option value="custom-vscode">Custom VS Code Theme</option>}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200">{zh ? '编程字体' : 'Font Family'}</label>
              <select
                value={settings.fontFamily}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    fontFamily: e.target.value as IdeEditorSettings['fontFamily'],
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
              >
                <option value="jetbrains">JetBrains Mono</option>
                <option value="fira">Fira Code</option>
                <option value="cascadia">Cascadia Code</option>
                <option value="consolas">Consolas</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                {zh ? `字号 (${settings.fontSize}px)` : `Font Size (${settings.fontSize}px)`}
              </label>
              <input
                type="range"
                min={12}
                max={22}
                value={settings.fontSize}
                onChange={(e) => onUpdateSettings({ ...settings, fontSize: Number(e.target.value) })}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200">{zh ? 'Tab 缩进与界面密度' : 'Tab Size & Density'}</label>
              <div className="flex items-center gap-2">
                <select
                  value={settings.tabSize}
                  onChange={(e) => onUpdateSettings({ ...settings, tabSize: Number(e.target.value) })}
                  className="flex-1 h-9 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
                >
                  <option value={2}>2 Spaces</option>
                  <option value={4}>4 Spaces</option>
                </select>
                <select
                  value={settings.density}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      density: e.target.value as IdeEditorSettings['density'],
                    })
                  }
                  className="flex-1 h-9 px-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#181D29]"
                >
                  <option value="compact">{zh ? '紧凑' : 'Compact'}</option>
                  <option value="standard">{zh ? '标准' : 'Standard'}</option>
                  <option value="comfortable">{zh ? '舒适' : 'Comfortable'}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
            {[
              ['minimap', zh ? 'Minimap 缩略图' : 'Minimap'],
              ['wordWrap', zh ? '自动换行' : 'Word Wrap'],
              ['showWhitespace', zh ? '显示空白字符' : 'Whitespace'],
              ['autoSave', zh ? '自动保存工程' : 'Auto Save'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings[key as keyof IdeEditorSettings])}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, [key]: e.target.checked })
                  }
                  className="rounded accent-blue-500"
                />
                <span>{label}</span>
              </label>
            ))}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoComplete !== false}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, autoComplete: e.target.checked })
                }
                className="rounded accent-blue-500"
              />
              <span>{zh ? '智能代码提示' : 'Code Hints'}</span>
            </label>
          </div>

          {/* Import VS Code Theme JSON */}
          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
            <label className="font-semibold text-slate-700 dark:text-slate-200">
              {zh ? '导入兼容的 VS Code 主题 JSON' : 'Import Compatible VS Code Theme JSON'}
            </label>
            <textarea
              rows={3}
              value={vsCodeThemeInput}
              onChange={(e) => setVsCodeThemeInput(e.target.value)}
              placeholder='{"name":"My Theme","type":"dark","colors":{"editor.background":"#111827","editor.foreground":"#f3f4f6"}}'
              className="w-full p-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-[11px]"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">{themeMsg || ''}</span>
              <button
                type="button"
                onClick={handleImportVsCodeTheme}
                className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-white/10 hover:bg-slate-700 text-white font-medium cursor-pointer"
              >
                {zh ? '应用主题 JSON' : 'Apply Theme JSON'}
              </button>
            </div>
          </div>

          {/* Real Execution & LSP/DAP Capabilities Disclosure */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/25 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-emerald-500" />
                <span>{zh ? '执行、语言服务与调试器连接状态' : 'Runtime, LSP & Debugger Status'}</span>
              </span>
              <button
                type="button"
                onClick={onRefreshCapabilities}
                className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{zh ? '重新探测' : 'Probe'}</span>
              </button>
            </div>

            {capabilities ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                <div>C/C++ GCC: {capabilities.nativeCppAvailable ? capabilities.gccVersion : zh ? '未连接 (使用前端沙盒)' : 'Offline (Sandbox)'}</div>
                <div>ASan / UBSan: {capabilities.asanAvailable ? (zh ? '已就绪' : 'Available') : zh ? '不可用' : 'Unavailable'}</div>
                <div>Python 3: {capabilities.pythonAvailable ? capabilities.pythonVersion : zh ? '使用前端沙盒' : 'Sandbox'}</div>
                <div>clangd LSP: {capabilities.clangdAvailable ? 'Connected' : zh ? '未安装 (启用语法/STL提示与GCC诊断)' : 'Not installed'}</div>
                <div>GDB / DAP: {capabilities.gdbAvailable ? 'Connected' : zh ? '未安装 (使用沙盒单步轨迹调试)' : 'Not installed'}</div>
                <div>Remote Judge: {capabilities.externalJudgeConfigured ? 'Configured' : zh ? '未配置 EXECUTION_SERVICE_URL' : 'Not configured'}</div>
              </div>
            ) : (
              <div className="text-slate-500">{zh ? '正在检测服务能力...' : 'Probing capabilities...'}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface CommandPaletteModalProps {
  zh: boolean;
  commands: Array<{ id: string; label: string; shortcut: string; run: () => void }>;
  customBindings: Record<string, string>;
  onSaveBinding: (cmdId: string, newShortcut: string) => void;
  onResetBindings: () => void;
  onClose: () => void;
}

export const IdeCommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  zh,
  commands,
  customBindings,
  onSaveBinding,
  onResetBindings,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [shortcutDraft, setShortcutDraft] = useState('');

  const filtered = commands.filter(
    (c) =>
      c.label.toLowerCase().includes(query.toLowerCase()) ||
      c.shortcut.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-16 p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#131822] shadow-2xl overflow-hidden text-xs">
        <div className="p-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-2">
          <Command className="w-4 h-4 text-blue-500" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={zh ? '输入命令或快捷键名称 (如 运行、对拍、格式化)...' : 'Type a command...'}
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
          <button
            type="button"
            onClick={onResetBindings}
            className="text-[11px] text-slate-500 hover:text-blue-500 cursor-pointer"
          >
            {zh ? '重置键位' : 'Reset'}
          </button>
          <button type="button" onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10">
          {filtered.map((cmd) => {
            const effective = customBindings[cmd.id] || cmd.shortcut;
            return (
              <div
                key={cmd.id}
                className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    cmd.run();
                  }}
                  className="flex-1 text-left font-medium cursor-pointer"
                >
                  {cmd.label}
                </button>
                {editingId === cmd.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (shortcutDraft.trim()) onSaveBinding(cmd.id, shortcutDraft.trim());
                      setEditingId(null);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={shortcutDraft}
                      onChange={(e) => setShortcutDraft(e.target.value)}
                      className="w-28 h-6 px-1.5 rounded border border-blue-500 bg-transparent font-mono text-[11px]"
                      autoFocus
                    />
                    <button type="submit" className="text-emerald-500 cursor-pointer">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(cmd.id);
                      setShortcutDraft(effective);
                    }}
                    title={zh ? '点击自定义快捷键' : 'Click to rebind'}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-white/15 font-mono text-[11px] text-slate-500 hover:border-blue-500 cursor-pointer"
                  >
                    {effective}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface OjImportModalProps {
  zh: boolean;
  onImportParsed: (markdown: string, samples: Array<{ input: string; expectedOutput: string }>, title?: string) => void;
  onClose: () => void;
}

export const IdeOjImportModal: React.FC<OjImportModalProps> = ({ zh, onImportParsed, onClose }) => {
  const [rawText, setRawText] = useState('');

  const handleParse = () => {
    const parsed = parseProblemAuto(rawText);
    const mdParts = [
      parsed.title ? `# ${parsed.title}` : '',
      parsed.description,
      parsed.inputFormat ? `## 输入格式\n${parsed.inputFormat}` : '',
      parsed.outputFormat ? `## 输出格式\n${parsed.outputFormat}` : '',
      parsed.constraints ? `## 数据范围与提示\n${parsed.constraints}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    onImportParsed(mdParts || rawText, parsed.samples, parsed.title);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#131822] shadow-2xl p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold text-sm flex items-center gap-2">
            <Upload className="w-4 h-4 text-blue-500" />
            <span>{zh ? '导入 OJ 题目文本或 Markdown' : 'Import OJ Problem Text'}</span>
          </span>
          <button type="button" onClick={onClose} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <textarea
          rows={10}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={zh ? '粘贴洛谷 / Codeforces / AtCoder 题目页面文本或 Markdown...' : 'Paste OJ problem text or Markdown...'}
          className="w-full p-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black/30 font-mono text-xs"
        />
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 cursor-pointer">
            {zh ? '取消' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!rawText.trim()}
            onClick={handleParse}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white font-semibold cursor-pointer"
          >
            {zh ? '解析并同步题目与样例' : 'Parse & Import'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface IdeShortcutsModalProps {
  zh: boolean;
  mode: 'ide' | 'debug';
  onClose: () => void;
}

export const IdeShortcutsModal: React.FC<IdeShortcutsModalProps> = ({ zh, mode, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const groups = mode === 'ide' ? IDE_SHORTCUT_GROUPS : DEBUG_SHORTCUT_GROUPS;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#131822] shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Keyboard className="w-4 h-4 text-blue-500" />
            <span>
              {mode === 'ide'
                ? zh
                  ? 'IDE Studio 代码提示与快捷键速查'
                  : 'IDE Studio Shortcuts & Code Hints'
                : zh
                  ? 'Debug Studio 调试与代码快捷键速查'
                  : 'Debug Studio Keyboard Shortcuts'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto space-y-5">
          {groups.map((group) => (
            <div key={group.titleEn} className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {zh ? group.titleZh : group.titleEn}
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-white/10 border border-slate-200 dark:border-white/10 rounded-lg overflow-hidden">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="px-3 py-2 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-white/[0.015]"
                  >
                    <span className="text-slate-700 dark:text-slate-200 font-medium">
                      {zh ? item.labelZh : item.labelEn}
                    </span>
                    <kbd className="px-2 py-0.5 rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1B2230] font-mono text-[11px] text-slate-700 dark:text-slate-200 shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

