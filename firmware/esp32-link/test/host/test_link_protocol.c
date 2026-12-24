// SPDX-License-Identifier: MIT
/*
 * Host-side tests of the Link protocol codec (components/link_protocol), driven by the
 * shared vectors in protocol/vectors.json (turned into vectors.h by gen_vectors_h.py).
 *
 * Run: firmware/esp32-link/test/host/run.sh   (LINK_TEST_SEED=<n> to replay a random run)
 */
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "link_protocol.h"
#include "vectors.h"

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

#define N_ELEMS(a) (sizeof(a) / sizeof((a)[0]))

static bool bytes_eq(link_bytes_t a, link_bytes_t b)
{
    return a.len == b.len && (a.len == 0 || memcmp(a.data, b.data, a.len) == 0);
}

static bool msg_eq(const link_msg_t *a, const link_msg_t *b)
{
    if (a->type != b->type) return false;
    switch (a->type) {
    case LINK_MSG_HELLO:
        return a->u.hello.protocol_version == b->u.hello.protocol_version;
    case LINK_MSG_HELLO_ACK:
        return a->u.hello_ack.protocol_version == b->u.hello_ack.protocol_version &&
               a->u.hello_ack.fw_major == b->u.hello_ack.fw_major &&
               a->u.hello_ack.fw_minor == b->u.hello_ack.fw_minor &&
               a->u.hello_ack.fw_patch == b->u.hello_ack.fw_patch &&
               memcmp(a->u.hello_ack.link_address, b->u.hello_ack.link_address, 6) == 0 &&
               a->u.hello_ack.capabilities == b->u.hello_ack.capabilities;
    case LINK_MSG_SCAN_START:
        return a->u.scan_start.duration_s == b->u.scan_start.duration_s;
    case LINK_MSG_CONNECT:
        return memcmp(a->u.connect.address, b->u.connect.address, 6) == 0 &&
               a->u.connect.pairing == b->u.connect.pairing;
    case LINK_MSG_DISCONNECT:
        return memcmp(a->u.disconnect.address, b->u.disconnect.address, 6) == 0;
    case LINK_MSG_REPORT_OUT:
        return bytes_eq(a->u.report_out.report, b->u.report_out.report);
    case LINK_MSG_REPORT_IN:
        return a->u.report_in.t_us == b->u.report_in.t_us &&
               bytes_eq(a->u.report_in.report, b->u.report_in.report);
    case LINK_MSG_LINK_STATE:
        return a->u.link_state.state == b->u.link_state.state &&
               memcmp(a->u.link_state.address, b->u.link_state.address, 6) == 0 &&
               a->u.link_state.status == b->u.link_state.status &&
               bytes_eq(a->u.link_state.name, b->u.link_state.name);
    case LINK_MSG_LOG:
        return a->u.log.level == b->u.log.level && bytes_eq(a->u.log.text, b->u.log.text);
    case LINK_MSG_ERROR:
        return a->u.error.code == b->u.error.code && bytes_eq(a->u.error.text, b->u.error.text);
    case LINK_MSG_BOARD_SAMPLE:
        return a->u.board_sample.t_us == b->u.board_sample.t_us &&
               a->u.board_sample.tr == b->u.board_sample.tr &&
               a->u.board_sample.br == b->u.board_sample.br &&
               a->u.board_sample.tl == b->u.board_sample.tl &&
               a->u.board_sample.bl == b->u.board_sample.bl &&
               a->u.board_sample.temperature == b->u.board_sample.temperature &&
               a->u.board_sample.battery == b->u.board_sample.battery;
    }
    return false;
}

static void test_crc(void)
{
    const char *check = "123456789";
    CHECK(link_crc16((const uint8_t *)check, 9) == VEC_CRC_CHECK, "crc of 123456789");
    CHECK(link_crc16(NULL, 0) == 0xFFFF, "crc of nothing is the initial value");
}

static void test_cobs_vectors(void)
{
    static uint8_t buf[2 * LINK_MAX_WIRE_BYTES];
    for (size_t i = 0; i < N_ELEMS(COBS_VECTORS); i++) {
        const cobs_vec_t *v = &COBS_VECTORS[i];
        size_t n = link_cobs_encode(v->dec, v->dec_len, buf, sizeof buf);
        CHECK(n == v->enc_len && memcmp(buf, v->enc, n) == 0, "cobs vector %zu encodes", i);
        CHECK(link_cobs_max_encoded(v->dec_len) >= v->enc_len, "cobs vector %zu bound", i);
        size_t out_len = 0;
        bool ok = link_cobs_decode(v->enc, v->enc_len, buf, sizeof buf, &out_len);
        CHECK(ok && out_len == v->dec_len && memcmp(buf, v->dec, out_len) == 0,
              "cobs vector %zu decodes", i);
    }
}

static void test_cobs_errors(void)
{
    uint8_t out[16];
    size_t n = 0;
    const uint8_t zero_inside[] = {0x03, 0x01, 0x00};
    const uint8_t past_end[] = {0x05, 0x01, 0x02};
    const uint8_t ok[] = {0x03, 0x01, 0x02};
    CHECK(!link_cobs_decode(ok, 0, out, sizeof out, &n), "empty input is rejected");
    CHECK(!link_cobs_decode(zero_inside, 3, out, sizeof out, &n), "0x00 inside is rejected");
    CHECK(!link_cobs_decode(past_end, 3, out, sizeof out, &n), "block past end is rejected");
    CHECK(link_cobs_decode(ok, 3, out, 1, &n) && n == 2 && out[0] == 0x01,
          "a short output buffer gets the first bytes and the full length");
    CHECK(link_cobs_encode(ok, 3, out, 3) == 0, "encode reports a short buffer");
}

static void test_valid_vectors(void)
{
    static uint8_t wire[LINK_MAX_WIRE_BYTES];
    static uint8_t scratch[LINK_MAX_PAYLOAD];
    for (size_t i = 0; i < N_ELEMS(VALID_VECTORS); i++) {
        const valid_vec_t *v = &VALID_VECTORS[i];
        size_t n = 0;
        link_encode_result_t er = link_encode_message(&v->msg, wire, sizeof wire, &n);
        CHECK(er == LINK_ENCODE_OK && n == v->frame_len && memcmp(wire, v->frame, n) == 0,
              "%s encodes exactly as the vector (result %d, %zu bytes)", v->name, (int)er, n);

        link_msg_t m;
        link_decode_result_t dr = link_decode_frame(v->frame, v->frame_len - 1, scratch,
                                                    sizeof scratch, &m);
        CHECK(dr == LINK_DECODE_OK, "%s decodes (%s)", v->name, link_decode_result_name(dr));
        CHECK(dr != LINK_DECODE_OK || msg_eq(&m, &v->msg), "%s decodes to the message", v->name);
        CHECK(dr != LINK_DECODE_OK || memcmp(scratch, v->payload, v->payload_len) == 0,
              "%s decoded payload matches", v->name);
    }
}

static void test_invalid_vectors(void)
{
    static uint8_t scratch[LINK_MAX_PAYLOAD];
    for (size_t i = 0; i < N_ELEMS(INVALID_VECTORS); i++) {
        const invalid_vec_t *v = &INVALID_VECTORS[i];
        link_msg_t m;
        size_t len = v->frame_len;
        if (len > 0 && v->frame[len - 1] == 0x00) len--; /* strip the delimiter */
        link_decode_result_t dr = link_decode_frame(v->frame, len, scratch, sizeof scratch, &m);
        CHECK(strcmp(link_decode_result_name(dr), v->error) == 0, "%s: expected %s, got %s",
              v->name, v->error, link_decode_result_name(dr));
    }
}

/* Every single-byte change of every valid frame is detected (spec §2, "Error detection"). */
static void test_single_byte_changes(void)
{
    static uint8_t frame[LINK_MAX_WIRE_BYTES];
    static uint8_t scratch[LINK_MAX_PAYLOAD];
    for (size_t i = 0; i < N_ELEMS(VALID_VECTORS); i++) {
        const valid_vec_t *v = &VALID_VECTORS[i];
        size_t len = v->frame_len - 1;
        int undetected = 0;
        for (size_t at = 0; at < len; at++) {
            for (int delta = 1; delta < 256; delta++) {
                memcpy(frame, v->frame, len);
                frame[at] = (uint8_t)(frame[at] + delta);
                link_msg_t m;
                if (link_decode_frame(frame, len, scratch, sizeof scratch, &m) == LINK_DECODE_OK)
                    undetected++;
            }
        }
        CHECK(undetected == 0, "%s: %d single-byte changes undetected", v->name, undetected);
    }
}

static void test_decode_scratch_too_small(void)
{
    uint8_t scratch[4];
    link_msg_t m;
    const valid_vec_t *v = &VALID_VECTORS[0];
    CHECK(link_decode_frame(v->frame, v->frame_len - 1, scratch, sizeof scratch, &m) ==
              LINK_DECODE_LENGTH,
          "a payload that does not fit the scratch buffer is a length error");
    CHECK(link_decode_frame(v->frame, v->frame_len - 1, scratch, 2, &m) == LINK_DECODE_LENGTH,
          "a scratch buffer without room for the length field is a length error");
}

static void test_encode_errors(void)
{
    static uint8_t wire[LINK_MAX_WIRE_BYTES];
    static uint8_t big[LINK_MAX_BODY_LENGTH + 1];
    size_t n = 0;
    link_msg_t m;

    memset(&m, 0, sizeof m);
    m.type = LINK_MSG_REPORT_OUT;
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_INVALID,
          "an empty report is rejected");

    memset(&m, 0, sizeof m);
    m.type = LINK_MSG_CONNECT;
    m.u.connect.pairing = (link_pairing_t)3;
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_INVALID,
          "an unknown pairing rule is rejected");

    memset(&m, 0, sizeof m);
    m.type = LINK_MSG_ERROR;
    m.u.error.code = (link_error_code_t)0;
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_INVALID,
          "error code 0 is rejected");

    memset(&m, 0, sizeof m);
    m.type = (link_msg_type_t)0x42;
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_INVALID,
          "an unknown type is rejected");

    memset(big, 'a', sizeof big);
    memset(&m, 0, sizeof m);
    m.type = LINK_MSG_LOG;
    m.u.log.level = LINK_LOG_INFO;
    m.u.log.text = (link_bytes_t){big, LINK_MAX_BODY_LENGTH}; /* body = 1 + 1024 */
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_TOO_LONG,
          "a body over 1024 bytes is rejected");
    m.u.log.text.len = LINK_MAX_BODY_LENGTH - 1;
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_OK,
          "a 1024-byte body is accepted");
    CHECK(link_encode_message(&m, wire, 100, &n) == LINK_ENCODE_NO_SPACE,
          "a short output buffer is reported");

    const uint8_t bad_utf8[] = {0xc3, 0x28};
    m.u.log.text = (link_bytes_t){bad_utf8, 2};
    CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_INVALID,
          "invalid UTF-8 text is rejected");
}

static void test_utf8(void)
{
    struct {
        const char *s;
        bool valid;
    } cases[] = {
        {"", true},
        {"abc", true},
        {"\xc3\xa9tat \xe2\x9c\x93", true},
        {"\xf0\x9f\x98\x80", true},       /* U+1F600 */
        {"\xf4\x8f\xbf\xbf", true},       /* U+10FFFF */
        {"\xc3\x28", false},              /* bad continuation */
        {"\xc0\xaf", false},              /* overlong */
        {"\xe0\x80\xaf", false},          /* overlong */
        {"\xed\xa0\x80", false},          /* surrogate U+D800 */
        {"\xf4\x90\x80\x80", false},      /* over U+10FFFF */
        {"\xf8\x88\x80\x80\x80", false},  /* 5-byte form */
        {"\xe2\x9c", false},              /* truncated */
        {"\x80", false},                  /* lone continuation */
        {"\xff", false},
    };
    for (size_t i = 0; i < N_ELEMS(cases); i++) {
        const uint8_t *s = (const uint8_t *)cases[i].s;
        CHECK(link_utf8_valid(s, strlen(cases[i].s)) == cases[i].valid, "utf8 case %zu", i);
    }

    uint8_t name[] = {'W', 0xc3, 0x28, 'x', 0xe2, 0x9c, 0x93, 0xff};
    link_utf8_sanitize(name, sizeof name);
    const uint8_t want[] = {'W', '?', '(', 'x', 0xe2, 0x9c, 0x93, '?'};
    CHECK(memcmp(name, want, sizeof want) == 0, "sanitize keeps valid sequences only");
    CHECK(link_utf8_valid(name, sizeof name), "sanitized text is valid");
}

static void test_reader(void)
{
    static link_reader_t r;
    static uint8_t stream[64 * 1024];
    size_t n = 0;
    link_reader_reset(&r);

    /* Leading and doubled 0x00 bytes resynchronise and are skipped. */
    stream[n++] = 0x00;
    for (size_t i = 0; i < N_ELEMS(VALID_VECTORS); i++) {
        memcpy(stream + n, VALID_VECTORS[i].frame, VALID_VECTORS[i].frame_len);
        n += VALID_VECTORS[i].frame_len;
        stream[n++] = 0x00;
    }
    size_t got = 0, overflows = 0;
    for (size_t i = 0; i < n; i++) {
        const uint8_t *f = NULL;
        size_t flen = 0;
        link_reader_event_t ev = link_reader_push(&r, stream[i], &f, &flen);
        if (ev == LINK_READER_FRAME) {
            const valid_vec_t *v = &VALID_VECTORS[got < N_ELEMS(VALID_VECTORS) ? got : 0];
            CHECK(flen == v->frame_len - 1 && memcmp(f, v->frame, flen) == 0,
                  "reader frame %zu matches", got);
            got++;
        } else if (ev == LINK_READER_OVERFLOW) {
            overflows++;
        }
    }
    CHECK(got == N_ELEMS(VALID_VECTORS), "reader yields every frame (%zu)", got);
    CHECK(overflows == 0, "no overflow");

    /* A frame longer than LINK_MAX_FRAME_BYTES is dropped and reported once. */
    link_reader_reset(&r);
    overflows = 0;
    got = 0;
    for (size_t i = 0; i < LINK_MAX_FRAME_BYTES + 100; i++) {
        const uint8_t *f = NULL;
        size_t flen = 0;
        link_reader_event_t ev = link_reader_push(&r, 0x01, &f, &flen);
        overflows += ev == LINK_READER_OVERFLOW;
        got += ev == LINK_READER_FRAME;
    }
    const valid_vec_t *v = &VALID_VECTORS[0];
    const uint8_t *f = NULL;
    size_t flen = 0;
    CHECK(link_reader_push(&r, 0x00, &f, &flen) == LINK_READER_NONE, "dropped frame ends");
    for (size_t i = 0; i < v->frame_len; i++) {
        if (link_reader_push(&r, v->frame[i], &f, &flen) == LINK_READER_FRAME) got++;
    }
    CHECK(overflows == 1, "overflow reported once (%zu)", overflows);
    CHECK(got == 1 && flen == v->frame_len - 1, "the next frame is read normally");

    /* A frame of exactly LINK_MAX_FRAME_BYTES is kept. */
    link_reader_reset(&r);
    overflows = 0;
    for (size_t i = 0; i < LINK_MAX_FRAME_BYTES; i++)
        overflows += link_reader_push(&r, 0x01, &f, &flen) == LINK_READER_OVERFLOW;
    CHECK(overflows == 0 && link_reader_push(&r, 0x00, &f, &flen) == LINK_READER_FRAME &&
              flen == LINK_MAX_FRAME_BYTES,
          "a frame of the maximum size is kept");
}

/* xorshift64*: deterministic, seeded, no libc rand. */
static uint64_t g_rng;
static uint64_t rnd(void)
{
    g_rng ^= g_rng >> 12;
    g_rng ^= g_rng << 25;
    g_rng ^= g_rng >> 27;
    return g_rng * 2685821657736338717ull;
}
static uint32_t rnd_below(uint32_t n) { return (uint32_t)(rnd() % n); }

static void random_bytes(uint8_t *b, size_t n)
{
    for (size_t i = 0; i < n; i++) b[i] = (uint8_t)rnd();
}

/* ASCII and multi-byte UTF-8 text of up to max bytes. */
static size_t random_text(uint8_t *b, size_t max)
{
    static const char *pieces[] = {"a", "Z", " ", "\xc3\xa9", "\xe2\x9c\x93", "\xf0\x9f\x98\x80"};
    size_t n = 0;
    size_t want = rnd_below((uint32_t)max + 1);
    while (n < want) {
        const char *p = pieces[rnd_below(N_ELEMS(pieces))];
        size_t pl = strlen(p);
        if (n + pl > max) break;
        memcpy(b + n, p, pl);
        n += pl;
    }
    return n;
}

static void random_message(link_msg_t *m, uint8_t *buf)
{
    static const link_msg_type_t types[] = {
        LINK_MSG_HELLO,     LINK_MSG_SCAN_START, LINK_MSG_CONNECT,    LINK_MSG_DISCONNECT,
        LINK_MSG_REPORT_OUT, LINK_MSG_HELLO_ACK, LINK_MSG_REPORT_IN,  LINK_MSG_LINK_STATE,
        LINK_MSG_LOG,       LINK_MSG_ERROR,      LINK_MSG_BOARD_SAMPLE,
    };
    memset(m, 0, sizeof *m);
    m->type = types[rnd_below(N_ELEMS(types))];
    switch (m->type) {
    case LINK_MSG_HELLO: m->u.hello.protocol_version = (uint8_t)rnd(); break;
    case LINK_MSG_HELLO_ACK:
        m->u.hello_ack.protocol_version = (uint8_t)rnd();
        m->u.hello_ack.fw_major = (uint8_t)rnd();
        m->u.hello_ack.fw_minor = (uint8_t)rnd();
        m->u.hello_ack.fw_patch = (uint8_t)rnd();
        random_bytes(m->u.hello_ack.link_address, 6);
        m->u.hello_ack.capabilities = (uint32_t)rnd();
        break;
    case LINK_MSG_SCAN_START: m->u.scan_start.duration_s = (uint8_t)rnd(); break;
    case LINK_MSG_CONNECT:
        random_bytes(m->u.connect.address, 6);
        m->u.connect.pairing = (link_pairing_t)rnd_below(3);
        break;
    case LINK_MSG_DISCONNECT: random_bytes(m->u.disconnect.address, 6); break;
    case LINK_MSG_REPORT_OUT: {
        size_t n = 1 + rnd_below(LINK_MAX_BODY_LENGTH);
        random_bytes(buf, n);
        m->u.report_out.report = (link_bytes_t){buf, n};
        break;
    }
    case LINK_MSG_REPORT_IN: {
        size_t n = 1 + rnd_below(LINK_MAX_BODY_LENGTH - 8);
        random_bytes(buf, n);
        m->u.report_in.t_us = rnd();
        m->u.report_in.report = (link_bytes_t){buf, n};
        break;
    }
    case LINK_MSG_LINK_STATE:
        m->u.link_state.state = (link_state_t)rnd_below(7);
        random_bytes(m->u.link_state.address, 6);
        m->u.link_state.status = (uint8_t)rnd();
        m->u.link_state.name = (link_bytes_t){buf, random_text(buf, 64)};
        break;
    case LINK_MSG_LOG:
        m->u.log.level = (link_log_level_t)rnd_below(4);
        m->u.log.text = (link_bytes_t){buf, random_text(buf, LINK_MAX_BODY_LENGTH - 1)};
        break;
    case LINK_MSG_ERROR:
        m->u.error.code = (link_error_code_t)(1 + rnd_below(7));
        m->u.error.text = (link_bytes_t){buf, random_text(buf, 200)};
        break;
    case LINK_MSG_BOARD_SAMPLE:
        m->u.board_sample.t_us = rnd();
        m->u.board_sample.tr = (uint16_t)rnd();
        m->u.board_sample.br = (uint16_t)rnd();
        m->u.board_sample.tl = (uint16_t)rnd();
        m->u.board_sample.bl = (uint16_t)rnd();
        m->u.board_sample.temperature = (uint8_t)rnd();
        m->u.board_sample.battery = (uint8_t)rnd();
        break;
    }
}

/* decode(encode(m)) == m, the frame has no 0x00 inside, and a random byte change is caught. */
static void test_random_round_trip(uint64_t seed, int runs)
{
    static uint8_t buf[LINK_MAX_BODY_LENGTH];
    static uint8_t wire[LINK_MAX_WIRE_BYTES];
    static uint8_t scratch[LINK_MAX_PAYLOAD];
    g_rng = seed ? seed : 1;
    int failures_before = g_failures;
    for (int i = 0; i < runs && g_failures == failures_before; i++) {
        link_msg_t m, d;
        random_message(&m, buf);
        size_t n = 0;
        CHECK(link_encode_message(&m, wire, sizeof wire, &n) == LINK_ENCODE_OK, "run %d encodes", i);
        CHECK(n >= 1 && wire[n - 1] == 0x00 && memchr(wire, 0, n - 1) == NULL,
              "run %d: one delimiter at the end", i);
        CHECK(link_decode_frame(wire, n - 1, scratch, sizeof scratch, &d) == LINK_DECODE_OK &&
                  msg_eq(&m, &d),
              "run %d round-trips (type 0x%02x)", i, (unsigned)m.type);
        size_t at = rnd_below((uint32_t)(n - 1));
        wire[at] = (uint8_t)(wire[at] + 1 + rnd_below(255));
        CHECK(link_decode_frame(wire, n - 1, scratch, sizeof scratch, &d) != LINK_DECODE_OK,
              "run %d: byte %zu change detected", i, at);
    }
    if (g_failures != failures_before)
        fprintf(stderr, "random round trip failed: replay with LINK_TEST_SEED=%" PRIu64 "\n", seed);
}

int main(void)
{
    const char *env = getenv("LINK_TEST_SEED");
    uint64_t seed = env ? strtoull(env, NULL, 10) : 20261223u;

    CHECK(VEC_PROTOCOL_VERSION == LINK_PROTOCOL_VERSION, "protocol version");
    CHECK(VEC_MAX_BODY_LENGTH == LINK_MAX_BODY_LENGTH, "max body length");
    test_crc();
    test_cobs_vectors();
    test_cobs_errors();
    test_valid_vectors();
    test_invalid_vectors();
    test_single_byte_changes();
    test_decode_scratch_too_small();
    test_encode_errors();
    test_utf8();
    test_reader();
    test_random_round_trip(seed, 5000);

    printf("link_protocol host tests: %d checks, %d failures (seed %" PRIu64 ")\n", g_checks,
           g_failures, seed);
    return g_failures == 0 ? 0 : 1;
}
