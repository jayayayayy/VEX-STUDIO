/**
 * Development check used by the desktop smoke test: loads the real Monaco
 * build, creates an editor with Python and VEX completions, and disposes it.
 * Throws if any part fails in the host's web view.
 */
export async function probeEditor(): Promise<void> {
  const { monaco, registerVexLanguage, validateModel } = await import('./monaco');
  registerVexLanguage();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-2000px;top:0;width:400px;height:200px';
  document.body.appendChild(host);
  const model = monaco.editor.createModel('drivetrain.drive(FORWARD)\n', 'python');
  const editor = monaco.editor.create(host, { model });
  try {
    await new Promise((r) => setTimeout(r, 300));
    const tokens = monaco.editor.tokenize(model.getValue(), 'python')[0] ?? [];
    if (tokens.length < 2) throw new Error('Python highlighting did not load');
    model.setValue('drivetrain.drve(FORWARD)\n');
    if (validateModel(model).warnings !== 1) throw new Error('VEX diagnostics did not run');
  } finally {
    editor.dispose();
    model.dispose();
    host.remove();
  }
}
