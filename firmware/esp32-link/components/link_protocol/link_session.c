// SPDX-License-Identifier: MIT
/* The Link side of a serial session (docs/link/serial-protocol.md §2, §5, §6). */
#include <string.h>

#include "link_session.h"

void link_session_init(link_session_t *s, const link_session_ops_t *ops,
                       const link_session_info_t *info)
{
    memset(s, 0, sizeof *s);
    s->ops = *ops;
    s->info = *info;
    link_reader_reset(&s->reader);
}

bool link_session_send(link_session_t *s, const link_msg_t *msg)
{
    uint8_t wire[LINK_MAX_WIRE_BYTES];
    size_t n = 0;
    if (link_encode_message(msg, wire, sizeof wire, &n) != LINK_ENCODE_OK) return false;
    s->ops.write(s->ops.ctx, wire, n);
    return true;
}

/* Copies text into buf (cap bytes), made valid UTF-8 and cut on a sequence boundary. */
static size_t fit_text(const char *text, uint8_t *buf, size_t cap)
{
    size_t len = text ? strlen(text) : 0;
    if (len > cap) {
        len = cap;
        /* text[len] is the first byte left out: while it continues a sequence, the cut
         * splits that sequence, so leave out its first bytes too. */
        while (len > 0 && ((uint8_t)text[len] & 0xC0u) == 0x80u) len--;
    }
    if (len) memcpy(buf, text, len);
    link_utf8_sanitize(buf, len);
    return len;
}

static void send_text(link_session_t *s, link_msg_type_t type, uint8_t level_or_code,
                      const char *text)
{
    uint8_t buf[LINK_MAX_BODY_LENGTH - 1];
    size_t len = fit_text(text, buf, sizeof buf);
    link_msg_t m;
    memset(&m, 0, sizeof m);
    m.type = type;
    if (type == LINK_MSG_LOG) {
        m.u.log.level = (link_log_level_t)level_or_code;
        m.u.log.text = (link_bytes_t){buf, len};
    } else {
        m.u.error.code = (link_error_code_t)level_or_code;
        m.u.error.text = (link_bytes_t){buf, len};
    }
    link_session_send(s, &m);
}

void link_session_send_error(link_session_t *s, link_error_code_t code, const char *text)
{
    send_text(s, LINK_MSG_ERROR, (uint8_t)code, text);
}

void link_session_log(link_session_t *s, link_log_level_t level, const char *text)
{
    send_text(s, LINK_MSG_LOG, (uint8_t)level, text);
}

static void reply_result(link_session_t *s, int err, const char *what)
{
    if (err != 0) link_session_send_error(s, (link_error_code_t)err, what);
}

static void handle(link_session_t *s, const link_msg_t *m)
{
    if (m->type == LINK_MSG_HELLO) {
        link_msg_t ack;
        memset(&ack, 0, sizeof ack);
        ack.type = LINK_MSG_HELLO_ACK;
        ack.u.hello_ack.protocol_version = LINK_PROTOCOL_VERSION;
        ack.u.hello_ack.fw_major = s->info.fw_major;
        ack.u.hello_ack.fw_minor = s->info.fw_minor;
        ack.u.hello_ack.fw_patch = s->info.fw_patch;
        memcpy(ack.u.hello_ack.link_address, s->info.link_address, LINK_ADDR_LEN);
        ack.u.hello_ack.capabilities = s->info.capabilities;
        link_session_send(s, &ack);
        s->hello_ok = m->u.hello.protocol_version == LINK_PROTOCOL_VERSION;
        if (!s->hello_ok)
            link_session_send_error(s, LINK_ERR_UNSUPPORTED_VERSION,
                                    "unsupported protocol version");
        return;
    }
    if ((unsigned)m->type >= 0x80u) {
        link_session_send_error(s, LINK_ERR_BAD_REQUEST, "Link-to-host message sent to the Link");
        return;
    }
    if (!s->hello_ok) {
        link_session_send_error(s, LINK_ERR_BAD_REQUEST, "send a compatible HELLO first");
        return;
    }
    switch (m->type) {
    case LINK_MSG_SCAN_START:
        reply_result(s, s->ops.scan_start(s->ops.ctx, m->u.scan_start.duration_s),
                     "scan not started");
        break;
    case LINK_MSG_CONNECT:
        reply_result(s, s->ops.connect(s->ops.ctx, m->u.connect.address, m->u.connect.pairing),
                     "connect not started");
        break;
    case LINK_MSG_DISCONNECT:
        reply_result(s, s->ops.disconnect(s->ops.ctx, m->u.disconnect.address),
                     "disconnect not started");
        break;
    case LINK_MSG_REPORT_OUT:
        reply_result(s,
                     s->ops.report_out(s->ops.ctx, m->u.report_out.report.data,
                                       m->u.report_out.report.len),
                     "report not sent");
        break;
    default:
        link_session_send_error(s, LINK_ERR_BAD_REQUEST, "unexpected message");
        break;
    }
}

void link_session_feed(link_session_t *s, const uint8_t *bytes, size_t len)
{
    for (size_t i = 0; i < len; i++) {
        const uint8_t *frame = NULL;
        size_t flen = 0;
        link_reader_event_t ev = link_reader_push(&s->reader, bytes[i], &frame, &flen);
        if (ev == LINK_READER_OVERFLOW) {
            link_session_send_error(s, LINK_ERR_BAD_FRAME, "frame too long");
            continue;
        }
        if (ev != LINK_READER_FRAME) continue;
        link_msg_t m;
        link_decode_result_t r =
            link_decode_frame(frame, flen, s->scratch, sizeof s->scratch, &m);
        if (r == LINK_DECODE_OK) {
            handle(s, &m);
        } else {
            link_session_send_error(
                s, r == LINK_DECODE_UNKNOWN_TYPE ? LINK_ERR_UNKNOWN_TYPE : LINK_ERR_BAD_FRAME,
                link_decode_result_name(r));
        }
    }
}
