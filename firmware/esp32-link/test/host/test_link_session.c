// SPDX-License-Identifier: MIT
/*
 * Host-side tests of the Link session (components/link_protocol/link_session.c):
 * docs/link/serial-protocol.md §2 (receiving), §5 (sessions) and §6 (versioning).
 */
#include <stdio.h>
#include <string.h>

#include "link_session.h"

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

/* A fake firmware: records what the session writes and which commands it starts. */
typedef struct {
    uint8_t out[16 * LINK_MAX_WIRE_BYTES];
    size_t out_len;
    int scans, connects, disconnects, reports;
    uint8_t last_duration;
    uint8_t last_addr[LINK_ADDR_LEN];
    link_pairing_t last_pairing;
    size_t last_report_len;
    int result; /* what the command callbacks return */
} fake_t;

static void fake_write(void *ctx, const uint8_t *frame, size_t len)
{
    fake_t *f = ctx;
    if (len <= sizeof f->out - f->out_len) {
        memcpy(f->out + f->out_len, frame, len);
        f->out_len += len;
    }
}
static int fake_scan(void *ctx, uint8_t d)
{
    fake_t *f = ctx;
    f->scans++;
    f->last_duration = d;
    return f->result;
}
static int fake_connect(void *ctx, const uint8_t a[LINK_ADDR_LEN], link_pairing_t p)
{
    fake_t *f = ctx;
    f->connects++;
    memcpy(f->last_addr, a, LINK_ADDR_LEN);
    f->last_pairing = p;
    return f->result;
}
static int fake_disconnect(void *ctx, const uint8_t a[LINK_ADDR_LEN])
{
    fake_t *f = ctx;
    f->disconnects++;
    memcpy(f->last_addr, a, LINK_ADDR_LEN);
    return f->result;
}
static int fake_report(void *ctx, const uint8_t *r, size_t len)
{
    fake_t *f = ctx;
    (void)r;
    f->reports++;
    f->last_report_len = len;
    return f->result;
}

static fake_t g_fake;
static link_session_t g_s;
static const link_session_info_t INFO = {0, 1, 0, {0x24, 0x0a, 0xc4, 0x00, 0x11, 0x22},
                                         LINK_CAP_RAW_REPORTS | LINK_CAP_BOTH_PIN_RULES};

static void setup(void)
{
    memset(&g_fake, 0, sizeof g_fake);
    link_session_ops_t ops = {&g_fake,      fake_write,      fake_scan,
                              fake_connect, fake_disconnect, fake_report};
    link_session_init(&g_s, &ops, &INFO);
}

/* Host side: encode a message and feed it to the session. */
static void host_send(const link_msg_t *m)
{
    uint8_t wire[LINK_MAX_WIRE_BYTES];
    size_t n = 0;
    if (link_encode_message(m, wire, sizeof wire, &n) != LINK_ENCODE_OK) {
        fprintf(stderr, "test bug: cannot encode\n");
        g_failures++;
        return;
    }
    link_session_feed(&g_s, wire, n);
}

static void host_hello(uint8_t version)
{
    link_msg_t m = {.type = LINK_MSG_HELLO, .u.hello = {version}};
    host_send(&m);
}

/* Decodes everything the session wrote since the last call. */
static size_t replies(link_msg_t *out, size_t max, uint8_t scratch[][LINK_MAX_PAYLOAD])
{
    link_reader_t r;
    link_reader_reset(&r);
    size_t n = 0;
    for (size_t i = 0; i < g_fake.out_len; i++) {
        const uint8_t *f;
        size_t flen;
        if (link_reader_push(&r, g_fake.out[i], &f, &flen) != LINK_READER_FRAME) continue;
        if (n < max &&
            link_decode_frame(f, flen, scratch[n], LINK_MAX_PAYLOAD, &out[n]) == LINK_DECODE_OK)
            n++;
        else
            g_failures++, fprintf(stderr, "FAIL the session wrote a frame that does not decode\n");
    }
    g_fake.out_len = 0;
    return n;
}

static uint8_t g_scratch[8][LINK_MAX_PAYLOAD];
static link_msg_t g_rep[8];

static bool is_error(const link_msg_t *m, link_error_code_t code)
{
    return m->type == LINK_MSG_ERROR && m->u.error.code == code;
}

static void test_hello(void)
{
    setup();
    CHECK(g_fake.out_len == 0, "nothing is sent before HELLO");
    host_hello(LINK_PROTOCOL_VERSION);
    size_t n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && g_rep[0].type == LINK_MSG_HELLO_ACK, "HELLO gets HELLO_ACK");
    const link_msg_t *a = &g_rep[0];
    CHECK(n == 1 && a->u.hello_ack.protocol_version == LINK_PROTOCOL_VERSION &&
              a->u.hello_ack.fw_major == 0 && a->u.hello_ack.fw_minor == 1 &&
              a->u.hello_ack.fw_patch == 0 &&
              memcmp(a->u.hello_ack.link_address, INFO.link_address, 6) == 0 &&
              a->u.hello_ack.capabilities == INFO.capabilities,
          "HELLO_ACK carries the versions, the address and the capabilities");
    CHECK(g_s.hello_ok, "a compatible HELLO opens the session");
}

static void test_other_version(void)
{
    setup();
    host_hello(LINK_PROTOCOL_VERSION + 1);
    size_t n = replies(g_rep, 8, g_scratch);
    CHECK(n == 2 && g_rep[0].type == LINK_MSG_HELLO_ACK &&
              g_rep[0].u.hello_ack.protocol_version == LINK_PROTOCOL_VERSION &&
              is_error(&g_rep[1], LINK_ERR_UNSUPPORTED_VERSION),
          "another version gets HELLO_ACK then ERROR unsupported-version (%zu replies)", n);
    CHECK(!g_s.hello_ok, "the session stays closed");

    /* Then only HELLO is accepted, until a compatible one arrives. */
    link_msg_t scan = {.type = LINK_MSG_SCAN_START, .u.scan_start = {5}};
    host_send(&scan);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_BAD_REQUEST) && g_fake.scans == 0,
          "a command before a compatible HELLO is refused");
    host_hello(LINK_PROTOCOL_VERSION);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && g_rep[0].type == LINK_MSG_HELLO_ACK && g_s.hello_ok,
          "a compatible HELLO then opens the session");

    /* A later incompatible HELLO closes it again. */
    host_hello(0);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 2 && !g_s.hello_ok, "an incompatible HELLO closes the session");
}

static void test_commands(void)
{
    setup();
    host_hello(LINK_PROTOCOL_VERSION);
    replies(g_rep, 8, g_scratch);

    link_msg_t m = {.type = LINK_MSG_SCAN_START, .u.scan_start = {10}};
    host_send(&m);
    CHECK(g_fake.scans == 1 && g_fake.last_duration == 10, "SCAN_START reaches the backend");
    CHECK(replies(g_rep, 8, g_scratch) == 0, "a started command gets no reply of its own");

    link_msg_t c = {.type = LINK_MSG_CONNECT,
                    .u.connect = {{0x00, 0x1e, 0x35, 0x01, 0x02, 0x03}, LINK_PAIRING_BOARD_PIN}};
    host_send(&c);
    CHECK(g_fake.connects == 1 && g_fake.last_pairing == LINK_PAIRING_BOARD_PIN &&
              memcmp(g_fake.last_addr, c.u.connect.address, 6) == 0,
          "CONNECT reaches the backend with its address and pairing rule");

    link_msg_t d = {.type = LINK_MSG_DISCONNECT, .u.disconnect = {{1, 2, 3, 4, 5, 6}}};
    host_send(&d);
    CHECK(g_fake.disconnects == 1 && g_fake.last_addr[5] == 6, "DISCONNECT reaches the backend");

    const uint8_t rep[] = {0x12, 0x04, 0x34};
    link_msg_t r = {.type = LINK_MSG_REPORT_OUT, .u.report_out = {{rep, sizeof rep}}};
    host_send(&r);
    CHECK(g_fake.reports == 1 && g_fake.last_report_len == 3, "REPORT_OUT reaches the backend");

    g_fake.result = LINK_ERR_NOT_CONNECTED;
    host_send(&r);
    size_t n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_NOT_CONNECTED),
          "REPORT_OUT without a board gets ERROR not-connected");

    g_fake.result = LINK_ERR_BUSY;
    host_send(&m);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_BUSY), "a backend error is sent back");
}

static void test_bad_frames(void)
{
    setup();
    host_hello(LINK_PROTOCOL_VERSION);
    replies(g_rep, 8, g_scratch);

    /* bad-crc vector: HELLO with its CRC changed. */
    const uint8_t bad_crc[] = {0x03, 0x01, 0x01, 0x04, 0x01, 0x65, 0xd4, 0x00};
    link_session_feed(&g_s, bad_crc, sizeof bad_crc);
    size_t n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_BAD_FRAME), "a bad CRC gets ERROR bad-frame");

    /* unknown-type vector. */
    const uint8_t unknown[] = {0x03, 0x42, 0x02, 0x05, 0x01, 0x02, 0xfc, 0xba, 0x00};
    link_session_feed(&g_s, unknown, sizeof unknown);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_UNKNOWN_TYPE),
          "an unknown type gets ERROR unknown-type");

    /* A Link -> host message sent by the host. */
    link_msg_t log = {.type = LINK_MSG_LOG, .u.log = {LINK_LOG_INFO, {(const uint8_t *)"x", 1}}};
    host_send(&log);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_BAD_REQUEST),
          "a Link-to-host message from the host gets ERROR bad-request");

    /* An over-long frame is dropped and reported once; the next frame works. */
    uint8_t junk[LINK_MAX_FRAME_BYTES + 50];
    memset(junk, 0x01, sizeof junk);
    link_session_feed(&g_s, junk, sizeof junk);
    link_session_feed(&g_s, junk, sizeof junk);
    const uint8_t zero = 0x00;
    link_session_feed(&g_s, &zero, 1);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && is_error(&g_rep[0], LINK_ERR_BAD_FRAME), "an over-long frame gets one ERROR");
    host_hello(LINK_PROTOCOL_VERSION);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && g_rep[0].type == LINK_MSG_HELLO_ACK, "the stream recovers after it");

    /* Extra 0x00 bytes resynchronise and get no reply. */
    const uint8_t zeros[] = {0, 0, 0};
    link_session_feed(&g_s, zeros, sizeof zeros);
    CHECK(replies(g_rep, 8, g_scratch) == 0, "empty frames are skipped silently");
}

static void test_send_helpers(void)
{
    setup();
    link_session_log(&g_s, LINK_LOG_WARN, "pin reply (host address reversed)");
    char long_text[2 * LINK_MAX_BODY_LENGTH];
    memset(long_text, 'x', sizeof long_text - 1);
    long_text[sizeof long_text - 1] = '\0';
    link_session_send_error(&g_s, LINK_ERR_BLUETOOTH, long_text);
    link_session_log(&g_s, LINK_LOG_INFO, "bad \xc3\x28 name");
    size_t n = replies(g_rep, 8, g_scratch);
    CHECK(n == 3, "LOG and ERROR are sent before HELLO too (%zu)", n);
    CHECK(n >= 1 && g_rep[0].type == LINK_MSG_LOG && g_rep[0].u.log.level == LINK_LOG_WARN &&
              g_rep[0].u.log.text.len == strlen("pin reply (host address reversed)"),
          "LOG text is sent as is");
    CHECK(n >= 2 && is_error(&g_rep[1], LINK_ERR_BLUETOOTH) &&
              g_rep[1].u.error.text.len == LINK_MAX_BODY_LENGTH - 1,
          "a long ERROR text is truncated to fit");
    CHECK(n >= 3 && g_rep[2].u.log.text.len == 11 &&
              memcmp(g_rep[2].u.log.text.data, "bad ?( name", 11) == 0,
          "invalid UTF-8 in a text is replaced with '?'");

    /* Truncation never splits a UTF-8 sequence. */
    setup();
    char accents[LINK_MAX_BODY_LENGTH + 4];
    size_t k = 0;
    accents[k++] = 'a';
    accents[k++] = 'b'; /* so that byte 1023 starts a two-byte sequence */
    while (k + 2 <= sizeof accents - 1) {
        accents[k++] = (char)0xc3;
        accents[k++] = (char)0xa9;
    }
    accents[k] = '\0';
    link_session_log(&g_s, LINK_LOG_INFO, accents);
    n = replies(g_rep, 8, g_scratch);
    CHECK(n == 1 && link_utf8_valid(g_rep[0].u.log.text.data, g_rep[0].u.log.text.len) &&
              g_rep[0].u.log.text.len == LINK_MAX_BODY_LENGTH - 2,
          "truncation keeps whole UTF-8 sequences");
}

int main(void)
{
    test_hello();
    test_other_version();
    test_commands();
    test_bad_frames();
    test_send_helpers();
    printf("link_session host tests: %d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
