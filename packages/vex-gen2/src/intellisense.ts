import { SNIPPETS } from './snippets';
import {
  MODEL,
  elementType,
  formatSignature,
  resolveCallable,
  symbolTable,
  typeOfPath,
  type Callable,
  type Member,
} from './model';

export type CompletionKind =
  | 'method'
  | 'property'
  | 'function'
  | 'class'
  | 'constant'
  | 'variable'
  | 'module'
  | 'enum'
  | 'snippet';

export interface Completion {
  label: string;
  kind: CompletionKind;
  /** Inserted text; may use Monaco snippet syntax when `snippet` is true. */
  insert: string;
  snippet: boolean;
  detail: string;
  docs?: string;
  /** Lower sorts first. */
  rank: number;
}

/** Where the cursor is, with strings and comments on the current line taken into account. */
function lineState(linePrefix: string): 'code' | 'string' | 'comment' {
  let quote: string | null = null;
  for (let i = 0; i < linePrefix.length; i++) {
    const ch = linePrefix[i]!;
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#') return 'comment';
  }
  return quote ? 'string' : 'code';
}

/** The innermost unclosed call before `offset`: its callee path and the argument index. */
export function callContext(
  text: string,
  offset: number,
): { callee: string; index: number; keyword?: string } | undefined {
  let depth = 0;
  let commas = 0;
  const start = Math.max(0, offset - 2000);
  for (let i = offset - 1; i >= start; i--) {
    const ch = text[i]!;
    if (ch === '\n' && depth === 0 && !/[,(\\]\s*$/.test(text.slice(start, i))) {
      // A new statement started; stop unless the line continues an argument list.
      const prevLine = text.slice(text.lastIndexOf('\n', i - 1) + 1, i);
      if (!/[,(]\s*$/.test(prevLine)) return undefined;
    }
    if (ch === ')' || ch === ']' || ch === '}') depth++;
    else if (ch === '(' || ch === '[' || ch === '{') {
      if (depth === 0) {
        if (ch !== '(') return undefined;
        const m = /([A-Za-z_][\w.]*)\s*$/.exec(text.slice(Math.max(0, i - 200), i));
        if (!m) return undefined;
        const argText = text.slice(i + 1, offset);
        const kw = /(?:^|,)\s*([A-Za-z_]\w*)\s*=\s*[^,=]*$/.exec(argText);
        return { callee: m[1]!, index: commas, ...(kw ? { keyword: kw[1]! } : {}) };
      }
      depth--;
    } else if (ch === ',' && depth === 0) commas++;
  }
  return undefined;
}

function memberCompletion(m: Member, rank = 1): Completion {
  if (m.kind === 'property') {
    return {
      label: m.name,
      kind: 'property',
      insert: m.name,
      snippet: false,
      detail: `${m.owner}.${m.name}: ${m.type}`,
      docs: m.docs,
      rank,
    };
  }
  return callableCompletion(m, rank);
}

function callableCompletion(c: Callable, rank = 1): Completion {
  const required = c.params.filter((p) => !p.optional);
  const snippet = `${c.name}(${required.map((p, i) => `\${${i + 1}:${p.name}}`).join(', ')})`;
  return {
    label: c.name,
    kind: c.kind === 'constructor' ? 'class' : c.kind === 'function' ? 'function' : 'method',
    insert: snippet,
    snippet: true,
    detail: formatSignature(c, c.kind === 'method' ? `${c.owner}.` : ''),
    docs: c.docs,
    rank,
  };
}

/** Completions at `offset` in `text`. */
export function complete(text: string, offset: number): Completion[] {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const linePrefix = text.slice(lineStart, offset);
  if (lineState(linePrefix) !== 'code') return [];
  const symbols = symbolTable(text);

  // After a dot: members of a known object, or values of a VEX enum.
  const member = /([A-Za-z_][\w.]*(?:\[[^\]\n]*\][\w.]*)*)\.(\w*)$/.exec(linePrefix);
  if (member) {
    const path = member[1]!;
    const enumValues = MODEL.enums.get(path);
    if (enumValues) {
      return [...enumValues].map((v) => ({
        label: v,
        kind: 'constant' as const,
        insert: v,
        snippet: false,
        detail: `${path}.${v}`,
        rank: 1,
      }));
    }
    const cls = MODEL.classes.get(typeOfPath(path, symbols) ?? '');
    return cls ? [...cls.members.values()].map((m) => memberCompletion(m)) : [];
  }
  if (/\.\s*$/.test(linePrefix) || /\d\.\w*$/.test(linePrefix)) return [];

  const out: Completion[] = [];

  // Inside a call: the values the reference lists for this parameter come first.
  const ctx = callContext(text, offset);
  if (ctx) {
    const call = resolveCallable(ctx.callee, symbols);
    const param = call
      ? ctx.keyword
        ? call.params.find((p) => p.name === ctx.keyword)
        : call.params[Math.min(ctx.index, call.params.length - 1)]
      : undefined;
    for (const v of param?.values ?? []) {
      out.push({
        label: v,
        kind: 'constant',
        insert: v,
        snippet: false,
        detail: `${param!.name} for ${call!.name}`,
        rank: 0,
      });
    }
    if (call?.kind !== 'method' && param?.name === 'smartport') {
      for (const p of MODEL.enums.get('Ports')!) {
        out.push({
          label: `Ports.${p}`,
          kind: 'constant',
          insert: `Ports.${p}`,
          snippet: false,
          detail: 'Smart Port',
          rank: 0,
        });
      }
    }
  }

  for (const [name, type] of symbols) {
    out.push({
      label: name,
      kind: 'variable',
      insert: name,
      snippet: false,
      detail: type,
      rank: 2,
    });
  }
  for (const f of MODEL.functions.values()) out.push(callableCompletion(f, 3));
  for (const c of MODEL.constructors.values()) out.push(callableCompletion(c, 4));
  for (const ns of MODEL.enums.keys())
    out.push({
      label: ns,
      kind: 'enum',
      insert: ns,
      snippet: false,
      detail: 'VEX constants',
      rank: 5,
    });
  for (const c of MODEL.constants)
    out.push({
      label: c,
      kind: 'constant',
      insert: c,
      snippet: false,
      detail: 'VEX constant',
      rank: 6,
    });
  // Snippets, only where a statement can start (not inside a call or after other code).
  if (!ctx && /^\s*[A-Za-z_ ]*$/.test(linePrefix)) {
    for (const sn of SNIPPETS) {
      out.push({
        label: sn.prefix,
        kind: 'snippet',
        insert: sn.body,
        snippet: true,
        detail: sn.title,
        rank: 7,
      });
    }
  }
  return out;
}

export interface SignatureInfo {
  label: string;
  params: { label: string; documentation: string }[];
  active: number;
  docs: string;
}

export function signatureAt(text: string, offset: number): SignatureInfo | undefined {
  const ctx = callContext(text, offset);
  if (!ctx) return undefined;
  const call = resolveCallable(ctx.callee, symbolTable(text));
  if (!call) return undefined;
  const prefix = call.kind === 'method' ? ctx.callee.slice(0, ctx.callee.lastIndexOf('.') + 1) : '';
  const params = call.params.map((p) => ({
    label: `${p.variadic ? '*' : ''}${p.name}${p.optional && !p.variadic ? '?' : ''}`,
    documentation: [
      p.optional ? 'Optional.' : '',
      p.values.length ? `One of: ${p.values.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' '),
  }));
  let active = ctx.keyword ? call.params.findIndex((p) => p.name === ctx.keyword) : ctx.index;
  const variadicAt = call.params.findIndex((p) => p.variadic);
  if (variadicAt >= 0 && active > variadicAt) active = variadicAt;
  return {
    label: `${prefix}${call.name}(${params.map((p) => p.label).join(', ')})`,
    params,
    active,
    docs: call.docs,
  };
}

export interface HoverInfo {
  from: number;
  to: number;
  /** Markdown. */
  contents: string;
}

function describeCallable(c: Callable, prefix: string): string {
  const lines = ['```python', formatSignature(c, prefix), '```'];
  const valued = c.params.filter((p) => p.values.length);
  for (const p of valued)
    lines.push(`- \`${p.name}\`: ${p.values.map((v) => `\`${v}\``).join(', ')}`);
  const optional = c.params.filter((p) => p.optional && !p.variadic).map((p) => `\`${p.name}\``);
  if (optional.length) lines.push('', `Optional: ${optional.join(', ')}`);
  lines.push('', `[VEX IQ Python reference](${c.docs})`);
  return lines.join('\n');
}

export function hoverAt(text: string, offset: number): HoverInfo | undefined {
  const isWord = (ch: string | undefined) => !!ch && /\w/.test(ch);
  let from = offset;
  let to = offset;
  while (isWord(text[from - 1])) from--;
  while (isWord(text[to])) to++;
  if (from === to) return undefined;
  let pathStart = from;
  for (;;) {
    if (text[pathStart - 1] !== '.') break;
    let at = pathStart - 2;
    // `objects[0].width`: step back over the brackets to the name before them.
    while (text[at] === ']') {
      const open = text.lastIndexOf('[', at);
      if (open === -1 || (text.indexOf('\n', open) !== -1 && text.indexOf('\n', open) < at)) break;
      at = open - 1;
    }
    if (!isWord(text[at])) break;
    pathStart = at + 1;
    while (isWord(text[pathStart - 1])) pathStart--;
  }
  const path = text.slice(pathStart, to);
  const word = text.slice(from, to);
  const symbols = symbolTable(text);
  const dot = path.lastIndexOf('.');

  if (dot > 0) {
    const owner = path.slice(0, dot);
    if (MODEL.enums.get(owner)?.has(word))
      return { from, to, contents: `\`${path}\` — VEX constant` };
    const ownerType = typeOfPath(owner, symbols);
    const m = ownerType ? MODEL.classes.get(ownerType)?.members.get(word) : undefined;
    if (m?.kind === 'property') {
      return {
        from,
        to,
        contents: `\`${owner}.${word}\`: ${m.type}\n\n[VEX IQ Python reference](${m.docs})`,
      };
    }
    if (m) return { from, to, contents: describeCallable(m, `${owner}.`) };
    return undefined;
  }
  const fn = MODEL.functions.get(word) ?? MODEL.constructors.get(word);
  if (fn) return { from, to, contents: describeCallable(fn, '') };
  const type = symbols.get(word);
  if (type) {
    const cls = MODEL.classes.get(elementType(type) ?? type);
    const shown = cls?.internal ? type.replace(cls.name, 'AI Vision object') : type;
    return {
      from,
      to,
      contents: `\`${word}\`: ${shown}${cls ? `\n\n[VEX IQ Python reference](${cls.docs})` : ''}`,
    };
  }
  if (MODEL.constants.has(word)) return { from, to, contents: `\`${word}\` — VEX constant` };
  return undefined;
}
