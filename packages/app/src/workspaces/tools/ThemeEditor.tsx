import { useEffect, useMemo, useState } from 'react';
import {
  APP_TOKENS,
  COLOR_PATTERN,
  EDITOR_TOKENS,
  contrastRatio,
  toHex,
  type AppToken,
  type EditorToken,
  type ResolvedTheme,
  type ThemeFile,
} from '@viq/themes';
import { Icon } from '../../shell/Icon';
import { SegmentIndicator } from '../../shell/SegmentIndicator';
import { endThemePreview, previewTheme, saveEditedTheme, toast } from '../../state/actions';

type Token = AppToken | EditorToken;

const LABELS: Record<Token, string> = {
  background: 'Background',
  surface: 'Panels',
  surfaceElevated: 'Menus and popups',
  surfaceSunken: 'Sidebar and inputs',
  foreground: 'Text',
  foregroundMuted: 'Secondary text',
  accent: 'Accent colour',
  accentForeground: 'Text on accent',
  border: 'Borders',
  focus: 'Focus ring',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
  info: 'Information',
  'editor.background': 'Editor background',
  'editor.foreground': 'Code text',
  'editor.selection': 'Selection',
  'editor.cursor': 'Cursor',
  'editor.lineNumber': 'Line numbers',
  'editor.activeLine': 'Current line',
  'syntax.keyword': 'Keywords',
  'syntax.string': 'Strings',
  'syntax.number': 'Numbers',
  'syntax.comment': 'Comments',
  'syntax.function': 'Functions',
  'syntax.variable': 'Variables',
  'syntax.operator': 'Operators',
  'syntax.type': 'Types',
};

/** Pairs that must stay readable, with the WCAG AA ratio for normal text. */
const READABILITY: { label: string; fg: Token; bg: Token }[] = [
  { label: 'Text on the window', fg: 'foreground', bg: 'background' },
  { label: 'Text on panels', fg: 'foreground', bg: 'surface' },
  { label: 'Secondary text', fg: 'foregroundMuted', bg: 'background' },
  { label: 'Text on accent buttons', fg: 'accentForeground', bg: 'accent' },
  { label: 'Errors', fg: 'error', bg: 'background' },
  { label: 'Code text', fg: 'editor.foreground', bg: 'editor.background' },
  { label: 'Comments', fg: 'syntax.comment', bg: 'editor.background' },
  { label: 'Keywords', fg: 'syntax.keyword', bg: 'editor.background' },
  { label: 'Strings', fg: 'syntax.string', bg: 'editor.background' },
];
const AA = 4.5;

const valueOf = (t: ResolvedTheme | Draft, token: Token): string =>
  (APP_TOKENS as readonly string[]).includes(token)
    ? t.app[token as AppToken]!
    : t.editor[token as EditorToken]!;

interface Draft {
  id: string;
  name: string;
  appearance: 'dark' | 'light';
  app: Record<AppToken, string>;
  editor: Record<EditorToken, string>;
}

const toFile = (d: Draft): ThemeFile => ({
  format: 'viq-theme',
  formatVersion: 1,
  id: d.id,
  name: d.name.trim(),
  appearance: d.appearance,
  app: d.app,
  editor: d.editor,
});

/**
 * Edit every colour of a theme with the whole app as the live preview.
 * Nothing is kept until Save; Cancel (or leaving) restores the saved theme.
 */
export function ThemeEditor({
  start,
  editsImported,
  onClose,
}: {
  /** The theme being edited, with every colour filled in. */
  start: ResolvedTheme;
  /** True when `start` is an imported theme, which can be updated in place. */
  editsImported: boolean;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => ({
    id: start.id,
    name: editsImported ? start.name : `${start.name} (custom)`,
    appearance: start.appearance,
    app: { ...start.app },
    editor: { ...start.editor },
  }));
  const [problem, setProblem] = useState<string | null>(null);

  // Live preview: every change shows in the whole app straight away.
  useEffect(() => {
    void previewTheme(toFile({ ...draft, name: draft.name.trim() || 'Preview' }));
  }, [draft]);
  // Leaving the editor in any way puts the saved theme back (a no-op after Save).
  useEffect(() => () => endThemePreview(), []);

  const set = (token: Token, value: string) =>
    setDraft((d) =>
      (APP_TOKENS as readonly string[]).includes(token)
        ? { ...d, app: { ...d.app, [token]: value } }
        : { ...d, editor: { ...d.editor, [token]: value } },
    );

  const checks = useMemo(
    () =>
      READABILITY.map((r) => ({
        ...r,
        ratio: contrastRatio(valueOf(draft, r.fg), valueOf(draft, r.bg)),
      })),
    [draft],
  );
  const weak = checks.filter((c) => c.ratio !== null && c.ratio < AA);
  const changed = (token: Token) => valueOf(draft, token) !== valueOf(start, token);

  const save = (mode: 'replace' | 'new') => {
    if (!draft.name.trim()) return setProblem('Give the theme a name.');
    const message = saveEditedTheme(toFile(draft), mode);
    if (message) return setProblem(message);
    toast(`Saved "${draft.name.trim()}".`);
    onClose();
  };

  return (
    <section className="theme-editor" aria-label="Theme editor">
      <header className="theme-editor-head">
        <label className="theme-editor-name">
          <span className="muted small">Theme name</span>
          <input
            value={draft.name}
            maxLength={64}
            onChange={(e) => {
              setProblem(null);
              setDraft({ ...draft, name: e.target.value });
            }}
          />
        </label>
        <div className="theme-editor-appearance">
          <span className="muted small">Based on</span>
          <div className="segmented" role="radiogroup" aria-label="Light or dark">
            <SegmentIndicator />
            {(['dark', 'light'] as const).map((a) => (
              <label key={a} className={draft.appearance === a ? 'segment on' : 'segment'}>
                <input
                  type="radio"
                  name="appearance"
                  checked={draft.appearance === a}
                  onChange={() => setDraft({ ...draft, appearance: a })}
                />
                <span>{a === 'dark' ? 'Dark' : 'Light'}</span>
              </label>
            ))}
          </div>
        </div>
      </header>

      <div className="theme-editor-cols">
        <ColorGroup
          title="Interface"
          tokens={APP_TOKENS}
          draft={draft}
          changed={changed}
          set={set}
          reset={(t) => set(t, valueOf(start, t))}
        />
        <ColorGroup
          title="Code editor"
          tokens={EDITOR_TOKENS}
          draft={draft}
          changed={changed}
          set={set}
          reset={(t) => set(t, valueOf(start, t))}
        />
      </div>

      <div className="theme-readability" role="group" aria-label="Readability">
        <h3 className="group-heading">Readability</h3>
        <ul>
          {checks.map((c) => (
            <li
              key={c.label}
              className={c.ratio !== null && c.ratio < AA ? 'weak' : 'ok'}
              title={`${c.label}: contrast ${c.ratio?.toFixed(1) ?? '?'} to 1 (4.5 or more reads comfortably)`}
            >
              <Icon name={c.ratio !== null && c.ratio < AA ? 'flag' : 'check'} size={12} />
              <span>{c.label}</span>
              <span className="muted small">{c.ratio?.toFixed(1) ?? '?'}:1</span>
            </li>
          ))}
        </ul>
        {weak.length > 0 && (
          <p className="small muted">
            {weak.length === 1 ? 'One pair is' : `${weak.length} pairs are`} hard to read for some
            people. You can still save the theme.
          </p>
        )}
      </div>

      {problem && (
        <p className="field-error small" role="alert">
          {problem}
        </p>
      )}
      <div className="theme-editor-actions">
        {editsImported ? (
          <>
            <button className="btn primary" onClick={() => save('replace')}>
              Save changes
            </button>
            <button className="btn" onClick={() => save('new')}>
              Save as a copy
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={() => save('new')}>
            Save as a new theme
          </button>
        )}
        <button
          className="btn"
          onClick={() => {
            setProblem(null);
            setDraft((d) => ({ ...d, app: { ...start.app }, editor: { ...start.editor } }));
          }}
        >
          Reset colours
        </button>
        <span className="spacer" />
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function ColorGroup({
  title,
  tokens,
  draft,
  changed,
  set,
  reset,
}: {
  title: string;
  tokens: readonly Token[];
  draft: Draft;
  changed: (t: Token) => boolean;
  set: (t: Token, v: string) => void;
  reset: (t: Token) => void;
}) {
  return (
    <fieldset className="theme-colors">
      <legend className="group-heading">{title}</legend>
      {tokens.map((t) => (
        <ColorRow
          key={t}
          label={LABELS[t]}
          value={valueOf(draft, t)}
          changed={changed(t)}
          onChange={(v) => set(t, v)}
          onReset={() => reset(t)}
        />
      ))}
    </fieldset>
  );
}

function ColorRow({
  label,
  value,
  changed,
  onChange,
  onReset,
}: {
  label: string;
  value: string;
  changed: boolean;
  onChange: (v: string) => void;
  onReset: () => void;
}) {
  // The text box keeps what is typed; the theme only takes values that are valid colours.
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = COLOR_PATTERN.test(text.trim());
  const hex = toHex(value) ?? '#000000';
  return (
    <div className="color-row">
      <input
        type="color"
        aria-label={`${label} colour`}
        // The picker has no transparency, so any alpha on the colour is kept.
        value={hex.slice(0, 7)}
        onChange={(e) => onChange(e.target.value + (hex.length === 9 ? hex.slice(7) : ''))}
      />
      <span className="color-label">{label}</span>
      <input
        className={valid ? 'color-text' : 'color-text invalid'}
        aria-label={`${label} value`}
        aria-invalid={!valid}
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (COLOR_PATTERN.test(e.target.value.trim())) onChange(e.target.value.trim());
        }}
        onBlur={() => setText(value)}
      />
      <button
        className="icon-btn"
        aria-label={`Reset ${label}`}
        title="Back to the starting colour"
        disabled={!changed}
        onClick={onReset}
      >
        <Icon name="undo" size={13} />
      </button>
    </div>
  );
}
