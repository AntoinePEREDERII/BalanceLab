// SPDX-License-Identifier: MIT
// Host-side tests of the spike console helpers: cc test_spike_util.c ../spike_util.c -I../include
#include <assert.h>
#include <stdio.h>
#include <string.h>

#include "spike_console.h"

static void prt14_pin_is_address_reversed(void) {
    const uint8_t addr[6] = {0x00, 0x1e, 0x35, 0x01, 0x02, 0x03};
    const uint8_t want[6] = {0x03, 0x02, 0x01, 0x35, 0x1e, 0x00};
    uint8_t pin[6];
    spike_pin_from_addr(addr, pin);
    assert(memcmp(pin, want, 6) == 0);
}

static void parses_colon_address(void) {
    uint8_t a[6];
    assert(spike_parse_addr("00:1E:35:aa:bb:CC", a));
    const uint8_t want[6] = {0x00, 0x1e, 0x35, 0xaa, 0xbb, 0xcc};
    assert(memcmp(a, want, 6) == 0);
    assert(!spike_parse_addr("00:1E:35", a));
}

static void parses_hex_with_spaces(void) {
    uint8_t b[8];
    assert(spike_parse_hex(" 12 00 32", b, sizeof b) == 3);
    assert(b[0] == 0x12 && b[1] == 0x00 && b[2] == 0x32);
    assert(spike_parse_hex("1200ff", b, sizeof b) == 3 && b[2] == 0xff);
    assert(spike_parse_hex("12 0", b, sizeof b) == 0);  // odd nibble count
    assert(spike_parse_hex("12 zz", b, sizeof b) == 0); // not hex
}

int main(void) {
    prt14_pin_is_address_reversed();
    parses_colon_address();
    parses_hex_with_spaces();
    puts("spike_util: 3 tests passed");
    return 0;
}
