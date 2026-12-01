/**
 * Development check used by the desktop smoke test: loads Blockly with the
 * VEX blocks, opens the drive-a-square template in a hidden workspace, and
 * confirms the blocks turn into the expected Python.
 */
export async function probeBlocks(): Promise<void> {
  const { Blockly, registerBlocks, setDevices } = await import('./blockly');
  const { BLOCKS_TEMPLATES, TOOLBOX, compileBlocks, parseBlocksDoc, serializeBlocksDoc } =
    await import('@viq/blocks-engine');
  registerBlocks();
  const parsed = parseBlocksDoc(BLOCKS_TEMPLATES.square);
  if (!parsed.ok) throw new Error(parsed.error);
  setDevices(parsed.doc.devices);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-3000px;top:0;width:800px;height:600px';
  document.body.appendChild(host);
  const ws = Blockly.inject(host, {
    toolbox: TOOLBOX as never,
    renderer: 'zelos',
    media: 'blockly-media/',
  });
  try {
    Blockly.serialization.workspaces.load(parsed.doc.workspace, ws);
    if (ws.getAllBlocks(false).length < 5) throw new Error('Blocks did not load');
    const saved = serializeBlocksDoc({
      ...parsed.doc,
      workspace: Blockly.serialization.workspaces.save(ws) as Record<string, unknown>,
    });
    const res = compileBlocks(saved, 'probe.blocks');
    if (!res.ok || !res.python.includes('drivetrain.drive_for(FORWARD, 200, MM)'))
      throw new Error('Blocks did not produce the expected Python');
  } finally {
    ws.dispose();
    host.remove();
  }
}
