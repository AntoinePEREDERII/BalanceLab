// SPDX-License-Identifier: MIT
/* Message bodies and frames of the Link serial protocol v1 (docs/link/serial-protocol.md). */
#include <string.h>

#include "link_protocol.h"

/* ---- encoding ---------------------------------------------------------------------- */

typedef struct {
    uint8_t *b;
    size_t cap;
    size_t len;
    bool overflow;
} writer_t;

static void put(writer_t *w, const void *data, size_t n)
{
    if (w->overflow || n > w->cap - w->len) {
        w->overflow = true;
        return;
    }
    if (n) memcpy(w->b + w->len, data, n);
    w->len += n;
}

static void put_u8(writer_t *w, uint32_t v)
{
    uint8_t b = (uint8_t)v;
    put(w, &b, 1);
}

static void put_le(writer_t *w, uint64_t v, size_t n)
{
    uint8_t b[8];
    for (size_t i = 0; i < n; i++) b[i] = (uint8_t)(v >> (8 * i));
    put(w, b, n);
}

static bool text_ok(link_bytes_t t)
{
    return (t.len == 0 || t.data != NULL) && link_utf8_valid(t.data, t.len);
}

static bool report_ok(link_bytes_t r)
{
    return r.len >= 1 && r.data != NULL;
}

/* Writes the body. Returns false when a field is invalid. */
static bool encode_body(const link_msg_t *m, writer_t *w)
{
    switch (m->type) {
    case LINK_MSG_HELLO:
        put_u8(w, m->u.hello.protocol_version);
        return true;
    case LINK_MSG_HELLO_ACK:
        put_u8(w, m->u.hello_ack.protocol_version);
        put_u8(w, m->u.hello_ack.fw_major);
        put_u8(w, m->u.hello_ack.fw_minor);
        put_u8(w, m->u.hello_ack.fw_patch);
        put(w, m->u.hello_ack.link_address, LINK_ADDR_LEN);
        put_le(w, m->u.hello_ack.capabilities, 4);
        return true;
    case LINK_MSG_SCAN_START:
        put_u8(w, m->u.scan_start.duration_s);
        return true;
    case LINK_MSG_CONNECT:
        if ((unsigned)m->u.connect.pairing > LINK_PAIRING_BOARD_PIN) return false;
        put(w, m->u.connect.address, LINK_ADDR_LEN);
        put_u8(w, (uint32_t)m->u.connect.pairing);
        return true;
    case LINK_MSG_DISCONNECT:
        put(w, m->u.disconnect.address, LINK_ADDR_LEN);
        return true;
    case LINK_MSG_REPORT_OUT:
        if (!report_ok(m->u.report_out.report)) return false;
        put(w, m->u.report_out.report.data, m->u.report_out.report.len);
        return true;
    case LINK_MSG_REPORT_IN:
        if (!report_ok(m->u.report_in.report)) return false;
        put_le(w, m->u.report_in.t_us, 8);
        put(w, m->u.report_in.report.data, m->u.report_in.report.len);
        return true;
    case LINK_MSG_LINK_STATE:
        if ((unsigned)m->u.link_state.state > LINK_STATE_DISCONNECTED) return false;
        if (!text_ok(m->u.link_state.name)) return false;
        put_u8(w, (uint32_t)m->u.link_state.state);
        put(w, m->u.link_state.address, LINK_ADDR_LEN);
        put_u8(w, m->u.link_state.status);
        put(w, m->u.link_state.name.data, m->u.link_state.name.len);
        return true;
    case LINK_MSG_LOG:
        if ((unsigned)m->u.log.level > LINK_LOG_DEBUG) return false;
        if (!text_ok(m->u.log.text)) return false;
        put_u8(w, (uint32_t)m->u.log.level);
        put(w, m->u.log.text.data, m->u.log.text.len);
        return true;
    case LINK_MSG_ERROR:
        if (m->u.error.code < LINK_ERR_BAD_FRAME || m->u.error.code > LINK_ERR_BAD_REQUEST)
            return false;
        if (!text_ok(m->u.error.text)) return false;
        put_u8(w, (uint32_t)m->u.error.code);
        put(w, m->u.error.text.data, m->u.error.text.len);
        return true;
    case LINK_MSG_BOARD_SAMPLE:
        put_le(w, m->u.board_sample.t_us, 8);
        put_le(w, m->u.board_sample.tr, 2);
        put_le(w, m->u.board_sample.br, 2);
        put_le(w, m->u.board_sample.tl, 2);
        put_le(w, m->u.board_sample.bl, 2);
        put_u8(w, m->u.board_sample.temperature);
        put_u8(w, m->u.board_sample.battery);
        return true;
    }
    return false; /* unknown type */
}

link_encode_result_t link_encode_message(const link_msg_t *msg, uint8_t *out, size_t out_cap,
                                         size_t *out_len)
{
    /* One byte of slack lets the writer tell "exactly 1024" from "too long". */
    uint8_t payload[LINK_MAX_PAYLOAD + 1];
    writer_t w = {payload + 3, LINK_MAX_BODY_LENGTH + 1, 0, false};
    if (!encode_body(msg, &w)) return LINK_ENCODE_INVALID;
    if (w.overflow || w.len > LINK_MAX_BODY_LENGTH) return LINK_ENCODE_TOO_LONG;

    size_t body_len = w.len;
    payload[0] = (uint8_t)msg->type;
    payload[1] = (uint8_t)(body_len & 0xFF);
    payload[2] = (uint8_t)(body_len >> 8);
    uint16_t crc = link_crc16(payload, 3 + body_len);
    payload[3 + body_len] = (uint8_t)(crc & 0xFF);
    payload[4 + body_len] = (uint8_t)(crc >> 8);

    size_t plen = LINK_FRAME_OVERHEAD + body_len;
    if (out_cap < link_cobs_max_encoded(plen) + 1) {
        /* The bound may be loose: encode and check what is really needed. */
        if (out_cap < 2) return LINK_ENCODE_NO_SPACE;
    }
    size_t n = link_cobs_encode(payload, plen, out, out_cap - 1);
    if (n == 0) return LINK_ENCODE_NO_SPACE;
    out[n] = 0x00;
    *out_len = n + 1;
    return LINK_ENCODE_OK;
}

/* ---- decoding ---------------------------------------------------------------------- */

typedef struct {
    const uint8_t *b;
    size_t len;
    size_t at;
} reader_t;

static bool take(reader_t *r, size_t n, const uint8_t **p)
{
    if (n > r->len - r->at) return false;
    *p = r->b + r->at;
    r->at += n;
    return true;
}

static bool get_u8(reader_t *r, uint8_t *v)
{
    const uint8_t *p;
    if (!take(r, 1, &p)) return false;
    *v = p[0];
    return true;
}

static bool get_le(reader_t *r, size_t n, uint64_t *v)
{
    const uint8_t *p;
    if (!take(r, n, &p)) return false;
    uint64_t x = 0;
    for (size_t i = 0; i < n; i++) x |= (uint64_t)p[i] << (8 * i);
    *v = x;
    return true;
}

static bool get_u16(reader_t *r, uint16_t *v)
{
    uint64_t x;
    if (!get_le(r, 2, &x)) return false;
    *v = (uint16_t)x;
    return true;
}

static bool get_addr(reader_t *r, uint8_t addr[LINK_ADDR_LEN])
{
    const uint8_t *p;
    if (!take(r, LINK_ADDR_LEN, &p)) return false;
    memcpy(addr, p, LINK_ADDR_LEN);
    return true;
}

/* The rest of the body, at least min bytes. */
static bool get_rest(reader_t *r, size_t min, link_bytes_t *out)
{
    size_t n = r->len - r->at;
    if (n < min) return false;
    out->data = r->b + r->at;
    out->len = n;
    r->at = r->len;
    return true;
}

static bool get_text(reader_t *r, link_bytes_t *out)
{
    return get_rest(r, 0, out) && link_utf8_valid(out->data, out->len);
}

static bool decode_body(uint8_t type, reader_t *r, link_msg_t *m)
{
    uint8_t e;
    uint64_t x;
    m->type = (link_msg_type_t)type;
    switch (type) {
    case LINK_MSG_HELLO:
        return get_u8(r, &m->u.hello.protocol_version);
    case LINK_MSG_HELLO_ACK:
        if (!get_u8(r, &m->u.hello_ack.protocol_version) || !get_u8(r, &m->u.hello_ack.fw_major) ||
            !get_u8(r, &m->u.hello_ack.fw_minor) || !get_u8(r, &m->u.hello_ack.fw_patch) ||
            !get_addr(r, m->u.hello_ack.link_address) || !get_le(r, 4, &x))
            return false;
        m->u.hello_ack.capabilities = (uint32_t)x;
        return true;
    case LINK_MSG_SCAN_START:
        return get_u8(r, &m->u.scan_start.duration_s);
    case LINK_MSG_CONNECT:
        if (!get_addr(r, m->u.connect.address) || !get_u8(r, &e) || e > LINK_PAIRING_BOARD_PIN)
            return false;
        m->u.connect.pairing = (link_pairing_t)e;
        return true;
    case LINK_MSG_DISCONNECT:
        return get_addr(r, m->u.disconnect.address);
    case LINK_MSG_REPORT_OUT:
        return get_rest(r, 1, &m->u.report_out.report);
    case LINK_MSG_REPORT_IN:
        return get_le(r, 8, &m->u.report_in.t_us) && get_rest(r, 1, &m->u.report_in.report);
    case LINK_MSG_LINK_STATE:
        if (!get_u8(r, &e) || e > LINK_STATE_DISCONNECTED) return false;
        m->u.link_state.state = (link_state_t)e;
        return get_addr(r, m->u.link_state.address) && get_u8(r, &m->u.link_state.status) &&
               get_text(r, &m->u.link_state.name);
    case LINK_MSG_LOG:
        if (!get_u8(r, &e) || e > LINK_LOG_DEBUG) return false;
        m->u.log.level = (link_log_level_t)e;
        return get_text(r, &m->u.log.text);
    case LINK_MSG_ERROR:
        if (!get_u8(r, &e) || e < LINK_ERR_BAD_FRAME || e > LINK_ERR_BAD_REQUEST) return false;
        m->u.error.code = (link_error_code_t)e;
        return get_text(r, &m->u.error.text);
    case LINK_MSG_BOARD_SAMPLE:
        return get_le(r, 8, &m->u.board_sample.t_us) && get_u16(r, &m->u.board_sample.tr) &&
               get_u16(r, &m->u.board_sample.br) && get_u16(r, &m->u.board_sample.tl) &&
               get_u16(r, &m->u.board_sample.bl) &&
               get_u8(r, &m->u.board_sample.temperature) && get_u8(r, &m->u.board_sample.battery);
    }
    return false;
}

static bool known_type(uint8_t t)
{
    switch (t) {
    case LINK_MSG_HELLO:
    case LINK_MSG_SCAN_START:
    case LINK_MSG_CONNECT:
    case LINK_MSG_DISCONNECT:
    case LINK_MSG_REPORT_OUT:
    case LINK_MSG_HELLO_ACK:
    case LINK_MSG_REPORT_IN:
    case LINK_MSG_LINK_STATE:
    case LINK_MSG_LOG:
    case LINK_MSG_ERROR:
    case LINK_MSG_BOARD_SAMPLE:
        return true;
    default:
        return false;
    }
}

link_decode_result_t link_decode_frame(const uint8_t *frame, size_t len, uint8_t *scratch,
                                       size_t scratch_cap, link_msg_t *msg)
{
    size_t plen = 0;
    if (!link_cobs_decode(frame, len, scratch, scratch_cap, &plen)) return LINK_DECODE_COBS;
    if (plen < LINK_FRAME_OVERHEAD) return LINK_DECODE_TOO_SHORT;
    if (scratch_cap < 3) return LINK_DECODE_LENGTH; /* cannot even read the length field */
    size_t body_len = (size_t)scratch[1] | ((size_t)scratch[2] << 8);
    if (body_len > LINK_MAX_BODY_LENGTH) return LINK_DECODE_TOO_LONG;
    if (plen != LINK_FRAME_OVERHEAD + body_len || plen > scratch_cap) return LINK_DECODE_LENGTH;
    uint16_t crc = (uint16_t)(scratch[3 + body_len] | (scratch[4 + body_len] << 8));
    if (link_crc16(scratch, 3 + body_len) != crc) return LINK_DECODE_CRC;
    uint8_t type = scratch[0];
    if (!known_type(type)) return LINK_DECODE_UNKNOWN_TYPE;

    memset(msg, 0, sizeof *msg);
    reader_t r = {scratch + 3, body_len, 0};
    if (!decode_body(type, &r, msg) || r.at != r.len) return LINK_DECODE_BODY;
    return LINK_DECODE_OK;
}

const char *link_decode_result_name(link_decode_result_t r)
{
    switch (r) {
    case LINK_DECODE_OK: return "ok";
    case LINK_DECODE_COBS: return "cobs";
    case LINK_DECODE_TOO_SHORT: return "too-short";
    case LINK_DECODE_TOO_LONG: return "too-long";
    case LINK_DECODE_LENGTH: return "length";
    case LINK_DECODE_CRC: return "crc";
    case LINK_DECODE_UNKNOWN_TYPE: return "unknown-type";
    case LINK_DECODE_BODY: return "body";
    }
    return "unknown";
}
