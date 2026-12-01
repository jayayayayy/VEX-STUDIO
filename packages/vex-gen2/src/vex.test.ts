import { describe, expect, it } from 'vitest';
import {
  CLASSES,
  DOCS_BASE,
  MODEL,
  SNIPPETS,
  analyze,
  callContext,
  complete,
  hoverAt,
  quickFixes,
  signatureAt,
  symbolTable,
} from './index';

const PROGRAM = `from vex import *

brain = Brain()
brain_inertial = Inertial()
left_drive = Motor(Ports.PORT1, 1.0, False)
right_drive = Motor(Ports.PORT6, 1.0, True)
drivetrain = SmartDrive(left_drive, right_drive, brain_inertial, 200)
arm = Motor(Ports.PORT10)
bumper_1 = Bumper(Ports.PORT8)

drivetrain.drive_for(FORWARD, 200, MM)
drivetrain.turn_for(RIGHT, 90, DEGREES)
arm.spin_for(FORWARD, 90, DEGREES)
brain.screen.print("Done")
wait(1, SECONDS)
`;

/** Text with a | marking the cursor. */
function at(src: string): [string, number] {
  const i = src.indexOf('|');
  return [src.slice(0, i) + src.slice(i + 1), i];
}
const labels = (src: string) => complete(...at(src)).map((c) => c.label);
const codes = (src: string) => analyze(src).map((d) => d.code);

describe('API model', () => {
  it('links every class to the official reference and parses every signature', () => {
    for (const c of CLASSES)
      expect(MODEL.classes.get(c.name)!.docs.startsWith(DOCS_BASE)).toBe(true);
    expect(MODEL.classes.get('Drivetrain')!.members.get('drive_for')).toMatchObject({
      params: [
        { name: 'direction', optional: false, values: ['FORWARD', 'REVERSE'] },
        { name: 'distance', optional: false },
        { name: 'units', optional: true, values: ['INCHES', 'MM', 'DistanceUnits.CM'] },
        expect.anything(),
        expect.anything(),
        { name: 'wait', optional: true },
      ],
    });
  });

  it('gives motor groups the motor methods and exposes enums and ports', () => {
    expect(MODEL.classes.get('MotorGroup')!.members.has('spin_for')).toBe(true);
    expect([...MODEL.enums.get('Ports')!]).toHaveLength(12);
    expect(MODEL.enums.get('Color')!.has('RED')).toBe(true);
    expect(MODEL.constants.has('FORWARD')).toBe(true);
  });

  it('infers variable types from constructors and default names', () => {
    const t = symbolTable(PROGRAM);
    expect(t.get('arm')).toBe('Motor');
    expect(t.get('drivetrain')).toBe('Drivetrain');
    expect(t.get('bumper_1')).toBe('Bumper');
    expect(symbolTable('').get('brain')).toBe('Brain');
  });
});

describe('snippets', () => {
  it('only use members the official reference lists', () => {
    for (const sn of SNIPPETS) {
      for (const use of sn.uses) {
        const [owner, member] = use.split('.');
        if (member === undefined) {
          expect(MODEL.functions.has(owner!) || MODEL.constructors.has(owner!), use).toBe(true);
        } else {
          expect(MODEL.classes.get(owner!)?.members.has(member), use).toBe(true);
        }
      }
    }
  });

  it('are valid Python with matching tab stops, and offered only where a statement starts', () => {
    for (const sn of SNIPPETS) {
      // Fill every tab stop with its placeholder, then check the result has no VEX problems.
      const filled = sn.body.replace(/\$\{\d+:([^}]*)\}/g, '$1');
      expect(filled, sn.prefix).not.toContain('${');
      expect(
        analyze(`from vex import *\n${filled}\n`).filter((d) => d.severity === 'error'),
      ).toEqual([]);
    }
    const labels = (text: string) => complete(text, text.length).map((c) => c.label);
    expect(labels('while')).toContain('while True');
    expect(labels('  ')).toContain('thread');
    expect(labels('x = ')).not.toContain('while True');
    expect(labels('wait(')).not.toContain('while True');
  });
});

describe('completions', () => {
  it('lists members of typed objects, following properties', () => {
    expect(labels('arm = Motor(Ports.PORT1)\narm.|')).toEqual(
      expect.arrayContaining(['spin', 'spin_for', 'set_velocity']),
    );
    expect(labels('brain.|')).toEqual(
      expect.arrayContaining(['screen', 'battery', 'timer', 'buttonLeft', 'play_note']),
    );
    expect(labels('brain.screen.pr|')).toEqual(expect.arrayContaining(['print', 'print_at']));
    expect(labels('controller.axisA.|')).toEqual(['position', 'changed']);
  });

  it('lists enum values and ports', () => {
    expect(labels('x = Ports.|')).toHaveLength(12);
    expect(labels('c = Color.|')).toContain('RED');
  });

  it('puts the allowed values for the current argument first', () => {
    const first = (src: string) =>
      complete(...at(src))
        .filter((c) => c.rank === 0)
        .map((c) => c.label);
    expect(first('drivetrain.drive_for(|')).toEqual(['FORWARD', 'REVERSE']);
    expect(first('drivetrain.drive_for(FORWARD, 100, |')).toEqual([
      'INCHES',
      'MM',
      'DistanceUnits.CM',
    ]);
    expect(first('drivetrain.turn_for(RIGHT, 90, DEGREES, wait=|')).toEqual(['True', 'False']);
    expect(first('m = Motor(|')).toContain('Ports.PORT12');
    expect(first('wait(1, |')).toEqual(['MSEC', 'SECONDS']);
  });

  it('offers variables, functions and constructors at the start of a statement', () => {
    const l = labels(PROGRAM + 'a|');
    expect(l).toEqual(expect.arrayContaining(['arm', 'wait', 'Motor', 'SmartDrive', 'FORWARD']));
  });

  it('offers nothing inside strings, comments, numbers or unknown objects', () => {
    expect(labels('print("brain.|')).toEqual([]);
    expect(labels('# drivetrain.|')).toEqual([]);
    expect(labels('x = 1.|')).toEqual([]);
    expect(labels('foo.|')).toEqual([]);
  });

  it('builds snippets with required parameters only', () => {
    const c = complete(...at('drivetrain.|')).find((x) => x.label === 'drive_for')!;
    expect(c.insert).toBe('drive_for(${1:direction}, ${2:distance})');
    expect(c.snippet).toBe(true);
  });
});

describe('signature help and hover', () => {
  it('finds the call and the active parameter', () => {
    expect(callContext(...at('drivetrain.drive_for(FORWARD, 2|'))).toEqual({
      callee: 'drivetrain.drive_for',
      index: 1,
    });
    expect(callContext(...at('x = (1, |'))).toBeUndefined();
    const sig = signatureAt(...at('drivetrain.turn_for(RIGHT, 90, |'))!;
    expect(sig.label).toBe(
      'drivetrain.turn_for(direction, angle, units?, velocity?, units_v?, wait?)',
    );
    expect(sig.active).toBe(2);
    expect(sig.params[2]!.documentation).toContain('DEGREES');
    expect(signatureAt(...at('MotorGroup(a, b, c|'))!.active).toBe(0);
  });

  it('describes methods, constructors, variables and constants', () => {
    expect(hoverAt(...at('drivetrain.dri|ve_for(FORWARD, 1)'))!.contents).toContain(
      'drivetrain.drive_for(direction, distance',
    );
    expect(hoverAt(...at('m = Mot|or(Ports.PORT1)'))!.contents).toContain(
      'Motor(smartport, gears?, reverse?)',
    );
    expect(hoverAt(...at('arm = Motor(Ports.PORT1)\nar|m.stop()'))!.contents).toContain('Motor');
    expect(hoverAt(...at('x = FORW|ARD'))!.contents).toContain('VEX constant');
    expect(hoverAt(...at('x = Color.RE|D'))!.contents).toContain('Color.RED');
    expect(hoverAt(...at('x = some_th|ing'))).toBeUndefined();
  });
});

describe('diagnostics', () => {
  it('accepts a correct program', () => {
    expect(analyze(PROGRAM)).toEqual([]);
  });

  it('reports syntax errors, including unfinished code', () => {
    expect(codes('x = (1, 2\n')).toContain('syntax');
    expect(analyze('if x\n  y = 1\n')[0]!.severity).toBe('error');
    expect(analyze('print("hi"')[0]!.message).toMatch(/ends too early/);
  });

  it('flags unknown members with a suggestion', () => {
    const d = analyze('drivetrain.drve(FORWARD)\n')[0]!;
    expect(d).toMatchObject({ code: 'unknown-member', severity: 'warning' });
    expect(d.message).toBe('Drivetrain has no drve. Did you mean drive?');
    expect(analyze('x = Color.REDD\n')[0]!.message).toMatch(/Did you mean RED/);
  });

  it('flags wrong argument counts and keywords', () => {
    expect(codes('drivetrain.drive_for(FORWARD)\n')).toEqual(['missing-args']);
    expect(codes('drivetrain.stop(BRAKE, 1)\n')).toEqual(['too-many-args']);
    expect(codes('drivetrain.drive_for(FORWARD, 10, speed=5)\n')).toEqual(['unknown-keyword']);
    expect(codes('drivetrain.drive_for(FORWARD, 10, wait=False)\n')).toEqual([]);
    expect(codes('g = MotorGroup(a, b, c, d)\n')).toEqual([]);
  });

  it('flags constants that do not belong to a parameter', () => {
    const d = analyze('drivetrain.drive_for(LEFT, 10)\n')[0]!;
    expect(d).toMatchObject({ code: 'bad-value' });
    expect(d.message).toBe('direction should be FORWARD or REVERSE.');
    // Variables and expressions are not judged.
    expect(codes('d = LEFT\ndrivetrain.drive_for(d, 10)\n')).toEqual([]);
  });

  it('flags calling a property', () => {
    expect(codes('brain.screen().print("x")\n')).toEqual(['not-callable']);
  });

  it('leaves ordinary Python alone', () => {
    expect(
      analyze('def f(a, b=2):\n    return [x * b for x in range(a)]\n\nprint(f(3))\n'),
    ).toEqual([]);
  });

  it('notes a missing import when the VEX API is used', () => {
    expect(codes('brain = Brain()\n')).toEqual(['missing-import']);
  });
});

describe('quick fixes', () => {
  const apply = (text: string) => {
    const d = analyze(text)[0]!;
    const f = quickFixes(d)[0]!;
    return { title: f.title, text: text.slice(0, f.from) + f.text + text.slice(f.to) };
  };

  it('replaces a misspelled member', () => {
    expect(apply('drivetrain.drve(FORWARD)\n')).toEqual({
      title: 'Change to drive',
      text: 'drivetrain.drive(FORWARD)\n',
    });
    expect(apply('x = Color.REDD\n').text).toBe('x = Color.RED\n');
  });

  it('adds the missing import', () => {
    expect(apply('brain = Brain()\n')).toEqual({
      title: 'Add "from vex import *"',
      text: 'from vex import *\n\nbrain = Brain()\n',
    });
  });

  it('offers nothing for problems without a safe fix', () => {
    expect(quickFixes(analyze('drivetrain.drive_for(FORWARD)\n')[0]!)).toEqual([]);
  });
});

describe('AI Vision sensor and return types', () => {
  const VISION = `from vex import *

ai_vision_1 = AiVision(Ports.PORT1, AiVision.ALL_AIOBJS)
objects = ai_vision_1.take_snapshot(AiVision.ALL_AIOBJS)
`;

  it('knows the sensor, its signature values and the pixel properties', () => {
    expect(MODEL.constructors.get('AiVision')).toMatchObject({ owner: 'AiVision' });
    expect([...MODEL.enums.get('AiVision')!].sort()).toEqual(['ALL_AIOBJS', 'ALL_TAGS']);
    const snap = MODEL.classes.get('AiVision')!.members.get('take_snapshot');
    expect(snap).toMatchObject({ returns: 'AiVisionObject[]' });
    expect([...MODEL.classes.get('AiVisionObject')!.members.keys()].sort()).toEqual([
      'angle',
      'centerX',
      'centerY',
      'exists',
      'height',
      'id',
      'originX',
      'originY',
      'score',
      'width',
    ]);
  });

  it('follows what a call returns through variables, indexes and loops', () => {
    const table = symbolTable(
      `${VISION}first = objects[0]\nfor tag in sorted(ai_vision_1.take_snapshot(AiVision.ALL_TAGS), key=id):\n    pass\n`,
    );
    expect(table.get('ai_vision_1')).toBe('AiVision');
    expect(table.get('objects')).toBe('AiVisionObject[]');
    expect(table.get('first')).toBe('AiVisionObject');
    expect(table.get('tag')).toBe('AiVisionObject');
  });

  it('completes the properties of an object from a snapshot', () => {
    expect(labels(`${VISION}objects[0].|`)).toEqual(
      expect.arrayContaining(['width', 'centerX', 'score']),
    );
    expect(labels(`${VISION}for obj in objects:\n    obj.|`)).toContain('originY');
    expect(labels(`${VISION}ai_vision_1.|`)).toEqual(
      expect.arrayContaining(['take_snapshot', 'installed']),
    );
    // The tuple itself is plain Python: nothing of ours to offer.
    expect(labels(`${VISION}objects.|`)).toEqual([]);
  });

  it('warns about a misspelt property and a wrong constant, not about valid code', () => {
    expect(codes(`${VISION}print(objects[0].widht)\n`)).toContain('unknown-member');
    expect(codes(`${VISION}print(objects[0].width, objects[0].score)\n`)).not.toContain(
      'unknown-member',
    );
    expect(codes(`${VISION}ai_vision_1.take_snapshot(AiVision.ALL_TAG)\n`)).toContain(
      'unknown-member',
    );
    // Colour signatures come from VEXcode's own configuration, which we cannot see.
    expect(
      codes(`${VISION}red = ai_vision_1.take_snapshot(ai_vision_1__RED_BOX, 3)\n`),
    ).not.toContain('bad-value');
  });

  it('shows the type on hover without inventing a reference name for the object', () => {
    const [src, i] = at(`${VISION}fir|st = objects[0]\n`);
    expect(hoverAt(src, i)?.contents).toContain('AI Vision object');
    const [src2, j] = at(`${VISION}print(objects[0].wid|th)\n`);
    expect(hoverAt(src2, j)?.contents).toContain('`objects[0].width`: int');
  });

  it('suggests the real class name, never the helper type', () => {
    const [d] = analyze(`${VISION}y = AiVisio(Ports.PORT2)\n`).filter(
      (x) => x.code === 'undefined-name',
    );
    expect(d?.message).toBe('"AiVisio" is not defined. Did you mean AiVision?');
  });
});
