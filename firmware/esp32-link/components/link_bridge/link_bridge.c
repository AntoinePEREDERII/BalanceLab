// SPDX-License-Identifier: MIT
/* Bluetooth bridge logic of the Link (docs/link/serial-protocol.md §4–§5, spec §7.2). */
#include <string.h>

#include "link_bridge.h"

static const uint8_t NO_ADDRESS[LINK_ADDR_LEN] = {0};

void link_bridge_init(link_bridge_t *b, const link_bt_ops_t *bt, link_session_t *session,
                      const uint8_t own_address[LINK_ADDR_LEN])
{
    memset(b, 0, sizeof *b);
    b->bt = *bt;
    b->session = session;
    memcpy(b->own_address, own_address, LINK_ADDR_LEN);
    b->phase = LINK_BRIDGE_IDLE;
}

/* PRT-14 (verify, single-source): the PIN is 6 binary bytes, an address in reverse order. */
void link_bridge_pin(link_pairing_t rule, const uint8_t own[LINK_ADDR_LEN],
                     const uint8_t board[LINK_ADDR_LEN], uint8_t pin[6])
{
    const uint8_t *a = rule == LINK_PAIRING_BOARD_PIN ? board : own;
    for (size_t i = 0; i < LINK_ADDR_LEN; i++) pin[i] = a[LINK_ADDR_LEN - 1 - i];
}

static void lock(link_bridge_t *b)
{
    if (b->bt.lock) b->bt.lock(b->bt.ctx);
}

static void unlock(link_bridge_t *b)
{
    if (b->bt.unlock) b->bt.unlock(b->bt.ctx);
}

static void send_state(link_bridge_t *b, link_state_t state, const uint8_t address[LINK_ADDR_LEN],
                       uint8_t status, const uint8_t *name, size_t name_len)
{
    link_msg_t m;
    memset(&m, 0, sizeof m);
    m.type = LINK_MSG_LINK_STATE;
    m.u.link_state.state = state;
    memcpy(m.u.link_state.address, address, LINK_ADDR_LEN);
    m.u.link_state.status = status;
    m.u.link_state.name = (link_bytes_t){name, name_len};
    link_session_send(b->session, &m);
}

int link_bridge_scan_start(void *bridge, uint8_t duration_s)
{
    link_bridge_t *b = bridge;
    int err = 0;
    lock(b);
    if (b->phase == LINK_BRIDGE_CONNECTING) {
        err = LINK_ERR_BUSY;
    } else if (b->bt.start_discovery(b->bt.ctx,
                                     duration_s ? duration_s : LINK_BRIDGE_DEFAULT_SCAN_S) != 0) {
        err = LINK_ERR_BLUETOOTH;
    } else {
        if (b->phase == LINK_BRIDGE_IDLE) b->phase = LINK_BRIDGE_SCANNING;
        send_state(b, LINK_STATE_SCANNING, NO_ADDRESS, 0, NULL, 0);
    }
    unlock(b);
    return err;
}

int link_bridge_connect(void *bridge, const uint8_t address[LINK_ADDR_LEN],
                        link_pairing_t pairing)
{
    link_bridge_t *b = bridge;
    int err = 0;
    lock(b);
    if (b->phase == LINK_BRIDGE_CONNECTING || b->phase == LINK_BRIDGE_CONNECTED) {
        err = LINK_ERR_BUSY;
    } else {
        b->bt.cancel_discovery(b->bt.ctx);
        memcpy(b->peer, address, LINK_ADDR_LEN);
        b->pairing = pairing;
        b->phase = LINK_BRIDGE_CONNECTING;
        send_state(b, LINK_STATE_CONNECTING, address, 0, NULL, 0);
        if (b->bt.hid_connect(b->bt.ctx, address) != 0) {
            b->phase = LINK_BRIDGE_IDLE;
            err = LINK_ERR_BLUETOOTH;
        }
    }
    unlock(b);
    return err;
}

int link_bridge_disconnect(void *bridge, const uint8_t address[LINK_ADDR_LEN])
{
    link_bridge_t *b = bridge;
    int err = 0;
    lock(b);
    bool ours = (b->phase == LINK_BRIDGE_CONNECTED || b->phase == LINK_BRIDGE_CONNECTING) &&
                memcmp(b->peer, address, LINK_ADDR_LEN) == 0;
    if (!ours) {
        err = LINK_ERR_NOT_CONNECTED;
    } else if (b->bt.hid_disconnect(b->bt.ctx, address) != 0) {
        err = LINK_ERR_BLUETOOTH;
    }
    unlock(b);
    return err;
}

int link_bridge_report_out(void *bridge, const uint8_t *report, size_t len)
{
    link_bridge_t *b = bridge;
    int err = 0;
    lock(b);
    if (b->phase != LINK_BRIDGE_CONNECTED) {
        err = LINK_ERR_NOT_CONNECTED;
    } else if (b->bt.hid_send(b->bt.ctx, b->peer, report, len) != 0) {
        err = LINK_ERR_BLUETOOTH;
    }
    unlock(b);
    return err;
}

void link_bridge_on_found(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN],
                          const char *name, size_t name_len)
{
    /* A Bluetooth name is at most 248 bytes and need not be valid UTF-8. */
    uint8_t buf[248];
    if (name == NULL) name_len = 0;
    if (name_len > sizeof buf) name_len = sizeof buf;
    if (name_len) memcpy(buf, name, name_len);
    link_utf8_sanitize(buf, name_len);
    lock(b);
    send_state(b, LINK_STATE_FOUND, address, 0, buf, name_len);
    unlock(b);
}

void link_bridge_on_discovery_stopped(link_bridge_t *b)
{
    lock(b);
    if (b->phase == LINK_BRIDGE_SCANNING) {
        b->phase = LINK_BRIDGE_IDLE;
        send_state(b, LINK_STATE_IDLE, NO_ADDRESS, 0, NULL, 0);
    }
    unlock(b);
}

void link_bridge_on_pin_request(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN])
{
    lock(b);
    /* Without a pending CONNECT, the board started the pairing: its SYNC button. */
    link_pairing_t rule = b->phase == LINK_BRIDGE_CONNECTING ? b->pairing : LINK_PAIRING_HOST_PIN;
    send_state(b, LINK_STATE_PAIRING, address, 0, NULL, 0);
    if (rule == LINK_PAIRING_NONE) {
        b->bt.pin_reply(b->bt.ctx, address, false, NULL);
        link_session_log(b->session, LINK_LOG_WARN,
                         "PIN requested but CONNECT asked for no pairing: rejected");
    } else {
        uint8_t pin[6];
        link_bridge_pin(rule, b->own_address, address, pin);
        b->bt.pin_reply(b->bt.ctx, address, true, pin);
        link_session_log(b->session, LINK_LOG_INFO,
                         rule == LINK_PAIRING_HOST_PIN ? "pin reply (host address reversed)"
                                                       : "pin reply (board address reversed)");
    }
    unlock(b);
}

void link_bridge_on_auth_complete(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN],
                                  uint8_t status)
{
    (void)address;
    if (status == 0) return;
    lock(b);
    link_session_log(b->session, LINK_LOG_WARN, "authentication failed");
    unlock(b);
}

void link_bridge_on_open(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN], uint8_t status,
                         bool incoming)
{
    lock(b);
    if (status == 0) {
        memcpy(b->peer, address, LINK_ADDR_LEN);
        b->phase = LINK_BRIDGE_CONNECTED;
        if (incoming) link_session_log(b->session, LINK_LOG_INFO, "board connected to the Link");
        send_state(b, LINK_STATE_CONNECTED, address, 0, NULL, 0);
    } else {
        b->phase = LINK_BRIDGE_IDLE;
        send_state(b, LINK_STATE_DISCONNECTED, address, status, NULL, 0);
    }
    unlock(b);
}

void link_bridge_on_close(link_bridge_t *b, const uint8_t address[LINK_ADDR_LEN], uint8_t reason)
{
    lock(b);
    b->phase = LINK_BRIDGE_IDLE;
    send_state(b, LINK_STATE_DISCONNECTED, address, reason, NULL, 0);
    unlock(b);
}

void link_bridge_on_input_report(link_bridge_t *b, uint64_t t_us, const uint8_t *data,
                                 size_t len)
{
    /* PRT-21: REPORT_IN starts at the report ID. Input report IDs are below 0xA1, so a
     * leading 0xA1 can only be the HID transaction header: drop it if the stack left it. */
    if (len > 0 && data[0] == 0xA1) {
        data++;
        len--;
    }
    if (len == 0 || len > LINK_MAX_BODY_LENGTH - 8) return;
    lock(b);
    if (b->phase == LINK_BRIDGE_CONNECTED) {
        link_msg_t m;
        memset(&m, 0, sizeof m);
        m.type = LINK_MSG_REPORT_IN;
        m.u.report_in.t_us = t_us;
        m.u.report_in.report = (link_bytes_t){data, len};
        link_session_send(b->session, &m);
    }
    unlock(b);
}
