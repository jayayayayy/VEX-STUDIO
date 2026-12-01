import { describe, expect, it } from 'vitest';
import { analyze } from '@viq/vex-gen2';
import { call, constant, num, str, toPython, v, validate, type Expr, type Program } from './index';
import { exprToPython } from './index';

const empty: Program = { header: [], devices: [], variables: [], functions: [], main: [] };
const bin = (op: Extract<Expr, { k: 'bin' }>['op'], left: Expr, right: Expr): Expr => ({
  k: 'bin',
  op,
  left,
  right,
});

describe('expressions', () => {
  it('prints literals', () => {
    expect(exprToPython(num(3))).toBe('3');
    expect(exprToPython(num(2.5))).toBe('2.5');
    expect(exprToPython(num(0.1 + 0.2))).toBe('0.3');
    expect(exprToPython(str('say "hi"\n'))).toBe('"say \\"hi\\"\\n"');
    expect(exprToPython({ k: 'bool', value: false })).toBe('False');
    expect(exprToPython({ k: 'missing', what: 'a number' })).toBe('None');
  });

  it('adds parentheses only where precedence needs them', () => {
    expect(exprToPython(bin('*', bin('+', v('a'), v('b')), v('c')))).toBe('(a + b) * c');
    expect(exprToPython(bin('+', v('a'), bin('*', v('b'), v('c'))))).toBe('a + b * c');
    expect(exprToPython(bin('-', v('a'), bin('-', v('b'), v('c'))))).toBe('a - (b - c)');
    expect(exprToPython(bin('-', bin('-', v('a'), v('b')), v('c')))).toBe('a - b - c');
    expect(exprToPython(bin('**', v('a'), bin('**', v('b'), v('c'))))).toBe('a ** b ** c');
    expect(exprToPython(bin('**', num(-2), num(2)))).toBe('(-2) ** 2');
    expect(exprToPython(bin('and', bin('<', v('a'), num(1)), { k: 'not', value: v('b') }))).toBe(
      'a < 1 and not b',
    );
    expect(exprToPython(bin('==', bin('<', v('a'), v('b')), { k: 'bool', value: true }))).toBe(
      '(a < b) == True',
    );
  });

  it('prints calls', () => {
    expect(
      exprToPython(
        call('drivetrain', 'drive_for', [constant('FORWARD'), num(200), constant('MM')]),
      ),
    ).toBe('drivetrain.drive_for(FORWARD, 200, MM)');
    expect(exprToPython(call(undefined, 'wait', [num(1), constant('SECONDS')]))).toBe(
      'wait(1, SECONDS)',
    );
  });
});

describe('programs', () => {
  const program: Program = {
    header: ['Generated from src/main.blocks'],
    devices: [
      {
        name: 'arm',
        create: call(undefined, 'Motor', [constant('Ports.PORT10')]),
        comment: 'Arm motor',
      },
    ],
    variables: [{ name: 'count', initial: num(0) }],
    functions: [
      {
        name: 'raise_arm',
        params: ['angle'],
        body: [
          {
            k: 'expr',
            expr: call('arm', 'spin_for', [constant('FORWARD'), v('angle'), constant('DEGREES')]),
          },
          { k: 'augassign', name: 'count', op: '+', value: num(1) },
        ],
      },
      { name: 'nothing', params: [], body: [] },
    ],
    main: [
      {
        k: 'repeat',
        count: num(3),
        body: [{ k: 'expr', expr: call(undefined, 'raise_arm', [num(90)]) }],
      },
      { k: 'repeat', count: v('count'), body: [] },
      {
        k: 'if',
        branches: [
          {
            cond: bin('>', v('count'), num(2)),
            body: [{ k: 'expr', expr: call('brain.screen', 'print', [str('Done')]) }],
          },
          { cond: bin('==', v('count'), num(2)), body: [] },
        ],
        orelse: [{ k: 'assign', name: 'count', value: num(0) }],
      },
      {
        k: 'while',
        cond: { k: 'bool', value: true },
        body: [{ k: 'expr', expr: call(undefined, 'wait', [num(20), constant('MSEC')]) }],
      },
    ],
  };

  it('prints the whole file in the expected layout', () => {
    expect(toPython(program)).toBe(`# Generated from src/main.blocks

from vex import *

# Arm motor
arm = Motor(Ports.PORT10)

count = 0


def raise_arm(angle):
    global count
    arm.spin_for(FORWARD, angle, DEGREES)
    count += 1


def nothing():
    pass


for repeat_count in range(3):
    raise_arm(90)
for repeat_count in range(int(count)):
    pass
if count > 2:
    brain.screen.print("Done")
elif count == 2:
    pass
else:
    count = 0
while True:
    wait(20, MSEC)
`);
  });

  it('produces code the VEX checker accepts', () => {
    const problems = analyze(toPython(program)).filter((d) => d.code !== 'missing-import');
    expect(problems).toEqual([]);
  });

  it('handles an empty program', () => {
    expect(toPython(empty)).toBe('from vex import *\n');
  });
});

describe('validate', () => {
  it('reports missing inputs with their source', () => {
    const p: Program = {
      ...empty,
      main: [
        {
          k: 'expr',
          expr: call(undefined, 'wait', [
            { k: 'missing', what: 'a time', src: 'b1' },
            constant('SECONDS'),
          ]),
        },
      ],
    };
    expect(validate(p)).toEqual([{ severity: 'error', message: 'Missing a time.', src: 'b1' }]);
  });

  it('reports break outside loops, bad names and duplicate functions', () => {
    const p: Program = {
      ...empty,
      devices: [
        { name: 'class', create: call(undefined, 'Motor', []) },
        { name: 'm', create: call(undefined, 'Motor', []) },
        { name: 'm', create: call(undefined, 'Motor', []) },
      ],
      variables: [{ name: '2x', initial: num(0) }],
      functions: [
        { name: 'f', params: [], body: [] },
        { name: 'f', params: [], body: [], src: 'f2' },
      ],
      main: [
        { k: 'break', src: 'b' },
        { k: 'while', cond: { k: 'bool', value: true }, body: [{ k: 'break' }] },
      ],
    };
    expect(validate(p).map((x) => x.message)).toEqual([
      '"class" is not a valid device name.',
      'Two devices are named "m".',
      '"2x" is not a valid variable name.',
      'Two functions are named "f".',
      '"Break" only works inside a loop.',
    ]);
  });
});
