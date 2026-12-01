import { describe, expect, it } from 'vitest';
import {
  FLOW_TEMPLATES,
  NODE_SPECS,
  compileFlow,
  defaultData,
  newFlowDoc,
  newNode,
  parseFlowDoc,
  serializeFlowDoc,
  type FlowEdge,
  type FlowNode,
} from './index';

const E = (source: string, sourceHandle: FlowEdge['sourceHandle'], target: string): FlowEdge => ({
  id: `${source}-${sourceHandle}`,
  source,
  sourceHandle,
  target,
});
const N = (id: string, type: string, data: FlowNode['data'] = {}): FlowNode => ({
  ...newNode(id, type, 0, 0),
  data: { ...defaultData(type), ...data },
});
const DEVICES = [
  {
    type: 'drivetrain',
    name: 'drivetrain',
    leftPort: 1,
    rightPort: 6,
    gyro: 'inertial',
    wheelTravel: 200,
  },
  { type: 'bumper', name: 'bumper_1', port: 3 },
  { type: 'distance', name: 'distance_1', port: 4 },
  { type: 'motor', name: 'arm', port: 5, reversed: false },
] as const;
const flow = (nodes: FlowNode[], edges: FlowEdge[]) =>
  serializeFlowDoc(newFlowDoc(nodes, edges, [...DEVICES]));
/** The program's own lines: the part after the device setup. */
const body = (text: string) => {
  const res = compileFlow(text, 'src/main.flow');
  if (!res.ok) throw new Error(res.error);
  const lines = res.python.split('\n');
  const lastDevice = lines.findLastIndex((l) => /^\w+ ?= ?[A-Z]\w*\(/.test(l));
  return {
    code: lines
      .slice(lastDevice + 1)
      .join('\n')
      .trim(),
    problems: res.problems,
  };
};

describe('flow compiler', () => {
  it('compiles the square template to the Python for a square, like the blocks template', () => {
    const { code, problems } = body(FLOW_TEMPLATES.square);
    expect(code).toBe(
      [
        'for repeat_count in range(4):',
        '    drivetrain.drive_for(FORWARD, 200, MM)',
        '    drivetrain.turn_for(RIGHT, 90, DEGREES)',
        'brain.screen.print("Done")',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
  });

  it('writes each step as one call from the reference', () => {
    const { code } = body(
      flow(
        [
          N('s', 'start'),
          N('a', 'speed', { velocity: 30 }),
          N('b', 'stop'),
          N('c', 'spin', { device: 'arm', direction: 'REVERSE', amount: 2, units: 'TURNS' }),
          N('d', 'wait', { seconds: 0.5 }),
          N('e', 'clear'),
        ],
        [
          E('s', 'next', 'a'),
          E('a', 'next', 'b'),
          E('b', 'next', 'c'),
          E('c', 'next', 'd'),
          E('d', 'next', 'e'),
        ],
      ),
    );
    expect(code).toBe(
      [
        'drivetrain.set_drive_velocity(30, PERCENT)',
        'drivetrain.stop()',
        'arm.spin_for(REVERSE, 2, TURNS)',
        'wait(0.5, SECONDS)',
        'brain.screen.clear_screen()',
      ].join('\n'),
    );
  });

  it('runs "yes" or "no", then carries on where the two paths meet', () => {
    const { code, problems } = body(
      flow(
        [
          N('s', 'start'),
          N('if', 'if', { check: 'bumper_pressed', device: 'bumper_1' }),
          N('y', 'print', { text: 'yes' }),
          N('n', 'print', { text: 'no' }),
          N('after', 'print', { text: 'after' }),
        ],
        [
          E('s', 'next', 'if'),
          E('if', 'yes', 'y'),
          E('if', 'no', 'n'),
          E('y', 'next', 'after'),
          E('n', 'next', 'after'),
        ],
      ),
    );
    expect(code).toBe(
      [
        'if bumper_1.pressing():',
        '    brain.screen.print("yes")',
        'else:',
        '    brain.screen.print("no")',
        'brain.screen.print("after")',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
  });

  it('lets paths end separately, and reads an empty "yes" as "if not"', () => {
    const split = body(
      flow(
        [
          N('s', 'start'),
          N('if', 'if', { check: 'distance_found', device: 'distance_1' }),
          N('y', 'print', { text: 'y' }),
          N('e', 'end'),
        ],
        [E('s', 'next', 'if'), E('if', 'yes', 'y'), E('if', 'no', 'e')],
      ),
    );
    expect(split.code).toBe('if distance_1.is_object_detected():\n    brain.screen.print("y")');
    const inverted = body(
      flow(
        [
          N('s', 'start'),
          N('if', 'if', { check: 'distance_below', device: 'distance_1', value: 80 }),
          N('n', 'print', { text: 'far' }),
        ],
        [E('s', 'next', 'if'), E('if', 'no', 'n')],
      ),
    );
    expect(inverted.code).toBe(
      'if not distance_1.object_distance(MM) < 80:\n    brain.screen.print("far")',
    );
  });

  it('writes Forever and Wait until the way the blocks do', () => {
    const { code } = body(
      flow(
        [
          N('s', 'start'),
          N('w', 'wait_until', { check: 'bumper_pressed', device: 'bumper_1' }),
          N('f', 'forever'),
          N('d', 'drive'),
        ],
        [E('s', 'next', 'w'), E('w', 'next', 'f'), E('f', 'body', 'd')],
      ),
    );
    expect(code).toBe(
      [
        'while not bumper_1.pressing():',
        '    wait(5, MSEC)',
        'while True:',
        '    drivetrain.drive_for(FORWARD, 200, MM)',
      ].join('\n'),
    );
  });

  it('reports a connection back to an earlier step instead of looping forever', () => {
    const res = body(
      flow(
        [N('s', 'start'), N('a', 'drive'), N('b', 'turn')],
        [E('s', 'next', 'a'), E('a', 'next', 'b'), E('b', 'next', 'a')],
      ),
    );
    expect(res.problems).toEqual([
      expect.objectContaining({
        nodeId: 'a',
        message: expect.stringContaining('Repeat or Forever'),
      }),
    ]);
    expect(res.code).toContain('turn_for');
  });

  it('warns about a missing Start, extra Starts, loose steps and empty loops', () => {
    expect(body(flow([N('a', 'drive')], [])).problems.map((p) => p.message)).toEqual(
      expect.arrayContaining(['Add a Start step; nothing runs without one.']),
    );
    const res = body(
      flow(
        [N('s', 'start'), N('s2', 'start'), N('loose', 'drive'), N('r', 'repeat')],
        [E('s', 'next', 'r')],
      ),
    );
    const by = Object.fromEntries(res.problems.map((p) => [p.nodeId, p.message]));
    expect(by.s2).toContain('Only the first Start');
    expect(by.loose).toContain('not connected to Start');
    expect(by.r).toContain('each time');
  });

  it('puts problems on the step that has them', () => {
    const none = body(
      flow([N('s', 'start'), N('m', 'spin', { device: '' })], [E('s', 'next', 'm')]),
    );
    expect(none.problems).toEqual([
      expect.objectContaining({ nodeId: 'm', message: expect.stringContaining('Add a motor') }),
    ]);
    const wrongType = body(
      flow([N('s', 'start'), N('m', 'spin', { device: 'bumper_1' })], [E('s', 'next', 'm')]),
    );
    expect(wrongType.problems[0]!.message).toContain('no motor named "bumper_1"');
    const noDrive = compileFlow(
      serializeFlowDoc(newFlowDoc([N('s', 'start'), N('d', 'drive')], [E('s', 'next', 'd')], [])),
      'x.flow',
    );
    expect(noDrive.ok && noDrive.problems.some((p) => p.message.includes('Add a drivetrain'))).toBe(
      true,
    );
  });

  it('never lets a hand-edited value reach the Python', () => {
    const res = body(
      flow(
        [
          N('s', 'start'),
          N('d', 'drive', { direction: 'FORWARD); import os #', distance: 'abc' }),
          N('t', 'turn', { angle: 99999 }),
          N('p', 'print', { text: 'say "hi"\n# x' }),
        ],
        [E('s', 'next', 'd'), E('d', 'next', 't'), E('t', 'next', 'p')],
      ),
    );
    expect(res.code).not.toContain('import os');
    expect(res.problems.map((p) => p.nodeId).sort()).toEqual(['d', 'd', 't']);
    expect(res.code).toContain('brain.screen.print("say \\"hi\\"');
  });

  it('ignores extra or impossible connections and says so', () => {
    const res = body(
      flow(
        [N('s', 'start'), N('a', 'drive'), N('b', 'turn'), N('c', 'drive')],
        [
          E('s', 'next', 'a'),
          { ...E('s', 'next', 'b'), id: 'dup' },
          E('a', 'yes', 'c'),
          E('a', 'next', 'ghost'),
        ],
      ),
    );
    expect(res.problems.map((p) => p.message)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('only the first is used'),
        expect.stringContaining('no "yes" exit'),
        'A connection points to a step that no longer exists.',
      ]),
    );
  });
});

describe('flow file', () => {
  it('round-trips and ships valid templates', () => {
    for (const t of Object.values(FLOW_TEMPLATES)) {
      const parsed = parseFlowDoc(t);
      expect(parsed.ok).toBe(true);
      expect(parsed.ok && serializeFlowDoc(parsed.doc)).toBe(t);
    }
  });

  it('reports damaged and newer files instead of loading them', () => {
    expect(parseFlowDoc('nope')).toEqual({ ok: false, error: 'This flow file is not valid JSON.' });
    const good = JSON.parse(FLOW_TEMPLATES.square);
    expect(parseFlowDoc(JSON.stringify({ ...good, formatVersion: 9 }))).toEqual({
      ok: false,
      error: 'This flow file was made by a newer version of VEX IQ Studio.',
    });
    const bad = (mutate: (d: typeof good) => void) => {
      const d = structuredClone(good);
      mutate(d);
      return parseFlowDoc(JSON.stringify(d));
    };
    expect(bad((d) => (d.nodes[0].type = 'explode')).ok).toBe(false);
    expect(bad((d) => (d.nodes[1].id = 'start')).ok).toBe(false);
    expect(bad((d) => (d.edges[0].sourceHandle = 'sideways')).ok).toBe(false);
    expect(bad((d) => (d.nodes[0].x = 1e9)).ok).toBe(false);
  });

  it('has a spec with defaults for every step type', () => {
    for (const s of NODE_SPECS) {
      const data = defaultData(s.type);
      for (const f of s.fields) if (f.kind !== 'device') expect(data[f.name]).toBeDefined();
    }
  });
});
