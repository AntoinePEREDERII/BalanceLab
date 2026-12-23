#!/usr/bin/env python3
"""Generate the shared test vectors of the Link serial protocol v1.

This is an independent reference implementation of the framing in
docs/link/serial-protocol.md, written separately from the TypeScript codec
(packages/link-protocol) so that the two check each other. The firmware's C
tests (issue #13) read the same file.

    python3 tools/firmware/gen-link-vectors.py            # rewrite the file
    python3 tools/firmware/gen-link-vectors.py --check    # fail if it is stale

The JSON is formatted with the repository's Prettier, so pnpm install must
have run.
"""
import json
import struct
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "firmware/esp32-link/protocol/vectors.json"

PROTOCOL_VERSION = 1
MAX_BODY = 1024

# ---------------------------------------------------------------- primitives


def crc16_ccitt_false(data: bytes) -> int:
    """CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no xorout."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else (crc << 1)
            crc &= 0xFFFF
    return crc


def cobs_encode(data: bytes) -> bytes:
    out = bytearray()
    block = bytearray()
    for byte in data:
        if byte == 0:
            out.append(len(block) + 1)
            out += block
            block.clear()
        else:
            block.append(byte)
            if len(block) == 254:
                out.append(255)
                out += block
                block.clear()
    out.append(len(block) + 1)
    out += block
    return bytes(out)


def frame(msg_type: int, body: bytes) -> tuple[bytes, bytes]:
    head = struct.pack("<BH", msg_type, len(body)) + body
    payload = head + struct.pack("<H", crc16_ccitt_false(head))
    return payload, cobs_encode(payload) + b"\x00"


def addr(text: str) -> bytes:
    return bytes(int(part, 16) for part in text.split(":"))


def u64(v: int) -> bytes:
    return struct.pack("<Q", v)


TYPES = {
    "HELLO": 0x01,
    "SCAN_START": 0x02,
    "CONNECT": 0x03,
    "DISCONNECT": 0x04,
    "REPORT_OUT": 0x05,
    "HELLO_ACK": 0x81,
    "REPORT_IN": 0x85,
    "LINK_STATE": 0x86,
    "LOG": 0x87,
    "ERROR": 0x88,
    "BOARD_SAMPLE": 0x89,
}

BOARD = "00:1e:35:01:02:03"  # made-up address

# ---------------------------------------------------------------- valid messages
# Each entry: name, JSON form of the message, body bytes.


def messages():
    # A made-up 0x34 input report (report ID, 2 button bytes, 19 extension bytes).
    report_in = bytes.fromhex("34000009c40c2d0e3f04f1190083") + bytes(8)
    out = [
        ("hello", {"type": "HELLO", "protocolVersion": 1}, bytes([1])),
        (
            "hello-ack",
            {
                "type": "HELLO_ACK",
                "protocolVersion": 1,
                "firmwareVersion": {"major": 0, "minor": 1, "patch": 0},
                "linkAddress": "24:0a:c4:00:11:22",
                "capabilities": 3,
            },
            bytes([1, 0, 1, 0]) + addr("24:0a:c4:00:11:22") + struct.pack("<I", 3),
        ),
        ("scan-start", {"type": "SCAN_START", "durationS": 10}, bytes([10])),
        (
            "connect-sync",
            {"type": "CONNECT", "address": BOARD, "pairing": "host-pin"},
            addr(BOARD) + bytes([1]),
        ),
        (
            "connect-bonded",
            {"type": "CONNECT", "address": BOARD, "pairing": "none"},
            addr(BOARD) + bytes([0]),
        ),
        (
            "connect-temporary",
            {"type": "CONNECT", "address": BOARD, "pairing": "board-pin"},
            addr(BOARD) + bytes([2]),
        ),
        ("disconnect", {"type": "DISCONNECT", "address": BOARD}, addr(BOARD)),
        # Reporting mode 0x34, continuous (PRT-09); report ID first (PRT-21).
        ("report-out-mode", {"type": "REPORT_OUT", "report": "120434"}, bytes.fromhex("120434")),
        # Power LED on (PRT-10).
        ("report-out-led", {"type": "REPORT_OUT", "report": "1110"}, bytes.fromhex("1110")),
        (
            "report-in",
            {"type": "REPORT_IN", "tUs": "123456789012", "report": report_in.hex()},
            u64(123456789012) + report_in,
        ),
        (
            "report-in-max-timestamp",
            {"type": "REPORT_IN", "tUs": str(2**64 - 1), "report": "3000"},
            u64(2**64 - 1) + bytes.fromhex("3000"),
        ),
        (
            "link-state-found",
            {"type": "LINK_STATE", "state": "found", "address": BOARD, "status": 0, "name": "Nintendo RVL-WBC-01"},
            bytes([2]) + addr(BOARD) + bytes([0]) + b"Nintendo RVL-WBC-01",
        ),
        (
            "link-state-disconnected",
            {"type": "LINK_STATE", "state": "disconnected", "address": BOARD, "status": 0x13, "name": ""},
            bytes([6]) + addr(BOARD) + bytes([0x13]),
        ),
        (
            "log",
            {"type": "LOG", "level": "info", "text": "pin reply (host address reversed)"},
            bytes([2]) + b"pin reply (host address reversed)",
        ),
        ("log-utf8", {"type": "LOG", "level": "debug", "text": "état ✓"}, bytes([3]) + "état ✓".encode()),
        (
            "error",
            {"type": "ERROR", "code": "not-connected", "text": "no board connected"},
            bytes([4]) + b"no board connected",
        ),
        (
            "board-sample",
            {
                "type": "BOARD_SAMPLE",
                "tUs": "5000000",
                "sensors": {"tr": 2570, "br": 3117, "tl": 3647, "bl": 1265},
                "temperature": 25,
                "battery": 131,
            },
            u64(5000000) + struct.pack("<4H", 2570, 3117, 3647, 1265) + bytes([25, 131]),
        ),
        # COBS edge cases: a body of zero bytes, and the longest body.
        ("report-out-zeros", {"type": "REPORT_OUT", "report": "00" * 8}, bytes(8)),
    ]
    long_text = "".join(chr(0x41 + (i % 26)) for i in range(MAX_BODY - 1))
    out.append(("log-max-length", {"type": "LOG", "level": "warn", "text": long_text}, bytes([1]) + long_text.encode()))
    return out


# ---------------------------------------------------------------- invalid frames


def invalid():
    """Frames (delimiter included) that a decoder must reject, with the error kind."""
    payload_good, good = frame(0x01, bytes([1]))
    cases = []

    bad_crc = bytearray(payload_good)
    bad_crc[-1] ^= 0x01
    cases.append(("bad-crc", cobs_encode(bytes(bad_crc)) + b"\x00", "crc"))

    flipped = bytearray(payload_good)
    flipped[3] ^= 0x80  # body byte changed, CRC kept
    cases.append(("body-bit-flip", cobs_encode(bytes(flipped)) + b"\x00", "crc"))

    cases.append(("truncated", good[:-3] + b"\x00", "cobs"))  # the last COBS block is cut

    cases.append(("too-short", cobs_encode(struct.pack("<BH", 0x01, 0)) + b"\x00", "too-short"))

    head = struct.pack("<BH", 0x01, 5) + bytes([1])  # says 5, has 1
    payload = head + struct.pack("<H", crc16_ccitt_false(head))
    cases.append(("length-mismatch", cobs_encode(payload) + b"\x00", "length"))

    head = struct.pack("<BH", 0x87, MAX_BODY + 1) + bytes([1]) + bytes(MAX_BODY)
    payload = head + struct.pack("<H", crc16_ccitt_false(head))
    cases.append(("body-too-long", cobs_encode(payload) + b"\x00", "too-long"))

    _, unknown = frame(0x42, bytes([1, 2]))
    cases.append(("unknown-type", unknown, "unknown-type"))

    cases.append(("cobs-code-past-end", bytes([0x05, 0x01, 0x02]) + b"\x00", "cobs"))
    cases.append(("empty", b"\x00", "cobs"))  # no code byte at all; a stream reader skips these

    _, hello_empty = frame(0x01, b"")
    cases.append(("hello-empty-body", hello_empty, "body"))

    _, bad_pairing = frame(0x03, addr(BOARD) + bytes([9]))
    cases.append(("connect-unknown-pairing", bad_pairing, "body"))

    _, report_in_short = frame(0x85, u64(1))  # timestamp but no report
    cases.append(("report-in-without-report", report_in_short, "body"))

    _, bad_utf8 = frame(0x87, bytes([2, 0xC3, 0x28]))
    cases.append(("log-invalid-utf8", bad_utf8, "body"))
    return cases


def build():
    valid = []
    for name, msg, body in messages():
        payload, encoded = frame(TYPES[msg["type"]], body)
        valid.append({"name": name, "message": msg, "payload": payload.hex(), "frame": encoded.hex()})
    cobs_inputs = [
        b"",
        b"\x00",
        b"\x00\x00",
        b"\x11\x22\x00\x33",
        b"\x11\x22\x33\x44",
        b"\x11\x00\x00\x00",
        bytes(range(1, 255)),
        bytes(range(0, 255)),
        bytes(range(1, 256)) + b"\x00",
    ]
    return {
        "$comment": "Generated by tools/firmware/gen-link-vectors.py. Do not edit by hand. Spec: docs/link/serial-protocol.md.",
        "protocolVersion": PROTOCOL_VERSION,
        "maxBodyLength": MAX_BODY,
        "crc": {
            "name": "CRC-16/CCITT-FALSE",
            "poly": "0x1021",
            "init": "0xffff",
            "check": "0x%04x" % crc16_ccitt_false(b"123456789"),
        },
        "cobs": [{"decoded": d.hex(), "encoded": cobs_encode(d).hex()} for d in cobs_inputs],
        "valid": valid,
        "invalid": [{"name": n, "frame": f.hex(), "error": e} for n, f, e in invalid()],
    }


def render(data) -> str:
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    res = subprocess.run(
        ["pnpm", "exec", "prettier", "--stdin-filepath", str(OUT)],
        input=text,
        capture_output=True,
        text=True,
        cwd=REPO,
        check=True,
    )
    return res.stdout


def main():
    assert crc16_ccitt_false(b"123456789") == 0x29B1  # published check value of CRC-16/CCITT-FALSE
    assert cobs_encode(b"\x11\x22\x00\x33") == bytes.fromhex("0311220233")  # example from Cheshire & Baker
    text = render(build())
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != text:
            print(f"{OUT} is stale: run python3 tools/firmware/gen-link-vectors.py", file=sys.stderr)
            sys.exit(1)
        print("vectors.json is up to date")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
