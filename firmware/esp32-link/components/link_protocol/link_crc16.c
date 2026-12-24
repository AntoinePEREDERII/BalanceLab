// SPDX-License-Identifier: MIT
/* CRC-16/CCITT-FALSE (docs/link/serial-protocol.md §2). */
#include "link_protocol.h"

uint16_t link_crc16(const uint8_t *data, size_t len)
{
    uint32_t crc = 0xFFFFu;
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint32_t)data[i] << 8;
        for (int bit = 0; bit < 8; bit++) {
            crc = (crc & 0x8000u) ? (crc << 1) ^ 0x1021u : crc << 1;
            crc &= 0xFFFFu;
        }
    }
    return (uint16_t)crc;
}
