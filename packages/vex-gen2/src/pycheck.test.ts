import { describe, expect, it } from 'vitest';
import { analyze, quickFixes } from './index';

const run = (code: string) =>
  analyze(`from vex import *\n${code}`).map((d) => `${d.code}:${d.message}`);
const codes = (code: string) => analyze(`from vex import *\n${code}`).map((d) => d.code);
const apply = (text: string, fix: { from: number; to: number; text: string }) =>
  text.slice(0, fix.from) + fix.text + text.slice(fix.to);

describe('misspelled names', () => {
  it('suggests the name that exists, and offers the fix', () => {
    const text =
      'from vex import *\ndrivetrain = SmartDrive(a, b, c, 200)\ndrivtrain.drive(FORWARD)\n';
    const [d] = analyze(text).filter((x) => x.code === 'undefined-name');
    expect(d?.message).toBe('"drivtrain" is not defined. Did you mean drivetrain?');
    expect(apply(text, quickFixes(d!)[0]!)).toContain('drivetrain.drive(FORWARD)');
  });

  it('catches a misspelled VEX name and a misspelled Python builtin', () => {
    expect(run('brian.screen.print("x")\n')).toContain(
      'undefined-name:"brian" is not defined. Did you mean brain?',
    );
    expect(codes('for i in rnage(3):\n    pass\n')).toContain('undefined-name');
  });

  it('stays quiet about names it cannot know come from elsewhere', () => {
    // A name nothing resembles may come from `from vex import *`, so it is not reported.
    expect(codes('zorblax()\n')).toEqual([]);
    expect(
      analyze('from mylib import *\nbrian = 1\nbrain2 = brian + brin\n').map((d) => d.code),
    ).toEqual([]);
  });

  it('understands every way Python binds a name', () => {
    const code = `import math
import os.path
from random import randint as roll
count = 0
a, b = 1, 2
(c, d) = (3, 4)
for i, j in enumerate([1]):
    pass
with open("f") as handle:
    pass
try:
    pass
except Exception as err:
    print(err)
squares = [n * n for n in range(4)]
double = lambda q: q * 2
if (found := 3):
    pass
def outer(x, y=count, *rest, **extra):
    inner = x
    def nested():
        return inner + y
    return nested() + len(rest) + len(extra)
class Robot(object):
    speed = 5
    def go(self):
        return self.speed
stuff = [math.pi, os.path, roll(1, 2), a, b, c, d, i, j, handle, squares, double(1), found, outer(1), Robot()]
print(stuff)
`;
    expect(codes(code)).toEqual([]);
  });
});

describe('unused variables', () => {
  it('flags a local that is set and never read', () => {
    expect(run('def go():\n    speed = 50\n    brain.screen.print("go")\n')).toEqual([
      'unused-variable:"speed" is set but never used.',
    ]);
  });

  it('does not flag variables that are used, passed on, or deliberately ignored', () => {
    expect(
      codes('def go():\n    speed = 50\n    drivetrain.set_drive_velocity(speed, PERCENT)\n'),
    ).toEqual([]);
    expect(codes('def go():\n    _ignored = 1\n    left, right = 1, 2\n    return left\n')).toEqual(
      [],
    );
    expect(
      codes('def go():\n    n = 1\n    def later():\n        return n\n    return later\n'),
    ).toEqual([]);
    // Program-level variables are often device setup; they are not checked.
    expect(codes('led = Touchled(Ports.PORT2)\nspare = 1\n')).toEqual([]);
  });
});

describe('changing a program variable inside a function', () => {
  const code = 'count = 0\ndef on_press():\n    count += 1\n    brain.screen.print(count)\n';

  it('warns, and the fix adds global', () => {
    const text = `from vex import *\n${code}`;
    const [d] = analyze(text).filter((x) => x.code === 'needs-global');
    expect(d?.message).toContain('Add "global count"');
    expect(apply(text, quickFixes(d!)[0]!)).toContain(
      'def on_press():\n    global count\n    count += 1',
    );
  });

  it('is fine with global, with a local of the same name, or with a parameter', () => {
    expect(codes('count = 0\ndef f():\n    global count\n    count += 1\n')).toEqual([]);
    expect(codes('count = 0\ndef f():\n    count = 5\n    count += 1\n    return count\n')).toEqual(
      [],
    );
    expect(codes('count = 0\ndef f(count):\n    count += 1\n    return count\n')).toEqual([]);
  });

  it('suggests nonlocal for a variable of an outer function', () => {
    expect(
      run('def outer():\n    total = 0\n    def add():\n        total += 1\n    return add\n'),
    ).toContain(
      'needs-global:"total" belongs outside this function, so Python stops here with an error. Add "nonlocal total" at the top of the function.',
    );
  });
});

describe('handlers', () => {
  it('flags a handler that is called instead of passed, and fixes it', () => {
    const text =
      'from vex import *\nbumper_1 = Bumper(Ports.PORT1)\ndef on_press():\n    pass\nbumper_1.pressed(on_press())\n';
    const [d] = analyze(text).filter((x) => x.code === 'call-instead-of-pass');
    expect(d?.message).toContain('Writing on_press() runs it right now.');
    expect(apply(text, quickFixes(d!)[0]!)).toContain('bumper_1.pressed(on_press)\n');
  });

  it('accepts a handler passed as the function itself', () => {
    expect(
      codes(
        'bumper_1 = Bumper(Ports.PORT1)\ndef on_press():\n    pass\nbumper_1.pressed(on_press)\n',
      ),
    ).toEqual([]);
  });
});

describe('your own functions', () => {
  it('flags the wrong number of arguments', () => {
    expect(run('def move(distance, speed):\n    pass\nmove(100)\n')).toEqual([
      'wrong-arg-count:move takes 2 arguments but 1 is given.',
    ]);
  });

  it('leaves calls alone when it cannot be sure', () => {
    expect(codes('def move(distance, speed=50):\n    pass\nmove(100)\n')).toEqual([]);
    expect(codes('def move(*args):\n    pass\nmove(1, 2, 3)\n')).toEqual([]);
    expect(codes('def move(a, b):\n    pass\nmove(*pair)\n')).toEqual([]);
    expect(codes('def move(a, b):\n    pass\nmove(1, b=2)\n')).toEqual([]);
    expect(codes('def move(a):\n    pass\nmove = print\nmove(1, 2)\n')).toEqual([]);
  });
});

describe('unreachable code and repeated functions', () => {
  it('notes code after return, break or continue', () => {
    expect(run('def f():\n    return 1\n    print("never")\n')).toEqual([
      'unreachable:This code never runs: it comes after "return".',
    ]);
    expect(codes('while True:\n    break\n    print("never")\n')).toEqual(['unreachable']);
    expect(codes('def f(x):\n    if x:\n        return 1\n    return 2\n')).toEqual([]);
  });

  it('notes a function defined twice', () => {
    expect(codes('def f():\n    pass\ndef f():\n    pass\n')).toEqual(['duplicate-function']);
  });
});

describe('working programs get no alarms', () => {
  const programs: Record<string, string> = {
    'drive and turn': `brain = Brain()
brain_inertial = Inertial()
left_drive_smart = Motor(Ports.PORT1, 1.0, False)
right_drive_smart = Motor(Ports.PORT6, 1.0, True)
drivetrain = SmartDrive(left_drive_smart, right_drive_smart, brain_inertial, 200)
drivetrain.set_drive_velocity(50, PERCENT)
for repeat_count in range(4):
    drivetrain.drive_for(FORWARD, 200, MM)
    drivetrain.turn_for(RIGHT, 90, DEGREES)
`,
    'controller loop with threads and events': `brain = Brain()
controller = Controller()
arm = Motor(Ports.PORT10)
score = 0
def spin_arm():
    while True:
        if controller.buttonRUp.pressing():
            arm.spin(FORWARD)
        else:
            arm.stop()
        wait(20, MSEC)
def count_hit():
    global score
    score += 1
    brain.screen.print(score)
bumper_1 = Bumper(Ports.PORT8)
bumper_1.pressed(count_hit)
t = Thread(spin_arm)
while True:
    wait(100, MSEC)
`,
    'classes, comprehensions and try': `import time
class Lap:
    def __init__(self, n):
        self.n = n
    def double(self):
        return Lap(self.n * 2)
laps = [Lap(i) for i in range(3)]
best = max(l.n for l in laps)
try:
    value = int("4")
except ValueError as e:
    value = 0
print([best, value, time])
`,
  };
  for (const [name, code] of Object.entries(programs)) {
    it(name, () =>
      expect(
        analyze(code).filter((d) => d.severity !== 'info' || d.code !== 'missing-import'),
      ).toEqual([]),
    );
  }

  it('skips the general checks while there are syntax errors', () => {
    expect(codes('def f(:\n    brian = 1\n').every((c) => c === 'syntax')).toBe(true);
  });
});
