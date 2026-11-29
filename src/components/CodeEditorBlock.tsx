import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorState, Compartment, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { highlightCode, tagHighlighter, tags } from '@lezer/highlight';
import { cpp } from '@codemirror/lang-cpp';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { rust } from '@codemirror/lang-rust';
import { go } from '@codemirror/lang-go';
import { sql } from '@codemirror/lang-sql';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import {
  Copy,
  Check,
  Download,
  BookmarkPlus,
  Trash2,
  AlertTriangle,
  EyeOff,
  ArrowRight,
  MessageSquare,
  Layers,
  Scissors,
  ClipboardPaste,
  SquareDashed,
  Hash,
  Sparkles,
  CheckSquare,
  ScanText,
} from 'lucide-react';
import {
  CanvasStyleConfig,
  CodeAnnotation,
  CodeAnnotationType,
  CodeBlockData,
  HighlightColor,
  Locale,
  ProgrammingLanguage,
} from '../types/workspace';
import { CARBON_LANGUAGES, CARBON_THEMES, CarbonSyntaxTheme, HIGHLIGHT_COLORS } from '../constants/carbon';
import { getTranslations } from '../constants/i18n';
import { relocateCodeAnnotations } from '../utils/annotations';
import { detectProgrammingLanguage, recognizeStructuredText } from '../utils/textAutoRecognizer';

interface CodeEditorBlockProps {
  data: CodeBlockData;
  canvasStyle: CanvasStyleConfig;
  locale: Locale;
  exportMode?: boolean;
  readOnly?: boolean;
  onChange: (next: CodeBlockData) => void;
  onNotify?: (message: string) => void;
  onOpenTextRecognize?: (initialText: string) => void;
}

const setDecorationsEffect = StateEffect.define<{
  annotations: CodeAnnotation[];
  dimUnfocused: boolean;
}>();

function getAnnotationBg(color: HighlightColor, alpha = 0.2): string {
  switch (color) {
    case 'yellow':
      return `rgba(250, 204, 21, ${alpha})`;
    case 'green':
      return `rgba(34, 197, 94, ${alpha})`;
    case 'blue':
      return `rgba(59, 130, 246, ${alpha})`;
    case 'red':
      return `rgba(239, 68, 68, ${alpha})`;
    case 'purple':
      return `rgba(168, 85, 247, ${alpha})`;
    case 'orange':
      return `rgba(249, 115, 22, ${alpha})`;
  }
}

function getAnnotationBorder(color: HighlightColor): string {
  switch (color) {
    case 'yellow':
      return '#FACC15';
    case 'green':
      return '#22C55E';
    case 'blue':
      return '#3B82F6';
    case 'red':
      return '#EF4444';
    case 'purple':
      return '#A855F7';
    case 'orange':
      return '#F97316';
  }
}

function buildCodeDecorations(
  doc: EditorState['doc'],
  annotations: CodeAnnotation[],
  dimUnfocused: boolean
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const focusedLines = new Set<number>();
  const lineDecorations = new Map<number, { bg?: string; border?: string; isBoxEdge?: 'top' | 'mid' | 'bot' | 'single' }>();
  const rangeMarks: Array<{ from: number; to: number; color: HighlightColor }> = [];

  const active = annotations.filter((a) => a.status === 'anchored');

  for (const ann of active) {
    const startL = Math.max(1, Math.min(ann.lineStart, doc.lines));
    const endL = Math.max(startL, Math.min(ann.lineEnd, doc.lines));
    for (let ln = startL; ln <= endL; ln++) {
      focusedLines.add(ln);
      if (ann.type === 'line' || ann.type === 'arrow' || ann.type === 'note' || ann.type === 'bubble' || ann.type === 'section') {
        lineDecorations.set(ln, {
          bg: getAnnotationBg(ann.color, 0.16),
          border: getAnnotationBorder(ann.color),
        });
      } else if (ann.type === 'box') {
        const edge = startL === endL ? 'single' : ln === startL ? 'top' : ln === endL ? 'bot' : 'mid';
        lineDecorations.set(ln, {
          bg: getAnnotationBg(ann.color, 0.14),
          border: getAnnotationBorder(ann.color),
          isBoxEdge: edge,
        });
      } else if (ann.type === 'range' && ann.colStart !== undefined && ann.colEnd !== undefined && ln === startL) {
        const lineObj = doc.line(ln);
        const from = Math.min(lineObj.to, lineObj.from + Math.max(0, ann.colStart));
        const to = Math.min(lineObj.to, lineObj.from + Math.max(ann.colStart + 1, ann.colEnd));
        if (to > from) {
          rangeMarks.push({ from, to, color: ann.color });
        }
      }
    }
  }

  const hasAnyFocus = focusedLines.size > 0 && (dimUnfocused || active.some((a) => a.type === 'dim'));
  const entries: Array<{ from: number; to: number; deco: Decoration }> = [];

  for (let ln = 1; ln <= doc.lines; ln++) {
    const lineObj = doc.line(ln);
    const meta = lineDecorations.get(ln);
    const dimThis = hasAnyFocus && !focusedLines.has(ln);

    if (meta || dimThis) {
      let style = '';
      if (meta?.bg) style += `background-color: ${meta.bg};`;
      if (meta?.border) style += `box-shadow: inset 3px 0 0 ${meta.border};`;
      if (meta?.isBoxEdge === 'top' || meta?.isBoxEdge === 'single') {
        style += `border-top: 1px dashed ${meta.border};`;
      }
      if (meta?.isBoxEdge === 'bot' || meta?.isBoxEdge === 'single') {
        style += `border-bottom: 1px dashed ${meta.border};`;
      }
      if (dimThis) {
        style += 'opacity: 0.36;';
      }
      entries.push({
        from: lineObj.from,
        to: lineObj.from,
        deco: Decoration.line({ attributes: { style } }),
      });
    }
  }

  for (const rm of rangeMarks) {
    entries.push({
      from: rm.from,
      to: rm.to,
      deco: Decoration.mark({
        attributes: {
          style: `background-color: ${getAnnotationBg(rm.color, 0.34)}; border-radius: 3px; outline: 1px solid ${getAnnotationBorder(rm.color)};`,
        },
      }),
    });
  }

  entries.sort((a, b) => a.from - b.from || a.to - b.to);
  for (const e of entries) {
    builder.add(e.from, e.to, e.deco);
  }
  return builder.finish();
}

const annotationField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setDecorationsEffect)) {
        next = buildCodeDecorations(tr.state.doc, effect.value.annotations, effect.value.dimUnfocused);
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function getLanguageExtension(lang: ProgrammingLanguage) {
  switch (lang) {
    case 'cpp17':
    case 'c':
      return cpp();
    case 'python':
      return python();
    case 'java':
      return java();
    case 'javascript':
      return javascript();
    case 'typescript':
      return javascript({ typescript: true });
    case 'rust':
      return rust();
    case 'go':
      return go();
    case 'sql':
      return sql();
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    case 'html':
      return html();
    case 'css':
      return css();
  }
}

function buildCarbonThemeExtension(theme: CarbonSyntaxTheme, fontSize: number, lineHeight: number, fontFamily: string) {
  const editorTheme = EditorView.theme(
    {
      '&': {
        backgroundColor: 'transparent',
        color: theme.foreground,
        fontSize: `${fontSize}px`,
        fontFamily: `"${fontFamily}", "Noto Sans SC", monospace`,
      },
      '.cm-content': {
        lineHeight: String(lineHeight),
        padding: '12px 0',
        caretColor: theme.cursor,
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: theme.gutterForeground,
        border: 'none',
        paddingRight: '8px',
        userSelect: 'none',
      },
      '.cm-activeLine': {
        backgroundColor: theme.lineHighlight,
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: theme.foreground,
      },
      '&.cm-focused .cm-selectionBackground, ::selection': {
        backgroundColor: theme.selection,
      },
      '.cm-cursor': {
        borderLeftColor: theme.cursor,
      },
    },
    { dark: theme.isDark }
  );

  const highlightStyle = HighlightStyle.define([
    { tag: tags.comment, color: theme.tokens.comment, fontStyle: 'italic' },
    { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.moduleKeyword], color: theme.tokens.keyword },
    { tag: [tags.string, tags.special(tags.string)], color: theme.tokens.string },
    { tag: [tags.number, tags.bool, tags.null], color: theme.tokens.number },
    { tag: [tags.typeName, tags.className, tags.namespace], color: theme.tokens.type },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: theme.tokens.function },
    { tag: tags.operator, color: theme.tokens.operator },
    { tag: [tags.variableName, tags.definition(tags.variableName)], color: theme.tokens.variable },
    { tag: tags.propertyName, color: theme.tokens.property },
    { tag: tags.punctuation, color: theme.tokens.punctuation },
  ]);

  return [editorTheme, syntaxHighlighting(highlightStyle)];
}

const STATIC_HIGHLIGHTER = tagHighlighter([
  { tag: tags.comment, class: 'comment' },
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.moduleKeyword], class: 'keyword' },
  { tag: [tags.string, tags.special(tags.string)], class: 'string' },
  { tag: [tags.number, tags.bool, tags.null], class: 'number' },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'type' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: 'function' },
  { tag: tags.operator, class: 'operator' },
  { tag: [tags.variableName, tags.definition(tags.variableName)], class: 'variable' },
  { tag: tags.propertyName, class: 'property' },
  { tag: tags.punctuation, class: 'punctuation' },
]);

function getTokenStyle(theme: CarbonSyntaxTheme, tokenKey: string): React.CSSProperties {
  switch (tokenKey) {
    case 'comment':
      return { color: theme.tokens.comment, fontStyle: 'italic' };
    case 'keyword':
      return { color: theme.tokens.keyword };
    case 'string':
      return { color: theme.tokens.string };
    case 'number':
      return { color: theme.tokens.number };
    case 'type':
      return { color: theme.tokens.type };
    case 'function':
      return { color: theme.tokens.function };
    case 'operator':
      return { color: theme.tokens.operator };
    case 'variable':
      return { color: theme.tokens.variable };
    case 'property':
      return { color: theme.tokens.property };
    case 'punctuation':
      return { color: theme.tokens.punctuation };
    default:
      return { color: theme.foreground };
  }
}

interface StaticTokenSpan {
  text: string;
  tokenKey: string;
  rangeColor?: HighlightColor;
}

function splitLineTokensByRanges(
  tokens: Array<{ text: string; tokenKey: string }>,
  ranges: Array<{ colStart: number; colEnd: number; color: HighlightColor }>
): StaticTokenSpan[] {
  if (ranges.length === 0) {
    return tokens;
  }
  const result: StaticTokenSpan[] = [];
  let cursor = 0;
  for (const tok of tokens) {
    const tokStart = cursor;
    const tokEnd = cursor + tok.text.length;
    cursor = tokEnd;

    const boundaries = new Set<number>([tokStart, tokEnd]);
    for (const r of ranges) {
      if (r.colStart > tokStart && r.colStart < tokEnd) boundaries.add(r.colStart);
      if (r.colEnd > tokStart && r.colEnd < tokEnd) boundaries.add(r.colEnd);
    }
    const sorted = Array.from(boundaries).sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const segStart = sorted[i];
      const segEnd = sorted[i + 1];
      const text = tok.text.slice(segStart - tokStart, segEnd - tokStart);
      if (!text) continue;
      const matched = ranges.find((r) => segStart >= r.colStart && segEnd <= r.colEnd);
      result.push({
        text,
        tokenKey: tok.tokenKey,
        rangeColor: matched?.color,
      });
    }
  }
  return result;
}

type LineCommentSyntax =
  | { kind: 'line'; prefix: string }
  | { kind: 'wrap'; open: string; close: string };

function getLineCommentSyntax(lang: ProgrammingLanguage): LineCommentSyntax {
  switch (lang) {
    case 'python':
      return { kind: 'line', prefix: '#' };
    case 'sql':
      return { kind: 'line', prefix: '--' };
    case 'html':
    case 'markdown':
      return { kind: 'wrap', open: '<!--', close: '-->' };
    case 'css':
      return { kind: 'wrap', open: '/*', close: '*/' };
    default:
      return { kind: 'line', prefix: '//' };
  }
}

function getLineCommentPrefix(lang: ProgrammingLanguage): string {
  const syntax = getLineCommentSyntax(lang);
  return syntax.kind === 'line' ? syntax.prefix : `${syntax.open} ... ${syntax.close}`;
}

function toggleLineCommentsInView(view: EditorView, lang: ProgrammingLanguage): boolean {
  if (view.state.readOnly) return false;

  const doc = view.state.doc;
  const lineNumbersSet = new Set<number>();
  for (const range of view.state.selection.ranges) {
    const startLine = doc.lineAt(range.from).number;
    const endPos =
      range.to > range.from && doc.lineAt(range.to).from === range.to ? range.to - 1 : range.to;
    const endLine = doc.lineAt(endPos).number;
    for (let ln = startLine; ln <= endLine; ln++) {
      lineNumbersSet.add(ln);
    }
  }

  const targetLines = Array.from(lineNumbersSet)
    .sort((a, b) => a - b)
    .map((ln) => doc.line(ln));

  if (targetLines.length === 0) return false;

  const syntax = getLineCommentSyntax(lang);
  const nonEmpty = targetLines.filter((l) => l.text.trim().length > 0);
  const changes: Array<{ from: number; to: number; insert: string }> = [];

  if (syntax.kind === 'line') {
    const { prefix } = syntax;
    const allCommented =
      nonEmpty.length > 0
        ? nonEmpty.every((l) => l.text.trimStart().startsWith(prefix))
        : targetLines.length === 1 && targetLines[0].text.trimStart().startsWith(prefix);

    if (allCommented) {
      for (const l of targetLines) {
        const leadingWsLen = l.text.length - l.text.trimStart().length;
        if (!l.text.slice(leadingWsLen).startsWith(prefix)) continue;
        const removeLen =
          l.text[leadingWsLen + prefix.length] === ' ' ? prefix.length + 1 : prefix.length;
        changes.push({
          from: l.from + leadingWsLen,
          to: l.from + leadingWsLen + removeLen,
          insert: '',
        });
      }
    } else if (nonEmpty.length > 0) {
      const minIndent = Math.min(
        ...nonEmpty.map((l) => {
          const m = l.text.match(/^\s*/);
          return m ? m[0].length : 0;
        })
      );
      for (const l of nonEmpty) {
        changes.push({
          from: l.from + minIndent,
          to: l.from + minIndent,
          insert: `${prefix} `,
        });
      }
    } else {
      for (const l of targetLines) {
        changes.push({
          from: l.from + l.text.length,
          to: l.from + l.text.length,
          insert: `${prefix} `,
        });
      }
    }

    if (changes.length === 0) return false;
    const singleEmptyCursor =
      !allCommented && nonEmpty.length === 0 && targetLines.length === 1 && view.state.selection.main.empty
        ? { anchor: targetLines[0].from + targetLines[0].text.length + prefix.length + 1 }
        : undefined;
    view.dispatch({
      changes,
      ...(singleEmptyCursor ? { selection: singleEmptyCursor } : {}),
      userEvent: allCommented ? 'delete' : 'input',
    });
    return true;
  }

  const { open, close } = syntax;
  const allWrapped =
    nonEmpty.length > 0 &&
    nonEmpty.every((l) => {
      const trimmed = l.text.trim();
      return trimmed.startsWith(open) && trimmed.endsWith(close) && trimmed.length >= open.length + close.length;
    });

  if (allWrapped) {
    for (const l of nonEmpty) {
      const leadingWsLen = l.text.length - l.text.trimStart().length;
      const trailingWsLen = l.text.length - l.text.trimEnd().length;
      const innerStart = leadingWsLen + open.length;
      const innerEnd = l.text.length - trailingWsLen - close.length;
      if (innerEnd < innerStart) continue;
      let inner = l.text.slice(innerStart, innerEnd);
      if (inner.startsWith(' ')) inner = inner.slice(1);
      if (inner.endsWith(' ')) inner = inner.slice(0, -1);
      changes.push({
        from: l.from + leadingWsLen,
        to: l.from + l.text.length - trailingWsLen,
        insert: inner,
      });
    }
  } else if (nonEmpty.length > 0) {
    for (const l of nonEmpty) {
      const leadingWsLen = l.text.length - l.text.trimStart().length;
      const trailingWsLen = l.text.length - l.text.trimEnd().length;
      const trimmed = l.text.slice(leadingWsLen, l.text.length - trailingWsLen);
      changes.push({
        from: l.from + leadingWsLen,
        to: l.from + l.text.length - trailingWsLen,
        insert: `${open} ${trimmed} ${close}`,
      });
    }
  } else {
    for (const l of targetLines) {
      changes.push({
        from: l.from + l.text.length,
        to: l.from + l.text.length,
        insert: `${open}  ${close}`,
      });
    }
  }

  if (changes.length === 0) return false;
  const singleEmptyWrapCursor =
    !allWrapped && nonEmpty.length === 0 && targetLines.length === 1 && view.state.selection.main.empty
      ? { anchor: targetLines[0].from + targetLines[0].text.length + open.length + 1 }
      : undefined;
  view.dispatch({
    changes,
    ...(singleEmptyWrapCursor ? { selection: singleEmptyWrapCursor } : {}),
    userEvent: allWrapped ? 'delete' : 'input',
  });
  return true;
}

interface CodeSelectionState {
  from: number;
  to: number;
  hasSelection: boolean;
  selectedText: string;
  lineStart: number;
  lineEnd: number;
  colStart: number;
  colEnd: number;
  lineText: string;
}

interface CodeContextMenuState extends CodeSelectionState {
  x: number;
  y: number;
}

export const CodeEditorBlock: React.FC<CodeEditorBlockProps> = ({
  data,
  canvasStyle,
  locale,
  exportMode = false,
  readOnly = false,
  onChange,
  onNotify,
  onOpenTextRecognize,
}) => {
  const t = getTranslations(locale);
  const zh = locale === 'zh-CN';
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const annInputRef = useRef<HTMLInputElement | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const langCompartment = useMemo(() => new Compartment(), []);
  const themeCompartment = useMemo(() => new Compartment(), []);
  const gutterCompartment = useMemo(() => new Compartment(), []);
  const readonlyCompartment = useMemo(() => new Compartment(), []);

  const [copiedRaw, setCopiedRaw] = useState(false);
  const [showAnnotator, setShowAnnotator] = useState(false);
  const [dismissedAutoHintKey, setDismissedAutoHintKey] = useState('');
  const [selInfo, setSelInfo] = useState<CodeSelectionState>({
    from: 0,
    to: 0,
    hasSelection: false,
    selectedText: '',
    lineStart: 1,
    lineEnd: 1,
    colStart: 0,
    colEnd: 0,
    lineText: '',
  });
  const [contextMenu, setContextMenu] = useState<CodeContextMenuState | null>(null);
  const [newAnnType, setNewAnnType] = useState<CodeAnnotationType>('line');
  const [newAnnColor, setNewAnnColor] = useState<HighlightColor>('blue');
  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnText, setNewAnnText] = useState('');

  const activeTheme = useMemo(
    () => CARBON_THEMES.find((th) => th.id === canvasStyle.syntaxTheme) || CARBON_THEMES[0],
    [canvasStyle.syntaxTheme]
  );

  // Static full-document lines for exportMode (avoids CodeMirror viewport virtualization so 100% of lines render)
  const staticHighlightedLines = useMemo(() => {
    if (!exportMode) return [];
    const lines: Array<Array<{ text: string; tokenKey: string }>> = [[]];
    try {
      const langSupport = getLanguageExtension(data.language);
      const tree = langSupport.language.parser.parse(data.code);
      highlightCode(
        data.code,
        tree,
        STATIC_HIGHLIGHTER,
        (text, tokenKey) => {
          lines[lines.length - 1].push({ text, tokenKey });
        },
        () => {
          lines.push([]);
        }
      );
    } catch {
      for (const rawLine of data.code.split('\n')) {
        lines[lines.length - 1].push({ text: rawLine, tokenKey: '' });
        lines.push([]);
      }
      lines.pop();
    }
    return lines;
  }, [exportMode, data.code, data.language]);

  // Initialize CodeMirror instance (only in interactive mode)
  useEffect(() => {
    if (exportMode || !editorHostRef.current) return;

    const state = EditorState.create({
      doc: data.code,
      extensions: [
        history(),
        keymap.of([
          {
            key: 'Mod-/',
            preventDefault: true,
            run: (view) => toggleLineCommentsInView(view, dataRef.current.language),
          },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        annotationField,
        langCompartment.of(getLanguageExtension(data.language)),
        themeCompartment.of(
          buildCarbonThemeExtension(
            activeTheme,
            canvasStyle.fontSize,
            canvasStyle.lineHeight,
            canvasStyle.fontFamily
          )
        ),
        gutterCompartment.of(canvasStyle.lineNumbers ? lineNumbers() : []),
        readonlyCompartment.of(EditorState.readOnly.of(exportMode || readOnly)),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main;
            const startLine = update.state.doc.lineAt(sel.from);
            const endLine = update.state.doc.lineAt(sel.to);
            setSelInfo({
              from: sel.from,
              to: sel.to,
              hasSelection: !sel.empty,
              selectedText: sel.empty ? '' : update.state.sliceDoc(sel.from, sel.to),
              lineStart: startLine.number,
              lineEnd: endLine.number,
              colStart: sel.from - startLine.from,
              colEnd: sel.to - endLine.from,
              lineText: startLine.text.trim(),
            });
          }
          if (update.docChanged) {
            const nextCode = update.state.doc.toString();
            const cur = dataRef.current;
            if (nextCode !== cur.code) {
              const relocated = relocateCodeAnnotations(cur.annotations, nextCode);
              onChange({
                ...cur,
                code: nextCode,
                annotations: relocated,
              });
            }
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: editorHostRef.current,
    });
    view.dispatch({
      effects: setDecorationsEffect.of({
        annotations: data.annotations,
        dimUnfocused: data.dimUnfocused,
      }),
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [exportMode]);

  // Sync external code changes (e.g. template load, transit load)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== data.code) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: data.code },
      });
    }
  }, [data.code]);

  // Sync dynamic compartments & decorations
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        langCompartment.reconfigure(getLanguageExtension(data.language)),
        themeCompartment.reconfigure(
          buildCarbonThemeExtension(
            activeTheme,
            canvasStyle.fontSize,
            canvasStyle.lineHeight,
            canvasStyle.fontFamily
          )
        ),
        gutterCompartment.reconfigure(canvasStyle.lineNumbers ? lineNumbers() : []),
        readonlyCompartment.reconfigure(EditorState.readOnly.of(exportMode || readOnly)),
        setDecorationsEffect.of({
          annotations: data.annotations,
          dimUnfocused: data.dimUnfocused,
        }),
      ],
    });
  }, [
    data.language,
    data.annotations,
    data.dimUnfocused,
    activeTheme,
    canvasStyle.fontSize,
    canvasStyle.lineHeight,
    canvasStyle.fontFamily,
    canvasStyle.lineNumbers,
    exportMode,
    readOnly,
  ]);

  // Close right-click context menu on outside click / Escape / scroll
  useEffect(() => {
    if (!contextMenu) return;
    const handleMouseDown = (ev: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(ev.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setContextMenu(null);
    };
    const handleScroll = () => setContextMenu(null);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [contextMenu]);

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (exportMode) return;
    const view = viewRef.current;
    if (!view) return;
    e.preventDefault();

    let sel = view.state.selection.main;
    if (sel.empty) {
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos !== null) {
        view.dispatch({ selection: { anchor: pos } });
        sel = view.state.selection.main;
      }
    }

    const startLine = view.state.doc.lineAt(sel.from);
    const endLine = view.state.doc.lineAt(sel.to);
    const nextSel: CodeSelectionState = {
      from: sel.from,
      to: sel.to,
      hasSelection: !sel.empty,
      selectedText: sel.empty ? '' : view.state.sliceDoc(sel.from, sel.to),
      lineStart: startLine.number,
      lineEnd: endLine.number,
      colStart: sel.from - startLine.from,
      colEnd: sel.to - endLine.from,
      lineText: startLine.text.trim(),
    };
    setSelInfo(nextSel);

    const menuW = 264;
    const menuH = 380;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 10));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 10));
    setContextMenu({ ...nextSel, x, y });
  };

  const handleCopyRaw = async () => {
    try {
      await navigator.clipboard.writeText(data.code);
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadRaw = () => {
    const ext = CARBON_LANGUAGES.find((l) => l.id === data.language)?.ext || 'txt';
    const fileName = data.fileName?.trim() || `main.${ext}`;
    const blob = new Blob([data.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const addQuickAnnotation = (
    type: CodeAnnotationType,
    color: HighlightColor,
    sel: CodeSelectionState,
    text?: string
  ) => {
    const lines = data.code.split('\n');
    const fp = lines[sel.lineStart - 1]?.trim() || sel.lineText;
    const newItem: CodeAnnotation = {
      id: `ca-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      lineStart: sel.lineStart,
      lineEnd: sel.lineEnd,
      colStart: type === 'range' ? sel.colStart : undefined,
      colEnd: type === 'range' ? sel.colEnd : undefined,
      lineFingerprint: fp,
      color,
      text:
        text ??
        (type === 'range' && sel.selectedText
          ? sel.selectedText.slice(0, 32)
          : zh
            ? `第 ${sel.lineStart}${sel.lineEnd > sel.lineStart ? `–${sel.lineEnd}` : ''} 行重点`
            : `Focus L${sel.lineStart}${sel.lineEnd > sel.lineStart ? `-${sel.lineEnd}` : ''}`),
      status: 'anchored',
    };
    onChange({
      ...data,
      annotations: [...data.annotations, newItem],
    });
    return newItem;
  };

  const handleAddAnnotation = () => {
    const lines = data.code.split('\n');
    const fp = lines[selInfo.lineStart - 1]?.trim() || selInfo.lineText;
    const newItem: CodeAnnotation = {
      id: `ca-${Date.now()}`,
      type: newAnnType,
      lineStart: selInfo.lineStart,
      lineEnd: selInfo.lineEnd,
      colStart: newAnnType === 'range' ? selInfo.colStart : undefined,
      colEnd: newAnnType === 'range' ? selInfo.colEnd : undefined,
      lineFingerprint: fp,
      color: newAnnColor,
      title: newAnnTitle.trim() || undefined,
      text: newAnnText.trim() || (locale === 'zh-CN' ? `第 ${selInfo.lineStart} 行重点` : `Focus L${selInfo.lineStart}`),
      status: 'anchored',
    };
    onChange({
      ...data,
      annotations: [...data.annotations, newItem],
    });
    setNewAnnTitle('');
    setNewAnnText('');
  };

  const removeAnnotation = (id: string) => {
    onChange({
      ...data,
      annotations: data.annotations.filter((a) => a.id !== id),
    });
  };

  const handleCtxQuickHighlight = (color: HighlightColor) => {
    if (!contextMenu) return;
    const useRange =
      contextMenu.hasSelection &&
      contextMenu.lineStart === contextMenu.lineEnd &&
      contextMenu.colEnd > contextMenu.colStart;
    addQuickAnnotation(useRange ? 'range' : 'line', color, contextMenu);
    setNewAnnColor(color);
    onNotify?.(zh ? '已添加代码高亮标注' : 'Code highlight added');
    setContextMenu(null);
  };

  const handleCtxCopySelection = async (withLineNumbers = false) => {
    if (!contextMenu) return;
    const lines = data.code.split('\n');
    let textToCopy = '';
    if (withLineNumbers) {
      const slice = lines.slice(contextMenu.lineStart - 1, contextMenu.lineEnd);
      textToCopy = slice
        .map((ln, idx) => `${String(contextMenu.lineStart + idx).padStart(2, ' ')} | ${ln}`)
        .join('\n');
    } else if (contextMenu.hasSelection) {
      textToCopy = contextMenu.selectedText;
    } else {
      textToCopy = lines[contextMenu.lineStart - 1] ?? '';
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      onNotify?.(
        withLineNumbers
          ? zh
            ? '已复制带行号代码片段'
            : 'Copied snippet with line numbers'
          : contextMenu.hasSelection
            ? zh
              ? '已复制选中代码'
              : 'Selected code copied'
            : zh
              ? '已复制当前行代码'
              : 'Current line copied'
      );
    } catch {
      onNotify?.(zh ? '复制失败，请检查剪贴板权限' : 'Clipboard copy failed');
    }
    setContextMenu(null);
  };

  const handleCtxCut = async () => {
    if (!contextMenu || readOnly || !contextMenu.hasSelection) return;
    const view = viewRef.current;
    if (!view) return;
    try {
      await navigator.clipboard.writeText(contextMenu.selectedText);
      view.dispatch({
        changes: { from: contextMenu.from, to: contextMenu.to, insert: '' },
        selection: { anchor: contextMenu.from },
      });
      onNotify?.(zh ? '已剪切选中代码' : 'Cut selection');
    } catch {
      onNotify?.(zh ? '剪切失败，请检查剪贴板权限' : 'Cut failed');
    }
    setContextMenu(null);
  };

  const handleCtxPaste = async () => {
    if (!contextMenu || readOnly) return;
    const view = viewRef.current;
    if (!view) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text !== undefined) {
        view.dispatch({
          changes: { from: contextMenu.from, to: contextMenu.to, insert: text },
          selection: { anchor: contextMenu.from + text.length },
        });
        view.focus();
      }
    } catch {
      onNotify?.(zh ? '无法读取剪贴板，请使用 Ctrl+V' : 'Clipboard read blocked; use Ctrl+V');
    }
    setContextMenu(null);
  };

  const handleCtxToggleComment = () => {
    if (!contextMenu || readOnly) return;
    const view = viewRef.current;
    if (!view) return;
    toggleLineCommentsInView(view, dataRef.current.language);
    view.focus();
    setContextMenu(null);
  };

  const handleCtxSelectAll = () => {
    const view = viewRef.current;
    if (view) {
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      view.focus();
    }
    setContextMenu(null);
  };

  const handleCtxOpenAnnotator = (type: CodeAnnotationType) => {
    setNewAnnType(type);
    setShowAnnotator(true);
    setContextMenu(null);
    setTimeout(() => {
      annInputRef.current?.focus();
    }, 40);
  };

  const handleCtxFocusSelection = () => {
    if (!contextMenu) return;
    if (data.dimUnfocused) {
      onChange({ ...data, dimUnfocused: false });
      onNotify?.(zh ? '已恢复全部代码亮度' : 'Restored full code brightness');
    } else {
      const hasOverlapping = data.annotations.some(
        (a) =>
          a.status === 'anchored' &&
          a.lineStart <= contextMenu.lineEnd &&
          a.lineEnd >= contextMenu.lineStart
      );
      let nextAnns = data.annotations;
      if (!hasOverlapping) {
        const lines = data.code.split('\n');
        const fp = lines[contextMenu.lineStart - 1]?.trim() || contextMenu.lineText;
        nextAnns = [
          ...data.annotations,
          {
            id: `ca-${Date.now()}`,
            type: 'line',
            lineStart: contextMenu.lineStart,
            lineEnd: contextMenu.lineEnd,
            lineFingerprint: fp,
            color: newAnnColor,
            text: zh
              ? `聚焦 L${contextMenu.lineStart}${contextMenu.lineEnd > contextMenu.lineStart ? `–${contextMenu.lineEnd}` : ''}`
              : `Focus L${contextMenu.lineStart}`,
            status: 'anchored',
          },
        ];
      }
      onChange({ ...data, annotations: nextAnns, dimUnfocused: true });
      onNotify?.(zh ? '已开启非重点淡化聚焦' : 'Focused selection & dimmed context');
    }
    setContextMenu(null);
  };

  const handleCtxClearOverlapping = () => {
    if (!contextMenu) return;
    onChange({
      ...data,
      annotations: data.annotations.filter(
        (a) => !(a.lineStart <= contextMenu.lineEnd && a.lineEnd >= contextMenu.lineStart)
      ),
    });
    onNotify?.(zh ? '已清除选中区域标注' : 'Cleared annotations in selection');
    setContextMenu(null);
  };

  const anchoredNotes = data.annotations.filter(
    (a) =>
      a.status === 'anchored' &&
      (a.text || a.title || a.type === 'arrow' || a.type === 'note' || a.type === 'bubble' || a.type === 'section')
  );
  const orphanedCount = data.annotations.filter((a) => a.status === 'orphaned').length;

  const autoSuggestion = useMemo(() => {
    if (exportMode || readOnly || !data.code.trim()) return null;
    const mixed = recognizeStructuredText(data.code);
    if (
      mixed.detectedKind !== 'code-only' &&
      mixed.recognizedBlocks.some((b) => b === 'problem' || b === 'samples' || b === 'solution')
    ) {
      return {
        kind: 'mixed-doc' as const,
        key: `mixed:${data.code.length}:${mixed.recognizedBlocks.join(',')}`,
        blocksCount: mixed.recognizedBlocks.length,
      };
    }
    const langDet = detectProgrammingLanguage(data.code);
    if (langDet.confidence >= 60 && langDet.language !== data.language) {
      return {
        kind: 'language' as const,
        key: `lang:${langDet.language}:${data.language}:${data.code.length}`,
        detection: langDet,
      };
    }
    return null;
  }, [exportMode, readOnly, data.code, data.language]);

  const handleAutoDetectLanguageNow = () => {
    const det = detectProgrammingLanguage(data.code);
    const baseName = data.fileName.replace(/\.[^.]+$/, '') || 'main';
    onChange({
      ...data,
      language: det.language,
      fileName: `${baseName}.${det.ext}`,
    });
    onNotify?.(
      zh
        ? `已自动识别为 ${det.label}（置信度 ${det.confidence}%）`
        : `Detected language: ${det.label} (${det.confidence}%)`
    );
    setContextMenu(null);
  };

  return (
    <div
      style={{
        backgroundColor: activeTheme.background,
        color: activeTheme.foreground,
        borderRadius: `${canvasStyle.borderRadius}px`,
        boxShadow: canvasStyle.dropShadow ? '0 22px 58px -12px rgba(0, 0, 0, 0.55)' : 'none',
      }}
      className="overflow-hidden border border-black/20 dark:border-white/10"
    >
      {/* Window Chrome Header */}
      {canvasStyle.windowTheme !== 'none' && (
        <div className="px-4 py-3 flex items-center justify-between gap-4 border-b border-black/10 dark:border-white/5">
          <div className="flex items-center gap-2 shrink-0">
            {canvasStyle.windowTheme === 'macos' && (
              <>
                <span className="w-3 h-3 rounded-full bg-[#FF5F56]" />
                <span className="w-3 h-3 rounded-full bg-[#FFBD2E]" />
                <span className="w-3 h-3 rounded-full bg-[#27C93F]" />
              </>
            )}
            {canvasStyle.windowTheme === 'sharp' && (
              <>
                <span className="w-2.5 h-2.5 bg-current opacity-35" />
                <span className="w-2.5 h-2.5 bg-current opacity-55" />
                <span className="w-2.5 h-2.5 bg-current opacity-80" />
              </>
            )}
            {canvasStyle.windowTheme === 'bw' && (
              <>
                <span className="w-3 h-3 rounded-full border border-current opacity-50" />
                <span className="w-3 h-3 rounded-full border border-current opacity-50" />
                <span className="w-3 h-3 rounded-full border border-current opacity-50" />
              </>
            )}
          </div>

          {exportMode ? (
            <span className="text-xs opacity-65 font-mono truncate">{data.fileName || canvasStyle.windowTitle}</span>
          ) : (
            <input
              type="text"
              value={data.fileName}
              onChange={(e) => onChange({ ...data, fileName: e.target.value })}
              aria-label="File name"
              className="text-xs text-center bg-transparent opacity-75 hover:opacity-100 focus:opacity-100 focus:outline-none font-mono max-w-[200px]"
            />
          )}

          {!exportMode ? (
            <div data-export-ignore="true" className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleAutoDetectLanguageNow}
                title={zh ? '自动识别当前代码的编程语言' : 'Auto-detect code language'}
                className="px-2 py-1 rounded text-[11px] flex items-center gap-1 opacity-75 hover:opacity-100 hover:bg-white/10 cursor-pointer transition-colors"
              >
                <ScanText className="w-3 h-3 text-blue-400" />
                <span>{zh ? '识别语言' : 'Detect'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAnnotator((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
                  showAnnotator ? 'bg-blue-500/25 text-blue-300' : 'opacity-70 hover:opacity-100 hover:bg-white/10'
                }`}
              >
                <BookmarkPlus className="w-3 h-3" />
                <span>{t.code.annotateMode}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyRaw}
                title={t.code.copyRaw}
                className="px-2 py-1 rounded text-[11px] flex items-center gap-1 opacity-70 hover:opacity-100 hover:bg-white/10 cursor-pointer"
              >
                {copiedRaw ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedRaw ? t.code.copiedRaw : t.code.copyRaw}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadRaw}
                title={t.code.downloadClean}
                className="p-1 rounded opacity-70 hover:opacity-100 hover:bg-white/10 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="w-12" />
          )}
        </div>
      )}

      {/* Smart Auto-Recognition Suggestion Banner */}
      {!exportMode && autoSuggestion && dismissedAutoHintKey !== autoSuggestion.key && (
        <div
          data-export-ignore="true"
          className="px-4 py-2 border-b border-blue-500/25 bg-blue-500/10 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <ScanText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>
              {autoSuggestion.kind === 'mixed-doc'
                ? zh
                  ? `检测到文本中包含题面/样例/题解等 ${autoSuggestion.blocksCount} 个结构化模块，是否自动识别并拆分到画布？`
                  : `Detected ${autoSuggestion.blocksCount} structured sections (problem/samples/solution). Split into canvas?`
                : zh
                  ? `自动识别到当前代码更接近 ${autoSuggestion.detection.label}（${autoSuggestion.detection.confidence}%），是否切换语法高亮？`
                  : `Detected language looks like ${autoSuggestion.detection.label} (${autoSuggestion.detection.confidence}%). Switch?`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (autoSuggestion.kind === 'mixed-doc') {
                  onOpenTextRecognize?.(data.code);
                } else {
                  handleAutoDetectLanguageNow();
                }
              }}
              className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
            >
              {autoSuggestion.kind === 'mixed-doc'
                ? zh
                  ? '打开文本识别'
                  : 'Open Recognizer'
                : zh
                  ? `切换为 ${autoSuggestion.detection.label}`
                  : `Switch to ${autoSuggestion.detection.label}`}
            </button>
            <button
              type="button"
              onClick={() => setDismissedAutoHintKey(autoSuggestion.key)}
              className="px-2 py-1 rounded opacity-70 hover:opacity-100 cursor-pointer"
            >
              {zh ? '忽略' : 'Dismiss'}
            </button>
          </div>
        </div>
      )}

      {/* Code Annotation Studio Controls */}
      {!exportMode && showAnnotator && (
        <div
          data-export-ignore="true"
          className="px-4 py-2.5 border-b border-white/10 bg-black/25 text-xs space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums opacity-75">
              L{selInfo.lineStart}
              {selInfo.lineEnd > selInfo.lineStart ? `–${selInfo.lineEnd}` : ''}
              {selInfo.colEnd > selInfo.colStart ? ` (C${selInfo.colStart}:${selInfo.colEnd})` : ''}
            </span>

            <select
              value={newAnnType}
              onChange={(e) => setNewAnnType(e.target.value as CodeAnnotationType)}
              className="h-7 px-2 rounded bg-black/40 border border-white/15 text-xs"
            >
              <option value="line">{locale === 'zh-CN' ? '单行/多行高亮' : 'Line Highlight'}</option>
              <option value="range">{locale === 'zh-CN' ? '字符选区高亮' : 'Char Selection'}</option>
              <option value="box">{locale === 'zh-CN' ? '多行重点框' : 'Focus Box'}</option>
              <option value="arrow">{locale === 'zh-CN' ? '箭头指引' : 'Callout Arrow'}</option>
              <option value="note">{locale === 'zh-CN' ? '行批注' : 'Margin Note'}</option>
              <option value="bubble">{locale === 'zh-CN' ? '解释气泡' : 'Explanation Bubble'}</option>
              <option value="section">{locale === 'zh-CN' ? '教学分段' : 'Teaching Segment'}</option>
            </select>

            <div className="flex items-center gap-1">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewAnnColor(c.id)}
                  title={locale === 'zh-CN' ? c.meaningZh : c.meaningEn}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                    newAnnColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.swatch }}
                />
              ))}
            </div>

            {newAnnType === 'section' && (
              <input
                type="text"
                value={newAnnTitle}
                onChange={(e) => setNewAnnTitle(e.target.value)}
                placeholder={locale === 'zh-CN' ? '分段标题...' : 'Section title...'}
                className="h-7 px-2 rounded bg-black/40 border border-white/15 text-xs w-28"
              />
            )}

            <input
              ref={annInputRef}
              type="text"
              value={newAnnText}
              onChange={(e) => setNewAnnText(e.target.value)}
              placeholder={locale === 'zh-CN' ? '输入批注或教学解释...' : 'Annotation text...'}
              className="h-7 px-2.5 rounded bg-black/40 border border-white/15 text-xs flex-1 min-w-[160px]"
            />

            <button
              type="button"
              onClick={handleAddAnnotation}
              className="h-7 px-3 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
            >
              {t.code.addAnnotation}
            </button>

            <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={data.dimUnfocused}
                onChange={(e) => onChange({ ...data, dimUnfocused: e.target.checked })}
                className="accent-blue-500"
              />
              <EyeOff className="w-3 h-3 opacity-75" />
              <span>{t.code.dimUnfocused}</span>
            </label>
          </div>

          {orphanedCount > 0 && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t.code.orphanedCodeWarn} ({orphanedCount})</span>
            </div>
          )}

          {data.annotations.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {data.annotations.map((ann) => (
                <div
                  key={ann.id}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] ${
                    ann.status === 'orphaned'
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      : 'border-white/15 bg-white/5'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: getAnnotationBorder(ann.color) }}
                  />
                  <span className="font-mono tabular-nums">
                    L{ann.lineStart}
                    {ann.lineEnd > ann.lineStart ? `-${ann.lineEnd}` : ''}
                  </span>
                  <span className="truncate max-w-[160px]">{ann.text}</span>
                  {ann.status === 'orphaned' && (
                    <span className="text-amber-300">[{t.problem.orphaned}]</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeAnnotation(ann.id)}
                    className="opacity-65 hover:opacity-100 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Code Surface: Non-virtualized static renderer in exportMode, full CodeMirror 6 in Code Studio */}
      {exportMode ? (
        <div
          className="px-3 py-3 overflow-visible carbon-code-preview"
          style={{
            fontSize: `${canvasStyle.fontSize}px`,
            fontFamily: `"${canvasStyle.fontFamily}", "Noto Sans SC", monospace`,
            lineHeight: String(canvasStyle.lineHeight),
            color: activeTheme.foreground,
          }}
        >
          {(() => {
            const activeAnns = data.annotations.filter((a) => a.status === 'anchored');
            const focusedLines = new Set<number>();
            const lineMeta = new Map<
              number,
              { bg?: string; border?: string; isBoxEdge?: 'top' | 'mid' | 'bot' | 'single' }
            >();
            const lineRanges = new Map<number, Array<{ colStart: number; colEnd: number; color: HighlightColor }>>();
            const totalLines = staticHighlightedLines.length;

            for (const ann of activeAnns) {
              const startL = Math.max(1, Math.min(ann.lineStart, totalLines));
              const endL = Math.max(startL, Math.min(ann.lineEnd, totalLines));
              for (let ln = startL; ln <= endL; ln++) {
                focusedLines.add(ln);
                if (
                  ann.type === 'line' ||
                  ann.type === 'arrow' ||
                  ann.type === 'note' ||
                  ann.type === 'bubble' ||
                  ann.type === 'section'
                ) {
                  lineMeta.set(ln, {
                    bg: getAnnotationBg(ann.color, 0.16),
                    border: getAnnotationBorder(ann.color),
                  });
                } else if (ann.type === 'box') {
                  const edge =
                    startL === endL ? 'single' : ln === startL ? 'top' : ln === endL ? 'bot' : 'mid';
                  lineMeta.set(ln, {
                    bg: getAnnotationBg(ann.color, 0.14),
                    border: getAnnotationBorder(ann.color),
                    isBoxEdge: edge,
                  });
                } else if (
                  ann.type === 'range' &&
                  ann.colStart !== undefined &&
                  ann.colEnd !== undefined &&
                  ln === startL
                ) {
                  const list = lineRanges.get(ln) || [];
                  list.push({
                    colStart: Math.max(0, ann.colStart),
                    colEnd: Math.max(ann.colStart + 1, ann.colEnd),
                    color: ann.color,
                  });
                  lineRanges.set(ln, list);
                }
              }
            }

            const hasAnyFocus =
              focusedLines.size > 0 && (data.dimUnfocused || activeAnns.some((a) => a.type === 'dim'));

            return staticHighlightedLines.map((tokens, idx) => {
              const ln = idx + 1;
              const meta = lineMeta.get(ln);
              const dimThis = hasAnyFocus && !focusedLines.has(ln);
              const ranges = lineRanges.get(ln) || [];
              const spans = splitLineTokensByRanges(tokens, ranges);

              const lineStyle: React.CSSProperties = {};
              if (meta?.bg) lineStyle.backgroundColor = meta.bg;
              if (meta?.border) lineStyle.boxShadow = `inset 3px 0 0 ${meta.border}`;
              if (meta?.isBoxEdge === 'top' || meta?.isBoxEdge === 'single') {
                lineStyle.borderTop = `1px dashed ${meta.border}`;
              }
              if (meta?.isBoxEdge === 'bot' || meta?.isBoxEdge === 'single') {
                lineStyle.borderBottom = `1px dashed ${meta.border}`;
              }
              if (dimThis) lineStyle.opacity = 0.36;

              return (
                <div key={ln} style={lineStyle} className="flex items-start px-1">
                  {canvasStyle.lineNumbers && (
                    <span
                      className="select-none shrink-0 text-right pr-3"
                      style={{
                        minWidth: `${Math.max(2, String(totalLines).length) + 1}ch`,
                        color: activeTheme.gutterForeground,
                      }}
                    >
                      {ln}
                    </span>
                  )}
                  <span className="flex-1 min-w-0 whitespace-pre-wrap break-words">
                    {spans.length === 0
                      ? '\u200B'
                      : spans.map((sp, sIdx) => {
                          const tokenStyle = getTokenStyle(activeTheme, sp.tokenKey);
                          if (sp.rangeColor) {
                            return (
                              <span
                                key={sIdx}
                                style={{
                                  ...tokenStyle,
                                  backgroundColor: getAnnotationBg(sp.rangeColor, 0.34),
                                  borderRadius: '3px',
                                  outline: `1px solid ${getAnnotationBorder(sp.rangeColor)}`,
                                }}
                              >
                                {sp.text}
                              </span>
                            );
                          }
                          return (
                            <span key={sIdx} style={tokenStyle}>
                              {sp.text}
                            </span>
                          );
                        })}
                  </span>
                </div>
              );
            });
          })()}
        </div>
      ) : (
        <div
          onContextMenu={handleEditorContextMenu}
          className="px-3 py-1 overflow-x-auto carbon-code-preview relative"
        >
          <div ref={editorHostRef} />
        </div>
      )}

      {/* Right-click Quick Actions Menu (Code Studio) */}
      {!exportMode && contextMenu && (
        <div
          ref={contextMenuRef}
          data-export-ignore="true"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          className="fixed z-60 w-64 rounded-xl border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-[#141925]/95 backdrop-blur-md text-slate-800 dark:text-slate-100 shadow-2xl p-1.5 text-xs select-none"
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 mb-1">
            <span className="font-mono font-semibold text-[11px] text-blue-600 dark:text-blue-400">
              L{contextMenu.lineStart}
              {contextMenu.lineEnd > contextMenu.lineStart ? `–L${contextMenu.lineEnd}` : ''}
            </span>
            <span className="text-[11px] text-slate-400">
              {contextMenu.hasSelection
                ? zh
                  ? `已选 ${contextMenu.selectedText.length} 字符`
                  : `${contextMenu.selectedText.length} chars`
                : zh
                  ? '当前行操作'
                  : 'Current line'}
            </span>
          </div>

          {/* One-click Highlight Swatches */}
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>{zh ? '快速高亮' : 'Highlight'}</span>
            </span>
            <div className="flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleCtxQuickHighlight(c.id)}
                  title={zh ? c.meaningZh : c.meaningEn}
                  className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 hover:scale-115 transition-transform cursor-pointer"
                  style={{ backgroundColor: c.swatch }}
                />
              ))}
            </div>
          </div>

          <div className="my-1 border-t border-slate-200/80 dark:border-white/10" />

          {/* Annotation & Focus Quick Actions */}
          <button
            type="button"
            onClick={() => {
              addQuickAnnotation('box', newAnnColor, contextMenu);
              onNotify?.(zh ? '已添加多行重点框' : 'Focus box added');
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <SquareDashed className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>{zh ? '添加重点方框 (Focus Box)' : 'Add Focus Box'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCtxOpenAnnotator('note')}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>{zh ? '添加教学批注...' : 'Add Teaching Note...'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCtxOpenAnnotator('arrow')}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            <span>{zh ? '添加箭头指引...' : 'Add Callout Arrow...'}</span>
          </button>

          <button
            type="button"
            onClick={handleCtxFocusSelection}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>
              {data.dimUnfocused
                ? zh
                  ? '恢复全代码亮度'
                  : 'Restore Full Brightness'
                : zh
                  ? '仅聚焦选区（淡化其余）'
                  : 'Focus & Dim Context'}
            </span>
          </button>

          {data.annotations.some(
            (a) => a.lineStart <= contextMenu.lineEnd && a.lineEnd >= contextMenu.lineStart
          ) && (
            <button
              type="button"
              onClick={handleCtxClearOverlapping}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center gap-2 text-left cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{zh ? '清除选中区域标注' : 'Clear Selection Marks'}</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-200/80 dark:border-white/10" />

          {/* Clipboard & Editing Quick Actions */}
          <button
            type="button"
            onClick={() => void handleCtxCopySelection(false)}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {contextMenu.hasSelection
                  ? zh
                    ? '复制选中代码'
                    : 'Copy Selection'
                  : zh
                    ? '复制当前行'
                    : 'Copy Line'}
              </span>
            </span>
            <span className="text-[10px] font-mono text-slate-400">Ctrl+C</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCtxCopySelection(true)}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{zh ? '复制带行号片段' : 'Copy with Line #'}</span>
          </button>

          {!readOnly && contextMenu.hasSelection && (
            <button
              type="button"
              onClick={() => void handleCtxCut()}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Scissors className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{zh ? '剪切选中代码' : 'Cut'}</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Ctrl+X</span>
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => void handleCtxPaste()}
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ClipboardPaste className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{zh ? '粘贴' : 'Paste'}</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">Ctrl+V</span>
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={handleCtxToggleComment}
              title="Ctrl+/ (macOS: Cmd+/)"
              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{zh ? '切换行注释' : 'Toggle Comment'}</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Ctrl+/ · {getLineCommentPrefix(data.language)}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCtxSelectAll}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <CheckSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{zh ? '全选代码' : 'Select All'}</span>
            </span>
            <span className="text-[10px] font-mono text-slate-400">Ctrl+A</span>
          </button>

          <button
            type="button"
            onClick={handleAutoDetectLanguageNow}
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 text-left cursor-pointer"
          >
            <ScanText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>{zh ? '自动识别代码语言' : 'Auto-Detect Language'}</span>
          </button>
        </div>
      )}

      {/* Rendered Teaching Callouts / Arrows / Bubbles / Segments attached beneath code */}
      {anchoredNotes.length > 0 && (
        <div className="px-4 py-3 border-t border-white/10 bg-black/20 space-y-1.5 text-xs">
          {anchoredNotes.map((ann) => (
            <div key={ann.id} className="flex items-start gap-2.5 leading-relaxed">
              <span
                className="mt-1 w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: getAnnotationBorder(ann.color) }}
              />
              <span className="font-mono tabular-nums opacity-75 shrink-0">
                L{ann.lineStart}
                {ann.lineEnd > ann.lineStart ? `–${ann.lineEnd}` : ''}
              </span>
              {ann.type === 'arrow' && <ArrowRight className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-80" />}
              {ann.type === 'bubble' && <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-80" />}
              {ann.type === 'section' && <Layers className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-80" />}
              <div className="min-w-0">
                {ann.title && <span className="font-semibold mr-1.5">{ann.title}:</span>}
                <span className="opacity-90">{ann.text}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Optional Carbon Watermark */}
      {canvasStyle.watermark && (
        <div className="px-4 py-2 text-right text-[11px] opacity-45 font-mono border-t border-white/5">
          Yanpb CodeTransit · Carbon
        </div>
      )}
    </div>
  );
};
