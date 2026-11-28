import React, { useEffect, useMemo, useRef } from 'react';
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  GutterMarker,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightWhitespace,
  keymap,
  lineNumbers,
  tooltips,
} from '@codemirror/view';
import {
  copyLineDown,
  defaultKeymap,
  deleteLine,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  selectLine,
  toggleBlockComment,
  toggleComment,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
} from '@codemirror/autocomplete';
import { Diagnostic, linter, lintGutter, setDiagnostics } from '@codemirror/lint';
import { highlightSelectionMatches, openSearchPanel, searchKeymap, selectNextOccurrence } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { cpp } from '@codemirror/lang-cpp';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { markdown } from '@codemirror/lang-markdown';
import {
  IDE_FONT_FAMILIES,
  IdeThemePreset,
  resolveIdeThemePreset,
} from '../../../constants/ideThemes';
import { createIdeCompletionSource } from '../../../utils/ideCompletions';
import { DebugBreakpoint, IdeDiagnostic, IdeEditorSettings, IdeLanguage } from '../../../types/ideDebug';
import { UIThemeMode } from '../../../types/workspace';

interface IdeCodeEditorProps {
  fileId: string;
  filePath: string;
  code: string;
  language: IdeLanguage | 'text' | 'markdown' | 'json';
  themeMode: UIThemeMode;
  settings: IdeEditorSettings;
  diagnostics: IdeDiagnostic[];
  breakpoints: DebugBreakpoint[];
  activeDebugLine?: number | null;
  jumpToLineSignal?: { line: number; nonce: number } | null;
  openSearchSignal?: number;
  disableAutocompletion?: boolean;
  onChangeCode: (nextCode: string) => void;
  onToggleBreakpoint: (line: number) => void;
  onCursorChange?: (info: { line: number; col: number; selectedText: string }) => void;
  onRunCode?: () => void;
  onRunAllSamples?: () => void;
  onSave?: () => void;
  onFormat?: () => void;
}

const setActiveDebugLineEffect = StateEffect.define<number | null>();
const setBreakpointsEffect = StateEffect.define<number[]>();

class BreakpointMarker extends GutterMarker {
  constructor(readonly enabled: boolean) {
    super();
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = this.enabled
      ? 'inline-block w-2.5 h-2.5 rounded-full bg-rose-500 mt-1'
      : 'inline-block w-2.5 h-2.5 rounded-full bg-rose-400/40 border border-rose-500 mt-1';
    return el;
  }
}

const activeDebugLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(deco, tr) {
    for (const ef of tr.effects) {
      if (ef.is(setActiveDebugLineEffect)) {
        if (!ef.value || ef.value < 1 || ef.value > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(ef.value);
        const builder = new RangeSetBuilder<Decoration>();
        builder.add(
          line.from,
          line.from,
          Decoration.line({ attributes: { class: 'cm-ct-debug-active-line' } })
        );
        return builder.finish();
      }
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const breakpointStateField = StateField.define<Set<number>>({
  create() {
    return new Set();
  },
  update(prev, tr) {
    for (const ef of tr.effects) {
      if (ef.is(setBreakpointsEffect)) {
        return new Set(ef.value);
      }
    }
    return prev;
  },
});

function getLanguageExtension(lang: IdeCodeEditorProps['language']) {
  switch (lang) {
    case 'c11':
    case 'cpp11':
    case 'cpp14':
    case 'cpp17':
    case 'cpp20':
    case 'cpp23':
      return cpp();
    case 'python':
      return python();
    case 'typescript':
      return javascript({ typescript: true });
    case 'javascript':
      return javascript();
    case 'markdown':
      return markdown();
    default:
      return [];
  }
}

export function formatSourceCode(code: string, lang: IdeCodeEditorProps['language'], tabSize = 4): string {
  if (lang === 'python' || lang === 'text' || lang === 'markdown') {
    return code.replace(/\t/g, ' '.repeat(tabSize));
  }
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let indent = 0;
  const pad = ' '.repeat(Math.max(2, tabSize));
  const out: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (trimmed.startsWith('#')) {
      out.push(trimmed);
      continue;
    }
    if (trimmed.startsWith('}') || trimmed.startsWith(']') || trimmed.startsWith(')')) {
      indent = Math.max(0, indent - 1);
    }
    out.push(`${pad.repeat(indent)}${trimmed}`);
    const opens = (trimmed.match(/\{/g) || []).length;
    const closes = (trimmed.match(/\}/g) || []).length;
    const net = opens - closes;
    if (trimmed.startsWith('}')) {
      indent = Math.max(0, indent + net + 1);
    } else {
      indent = Math.max(0, indent + net);
    }
  }
  return out.join('\n');
}

export const IdeCodeEditor: React.FC<IdeCodeEditorProps> = ({
  fileId,
  filePath,
  code,
  language,
  themeMode,
  settings,
  diagnostics,
  breakpoints,
  activeDebugLine = null,
  jumpToLineSignal = null,
  openSearchSignal = 0,
  disableAutocompletion = false,
  onChangeCode,
  onToggleBreakpoint,
  onCursorChange,
  onRunCode,
  onRunAllSamples,
  onSave,
  onFormat,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const minimapRef = useRef<HTMLDivElement>(null);

  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const highlightComp = useRef(new Compartment());
  const indentComp = useRef(new Compartment());
  const wrapComp = useRef(new Compartment());
  const wsComp = useRef(new Compartment());
  const acComp = useRef(new Compartment());

  const callbacksRef = useRef({
    onChangeCode,
    onToggleBreakpoint,
    onCursorChange,
    onRunCode,
    onRunAllSamples,
    onSave,
    onFormat,
  });
  callbacksRef.current = {
    onChangeCode,
    onToggleBreakpoint,
    onCursorChange,
    onRunCode,
    onRunAllSamples,
    onSave,
    onFormat,
  };

  const activeBreakpointsRef = useRef<DebugBreakpoint[]>([]);
  activeBreakpointsRef.current = breakpoints;

  const resolvedTheme: IdeThemePreset = useMemo(
    () => resolveIdeThemePreset(settings, themeMode),
    [settings, themeMode]
  );

  const buildCmTheme = (theme: IdeThemePreset) =>
    EditorView.theme(
      {
        '&': {
          height: '100%',
          minHeight: '0',
          maxHeight: '100%',
          fontSize: `${settings.fontSize}px`,
          backgroundColor: settings.customBgColor || theme.background,
          color: theme.foreground,
        },
        '.cm-scroller': {
          overflow: 'auto',
          fontFamily: IDE_FONT_FAMILIES[settings.fontFamily] || IDE_FONT_FAMILIES.jetbrains,
          lineHeight: String(settings.lineHeight),
        },
        '.cm-gutters': {
          backgroundColor: theme.gutterBg,
          color: theme.gutterText,
          borderRight: theme.isDark
            ? '1px solid rgba(255,255,255,0.08)'
            : '1px solid rgba(15,23,42,0.08)',
        },
        '.cm-activeLine': {
          backgroundColor: theme.activeLine,
        },
        '.cm-activeLineGutter': {
          backgroundColor: theme.activeLine,
          color: theme.cursor,
        },
        '.cm-selectionBackground, ::selection': {
          backgroundColor: `${theme.selection} !important`,
        },
        '.cm-cursor': {
          borderLeftColor: theme.cursor,
        },
        '.cm-ct-debug-active-line': {
          backgroundColor: 'rgba(245, 158, 11, 0.20) !important',
          boxShadow: 'inset 2px 0 0 #F59E0B',
        },
        '.cm-panels': {
          backgroundColor: theme.gutterBg,
          color: theme.foreground,
          borderColor: theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
        },
        '.cm-search input, .cm-search button': {
          backgroundColor: theme.isDark ? '#161B26' : '#FFFFFF',
          color: theme.foreground,
          border: theme.isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid rgba(15,23,42,0.16)',
          borderRadius: '4px',
        },
        '.cm-tooltip': {
          backgroundColor: theme.isDark ? '#161B26' : '#FFFFFF',
          color: theme.foreground,
          border: theme.isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid rgba(15,23,42,0.14)',
          borderRadius: '6px',
          boxShadow: theme.isDark
            ? '0 10px 25px -5px rgba(0, 0, 0, 0.55)'
            : '0 10px 25px -5px rgba(15, 23, 42, 0.14)',
          zIndex: '60',
          maxWidth: '420px',
        },
        '.cm-tooltip-autocomplete': {
          minWidth: '240px',
          maxWidth: '420px',
          padding: '4px',
        },
        '.cm-tooltip-autocomplete > ul': {
          fontFamily: IDE_FONT_FAMILIES[settings.fontFamily] || IDE_FONT_FAMILIES.jetbrains,
          fontSize: '12px',
          maxHeight: '240px',
        },
        '.cm-tooltip-autocomplete > ul > li': {
          padding: '4px 8px',
          borderRadius: '4px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        },
        '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
          backgroundColor: theme.selection,
          color: theme.foreground,
        },
        '.cm-completionLabel': {
          fontWeight: '500',
        },
        '.cm-completionMatchedText': {
          color: theme.func,
          textDecoration: 'none',
          fontWeight: '700',
        },
        '.cm-completionDetail': {
          marginLeft: 'auto',
          paddingLeft: '12px',
          fontSize: '11px',
          opacity: '0.72',
          fontStyle: 'normal',
        },
        '.cm-completionInfo': {
          padding: '8px 10px',
          fontSize: '12px',
          lineHeight: '1.45',
          maxWidth: '300px',
        },
        '.cm-foldPlaceholder': {
          backgroundColor: theme.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
          border: 'none',
          color: theme.gutterText,
        },
      },
      { dark: theme.isDark }
    );

  const buildHighlightStyle = (theme: IdeThemePreset) =>
    HighlightStyle.define([
      { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.modifier], color: theme.keyword, fontWeight: '600' },
      { tag: [tags.processingInstruction, tags.meta, tags.macroName], color: theme.macro || theme.keyword, fontWeight: '600' },
      { tag: [tags.comment, tags.lineComment, tags.blockComment], color: theme.comment, fontStyle: 'italic' },
      { tag: [tags.string, tags.special(tags.string)], color: theme.string },
      { tag: [tags.number, tags.integer, tags.float], color: theme.number },
      { tag: [tags.bool, tags.atom, tags.null, tags.self], color: theme.bool || theme.number, fontWeight: '600' },
      { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: theme.func },
      { tag: [tags.typeName, tags.className, tags.standard(tags.typeName), tags.namespace], color: theme.type },
      { tag: [tags.operator, tags.compareOperator, tags.logicOperator, tags.arithmeticOperator], color: theme.operator },
      { tag: [tags.punctuation, tags.bracket, tags.brace, tags.paren], color: theme.punctuation || theme.operator },
      { tag: tags.propertyName, color: theme.func },
      { tag: tags.definition(tags.variableName), color: theme.foreground },
    ]);

  const buildAutocompleteExt = (
    lang: IdeCodeEditorProps['language'],
    disabled: boolean,
    enabledBySettings: boolean
  ) => {
    if (disabled || !enabledBySettings) return [];
    const sources = createIdeCompletionSource(lang);
    return autocompletion({
      activateOnTyping: true,
      activateOnTypingDelay: 80,
      icons: true,
      maxRenderedOptions: 25,
      override: sources.length > 0 ? sources : undefined,
    });
  };

  useEffect(() => {
    if (!hostRef.current) return;

    const bpGutter = gutter({
      class: 'cm-ct-bp-gutter w-4 cursor-pointer',
      lineMarker(view, line) {
        const lineNum = view.state.doc.lineAt(line.from).number;
        const bp = activeBreakpointsRef.current.find((b) => b.line === lineNum);
        return bp ? new BreakpointMarker(bp.enabled) : null;
      },
      domEventHandlers: {
        mousedown(view, line) {
          const lineNum = view.state.doc.lineAt(line.from).number;
          callbacksRef.current.onToggleBreakpoint(lineNum);
          return true;
        },
      },
    });

    const state = EditorState.create({
      doc: code,
      extensions: [
        bpGutter,
        lineNumbers(),
        lintGutter(),
        foldGutter(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        history(),
        EditorState.allowMultipleSelections.of(true),
        activeDebugLineField,
        breakpointStateField,
        tooltips({
          position: 'fixed',
          tooltipSpace: (view) => view.dom.getBoundingClientRect(),
        }),
        linter(null),
        keymap.of([
          // Custom IDE & code shortcuts placed before defaultKeymap so Mod-Enter / Tab etc. are never shadowed
          {
            key: 'Mod-Enter',
            run: () => {
              if (!callbacksRef.current.onRunCode) return false;
              callbacksRef.current.onRunCode();
              return true;
            },
          },
          {
            key: 'Mod-Shift-Enter',
            run: () => {
              if (!callbacksRef.current.onRunAllSamples) return false;
              callbacksRef.current.onRunAllSamples();
              return true;
            },
          },
          {
            key: 'Mod-s',
            run: () => {
              if (!callbacksRef.current.onSave) return false;
              callbacksRef.current.onSave();
              return true;
            },
          },
          {
            key: 'Shift-Alt-f',
            run: (view) => {
              if (callbacksRef.current.onFormat) {
                callbacksRef.current.onFormat();
                return true;
              }
              const cur = view.state.doc.toString();
              const formatted = formatSourceCode(cur, language, settings.tabSize);
              if (formatted !== cur) {
                view.dispatch({ changes: { from: 0, to: cur.length, insert: formatted } });
              }
              return true;
            },
          },
          { key: 'Alt-/', run: startCompletion, preventDefault: true },
          { key: 'Ctrl-Space', run: startCompletion, preventDefault: true },
          { key: 'Tab', run: acceptCompletion },
          { key: 'Mod-d', run: selectNextOccurrence, preventDefault: true },
          { key: 'Mod-Shift-d', run: copyLineDown, preventDefault: true },
          { key: 'Mod-Shift-k', run: deleteLine, preventDefault: true },
          { key: 'Mod-l', run: selectLine, preventDefault: true },
          { key: 'Mod-/', run: toggleComment, preventDefault: true },
          { key: 'Shift-Alt-a', run: toggleBlockComment, preventDefault: true },
          { key: 'Alt-ArrowUp', run: moveLineUp },
          { key: 'Alt-ArrowDown', run: moveLineDown },
          { key: 'Mod-h', run: openSearchPanel, preventDefault: true },
          ...completionKeymap,
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        langComp.current.of(getLanguageExtension(language)),
        themeComp.current.of(buildCmTheme(resolvedTheme)),
        highlightComp.current.of(syntaxHighlighting(buildHighlightStyle(resolvedTheme))),
        indentComp.current.of(indentUnit.of(' '.repeat(settings.tabSize))),
        wrapComp.current.of(settings.wordWrap ? EditorView.lineWrapping : []),
        wsComp.current.of(settings.showWhitespace ? highlightWhitespace() : []),
        acComp.current.of(buildAutocompleteExt(language, disableAutocompletion, settings.autoComplete !== false)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChangeCode(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main;
            const lineObj = update.state.doc.lineAt(sel.head);
            const selectedText = sel.empty ? '' : update.state.sliceDoc(sel.from, sel.to);
            callbacksRef.current.onCursorChange?.({
              line: lineObj.number,
              col: sel.head - lineObj.from + 1,
              selectedText,
            });
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [fileId]);

  // Sync external document/language updates
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur !== code) {
      view.dispatch({ changes: { from: 0, to: cur.length, insert: code } });
    }
    view.dispatch({
      effects: [
        langComp.current.reconfigure(getLanguageExtension(language)),
        acComp.current.reconfigure(
          buildAutocompleteExt(language, disableAutocompletion, settings.autoComplete !== false)
        ),
      ],
    });
  }, [code, language, disableAutocompletion, settings.autoComplete]);

  // Sync theme, font, indent, wrap, whitespace
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeComp.current.reconfigure(buildCmTheme(resolvedTheme)),
        highlightComp.current.reconfigure(syntaxHighlighting(buildHighlightStyle(resolvedTheme))),
        indentComp.current.reconfigure(indentUnit.of(' '.repeat(settings.tabSize))),
        wrapComp.current.reconfigure(settings.wordWrap ? EditorView.lineWrapping : []),
        wsComp.current.reconfigure(settings.showWhitespace ? highlightWhitespace() : []),
      ],
    });
  }, [resolvedTheme, settings]);

  // Sync real compiler/runtime diagnostics into red/yellow squiggles
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const fileName = filePath.split('/').pop() || filePath;
    const matching = diagnostics.filter(
      (d) => !d.file || d.file === filePath || d.file === fileName || d.file.endsWith(`/${fileName}`)
    );
    const cmDiags: Diagnostic[] = [];
    for (const d of matching) {
      const safeLine = Math.min(Math.max(1, d.line), view.state.doc.lines);
      const lineObj = view.state.doc.line(safeLine);
      const from = Math.min(lineObj.from + Math.max(0, d.column - 1), lineObj.to);
      const to = Math.min(Math.max(from + 1, lineObj.to), view.state.doc.length);
      cmDiags.push({
        from,
        to,
        severity: d.severity === 'warning' ? 'warning' : d.severity === 'note' ? 'info' : 'error',
        message: d.message,
      });
    }
    view.dispatch(setDiagnostics(view.state, cmDiags));
  }, [diagnostics, filePath]);

  // Sync breakpoints & active debug line highlight
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        setBreakpointsEffect.of(breakpoints.map((b) => b.line)),
        setActiveDebugLineEffect.of(activeDebugLine),
      ],
    });
    if (activeDebugLine && activeDebugLine >= 1 && activeDebugLine <= view.state.doc.lines) {
      const pos = view.state.doc.line(activeDebugLine).from;
      view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    }
  }, [breakpoints, activeDebugLine]);

  // External Jump-to-line (from Problems panel double click)
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpToLineSignal) return;
    const lineNum = Math.min(Math.max(1, jumpToLineSignal.line), view.state.doc.lines);
    const lineObj = view.state.doc.line(lineNum);
    view.dispatch({
      selection: { anchor: lineObj.from },
      effects: EditorView.scrollIntoView(lineObj.from, { y: 'center' }),
    });
    view.focus();
  }, [jumpToLineSignal]);

  // External Open Search Panel
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !openSearchSignal) return;
    openSearchPanel(view);
  }, [openSearchSignal]);

  const codeLines = useMemo(() => code.split(/\r?\n/), [code]);

  const handleMinimapClick = (lineIndex: number) => {
    const view = viewRef.current;
    if (!view) return;
    const targetLine = Math.min(Math.max(1, lineIndex + 1), view.state.doc.lines);
    const pos = view.state.doc.line(targetLine).from;
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  };

  return (
    <div className="relative flex-1 flex min-h-0 overflow-hidden">
      <div ref={hostRef} className="flex-1 min-w-0 min-h-0 h-full overflow-hidden" />
      {settings.minimap && (
        <div
          ref={minimapRef}
          aria-label="Code Minimap"
          className="hidden xl:flex flex-col w-24 shrink-0 min-h-0 border-l border-slate-200 dark:border-white/10 overflow-hidden select-none py-2 px-1.5 gap-[2px] cursor-pointer"
          style={{ backgroundColor: resolvedTheme.gutterBg }}
        >
          {codeLines.slice(0, 140).map((line, i) => {
            const lineNum = i + 1;
            const hasErr = diagnostics.some((d) => d.line === lineNum && d.severity === 'error');
            const isDebug = activeDebugLine === lineNum;
            const hasBp = breakpoints.some((b) => b.line === lineNum);
            const widthPct = Math.min(100, Math.max(8, Math.round((line.trim().length / 72) * 100)));
            return (
              <button
                key={i}
                type="button"
                onClick={() => handleMinimapClick(i)}
                title={`Line ${lineNum}`}
                className="w-full h-[3px] flex items-center gap-0.5 text-left cursor-pointer group"
              >
                <span
                  className={`block h-[2px] rounded-[1px] transition-opacity ${
                    hasErr
                      ? 'bg-rose-500'
                      : isDebug
                        ? 'bg-amber-400'
                        : hasBp
                          ? 'bg-rose-400'
                          : 'bg-slate-400/45 dark:bg-slate-500/45 group-hover:bg-blue-400'
                  }`}
                  style={{ width: `${widthPct}%` }}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
