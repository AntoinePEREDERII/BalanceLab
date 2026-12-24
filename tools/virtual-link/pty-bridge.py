#!/usr/bin/env python3
"""Put a byte-stream process behind a pseudo-terminal (Linux, macOS).

Usage: pty-bridge.py [--link PATH] -- COMMAND [ARGS...]

Opens a pty pair in raw mode, starts COMMAND with pipes on its stdin and
stdout, and copies bytes both ways: pty <-> COMMAND. The first line on this
script's stdout is "PTY <path>", the device a serial client opens. With
--link, PATH also becomes a symlink to it. COMMAND's stderr passes through.

Ends when COMMAND exits, or on SIGTERM or SIGINT (COMMAND is stopped too).
The bridge keeps the pty's client end open, so a client may close and
reopen the device as often as it likes.
While no client reads, the pty buffer fills and this loop blocks on the
write: the client then reads that backlog first when it reopens.

Used for the virtual Link (docs/link/virtual-link.md). Standard library only.
"""
import os
import pty
import select
import signal
import subprocess
import sys
import tty


def main(argv):
    link = None
    if argv[:1] == ["--link"] and len(argv) >= 2:
        link, argv = argv[1], argv[2:]
    if argv[:1] != ["--"] or len(argv) < 2:
        sys.stderr.write(__doc__)
        return 2
    command = argv[1:]

    master, client = pty.openpty()
    tty.setraw(client)
    path = os.ttyname(client)
    if link is not None:
        if os.path.islink(link):
            os.unlink(link)
        os.symlink(path, link)

    child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0)

    def stop(_signum, _frame):
        child.terminate()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    sys.stdout.write("PTY %s\n" % path)
    sys.stdout.flush()

    out = child.stdout.fileno()
    try:
        while True:
            try:
                ready, _, _ = select.select([master, out], [], [])
            except InterruptedError:
                continue
            if out in ready:
                data = os.read(out, 4096)
                if not data:
                    break  # COMMAND exited
                while data:  # os.write may write fewer bytes than asked
                    data = data[os.write(master, data):]
            if master in ready:
                try:
                    data = os.read(master, 4096)
                except OSError:
                    data = b""
                if data:
                    child.stdin.write(data)
    except (BrokenPipeError, KeyboardInterrupt):
        pass
    finally:
        if child.poll() is None:
            child.terminate()
        code = child.wait()
        if link is not None and os.path.islink(link):
            os.unlink(link)
    return code if code > 0 else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
