// SPDX-License-Identifier: MIT
// Spike-only line console shared by the two Link stack prototypes (issue #11).
//
// This is NOT the Link serial protocol v1 (spec §7.2, COBS framing): that is
// issue #12. The spike uses readable text lines so a person can drive a board
// from any serial monitor on the hardware day.
//
// Host -> link, one command per line:
//   s                      scan (inquiry) for about 10 s
//   c AA:BB:CC:DD:EE:FF    connect to that address
//   d                      disconnect
//   o 12 00 32             send a raw output report (report ID first)
//   p host | p board       PIN mode for legacy pairing (PRT-14, verify)
// Link -> host:
//   I <tUs> <hex...>       raw input report (report ID first), ESP32 clock
//   F <addr> <cod> <name>  device found during a scan
//   L <text>               link state change
//   E <text>               error
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    SPIKE_PIN_HOST_ADDR_REVERSED = 0,  // SYNC-button pairing (PRT-14, verify)
    SPIKE_PIN_BOARD_ADDR_REVERSED = 1, // temporary pairing (PRT-14, verify)
} spike_pin_mode_t;

typedef struct {
    void (*scan)(void);
    void (*connect)(const uint8_t addr[6]);
    void (*disconnect)(void);
    void (*send_output)(const uint8_t *report, size_t len);
    void (*set_pin_mode)(spike_pin_mode_t mode);
} spike_console_ops_t;

// Starts the UART reader task. The callbacks run on that task.
void spike_console_start(const spike_console_ops_t *ops);

// Thread-safe line writers.
void spike_console_input_report(const uint8_t *report, size_t len);
void spike_console_found(const uint8_t addr[6], uint32_t cod, const char *name);
void spike_console_state(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
void spike_console_error(const char *fmt, ...) __attribute__((format(printf, 1, 2)));

// Helpers, exposed for host-side tests.
bool spike_parse_addr(const char *text, uint8_t out[6]);
size_t spike_parse_hex(const char *text, uint8_t *out, size_t cap);
// PIN for Wii-style legacy pairing: the 6 address bytes in reverse order (PRT-14).
void spike_pin_from_addr(const uint8_t addr[6], uint8_t pin[6]);

#ifdef __cplusplus
}
#endif
