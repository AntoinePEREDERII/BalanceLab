// SPDX-License-Identifier: MIT
/* Consistent Overhead Byte Stuffing (Cheshire and Baker, 1999), without the delimiter. */
#include "link_protocol.h"

size_t link_cobs_max_encoded(size_t n)
{
    return n + n / 254u + 1u;
}

size_t link_cobs_encode(const uint8_t *in, size_t len, uint8_t *out, size_t out_cap)
{
    if (out_cap < 1) return 0;
    size_t code_at = 0; /* where the current block's code byte goes */
    size_t o = 1;
    uint8_t code = 1;
    for (size_t i = 0; i < len; i++) {
        if (in[i] == 0x00) {
            out[code_at] = code;
            if (o >= out_cap) return 0;
            code_at = o++;
            code = 1;
            continue;
        }
        if (o >= out_cap) return 0;
        out[o++] = in[i];
        code++;
        if (code == 0xFF) {
            out[code_at] = code;
            if (o >= out_cap) return 0;
            code_at = o++;
            code = 1;
        }
    }
    out[code_at] = code;
    return o;
}

bool link_cobs_decode(const uint8_t *in, size_t len, uint8_t *out, size_t out_cap,
                      size_t *out_len)
{
    if (len == 0) return false;
    size_t i = 0, o = 0;
    while (i < len) {
        uint8_t code = in[i++];
        if (code == 0x00) return false;
        size_t run = (size_t)code - 1u;
        if (run > len - i) return false; /* block runs past the end */
        for (size_t k = 0; k < run; k++) {
            uint8_t b = in[i++];
            if (b == 0x00) return false;
            if (o < out_cap) out[o] = b;
            o++;
        }
        /* A zero follows every block except a full one (0xFF) and the last one. */
        if (code != 0xFF && i < len) {
            if (o < out_cap) out[o] = 0x00;
            o++;
        }
    }
    *out_len = o;
    return true;
}
