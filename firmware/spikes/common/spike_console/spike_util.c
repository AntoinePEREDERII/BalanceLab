// SPDX-License-Identifier: MIT
// Pure helpers of the spike console, built for the ESP32 and for host tests.
#include <ctype.h>
#include <stdio.h>

#include "spike_console.h"

bool spike_parse_addr(const char *text, uint8_t out[6]) {
    unsigned v[6];
    if (sscanf(text, "%2x:%2x:%2x:%2x:%2x:%2x", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]) != 6) {
        return false;
    }
    for (int i = 0; i < 6; i++) {
        out[i] = (uint8_t)v[i];
    }
    return true;
}

size_t spike_parse_hex(const char *text, uint8_t *out, size_t cap) {
    size_t n = 0;
    int nibble = -1;
    for (const char *p = text; *p != '\0' && n < cap; p++) {
        if (isspace((unsigned char)*p)) {
            continue;
        }
        if (!isxdigit((unsigned char)*p)) {
            return 0;
        }
        int v = isdigit((unsigned char)*p) ? *p - '0' : (tolower((unsigned char)*p) - 'a' + 10);
        if (nibble < 0) {
            nibble = v;
        } else {
            out[n++] = (uint8_t)((nibble << 4) | v);
            nibble = -1;
        }
    }
    return nibble < 0 ? n : 0;
}

void spike_pin_from_addr(const uint8_t addr[6], uint8_t pin[6]) {
    for (int i = 0; i < 6; i++) {
        pin[i] = addr[5 - i];
    }
}
