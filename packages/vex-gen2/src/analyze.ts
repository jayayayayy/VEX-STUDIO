import { parser } from '@lezer/python';
import type { SyntaxNode } from '@lezer/common';
import {
  MODEL,
  closest,
  isVexValue,
  resolveCallable,
  symbolTable,
  typeOfPath,
  type Callable,
} from './model';
import { checkPython } from './pycheck';

export interface Diagnostic {
  from: number;
  to: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  /** Machine-readable kind, for tests and quick fixes. */
  code: string;
  /** A one-click fix the checker worked out itself (used by `quickFixes`). */
  fix?: { title: string; from: number; to: number; text: string; preferred: boolean };
}

/** The dotted text of a VariableName / MemberExpression chain, or undefined for anything else. */
function pathOf(node: SyntaxNode, text: string): string | undefined {
  if (node.name === 'VariableName') return text.slice(node.from, node.to);
  if (node.name === 'MemberExpression') {
    const obj = node.firstChild;
    const prop = node.lastChild;
    // `objects[0]`: a subscript is written as a member expression ending in `]`.
    if (obj && prop?.name === ']') {
      const left = pathOf(obj, text);
      return left ? `${left}[]` : undefined;
    }
    if (!obj || !prop || prop.name !== 'PropertyName') return undefined;
    const left = pathOf(obj, text);
    return left ? `${left}.${text.slice(prop.from, prop.to)}` : undefined;
  }
  return undefined;
}

interface Arg {
  from: number;
  to: number;
  keyword?: string;
  node?: SyntaxNode;
}

function argsOf(argList: SyntaxNode, text: string): Arg[] {
  const args: Arg[] = [];
  let current: SyntaxNode[] = [];
  const flush = () => {
    if (current.length === 0) return;
    const first = current[0]!;
    const isKw =
      current.length >= 3 && first.name === 'VariableName' && current[1]!.name === 'AssignOp';
    const valueNodes = isKw ? current.slice(2) : current;
    args.push({
      from: first.from,
      to: current[current.length - 1]!.to,
      ...(isKw ? { keyword: text.slice(first.from, first.to) } : {}),
      ...(valueNodes.length === 1 ? { node: valueNodes[0]! } : {}),
    });
    current = [];
  };
  for (let c = argList.firstChild; c; c = c.nextSibling) {
    if (c.name === '(' || c.name === ')') continue;
    if (c.name === ',') flush();
    else current.push(c);
  }
  flush();
  return args;
}

function describe(c: Callable): string {
  return c.kind === 'method' ? `${c.owner}.${c.name}` : c.name;
}

function listValues(values: string[]): string {
  if (values.length <= 4) return values.join(', ').replace(/, ([^,]*)$/, ' or $1');
  return `${values.slice(0, 4).join(', ')}, …`;
}

function checkCall(
  call: Callable,
  args: Arg[],
  text: string,
  at: { from: number; to: number },
  out: Diagnostic[],
) {
  const variadic = call.params.some((p) => p.variadic);
  const positional = args.filter((a) => !a.keyword);
  const required = call.params.filter((p) => !p.optional).length;
  if (!variadic && positional.length > call.params.length) {
    const extra = positional[call.params.length]!;
    out.push({
      from: extra.from,
      to: positional[positional.length - 1]!.to,
      severity: 'warning',
      code: 'too-many-args',
      message: `${describe(call)} takes at most ${call.params.length} argument${call.params.length === 1 ? '' : 's'}.`,
    });
  }
  const given = new Set(args.filter((a) => a.keyword).map((a) => a.keyword));
  const missing = call.params.filter(
    (p, i) => !p.optional && i >= positional.length && !given.has(p.name),
  );
  if (missing.length && required > 0) {
    out.push({
      ...at,
      severity: 'warning',
      code: 'missing-args',
      message: `${describe(call)} needs ${missing.map((p) => p.name).join(', ')}.`,
    });
  }
  args.forEach((arg, i) => {
    const param = arg.keyword ? call.params.find((p) => p.name === arg.keyword) : call.params[i];
    if (arg.keyword && !param && !variadic) {
      out.push({
        from: arg.from,
        to: arg.from + arg.keyword.length,
        severity: 'warning',
        code: 'unknown-keyword',
        message: `${describe(call)} has no parameter named ${arg.keyword}.`,
      });
      return;
    }
    // A handler must be passed itself: `bumper.pressed(on_press)`, not `bumper.pressed(on_press())`.
    if (param?.name === 'callback' && arg.node?.name === 'CallExpression') {
      const callee = arg.node.firstChild;
      const list = arg.node.getChild('ArgList');
      if (
        callee?.name === 'VariableName' &&
        list &&
        !list.getChild('VariableName') &&
        list.to - list.from === 2
      ) {
        const name = text.slice(callee.from, callee.to);
        out.push({
          from: arg.node.from,
          to: arg.node.to,
          severity: 'warning',
          code: 'call-instead-of-pass',
          message: `${describe(call)} needs the function itself, without parentheses. Writing ${name}() runs it right now.`,
          fix: {
            title: `Change to ${name}`,
            from: arg.node.from,
            to: arg.node.to,
            text: name,
            preferred: true,
          },
        });
        return;
      }
    }
    if (!param || param.values.length === 0 || !arg.node) return;
    const value = text.slice(arg.node.from, arg.node.to);
    // Only judge plain VEX constants; variables and expressions may hold anything.
    if (!isVexValue(value) || param.values.includes(value)) return;
    out.push({
      from: arg.node.from,
      to: arg.node.to,
      severity: 'warning',
      code: 'bad-value',
      message: `${param.name} should be ${listValues(param.values)}.`,
    });
  });
}

/**
 * Checks a Python file: syntax errors, and calls into the VEX IQ API that do
 * not match the reference (unknown methods, wrong argument counts, constants
 * that do not belong to a parameter). Only objects whose type is known are
 * checked, so ordinary Python never gets false warnings.
 */
export function analyze(text: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  const tree = parser.parse(text);
  const symbols = symbolTable(text);
  let syntaxErrors = 0;

  tree.iterate({
    enter(ref) {
      const node = ref.node;
      if (node.type.isError) {
        if (syntaxErrors++ < 20) {
          const atEnd = node.from >= text.trimEnd().length;
          const from = Math.min(node.from, Math.max(0, text.length - 1));
          out.push({
            from,
            to: Math.max(node.to, from + 1),
            severity: 'error',
            code: 'syntax',
            message: atEnd
              ? 'The program ends too early. Check for a missing ), ], } or an unfinished line.'
              : 'Python syntax error.',
          });
        }
        return false;
      }
      if (node.name === 'CallExpression') {
        const callee = node.firstChild;
        const argList = node.lastChild;
        if (!callee || argList?.name !== 'ArgList') return;
        const path = pathOf(callee, text);
        if (!path) return;
        const call = resolveCallable(path, symbols);
        if (call) {
          checkCall(call, argsOf(argList, text), text, { from: callee.from, to: callee.to }, out);
        } else if (callee.name === 'MemberExpression') {
          const dot = path.lastIndexOf('.');
          const ownerType = typeOfPath(path.slice(0, dot), symbols);
          const member = ownerType
            ? MODEL.classes.get(ownerType)?.members.get(path.slice(dot + 1))
            : undefined;
          if (member?.kind === 'property') {
            out.push({
              from: callee.from,
              to: callee.to,
              severity: 'warning',
              code: 'not-callable',
              message: `${path.slice(dot + 1)} is not a method. Remove the parentheses.`,
            });
          }
        }
      }
      if (node.name === 'MemberExpression') {
        const path = pathOf(node, text);
        const prop = node.lastChild;
        if (!path || !prop) return;
        const dot = path.lastIndexOf('.');
        const name = path.slice(dot + 1);
        const ownerPath = path.slice(0, dot);
        const ownerType = typeOfPath(ownerPath, symbols);
        if (ownerType) {
          const cls = MODEL.classes.get(ownerType);
          if (cls && !cls.members.has(name)) {
            const guess = closest(name, cls.members.keys());
            out.push({
              from: prop.from,
              to: prop.to,
              severity: 'warning',
              code: 'unknown-member',
              message: `${ownerType} has no ${name}.${guess ? ` Did you mean ${guess}?` : ''}`,
            });
          }
        } else if (MODEL.enums.has(ownerPath) && !MODEL.enums.get(ownerPath)!.has(name)) {
          const guess = closest(name, MODEL.enums.get(ownerPath)!);
          out.push({
            from: prop.from,
            to: prop.to,
            severity: 'warning',
            code: 'unknown-member',
            message: `${ownerPath} has no ${name}.${guess ? ` Did you mean ${guess}?` : ''}`,
          });
        }
      }
    },
  });

  if (
    !/^\s*from\s+vex\s+import\s+\*/m.test(text) &&
    /\b(Brain|Motor|SmartDrive|DriveTrain|wait)\s*\(/.test(text)
  ) {
    out.push({
      from: 0,
      to: Math.max(1, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n')),
      severity: 'info',
      code: 'missing-import',
      message:
        'This file uses the VEX API without "from vex import *". VEXcode adds it in its device setup; add it yourself if you paste this file elsewhere.',
    });
  }
  if (syntaxErrors === 0) {
    // General Python checks need a sound tree; with syntax errors they would only add noise.
    for (const d of checkPython(text, tree)) out.push(d);
  }
  return out.sort((a, b) => a.from - b.from);
}

export interface QuickFix {
  title: string;
  /** Replace text[from, to) with `text`. */
  from: number;
  to: number;
  text: string;
  preferred: boolean;
}

/** One-click fixes for a diagnostic from `analyze`. */
export function quickFixes(d: Diagnostic): QuickFix[] {
  if (d.fix) return [d.fix];
  const guess = /Did you mean (\w+)\?/.exec(d.message)?.[1];
  if (guess)
    return [{ title: `Change to ${guess}`, from: d.from, to: d.to, text: guess, preferred: true }];
  if (d.code === 'missing-import') {
    return [
      {
        title: 'Add "from vex import *"',
        from: 0,
        to: 0,
        text: 'from vex import *\n\n',
        preferred: false,
      },
    ];
  }
  return [];
}
