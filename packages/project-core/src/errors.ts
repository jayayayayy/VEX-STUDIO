export type ProjectErrorCode =
  | 'invalid'
  | 'newer-version'
  | 'not-a-project'
  | 'too-large'
  | 'duplicate-file'
  | 'missing-file'
  | 'entry-file'
  | 'not-found';

/** An expected, user-explainable failure. The message is safe to show in the UI. */
export class ProjectError extends Error {
  constructor(
    public readonly code: ProjectErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ProjectError';
  }
}
