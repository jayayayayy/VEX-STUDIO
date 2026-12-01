export type FileKind = 'python' | 'blocks' | 'flow' | 'text';

export const MAX_PATH_LENGTH = 200;
export const ALLOWED_EXTENSIONS = ['py', 'blocks', 'flow', 'txt', 'md'] as const;

/** Names the storage layer keeps for itself at the project root. */
export const MANIFEST_FILE = 'project.viq.json';
export const DRAFT_FILE = '.draft.json';

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9 ._-]*$/;

/**
 * Checks a project-relative file path. Returns an error message, or null when
 * the path is safe to use on every supported platform.
 *
 * Paths use forward slashes, are always relative, and can never escape the
 * project folder.
 */
export function validatePath(path: unknown): string | null {
  if (typeof path !== 'string' || path.length === 0) return 'File name is required.';
  if (path.length > MAX_PATH_LENGTH)
    return `File path is longer than ${MAX_PATH_LENGTH} characters.`;
  if (path.includes('\\')) return 'Use "/" to separate folders.';
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) return 'File path must be relative.';
  const segments = path.split('/');
  for (const seg of segments) {
    if (seg === '') return 'File path has an empty folder name.';
    if (seg === '.' || seg === '..') return 'File path cannot contain "." or "..".';
    if (!SEGMENT.test(seg)) {
      return 'Names may only use letters, digits, spaces, ".", "_" and "-", and must start with a letter, digit or "_".';
    }
    if (seg.endsWith('.') || seg.endsWith(' ')) return 'Names cannot end with "." or a space.';
    if (WINDOWS_RESERVED.test(seg.split('.')[0]!)) return `"${seg}" is a reserved name on Windows.`;
  }
  const lower = path.toLowerCase();
  if (lower === MANIFEST_FILE || lower === DRAFT_FILE) return 'That file name is reserved.';
  const base = segments[segments.length - 1]!;
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return `File must end in ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(', ')}.`;
  }
  return null;
}

export function kindForPath(path: string): FileKind {
  const lower = path.toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.blocks')) return 'blocks';
  if (lower.endsWith('.flow')) return 'flow';
  return 'text';
}

/** A filesystem-safe folder name derived from a project name. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .toLowerCase();
  return slug === '' || WINDOWS_RESERVED.test(slug) ? 'project' : slug;
}
