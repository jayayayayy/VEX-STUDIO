import type { Expr, FunctionDecl, Program, Stmt } from './ir';

const INDENT = '    ';

const PRECEDENCE: Record<string, number> = {
  or: 1,
  and: 2,
  not: 3,
  '==': 4,
  '!=': 4,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  neg: 7,
  '**': 8,
};

function precedenceOf(e: Expr): number {
  if (e.k === 'bin') return PRECEDENCE[e.op]!;
  if (e.k === 'not') return PRECEDENCE.not!;
  if (e.k === 'neg') return PRECEDENCE.neg!;
  if (e.k === 'num' && e.value < 0) return PRECEDENCE.neg!;
  return 10;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(12)));
}

/** A Python string literal. JSON escaping is valid Python escaping. */
function formatString(s: string): string {
  return JSON.stringify(s);
}

export function expr(e: Expr): string {
  switch (e.k) {
    case 'num':
      return formatNumber(e.value);
    case 'str':
      return formatString(e.value);
    case 'bool':
      return e.value ? 'True' : 'False';
    case 'var':
    case 'const':
      return e.name;
    case 'missing':
      return 'None';
    case 'not':
      return `not ${wrap(e.value, PRECEDENCE.not!, false)}`;
    case 'neg':
      return `-${wrap(e.value, PRECEDENCE.neg!, false)}`;
    case 'call':
      return `${e.target ? `${e.target}.` : ''}${e.name}(${e.args.map(expr).join(', ')})`;
    case 'bin': {
      const p = PRECEDENCE[e.op]!;
      const rightAssoc = e.op === '**';
      const compare = p === PRECEDENCE['==']!;
      // Comparisons are not chained, so both sides of a comparison that is itself a comparison get parentheses.
      const left = wrap(e.left, p, rightAssoc || compare);
      const right = wrap(e.right, p, !rightAssoc || compare);
      return `${left} ${e.op} ${right}`;
    }
  }
}

function wrap(e: Expr, parent: number, strictOnEqual: boolean): string {
  const p = precedenceOf(e);
  const needs = p < parent || (p === parent && strictOnEqual);
  return needs ? `(${expr(e)})` : expr(e);
}

function block(stmts: Stmt[], depth: number, out: string[]): void {
  if (stmts.length === 0) {
    out.push(INDENT.repeat(depth) + 'pass');
    return;
  }
  for (const s of stmts) stmt(s, depth, out);
}

function stmt(s: Stmt, depth: number, out: string[]): void {
  const pad = INDENT.repeat(depth);
  switch (s.k) {
    case 'expr':
      out.push(pad + expr(s.expr));
      break;
    case 'assign':
      out.push(`${pad}${s.name} = ${expr(s.value)}`);
      break;
    case 'augassign':
      out.push(`${pad}${s.name} ${s.op}= ${expr(s.value)}`);
      break;
    case 'break':
      out.push(pad + 'break');
      break;
    case 'return':
      out.push(pad + (s.value ? `return ${expr(s.value)}` : 'return'));
      break;
    case 'while':
      out.push(`${pad}while ${expr(s.cond)}:`);
      block(s.body, depth + 1, out);
      break;
    case 'repeat':
      out.push(`${pad}for repeat_count in range(${countExpr(s.count)}):`);
      block(s.body, depth + 1, out);
      break;
    case 'if':
      s.branches.forEach((b, i) => {
        out.push(`${pad}${i === 0 ? 'if' : 'elif'} ${expr(b.cond)}:`);
        block(b.body, depth + 1, out);
      });
      if (s.orelse) {
        out.push(`${pad}else:`);
        block(s.orelse, depth + 1, out);
      }
      break;
  }
}

/** `range()` needs an integer; whole numbers are written as is, anything else through int(). */
function countExpr(e: Expr): string {
  return e.k === 'num' && Number.isInteger(e.value) ? expr(e) : `int(${expr(e)})`;
}

/** Names a function assigns that are program-level variables, which Python needs declared `global`. */
function assignedGlobals(body: Stmt[], globals: Set<string>, params: Set<string>): string[] {
  const found = new Set<string>();
  const walk = (list: Stmt[]) => {
    for (const s of list) {
      if ((s.k === 'assign' || s.k === 'augassign') && globals.has(s.name) && !params.has(s.name))
        found.add(s.name);
      if (s.k === 'while' || s.k === 'repeat') walk(s.body);
      if (s.k === 'if') {
        s.branches.forEach((b) => walk(b.body));
        if (s.orelse) walk(s.orelse);
      }
    }
  };
  walk(body);
  return [...found].sort();
}

function func(f: FunctionDecl, globals: Set<string>, out: string[]): void {
  out.push(`def ${f.name}(${f.params.join(', ')}):`);
  const g = assignedGlobals(f.body, globals, new Set(f.params));
  if (g.length) out.push(`${INDENT}global ${g.join(', ')}`);
  block(f.body, 1, out);
}

/** Prints a whole program as VEX IQ (2nd gen) Python. */
export function toPython(p: Program): string {
  const out: string[] = [];
  for (const line of p.header) out.push(`# ${line}`.trimEnd());
  if (p.header.length) out.push('');
  out.push('from vex import *', '');
  for (const d of p.devices) {
    if (d.comment) out.push(`# ${d.comment}`);
    out.push(`${d.name} = ${expr(d.create)}`);
  }
  if (p.variables.length) {
    out.push('');
    for (const variable of p.variables) out.push(`${variable.name} = ${expr(variable.initial)}`);
  }
  const globals = new Set(p.variables.map((x) => x.name));
  for (const f of p.functions) {
    out.push('', '');
    func(f, globals, out);
  }
  if (p.handlers?.length) {
    out.push('', '');
    for (const h of p.handlers) out.push(`${h.target}.${h.event}(${h.callback})`);
  }
  out.push('', '');
  if (p.main.length) block(p.main, 0, out);
  return (
    out
      .join('\n')
      .replace(/\n{4,}/g, '\n\n\n')
      .trimEnd() + '\n'
  );
}
