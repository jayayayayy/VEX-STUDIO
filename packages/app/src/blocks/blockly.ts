/**
 * Blockly, set up for VEX IQ Studio. Loaded only when a blocks file opens.
 */
import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as En from 'blockly/msg/en';
import { BLOCK_DEFINITIONS, type Device, type DeviceType } from '@viq/blocks-engine';
import { toHex, type ResolvedTheme } from '@viq/themes';

export { Blockly };

export { CATEGORY_COLOURS } from './colours';
import { CATEGORY_COLOURS } from './colours';

/** The devices the open blocks file defines; device dropdowns read this. */
let currentDevices: readonly Device[] = [];
export function setDevices(devices: readonly Device[]): void {
  currentDevices = devices;
}

const LABEL: Record<DeviceType, string> = {
  drivetrain: 'drivetrain',
  motor: 'motor',
  bumper: 'bumper switch',
  touchled: 'Touch LED',
  distance: 'distance sensor',
  optical: 'optical sensor',
};

function deviceOptions(type: DeviceType): () => [string, string][] {
  return () => {
    const list = currentDevices
      .filter((d) => d.type === type)
      .map((d) => [d.name, d.name] as [string, string]);
    return list.length ? list : [[`(add a ${LABEL[type]})`, '']];
  };
}

let registered = false;

/** Registers the VEX blocks once. Device dropdowns get their options at run time. */
export function registerBlocks(): void {
  if (registered) return;
  registered = true;
  Blockly.setLocale(En as unknown as Record<string, string>);
  const defs = BLOCK_DEFINITIONS.map((def) => ({
    ...def,
    args0: (def.args0 as Record<string, unknown>[] | undefined)?.map((arg) =>
      'deviceType' in arg
        ? {
            type: 'field_dropdown',
            name: arg.name,
            options: deviceOptions(arg.deviceType as DeviceType),
          }
        : arg,
    ),
  }));
  Blockly.common.defineBlocksWithJsonArray(defs);
  // "if" lives in the Control category, so it takes Control's colour.
  const ifBlock = Blockly.Blocks['controls_if'] as { init: () => void };
  const init = ifBlock.init;
  ifBlock.init = function (this: Blockly.Block) {
    init.call(this);
    this.setStyle('viq_control');
  };
}

const style = (colour: string) => ({
  colourPrimary: colour,
  colourSecondary: colour,
  colourTertiary: colour,
});

let themeCount = 0;

/** A Blockly theme from the app's resolved theme tokens. */
export function blocklyTheme(theme: ResolvedTheme): Blockly.Theme {
  const hex = (c: string, f: string) => toHex(c)?.slice(0, 7) ?? f;
  const blockStyles: Record<string, ReturnType<typeof style>> = {};
  const categoryStyles: Record<string, { colour: string }> = {};
  for (const [name, colour] of Object.entries(CATEGORY_COLOURS)) {
    blockStyles[name] = style(colour);
    categoryStyles[name] = { colour };
  }
  // Blockly's own blocks use these style names.
  blockStyles.logic_blocks = style(CATEGORY_COLOURS.viq_operators);
  blockStyles.math_blocks = style(CATEGORY_COLOURS.viq_operators);
  blockStyles.text_blocks = style(CATEGORY_COLOURS.viq_operators);
  blockStyles.loop_blocks = style(CATEGORY_COLOURS.viq_control);
  blockStyles.variable_blocks = style(CATEGORY_COLOURS.viq_variables);
  blockStyles.variable_dynamic_blocks = style(CATEGORY_COLOURS.viq_variables);
  blockStyles.procedure_blocks = style(CATEGORY_COLOURS.viq_functions);
  const dark = theme.appearance === 'dark';
  return Blockly.Theme.defineTheme(`viq-${theme.id}-${themeCount++}`, {
    name: `viq-${theme.id}`,
    base: Blockly.Themes.Classic,
    blockStyles,
    categoryStyles,
    componentStyles: {
      workspaceBackgroundColour: hex(
        theme.editor['editor.background'],
        dark ? '#13151a' : '#ffffff',
      ),
      toolboxBackgroundColour: hex(theme.app.surfaceSunken, '#101217'),
      toolboxForegroundColour: hex(theme.app.foreground, '#eceef3'),
      flyoutBackgroundColour: hex(theme.app.surface, '#1c1f26'),
      flyoutForegroundColour: hex(theme.app.foreground, '#eceef3'),
      flyoutOpacity: 0.96,
      scrollbarColour: hex(theme.app.foregroundMuted, '#9ea6b6'),
      scrollbarOpacity: 0.35,
      insertionMarkerColour: hex(theme.app.foreground, '#ffffff'),
      insertionMarkerOpacity: 0.3,
      cursorColour: hex(theme.app.focus, '#7aa9ff'),
      selectedGlowColour: hex(theme.app.focus, '#7aa9ff'),
    },
    fontStyle: {
      family: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      weight: '600',
      size: 12.5,
    },
    startHats: true,
  });
}
