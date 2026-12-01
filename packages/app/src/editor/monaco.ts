/**
 * The Monaco build used by the editor: the core API, the editing features a
 * VS Code user expects, and Python. Monaco's language services for
 * TypeScript, CSS, JSON and HTML are left out; they are most of its size.
 *
 * This module is only loaded when a file is opened.
 */
import * as monaco from 'monaco-editor/editor/editor.api';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

import 'monaco-editor/features/codicon/register';
import 'monaco-editor/features/codeEditor/register';
import 'monaco-editor/features/bracketMatching/register';
import 'monaco-editor/features/caretOperations/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/codeAction/register';
import 'monaco-editor/features/comment/register';
import 'monaco-editor/features/contextmenu/register';
import 'monaco-editor/features/cursorUndo/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/folding/register';
import 'monaco-editor/features/fontZoom/register';
import 'monaco-editor/features/format/register';
import 'monaco-editor/features/gotoLine/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/indentation/register';
import 'monaco-editor/features/inPlaceReplace/register';
import 'monaco-editor/features/lineSelection/register';
import 'monaco-editor/features/linesOperations/register';
import 'monaco-editor/features/links/register';
import 'monaco-editor/features/multicursor/register';
import 'monaco-editor/features/parameterHints/register';
import 'monaco-editor/features/quickCommand/register';
import 'monaco-editor/features/smartSelect/register';
import 'monaco-editor/features/snippet/register';
import 'monaco-editor/features/stickyScroll/register';
import 'monaco-editor/features/suggest/register';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/features/toggleTabFocusMode/register';
import 'monaco-editor/features/tokenization/register';
import 'monaco-editor/features/unicodeHighlighter/register';
import 'monaco-editor/features/wordHighlighter/register';
import 'monaco-editor/features/wordOperations/register';
import 'monaco-editor/features/wordPartOperations/register';
import 'monaco-editor/languages/definitions/python/register';

import {
  analyze,
  complete,
  hoverAt,
  quickFixes,
  signatureAt,
  type CompletionKind,
} from '@viq/vex-gen2';
import { toHex, type ResolvedTheme } from '@viq/themes';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

export { monaco };

const KIND: Record<CompletionKind, monaco.languages.CompletionItemKind> = {
  method: monaco.languages.CompletionItemKind.Method,
  property: monaco.languages.CompletionItemKind.Property,
  function: monaco.languages.CompletionItemKind.Function,
  class: monaco.languages.CompletionItemKind.Class,
  constant: monaco.languages.CompletionItemKind.Constant,
  variable: monaco.languages.CompletionItemKind.Variable,
  module: monaco.languages.CompletionItemKind.Module,
  enum: monaco.languages.CompletionItemKind.Enum,
  snippet: monaco.languages.CompletionItemKind.Snippet,
};

let providersRegistered = false;

/**
 * VEX IQ language help for Python files: completions, signature help and
 * hover, all from the verified API data in @viq/vex-gen2.
 */
export function registerVexLanguage(): void {
  if (providersRegistered) return;
  providersRegistered = true;

  monaco.languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.', '(', ',', ' '],
    provideCompletionItems(model, position) {
      const offset = model.getOffsetAt(position);
      const word = model.getWordUntilPosition(position);
      const lineBefore = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      // Replace a partly typed dotted value (e.g. "Ports.PO") as a whole.
      const dotted = /([A-Za-z_]\w*\.)\w*$/.exec(lineBefore);
      const items = complete(model.getValue(), offset);
      return {
        suggestions: items.map((c) => {
          const replacesDotted = dotted && c.label.startsWith(dotted[1]!);
          const startColumn = replacesDotted
            ? position.column - dotted![0].length
            : word.startColumn;
          return {
            label: c.label,
            kind: KIND[c.kind],
            insertText: c.insert,
            insertTextRules: c.snippet
              ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
              : undefined,
            detail: c.detail,
            documentation: c.docs ? { value: `[VEX IQ Python reference](${c.docs})` } : undefined,
            sortText: `${c.rank}_${c.label}`,
            range: new monaco.Range(
              position.lineNumber,
              startColumn,
              position.lineNumber,
              word.endColumn,
            ),
          };
        }),
      };
    },
  });

  monaco.languages.registerSignatureHelpProvider('python', {
    signatureHelpTriggerCharacters: ['(', ','],
    signatureHelpRetriggerCharacters: [','],
    provideSignatureHelp(model, position) {
      const sig = signatureAt(model.getValue(), model.getOffsetAt(position));
      if (!sig) return null;
      return {
        value: {
          signatures: [
            {
              label: sig.label,
              documentation: { value: `[VEX IQ Python reference](${sig.docs})` },
              parameters: sig.params.map((p) => ({
                label: p.label,
                documentation: p.documentation,
              })),
            },
          ],
          activeSignature: 0,
          activeParameter: Math.max(0, sig.active),
        },
        dispose() {},
      };
    },
  });

  registerQuickFixes();

  monaco.languages.registerHoverProvider('python', {
    provideHover(model, position) {
      const h = hoverAt(model.getValue(), model.getOffsetAt(position));
      if (!h) return null;
      const a = model.getPositionAt(h.from);
      const b = model.getPositionAt(h.to);
      return {
        range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
        contents: [{ value: h.contents }],
      };
    },
  });
}

/** Fixes the checker computed, by model and `code:from:to`, so the code-action provider can offer them. */
const FIXES = new Map<
  string,
  Map<string, NonNullable<ReturnType<typeof analyze>[number]['fix']>>
>();

/** Diagnostics shown faded rather than underlined: code that does nothing. */
const FADED = new Set(['unused-variable', 'unreachable', 'duplicate-function']);

/** One-click fixes for the problems the VEX checks find. */
function registerQuickFixes(): void {
  monaco.languages.registerCodeActionProvider('python', {
    provideCodeActions(model, _range, context) {
      const actions: monaco.languages.CodeAction[] = [];
      for (const marker of context.markers) {
        if (marker.source !== 'VEX IQ Studio') continue;
        const from = model.getOffsetAt({
          lineNumber: marker.startLineNumber,
          column: marker.startColumn,
        });
        const to = model.getOffsetAt({
          lineNumber: marker.endLineNumber,
          column: marker.endColumn,
        });
        const code = typeof marker.code === 'string' ? marker.code : '';
        // A fix the checker worked out itself (e.g. adding `global`), else one derived from the message.
        const own = FIXES.get(model.uri.toString())?.get(`${code}:${from}:${to}`);
        for (const fix of own
          ? [own]
          : quickFixes({
              from,
              to,
              code,
              message: marker.message,
              severity: 'warning',
            })) {
          const a = model.getPositionAt(fix.from);
          const b = model.getPositionAt(fix.to);
          actions.push({
            title: fix.title,
            kind: 'quickfix',
            diagnostics: [marker],
            isPreferred: fix.preferred,
            edit: {
              edits: [
                {
                  resource: model.uri,
                  versionId: model.getVersionId(),
                  textEdit: {
                    range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
                    text: fix.text,
                  },
                },
              ],
            },
          });
        }
      }
      return { actions, dispose() {} };
    },
  });
}

const SEVERITY = {
  error: monaco.MarkerSeverity.Error,
  warning: monaco.MarkerSeverity.Warning,
  info: monaco.MarkerSeverity.Info,
} as const;

export interface ProblemCounts {
  errors: number;
  warnings: number;
}

/** Checks a Python model and shows the results as underlines. Returns the counts. */
export function validateModel(model: monaco.editor.ITextModel): ProblemCounts {
  if (model.getLanguageId() !== 'python') {
    monaco.editor.setModelMarkers(model, 'vex', []);
    return { errors: 0, warnings: 0 };
  }
  const diagnostics = analyze(model.getValue());
  const fixes = new Map<string, NonNullable<(typeof diagnostics)[number]['fix']>>();
  for (const d of diagnostics) if (d.fix) fixes.set(`${d.code}:${d.from}:${d.to}`, d.fix);
  FIXES.set(model.uri.toString(), fixes);
  monaco.editor.setModelMarkers(
    model,
    'vex',
    diagnostics.map((d) => {
      const a = model.getPositionAt(d.from);
      const b = model.getPositionAt(d.to);
      return {
        severity: SEVERITY[d.severity],
        message: d.message,
        code: d.code,
        source: 'VEX IQ Studio',
        ...(FADED.has(d.code) ? { tags: [monaco.MarkerTag.Unnecessary] } : {}),
        startLineNumber: a.lineNumber,
        startColumn: a.column,
        endLineNumber: b.lineNumber,
        endColumn: b.column,
      };
    }),
  );
  return {
    errors: diagnostics.filter((d) => d.severity === 'error').length,
    warnings: diagnostics.filter((d) => d.severity === 'warning').length,
  };
}

const hex = (c: string, fallback: string) => toHex(c) ?? fallback;
const bare = (c: string) => hex(c, '#000000').slice(1);

/** Builds a Monaco theme from the app's resolved theme tokens and applies it. */
export function applyEditorTheme(theme: ResolvedTheme): void {
  const e = theme.editor;
  const fg = hex(e['editor.foreground'], '#d4d4d4');
  monaco.editor.defineTheme('viq', {
    base: theme.appearance === 'dark' ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: '', foreground: bare(fg) },
      { token: 'keyword', foreground: bare(e['syntax.keyword']) },
      { token: 'string', foreground: bare(e['syntax.string']) },
      { token: 'string.escape', foreground: bare(e['syntax.number']) },
      { token: 'number', foreground: bare(e['syntax.number']) },
      { token: 'comment', foreground: bare(e['syntax.comment']), fontStyle: 'italic' },
      { token: 'identifier', foreground: bare(e['syntax.variable']) },
      { token: 'delimiter', foreground: bare(e['syntax.operator']) },
      { token: 'tag', foreground: bare(e['syntax.function']) },
      { token: 'type', foreground: bare(e['syntax.type']) },
    ],
    colors: {
      'editor.background': hex(e['editor.background'], '#1e1e1e'),
      'editor.foreground': fg,
      'editor.selectionBackground': hex(e['editor.selection'], '#264f78'),
      'editor.lineHighlightBackground': hex(e['editor.activeLine'], '#2a2d2e'),
      'editor.lineHighlightBorder': hex(e['editor.activeLine'], '#2a2d2e'),
      'editorCursor.foreground': hex(e['editor.cursor'], '#aeafad'),
      'editorLineNumber.foreground': hex(e['editor.lineNumber'], '#858585'),
      'editorLineNumber.activeForeground': fg,
      'editorGutter.background': hex(e['editor.background'], '#1e1e1e'),
      'editorWidget.background': hex(theme.app.surfaceElevated, '#252526'),
      'editorWidget.border': hex(theme.app.border, '#454545'),
      'editorSuggestWidget.background': hex(theme.app.surfaceElevated, '#252526'),
      'editorSuggestWidget.border': hex(theme.app.border, '#454545'),
      'editorSuggestWidget.selectedBackground': hex(theme.app.accent, '#04395e'),
      'editorSuggestWidget.selectedForeground': hex(theme.app.accentForeground, '#ffffff'),
      'editorHoverWidget.background': hex(theme.app.surfaceElevated, '#252526'),
      'editorHoverWidget.border': hex(theme.app.border, '#454545'),
      focusBorder: hex(theme.app.focus, '#007fd4'),
      'scrollbarSlider.background': hex(theme.app.foregroundMuted, '#79797966').slice(0, 7) + '40',
      'scrollbarSlider.hoverBackground':
        hex(theme.app.foregroundMuted, '#646464b3').slice(0, 7) + '70',
      'scrollbarSlider.activeBackground':
        hex(theme.app.foregroundMuted, '#bfbfbf66').slice(0, 7) + '90',
      'minimap.background': hex(e['editor.background'], '#1e1e1e'),
      'editorError.foreground': hex(theme.app.error, '#f14c4c'),
      'editorWarning.foreground': hex(theme.app.warning, '#cca700'),
      'editorInfo.foreground': hex(theme.app.info, '#3794ff'),
    },
  });
  monaco.editor.setTheme('viq');
}
