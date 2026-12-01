import { CLASSES, DOCS_BASE, FUNCTIONS, SMART_PORTS } from './spec';

export interface Param {
  name: string;
  optional: boolean;
  /** Values the reference lists for this parameter, e.g. FORWARD, Color.RED. */
  values: string[];
  variadic: boolean;
}

export interface Callable {
  kind: 'method' | 'function' | 'constructor';
  name: string;
  params: Param[];
  /** The class this method belongs to, or the class a constructor creates. */
  owner?: string;
  /** What a call returns, when the reference says (`Type[]` is a tuple of Type). */
  returns?: string;
  docs: string;
}

export interface Property {
  kind: 'property';
  name: string;
  type: string;
  owner: string;
  docs: string;
}

export type Member = Callable | Property;

export interface ClassInfo {
  name: string;
  docs: string;
  members: Map<string, Member>;
  example?: string;
  /** A name this app made up for something the reference leaves unnamed. */
  internal?: boolean;
}

function parseParam(raw: string): Param {
  const [left, values = ''] = raw.split('=');
  const variadic = left!.startsWith('*');
  const optional = left!.endsWith('?');
  return {
    name: left!.replace(/^\*/, '').replace(/\?$/, ''),
    optional: optional || variadic,
    values: values ? values.split('/').map((v) => v.replace(/^COLOR\./, 'Color.')) : [],
    variadic,
  };
}

/** Parses `name(a, b?=X/Y) -> Type` into a name, parameters and the optional return type. */
export function parseSignature(sig: string): { name: string; params: Param[]; returns?: string } {
  const open = sig.indexOf('(');
  const close = sig.lastIndexOf(')');
  const name = sig.slice(0, open);
  const inner = sig.slice(open + 1, close).trim();
  const returns = /^\s*->\s*(\S+)\s*$/.exec(sig.slice(close + 1))?.[1];
  return {
    name,
    params: inner ? inner.split(/,\s*/).map(parseParam) : [],
    ...(returns ? { returns } : {}),
  };
}

/** `AiVisionObject[]` -> `AiVisionObject`; undefined for a type that is not a tuple. */
export const elementType = (type: string): string | undefined =>
  type.endsWith('[]') ? type.slice(0, -2) : undefined;

export function formatSignature(c: Callable, prefix = ''): string {
  const params = c.params.map(
    (p) => `${p.variadic ? '*' : ''}${p.name}${p.optional && !p.variadic ? '?' : ''}`,
  );
  return `${prefix}${c.name}(${params.join(', ')})`;
}

function build() {
  const classes = new Map<string, ClassInfo>();
  const constructors = new Map<string, Callable>();
  for (const spec of CLASSES) {
    const docs = DOCS_BASE + spec.page;
    const members = new Map<string, Member>();
    for (const m of spec.members) {
      if (!m.includes('(') && m.includes(' -> ')) {
        const [name, type] = m.split(' -> ') as [string, string];
        members.set(name, { kind: 'property', name, type, owner: spec.name, docs });
      } else {
        const { name, params, returns } = parseSignature(m);
        members.set(name, {
          kind: 'method',
          name,
          params,
          ...(returns ? { returns } : {}),
          owner: spec.name,
          docs,
        });
      }
    }
    classes.set(spec.name, {
      name: spec.name,
      docs,
      members,
      ...(spec.example ? { example: spec.example } : {}),
      ...(spec.internal ? { internal: true } : {}),
    });
    for (const c of spec.ctors ?? []) {
      const { name, params } = parseSignature(c);
      constructors.set(name, { kind: 'constructor', name, params, owner: spec.name, docs });
    }
  }
  for (const spec of CLASSES) {
    if (!spec.extends) continue;
    const target = classes.get(spec.name)!;
    for (const [k, v] of classes.get(spec.extends)!.members) {
      if (!target.members.has(k)) target.members.set(k, { ...v, owner: spec.name });
    }
  }
  const functions = new Map<string, Callable>();
  for (const f of FUNCTIONS) {
    const { name, params } = parseSignature(f.sig);
    functions.set(name, { kind: 'function', name, params, docs: DOCS_BASE + f.page });
  }

  // Constants are every value the reference lists for a parameter.
  const constants = new Set<string>();
  const enums = new Map<string, Set<string>>();
  const allCallables = [
    ...functions.values(),
    ...constructors.values(),
    ...[...classes.values()].flatMap((c) =>
      [...c.members.values()].filter((m): m is Callable => m.kind !== 'property'),
    ),
  ];
  for (const c of allCallables) {
    for (const p of c.params) {
      for (const v of p.values) {
        if (v === 'True' || v === 'False') continue;
        const dot = v.indexOf('.');
        if (dot === -1) constants.add(v);
        else {
          const ns = v.slice(0, dot);
          if (!enums.has(ns)) enums.set(ns, new Set());
          enums.get(ns)!.add(v.slice(dot + 1));
        }
      }
    }
  }
  enums.set('Ports', new Set(Array.from({ length: SMART_PORTS }, (_, i) => `PORT${i + 1}`)));

  // Default object names used by the reference and by VEXcode's device configuration.
  const defaults = new Map<string, string>();
  for (const c of classes.values()) if (c.example) defaults.set(c.example, c.name);

  return { classes, constructors, functions, constants, enums, defaults };
}

export const MODEL = build();

/**
 * Splits `a.b[0].c` into its parts; a part that is indexed keeps a `[]` per index
 * (`b[]`), whatever is written inside the brackets.
 */
function partsOf(path: string): string[] {
  return path.replace(/\[[^\]]*\]/g, '[]').split('.');
}

/** The type of `path` (`brain.screen`, `objects[0]`, `ai.take_snapshot(...)[0]` is not handled). */
export function typeOfPath(path: string, symbols: Map<string, string>): string | undefined {
  let type: string | undefined;
  for (const [i, raw] of partsOf(path).entries()) {
    const part = raw.replace(/(\[\])+$/, '');
    const indexes = (raw.length - part.length) / 2;
    if (i === 0) type = symbols.get(part);
    else {
      const member = type ? MODEL.classes.get(type)?.members.get(part) : undefined;
      type = member?.kind === 'property' ? member.type : undefined;
    }
    for (let k = 0; k < indexes && type; k++) type = elementType(type);
  }
  return type;
}

/**
 * The type a call returns, when the reference says: `ai.take_snapshot(x)` is a tuple of
 * AiVisionObject. `sorted(...)` and `list(...)` of such a call keep its type.
 */
function typeOfCall(expr: string, symbols: Map<string, string>): string | undefined {
  const wrapped = /^(?:sorted|list|tuple|reversed)\(\s*(.+)\)$/s.exec(expr.trim());
  const inner = wrapped ? (wrapped[1]!.match(/^[^,]*(?:\([^)]*\)[^,]*)*/)?.[0] ?? '') : expr.trim();
  const m = /^([A-Za-z_][\w.]*(?:\[[^\]]*\])*)\s*\(/.exec(inner);
  if (!m) return undefined;
  const path = m[1]!;
  const dot = path.lastIndexOf('.');
  if (dot === -1) return undefined;
  const owner = typeOfPath(path.slice(0, dot), symbols);
  const member = owner ? MODEL.classes.get(owner)?.members.get(path.slice(dot + 1)) : undefined;
  return member?.kind === 'method' ? member.returns : undefined;
}

/**
 * Variable name -> VEX type, from `name = Constructor(...)` lines, default names, and
 * values the reference says a call returns (`objects = ai.take_snapshot(...)`,
 * `first = objects[0]`, `for obj in objects:`). A tuple type ends in `[]`.
 */
export function symbolTable(text: string): Map<string, string> {
  const table = new Map(MODEL.defaults);
  for (const m of text.matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*=[ \t]*([A-Za-z_]\w*)[ \t]*\(/gm)) {
    const ctor = MODEL.constructors.get(m[2]!);
    if (ctor?.owner) table.set(m[1]!, ctor.owner);
  }
  // Values that come from a call or another variable, in the order they are written.
  const lines = text.split('\n');
  for (const line of lines) {
    const assign = /^[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)[ \t]*(.+?)[ \t]*(?:#.*)?$/.exec(line);
    if (assign) {
      const [, name, value] = assign as unknown as [string, string, string];
      if (/^[A-Za-z_]\w*\s*\(/.test(value) && !/^(?:sorted|list|tuple|reversed)\s*\(/.test(value)) {
        continue; // a constructor call, already handled above
      }
      const type =
        typeOfCall(value, table) ??
        (/^[A-Za-z_][\w.]*(?:\[[^\]]*\])*$/.test(value) ? typeOfPath(value, table) : undefined);
      if (type) table.set(name, type);
      continue;
    }
    const loop = /^[ \t]*for[ \t]+([A-Za-z_]\w*)[ \t]+in[ \t]+(.+?)[ \t]*:/.exec(line);
    if (loop) {
      const [, name, source] = loop as unknown as [string, string, string];
      const listType =
        typeOfCall(source, table) ??
        (/^[A-Za-z_][\w.]*(?:\[[^\]]*\])*$/.test(source) ? typeOfPath(source, table) : undefined);
      const element = listType ? elementType(listType) : undefined;
      if (element) table.set(name, element);
    }
  }
  return table;
}

/** Finds the callable a dotted callee path refers to. */
export function resolveCallable(path: string, symbols: Map<string, string>): Callable | undefined {
  const dot = path.lastIndexOf('.');
  if (dot === -1) return MODEL.functions.get(path) ?? MODEL.constructors.get(path);
  const owner = typeOfPath(path.slice(0, dot), symbols);
  const member = owner ? MODEL.classes.get(owner)?.members.get(path.slice(dot + 1)) : undefined;
  return member && member.kind !== 'property' ? member : undefined;
}

export function isVexValue(text: string): boolean {
  if (MODEL.constants.has(text)) return true;
  const dot = text.indexOf('.');
  return dot > 0 && (MODEL.enums.get(text.slice(0, dot))?.has(text.slice(dot + 1)) ?? false);
}

/** Edit distance, for "did you mean" suggestions. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return d[a.length]![b.length]!;
}

export function closest(name: string, options: Iterable<string>): string | undefined {
  let best: string | undefined;
  let bestD = Infinity;
  for (const o of options) {
    const dd = distance(name, o);
    if (dd < bestD) {
      bestD = dd;
      best = o;
    }
  }
  return bestD <= Math.max(2, Math.floor(name.length / 3)) ? best : undefined;
}
