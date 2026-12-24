#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Talk to a BalanceLab Link over its serial port (Link serial protocol v1).

A small test tool for the firmware (issue #13), before the app's Link transport (#15)
exists, and for the J+21 steps LNK-11 to LNK-15. Specification:
docs/link/serial-protocol.md.

Usage:
  pip install pyserial                     # once (BSD-3-Clause)
  python3 tools/firmware/link-cli.py COM5                 # Windows
  python3 tools/firmware/link-cli.py /dev/ttyUSB0 --log run.jsonl
  python3 tools/firmware/link-cli.py --self-test          # codec against vectors.json

Commands at the prompt:
  hello                     send HELLO again
  scan [seconds]            SCAN_START (0 or nothing: the Link's default)
  connect <addr> [rule]     CONNECT; rule: host-pin (default, SYNC button), board-pin, none
  disconnect                DISCONNECT the connected board
  out <hex bytes>           REPORT_OUT, report ID first, e.g. "out 11 10" (power LED on)
  quiet / verbose           hide or show REPORT_IN lines (counted either way)
  quit
Every message from the Link is printed with the host time. --log writes every message
as one JSON line, REPORT_IN with the Link's tUs, so intervals can be computed later.
"""
import argparse
import json
import sys
import threading
import time
from pathlib import Path

PROTOCOL_VERSION = 1
MAX_BODY = 1024
TYPES = {
    0x01: "HELLO", 0x02: "SCAN_START", 0x03: "CONNECT", 0x04: "DISCONNECT",
    0x05: "REPORT_OUT", 0x81: "HELLO_ACK", 0x85: "REPORT_IN", 0x86: "LINK_STATE",
    0x87: "LOG", 0x88: "ERROR", 0x89: "BOARD_SAMPLE",
}
PAIRING = ["none", "host-pin", "board-pin"]
STATES = ["idle", "scanning", "found", "connecting", "pairing", "connected", "disconnected"]
LEVELS = ["error", "warn", "info", "debug"]
CODES = ["bad-frame", "unknown-type", "unsupported-version", "not-connected", "bluetooth",
         "busy", "bad-request"]


# ---- codec (independent of the C and TypeScript ones) ----------------------------------

def crc16(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return crc


def cobs_encode(data: bytes) -> bytes:
    out, block = bytearray(), bytearray()
    for b in data:
        if b == 0:
            out += bytes([len(block) + 1]) + block
            block = bytearray()
        else:
            block.append(b)
            if len(block) == 254:
                out += b"\xff" + block
                block = bytearray()
    out += bytes([len(block) + 1]) + block
    return bytes(out)


def cobs_decode(data: bytes) -> bytes:
    if not data:
        raise ValueError("cobs")
    out, i = bytearray(), 0
    while i < len(data):
        code = data[i]
        i += 1
        if code == 0 or i + code - 1 > len(data) or 0 in data[i:i + code - 1]:
            raise ValueError("cobs")
        out += data[i:i + code - 1]
        i += code - 1
        if code != 0xFF and i < len(data):
            out.append(0)
    return bytes(out)


def encode(msg_type: int, body: bytes) -> bytes:
    payload = bytes([msg_type]) + len(body).to_bytes(2, "little") + body
    payload += crc16(payload).to_bytes(2, "little")
    return cobs_encode(payload) + b"\x00"


def fmt_addr(b: bytes) -> str:
    return ":".join(f"{x:02x}" for x in b)


def parse_addr(s: str) -> bytes:
    parts = s.split(":")
    if len(parts) != 6:
        raise ValueError(f"bad address {s!r}")
    return bytes(int(p, 16) for p in parts)


def decode(frame: bytes) -> dict:
    """Decodes one frame without its delimiter; raises ValueError with the error kind."""
    p = cobs_decode(frame)
    if len(p) < 5:
        raise ValueError("too-short")
    n = int.from_bytes(p[1:3], "little")
    if n > MAX_BODY:
        raise ValueError("too-long")
    if len(p) != 5 + n:
        raise ValueError("length")
    if crc16(p[:3 + n]) != int.from_bytes(p[3 + n:], "little"):
        raise ValueError("crc")
    if p[0] not in TYPES:
        raise ValueError("unknown-type")
    t, b = TYPES[p[0]], p[3:3 + n]
    try:
        return decode_body(t, b)
    except (IndexError, UnicodeDecodeError) as e:
        raise ValueError("body") from e


def decode_body(t: str, b: bytes) -> dict:
    def exact(size):
        if len(b) != size:
            raise IndexError
    def enum(names, i):
        if i >= len(names):
            raise IndexError
        return names[i]
    if t == "HELLO":
        exact(1)
        return {"type": t, "protocolVersion": b[0]}
    if t == "HELLO_ACK":
        exact(14)
        return {"type": t, "protocolVersion": b[0],
                "firmwareVersion": {"major": b[1], "minor": b[2], "patch": b[3]},
                "linkAddress": fmt_addr(b[4:10]),
                "capabilities": int.from_bytes(b[10:14], "little")}
    if t == "SCAN_START":
        exact(1)
        return {"type": t, "durationS": b[0]}
    if t == "CONNECT":
        exact(7)
        return {"type": t, "address": fmt_addr(b[:6]), "pairing": enum(PAIRING, b[6])}
    if t == "DISCONNECT":
        exact(6)
        return {"type": t, "address": fmt_addr(b)}
    if t == "REPORT_OUT":
        if len(b) < 1:
            raise IndexError
        return {"type": t, "report": b.hex()}
    if t == "REPORT_IN":
        if len(b) < 9:
            raise IndexError
        return {"type": t, "tUs": str(int.from_bytes(b[:8], "little")), "report": b[8:].hex()}
    if t == "LINK_STATE":
        if len(b) < 8:
            raise IndexError
        return {"type": t, "state": enum(STATES, b[0]), "address": fmt_addr(b[1:7]),
                "status": b[7], "name": b[8:].decode("utf-8")}
    if t == "LOG":
        if len(b) < 1:
            raise IndexError
        return {"type": t, "level": enum(LEVELS, b[0]), "text": b[1:].decode("utf-8")}
    if t == "ERROR":
        if len(b) < 1 or b[0] == 0:
            raise IndexError
        return {"type": t, "code": enum(CODES, b[0] - 1), "text": b[1:].decode("utf-8")}
    exact(18)  # BOARD_SAMPLE
    v = [int.from_bytes(b[8 + 2 * i:10 + 2 * i], "little") for i in range(4)]
    return {"type": t, "tUs": str(int.from_bytes(b[:8], "little")),
            "sensors": dict(zip(["tr", "br", "tl", "bl"], v)),
            "temperature": b[16], "battery": b[17]}


def self_test() -> int:
    path = Path(__file__).resolve().parents[2] / "firmware/esp32-link/protocol/vectors.json"
    vec = json.loads(path.read_text(encoding="utf-8"))
    failures = 0
    for c in vec["cobs"]:
        d, e = bytes.fromhex(c["decoded"]), bytes.fromhex(c["encoded"])
        if cobs_encode(d) != e or cobs_decode(e) != d:
            failures += 1
            print(f"FAIL cobs {c['decoded'][:16]}")
    for v in vec["valid"]:
        frame = bytes.fromhex(v["frame"])
        payload = bytes.fromhex(v["payload"])
        if encode(payload[0], payload[3:-2]) != frame or decode(frame[:-1]) != v["message"]:
            failures += 1
            print(f"FAIL valid {v['name']}")
    for v in vec["invalid"]:
        frame = bytes.fromhex(v["frame"])
        frame = frame[:-1] if frame.endswith(b"\x00") else frame
        try:
            decode(frame)
            got = "ok"
        except ValueError as e:
            got = str(e)
        if got != v["error"]:
            failures += 1
            print(f"FAIL invalid {v['name']}: expected {v['error']}, got {got}")
    total = len(vec["cobs"]) + len(vec["valid"]) + len(vec["invalid"])
    print(f"link-cli self-test: {total} vectors, {failures} failures")
    return 1 if failures else 0


# ---- interactive session ---------------------------------------------------------------

class Session:
    def __init__(self, port, log):
        self.port = port
        self.log = log
        self.verbose = True
        self.reports = 0
        self.connected = None
        self.lock = threading.Lock()

    def send(self, msg_type: int, body: bytes = b""):
        with self.lock:
            self.port.write(encode(msg_type, body))

    def show(self, m: dict):
        t = m["type"]
        if t == "REPORT_IN":
            self.reports += 1
            if not self.verbose:
                return
        if t == "LINK_STATE" and m["state"] == "connected":
            self.connected = m["address"]
        if t == "LINK_STATE" and m["state"] == "disconnected":
            self.connected = None
        line = " ".join(f"{k}={v}" for k, v in m.items() if k != "type")
        print(f"{time.strftime('%H:%M:%S')} {t} {line}")

    def reader(self):
        buf = bytearray()
        while True:
            chunk = self.port.read(256)
            for b in chunk:
                if b != 0:
                    if len(buf) <= 1034:
                        buf.append(b)
                    continue
                if not buf:
                    continue
                frame, buf = bytes(buf), bytearray()
                host_ms = round(time.time() * 1000)
                try:
                    m = decode(frame)
                except ValueError as e:
                    print(f"{time.strftime('%H:%M:%S')} (dropped frame: {e}, {len(frame)} bytes)")
                    continue
                if self.log:
                    self.log.write(json.dumps({"hostMs": host_ms, **m}) + "\n")
                    self.log.flush()
                self.show(m)


def run(port_name: str, log_path: str | None) -> int:
    try:
        import serial  # pyserial, BSD-3-Clause
    except ImportError:
        print("pyserial is missing: pip install pyserial", file=sys.stderr)
        return 2
    port = serial.Serial(port_name, 921600, timeout=0.05)
    log = open(log_path, "a", encoding="utf-8") if log_path else None
    s = Session(port, log)
    threading.Thread(target=s.reader, daemon=True).start()
    port.write(b"\x00")  # resynchronise
    s.send(0x01, bytes([PROTOCOL_VERSION]))
    print("HELLO sent. Type 'help' for the commands.")
    while True:
        try:
            line = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not line:
            continue
        cmd, *args = line.split()
        try:
            if cmd == "quit":
                break
            if cmd == "help":
                print(__doc__.split("Commands at the prompt:")[1])
            elif cmd == "hello":
                s.send(0x01, bytes([PROTOCOL_VERSION]))
            elif cmd == "scan":
                s.send(0x02, bytes([int(args[0]) if args else 0]))
            elif cmd == "connect":
                rule = args[1] if len(args) > 1 else "host-pin"
                s.send(0x03, parse_addr(args[0]) + bytes([PAIRING.index(rule)]))
            elif cmd == "disconnect":
                if not s.connected:
                    print("no board connected")
                else:
                    s.send(0x04, parse_addr(s.connected))
            elif cmd == "out":
                s.send(0x05, bytes.fromhex("".join(args)))
            elif cmd in ("quiet", "verbose"):
                s.verbose = cmd == "verbose"
                print(f"{s.reports} REPORT_IN so far")
            else:
                print("unknown command; type 'help'")
        except (ValueError, IndexError) as e:
            print(f"bad arguments: {e}")
    print(f"{s.reports} REPORT_IN received")
    port.close()
    if log:
        log.close()
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("port", nargs="?", help="serial port, e.g. COM5 or /dev/ttyUSB0")
    ap.add_argument("--log", help="append every message to this JSON Lines file")
    ap.add_argument("--self-test", action="store_true", help="check the codec on vectors.json")
    a = ap.parse_args()
    if a.self_test:
        return self_test()
    if not a.port:
        ap.error("give a serial port, or --self-test")
    return run(a.port, a.log)


if __name__ == "__main__":
    sys.exit(main())
