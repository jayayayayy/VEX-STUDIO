import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  ProjectError,
  TEMPLATES,
  addFile,
  bundleFileName,
  copyName,
  createProject,
  deleteFile,
  duplicateProject,
  exportBundle,
  importBundle,
  importVexcode,
  isVexcodeFile,
  kindForPath,
  parseManifest,
  previewOf,
  renameFile,
  renameProject,
  slugify,
  updateFile,
  updateProjectSettings,
  validatePath,
  validateProject,
} from './index';

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-11-10T12:00:00.000Z';
const make = (templateId = 'hello-brain') =>
  createProject({ id: ID, now: NOW, name: 'My Robot', templateId });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ProjectError) return e.code;
    throw e;
  }
  return 'no-error';
};

describe('validatePath', () => {
  it.each(['src/main.py', 'main.py', 'a/b/c/notes.md', 'my file-2.txt', '_private.py'])(
    'accepts %s',
    (p) => {
      expect(validatePath(p)).toBeNull();
    },
  );

  it.each([
    '',
    '/etc/passwd.py',
    '../escape.py',
    'src/../../escape.py',
    'src/./main.py',
    'C:/x.py',
    'src\\main.py',
    'src//main.py',
    'con.py',
    'src/NUL.txt',
    'main.exe',
    'main',
    '.hidden.py',
    'project.viq.json',
    '.draft.json',
    'a?.py',
    'trailing /x.py',
    'dot./x.py',
    'x'.repeat(250) + '.py',
    42,
    null,
  ])('rejects %j', (p) => {
    expect(validatePath(p)).toEqual(expect.any(String));
  });

  it('classifies file kinds and makes safe slugs', () => {
    expect(kindForPath('a/B.PY')).toBe('python');
    expect(kindForPath('notes.md')).toBe('text');
    expect(kindForPath('src/main.blocks')).toBe('blocks');
    expect(slugify('My Robot #2!')).toBe('my-robot-2');
    expect(slugify('***')).toBe('project');
    expect(slugify('CON')).toBe('project');
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s creates a valid project', (id) => {
    const p = make(id);
    expect(validateProject(p.manifest, p.contents)).toEqual(p);
    expect(p.manifest.template).toBe(id);
  });

  it('falls back to the first template for unknown ids', () => {
    expect(make('nope').manifest.template).toBe('empty');
  });
});

describe('operations', () => {
  it('validates and trims project names', () => {
    expect(renameProject(make(), '  New Name ').manifest.name).toBe('New Name');
    expect(code(() => renameProject(make(), '   '))).toBe('invalid');
    expect(code(() => renameProject(make(), 'x'.repeat(81)))).toBe('invalid');
  });

  it('does not mutate the input project', () => {
    const p = make();
    const snapshot = structuredClone(p);
    addFile(p, 'src/util.py', 'x = 1');
    updateFile(p, 'src/main.py', 'changed');
    renameFile(p, 'src/main.py', 'src/start.py');
    renameProject(p, 'Other');
    expect(p).toEqual(snapshot);
  });

  it('adds, edits, renames and deletes files', () => {
    let p = addFile(make(), 'src/util.py', 'x = 1');
    expect(p.manifest.files.map((f) => f.path)).toEqual(['src/main.py', 'src/util.py']);
    p = updateFile(p, 'src/util.py', 'x = 2');
    p = renameFile(p, 'src/util.py', 'lib/helpers.py');
    expect(p.contents['lib/helpers.py']).toBe('x = 2');
    expect(p.contents['src/util.py']).toBeUndefined();
    p = deleteFile(p, 'lib/helpers.py');
    expect(Object.keys(p.contents)).toEqual(['src/main.py']);
    expect(validateProject(p.manifest, p.contents)).toEqual(p);
  });

  it('rejects duplicate paths ignoring case, but allows case-only renames', () => {
    const p = make();
    expect(code(() => addFile(p, 'SRC/Main.py'))).toBe('duplicate-file');
    expect(code(() => addFile(p, '../x.py'))).toBe('invalid');
    expect(renameFile(p, 'src/main.py', 'src/Main.py').manifest.settings.entryFile).toBe(
      'src/Main.py',
    );
    expect(code(() => updateFile(p, 'missing.py', ''))).toBe('not-found');
  });

  it('protects the entry file and follows it on rename', () => {
    let p = addFile(make(), 'src/other.py');
    expect(code(() => deleteFile(p, 'src/main.py'))).toBe('entry-file');
    p = updateProjectSettings(p, { entryFile: 'src/other.py', indentSize: 2 });
    expect(deleteFile(p, 'src/main.py').manifest.files).toHaveLength(1);
    expect(code(() => updateProjectSettings(p, { entryFile: 'nope.py' }))).toBe('not-found');
  });

  it('duplicates with a new identity and independent contents', () => {
    const p = make();
    const d = duplicateProject(p, {
      id: ID2,
      now: '2027-01-01T00:00:00.000Z',
      name: 'My Robot copy',
    });
    expect(d.manifest.id).toBe(ID2);
    expect(d.manifest.createdAt).toBe('2027-01-01T00:00:00.000Z');
    expect(d.contents).toEqual(p.contents);
    expect(d.manifest.files).not.toBe(p.manifest.files);
  });

  it('generates unused copy names', () => {
    expect(copyName('Robot', [])).toBe('Robot copy');
    expect(copyName('Robot', ['robot COPY'])).toBe('Robot copy 2');
    expect(copyName('Robot copy 2', ['Robot copy', 'Robot copy 2'])).toBe('Robot copy 3');
  });
});

describe('validation and migration', () => {
  it('rejects non-projects, newer versions and damaged manifests', () => {
    const { manifest, contents } = make();
    expect(code(() => parseManifest(null))).toBe('not-a-project');
    expect(code(() => parseManifest({ format: 'x' }))).toBe('not-a-project');
    expect(code(() => parseManifest({ ...manifest, formatVersion: 4 }))).toBe('newer-version');
    expect(code(() => parseManifest({ ...manifest, formatVersion: 0 }))).toBe('invalid');
    expect(code(() => parseManifest({ ...manifest, name: '' }))).toBe('invalid');
    expect(
      code(() => parseManifest({ ...manifest, files: [{ path: '../x.py', kind: 'python' }] })),
    ).toBe('invalid');
    expect(code(() => validateProject(manifest, {}))).toBe('missing-file');
    expect(code(() => validateProject(manifest, { 'src/main.py': 42 }))).toBe('missing-file');
    expect(
      code(() => validateProject(manifest, { 'src/main.py': 'x'.repeat(MAX_FILE_BYTES + 1) })),
    ).toBe('too-large');
    expect(
      code(() =>
        validateProject(
          { ...manifest, settings: { indentSize: 4, entryFile: 'src/gone.py' } },
          contents,
        ),
      ),
    ).toBe('entry-file');
    const twice = {
      ...manifest,
      files: [...manifest.files, { path: 'SRC/MAIN.py', kind: 'python' }],
    };
    expect(code(() => validateProject(twice, { ...contents, 'SRC/MAIN.py': '' }))).toBe(
      'duplicate-file',
    );
  });

  it('ignores inherited keys and drops unlisted contents', () => {
    const { manifest } = make();
    const proto = Object.create({ 'src/main.py': 'inherited' }) as Record<string, string>;
    expect(code(() => validateProject(manifest, proto))).toBe('missing-file');
    const out = validateProject(manifest, { 'src/main.py': 'ok', 'extra.py': 'dropped' });
    expect(Object.keys(out.contents)).toEqual(['src/main.py']);
  });

  it('upgrades version 1 and 2 projects', () => {
    const { manifest } = make();
    expect(parseManifest({ ...manifest, formatVersion: 1 })).toEqual(manifest);
    expect(parseManifest({ ...manifest, formatVersion: 2 })).toEqual(manifest);
  });

  it('runs migration steps in order and refuses when a step is missing', () => {
    const { manifest } = make();
    const ran: number[] = [];
    const migrations = {
      3: (raw: Record<string, unknown>) => (ran.push(3), { ...raw, formatVersion: 4 }),
      4: (raw: Record<string, unknown>) => (ran.push(4), { ...raw, formatVersion: 5 }),
    };
    // Version 5 does not exist yet, so the final schema check fails, after both steps ran.
    expect(code(() => parseManifest(manifest, migrations, 5))).toBe('invalid');
    expect(ran).toEqual([3, 4]);
    expect(() => parseManifest(manifest, {}, 4)).toThrow(/No migration from project format 3/);
  });
});

describe('bundles', () => {
  it('round-trips a project with a fresh id', () => {
    const p = addFile(make(), 'notes.md', '# Notes\n"quotes" and unicode: żółw 🤖');
    const out = importBundle(exportBundle(p), { id: ID2, now: '2027-01-01T00:00:00.000Z' });
    expect(out.manifest.id).toBe(ID2);
    expect(out.contents).toEqual(p.contents);
    expect({ ...out.manifest, id: ID, updatedAt: NOW }).toEqual(p.manifest);
    expect(bundleFileName(p)).toBe('my-robot.viqproj');
  });

  it('rejects files that are not valid bundles', () => {
    const opts = { id: ID2, now: NOW };
    expect(code(() => importBundle('not json', opts))).toBe('not-a-project');
    expect(code(() => importBundle('{"format":"viq-theme"}', opts))).toBe('not-a-project');
    expect(code(() => importBundle('[]', opts))).toBe('not-a-project');
    expect(code(() => importBundle('{"format":"viq-project-bundle"}', opts))).toBe('not-a-project');
    const tampered = JSON.parse(exportBundle(make())) as {
      manifest: { files: { path: string }[] };
    };
    tampered.manifest.files[0]!.path = '../../evil.py';
    expect(code(() => importBundle(JSON.stringify(tampered), opts))).toBe('invalid');
  });
});

describe('previewOf', () => {
  it('skips leading imports too', () => {
    expect(previewOf('# t\nfrom vex import *\n\nbrain = Brain()\n')).toBe('brain = Brain()');
  });

  it('skips the leading comment block when code follows', () => {
    expect(previewOf('# title\n\n# more\nx = 1\ny = 2\n')).toBe('x = 1\ny = 2');
  });
  it('keeps comments when the file has no code', () => {
    expect(previewOf('# only a comment\n')).toBe('# only a comment');
  });
  it('limits the number of lines', () => {
    const text = Array.from({ length: 30 }, (_, i) => `line${i}`).join('\n');
    expect(previewOf(text).split('\n')).toHaveLength(10);
    expect(previewOf(text, 3)).toBe('line0\nline1\nline2');
  });
  it('handles empty files', () => {
    expect(previewOf('')).toBe('');
  });
});

describe('VEXcode IQ Python import', () => {
  // Shaped like the files VEXcode IQ 4.68 writes; the program text is made up.
  const file = (over: Record<string, unknown> = {}) =>
    JSON.stringify({
      mode: 'Text',
      hardwareTarget: 'brain',
      textContent:
        '#region VEXcode Generated Robot Configuration\nfrom vex import *\nbrain=Brain()\n#endregion VEXcode Generated Robot Configuration\n\nbrain.screen.print("Hi")\n',
      textLanguage: 'python',
      robotConfig: [{ port: [1], name: 'motor_1', deviceType: 'Motor', deviceClass: 'motor' }],
      slot: 1,
      platform: 'IQ',
      appVersion: '4.68.1',
      fileFormat: '2.0.0',
      targetBrainGen: 'Second',
      ...over,
    });
  const opts = { id: ID, now: NOW };

  it('turns the program text into the main file, named after the file', () => {
    const data = importVexcode(file(), 'CC Lesson 3 py.iqpython', opts);
    expect(data.manifest.name).toBe('CC Lesson 3 py');
    expect(data.manifest.settings.entryFile).toBe('src/main.py');
    expect(data.contents['src/main.py']).toContain('brain.screen.print("Hi")');
    expect(data.manifest.id).toBe(ID);
  });

  it('explains what it cannot open instead of guessing', () => {
    expect(code(() => importVexcode(file(), 'x.iqblocks', opts))).toBe('invalid');
    expect(code(() => importVexcode(file(), 'x.iqcpp', opts))).toBe('invalid');
    expect(code(() => importVexcode(file(), 'x.txt', opts))).toBe('not-a-project');
    expect(code(() => importVexcode('not json', 'x.iqpython', opts))).toBe('not-a-project');
    expect(code(() => importVexcode(file({ mode: 'Blocks' }), 'x.iqpython', opts))).toBe(
      'not-a-project',
    );
    expect(code(() => importVexcode(file({ textContent: 5 }), 'x.iqpython', opts))).toBe(
      'not-a-project',
    );
    expect(code(() => importVexcode(file({ targetBrainGen: 'First' }), 'x.iqpython', opts))).toBe(
      'invalid',
    );
    expect(code(() => importVexcode(file({ platform: 'V5' }), 'x.iqpython', opts))).toBe('invalid');
  });

  it('keeps names within limits and refuses oversized programs', () => {
    expect(
      importVexcode(file(), 'a/b/' + 'n'.repeat(200) + '.iqpython', opts).manifest.name,
    ).toHaveLength(80);
    expect(importVexcode(file(), '.iqpython', opts).manifest.name).toBe('VEXcode project');
    expect(
      code(() =>
        importVexcode(file({ textContent: 'x'.repeat(MAX_FILE_BYTES + 1) }), 'x.iqpython', opts),
      ),
    ).toBe('too-large');
    expect(isVexcodeFile('A.IQPYTHON')).toBe(true);
    expect(isVexcodeFile('a.viqproj')).toBe(false);
  });
});
