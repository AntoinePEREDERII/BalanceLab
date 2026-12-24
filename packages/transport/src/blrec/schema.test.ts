import { describe, expect, it } from 'vitest';
import schema from '../../../../docs/protocol/blrec-header.schema.json' with { type: 'json' };
import { TRANSPORT_KINDS } from '../kinds.ts';
import { BLREC_CALIBRATION_BYTES, BLREC_FORMAT, BLREC_VERSION } from './blrec.ts';

/** The JSON Schema in docs/protocol must say what the reader enforces. */
describe('blrec-header.schema.json', () => {
  it('matches the reader', () => {
    expect(schema.required).toEqual([
      'format',
      'version',
      'app',
      'transport',
      'device',
      'calibration',
      'startedAt',
    ]);
    expect(schema.properties.format.const).toBe(BLREC_FORMAT);
    expect(schema.properties.version.const).toBe(BLREC_VERSION);
    expect(schema.properties.transport.enum).toEqual([...TRANSPORT_KINDS]);
    expect(schema.properties.interrupted.type).toBe('boolean');
    expect(schema.properties.device.required).toEqual(['name']);
    expect(Object.keys(schema.properties.device.properties)).toEqual([
      'name',
      'address',
      'linkFirmware',
    ]);
    expect(schema.properties.calibration.oneOf[1]).toMatchObject({
      pattern: `^[0-9a-fA-F]{${String(BLREC_CALIBRATION_BYTES * 2)}}$`,
    });
  });
});
