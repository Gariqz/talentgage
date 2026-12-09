#!/usr/bin/env python3
"""Run: python3 tests/test_account_http.py. Uses synthetic accounts; no email/AI network calls."""
import http.client
import json
from pathlib import Path
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory(prefix="talentgage-accounts-") as temp:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    code = '''args <- commandArgs(TRUE)
for (f in c("01_descriptive.R", "02_worked_steps.R", "presentation.R", "api.R", "account.R")) source(file.path(args[1], "R", f))
port <- as.integer(args[3]); handler <- tg_account(args[2], port)
server <- httpuv::startServer("127.0.0.1", port, tg_app(args[1], port, account = handler))
cat("READY\\n"); flush(stdout())
while (TRUE) httpuv::service(100)
'''
    process = subprocess.Popen(["Rscript", "-e", code, str(ROOT), temp, str(port)],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        assert process.stdout.readline().strip().endswith("READY"), "Temporary R server did not start"

        def request(action, jar, payload=None, expect=200, **extra):
            headers = {"Cookie": jar.get("cookie", "")}
            body = None
            if payload is not None:
                headers.update({"Content-Type": "application/json", "Origin": origin,
                                "X-TalentGage-Request": "1", "X-TalentGage-CSRF": jar.get("csrf", "")})
                body = payload if isinstance(payload, str) else json.dumps(payload)
            headers.update(extra)
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
            try:
                conn.request("GET" if body is None else "POST", f"/account/{action}", body, headers)
                response = conn.getresponse()
                data = json.loads(response.read())
                assert response.status == expect, (action, response.status, data)
                assert response.getheader("Cache-Control") == "no-store"
                if cookie := response.getheader("Set-Cookie"):
                    assert all(flag in cookie for flag in ("HttpOnly", "SameSite=Strict", "Path=/account"))
                    jar["cookie"] = cookie.split(";", 1)[0]
                if "csrf" in data:
                    assert len(data["csrf"]) == 64
                    jar["csrf"] = data.pop("csrf")
                return data
            finally:
                conn.close()

        def latest_code(action):
            lines = (Path(temp) / "email-lokal.txt").read_text().splitlines()
            return [line.split("\t")[-1] for line in lines if line.startswith(action + "\t")][-1]

        guest, other = {}, {}
        auth = {"email": "pelamar@example.test", "password": "password example 1"}
        assert request("status", {}) == {"accountsEnabled": True, "cvEnabled": False}
        guest_session = request("session", guest)
        assert guest_session["user"] is None and guest_session["capabilities"] == {"accounts": True, "cv": False}
        assert request("session", other)["user"] is None
        request("register", guest, auth, expect=403, **{"X-TalentGage-CSRF": other["csrf"]})
        request("register", guest, auth, expect=403, Origin="https://outside.test")
        request("register", guest, {**auth, "email": "pelamar@example.com"}, expect=400)
        old_guest = guest.copy()
        assert not request("register", guest, auth)["user"]["verified"]
        assert old_guest["cookie"] != guest["cookie"]
        assert request("session", old_guest)["user"] is None
        request("profile", guest, {}, expect=403)
        request("cv", guest, {"text": "Contoh CV"}, expect=403)
        verify = {"email": auth["email"], "code": latest_code("verifikasi")}
        request("verify", other, verify, expect=403)
        assert request("verify", guest, verify)["user"]["verified"]
        request("verify", guest, verify, expect=403)
        assert request("session", other)["user"] is None
        profile = {"roles": ["Administrasi"], "regions": ["3273"], "skills": [],
                   "experience": "", "education": "", "salary": None}
        request("profile", guest, {**profile, "regions": ["9999"]}, expect=400)
        request("profile", guest, {**profile, "roles": {"wrong": "Administrasi"}}, expect=400)
        assert request("profile", guest, profile)["user"]["profile"] == profile
        request("saved", guest, {"jobId": "INVALID!"}, expect=400)
        request("saved", guest, {"jobId": ""}, expect=400)
        request("saved", other, {"jobId": "job-bandung-1"}, expect=403)
        assert request("saved", guest, {"jobId": "job-bandung-1"})["user"]["savedJobs"] == ["job-bandung-1"]
        assert request("session", guest)["user"]["savedJobs"] == ["job-bandung-1"]
        assert request("session", other)["user"] is None
        request("cv", guest, {"text": "Contoh CV"}, expect=503)
        request("forgot", other, {"email": auth["email"]})
        reset = {"email": auth["email"], "code": latest_code("reset"), "password": "new password example 2"}
        assert request("reset", other, reset)["user"] is None
        assert request("session", guest)["user"] is None
        request("login", guest, auth, expect=401)
        logged_in = request("login", guest, {**auth, "password": reset["password"]})
        assert logged_in["user"]["profile"] == profile
        assert logged_in["user"]["savedJobs"] == ["job-bandung-1"]
        assert request("saved", guest, {"jobId": "job-bandung-1"})["user"]["savedJobs"] == []
        assert request("logout", guest, {})["user"] is None
        assert request("session", guest)["user"] is None
        assert request("login", guest, {**auth, "password": reset["password"]})["user"]["savedJobs"] == []
        request("reset", other, reset, expect=400)
        request("delete", guest, {"password": reset["password"]})
        request("login", other, {**auth, "password": reset["password"]}, expect=401)
        assert auth["email"] not in (Path(temp) / "email-lokal.txt").read_text()
        assert (Path(temp) / "accounts.rds").stat().st_mode & 0o077 == 0
    finally:
        process.terminate()
        process.wait(timeout=10)

# Verify stale .running/pid dead-PID recovery and live-PID lock protection.
import os
with tempfile.TemporaryDirectory(prefix="talentgage-lock-") as lock_temp:
    os.chmod(lock_temp, 0o700)
    running = Path(lock_temp) / ".running"
    running.mkdir(mode=0o700)
    dead = subprocess.Popen(["python3", "-c", "pass"])
    dead.wait(timeout=5)
    (running / "pid").write_text(f"{dead.pid}\n")
    recover_code = '''args <- commandArgs(TRUE)
for (f in c("api.R", "account.R")) source(file.path(args[1], "R", f))
h <- tg_account(args[2], as.integer(args[3]))
cat("RECOVERED\\n")
'''
    res = subprocess.run(["Rscript", "-e", recover_code, str(ROOT), lock_temp, str(port)],
                         capture_output=True, text=True, check=True)
    assert "RECOVERED" in res.stdout
    running.mkdir(mode=0o700, exist_ok=True)
    (running / "pid").write_text(f"{os.getpid()}\n")
    res_live = subprocess.run(["Rscript", "-e", recover_code, str(ROOT), lock_temp, str(port)],
                              capture_output=True, text=True)
    assert res_live.returncode != 0

print("PASS: session/CSRF rotation, status, saved jobs, logout, verify, private profile, reset, delete, disabled CV, and stale PID lock recovery.")
