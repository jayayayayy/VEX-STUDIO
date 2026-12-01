/**
 * The editor that currently has a file open (code or blocks), so menus and
 * commands can reach it without loading the editor modules themselves.
 */
import { useApp } from '../state/store';

export type EditorCommand =
  | 'undo'
  | 'redo'
  | 'find'
  | 'replace'
  | 'comment'
  | 'selectAll'
  | 'nextProblem'
  | 'cleanUp'
  | 'zoomFit'
  | 'zoomIn'
  | 'zoomOut';

export interface ActiveEditor {
  kind: 'code' | 'blocks' | 'flow';
  supports: readonly EditorCommand[];
  run: (cmd: EditorCommand) => void;
  /** Writes an edit that is still waiting its turn, so a save or copy sees it. */
  flush?: () => void;
}

let current: ActiveEditor | null = null;

export function setActiveEditor(editor: ActiveEditor): void {
  current = editor;
  useApp.setState({ editorKind: editor.kind });
}

export function clearActiveEditor(editor: ActiveEditor): void {
  if (current !== editor) return;
  current = null;
  useApp.setState({ editorKind: null });
}

export function editorSupports(cmd: EditorCommand): boolean {
  return current?.supports.includes(cmd) ?? false;
}

/** Makes the open editor hand over any edit it has not written yet. */
export function flushActiveEditor(): void {
  current?.flush?.();
}

export function runEditorCommand(cmd: EditorCommand): void {
  if (current?.supports.includes(cmd)) current.run(cmd);
}
