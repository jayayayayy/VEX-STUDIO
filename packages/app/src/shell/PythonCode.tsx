/** Read-only Python with editor-like colouring, without loading the code editor. */

/** A few lines of real code, numbered like the editor. The tile's picture is the program itself. */
export function CodePreview({
  code,
  className = 'tile-code',
  label,
}: {
  code: string;
  className?: string;
  label?: string;
}) {
  const lines = code === '' ? [''] : code.split('\n');
  return (
    <pre
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      tabIndex={label ? 0 : undefined}
    >
      {lines.map((line, i) => (
        <span key={i} className="code-line">
          <span className="ln">{i + 1}</span>
          <span className="code-text">
            <PythonLine text={line} />
          </span>
        </span>
      ))}
    </pre>
  );
}

const PY_KEYWORDS = new Set(
  'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield'.split(
    ' ',
  ),
);

/** Minimal colouring for previews, so tiles read like the editor without loading it. */
export function PythonLine({ text }: { text: string }) {
  const parts: { t: string; c?: string }[] = [];
  const re =
    /(#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)(\s*\()?|([^\w"'#]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1]) parts.push({ t: m[1], c: 'c' });
    else if (m[2]) parts.push({ t: m[2], c: 's' });
    else if (m[3]) parts.push({ t: m[3], c: 'n' });
    else if (m[4]) {
      parts.push({
        t: m[4],
        c: PY_KEYWORDS.has(m[4]) ? 'k' : m[5] ? 'f' : /^[A-Z][A-Z_0-9]+$/.test(m[4]) ? 'n' : 'v',
      });
      if (m[5]) parts.push({ t: m[5] });
    } else parts.push({ t: m[0] });
    if (m[0] === '') re.lastIndex++;
  }
  return (
    <>
      {parts.map((p, i) => (
        <span key={i} className={p.c ? `tok-${p.c}` : undefined}>
          {p.t}
        </span>
      ))}
    </>
  );
}
