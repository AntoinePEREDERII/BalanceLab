// SPDX-License-Identifier: MIT
/* Strict UTF-8 checks (RFC 3629): no overlongs, no surrogates, nothing over U+10FFFF. */
#include "link_protocol.h"

/* Length of the well-formed sequence starting at s[i], or 0 if there is none. */
static size_t seq_len(const uint8_t *s, size_t len, size_t i)
{
    uint8_t b0 = s[i];
    if (b0 < 0x80) return 1;
    size_t n;
    uint8_t lo = 0x80, hi = 0xBF; /* allowed range of the second byte */
    if (b0 >= 0xC2 && b0 <= 0xDF) {
        n = 2;
    } else if (b0 >= 0xE0 && b0 <= 0xEF) {
        n = 3;
        if (b0 == 0xE0) lo = 0xA0; /* overlong */
        if (b0 == 0xED) hi = 0x9F; /* surrogates */
    } else if (b0 >= 0xF0 && b0 <= 0xF4) {
        n = 4;
        if (b0 == 0xF0) lo = 0x90; /* overlong */
        if (b0 == 0xF4) hi = 0x8F; /* over U+10FFFF */
    } else {
        return 0;
    }
    if (len - i < n) return 0;
    if (s[i + 1] < lo || s[i + 1] > hi) return 0;
    for (size_t k = 2; k < n; k++) {
        if ((s[i + k] & 0xC0) != 0x80) return 0;
    }
    return n;
}

bool link_utf8_valid(const uint8_t *s, size_t len)
{
    size_t i = 0;
    while (i < len) {
        size_t n = seq_len(s, len, i);
        if (n == 0) return false;
        i += n;
    }
    return true;
}

void link_utf8_sanitize(uint8_t *s, size_t len)
{
    size_t i = 0;
    while (i < len) {
        size_t n = seq_len(s, len, i);
        if (n == 0) {
            s[i++] = '?';
        } else {
            i += n;
        }
    }
}
