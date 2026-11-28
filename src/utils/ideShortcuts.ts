export interface ShortcutCheatItem {
  keys: string;
  labelZh: string;
  labelEn: string;
}

export interface ShortcutCheatGroup {
  titleZh: string;
  titleEn: string;
  items: ShortcutCheatItem[];
}

export function isTextInputTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('.cm-editor'));
}

export function matchesSingleKeybinding(e: KeyboardEvent, combo: string): boolean {
  const parts = combo
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return false;

  let reqMod = false;
  let reqCtrl = false;
  let reqShift = false;
  let reqAlt = false;
  let targetKey = '';

  for (const part of parts) {
    if (part === 'ctrl' || part === 'cmd' || part === 'meta' || part === 'mod') {
      reqMod = true;
      if (part === 'ctrl') reqCtrl = true;
    } else if (part === 'shift') {
      reqShift = true;
    } else if (part === 'alt' || part === 'opt' || part === 'option') {
      reqAlt = true;
    } else {
      targetKey = part;
    }
  }

  const hasMod = e.ctrlKey || e.metaKey;
  if (reqMod) {
    if (!hasMod) return false;
  } else if (hasMod) {
    return false;
  }

  // On non-Mac, Ctrl+Space uses e.ctrlKey explicitly if specified
  if (reqCtrl && !e.ctrlKey && !e.metaKey) return false;
  if (reqShift !== e.shiftKey) return false;
  if (reqAlt !== e.altKey) return false;

  const keyLower = e.key.toLowerCase();
  const codeLower = e.code.toLowerCase();

  if (targetKey === 'enter') return keyLower === 'enter';
  if (targetKey === 'space') return keyLower === ' ' || codeLower === 'space';
  if (targetKey === 'backspace') return keyLower === 'backspace';
  if (targetKey === 'esc' || targetKey === 'escape') return keyLower === 'escape';
  if (targetKey === 'arrowleft' || targetKey === 'left') return keyLower === 'arrowleft';
  if (targetKey === 'arrowright' || targetKey === 'right') return keyLower === 'arrowright';
  if (targetKey === 'arrowup' || targetKey === 'up') return keyLower === 'arrowup';
  if (targetKey === 'arrowdown' || targetKey === 'down') return keyLower === 'arrowdown';
  if (targetKey === ',' || targetKey === 'comma') return e.key === ',' || codeLower === 'comma';
  if (targetKey === '\\' || targetKey === 'backslash') return e.key === '\\' || codeLower === 'backslash';
  if (targetKey === '/') return e.key === '/' || codeLower === 'slash';
  if (targetKey === '?') return e.key === '?';

  if (/^f([1-9]|1[0-2])$/.test(targetKey)) {
    return keyLower === targetKey;
  }
  if (/^[0-9]$/.test(targetKey)) {
    return e.key === targetKey || codeLower === `digit${targetKey}`;
  }
  if (/^[a-z]$/.test(targetKey)) {
    return keyLower === targetKey || codeLower === `key${targetKey}`;
  }

  return keyLower === targetKey;
}

export function matchesKeybinding(e: KeyboardEvent, bindingSpec: string): boolean {
  const alts = bindingSpec
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  return alts.some((alt) => matchesSingleKeybinding(e, alt));
}

export const IDE_SHORTCUT_GROUPS: ShortcutCheatGroup[] = [
  {
    titleZh: '代码补全与编辑快捷键',
    titleEn: 'Code Hints & Editor',
    items: [
      { keys: 'Alt+/ / Ctrl+Space', labelZh: '主动触发智能代码提示', labelEn: 'Trigger Code Hints' },
      { keys: 'Tab / Enter', labelZh: '采纳代码提示并跳转代码片段占位符', labelEn: 'Accept Hint / Next Snippet Field' },
      { keys: 'Ctrl+/', labelZh: '切换当前行/选中区域注释', labelEn: 'Toggle Line Comment' },
      { keys: 'Shift+Alt+F', labelZh: '一键格式化当前代码', labelEn: 'Format Active File' },
      { keys: 'Ctrl+D', labelZh: '多光标选中下一个相同词', labelEn: 'Select Next Occurrence' },
      { keys: 'Alt+↑ / Alt+↓', labelZh: '上移 / 下移当前行', labelEn: 'Move Line Up / Down' },
      { keys: 'Ctrl+Shift+D / Shift+Alt+↓', labelZh: '向下复制当前行', labelEn: 'Duplicate Line Down' },
      { keys: 'Ctrl+Shift+K', labelZh: '删除当前行', labelEn: 'Delete Current Line' },
      { keys: 'Ctrl+F / Ctrl+H', labelZh: '查找与替换', labelEn: 'Find & Replace' },
    ],
  },
  {
    titleZh: '编译、运行与竞赛快捷键',
    titleEn: 'Build, Run & Contest',
    items: [
      { keys: 'Ctrl+Enter / F9', labelZh: '编译并运行当前代码', labelEn: 'Compile & Run' },
      { keys: 'F8', labelZh: '仅编译与语法检查', labelEn: 'Compile Only' },
      { keys: 'Ctrl+Shift+Enter', labelZh: '运行全部测试样例', labelEn: 'Run All Test Cases' },
      { keys: 'F5', labelZh: '进入 Debug Studio 单步调试', labelEn: 'Open Debug Studio' },
      { keys: 'Alt+S', labelZh: '打开自动对拍 (Stress Test)', labelEn: 'Open Stress Test' },
      { keys: 'Alt+O', labelZh: '导入 OJ 题目文本与样例', labelEn: 'Import OJ Problem' },
    ],
  },
  {
    titleZh: '工作台布局与工程',
    titleEn: 'Workbench & Files',
    items: [
      { keys: 'Ctrl+S', labelZh: '保存全部修改到本地缓存', labelEn: 'Save All Files' },
      { keys: 'Ctrl+Shift+P', labelZh: '打开命令面板与快捷键自定义', labelEn: 'Command Palette' },
      { keys: 'Ctrl+B', labelZh: '显示 / 隐藏左侧边栏', labelEn: 'Toggle Left Sidebar' },
      { keys: 'Ctrl+J', labelZh: '显示 / 隐藏底部控制台', labelEn: 'Toggle Bottom Console' },
      { keys: 'Ctrl+\\', labelZh: '开启 / 关闭分屏编辑', labelEn: 'Toggle Split Editor' },
      { keys: 'Ctrl+,', labelZh: '打开 IDE 编辑器与主题设置', labelEn: 'Open IDE Settings' },
      { keys: 'F1', labelZh: '打开快捷键速查表', labelEn: 'Keyboard Shortcuts Help' },
    ],
  },
];

export const DEBUG_SHORTCUT_GROUPS: ShortcutCheatGroup[] = [
  {
    titleZh: '调试执行与时间旅行',
    titleEn: 'Debug Execution & Stepping',
    items: [
      { keys: 'F5', labelZh: '启动调试 / 继续运行到下一断点', labelEn: 'Start / Continue to Breakpoint' },
      { keys: 'Shift+F5', labelZh: '停止调试会话', labelEn: 'Stop Debugging' },
      { keys: 'Ctrl+Enter', labelZh: '从头重新运行调试轨迹', labelEn: 'Restart Debug Trace' },
      { keys: 'F10', labelZh: '单步步过 (Step Over)', labelEn: 'Step Over' },
      { keys: 'F11', labelZh: '单步步入 (Step Into)', labelEn: 'Step Into' },
      { keys: 'Shift+F11', labelZh: '单步步出 (Step Out)', labelEn: 'Step Out' },
      { keys: 'Shift+F10 / Alt+←', labelZh: '单步后退 (时间旅行回退)', labelEn: 'Step Back' },
      { keys: 'F9', labelZh: '在当前选中行 / 执行行切换断点', labelEn: 'Toggle Breakpoint on Line' },
    ],
  },
  {
    titleZh: '快速改代码与工作台切换',
    titleEn: 'Code Editing & Panels',
    items: [
      { keys: 'Ctrl+E', labelZh: '切换「快速改代码 / 断点视图」', labelEn: 'Toggle Edit / Breakpoint Mode' },
      { keys: 'Shift+Alt+F', labelZh: '格式化当前调试源码', labelEn: 'Format Source Code' },
      { keys: 'Ctrl+S', labelZh: '保存工程修改到本地缓存', labelEn: 'Save Project Changes' },
      { keys: 'Alt+/ / Ctrl+Space', labelZh: '在改代码模式触发代码提示', labelEn: 'Trigger Code Hints (Edit Mode)' },
      { keys: 'Ctrl+/ / Ctrl+D', labelZh: '行注释 / 多光标选词 (改代码模式)', labelEn: 'Comment / Multi-cursor (Edit Mode)' },
      { keys: 'Alt+1 ~ Alt+9', labelZh: '快速切换 9 个调试与分析模块', labelEn: 'Switch Debug Sub-Workbench (1-9)' },
      { keys: 'F1 / Shift+?', labelZh: '打开快捷键速查表', labelEn: 'Keyboard Shortcuts Help' },
    ],
  },
];
