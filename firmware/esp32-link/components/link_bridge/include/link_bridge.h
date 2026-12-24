// SPDX-License-Identifier: MIT
/*
 * The Link's Bluetooth bridge logic: turns serial commands into Bluetooth actions and
 * Bluetooth events into LINK_STATE, LOG and REPORT_IN messages
 * (docs/link/serial-protocol.md §4 and §5, spec §7.2).
 *
 * Portable C, tested on the host with a fake stack. The firmware maps Bluedroid's GAP
 * and HID host callbacks onto the link_bridge_on_* functions (main/bt_bluedroid.c).
 * The bridge is transparent: it never reads or changes the board's reports.
 */
#ifndef LINK_BRIDGE_H
#define LINK_BRIDGE_H

#include "link_session.h"

#ifdef __cplusplus
extern "C" {
#endif

/* What the Bluetooth stack provides. The int results are 0 on success. */
typedef struct {
    void *ctx;
    void (*lock)(void *ctx); /* the bridge is driven from two tasks */
    void (*unlock)(void *ctx);
    int (*start_discovery)(void *ctx, uint8_t duration_s);
    int (*cancel_discovery)(void *ctx);
    int (*hid_connect)(void *ctx, const uint8_t address[LINK_ADDR_LEN]);
    int (*hid_disconnect)(void *ctx, const uint8_t address[LINK_ADDR_LEN]);
    /* Sends an output report, report ID first, on the interrupt channel. */
    int (*hid_send)(void *ctx, const uint8_t address[LINK_ADDR_LEN], const uint8_t *report,
                    size_t len);
    /* Answers a legacy PIN request with a 6-byte binary PIN, or rejects it. */
    void (*pin_reply)(void *ctx, const uint8_t address[LINK_ADDR_LEN], bool accept,
                      const uint8_t pin[6]);
} link_bt_ops_t;

typedef enum {
    LINK_BRIDGE_IDLE = 0,
    LINK_BRIDGE_SCANNING,
    LINK_BRIDGE_CONNECTING,
    LINK_BRIDGE_CONNECTED,
} link_bridge_phase_t;

typedef struct {
    link_bt_ops_t bt;
    link_session_t *session;
    uint8_t own_address[LINK_ADDR_LEN]; /* the Link's Bluetooth address, display order */
    link_bridge_phase_t phase;
    uint8_t peer[LINK_ADDR_LEN]; /* the board being connected or connected */
    link_pairing_t pairing;      /* rule for the PIN of the current connection */
} link_bridge_t;

/* Scan length used when SCAN_START asks for 0 (the Link's default), in seconds. */
#define LINK_BRIDGE_DEFAULT_SCAN_S 10u

void link_bridge_init(link_bridge_t *b, const link_bt_ops_t *bt, link_session_t *session,
                      const uint8_t own_address[LINK_ADDR_LEN]);

/* The PIN for a pairing rule (PRT-14, verify): the Link's own address reversed for
 * host-pin (SYNC button), the board's address reversed for board-pin. */
void link_bridge_pin(link_pairing_t rule, const uint8_t own[LINK_ADDR_LEN],
                     const uint8_t board[LINK_ADDR_LEN], uint8_t pin[6]);

/* Session backend: pass these, with ctx = the bridge, in link_session_ops_t. */
int link_bridge_scan_start(void *bridge, uint8_t duration_s);
int link_bridge_connect(void *bridge, const uint8_t address[LINK_ADDR_LEN],
                        link_pairing_t pairing);
int link_bridge_disconnect(void *bridge, const uint8_t address[LINK_ADDR_LEN]);
int link_bridge_report_out(void *bridge, const uint8_t *report, size_t len);

/* Bluetooth events. name may be NULL; it need not be valid UTF-8. */
void link_bridge_on_found(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN],
                          const char *name, size_t name_len);
void link_bridge_on_discovery_stopped(link_bridge_t *b);
void link_bridge_on_pin_request(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN]);
void link_bridge_on_auth_complete(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN],
                                  uint8_t status);
/* incoming: the board opened the connection (reconnection after a button press). */
void link_bridge_on_open(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN], uint8_t status,
                         bool incoming);
void link_bridge_on_close(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN],
                          uint8_t reason);
/* A raw input report from the interrupt channel, with the ESP32 clock in µs. */
void link_bridge_on_input_report(link_bridge_t *b, uint64_t t_us, const uint8_t *data,
                                 size_t len);

#ifdef __cplusplus
}
#endif

#endif /* LINK_BRIDGE_H */
