import { cobsMaxEncodedLength } from './cobs.ts';
import { decodeFrame, type DecodeResult } from './codec.ts';
import { MAX_BODY_LENGTH } from './messages.ts';

export type { DecodeResult } from './codec.ts';

/**
 * Splits a serial byte stream into frames on 0x00 and decodes them. Feed it
 * whatever chunks the port delivers. Empty frames (repeated delimiters) are
 * skipped, so a sender may write 0x00 to resynchronise. A frame longer than
 * any valid frame is reported once as `too-long` and dropped up to the next
 * delimiter.
 */
export class LinkFrameReader {
  /** Longest valid encoded frame, delimiter excluded. */
  static readonly MAX_FRAME_BYTES = cobsMaxEncodedLength(MAX_BODY_LENGTH + 5);

  private buf = new Uint8Array(LinkFrameReader.MAX_FRAME_BYTES);
  private len = 0;
  private overflow = false;

  push(chunk: Uint8Array): DecodeResult[] {
    const out: DecodeResult[] = [];
    for (const byte of chunk) {
      if (byte === 0) {
        if (this.overflow) {
          this.overflow = false;
        } else if (this.len > 0) {
          out.push(decodeFrame(this.buf.subarray(0, this.len)));
        }
        this.len = 0;
        continue;
      }
      if (this.overflow) continue;
      if (this.len === this.buf.length) {
        this.overflow = true;
        this.len = 0;
        out.push({
          ok: false,
          error: {
            kind: 'too-long',
            detail: `frame over ${String(LinkFrameReader.MAX_FRAME_BYTES)} bytes`,
          },
        });
        continue;
      }
      this.buf[this.len++] = byte;
    }
    return out;
  }

  /** Forgets any partial frame, for example after the port was reopened. */
  reset(): void {
    this.len = 0;
    this.overflow = false;
  }
}
