#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Put the Link firmware next to the web flasher page (issue #17).

Copies the merged image (flashed at offset 0x0) into OUT_DIR and writes two files
beside it:

- manifest.json, the ESP Web Tools manifest. It lists the original ESP32 only, so
  ESP Web Tools refuses ESP32-S2/S3/C3/C6/H2 and ESP8266 chips by itself (spec §7.2);
- info.json, what the page shows: version, commit, size and SHA-256 of the image.

The version comes from firmware/esp32-link/main/link_version.h, the same numbers the
firmware sends in HELLO_ACK.

Usage:
  tools/firmware/flasher-bundle.py MERGED_BIN OUT_DIR [--commit SHA]
  tools/firmware/flasher-bundle.py --self-test
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
VERSION_HEADER = REPO / "firmware/esp32-link/main/link_version.h"
IMAGE_NAME = "balancelab-link-esp32.bin"
# Smallest plausible merged image: bootloader at 0x1000, partition table at 0x8000, app at 0x10000.
MIN_IMAGE_SIZE = 0x10000
# The first byte of an ESP image header.
ESP_IMAGE_MAGIC = 0xE9


def read_version(header_text: str) -> str:
    parts = []
    for name in ("MAJOR", "MINOR", "PATCH"):
        match = re.search(rf"^#define\s+LINK_FW_{name}\s+(\d+)\s*$", header_text, re.MULTILINE)
        if match is None:
            raise ValueError(f"LINK_FW_{name} not found in {VERSION_HEADER.name}")
        parts.append(str(int(match.group(1))))
    return ".".join(parts)


def check_image(image: bytes) -> None:
    if len(image) < MIN_IMAGE_SIZE:
        raise ValueError(f"{len(image)} bytes is too small for a merged image (expected >= {MIN_IMAGE_SIZE})")
    # A merged image starts with 0xFF padding up to the bootloader at 0x1000 on the original ESP32.
    if image[0x1000] != ESP_IMAGE_MAGIC:
        raise ValueError("no ESP image header at 0x1000: this is not a merged ESP32 image")


def manifest(version: str) -> dict:
    return {
        "name": "BalanceLab Link",
        "version": version,
        # The Link keeps its Bluetooth bonds in NVS: ask before erasing them.
        "new_install_prompt_erase": True,
        # The Link speaks its own serial protocol at 921600 baud, not Improv Wi-Fi.
        "new_install_improv_wait_time": 0,
        "builds": [{"chipFamily": "ESP32", "parts": [{"path": IMAGE_NAME, "offset": 0}]}],
    }


def bundle(merged_bin: Path, out_dir: Path, commit: str | None) -> dict:
    image = merged_bin.read_bytes()
    check_image(image)
    version = read_version(VERSION_HEADER.read_text(encoding="utf-8"))
    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(merged_bin, out_dir / IMAGE_NAME)
    info = {
        "version": version,
        "commit": commit,
        "image": IMAGE_NAME,
        "size": len(image),
        "sha256": hashlib.sha256(image).hexdigest(),
    }
    for name, content in (("manifest.json", manifest(version)), ("info.json", info)):
        (out_dir / name).write_text(json.dumps(content, indent=2) + "\n", encoding="utf-8")
    return info


def self_test() -> int:
    failures = 0

    def check(name: str, ok: bool) -> None:
        nonlocal failures
        print(("ok   " if ok else "FAIL ") + name)
        failures += 0 if ok else 1

    check("version from the header", read_version(VERSION_HEADER.read_text(encoding="utf-8")).count(".") == 2)
    check(
        "version parse",
        read_version("#define LINK_FW_MAJOR 1\n#define LINK_FW_MINOR 02\n#define LINK_FW_PATCH 3\n") == "1.2.3",
    )
    try:
        read_version("#define LINK_FW_MAJOR 1\n")
        check("missing field refused", False)
    except ValueError:
        check("missing field refused", True)

    good = bytearray(b"\xff" * MIN_IMAGE_SIZE)
    good[0x1000] = ESP_IMAGE_MAGIC
    for name, image in (("short image refused", bytes(good[:0x2000])), ("missing header refused", b"\xff" * MIN_IMAGE_SIZE)):
        try:
            check_image(image)
            check(name, False)
        except ValueError:
            check(name, True)

    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "merged.bin"
        src.write_bytes(bytes(good))
        out = Path(tmp) / "out"
        info = bundle(src, out, "abc1234")
        written = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
        builds = written["builds"]
        check("manifest lists the original ESP32 only", [b["chipFamily"] for b in builds] == ["ESP32"])
        check("image flashed at 0x0", builds[0]["parts"] == [{"path": IMAGE_NAME, "offset": 0}])
        check("image copied", (out / IMAGE_NAME).read_bytes() == bytes(good))
        check("info sha256", info["sha256"] == hashlib.sha256(bytes(good)).hexdigest())
        check("info matches manifest version", json.loads((out / "info.json").read_text())["version"] == written["version"])

    print(f"{failures} failure(s)")
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("merged_bin", nargs="?", type=Path)
    parser.add_argument("out_dir", nargs="?", type=Path)
    parser.add_argument("--commit", help="commit the image was built from, shown on the page")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if args.merged_bin is None or args.out_dir is None:
        parser.error("MERGED_BIN and OUT_DIR are required")
    info = bundle(args.merged_bin, args.out_dir, args.commit)
    print(f"{args.out_dir}: firmware {info['version']}, {info['size']} bytes, sha256 {info['sha256']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
