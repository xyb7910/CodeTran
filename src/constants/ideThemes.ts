import { Completion } from '@codemirror/autocomplete';
import { IdeEditorSettings } from '../types/ideDebug';
import { UIThemeMode } from '../types/workspace';

export interface IdeThemePreset {
  id: string;
  name: string;
  isDark: boolean;
  background: string;
  gutterBg: string;
  gutterText: string;
  foreground: string;
  activeLine: string;
  selection: string;
  cursor: string;
  keyword: string;
  comment: string;
  string: string;
  number: string;
  func: string;
  type: string;
  operator: string;
  macro?: string;
  bool?: string;
  punctuation?: string;
}

export const IDE_THEME_PRESETS: IdeThemePreset[] = [
  {
    id: 'codetransit-dark',
    name: 'CodeTransit Dark',
    isDark: true,
    background: '#0D1119',
    gutterBg: '#090D14',
    gutterText: '#64748B',
    foreground: '#E6EDF3',
    activeLine: 'rgba(59, 130, 246, 0.11)',
    selection: 'rgba(59, 130, 246, 0.30)',
    cursor: '#60A5FA',
    keyword: '#79C0FF',
    comment: '#8B949E',
    string: '#7EE787',
    number: '#FFA657',
    func: '#56D4DD',
    type: '#D2A8FF',
    operator: '#94A3B8',
    macro: '#FF7B72',
    bool: '#FFA657',
    punctuation: '#94A3B8',
  },
  {
    id: 'codetransit-light',
    name: 'CodeTransit Light',
    isDark: false,
    background: '#FFFFFF',
    gutterBg: '#F8FAFC',
    gutterText: '#94A3B8',
    foreground: '#1E293B',
    activeLine: 'rgba(37, 99, 235, 0.06)',
    selection: 'rgba(37, 99, 235, 0.18)',
    cursor: '#2563EB',
    keyword: '#1D4ED8',
    comment: '#64748B',
    string: '#047857',
    number: '#B45309',
    func: '#0369A1',
    type: '#6D28D9',
    operator: '#475569',
    macro: '#BE123C',
    bool: '#B45309',
    punctuation: '#64748B',
  },
  {
    id: 'one-dark-pro',
    name: 'One Dark Pro',
    isDark: true,
    background: '#282C34',
    gutterBg: '#23272E',
    gutterText: '#5C6370',
    foreground: '#ABB2BF',
    activeLine: 'rgba(255, 255, 255, 0.05)',
    selection: 'rgba(62, 68, 81, 0.7)',
    cursor: '#528BFF',
    keyword: '#C678DD',
    comment: '#5C6370',
    string: '#98C379',
    number: '#D19A66',
    func: '#61AFEF',
    type: '#E5C07B',
    operator: '#56B6C2',
  },
  {
    id: 'dracula',
    name: 'Dracula',
    isDark: true,
    background: '#282A36',
    gutterBg: '#232530',
    gutterText: '#6272A4',
    foreground: '#F8F8F2',
    activeLine: 'rgba(68, 71, 90, 0.45)',
    selection: 'rgba(68, 71, 90, 0.85)',
    cursor: '#F8F8F2',
    keyword: '#FF79C6',
    comment: '#6272A4',
    string: '#F1FA8C',
    number: '#BD93F9',
    func: '#50FA7B',
    type: '#8BE9FD',
    operator: '#FF79C6',
  },
  {
    id: 'ayu-dark',
    name: 'Ayu Dark',
    isDark: true,
    background: '#0B0E14',
    gutterBg: '#090C11',
    gutterText: '#475266',
    foreground: '#BFBDB6',
    activeLine: 'rgba(255, 255, 255, 0.04)',
    selection: 'rgba(39, 55, 71, 0.7)',
    cursor: '#E6B450',
    keyword: '#FF8F40',
    comment: '#636A76',
    string: '#AAD94C',
    number: '#D2A6FF',
    func: '#FFB454',
    type: '#59C2FF',
    operator: '#F29668',
  },
  {
    id: 'ayu-mirage',
    name: 'Ayu Mirage',
    isDark: true,
    background: '#1F2430',
    gutterBg: '#1A1F29',
    gutterText: '#5C6773',
    foreground: '#CBCCC6',
    activeLine: 'rgba(255, 255, 255, 0.05)',
    selection: 'rgba(52, 69, 90, 0.7)',
    cursor: '#FFCC66',
    keyword: '#FFA759',
    comment: '#5C6773',
    string: '#BAE67E',
    number: '#D4BFFF',
    func: '#FFD580',
    type: '#73D0FF',
    operator: '#F29E74',
  },
  {
    id: 'github-light',
    name: 'GitHub Light',
    isDark: false,
    background: '#FFFFFF',
    gutterBg: '#F6F8FA',
    gutterText: '#8C959F',
    foreground: '#24292F',
    activeLine: 'rgba(234, 238, 242, 0.6)',
    selection: 'rgba(84, 174, 255, 0.25)',
    cursor: '#0969DA',
    keyword: '#CF222E',
    comment: '#6E7781',
    string: '#0A3069',
    number: '#0550AE',
    func: '#8250DF',
    type: '#953800',
    operator: '#24292F',
  },
  {
    id: 'github-dark',
    name: 'GitHub Dark',
    isDark: true,
    background: '#0D1117',
    gutterBg: '#0A0D12',
    gutterText: '#6E7681',
    foreground: '#C9D1D9',
    activeLine: 'rgba(110, 118, 129, 0.12)',
    selection: 'rgba(56, 139, 253, 0.25)',
    cursor: '#58A6FF',
    keyword: '#FF7B72',
    comment: '#8B949E',
    string: '#A5D6FF',
    number: '#79C0FF',
    func: '#D2A8FF',
    type: '#FFA657',
    operator: '#C9D1D9',
  },
  {
    id: 'monokai',
    name: 'Monokai',
    isDark: true,
    background: '#272822',
    gutterBg: '#22231E',
    gutterText: '#75715E',
    foreground: '#F8F8F2',
    activeLine: 'rgba(255, 255, 255, 0.06)',
    selection: 'rgba(73, 72, 62, 0.8)',
    cursor: '#F8F8F0',
    keyword: '#F92672',
    comment: '#75715E',
    string: '#E6DB74',
    number: '#AE81FF',
    func: '#A6E22E',
    type: '#66D9EF',
    operator: '#F92672',
  },
  {
    id: 'nord',
    name: 'Nord',
    isDark: true,
    background: '#2E3440',
    gutterBg: '#292E39',
    gutterText: '#616E88',
    foreground: '#D8DEE9',
    activeLine: 'rgba(67, 76, 94, 0.45)',
    selection: 'rgba(76, 86, 106, 0.7)',
    cursor: '#88C0D0',
    keyword: '#81A1C1',
    comment: '#616E88',
    string: '#A3BE8C',
    number: '#B48EAD',
    func: '#88C0D0',
    type: '#8FBCBB',
    operator: '#81A1C1',
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    isDark: true,
    background: '#1A1B26',
    gutterBg: '#16161E',
    gutterText: '#565F89',
    foreground: '#A9B1D6',
    activeLine: 'rgba(41, 46, 66, 0.65)',
    selection: 'rgba(51, 70, 124, 0.65)',
    cursor: '#C0CAF5',
    keyword: '#9D7CD8',
    comment: '#565F89',
    string: '#9ECE6A',
    number: '#FF9E64',
    func: '#7AA2F7',
    type: '#2AC3DE',
    operator: '#89DDFF',
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin Mocha',
    isDark: true,
    background: '#1E1E2E',
    gutterBg: '#181825',
    gutterText: '#6C7086',
    foreground: '#CDD6F4',
    activeLine: 'rgba(49, 50, 68, 0.6)',
    selection: 'rgba(88, 91, 112, 0.5)',
    cursor: '#F5E0DC',
    keyword: '#CBA6F7',
    comment: '#6C7086',
    string: '#A6E3A1',
    number: '#FAB387',
    func: '#89B4FA',
    type: '#F9E2AF',
    operator: '#89DCEB',
  },
];

export const IDE_FONT_FAMILIES = {
  jetbrains: '"JetBrains Mono", "Fira Code", "Noto Sans SC", monospace',
  fira: '"Fira Code", "JetBrains Mono", "Noto Sans SC", monospace',
  cascadia: '"Cascadia Code", "JetBrains Mono", "Noto Sans SC", monospace',
  consolas: 'Consolas, "JetBrains Mono", monospace',
} as const;

export function parseVsCodeThemeJson(rawJson: string): IdeThemePreset | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      name?: string;
      type?: string;
      colors?: Record<string, string>;
    };
    const bg = parsed.colors?.['editor.background'];
    const fg = parsed.colors?.['editor.foreground'];
    if (!bg || !fg) return null;
    const isDark = parsed.type !== 'light';
    return {
      id: 'custom-vscode',
      name: parsed.name || 'Imported VS Code Theme',
      isDark,
      background: bg,
      gutterBg: parsed.colors?.['editorGutter.background'] || bg,
      gutterText: parsed.colors?.['editorLineNumber.foreground'] || (isDark ? '#64748B' : '#94A3B8'),
      foreground: fg,
      activeLine: parsed.colors?.['editor.lineHighlightBackground'] || 'rgba(148,163,184,0.1)',
      selection: parsed.colors?.['editor.selectionBackground'] || 'rgba(59,130,246,0.28)',
      cursor: parsed.colors?.['editorCursor.foreground'] || (isDark ? '#60A5FA' : '#2563EB'),
      keyword: isDark ? '#C678DD' : '#2563EB',
      comment: '#64748B',
      string: isDark ? '#98C379' : '#059669',
      number: isDark ? '#D19A66' : '#D97706',
      func: isDark ? '#61AFEF' : '#0284C7',
      type: isDark ? '#E5C07B' : '#7C3AED',
      operator: isDark ? '#56B6C2' : '#475569',
    };
  } catch {
    return null;
  }
}

export function resolveIdeThemePreset(
  settings: Pick<IdeEditorSettings, 'themeId' | 'followPageTheme' | 'customThemeJson'>,
  pageThemeMode: UIThemeMode
): IdeThemePreset {
  if (settings.themeId === 'custom-vscode' && settings.customThemeJson) {
    const parsed = parseVsCodeThemeJson(settings.customThemeJson);
    if (parsed) return parsed;
  }

  const shouldFollow =
    settings.themeId === 'codetransit-auto' ||
    (settings.followPageTheme !== false &&
      (settings.themeId === 'codetransit-dark' || settings.themeId === 'codetransit-light'));

  if (shouldFollow) {
    const targetId = pageThemeMode === 'dark' ? 'codetransit-dark' : 'codetransit-light';
    return IDE_THEME_PRESETS.find((t) => t.id === targetId) || IDE_THEME_PRESETS[0];
  }

  return IDE_THEME_PRESETS.find((t) => t.id === settings.themeId) || IDE_THEME_PRESETS[0];
}

export const CPP_STL_COMPLETIONS: Completion[] = [
  { label: 'vector', type: 'type', detail: 'std::vector<T>' },
  { label: 'string', type: 'type', detail: 'std::string' },
  { label: 'pair', type: 'type', detail: 'std::pair<A, B>' },
  { label: 'priority_queue', type: 'type', detail: 'std::priority_queue<T>' },
  { label: 'unordered_map', type: 'type', detail: 'std::unordered_map<K, V>' },
  { label: 'unordered_set', type: 'type', detail: 'std::unordered_set<T>' },
  { label: 'set', type: 'type', detail: 'std::set<T>' },
  { label: 'map', type: 'type', detail: 'std::map<K, V>' },
  { label: 'deque', type: 'type', detail: 'std::deque<T>' },
  { label: 'queue', type: 'type', detail: 'std::queue<T>' },
  { label: 'stack', type: 'type', detail: 'std::stack<T>' },
  { label: 'bitset', type: 'type', detail: 'std::bitset<N>' },
  { label: 'array', type: 'type', detail: 'std::array<T, N>' },
  { label: 'sort', type: 'function', detail: 'sort(a.begin(), a.end())', apply: 'sort(a.begin(), a.end());' },
  { label: 'lower_bound', type: 'function', detail: 'lower_bound(begin, end, x)' },
  { label: 'upper_bound', type: 'function', detail: 'upper_bound(begin, end, x)' },
  { label: 'unique', type: 'function', detail: 'unique(begin, end)' },
  { label: 'reverse', type: 'function', detail: 'reverse(begin, end)' },
  { label: 'push_back', type: 'method', detail: '.push_back(x)' },
  { label: 'emplace_back', type: 'method', detail: '.emplace_back(...)' },
  { label: 'all', type: 'snippet', detail: 'x.begin(), x.end()', apply: 'a.begin(), a.end()' },
  { label: 'fastio', type: 'snippet', detail: 'ios::sync_with_stdio(false)', apply: 'ios::sync_with_stdio(false);\ncin.tie(nullptr);' },
  { label: 'freopen_oi', type: 'snippet', detail: 'OI File I/O', apply: 'freopen("problem.in", "r", stdin);\nfreopen("problem.out", "w", stdout);' },
  { label: 'i64', type: 'type', detail: 'using i64 = long long;' },
  { label: 'pii', type: 'type', detail: 'pair<int, int>' },
  { label: 'vi', type: 'type', detail: 'vector<int>' },
  { label: 'vvi', type: 'type', detail: 'vector<vector<int>>' },
];
