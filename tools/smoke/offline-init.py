"""Erster Prozess des abgeschotteten Smoke-Tests (`offline.mjs`).

Schaltet Loopback ein, denn Playwright steuert Electron über 127.0.0.1, und ein neuer Netzraum
beginnt ganz ohne Schnittstelle. Danach startet er den Befehl aus den Argumenten und räumt als
Prozess 1 beendete Kinder ab; blieben sie als Zombies stehen, hielte der Smoke-Test ihre Gruppe für
lebendig und wartete bei jedem Plugin bis zum Zeitlimit.

`xvfb-run` darf nicht selbst Prozess 1 sein: Xvfb meldet sich nur bei einem Elternprozess mit höherer
Nummer bereit, und `xvfb-run` wartete für immer.
"""

import ctypes
import fcntl
import os
import socket
import struct
import sys

SIOCGIFFLAGS = 0x8913
SIOCSIFFLAGS = 0x8914
IFF_UP = 0x1
PR_CAP_AMBIENT = 47
PR_CAP_AMBIENT_CLEAR_ALL = 4


def enable_loopback() -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        request = struct.pack("16sh14x", b"lo", 0)
        flags = struct.unpack("16sh14x", fcntl.ioctl(sock, SIOCGIFFLAGS, request))[1]
        fcntl.ioctl(sock, SIOCSIFFLAGS, struct.pack("16sh14x", b"lo", flags | IFF_UP))


def main() -> int:
    enable_loopback()
    # Die Rechte im eigenen Nutzerraum waren nur dafür nötig; Plugins sollen sie nicht erben.
    ctypes.CDLL(None).prctl(PR_CAP_AMBIENT, PR_CAP_AMBIENT_CLEAR_ALL, 0, 0, 0)
    child = os.spawnvp(os.P_NOWAIT, sys.argv[1], sys.argv[1:])
    while True:
        pid, status = os.wait()
        if pid == child:
            code = os.waitstatus_to_exitcode(status)
            return code if code >= 0 else 128 - code


sys.exit(main())
