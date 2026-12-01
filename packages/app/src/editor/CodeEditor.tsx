import { useEffect, useRef } from 'react';
import { useApp } from '../state/store';
import { editFile, setPaletteOpen } from '../state/actions';
import {
  clearActiveEditor,
  setActiveEditor,
  type ActiveEditor,
  type EditorCommand,
} from './active';
import {
  applyEditorTheme,
  monaco,
  registerVexLanguage,
  validateModel,
  type ProblemCounts,
} from './monaco';

export type { ProblemCounts } from './monaco';

export interface CursorInfo {
  line: number;
  column: number;
  selected: number;
}

interface Props {
  /** Identifies the project, so each project keeps its own undo history per file. */
  projectId: string;
  path: string;
  language: 'python' | 'plaintext';
  onCursor?: (c: CursorInfo) => void;
  onProblems?: (p: ProblemCounts) => void;
}

/** One model per open file, kept while the project is open so undo history survives tab switches. */
const models = new Map<string, monaco.editor.ITextModel>();

function modelKey(projectId: string, path: string) {
  return `${projectId}:${path}`;
}

/** Drops models for files that are no longer open in this project, and all models of other projects. */
export function pruneModels(projectId: string | null, keep: readonly string[]): void {
  const wanted = new Set(keep.map((p) => (projectId ? modelKey(projectId, p) : '')));
  for (const [key, model] of models) {
    if (!wanted.has(key)) {
      model.dispose();
      models.delete(key);
    }
  }
}

function getModel(projectId: string, path: string, value: string, language: string) {
  const key = modelKey(projectId, path);
  let model = models.get(key);
  if (!model || model.isDisposed()) {
    model = monaco.editor.createModel(value, language);
    models.set(key, model);
  }
  return model;
}

export default function CodeEditor({ projectId, path, language, onCursor, onProblems }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const settings = useApp((s) => s.settings);
  const indentSize = useApp((s) => s.project?.manifest.settings.indentSize ?? 4);
  const theme = useApp((s) => s.theme);
  const content = useApp((s) => s.project?.contents[path]);
  const openFiles = useApp((s) => s.openFiles);
  const cursorCb = useRef(onCursor);
  cursorCb.current = onCursor;
  const problemsCb = useRef(onProblems);
  problemsCb.current = onProblems;

  // Create the editor once.
  useEffect(() => {
    if (!host.current) return;
    registerVexLanguage();
    const editor = monaco.editor.create(host.current, {
      automaticLayout: true,
      theme: 'viq',
      fontFamily: "ui-monospace, 'SF Mono', 'Cascadia Code', Menlo, Consolas, monospace",
      fontLigatures: false,
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorSmoothCaretAnimation: 'on',
      cursorBlinking: 'smooth',
      renderLineHighlight: 'all',
      padding: { top: 12, bottom: 12 },
      bracketPairColorization: { enabled: true },
      guides: { indentation: true, bracketPairs: 'active' },
      stickyScroll: { enabled: true },
      insertSpaces: true,
      detectIndentation: false,
      tabCompletion: 'on',
      quickSuggestions: { other: true, comments: false, strings: false },
      fixedOverflowWidgets: true,
    });
    editorRef.current = editor;
    const actionFor: Partial<Record<EditorCommand, string>> = {
      find: 'actions.find',
      replace: 'editor.action.startFindReplaceAction',
      comment: 'editor.action.commentLine',
      selectAll: 'editor.action.selectAll',
      nextProblem: 'editor.action.marker.next',
    };
    const handle: ActiveEditor = {
      kind: 'code',
      supports: ['undo', 'redo', 'find', 'replace', 'comment', 'selectAll', 'nextProblem'],
      run: (cmd) => {
        editor.focus();
        if (cmd === 'undo' || cmd === 'redo') editor.trigger('menu', cmd, null);
        else if (actionFor[cmd]) void editor.getAction(actionFor[cmd])?.run();
      },
    };
    setActiveEditor(handle);
    // Monaco treats Ctrl/Cmd+K as the start of a chord; in this app it opens the command palette.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => setPaletteOpen(true));
    const sub = editor.onDidChangeCursorSelection((e) => {
      const sel = e.selection;
      const model = editor.getModel();
      cursorCb.current?.({
        line: sel.positionLineNumber,
        column: sel.positionColumn,
        selected: model ? model.getValueInRange(sel).length : 0,
      });
    });
    return () => {
      sub.dispose();
      clearActiveEditor(handle);
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  // Show the active file's model.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = getModel(
      projectId,
      path,
      useApp.getState().project?.contents[path] ?? '',
      language,
    );
    if (editor.getModel() !== model) {
      editor.setModel(model);
      editor.focus();
    }
    const check = () => problemsCb.current?.(validateModel(model));
    check();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = model.onDidChangeContent(() => {
      editFile(path, model.getValue());
      // Check after a short pause in typing, so underlines do not flicker mid-word.
      clearTimeout(timer);
      timer = setTimeout(check, 250);
    });
    return () => {
      clearTimeout(timer);
      sub.dispose();
    };
  }, [projectId, path, language]);

  // Keep the model in step when content changes outside the editor (restore, rename).
  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model && content !== undefined && model.getValue() !== content) {
      model.pushEditOperations(
        [],
        [{ range: model.getFullModelRange(), text: content }],
        () => null,
      );
    }
  }, [content]);

  useEffect(() => {
    editorRef.current?.updateOptions({
      fontSize: settings.editorFontSize,
      lineHeight: settings.editorLineHeight,
      wordWrap: settings.wordWrap ? 'on' : 'off',
      minimap: { enabled: settings.minimap, renderCharacters: false, scale: 1 },
      tabSize: indentSize,
      ariaLabel: `Editing ${path}`,
    });
    editorRef.current?.getModel()?.updateOptions({ tabSize: indentSize, insertSpaces: true });
  }, [
    settings.editorFontSize,
    settings.editorLineHeight,
    settings.wordWrap,
    settings.minimap,
    indentSize,
    path,
  ]);

  useEffect(() => {
    if (theme) applyEditorTheme(theme);
  }, [theme]);

  // Free the undo history of closed tabs and of other projects.
  useEffect(() => pruneModels(projectId, openFiles), [projectId, openFiles]);

  return <div ref={host} className="code-editor" />;
}
