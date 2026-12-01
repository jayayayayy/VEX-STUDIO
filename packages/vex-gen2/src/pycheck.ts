import type { SyntaxNode, Tree } from '@lezer/common';
import { MODEL } from './model';

/**
 * General Python checks that do not depend on the VEX API: misspelled names,
 * unused variables, a change to a program variable inside a function without
 * `global`, wrong argument counts for your own functions, and unreachable code.
 *
 * These checks are deliberately conservative. A false alarm in a student's
 * working program costs more than a missed problem, so each check reports only
 * what Python itself would get wrong, or a name that is one typo away from a
 * name that does exist. In particular, `from vex import *` brings in names this
 * tool does not know, so an unknown name is reported only when it looks like a
 * misspelling of a known one.
 */

export interface PyDiagnostic {
  from: number;
  to: number;
  severity: 'warning' | 'info';
  code: string;
  message: string;
  fix?: { title: string; from: number; to: number; text: string; preferred: boolean };
}

/** Names Python and MicroPython programs use without importing. */
const BUILTINS = new Set(
  (
    'abs all any bin bool bytearray bytes callable chr classmethod dict dir divmod enumerate eval exec filter float format frozenset getattr globals hasattr hash hex id input int isinstance issubclass iter len list locals map max min next object oct open ord pow print property range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip ' +
    'Exception BaseException ArithmeticError AssertionError AttributeError EOFError ImportError IndexError KeyError KeyboardInterrupt LookupError MemoryError NameError NotImplementedError OSError OverflowError RuntimeError StopIteration SyntaxError SystemExit TypeError UnboundLocalError ValueError ZeroDivisionError ' +
    '__name__ __file__ __import__ NotImplemented Ellipsis self cls'
  ).split(' '),
);

type Kind =
  | 'param'
  | 'assign'
  | 'tuple'
  | 'for'
  | 'with'
  | 'except'
  | 'def'
  | 'class'
  | 'import'
  | 'walrus'
  | 'aug';

interface Binding {
  kind: Kind;
  node: SyntaxNode;
  /** Source position, for "was it set before this line?" questions. */
  at: number;
}

interface Scope {
  kind: 'module' | 'function' | 'class';
  parent: Scope | null;
  node: SyntaxNode;
  bindings: Map<string, Binding[]>;
  /** Names declared `global` or `nonlocal` here. */
  declared: Set<string>;
  /** Names read in this scope or in scopes that resolve to it. */
  used: Set<string>;
}

interface Load {
  name: string;
  node: SyntaxNode;
  scope: Scope;
}

const isTarget = (n: SyntaxNode | null): boolean =>
  n !== null &&
  ['VariableName', 'TupleExpression', 'ParenthesizedExpression', 'ArrayExpression'].includes(
    n.name,
  );

/** Known VEX names: everything `from vex import *` is known to bring in. */
function vexNames(): Set<string> {
  const names = new Set<string>([
    ...MODEL.constructors.keys(),
    ...MODEL.functions.keys(),
    ...MODEL.enums.keys(),
    ...MODEL.constants,
    ...[...MODEL.classes.values()].filter((c) => !c.internal).map((c) => c.name),
    ...MODEL.defaults.keys(),
  ]);
  return names;
}

/** Edit distance where swapping two neighbouring letters ("brian" for "brain") counts as one slip. */
function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
      }
    }
  }
  return d[a.length]![b.length]!;
}

export function checkPython(text: string, tree: Tree): PyDiagnostic[] {
  const out: PyDiagnostic[] = [];
  const src = (n: SyntaxNode) => text.slice(n.from, n.to);
  const module: Scope = newScope('module', null, tree.topNode);
  const scopes: Scope[] = [module];
  const loads: Load[] = [];
  /** `from x import *` for any x other than vex: names we cannot know. */
  let foreignStar = false;
  const updates: { name: string; node: SyntaxNode; scope: Scope }[] = [];
  const functionDefs = new Map<
    string,
    { count: number; params: number; simple: boolean; scope: Scope }[]
  >();
  const calls: { name: string; node: SyntaxNode; args: number; plain: boolean; scope: Scope }[] =
    [];

  function newScope(kind: Scope['kind'], parent: Scope | null, node: SyntaxNode): Scope {
    return { kind, parent, node, bindings: new Map(), declared: new Set(), used: new Set() };
  }
  const bind = (s: Scope, name: string, kind: Kind, node: SyntaxNode) => {
    const list = s.bindings.get(name) ?? [];
    list.push({ kind, node, at: node.from });
    s.bindings.set(name, list);
  };
  const load = (s: Scope, node: SyntaxNode) => loads.push({ name: src(node), node, scope: s });

  /** Binds every plain name inside an assignment target (a name, or a tuple/list of them). */
  function bindTarget(s: Scope, n: SyntaxNode, kind: Kind) {
    if (n.name === 'VariableName') bind(s, src(n), kind, n);
    else if (['TupleExpression', 'ParenthesizedExpression', 'ArrayExpression'].includes(n.name)) {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (isTarget(c)) bindTarget(s, c, 'tuple');
        else if (
          c.name === 'StarExpression' ||
          c.name === 'MemberExpression' ||
          c.name === 'SubscriptExpression'
        )
          walk(c, s);
      }
    } else walk(n, s); // obj.attr = … or items[i] = …: the object is read
  }

  function walkChildren(n: SyntaxNode, s: Scope) {
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c, s);
  }

  /** Walks the parts of a for/comprehension: `for TARGET in ITER …`. */
  function walkFor(n: SyntaxNode, s: Scope, kind: Kind) {
    let stage: 'before' | 'target' | 'rest' = 'before';
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.name === 'for') {
        stage = 'target';
        continue;
      }
      if (c.name === 'in' && stage === 'target') {
        stage = 'rest';
        continue;
      }
      if (stage === 'target' && isTarget(c)) bindTarget(s, c, kind);
      else walk(c, s);
    }
  }

  function walkParams(list: SyntaxNode, s: Scope, outer: Scope) {
    let simple = true;
    let count = 0;
    for (let c = list.firstChild; c; c = c.nextSibling) {
      if (c.name === 'VariableName') {
        if (c.prevSibling?.name === 'AssignOp') {
          load(outer, c); // a default value, evaluated where the function is defined
        } else {
          bind(s, src(c), 'param', c);
          if (c.prevSibling?.name === '*' || c.prevSibling?.name === '**') simple = false;
          else count++;
          if (c.nextSibling?.name === 'AssignOp') simple = false;
        }
      } else if (
        c.name === 'TypeDef' ||
        c.name === 'AssignOp' ||
        c.name === '*' ||
        c.name === '**'
      ) {
        if (c.name === 'TypeDef') walk(c, outer);
        if (c.name === '*' || c.name === '**') simple = false;
      } else if (c.name !== ',' && c.name !== '(' && c.name !== ')') walk(c, outer);
    }
    return { simple, count };
  }

  function walk(n: SyntaxNode, s: Scope): void {
    switch (n.name) {
      case 'VariableName':
        load(s, n);
        return;
      case 'FunctionDefinition': {
        const nameNode = n.getChild('VariableName');
        const params = n.getChild('ParamList');
        const body = n.getChild('Body');
        const fn = newScope('function', s, n);
        scopes.push(fn);
        if (nameNode) bind(s, src(nameNode), 'def', nameNode);
        const info = params ? walkParams(params, fn, s) : { simple: true, count: 0 };
        if (nameNode && s.kind === 'module') {
          const list = functionDefs.get(src(nameNode)) ?? [];
          list.push({ count: 1, params: info.count, simple: info.simple, scope: s });
          functionDefs.set(src(nameNode), list);
        }
        if (body) walk(body, fn);
        return;
      }
      case 'LambdaExpression': {
        // A lambda's own parameters are bound in the enclosing scope: close enough, and never a false alarm.
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === 'ParamList') walkParams(c, s, s);
          else walk(c, s);
        }
        return;
      }
      case 'ClassDefinition': {
        const nameNode = n.getChild('VariableName');
        if (nameNode) bind(s, src(nameNode), 'class', nameNode);
        const cls = newScope('class', s, n);
        scopes.push(cls);
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c === nameNode) continue;
          if (c.name === 'Body') walk(c, cls);
          else walk(c, s);
        }
        return;
      }
      case 'AssignStatement': {
        // targets = … = value (with an optional annotation)
        const kids: SyntaxNode[] = [];
        for (let c = n.firstChild; c; c = c.nextSibling) kids.push(c);
        const lastAssign = kids.map((k) => k.name).lastIndexOf('AssignOp');
        if (lastAssign === -1) {
          // `x: int` with no value declares the name.
          for (const k of kids) {
            if (k.name === 'VariableName') bind(s, src(k), 'assign', k);
            else walk(k, s);
          }
          return;
        }
        // Values first (they are read before the name is set), then targets.
        for (const k of kids.slice(lastAssign + 1)) walk(k, s);
        let kind: Kind = 'assign';
        for (const k of kids.slice(0, lastAssign)) {
          if (k.name === 'AssignOp' || k.name === ',') {
            if (k.name === ',') kind = 'tuple';
            continue;
          }
          if (k.name === 'VariableName') bind(s, src(k), kind, k);
          else if (k.name === 'TypeDef') walk(k, s);
          else if (isTarget(k)) bindTarget(s, k, 'tuple');
          else walk(k, s);
        }
        return;
      }
      case 'UpdateStatement': {
        const target = n.firstChild;
        if (target?.name === 'VariableName') {
          load(s, target); // `x += 1` reads x …
          updates.push({ name: src(target), node: target, scope: s });
          bind(s, src(target), 'aug', target); // … and sets it
          for (let c = target.nextSibling; c; c = c.nextSibling) walk(c, s);
        } else walkChildren(n, s);
        return;
      }
      case 'ForStatement':
        walkFor(n, s, 'for');
        return;
      case 'ArrayComprehensionExpression':
      case 'DictionaryComprehensionExpression':
      case 'SetComprehensionExpression':
      case 'ComprehensionExpression':
        walkFor(n, s, 'for');
        return;
      case 'WithStatement':
      case 'TryStatement': {
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === 'as' && c.nextSibling?.name === 'VariableName') {
            const target = c.nextSibling;
            bind(s, src(target), n.name === 'TryStatement' ? 'except' : 'with', target);
            c = target;
          } else walk(c, s);
        }
        return;
      }
      case 'ImportStatement': {
        // `import a`, `import a as b`, `from m import x, y as z`, `from m import *`.
        const moduleName = n.getChild('from') ? n.getChild('VariableName') : null;
        let afterImport = false;
        let star = false;
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === 'import') afterImport = true;
          else if (c.name === '*' && afterImport) star = true;
          else if (c.name === 'as' && c.nextSibling?.name === 'VariableName') {
            bind(s, src(c.nextSibling), 'import', c.nextSibling);
            c = c.nextSibling;
          } else if (afterImport && c.name === 'VariableName' && c.nextSibling?.name !== 'as') {
            bind(s, src(c), 'import', c);
          } else if (afterImport && c.name === 'MemberExpression' && c.nextSibling?.name !== 'as') {
            const head = c.firstChild;
            if (head?.name === 'VariableName') bind(s, src(head), 'import', head);
          }
        }
        if (star && moduleName && src(moduleName) !== 'vex') foreignStar = true;
        return;
      }
      case 'ScopeStatement': {
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === 'VariableName') s.declared.add(src(c));
        }
        return;
      }
      case 'NamedExpression': {
        const target = n.firstChild;
        for (let c = target?.nextSibling ?? null; c; c = c.nextSibling) walk(c, s);
        if (target?.name === 'VariableName') bind(s, src(target), 'walrus', target);
        return;
      }
      case 'ArgList': {
        // `name=value`: the name is a keyword, not a variable.
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === 'VariableName' && c.nextSibling?.name === 'AssignOp') continue;
          walk(c, s);
        }
        return;
      }
      case 'CallExpression': {
        const callee = n.firstChild;
        const args = n.getChild('ArgList');
        if (callee?.name === 'VariableName' && args) {
          let count = 0;
          let plain = true;
          let any = false;
          for (let c = args.firstChild; c; c = c.nextSibling) {
            if (c.name === '(' || c.name === ')') continue;
            if (c.name === ',') {
              any = false;
              continue;
            }
            if (!any) count++;
            any = true;
            if (
              c.name === '*' ||
              c.name === '**' ||
              c.name === 'AssignOp' ||
              c.nextSibling?.name === 'AssignOp'
            )
              plain = false;
          }
          calls.push({ name: src(callee), node: n, args: count, plain, scope: s });
        }
        walkChildren(n, s);
        return;
      }
      case 'MemberExpression': {
        const obj = n.firstChild;
        if (obj) walk(obj, s); // the property name is not a variable
        return;
      }
      case 'Body': {
        let ended: string | null = null;
        for (let c = n.firstChild; c; c = c.nextSibling) {
          if (c.name === ':' || c.name === 'Comment') continue;
          if (ended && !(c.name === 'FunctionDefinition' || c.name === 'ClassDefinition')) {
            out.push({
              from: c.from,
              to: c.to,
              severity: 'info',
              code: 'unreachable',
              message: `This code never runs: it comes after ${ended}.`,
            });
            ended = null; // one note per block
          }
          if (c.name === 'ReturnStatement') ended = '"return"';
          else if (c.name === 'BreakStatement') ended = '"break"';
          else if (c.name === 'ContinueStatement') ended = '"continue"';
          else if (c.name === 'RaiseStatement') ended = '"raise"';
          walk(c, s);
        }
        return;
      }
      default:
        walkChildren(n, s);
    }
  }

  walk(tree.topNode, module);

  // ── Resolve every read ────────────────────────────────────────────────────
  const vex = vexNames();
  const visibleNames = (from: Scope): Set<string> => {
    const names = new Set<string>([...BUILTINS, ...vex]);
    for (let s: Scope | null = from; s; s = s.parent) {
      if (s.kind === 'class' && s !== from) continue;
      for (const k of s.bindings.keys()) names.add(k);
    }
    return names;
  };
  const resolve = (name: string, from: Scope): Scope | null => {
    for (let s: Scope | null = from; s; s = s.parent) {
      if (s.declared.has(name)) return module;
      if (s.kind === 'class' && s !== from) continue;
      if (s.bindings.has(name)) return s;
    }
    return null;
  };
  const reported = new Set<string>();
  for (const l of loads) {
    const home = resolve(l.name, l.scope);
    if (home) {
      home.used.add(l.name);
      continue;
    }
    if (BUILTINS.has(l.name) || vex.has(l.name) || foreignStar) continue;
    // Unknown name: say so only when it is one typo from a name that exists.
    const limit = l.name.length >= 6 ? 2 : 1;
    let best: string | undefined;
    let bestD = limit + 1;
    for (const known of visibleNames(l.scope)) {
      if (known === l.name || known.length < 3) continue;
      const dd = slips(l.name, known);
      if (dd < bestD) {
        bestD = dd;
        best = known;
      }
    }
    if (!best) continue;
    const dedupe = `${l.name}@${l.node.from}`;
    if (reported.has(dedupe)) continue;
    reported.add(dedupe);
    out.push({
      from: l.node.from,
      to: l.node.to,
      severity: 'warning',
      code: 'undefined-name',
      message: `"${l.name}" is not defined. Did you mean ${best}?`,
    });
  }

  // ── Unused variables inside functions ────────────────────────────────────
  for (const s of scopes) {
    if (s.kind !== 'function') continue;
    for (const [name, list] of s.bindings) {
      if (name.startsWith('_') || s.declared.has(name) || s.used.has(name)) continue;
      if (!list.every((b) => b.kind === 'assign')) continue;
      const first = list[0]!;
      out.push({
        from: first.node.from,
        to: first.node.to,
        severity: 'info',
        code: 'unused-variable',
        message: `"${name}" is set but never used.`,
      });
    }
  }

  // ── Changing a program variable inside a function without `global` ────────
  for (const u of updates) {
    const s = u.scope;
    if (s.kind !== 'function' || s.declared.has(u.name)) continue;
    const own = s.bindings.get(u.name) ?? [];
    // Set earlier in this function (or a parameter): the update is fine.
    if (own.some((b) => b.node !== u.node && b.at < u.node.from)) continue;
    let owner: Scope | null = null;
    for (let p = s.parent; p; p = p.parent) {
      if (p.kind === 'class') continue;
      if (p.bindings.has(u.name)) {
        owner = p;
        break;
      }
    }
    if (!owner) continue;
    const word = owner.kind === 'module' ? 'global' : 'nonlocal';
    const fix = declarationFix(s.node, word, u.name, text);
    out.push({
      from: u.node.from,
      to: u.node.to,
      severity: 'warning',
      code: 'needs-global',
      message: `"${u.name}" belongs outside this function, so Python stops here with an error. Add "${word} ${u.name}" at the top of the function.`,
      ...(fix ? { fix } : {}),
    });
  }

  // ── Wrong number of arguments to your own functions ──────────────────────
  for (const c of calls) {
    const defs = functionDefs.get(c.name);
    if (!defs || defs.length !== 1 || !defs[0]!.simple || !c.plain) continue;
    // Only when this name means the function everywhere (nothing else sets it).
    if ([...scopes].some((s) => (s.bindings.get(c.name) ?? []).some((b) => b.kind !== 'def')))
      continue;
    if (c.args !== defs[0]!.params) {
      const want = defs[0]!.params;
      out.push({
        from: c.node.from,
        to: c.node.to,
        severity: 'warning',
        code: 'wrong-arg-count',
        message: `${c.name} takes ${want} argument${want === 1 ? '' : 's'} but ${c.args} ${c.args === 1 ? 'is' : 'are'} given.`,
      });
    }
  }

  // ── The same function defined twice ──────────────────────────────────────
  for (const [name, list] of module.bindings) {
    const defs = list.filter((b) => b.kind === 'def');
    for (const d of defs.slice(0, -1)) {
      out.push({
        from: d.node.from,
        to: d.node.to,
        severity: 'info',
        code: 'duplicate-function',
        message: `"${name}" is defined again below, so this one is never used.`,
      });
    }
  }
  return out;
}

/** An edit that adds `global x` (or `nonlocal x`) as the first line of a function body. */
function declarationFix(
  fn: SyntaxNode,
  word: string,
  name: string,
  text: string,
): PyDiagnostic['fix'] | undefined {
  const body = fn.getChild('Body');
  const first = body?.firstChild?.nextSibling;
  if (!body || !first) return undefined;
  const lineStart = text.lastIndexOf('\n', first.from - 1) + 1;
  const indent = text.slice(lineStart, first.from);
  // A one-line body (`def f(): x += 1`) has no line of its own to put it on.
  if (!/^[ \t]+$/.test(indent) || text.slice(body.from, first.from).indexOf('\n') === -1)
    return undefined;
  return {
    title: `Add "${word} ${name}"`,
    from: lineStart,
    to: lineStart,
    text: `${indent}${word} ${name}\n`,
    preferred: true,
  };
}
