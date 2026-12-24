// SPDX-License-Identifier: MIT
/*
 * The Link side of a serial session (docs/link/serial-protocol.md §5 and §6): splits the
 * byte stream into frames, answers HELLO, gates commands on a compatible HELLO, reports
 * bad frames, and hands valid commands to a Bluetooth backend.
 *
 * Portable C, tested on the host. The firmware supplies the backend and the serial output.
 */
#ifndef LINK_SESSION_H
#define LINK_SESSION_H

#include "link_protocol.h"

#ifdef __cplusplus
extern "C" {
#endif

/*
 * What the firmware provides. The command callbacks return 0 when the command was started,
 * or a link_error_code_t (for example LINK_ERR_NOT_CONNECTED) that the session sends back
 * as ERROR. Their results arrive later as LINK_STATE, sent with link_session_send.
 */
typedef struct {
    void *ctx;
    /* Writes one complete frame to the serial port. Must be safe to call from any task. */
    void (*write)(void *ctx, const uint8_t *frame, size_t len);
    int (*scan_start)(void *ctx, uint8_t duration_s);
    int (*connect)(void *ctx, const uint8_t address[LINK_ADDR_LEN], link_pairing_t pairing);
    int (*disconnect)(void *ctx, const uint8_t address[LINK_ADDR_LEN]);
    int (*report_out)(void *ctx, const uint8_t *report, size_t len);
} link_session_ops_t;

typedef struct {
    uint8_t fw_major, fw_minor, fw_patch;
    uint8_t link_address[LINK_ADDR_LEN];
    uint32_t capabilities;
} link_session_info_t;

typedef struct {
    link_session_ops_t ops;
    link_session_info_t info;
    link_reader_t reader;
    bool hello_ok; /* a HELLO with our protocol version arrived */
    uint8_t scratch[LINK_MAX_PAYLOAD];
} link_session_t;

void link_session_init(link_session_t *s, const link_session_ops_t *ops,
                       const link_session_info_t *info);

/* Feeds bytes read from the serial port. Call from one task only. */
void link_session_feed(link_session_t *s, const uint8_t *bytes, size_t len);

/* Encodes and writes a message. Safe from any task if ops.write is. Returns false if the
 * message could not be encoded (invalid field or too long). */
bool link_session_send(link_session_t *s, const link_msg_t *msg);

/* Sends ERROR with a text (truncated to fit, made valid UTF-8). */
void link_session_send_error(link_session_t *s, link_error_code_t code, const char *text);

/* Sends LOG with a text (truncated to fit, made valid UTF-8). */
void link_session_log(link_session_t *s, link_log_level_t level, const char *text);

#ifdef __cplusplus
}
#endif

#endif /* LINK_SESSION_H */
