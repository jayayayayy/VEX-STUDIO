import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { COMMANDS, formatShortcut } from '../commands';
import {
  closeContextMenu,
  dismissToast,
  exitDelay,
  safely,
  setPaletteOpen,
} from '../state/actions';
import { useApp, type DialogRequest, type MenuItem } from '../state/store';
import { Icon, type IconName } from './Icon';
import { secretCommand } from './eggs';

/** Keeps Tab inside a modal and restores focus to the previous element when it closes. */
function useModalFocus(active: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus?.();
  }, [active]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current) return;
    const items = ref.current.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, [tabindex="0"]',
    );
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return { ref, onKeyDown };
}

function Dialog({ req, closing = false }: { req: DialogRequest; closing?: boolean }) {
  const titleId = useId();
  const messageId = useId();
  const errorId = useId();
  const [values, setValues] = useState(() =>
    Object.fromEntries((req.fields ?? []).map((f) => [f.name, f.initial])),
  );
  const [error, setError] = useState<string | null>(null);
  const focus = useModalFocus(true);
  const defaultButton = req.buttons.find((b) => b.kind) ?? req.buttons[0]!;
  // Destructive confirmations start on Cancel so Enter cannot delete by accident.
  const initialFocus =
    defaultButton.kind === 'danger' ? req.buttons.find((b) => !b.kind) : defaultButton;

  const press = (button: string) => {
    const problem = req.validate?.(values, button) ?? null;
    if (problem) return setError(problem);
    req.resolve({ button, values });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (defaultButton.kind !== 'danger') press(defaultButton.id);
  };

  return (
    <div
      className={closing ? 'backdrop closing' : 'backdrop'}
      inert={closing}
      onMouseDown={(e) => e.target === e.currentTarget && req.resolve(null)}
    >
      <div
        ref={focus.ref}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={req.message ? messageId : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            req.resolve(null);
          }
          focus.onKeyDown(e);
        }}
      >
        <form onSubmit={submit}>
          <h2 id={titleId}>{req.title}</h2>
          {req.message && <p id={messageId}>{req.message}</p>}
          {req.fields?.map((f, i) => {
            const id = `${titleId}-${f.name}`;
            const describedBy =
              [f.hint && `${id}-hint`, error && errorId].filter(Boolean).join(' ') || undefined;
            return (
              <div key={f.name} className="field">
                <label htmlFor={id}>{f.label}</label>
                {f.type === 'text' ? (
                  <input
                    id={id}
                    type="text"
                    value={values[f.name] ?? ''}
                    autoFocus={i === 0}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={describedBy}
                    onFocus={(e) =>
                      i === 0 && f.initial && !f.initial.endsWith('/') && e.currentTarget.select()
                    }
                    onChange={(e) => {
                      setValues({ ...values, [f.name]: e.target.value });
                      setError(null);
                    }}
                  />
                ) : (
                  <select
                    id={id}
                    value={values[f.name] ?? ''}
                    autoFocus={i === 0}
                    aria-describedby={describedBy}
                    onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  >
                    {f.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                )}
                {f.hint && <small id={`${id}-hint`}>{f.hint}</small>}
              </div>
            );
          })}
          {error && (
            <p id={errorId} className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-buttons">
            {req.buttons.map((b) => (
              <button
                key={b.id}
                type={b === defaultButton && b.kind !== 'danger' ? 'submit' : 'button'}
                className={b.kind ? `btn ${b.kind}` : 'btn'}
                autoFocus={!req.fields?.length && b === initialFocus}
                onClick={b === defaultButton && b.kind !== 'danger' ? undefined : () => press(b.id)}
              >
                {b.label}
              </button>
            ))}
          </div>
        </form>
      </div>
    </div>
  );
}

export function DialogHost() {
  const req = useApp((s) => s.dialog);
  // A closed dialog stays on screen for its exit animation, then goes.
  const [shown, setShown] = useState(req);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (req) {
      setShown(req);
      setClosing(false);
      return;
    }
    const wait = exitDelay();
    if (wait === 0) {
      setShown(null);
      return;
    }
    setClosing(true);
    const t = setTimeout(() => {
      setShown(null);
      setClosing(false);
    }, wait);
    return () => clearTimeout(t);
  }, [req]);
  // Keyed by request so each dialog starts with fresh field state.
  return shown ? <Dialog key={shown.title} req={shown} closing={closing} /> : null;
}

function Palette() {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const focus = useModalFocus(true);
  const listId = useId();
  const matches = useMemo(() => {
    const state = useApp.getState();
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = COMMANDS.filter(
      (c) =>
        c.id !== 'palette' &&
        (c.enabled?.(state) ?? true) &&
        words.every((w) => c.title.toLowerCase().includes(w)),
    );
    const secret = secretCommand(query);
    return secret ? [secret, ...found] : found;
  }, [query]);
  const active = Math.min(index, Math.max(0, matches.length - 1));

  const run = (i: number) => {
    const cmd = matches[i];
    if (!cmd) return;
    setPaletteOpen(false);
    safely(cmd.run)();
  };

  return (
    <div
      className="backdrop top"
      onMouseDown={(e) => e.target === e.currentTarget && setPaletteOpen(false)}
    >
      <div
        ref={focus.ref}
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setPaletteOpen(false);
          else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIndex((active + 1) % Math.max(1, matches.length));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndex((active - 1 + matches.length) % Math.max(1, matches.length));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            run(active);
          }
        }}
      >
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={matches[active] ? `cmd-${matches[active].id}` : undefined}
          aria-label="Search commands"
          placeholder="Type a command…"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
        />
        <ul id={listId} role="listbox" aria-label="Commands">
          {matches.map((c, i) => (
            <li
              key={c.id}
              id={`cmd-${c.id}`}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setIndex(i)}
              onClick={() => run(i)}
            >
              <span>{c.title}</span>
              {c.shortcut && <kbd>{formatShortcut(c.shortcut)}</kbd>}
            </li>
          ))}
          {matches.length === 0 && <li className="empty-state">No matching commands</li>}
        </ul>
      </div>
    </div>
  );
}

export function PaletteHost() {
  return useApp((s) => s.paletteOpen) ? <Palette /> : null;
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast ${t.kind}${t.leaving ? ' leaving' : ''}`}
          role={t.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{t.message}</span>
          <button
            className="icon-btn"
            aria-label="Dismiss message"
            onClick={() => dismissToast(t.id)}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  );
}

export type { MenuItem };

/**
 * A button that opens a menu anchored to it. The menu grows out of the
 * button, is fully keyboard operable, and closes on Escape, outside click or
 * choosing an item.
 */
export function MenuButton({
  label,
  items,
  className = 'tool-btn',
  icon = 'more',
}: {
  label: string;
  items: MenuItem[];
  className?: string;
  icon?: IconName;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  return (
    <>
      <button
        ref={button}
        className={className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        <Icon name={icon} />
      </button>
      {open && button.current && (
        <Menu
          id={menuId}
          anchor={button.current}
          label={label}
          items={items}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** Shows the right-click menu requested with `openContextMenu`. */
export function ContextMenuHost() {
  const menu = useApp((s) => s.contextMenu);
  if (!menu) return null;
  return (
    <Menu
      key={`${menu.x},${menu.y},${menu.label}`}
      point={{ x: menu.x, y: menu.y }}
      label={menu.label}
      items={menu.items}
      onClose={closeContextMenu}
    />
  );
}

export function Menu({
  id,
  anchor,
  point,
  align = 'end',
  label,
  items,
  onClose,
  onSideways,
}: {
  id?: string;
  /** The element the menu opens from. */
  anchor?: HTMLElement;
  /** Or a pointer position, for right-click menus. */
  point?: { x: number; y: number };
  /** Which edge of the anchor the menu lines up with. */
  align?: 'start' | 'end';
  label: string;
  items: MenuItem[];
  onClose: () => void;
  /** Left/Right arrow, for moving between the menus of a menu bar. */
  onSideways?: (dir: -1 | 1) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; origin: string } | null>(null);

  useLayoutEffect(() => {
    const menu = ref.current!;
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    const r = anchor
      ? anchor.getBoundingClientRect()
      : { left: point!.x, right: point!.x, top: point!.y, bottom: point!.y, width: 0 };
    const gap = anchor ? 4 : 0;
    const below = r.bottom + gap + h <= window.innerHeight - 8;
    const top = below ? r.bottom + gap : Math.max(8, r.top - gap - h);
    const wantLeft = !anchor || align === 'start' ? r.left : r.right - w;
    const left = Math.min(Math.max(8, wantLeft), window.innerWidth - w - 8);
    // Grow out of what opened the menu.
    const originX = anchor ? r.left + r.width / 2 - left : point!.x - left;
    setPos({ top, left, origin: `${originX}px ${below ? 0 : h}px` });
    menu.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus();
  }, [anchor, point, align]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor?.contains(t)) onClose();
    };
    const onBlur = () => onClose();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
    };
  }, [anchor, onClose]);

  const close = (refocus: boolean) => {
    onClose();
    if (refocus) anchor?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const list = [
      ...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? []),
    ];
    const i = list.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => list[(n + list.length) % list.length]?.focus();
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(list.length - 1);
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && onSideways)
      onSideways(e.key === 'ArrowLeft' ? -1 : 1);
    else if (e.key === 'Escape' || e.key === 'Tab') close(e.key === 'Escape');
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return createPortal(
    <div
      ref={ref}
      id={id}
      className="menu"
      role="menu"
      aria-label={label}
      style={
        pos
          ? { top: pos.top, left: pos.left, transformOrigin: pos.origin }
          : { visibility: 'hidden' }
      }
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <div key={item.id} role="none">
          {item.separated && <div className="menu-sep" role="separator" />}
          <button
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            tabIndex={-1}
            disabled={item.disabled}
            className={item.danger ? 'menu-item danger' : 'menu-item'}
            onClick={() => {
              close(false);
              safely(item.run)();
            }}
          >
            <span className="menu-icon" aria-hidden="true">
              {item.checked ? (
                <Icon name="check" size={14} />
              ) : (
                item.icon && <Icon name={item.icon} />
              )}
            </span>
            <span className="menu-label">{item.label}</span>
            {item.shortcut && <kbd className="menu-key">{formatShortcut(item.shortcut)}</kbd>}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
