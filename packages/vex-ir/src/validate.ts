import type { Expr, Program, Stmt } from './ir';

export interface IrProblem {
  severity: 'error' | 'warning';
  message: string;
  /** The editor element the problem belongs to, when known. */
  src?: string;
}

const PY_KEYWORDS = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(
    ' ',
  ),
);

export function isIdentifier(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !PY_KEYWORDS.has(name);
}

/**
 * Checks what Python itself cannot be trusted to report clearly: missing
 * inputs, invalid names, duplicate functions and `break` outside a loop.
 */
export function validate(p: Program): IrProblem[] {
  const out: IrProblem[] = [];
  const visitExpr = (e: Expr) => {
    if (e.k === 'missing')
      out.push({
        severity: 'error',
        message: `Missing ${e.what}.`,
        ...(e.src ? { src: e.src } : {}),
      });
    if (e.k === 'bin') {
      visitExpr(e.left);
      visitExpr(e.right);
    }
    if (e.k === 'not' || e.k === 'neg') visitExpr(e.value);
    if (e.k === 'call') e.args.forEach(visitExpr);
  };
  const visit = (list: Stmt[], inLoop: boolean) => {
    for (const s of list) {
      switch (s.k) {
        case 'expr':
          visitExpr(s.expr);
          break;
        case 'assign':
        case 'augassign':
          visitExpr(s.value);
          break;
        case 'while':
          visitExpr(s.cond);
          visit(s.body, true);
          break;
        case 'repeat':
          visitExpr(s.count);
          visit(s.body, true);
          break;
        case 'if':
          s.branches.forEach((b) => {
            visitExpr(b.cond);
            visit(b.body, inLoop);
          });
          if (s.orelse) visit(s.orelse, inLoop);
          break;
        case 'break':
          if (!inLoop)
            out.push({
              severity: 'error',
              message: '"Break" only works inside a loop.',
              ...(s.src ? { src: s.src } : {}),
            });
          break;
        case 'return':
          if (s.value) visitExpr(s.value);
          break;
      }
    }
  };
  const names = new Set<string>();
  for (const d of p.devices) {
    if (!isIdentifier(d.name))
      out.push({ severity: 'error', message: `"${d.name}" is not a valid device name.` });
    if (names.has(d.name))
      out.push({ severity: 'error', message: `Two devices are named "${d.name}".` });
    names.add(d.name);
  }
  for (const variable of p.variables) {
    if (!isIdentifier(variable.name))
      out.push({ severity: 'error', message: `"${variable.name}" is not a valid variable name.` });
  }
  const fnames = new Set<string>();
  for (const f of p.functions) {
    if (fnames.has(f.name)) {
      out.push({
        severity: 'error',
        message: `Two functions are named "${f.name}".`,
        ...(f.src ? { src: f.src } : {}),
      });
    }
    fnames.add(f.name);
    visit(f.body, false);
  }
  visit(p.main, false);
  return out;
}
