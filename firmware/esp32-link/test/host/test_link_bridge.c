// SPDX-License-Identifier: MIT
/*
 * Host-side tests of the Bluetooth bridge logic (components/link_bridge), with a fake
 * Bluetooth stack and a real session: what the host sees on the serial line.
 */
#include <stdio.h>
#include <string.h>

#include "link_bridge.h"

static int g_checks;
static int g_failures;

#define CHECK(cond, ...)                                                    \
    do {                                                                    \
        g_checks++;                                                         \
        if (!(cond)) {                                                      \
            g_failures++;                                                   \
            fprintf(stderr, "FAIL %s:%d: %s: ", __FILE__, __LINE__, #cond); \
            fprintf(stderr, __VA_ARGS__);                                   \
            fprintf(stderr, "\n");                                          \
        }                                                                   \
    } while (0)

static const uint8_t OWN[6] = {0x24, 0x0a, 0xc4, 0x00, 0x11, 0x22};
static const uint8_t BOARD[6] = {0x00, 0x1e, 0x35, 0x01, 0x02, 0x03};

typedef struct {
    uint8_t out[32 * LINK_MAX_WIRE_BYTES];
    size_t out_len;
    int locks, unlocks;
    int discoveries, cancels, connects, disconnects, sends, pin_replies;
    uint8_t duration;
    uint8_t addr[6];
    uint8_t sent[64];
    size_t sent_len;
    bool pin_accept;
    uint8_t pin[6];
    int result;
} fake_t;

static fake_t F;
static link_session_t S;
static link_bridge_t B;

static void w(void *c, const uint8_t *f, size_t n)
{
    (void)c;
    if (n <= sizeof F.out - F.out_len) {
        memcpy(F.out + F.out_len, f, n);
        F.out_len += n;
    }
}
static void lock(void *c) { (void)c, F.locks++; }
static void unlock(void *c) { (void)c, F.unlocks++; }
static int disc(void *c, uint8_t d) { (void)c, F.discoveries++, F.duration = d; return F.result; }
static int cancel(void *c) { (void)c, F.cancels++; return 0; }
static int conn(void *c, const uint8_t a[6])
{
    (void)c, F.connects++, memcpy(F.addr, a, 6);
    return F.result;
}
static int disconn(void *c, const uint8_t a[6])
{
    (void)c, F.disconnects++, memcpy(F.addr, a, 6);
    return F.result;
}
static int send_(void *c, const uint8_t a[6], const uint8_t *r, size_t n)
{
    (void)c, F.sends++, memcpy(F.addr, a, 6);
    F.sent_len = n < sizeof F.sent ? n : sizeof F.sent;
    memcpy(F.sent, r, F.sent_len);
    return F.result;
}
static void pin_reply(void *c, const uint8_t a[6], bool accept, const uint8_t pin[6])
{
    (void)c, F.pin_replies++, memcpy(F.addr, a, 6), F.pin_accept = accept;
    if (pin) memcpy(F.pin, pin, 6);
}

static void setup(void)
{
    memset(&F, 0, sizeof F);
    link_session_ops_t sops = {&B, w, link_bridge_scan_start, link_bridge_connect,
                               link_bridge_disconnect, link_bridge_report_out};
    link_session_info_t info = {0, 1, 0, {0}, LINK_CAP_RAW_REPORTS | LINK_CAP_BOTH_PIN_RULES};
    memcpy(info.link_address, OWN, 6);
    link_session_init(&S, &sops, &info);
    link_bt_ops_t bops = {NULL, lock, unlock, disc, cancel, conn, disconn, send_, pin_reply};
    link_bridge_init(&B, &bops, &S, OWN);

    uint8_t wire[LINK_MAX_WIRE_BYTES];
    size_t n;
    link_msg_t hello = {.type = LINK_MSG_HELLO, .u.hello = {LINK_PROTOCOL_VERSION}};
    link_encode_message(&hello, wire, sizeof wire, &n);
    link_session_feed(&S, wire, n);
    F.out_len = 0; /* drop HELLO_ACK */
}

static void host(const link_msg_t *m)
{
    uint8_t wire[LINK_MAX_WIRE_BYTES];
    size_t n = 0;
    if (link_encode_message(m, wire, sizeof wire, &n) == LINK_ENCODE_OK)
        link_session_feed(&S, wire, n);
    else
        g_failures++, fprintf(stderr, "test bug: cannot encode\n");
}

static uint8_t SCR[16][LINK_MAX_PAYLOAD];
static link_msg_t R[16];

static size_t replies(void)
{
    link_reader_t r;
    link_reader_reset(&r);
    size_t n = 0;
    for (size_t i = 0; i < F.out_len; i++) {
        const uint8_t *f;
        size_t fl;
        if (link_reader_push(&r, F.out[i], &f, &fl) != LINK_READER_FRAME) continue;
        if (n < 16 && link_decode_frame(f, fl, SCR[n], LINK_MAX_PAYLOAD, &R[n]) == LINK_DECODE_OK)
            n++;
        else
            g_failures++, fprintf(stderr, "FAIL undecodable frame from the bridge\n");
    }
    F.out_len = 0;
    return n;
}

static bool is_state(const link_msg_t *m, link_state_t st)
{
    return m->type == LINK_MSG_LINK_STATE && m->u.link_state.state == st;
}
static bool is_error(const link_msg_t *m, link_error_code_t c)
{
    return m->type == LINK_MSG_ERROR && m->u.error.code == c;
}
static size_t find(size_t n, link_msg_type_t t)
{
    for (size_t i = 0; i < n; i++)
        if (R[i].type == t) return i;
    return n;
}

static void test_pin_prt14(void)
{
    /* PRT-14 example: 11:22:33:44:55:66 gives PIN bytes 66 55 44 33 22 11. */
    const uint8_t a[6] = {0x11, 0x22, 0x33, 0x44, 0x55, 0x66};
    const uint8_t b[6] = {0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff};
    const uint8_t want_a[6] = {0x66, 0x55, 0x44, 0x33, 0x22, 0x11};
    const uint8_t want_b[6] = {0xff, 0xee, 0xdd, 0xcc, 0xbb, 0xaa};
    uint8_t pin[6];
    link_bridge_pin(LINK_PAIRING_HOST_PIN, a, b, pin);
    CHECK(memcmp(pin, want_a, 6) == 0, "prt14 host-pin is the Link address reversed");
    link_bridge_pin(LINK_PAIRING_BOARD_PIN, a, b, pin);
    CHECK(memcmp(pin, want_b, 6) == 0, "prt14 board-pin is the board address reversed");
}

static void test_scan(void)
{
    setup();
    link_msg_t scan = {.type = LINK_MSG_SCAN_START, .u.scan_start = {0}};
    host(&scan);
    size_t n = replies();
    CHECK(F.discoveries == 1 && F.duration == LINK_BRIDGE_DEFAULT_SCAN_S,
          "SCAN_START 0 uses the default length");
    CHECK(n == 1 && is_state(&R[0], LINK_STATE_SCANNING), "scanning is reported");
    CHECK(B.phase == LINK_BRIDGE_SCANNING, "phase scanning");

    const char name[] = "Nintendo RVL-WBC-01";
    link_bridge_on_found(&B, BOARD, name, sizeof name - 1);
    const char bad[] = {'x', (char)0xff};
    link_bridge_on_found(&B, OWN, bad, 2);
    link_bridge_on_found(&B, OWN, NULL, 0);
    n = replies();
    CHECK(n == 3 && is_state(&R[0], LINK_STATE_FOUND) &&
              memcmp(R[0].u.link_state.address, BOARD, 6) == 0 &&
              R[0].u.link_state.name.len == sizeof name - 1 &&
              memcmp(R[0].u.link_state.name.data, name, sizeof name - 1) == 0,
          "each device found is reported with its name");
    CHECK(n == 3 && R[1].u.link_state.name.len == 2 && R[1].u.link_state.name.data[1] == '?',
          "an invalid name is made valid UTF-8");
    CHECK(n == 3 && R[2].u.link_state.name.len == 0, "a device without a name");

    link_bridge_on_discovery_stopped(&B);
    n = replies();
    CHECK(n == 1 && is_state(&R[0], LINK_STATE_IDLE) && B.phase == LINK_BRIDGE_IDLE,
          "the end of the scan is reported as idle");

    scan.u.scan_start.duration_s = 30;
    F.result = 1;
    host(&scan);
    n = replies();
    CHECK(F.duration == 30 && n == 1 && is_error(&R[0], LINK_ERR_BLUETOOTH) &&
              B.phase == LINK_BRIDGE_IDLE,
          "a scan the stack refuses gets ERROR bluetooth");
}

static void connect_board(link_pairing_t p)
{
    link_msg_t c = {.type = LINK_MSG_CONNECT, .u.connect = {{0}, p}};
    memcpy(c.u.connect.address, BOARD, 6);
    host(&c);
}

static void test_connect_and_pair(void)
{
    setup();
    connect_board(LINK_PAIRING_HOST_PIN);
    size_t n = replies();
    CHECK(F.cancels == 1 && F.connects == 1 && memcmp(F.addr, BOARD, 6) == 0,
          "CONNECT stops any scan and opens the HID connection");
    CHECK(n == 1 && is_state(&R[0], LINK_STATE_CONNECTING) &&
              memcmp(R[0].u.link_state.address, BOARD, 6) == 0,
          "connecting is reported");

    connect_board(LINK_PAIRING_HOST_PIN);
    n = replies();
    CHECK(n == 1 && is_error(&R[0], LINK_ERR_BUSY) && F.connects == 1,
          "a second CONNECT while connecting is busy");

    link_bridge_on_pin_request(&B, BOARD);
    n = replies();
    const uint8_t want[6] = {0x22, 0x11, 0x00, 0xc4, 0x0a, 0x24};
    CHECK(F.pin_replies == 1 && F.pin_accept && memcmp(F.pin, want, 6) == 0,
          "host-pin answers with the Link address reversed (PRT-14)");
    CHECK(find(n, LINK_MSG_LINK_STATE) < n &&
              is_state(&R[find(n, LINK_MSG_LINK_STATE)], LINK_STATE_PAIRING),
          "pairing is reported");
    CHECK(find(n, LINK_MSG_LOG) < n, "the PIN rule is logged");

    link_bridge_on_auth_complete(&B, BOARD, 0);
    link_bridge_on_open(&B, BOARD, 0, false);
    n = replies();
    CHECK(n >= 1 && is_state(&R[n - 1], LINK_STATE_CONNECTED) &&
              R[n - 1].u.link_state.status == 0 && B.phase == LINK_BRIDGE_CONNECTED,
          "connected is reported");
}

static void test_board_pin_and_none(void)
{
    setup();
    connect_board(LINK_PAIRING_BOARD_PIN);
    link_bridge_on_pin_request(&B, BOARD);
    const uint8_t want[6] = {0x03, 0x02, 0x01, 0x35, 0x1e, 0x00};
    CHECK(F.pin_accept && memcmp(F.pin, want, 6) == 0,
          "board-pin answers with the board address reversed (PRT-14)");

    setup();
    connect_board(LINK_PAIRING_NONE);
    link_bridge_on_pin_request(&B, BOARD);
    size_t n = replies();
    CHECK(F.pin_replies == 1 && !F.pin_accept, "pairing none rejects a PIN request");
    CHECK(find(n, LINK_MSG_LOG) < n && R[find(n, LINK_MSG_LOG)].u.log.level == LINK_LOG_WARN,
          "and warns about it");
}

static void test_connect_failures(void)
{
    setup();
    F.result = 1;
    connect_board(LINK_PAIRING_HOST_PIN);
    size_t n = replies();
    CHECK(B.phase == LINK_BRIDGE_IDLE && n >= 1 && is_error(&R[n - 1], LINK_ERR_BLUETOOTH),
          "a connect the stack refuses gets ERROR bluetooth");

    setup();
    connect_board(LINK_PAIRING_HOST_PIN);
    link_bridge_on_auth_complete(&B, BOARD, 5);
    link_bridge_on_open(&B, BOARD, 8, false);
    n = replies();
    CHECK(find(n, LINK_MSG_LOG) < n, "a failed authentication is logged");
    CHECK(n >= 1 && is_state(&R[n - 1], LINK_STATE_DISCONNECTED) &&
              R[n - 1].u.link_state.status == 8 && B.phase == LINK_BRIDGE_IDLE,
          "a failed open is reported as disconnected with its status");
}

static void test_reports(void)
{
    setup();
    const uint8_t mode[] = {0x12, 0x04, 0x34};
    link_msg_t out = {.type = LINK_MSG_REPORT_OUT, .u.report_out = {{mode, 3}}};
    host(&out);
    size_t n = replies();
    CHECK(n == 1 && is_error(&R[0], LINK_ERR_NOT_CONNECTED) && F.sends == 0,
          "REPORT_OUT without a board gets ERROR not-connected");

    const uint8_t in[] = {0x34, 0x00, 0x00, 0x09, 0xc4};
    link_bridge_on_input_report(&B, 5, in, sizeof in);
    CHECK(replies() == 0, "input before a connection is dropped");

    connect_board(LINK_PAIRING_HOST_PIN);
    link_bridge_on_open(&B, BOARD, 0, false);
    replies();
    host(&out);
    CHECK(F.sends == 1 && F.sent_len == 3 && memcmp(F.sent, mode, 3) == 0 &&
              memcmp(F.addr, BOARD, 6) == 0,
          "REPORT_OUT goes to the board unchanged");
    CHECK(replies() == 0, "a sent report gets no reply");

    link_bridge_on_input_report(&B, 123456789012ull, in, sizeof in);
    n = replies();
    CHECK(n == 1 && R[0].type == LINK_MSG_REPORT_IN && R[0].u.report_in.t_us == 123456789012ull &&
              R[0].u.report_in.report.len == sizeof in &&
              memcmp(R[0].u.report_in.report.data, in, sizeof in) == 0,
          "an input report goes to the host unchanged, with its timestamp");

    /* PRT-21: REPORT_IN starts at the report ID; a leading 0xA1 header is removed. */
    const uint8_t with_header[] = {0xa1, 0x34, 0x00, 0x00};
    link_bridge_on_input_report(&B, 7, with_header, sizeof with_header);
    n = replies();
    CHECK(n == 1 && R[0].u.report_in.report.len == 3 && R[0].u.report_in.report.data[0] == 0x34,
          "prt21 the transaction header is not forwarded");
    link_bridge_on_input_report(&B, 8, with_header, 1);
    link_bridge_on_input_report(&B, 9, in, 0);
    CHECK(replies() == 0, "empty reports are dropped");

    F.result = 1;
    host(&out);
    n = replies();
    CHECK(n == 1 && is_error(&R[0], LINK_ERR_BLUETOOTH), "a send the stack refuses is reported");
}

static void test_disconnect_and_reconnect(void)
{
    setup();
    link_msg_t d = {.type = LINK_MSG_DISCONNECT, .u.disconnect = {{0}}};
    memcpy(d.u.disconnect.address, BOARD, 6);
    host(&d);
    size_t n = replies();
    CHECK(n == 1 && is_error(&R[0], LINK_ERR_NOT_CONNECTED), "DISCONNECT with no board");

    connect_board(LINK_PAIRING_HOST_PIN);
    link_bridge_on_open(&B, BOARD, 0, false);
    replies();
    link_msg_t other = d;
    other.u.disconnect.address[5] ^= 0xff;
    host(&other);
    n = replies();
    CHECK(n == 1 && is_error(&R[0], LINK_ERR_NOT_CONNECTED) && F.disconnects == 0,
          "DISCONNECT for another address");
    host(&d);
    CHECK(F.disconnects == 1 && memcmp(F.addr, BOARD, 6) == 0, "DISCONNECT closes the link");
    link_bridge_on_close(&B, BOARD, 0x13);
    n = replies();
    CHECK(n == 1 && is_state(&R[0], LINK_STATE_DISCONNECTED) &&
              R[0].u.link_state.status == 0x13 && B.phase == LINK_BRIDGE_IDLE,
          "disconnected is reported with the HCI reason");

    /* The board reconnects by itself (a bonded board after a button press). */
    link_bridge_on_open(&B, BOARD, 0, true);
    n = replies();
    CHECK(n >= 1 && is_state(&R[n - 1], LINK_STATE_CONNECTED) && B.phase == LINK_BRIDGE_CONNECTED,
          "an incoming connection is reported as connected");
    const uint8_t in[] = {0x20, 0x00};
    link_bridge_on_input_report(&B, 1, in, 2);
    CHECK(replies() == 1, "and its reports flow");

    /* A board-initiated pairing (no CONNECT pending) uses the SYNC rule. */
    setup();
    link_bridge_on_pin_request(&B, BOARD);
    const uint8_t want[6] = {0x22, 0x11, 0x00, 0xc4, 0x0a, 0x24};
    CHECK(F.pin_accept && memcmp(F.pin, want, 6) == 0, "unsolicited PIN request uses host-pin");

    CHECK(F.locks == F.unlocks, "every lock is released (%d/%d)", F.locks, F.unlocks);
}

int main(void)
{
    test_pin_prt14();
    test_scan();
    test_connect_and_pair();
    test_board_pin_and_none();
    test_connect_failures();
    test_reports();
    test_disconnect_and_reconnect();
    printf("link_bridge host tests: %d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
