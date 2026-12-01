import { useEffect, useState } from 'react';
import { useApp } from '../state/store';

/**
 * A picture of a blocks program made by the real Blockly renderer, so a template tile
 * looks exactly like the editor. The blocks are laid out once in a hidden workspace and
 * their drawing is copied out as an SVG; nothing here is editable.
 */
interface Snap {
  html: string;
}

/** The looks a picture of a block needs, copied onto each part so no page CSS is relied on. */
const LOOKS = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linejoin',
  'stroke-linecap',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'text-anchor',
  'dominant-baseline',
  'display',
] as const;

/**
 * Copies what each part of the live drawing looks like (colour, text, outline) onto the
 * copy as SVG attributes. Blockly styles its blocks with page-wide CSS, which does not
 * follow a copy of the drawing; without this the text and fields lose their colours.
 */
function freezeStyles(from: Element, to: Element): void {
  const a = [from, ...Array.from(from.querySelectorAll('*'))];
  const b = [to, ...Array.from(to.querySelectorAll('*'))];
  a.forEach((el, i) => {
    const target = b[i] as SVGElement | undefined;
    if (!target) return;
    const css = getComputedStyle(el);
    for (const p of LOOKS) {
      const v = css.getPropertyValue(p);
      // Attributes, not style="": the desktop app's security policy blocks inline styles in markup.
      if (v) target.setAttribute(p, v);
    }
    target.removeAttribute('class');
  });
}
const cache = new Map<string, Snap | null>();
/** Every picture uses one scale, so the blocks are the same size from tile to tile. */
const SCALE = 0.5;
let queue: Promise<unknown> = Promise.resolve();

async function render(text: string): Promise<Snap | null> {
  const [{ Blockly, blocklyTheme, registerBlocks, setDevices }, engine] = await Promise.all([
    import('../blocks/blockly'),
    import('@viq/blocks-engine'),
  ]);
  const parsed = engine.parseBlocksDoc(text);
  if (!parsed.ok) return null;
  registerBlocks();
  setDevices(parsed.doc.devices);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-4000px;top:0;width:900px;height:700px';
  document.body.appendChild(host);
  const theme = useApp.getState().theme;
  const ws = Blockly.inject(host, {
    renderer: 'zelos',
    media: 'blockly-media/',
    theme: theme ? blocklyTheme(theme) : undefined,
    zoom: { startScale: 1 },
    sounds: false,
    readOnly: true,
  });
  try {
    Blockly.serialization.workspaces.load(parsed.doc.workspace, ws);
    await Blockly.renderManagement.finishQueuedRenders();
    const box = ws.getBlocksBoundingBox();
    const pad = 10;
    const x = box.left - pad;
    const y = box.top - pad;
    const w = box.right - box.left + pad * 2;
    const h = box.bottom - box.top + pad * 2;
    if (!(w > pad * 2 && h > pad * 2)) return null;
    const source = ws.getCanvas();
    const canvas = source.cloneNode(true) as SVGGElement;
    canvas.removeAttribute('transform');
    freezeStyles(source, canvas);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', String(Math.round(w * SCALE)));
    svg.setAttribute('height', String(Math.round(h * SCALE)));
    svg.appendChild(canvas);
    return { html: svg.outerHTML };
  } finally {
    ws.dispose();
    host.remove();
  }
}

export function BlocksSnapshot({ text }: { text: string }) {
  const themeId = useApp((s) => s.theme?.id ?? '');
  const key = `${themeId}\n${text}`;
  const [snap, setSnap] = useState<Snap | null | undefined>(() => cache.get(key));
  useEffect(() => {
    if (cache.has(key)) {
      setSnap(cache.get(key));
      return;
    }
    let live = true;
    queue = queue
      // A tile that has already gone (the person opened a project) is not drawn: a hidden
      // Blockly workspace should never be built while the real editor is opening.
      .then(() => (live ? render(text) : undefined))
      .catch(() => null)
      .then((s) => {
        if (s === undefined) return;
        cache.set(key, s);
        if (live) setSnap(s);
      });
    return () => {
      live = false;
    };
  }, [key, text]);
  if (!snap) return null;
  return (
    <span
      className="blocks-snapshot"
      // The markup is copied from our own hidden Blockly workspace, never from a file's text.
      dangerouslySetInnerHTML={{ __html: snap.html }}
    />
  );
}
