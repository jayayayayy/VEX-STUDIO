import { useEffect, useId, useRef, useState } from 'react';
import { formatShortcut } from '../commands';
import { Icon } from '../shell/Icon';

/**
 * What the keyboard does in the blocks editor. Every entry was tried in this
 * editor; Blockly 13 provides the keys, this only lists them.
 */
const GROUPS: { title: string; rows: [keys: string[], what: string][] }[] = [
  {
    title: 'Move around',
    rows: [
      [['Arrow keys'], 'Go to the next block, input or field'],
      [['W'], 'Go to the workspace'],
      [['T'], 'Go to the block categories, then arrows to choose'],
      [['Esc'], 'Step back, or close what is open'],
    ],
  },
  {
    title: 'Change blocks',
    rows: [
      [['Enter'], 'Edit a field. In the list, Enter takes a block and Enter again drops it'],
      [['D'], 'Copy the selected block'],
      [['X'], 'Pull the block out of the stack'],
      [['Delete'], 'Delete the selected block'],
      [[formatShortcut('mod+z'), formatShortcut('mod+shift+z')], 'Undo, redo'],
    ],
  },
];

/** A button that shows the keyboard shortcuts of the blocks editor in a small panel. */
export function KeyboardHelp() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <div className="kbd-help" ref={box}>
      <button
        className="tool-btn small"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        onClick={() => setOpen(!open)}
      >
        <Icon name="keyboard" size={16} />
      </button>
      {open && (
        <div className="kbd-panel" id={id} role="region" aria-label="Keyboard shortcuts">
          <p className="small muted">
            Click the workspace or press Tab to reach it, then use the keys below.
          </p>
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="group-heading">{g.title}</h3>
              <dl>
                {g.rows.map(([keys, what]) => (
                  <div key={what}>
                    <dt>
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
