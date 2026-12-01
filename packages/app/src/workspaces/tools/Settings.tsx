import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { VEX_DOCS_URL } from '@viq/project-core';
import {
  availableThemes,
  loadBuiltinTheme,
  resolveWithBuiltin,
  type ResolvedTheme,
} from '@viq/themes';
import { COMMANDS, formatShortcut } from '../../commands';
import { getMarks } from '../../perf';
import { VERSION_CLICKS, playEgg } from '../../shell/eggs';
import { Icon } from '../../shell/Icon';
import {
  exportTheme,
  getPlatform,
  importTheme,
  openDocs,
  removeCustomTheme,
  updateSettings,
} from '../../state/actions';
import {
  DEFAULT_SETTINGS,
  customThemesOf,
  effectiveThemeId,
  themeChoice,
  type Settings,
} from '../../state/settings';
import { useApp } from '../../state/store';
import { APP_VERSION } from '../../version';
import { SegmentIndicator } from '../../shell/SegmentIndicator';
import { ThemeEditor } from './ThemeEditor';

function Group({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const id = useId();
  return (
    <section className="group" aria-labelledby={id}>
      <h2 id={id} className="group-heading">
        {title}
      </h2>
      <div className="group-body">{children}</div>
      {footer && <p className="group-footer">{footer}</p>}
    </section>
  );
}

function Row({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="row">
      <div className="row-text">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {hint && <small>{hint}</small>}
      </div>
      <div className="row-control">{children}</div>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      <SegmentIndicator />
      {options.map((o) => (
        <label key={o.value} className={o.value === value ? 'segment on' : 'segment'}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}

function Slider<K extends 'uiFontSize' | 'editorFontSize' | 'editorLineHeight'>(props: {
  name: K;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}) {
  const value = useApp((s) => s.settings[props.name]);
  const id = useId();
  return (
    <Row label={props.label} htmlFor={id}>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        aria-valuetext={`${value}${props.unit}`}
        onChange={(e) =>
          updateSettings({ [props.name]: Number(e.target.value) } as Partial<Settings>)
        }
      />
      <output className="value">
        {value}
        {props.unit}
      </output>
    </Row>
  );
}

/** The version number. Clicking it a few times has a surprise. */
function VersionValue({ kind }: { kind: string }) {
  const clicks = useRef(0);
  return (
    <button
      type="button"
      className="value egg-version"
      onClick={() => {
        if (++clicks.current < VERSION_CLICKS) return;
        clicks.current = 0;
        playEgg('robot');
      }}
    >
      {APP_VERSION} · {kind === 'desktop' ? 'Desktop' : 'Web'}
    </button>
  );
}

function ThemePicker({ value }: { value: string }) {
  const custom = useApp((st) => customThemesOf(st.settings));
  const list: { id: string; name: string; imported: boolean }[] = [
    ...availableThemes().map((t) => ({ ...t, imported: false })),
    ...custom.map((t) => ({ id: t.id, name: t.name, imported: true })),
  ];
  // Token data for the previews loads here, on the settings page only.
  const [themes, setThemes] = useState<Record<string, ResolvedTheme>>({});
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      ...availableThemes().map(async (t) => resolveWithBuiltin(await loadBuiltinTheme(t.id))),
      ...custom.map((t) => resolveWithBuiltin(t)),
    ]).then((all) => alive && setThemes(Object.fromEntries(all.map((t) => [t.id, t]))));
    return () => {
      alive = false;
    };
  }, [custom]);
  return (
    <>
      <div className="theme-grid" role="radiogroup" aria-label="Theme">
        {list.map((info) => {
          const t = themes[info.id];
          return (
            <label key={info.id} className={value === info.id ? 'theme-card on' : 'theme-card'}>
              <input
                type="radio"
                name="theme"
                value={info.id}
                checked={value === info.id}
                onChange={() => updateSettings(themeChoice(info.id))}
              />
              {/* A miniature window in the theme's own colours: sidebar, toolbar and a few lines of code. */}
              <span
                className="theme-thumb"
                aria-hidden="true"
                style={t && { background: t.app.background, borderColor: t.app.border }}
              >
                <span className="thumb-side" style={t && { background: t.app.surfaceSunken }}>
                  <i style={t && { background: t.app.accent }} />
                  <i style={t && { background: t.app.foregroundMuted }} />
                  <i style={t && { background: t.app.foregroundMuted }} />
                </span>
                <span
                  className="thumb-code"
                  style={t && { background: t.editor['editor.background'] }}
                >
                  <i style={t && { background: t.editor['syntax.keyword'], width: '40%' }} />
                  <i style={t && { background: t.editor['syntax.function'], width: '70%' }} />
                  <i style={t && { background: t.editor['syntax.string'], width: '55%' }} />
                  <i style={t && { background: t.editor['syntax.comment'], width: '35%' }} />
                </span>
              </span>
              <span className="theme-name">{info.name}</span>
              {info.imported && <span className="theme-tag">Imported</span>}
            </label>
          );
        })}
      </div>
      <div className="theme-actions">
        <button
          className="btn"
          disabled={!themes[value] || editing}
          onClick={() => setEditing(true)}
        >
          <Icon name="edit" size={14} /> Edit colours…
        </button>
        <button className="btn" onClick={() => void importTheme()}>
          <Icon name="upload" size={14} /> Import theme…
        </button>
        <button className="btn" onClick={() => void exportTheme(value)}>
          <Icon name="download" size={14} /> Export this theme…
        </button>
        {custom.some((t) => t.id === value) && (
          <button className="btn" onClick={() => removeCustomTheme(value)}>
            <Icon name="trash" size={14} /> Remove this theme
          </button>
        )}
      </div>
      {editing && themes[value] && (
        // Keyed by theme so switching themes starts a fresh edit.
        <ThemeEditor
          key={value}
          start={themes[value]}
          editsImported={custom.some((t) => t.id === value)}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

/** The VEX Events API key used by Compete. Stored only in this device's settings. */
function EventsKeyGroup() {
  const saved = useApp((s) => s.settings.eventsApiKey);
  const shared = Boolean(import.meta.env.VITE_VEX_EVENTS_PROXY_URL?.trim());
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const test = async (key: string) => {
    setBusy(true);
    setStatus(null);
    try {
      const { createEventsClient } = await import('@viq/vex-events');
      const seasons = await createEventsClient({ apiKey: () => key }).seasons();
      setStatus({
        ok: true,
        text: `Connected. ${seasons[0]?.name ?? 'VEX IQ seasons'} is available.`,
      });
      return true;
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group
      title="VEX Events"
      footer={
        shared
          ? 'Compete works out of the box through the VEX IQ Studio connection, which keeps its key on a server and shares answers between users. Add your own key to go straight to VEX Events instead; it is kept only on this device and sent only to events.vex.com.'
          : 'Compete uses your own VEX Events API key to show teams, events, rankings, skills and awards. The key is kept only on this device and is sent only to events.vex.com.'
      }
    >
      {!saved && shared && (
        <Row label="VEX IQ Studio connection" hint="Compete works without a key of your own.">
          <span className="value">In use</span>
        </Row>
      )}
      {saved ? (
        <Row label="API key" hint={`Saved · ends in …${saved.slice(-6)}`}>
          <div className="row-actions">
            <button className="btn" disabled={busy} onClick={() => void test(saved)}>
              {busy ? 'Testing…' : 'Test'}
            </button>
            <button
              className="btn"
              onClick={() => {
                updateSettings({ eventsApiKey: '' });
                setStatus(null);
              }}
            >
              Remove
            </button>
          </div>
        </Row>
      ) : (
        <Row
          label={shared ? 'Your own key (optional)' : 'API key'}
          htmlFor={id}
          hint="Create one on the VEX Events API page, then paste it here."
        >
          <form
            className="row-actions"
            onSubmit={async (e) => {
              e.preventDefault();
              const key = draft.trim();
              if (key && (await test(key))) {
                updateSettings({ eventsApiKey: key });
                setDraft('');
              }
            }}
          >
            <input
              id={id}
              type="password"
              className="key-input"
              placeholder="Paste key"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="btn primary" type="submit" disabled={!draft.trim() || busy}>
              {busy ? 'Checking…' : 'Save'}
            </button>
          </form>
        </Row>
      )}
      {status && (
        <div className="row">
          <p className={status.ok ? 'key-status ok' : 'key-status error'} role="status">
            {status.text}
          </p>
        </div>
      )}
      <div className="row">
        <button className="link-btn" onClick={() => openDocs('https://events.vex.com/api/v2')}>
          Get an API key from VEX Events <Icon name="external" size={13} />
        </button>
      </div>
    </Group>
  );
}

export function Main() {
  const s = useApp((st) => st.settings);
  const marks = getMarks();
  const platform = getPlatform();
  return (
    <div className="page settings">
      <header className="page-head">
        <div>
          <h1 className="large-title">Settings</h1>
          <p className="muted">Changes apply right away and are saved automatically.</p>
        </div>
      </header>

      <Group title="Appearance">
        <div className="row stacked">
          <ThemePicker value={effectiveThemeId(s)} />
        </div>
        <Row
          label="Seasonal themes"
          hint="Valentine’s in February, Spring in April, Halloween in October and Christmas in December. Pick another theme during one to skip just that season."
        >
          <Switch
            label="Seasonal themes"
            checked={s.seasonalThemes}
            onChange={(seasonalThemes) => updateSettings({ seasonalThemes, seasonSkipped: '' })}
          />
        </Row>
        <Row
          label="Liquid Glass"
          hint="A glass sidebar, toolbar and menus. Stays solid with High Contrast, or when your system asks for less transparency or more contrast."
        >
          <Switch
            label="Liquid Glass"
            checked={s.liquidGlass}
            onChange={(liquidGlass) => updateSettings({ liquidGlass })}
          />
        </Row>
        <Row label="Interface density">
          <Segmented
            label="Interface density"
            value={s.density}
            options={[
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'compact', label: 'Compact' },
            ]}
            onChange={(density) => updateSettings({ density })}
          />
        </Row>
        <Row label="Motion" hint="“System” follows your computer’s Reduce Motion setting.">
          <Segmented
            label="Motion"
            value={s.reducedMotion}
            options={[
              { value: 'system', label: 'System' },
              { value: 'on', label: 'Reduce' },
              { value: 'off', label: 'Full' },
            ]}
            onChange={(reducedMotion) => updateSettings({ reducedMotion })}
          />
        </Row>
        <Slider name="uiFontSize" label="Text size" min={12} max={18} step={1} unit="px" />
      </Group>

      <Group title="Editor">
        <Slider name="editorFontSize" label="Font size" min={10} max={28} step={1} unit="px" />
        <Slider name="editorLineHeight" label="Line height" min={1.2} max={2} step={0.1} unit="" />
        <Row label="Wrap long lines">
          <Switch
            label="Wrap long lines"
            checked={s.wordWrap}
            onChange={(wordWrap) => updateSettings({ wordWrap })}
          />
        </Row>
        <Row label="Show minimap" hint="The code overview at the right edge of the editor.">
          <Switch
            label="Show minimap"
            checked={s.minimap}
            onChange={(minimap) => updateSettings({ minimap })}
          />
        </Row>
        <div className="row">
          <button
            className="link-btn"
            onClick={() =>
              updateSettings({
                themeId: DEFAULT_SETTINGS.themeId,
                seasonalThemes: DEFAULT_SETTINGS.seasonalThemes,
                seasonSkipped: DEFAULT_SETTINGS.seasonSkipped,
                density: DEFAULT_SETTINGS.density,
                reducedMotion: DEFAULT_SETTINGS.reducedMotion,
                uiFontSize: DEFAULT_SETTINGS.uiFontSize,
                editorFontSize: DEFAULT_SETTINGS.editorFontSize,
                editorLineHeight: DEFAULT_SETTINGS.editorLineHeight,
                wordWrap: DEFAULT_SETTINGS.wordWrap,
                minimap: DEFAULT_SETTINGS.minimap,
              })
            }
          >
            Restore default appearance and editor settings
          </button>
        </div>
      </Group>

      <Group title="Compete">
        <Row
          label="Show Pinyin for Chinese names"
          hint="Adds the Latin-letter pronunciation after Chinese team, school and event names. It is how the name sounds, not a translation. Done on this device, nothing is sent anywhere."
        >
          <Switch
            label="Show Pinyin for Chinese names"
            checked={s.pinyinNames}
            onChange={(pinyinNames) => updateSettings({ pinyinNames })}
          />
        </Row>
      </Group>

      <EventsKeyGroup />

      <Group title="Keyboard shortcuts">
        {COMMANDS.filter((c) => c.shortcut).map((c) => (
          <div className="row" key={c.id}>
            <span className="row-text">
              <span>{c.title.replace(/…$/, '')}</span>
            </span>
            <kbd>{formatShortcut(c.shortcut!)}</kbd>
          </div>
        ))}
      </Group>

      <Group title="Help">
        <div className="row">
          <button className="link-btn" onClick={() => openDocs(VEX_DOCS_URL)}>
            VEX IQ (2nd gen) Python API reference <Icon name="external" size={13} />
          </button>
        </div>
      </Group>

      <Group
        title="About"
        footer="Independent open-source project. Not affiliated with or endorsed by VEX Robotics or Innovation First. This app does not compile programs or talk to a Brain; use VEXcode IQ for that."
      >
        <Row label="Version">
          <VersionValue kind={platform.kind} />
        </Row>
        <Row label="Storage" hint={platform.storageDescription}>
          <span />
        </Row>
        <details className="row stacked">
          <summary>Startup timings</summary>
          <table className="timings">
            <tbody>
              {Object.entries(marks).map(([name, ms]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Group>
    </div>
  );
}
