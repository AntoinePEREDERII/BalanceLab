/**
 * Board memory map and the host-side initialisation sequence
 * (docs/protocol/memory-and-init.md).
 */
import type { OutputReport } from './output.ts';

/** PRT-07/PRT-35: extension register block; the 11 board data bytes start here. */
export const ADDR_EXTENSION_BASE = 0xa40000;
/** PRT-34: calibration header (unknown byte, reference battery, two zero bytes). */
export const ADDR_CALIBRATION_HEADER = 0xa40020;
/** PRT-05: calibration block, 24 bytes. */
export const ADDR_CALIBRATION = 0xa40024;
export const CALIBRATION_LENGTH = 24;
/** PRT-34: CRC-32 of the calibration, u32 big-endian. */
export const ADDR_CALIBRATION_CHECKSUM = 0xa4003c;
/** PRT-34/PRT-19: reference temperature, then an unknown byte. */
export const ADDR_REFERENCE_TEMPERATURE = 0xa40060;
/** PRT-32: the two writes that turn on the extension without encryption. */
export const ADDR_EXTENSION_INIT_1 = 0xa400f0;
export const EXTENSION_INIT_1_VALUE = 0x55;
export const ADDR_EXTENSION_INIT_2 = 0xa400fb;
export const EXTENSION_INIT_2_VALUE = 0x00;
/** PRT-04: extension ID, 6 bytes. */
export const ADDR_EXTENSION_ID = 0xa400fa;
export const EXTENSION_ID_LENGTH = 6;
/** PRT-04: the last two ID bytes that identify the board. */
export const BOARD_EXTENSION_ID_SUFFIX: readonly [number, number] = [0x04, 0x02];
/** PRT-35: readable and writable EEPROM bytes, from 0x0000. */
export const EEPROM_SIZE = 0x1700;
/** PRT-33: one 0x21 report carries at most 16 bytes. */
export const READ_CHUNK = 16;
/**
 * Bytes read at ADDR_CALIBRATION_HEADER to get the header, the calibration
 * block and the checksum in one read (PRT-34): 0xA40020–0xA4003F.
 */
export const CALIBRATION_READ_LENGTH = 0x20;
/** Bytes read at ADDR_REFERENCE_TEMPERATURE (PRT-34). */
export const REFERENCE_READ_LENGTH = 2;

/** PRT-04: true when a 6-byte extension ID ends with 04 02. */
export function isBoardExtensionId(id: Uint8Array): boolean {
  return (
    id.length === EXTENSION_ID_LENGTH &&
    id[4] === BOARD_EXTENSION_ID_SUFFIX[0] &&
    id[5] === BOARD_EXTENSION_ID_SUFFIX[1]
  );
}

const plain = { rumble: false, ackRequest: false } as const;

/**
 * PRT-32 steps 1–4: the output reports the host sends to initialise the
 * extension and read its ID and calibration, in order. The driver sends each
 * one after the previous answer; the reporting mode (step 5) is separate.
 */
export function extensionInitReports(): OutputReport[] {
  return [
    {
      type: 'write-memory',
      space: 'registers',
      address: ADDR_EXTENSION_INIT_1,
      data: Uint8Array.of(EXTENSION_INIT_1_VALUE),
      ...plain,
    },
    {
      type: 'write-memory',
      space: 'registers',
      address: ADDR_EXTENSION_INIT_2,
      data: Uint8Array.of(EXTENSION_INIT_2_VALUE),
      ...plain,
    },
    {
      type: 'read-memory',
      space: 'registers',
      address: ADDR_EXTENSION_ID,
      size: EXTENSION_ID_LENGTH,
      ...plain,
    },
    {
      type: 'read-memory',
      space: 'registers',
      address: ADDR_CALIBRATION_HEADER,
      size: CALIBRATION_READ_LENGTH,
      ...plain,
    },
    {
      type: 'read-memory',
      space: 'registers',
      address: ADDR_REFERENCE_TEMPERATURE,
      size: REFERENCE_READ_LENGTH,
      ...plain,
    },
  ];
}
