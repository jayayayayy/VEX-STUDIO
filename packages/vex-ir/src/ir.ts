/**
 * VEX IR: a small, typed description of a VEX IQ program.
 *
 * Visual editors (Blocks now, Mission Builder later) produce IR; one printer
 * turns IR into Python. Nodes may carry `src`, the id of the editor element
 * they came from, so problems can be shown on the right block.
 */

export type BinaryOp =
  '+' | '-' | '*' | '/' | '%' | '**' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or';

export type Expr =
  | { k: 'num'; value: number; src?: string }
  | { k: 'str'; value: string; src?: string }
  | { k: 'bool'; value: boolean; src?: string }
  | { k: 'var'; name: string; src?: string }
  /** A name from the VEX API, e.g. FORWARD, Color.RED, Ports.PORT1. */
  | { k: 'const'; name: string; src?: string }
  | { k: 'bin'; op: BinaryOp; left: Expr; right: Expr; src?: string }
  | { k: 'neg'; value: Expr; src?: string }
  | { k: 'not'; value: Expr; src?: string }
  /** `target.name(args)`, or `name(args)` when target is absent. */
  | { k: 'call'; target?: string; name: string; args: Expr[]; src?: string }
  /** A missing input. Printed as a safe placeholder and reported by `validate`. */
  | { k: 'missing'; what: string; src?: string };

export type Stmt =
  | { k: 'expr'; expr: Expr; src?: string }
  | { k: 'assign'; name: string; value: Expr; src?: string }
  | { k: 'augassign'; name: string; op: '+' | '-'; value: Expr; src?: string }
  | { k: 'if'; branches: { cond: Expr; body: Stmt[] }[]; orelse?: Stmt[]; src?: string }
  | { k: 'while'; cond: Expr; body: Stmt[]; src?: string }
  | { k: 'repeat'; count: Expr; body: Stmt[]; src?: string }
  | { k: 'break'; src?: string }
  | { k: 'return'; value?: Expr; src?: string };

export interface DeviceDecl {
  name: string;
  /** Constructor call that creates the device, e.g. Motor(Ports.PORT1, 1.0, False). */
  create: Expr & { k: 'call' };
  comment?: string;
}

export interface FunctionDecl {
  name: string;
  params: string[];
  body: Stmt[];
  src?: string;
}

/**
 * Registers a function to run when something happens, as the reference shows:
 * `bumper_1.pressed(callback)`, `controller.buttonRUp.released(callback)`,
 * `controller.axisA.changed(callback)`.
 */
export interface HandlerDecl {
  /** The object, e.g. `bumper_1` or `controller.buttonRUp`. */
  target: string;
  event: 'pressed' | 'released' | 'changed';
  /** Name of a function in `functions`. */
  callback: string;
  src?: string;
}

export interface Program {
  /** Comment lines printed at the top of the file. */
  header: string[];
  devices: DeviceDecl[];
  variables: { name: string; initial: Expr }[];
  functions: FunctionDecl[];
  /** Event registrations, printed after the functions and before the main program. */
  handlers?: HandlerDecl[];
  main: Stmt[];
}

export const num = (value: number, src?: string): Expr => ({
  k: 'num',
  value,
  ...(src ? { src } : {}),
});
export const str = (value: string): Expr => ({ k: 'str', value });
export const constant = (name: string): Expr => ({ k: 'const', name });
export const v = (name: string): Expr => ({ k: 'var', name });
export const call = (
  target: string | undefined,
  name: string,
  args: Expr[],
  src?: string,
): Expr & { k: 'call' } => ({
  k: 'call',
  name,
  args,
  ...(target ? { target } : {}),
  ...(src ? { src } : {}),
});
