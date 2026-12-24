// SPDX-License-Identifier: MIT
/* Splits the serial byte stream into frames on 0x00 (docs/link/serial-protocol.md §2). */
#include "link_protocol.h"

void link_reader_reset(link_reader_t *r)
{
    r->len = 0;
    r->overflow = false;
}

link_reader_event_t link_reader_push(link_reader_t *r, uint8_t byte, const uint8_t **frame,
                                     size_t *frame_len)
{
    if (byte == 0x00) {
        bool dropped = r->overflow;
        size_t len = r->len;
        r->len = 0;
        r->overflow = false;
        if (dropped || len == 0) return LINK_READER_NONE; /* dropped or empty frame */
        *frame = r->buf;
        *frame_len = len;
        return LINK_READER_FRAME;
    }
    if (r->overflow) return LINK_READER_NONE;
    if (r->len >= sizeof r->buf) {
        r->overflow = true;
        return LINK_READER_OVERFLOW;
    }
    r->buf[r->len++] = byte;
    return LINK_READER_NONE;
}
