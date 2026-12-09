#!/usr/bin/env python3
"""Run: python3 tests/test_http.py. Stdlib only; temporary server always stopped."""
import base64
import http.client
import json
import math
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = dict(request_id="http-1", dataset_id="jabar-2025", indicator="pencari_kerja",
               sex="Total", scope="Semua", statistic="mean", denominator="n-1")
with tempfile.TemporaryDirectory(prefix="talentgage-http-") as temp:
    fixture = Path(temp)
    shutil.copytree(ROOT / "data" / "metadata", fixture / "data" / "metadata")
    shutil.copytree(ROOT / "data" / "processed", fixture / "data" / "processed")
    (fixture / "frontend" / "dist").mkdir(parents=True)
    (fixture / "frontend" / "dist" / "index.html").write_text("<!doctype html><title>fixture</title>")
    public_data = fixture / "frontend" / "dist" / "data"
    public_data.mkdir()
    for name in ("worker-map.json", "worker-map-employed.json", "portal-catalog.json"):
        (public_data / name).write_text('{"test":true}')
    (public_data / "private.json").write_text('{"test":false}')
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    code = '''args <- commandArgs(TRUE)
for (f in c("01_descriptive.R", "02_worked_steps.R", "presentation.R", "api.R")) source(file.path(args[1], "R", f))
s <- httpuv::startServer("127.0.0.1", as.integer(args[3]), tg_app(args[2], as.integer(args[3])))
cat("READY\\n"); flush(stdout())
while(TRUE) httpuv::service(100)
'''
    process = subprocess.Popen(["Rscript", "-e", code, str(ROOT), temp, str(port)],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        assert process.stdout.readline().strip() == "READY", process.stderr.read()
        origin = f"http://127.0.0.1:{port}"
        def request(method, path, body=None, headers=None):
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
            try:
                conn.request(method, path, body, headers or {})
                response = conn.getresponse()
                return response.status, dict(response.getheaders()), response.read()
            finally:
                conn.close()
        status, headers, body = request("GET", "/")
        assert status == 200 and b"fixture" in body
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        assert "HttpOnly" in headers["Set-Cookie"] and "SameSite=Strict" in headers["Set-Cookie"]
        for name in ("worker-map.json", "worker-map-employed.json", "portal-catalog.json"):
            status, asset_headers, asset = request("GET", f"/data/{name}")
            assert status == 200 and asset_headers["Content-Type"].startswith("application/json") and json.loads(asset)["test"]
            assert asset_headers.get("Cache-Control") == "no-store"
        status, status_headers, status_body = request("GET", "/account/status")
        assert status == 200 and status_headers.get("Cache-Control") == "no-store"
        assert json.loads(status_body) == {"accountsEnabled": False, "cvEnabled": False}
        assert request("GET", "/data/private.json")[0] == 404
        assert request("GET", "/api/meta")[0] == 401
        assert request("GET", "/api/health", headers={"Cookie": cookie})[0] == 200
        auth = {"Cookie": cookie, "Origin": origin, "Content-Type": "application/json",
                "X-TalentGage-Request": "1", "Sec-Fetch-Site": "same-origin"}
        status, headers, body = request("POST", "/api/analysis", json.dumps(PAYLOAD), auth)
        assert status == 200, body
        out = json.loads(body)
        assert out["request_id"] == "http-1" and len(out["steps"]) == 5
        assert out["audit"]["delta"] == 1946 and math.isclose(out["steps"][4]["value"], 335871 / 27, rel_tol=1e-14)
        assert isinstance(out["steps"][1]["table"]["rows"][0]["value"], str)
        assert base64.b64decode(out["chart"]["src"].split(",", 1)[1]).startswith(b"\x89PNG\r\n\x1a\n")
        assert "Access-Control-Allow-Origin" not in headers
        lh_origin = f"http://localhost:{port}"
        status, _, lh_body = request("GET", "/", headers={"Host": f"localhost:{port}", "Origin": lh_origin})
        assert status == 200 and b"fixture" in lh_body
        status, _, lh_api = request("POST", "/api/analysis", json.dumps(PAYLOAD),
                                    dict(auth, Host=f"localhost:{port}", Origin=lh_origin))
        assert status == 200 and json.loads(lh_api)["request_id"] == "http-1"
        cases = [
            ("POST", "/api/analysis", json.dumps(PAYLOAD), dict(auth, Origin="http://evil.test"), 403),
            ("POST", "/api/analysis", json.dumps(PAYLOAD), dict(auth, Host=f"localhost:{port}", Origin=origin), 403),
            ("POST", "/api/analysis", "{}", auth, 400),
            ("POST", "/api/analysis", "x" * 4097, auth, 413),
            ("GET", "/api/unknown", None, {"Cookie": cookie}, 404),
            ("GET", "/", None, {"Host": "evil.test"}, 403),
            ("GET", "/", None, {"Sec-Fetch-Site": "cross-site"}, 403),
            ("GET", "/../app.R", None, {}, 400),
            ("GET", "/%2e%2e/app.R", None, {}, 400),
            ("GET", "/?token=x", None, {}, 400),
        ]
        for method, path, body, headers, expected in cases:
            status, _, body = request(method, path, body, headers)
            assert status == expected, (method, path, status, body)
            assert json.loads(body)["message"]
        # Must reject declared oversize/chunked input before waiting for any body.
        for extra, expected in [("Content-Length: 999999", 413), ("Transfer-Encoding: chunked", 400)]:
            with socket.create_connection(("127.0.0.1", port), timeout=10) as conn:
                wire = (f"POST /api/analysis HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                        f"Cookie: {cookie}\r\nOrigin: {origin}\r\nContent-Type: application/json\r\n"
                        f"X-TalentGage-Request: 1\r\n{extra}\r\nConnection: close\r\n\r\n")
                conn.sendall(wire.encode("ascii"))
                response = http.client.HTTPResponse(conn)
                response.begin()
                assert response.status == expected
                assert json.loads(response.read())["message"]
        print("PASS: real HTTP bootstrap, auth, R analysis/PNG, JSON errors, traversal, early body limits.")
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
