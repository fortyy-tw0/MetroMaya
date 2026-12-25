"""Request limits, sign-in lockout and oversized ID photos. Run: python3 tools/test_abuse_limits.py"""

import http.client
import json
import os
import socket
import struct
import subprocess
import time
import urllib.parse
import zlib
from datetime import date, timedelta

from server_command import server_command

ADMIN = "strong-admin-test-password"


def start(**extra):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = os.environ.copy()
    for key in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY",
                "EGOV_BASE_URL", "EGOV_PARTNER_CODE", "EGOV_PARTNER_SECRET", "ASSEMBLYAI_API_KEY"):
        env.pop(key, None)
    env.update(PORT=str(port), STAFF_ADMIN_PASSWORD=ADMIN,
               STAFF_SESSION_SECRET="staff-test-session-secret-with-more-than-32-characters")
    env.update(extra)
    server = subprocess.Popen(server_command(), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def call(path, form=None, headers=None, visitor="127.0.0.1", raw=None):
        """`visitor` is the address the request really comes from."""
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=40, source_address=(visitor, 0))
        body = raw if raw is not None else urllib.parse.urlencode(form) if form is not None else None
        sent = {"Content-Type": "application/x-www-form-urlencoded", **(headers or {})}
        connection.request("GET" if body is None else "POST", path, body, sent)
        response = connection.getresponse()
        answer = response.status, json.loads(response.read())
        connection.close()
        return answer

    for _ in range(60):
        try:
            if call("/api/config")[0] == 200:
                return server, call
        except OSError:
            time.sleep(0.1)
    server.terminate()
    raise AssertionError("Test server did not start")


def giant_png(side):
    """A small file that claims, truthfully, to be a side x side picture."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    packer = zlib.compressobj(9)
    row = b"\0" + b"\xc8" * side
    data = b"".join(packer.compress(row) for _ in range(side)) + packer.flush()
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", side, side, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", data) + chunk(b"IEND", b""))


def main():
    server, call = start()
    try:
        def login(password, visitor="127.0.0.1", **kw):
            return call("/api/staff/login", {"username": "admin", "password": password}, visitor=visitor, **kw)[0]

        # a stranger who keeps guessing is shut out, even with the right password in the end...
        assert [login("wrong", "127.0.0.2") for _ in range(6)] == [401] * 5 + [429]
        assert login(ADMIN, "127.0.0.2") == 429
        # ...claiming another address doesn't help...
        assert login(ADMIN, "127.0.0.2", headers={"X-Forwarded-For": "9.9.9.9"}) == 429
        # ...and the real admin still gets in, as often as they like
        assert [login(ADMIN) for _ in range(12)] == [200] * 12

        # guessing private access codes
        today = date.fromisoformat(call("/api/config")[1]["today"])
        day, slot = next((day, row["time"]) for day in ((today + timedelta(days=i)).isoformat() for i in range(1, 12))
                         for row in call("/api/slots?officeId=manila&date=" + day)[1].get("slots", []) if row["available"])
        form = {"serviceId": "new-permit", "officeId": "manila", "date": day, "time": slot, "industryId": "retail",
                "employees": "2", "businessName": "Limits Test", "businessAddress": "Manila", "ownerName": "Test Applicant",
                "email": "limits@example.com", "phone": "09123456789"}
        status, booked = call("/api/appointments", form)
        assert status == 201, booked
        path = "/api/appointments/" + booked["appointment"]["referenceNo"]
        code = {"X-Management-Token": booked["managementToken"]}
        guesses = [call(path, headers={"X-Management-Token": "AAAA-AAAA"}, visitor="127.0.0.3")[0] for _ in range(31)]
        assert guesses == [404] * 30 + [429], guesses
        assert call(path, headers=code, visitor="127.0.0.3")[0] == 429
        assert all(call(path, headers=code)[0] == 200 for _ in range(40))   # the owner is never counted

        # flooding the booking form
        flood = [call("/api/appointments", {}, visitor="127.0.0.4")[0] for _ in range(61)]
        assert flood == [404] * 60 + [429], flood   # an empty form has no business type
    finally:
        server.terminate()
        server.wait()

    server, call = start(ASSEMBLYAI_API_KEY="test", ID_SCAN_GATEWAY_URL="http://127.0.0.1:9/")
    try:
        started = time.time()
        status, answer = call("/api/verify/id", raw=giant_png(16000))
        assert status == 400, answer
        assert time.time() - started < 5
        if os.path.exists(f"/proc/{server.pid}/status"):
            peak = next(int(line.split()[1]) // 1024 for line in open(f"/proc/{server.pid}/status") if line.startswith("VmHWM"))
            assert peak < 600, f"{peak} MB used for a giant picture"
        scans = [call("/api/verify/id", raw=b"not a photo", visitor="127.0.0.5")[0] for _ in range(41)]
        assert scans == [400] * 40 + [429], scans
    finally:
        server.terminate()
        server.wait()

    # a short admin password is refused outright
    server, call = start(STAFF_ADMIN_PASSWORD="short")
    try:
        assert call("/api/staff/login", {"username": "admin", "password": "short"})[0] == 503
    finally:
        server.terminate()
        server.wait()
    print("Abuse limit checks passed")


if __name__ == "__main__":
    main()
