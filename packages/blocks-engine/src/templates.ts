import { newBlocksDoc, startWorkspace, serializeBlocksDoc } from './doc';

const num = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

/** Starter blocks files, as file text. */
export const BLOCKS_TEMPLATES = {
  empty: serializeBlocksDoc(newBlocksDoc()),
  square: serializeBlocksDoc(
    newBlocksDoc(
      startWorkspace({
        type: 'viq_set_drive_velocity',
        id: 'velocity',
        inputs: { VELOCITY: num(50) },
        next: {
          block: {
            type: 'viq_repeat',
            id: 'repeat',
            inputs: {
              TIMES: num(4),
              DO: {
                block: {
                  type: 'viq_drive_for',
                  id: 'drive',
                  fields: { DIRECTION: 'FORWARD', UNITS: 'MM' },
                  inputs: { DISTANCE: num(200) },
                  next: {
                    block: {
                      type: 'viq_turn_for',
                      id: 'turn',
                      fields: { DIRECTION: 'RIGHT' },
                      inputs: { ANGLE: num(90) },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ),
  ),
};
