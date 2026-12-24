// SPDX-License-Identifier: MIT
/*
 * BalanceLab Link serial protocol v1: framing and message codec.
 *
 * Specification: docs/link/serial-protocol.md (ADR-004). The TypeScript codec in
 * packages/link-protocol is the other implementation; both pass the shared vectors in
 * firmware/esp32-link/protocol/vectors.json.
 *
 * Portable C11 with no ESP-IDF dependency, so the same sources build in the firmware and
 * in the host-side tests (firmware/esp32-link/test/host).
 */
#ifndef LINK_PROTOCOL_H
#define LINK_PROTOCOL_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LINK_PROTOCOL_VERSION 1u
#define LINK_MAX_BODY_LENGTH 1024u
/* type (1) + length (2) + CRC (2). */
#define LINK_FRAME_OVERHEAD 5u
#define LINK_MAX_PAYLOAD (LINK_FRAME_OVERHEAD + LINK_MAX_BODY_LENGTH)
/* Longest COBS-encoded payload, without the 0x00 delimiter. */
#define LINK_MAX_FRAME_BYTES (LINK_MAX_PAYLOAD + LINK_MAX_PAYLOAD / 254u + 1u)
/* Buffer size that holds any encoded frame, delimiter included. */
#define LINK_MAX_WIRE_BYTES (LINK_MAX_FRAME_BYTES + 1u)
#define LINK_ADDR_LEN 6u

typedef enum {
    LINK_MSG_HELLO = 0x01,
    LINK_MSG_SCAN_START = 0x02,
    LINK_MSG_CONNECT = 0x03,
    LINK_MSG_DISCONNECT = 0x04,
    LINK_MSG_REPORT_OUT = 0x05,
    LINK_MSG_HELLO_ACK = 0x81,
    LINK_MSG_REPORT_IN = 0x85,
    LINK_MSG_LINK_STATE = 0x86,
    LINK_MSG_LOG = 0x87,
    LINK_MSG_ERROR = 0x88,
    LINK_MSG_BOARD_SAMPLE = 0x89,
} link_msg_type_t;

/* HELLO_ACK capability bits. */
#define LINK_CAP_RAW_REPORTS (1u << 0)
#define LINK_CAP_BOTH_PIN_RULES (1u << 1)
#define LINK_CAP_BOARD_SAMPLE (1u << 2)

typedef enum {
    LINK_PAIRING_NONE = 0,
    LINK_PAIRING_HOST_PIN = 1,  /* PIN = Link address reversed (SYNC button), PRT-14 */
    LINK_PAIRING_BOARD_PIN = 2, /* PIN = board address reversed, PRT-14 */
} link_pairing_t;

typedef enum {
    LINK_STATE_IDLE = 0,
    LINK_STATE_SCANNING = 1,
    LINK_STATE_FOUND = 2,
    LINK_STATE_CONNECTING = 3,
    LINK_STATE_PAIRING = 4,
    LINK_STATE_CONNECTED = 5,
    LINK_STATE_DISCONNECTED = 6,
} link_state_t;

typedef enum {
    LINK_LOG_ERROR = 0,
    LINK_LOG_WARN = 1,
    LINK_LOG_INFO = 2,
    LINK_LOG_DEBUG = 3,
} link_log_level_t;

typedef enum {
    LINK_ERR_BAD_FRAME = 1,
    LINK_ERR_UNKNOWN_TYPE = 2,
    LINK_ERR_UNSUPPORTED_VERSION = 3,
    LINK_ERR_NOT_CONNECTED = 4,
    LINK_ERR_BLUETOOTH = 5,
    LINK_ERR_BUSY = 6,
    LINK_ERR_BAD_REQUEST = 7,
} link_error_code_t;

/* A byte string that points into a caller's buffer. */
typedef struct {
    const uint8_t *data;
    size_t len;
} link_bytes_t;

/*
 * One message. Variable-length fields (report, text, name) point into the buffer given
 * to link_decode_frame, or into the caller's memory when encoding.
 */
typedef struct {
    link_msg_type_t type;
    union {
        struct {
            uint8_t protocol_version;
        } hello;
        struct {
            uint8_t protocol_version;
            uint8_t fw_major, fw_minor, fw_patch;
            uint8_t link_address[LINK_ADDR_LEN];
            uint32_t capabilities;
        } hello_ack;
        struct {
            uint8_t duration_s; /* 0 = the Link's default */
        } scan_start;
        struct {
            uint8_t address[LINK_ADDR_LEN];
            link_pairing_t pairing;
        } connect;
        struct {
            uint8_t address[LINK_ADDR_LEN];
        } disconnect;
        struct {
            link_bytes_t report; /* report ID first, at least 1 byte (PRT-21) */
        } report_out;
        struct {
            uint64_t t_us;
            link_bytes_t report;
        } report_in;
        struct {
            link_state_t state;
            uint8_t address[LINK_ADDR_LEN];
            uint8_t status;
            link_bytes_t name; /* UTF-8 */
        } link_state;
        struct {
            link_log_level_t level;
            link_bytes_t text; /* UTF-8 */
        } log;
        struct {
            link_error_code_t code;
            link_bytes_t text; /* UTF-8 */
        } error;
        struct {
            uint64_t t_us;
            uint16_t tr, br, tl, bl; /* raw, order TR, BR, TL, BL (PRT-07) */
            uint8_t temperature;
            uint8_t battery;
        } board_sample;
    } u;
} link_msg_t;

/* Decoding errors, in the order the checks run (docs/link/serial-protocol.md §2). */
typedef enum {
    LINK_DECODE_OK = 0,
    LINK_DECODE_COBS,
    LINK_DECODE_TOO_SHORT,
    LINK_DECODE_TOO_LONG,
    LINK_DECODE_LENGTH,
    LINK_DECODE_CRC,
    LINK_DECODE_UNKNOWN_TYPE,
    LINK_DECODE_BODY,
} link_decode_result_t;

typedef enum {
    LINK_ENCODE_OK = 0,
    LINK_ENCODE_INVALID,   /* a field is out of range, or text is not UTF-8 */
    LINK_ENCODE_TOO_LONG,  /* body over LINK_MAX_BODY_LENGTH */
    LINK_ENCODE_NO_SPACE,  /* output buffer too small */
} link_encode_result_t;

/* CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final XOR. */
uint16_t link_crc16(const uint8_t *data, size_t len);

/* Bytes needed to COBS-encode n bytes (without the delimiter). */
size_t link_cobs_max_encoded(size_t n);
/* Returns the encoded length, or 0 if out_cap is too small. The output has no 0x00. */
size_t link_cobs_encode(const uint8_t *in, size_t len, uint8_t *out, size_t out_cap);
/*
 * Returns false on invalid input: empty, a 0x00 inside, or a block past the end.
 * *out_len is the full decoded length; when it exceeds out_cap, only the first out_cap
 * bytes are written.
 */
bool link_cobs_decode(const uint8_t *in, size_t len, uint8_t *out, size_t out_cap,
                      size_t *out_len);

/* True when the bytes are well-formed UTF-8 (no overlongs, surrogates or code points over
 * U+10FFFF). */
bool link_utf8_valid(const uint8_t *s, size_t len);
/* Replaces every byte that is not part of a well-formed UTF-8 sequence with '?'. Used on
 * text from outside, such as Bluetooth device names, before it goes into a frame. */
void link_utf8_sanitize(uint8_t *s, size_t len);

/*
 * Encodes a message as one complete frame, 0x00 delimiter included, into out.
 * LINK_MAX_WIRE_BYTES is always enough.
 */
link_encode_result_t link_encode_message(const link_msg_t *msg, uint8_t *out, size_t out_cap,
                                         size_t *out_len);

/*
 * Decodes one frame given without its 0x00 delimiter. The decoded payload is written to
 * scratch and msg's variable-length fields point into it. Give scratch at least
 * LINK_MAX_PAYLOAD bytes: a payload that does not fit is rejected as too-long or length.
 */
link_decode_result_t link_decode_frame(const uint8_t *frame, size_t len, uint8_t *scratch,
                                       size_t scratch_cap, link_msg_t *msg);

/* Stable lower-case name of a decoding error, as in the specification ("cobs", "crc"...). */
const char *link_decode_result_name(link_decode_result_t r);

/*
 * Splits a byte stream on 0x00. Empty frames are skipped. A frame longer than
 * LINK_MAX_FRAME_BYTES is dropped up to the next 0x00 and reported once.
 */
typedef enum {
    LINK_READER_NONE = 0,     /* byte consumed, no frame yet */
    LINK_READER_FRAME,        /* a frame ended: see frame and frame_len */
    LINK_READER_OVERFLOW,     /* the current frame is too long and is being dropped */
} link_reader_event_t;

typedef struct {
    uint8_t buf[LINK_MAX_FRAME_BYTES];
    size_t len;
    bool overflow;
} link_reader_t;

void link_reader_reset(link_reader_t *r);
/* On LINK_READER_FRAME, *frame and *frame_len stay valid until the next push. */
link_reader_event_t link_reader_push(link_reader_t *r, uint8_t byte, const uint8_t **frame,
                                     size_t *frame_len);

#ifdef __cplusplus
}
#endif

#endif /* LINK_PROTOCOL_H */
