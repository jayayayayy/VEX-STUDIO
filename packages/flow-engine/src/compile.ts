import {
  call,
  constant,
  toPython,
  validate,
  type Expr,
  type Program,
  type Stmt,
} from '@viq/vex-ir';
import { deviceDecls, deviceProblems, type DeviceType } from '@viq/blocks-engine';
import { parseFlowDoc, type FlowDoc, type FlowNode, type PortId } from './doc';
import { NODE_SPEC, deviceTypeForCheck, type FieldSpec } from './nodes';

/** A problem shown on a step (`nodeId`) or on the flow as a whole. */
export interface FlowProblem {
  severity: 'error' | 'warning';
  message: string;
  nodeId?: string;
}

export interface FlowConversion {
  program: Program;
  problems: FlowProblem[];
}

const LOOP_HINT = 'The flow loops back to this step. Use a Repeat or Forever step for loops.';

/**
 * Turns a flow into VEX IR. Pure, so the same code runs in tests and in the
 * editor. The graph is read as structured code: a step runs, then the step
 * its "then" exit points to; Repeat and Forever run the steps from "each
 * time"; If runs "yes" or "no" and the two paths meet again at the first step
 * they share. Anything else (a connection back to an earlier step) is reported
 * instead of guessed at.
 */
export function flowToIR(doc: FlowDoc, sourcePath = 'flow'): FlowConversion {
  const problems: FlowProblem[] = deviceProblems(doc.devices).map((message) => ({
    severity: 'error' as const,
    message,
  }));
  const problem = (
    n: FlowNode | undefined,
    message: string,
    severity: FlowProblem['severity'] = 'error',
  ) => problems.push({ severity, message, ...(n ? { nodeId: n.id } : {}) });

  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const devices = new Map(doc.devices.map((d) => [d.name, d]));
  const drivetrain = doc.devices.find((d) => d.type === 'drivetrain');

  // Exits: one connection per exit, and only exits the step really has.
  const exits = new Map<string, Map<PortId, string>>();
  for (const e of doc.edges) {
    const from = byId.get(e.source);
    if (!from || !byId.has(e.target)) {
      problems.push({
        severity: 'warning',
        message: 'A connection points to a step that no longer exists.',
      });
      continue;
    }
    const spec = NODE_SPEC.get(from.type);
    if (!spec?.ports.some((p) => p.id === e.sourceHandle)) {
      problem(
        from,
        `This step has no "${e.sourceHandle}" exit; the connection is ignored.`,
        'warning',
      );
      continue;
    }
    const map = exits.get(from.id) ?? new Map<PortId, string>();
    if (map.has(e.sourceHandle)) {
      problem(
        from,
        `More than one connection leaves "${e.sourceHandle}"; only the first is used.`,
        'warning',
      );
      continue;
    }
    map.set(e.sourceHandle, e.target);
    exits.set(from.id, map);
  }
  const exit = (n: FlowNode, port: PortId) => exits.get(n.id)?.get(port);

  // ── Reading a step's fields ─────────────────────────────────────────────
  const spec = (n: FlowNode, name: string): FieldSpec | undefined =>
    NODE_SPEC.get(n.type)?.fields.find((f) => f.name === name);

  const number = (n: FlowNode, name: string, what: string): Expr => {
    const f = spec(n, name);
    const raw = n.data[name];
    const value =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'string' && raw.trim() !== ''
          ? Number(raw)
          : NaN;
    if (!Number.isFinite(value)) {
      problem(n, `Fill in ${what}.`);
      return { k: 'missing', what, src: n.id };
    }
    if (f?.kind === 'number') {
      if ((f.min !== undefined && value < f.min) || (f.max !== undefined && value > f.max)) {
        problem(
          n,
          `${what[0]!.toUpperCase()}${what.slice(1)} must be between ${f.min ?? '−∞'} and ${f.max ?? '∞'}.`,
        );
      }
    }
    return { k: 'num', value };
  };
  const choice = (n: FlowNode, name: string): string => {
    const f = spec(n, name);
    if (f?.kind !== 'choice') return '';
    const raw = n.data[name];
    const text = raw === undefined ? f.default : String(raw);
    if (f.options.some((o) => o[1] === text)) return text;
    problem(n, `"${text.slice(0, 40)}" is not one of this step's choices. Choose again.`);
    return f.default;
  };
  const deviceOf = (n: FlowNode, type: DeviceType): string | undefined => {
    const name = String(n.data.device ?? '');
    const d = devices.get(name);
    if (!d || d.type !== type) {
      problem(
        n,
        name
          ? `There is no ${type} named "${name}". Choose one in the step.`
          : `Add a ${type} in Devices, then choose it in this step.`,
      );
      return undefined;
    }
    return d.name;
  };
  const needDrivetrain = (n: FlowNode): string | undefined => {
    if (!drivetrain) problem(n, 'Add a drivetrain in Devices to use drivetrain steps.');
    return drivetrain?.name;
  };
  const method = (n: FlowNode, target: string | undefined, name: string, args: Expr[]): Expr =>
    target ? call(target, name, args, n.id) : { k: 'missing', what: 'a device', src: n.id };
  const stmt = (n: FlowNode, expr: Expr): Stmt[] => [{ k: 'expr', expr, src: n.id }];

  const condition = (n: FlowNode): Expr => {
    const check = choice(n, 'check');
    const type = deviceTypeForCheck(check);
    const dev = type ? deviceOf(n, type) : undefined;
    switch (check) {
      case 'bumper_pressed':
      case 'touchled_pressed':
        return method(n, dev, 'pressing', []);
      case 'distance_found':
        return method(n, dev, 'is_object_detected', []);
      case 'distance_below':
        return {
          k: 'bin',
          op: '<',
          left: method(n, dev, 'object_distance', [constant('MM')]),
          right: number(n, 'value', 'the distance'),
        };
      case 'optical_near':
        return method(n, dev, 'is_near_object', []);
      default:
        return { k: 'missing', what: 'a check', src: n.id };
    }
  };

  /** A step that does one thing and then carries on. */
  function action(n: FlowNode): Stmt[] | undefined {
    switch (n.type) {
      case 'drive':
        return stmt(
          n,
          method(n, needDrivetrain(n), 'drive_for', [
            constant(choice(n, 'direction')),
            number(n, 'distance', 'the distance'),
            constant(choice(n, 'units')),
          ]),
        );
      case 'turn':
        return stmt(
          n,
          method(n, needDrivetrain(n), 'turn_for', [
            constant(choice(n, 'direction')),
            number(n, 'angle', 'the angle'),
            constant('DEGREES'),
          ]),
        );
      case 'speed':
        return stmt(
          n,
          method(n, needDrivetrain(n), 'set_drive_velocity', [
            number(n, 'velocity', 'the speed'),
            constant('PERCENT'),
          ]),
        );
      case 'stop':
        return stmt(n, method(n, needDrivetrain(n), 'stop', []));
      case 'spin':
        return stmt(
          n,
          method(n, deviceOf(n, 'motor'), 'spin_for', [
            constant(choice(n, 'direction')),
            number(n, 'amount', 'the amount'),
            constant(choice(n, 'units')),
          ]),
        );
      case 'print': {
        const text = n.data.text;
        if (typeof text !== 'string') problem(n, 'Fill in the text to print.');
        return stmt(
          n,
          call(
            'brain.screen',
            'print',
            [{ k: 'str', value: typeof text === 'string' ? text.slice(0, 80) : '' }],
            n.id,
          ),
        );
      }
      case 'clear':
        return stmt(n, call('brain.screen', 'clear_screen', [], n.id));
      case 'wait':
        return stmt(
          n,
          call(undefined, 'wait', [number(n, 'seconds', 'the time'), constant('SECONDS')], n.id),
        );
      case 'led':
        return stmt(
          n,
          method(n, deviceOf(n, 'touchled'), 'set_color', [constant(choice(n, 'color'))]),
        );
      default:
        return undefined;
    }
  }

  // ── Walking the graph ───────────────────────────────────────────────────
  /** Every step reachable from `from` by any exit. */
  const reach = (from: string): Set<string> => {
    const seen = new Set<string>();
    const queue = [from];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      for (const t of exits.get(id)?.values() ?? []) queue.push(t);
    }
    return seen;
  };
  /** The first step met walking from `from` that is also in `targets`. */
  const firstIn = (from: string, targets: Set<string>): string | undefined => {
    const seen = new Set<string>();
    const queue = [from];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (targets.has(id)) return id;
      for (const t of exits.get(id)?.values() ?? []) queue.push(t);
    }
    return undefined;
  };

  const compiled = new Set<string>();

  function chain(
    startId: string | undefined,
    stops: ReadonlySet<string>,
    active: Set<string>,
  ): Stmt[] {
    const out: Stmt[] = [];
    const mine: string[] = [];
    let cur = startId;
    while (cur && !stops.has(cur)) {
      const n = byId.get(cur);
      if (!n) break;
      if (active.has(cur)) {
        problem(n, LOOP_HINT);
        break;
      }
      active.add(cur);
      mine.push(cur);
      compiled.add(cur);

      const simple = action(n);
      if (simple) {
        out.push(...simple);
        cur = exit(n, 'next');
        continue;
      }
      switch (n.type) {
        case 'end':
          cur = undefined;
          break;
        case 'start':
          problem(n, 'A flow can only begin at its Start step.', 'warning');
          cur = undefined;
          break;
        case 'repeat': {
          const body = chain(exit(n, 'body'), stops, active);
          if (!exit(n, 'body'))
            problem(n, 'Connect steps to "each time"; right now this does nothing.', 'warning');
          out.push({ k: 'repeat', count: number(n, 'count', 'how many times'), body, src: n.id });
          cur = exit(n, 'next');
          break;
        }
        case 'forever': {
          const body = chain(exit(n, 'body'), stops, active);
          if (!exit(n, 'body'))
            problem(n, 'Connect steps to "each time"; right now this does nothing.', 'warning');
          out.push({ k: 'while', cond: { k: 'bool', value: true }, body, src: n.id });
          cur = undefined;
          break;
        }
        case 'wait_until':
          out.push({
            k: 'while',
            cond: { k: 'not', value: condition(n) },
            body: [
              {
                k: 'expr',
                expr: call(undefined, 'wait', [{ k: 'num', value: 5 }, constant('MSEC')], n.id),
              },
            ],
            src: n.id,
          });
          cur = exit(n, 'next');
          break;
        case 'if': {
          const yes = exit(n, 'yes');
          const no = exit(n, 'no');
          const join = yes && no ? firstIn(yes, reach(no)) : undefined;
          const inner = join ? new Set([...stops, join]) : stops;
          const yesBody = chain(yes, inner, active);
          const noBody = chain(no, inner, active);
          if (!yes && !no)
            problem(n, 'Connect the "yes" or "no" exit; right now this does nothing.', 'warning');
          const cond = condition(n);
          if (yesBody.length || noBody.length) {
            // An empty "yes" path reads better as "if not".
            out.push(
              yesBody.length === 0
                ? {
                    k: 'if',
                    branches: [{ cond: { k: 'not', value: cond }, body: noBody }],
                    src: n.id,
                  }
                : {
                    k: 'if',
                    branches: [{ cond, body: yesBody }],
                    ...(noBody.length ? { orelse: noBody } : {}),
                    src: n.id,
                  },
            );
          }
          cur = join;
          break;
        }
        default:
          problem(n, 'This step type is not known.');
          cur = undefined;
      }
    }
    for (const id of mine) active.delete(id);
    return out;
  }

  const starts = doc.nodes.filter((n) => n.type === 'start');
  const first = starts[0];
  let main: Stmt[] = [];
  if (!first) {
    problems.push({ severity: 'warning', message: 'Add a Start step; nothing runs without one.' });
  } else {
    for (const extra of starts.slice(1))
      problem(extra, 'Only the first Start step is used. Remove this one.', 'warning');
    compiled.add(first.id);
    main = chain(exit(first, 'next'), new Set(), new Set([first.id]));
    if (!exit(first, 'next') && doc.nodes.length > 1)
      problem(first, 'Connect Start to the first step.', 'warning');
  }
  for (const n of doc.nodes) {
    if (!compiled.has(n.id) && !(n.type === 'start' && n !== first))
      problem(n, 'This step is not connected to Start, so it will not run.', 'warning');
  }

  const program: Program = {
    header: [
      `Made with VEX IQ Studio Flow from ${sourcePath}.`,
      'Edit the flow; changes made here are not copied back.',
    ],
    devices: deviceDecls(doc.devices, false),
    variables: [],
    functions: [],
    main,
  };
  for (const p of validate(program)) {
    if (
      !problems.some((x) => x.message === p.message || (p.src !== undefined && x.nodeId === p.src))
    ) {
      problems.push({
        severity: p.severity,
        message: p.message,
        ...(p.src ? { nodeId: p.src } : {}),
      });
    }
  }
  return { program, problems };
}

export type FlowCompileResult =
  { ok: true; python: string; problems: FlowProblem[] } | { ok: false; error: string };

/** Flow file text -> Python, with problems. */
export function compileFlow(text: string, sourcePath: string): FlowCompileResult {
  const parsed = parseFlowDoc(text);
  if (!parsed.ok) return parsed;
  const { program, problems } = flowToIR(parsed.doc, sourcePath);
  return { ok: true, python: toPython(program), problems };
}
