#!/usr/bin/env python3
"""Verify external URLs and em-dash hygiene in data/portal/real_companies_jabar.json."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "portal" / "real_companies_jabar.json"
TIMEOUT_SECONDS = 12
MAX_WORKERS = 12
WAF_PASS_STATUSES = {403, 405, 429, 999}
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
}

_HOST_LOCKS: dict[str, threading.Lock] = {}
_HOST_LAST_REQ: dict[str, float] = {}
_LOCK_GUARD = threading.Lock()


def _throttle_host(url: str, min_interval: float = 0.2) -> None:
    host = urllib.parse.urlparse(url).netloc.lower()
    if "linkedin.com" not in host:
        return
    with _LOCK_GUARD:
        lock = _HOST_LOCKS.setdefault(host, threading.Lock())
    with lock:
        now = time.monotonic()
        last = _HOST_LAST_REQ.get(host, 0.0)
        wait = min_interval - (now - last)
        if wait > 0:
            time.sleep(wait)
        _HOST_LAST_REQ[host] = time.monotonic()


def collect_urls(data: dict) -> dict[str, list[str]]:
    urls: dict[str, list[str]] = {}
    for company in data.get("companies", []):
        cid = company.get("id", "<unknown>")
        for field in ("websiteUrl", "careerUrl"):
            val = company.get(field)
            if isinstance(val, str) and val.startswith(("http://", "https://")):
                urls.setdefault(val, []).append(f"company:{cid}.{field}")
        socials = company.get("socials") or {}
        if isinstance(socials, dict):
            for key, val in socials.items():
                if isinstance(val, str) and val.startswith(("http://", "https://")):
                    urls.setdefault(val, []).append(f"company:{cid}.socials.{key}")
        ats = company.get("ats") or {}
        if isinstance(ats, dict):
            target = ats.get("target")
            if isinstance(target, str) and target.startswith(("http://", "https://")):
                urls.setdefault(target, []).append(f"company:{cid}.ats.target")

    for job in data.get("jobs", []):
        jid = job.get("id", "<unknown>")
        val = job.get("applyUrl")
        if isinstance(val, str) and val.startswith(("http://", "https://")):
            urls.setdefault(val, []).append(f"job:{jid}.applyUrl")

    return urls


def _check_once(url: str, ctx: ssl.SSLContext) -> tuple[str, str, int | None, str]:
    _throttle_host(url)
    req = urllib.request.Request(url, headers=HEADERS, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS, context=ctx) as resp:
            status = int(resp.status)
            if 200 <= status < 400:
                return url, "PASS", status, f"HTTP {status}"
            if status in WAF_PASS_STATUSES:
                return url, "WAF_PASS", status, f"HTTP {status} (bot/WAF active)"
            return url, "FAIL", status, f"HTTP {status}"
    except urllib.error.HTTPError as exc:
        code = int(exc.code)
        if code in WAF_PASS_STATUSES:
            return url, "WAF_PASS", code, f"HTTP {code} (bot/WAF active)"
        return url, "FAIL", code, f"HTTP {code}"
    except urllib.error.URLError as exc:
        reason = exc.reason
        if isinstance(reason, socket.gaierror):
            return url, "FAIL", None, f"DNS_FAIL: {reason}"
        if isinstance(reason, ssl.SSLError):
            return url, "FAIL", None, f"SSL_FAIL: {reason}"
        if isinstance(reason, TimeoutError):
            return url, "FAIL", None, f"TIMEOUT: {reason}"
        return url, "FAIL", None, f"URL_ERROR: {reason}"
    except (ssl.SSLError, socket.timeout, TimeoutError, OSError) as exc:
        return url, "FAIL", None, f"{type(exc).__name__}: {exc}"


def check_url(url: str, ctx: ssl.SSLContext) -> tuple[str, str, int | None, str]:
    result = _check_once(url, ctx)
    if result[1] == "FAIL" and result[2] is None and not result[3].startswith("DNS_FAIL:"):
        time.sleep(1.0)
        result = _check_once(url, ctx)
    return result


def main() -> int:
    if not DATA_PATH.is_file():
        print(f"ERROR: Missing data file: {DATA_PATH}", file=sys.stderr)
        return 1

    raw_text = DATA_PATH.read_text(encoding="utf-8")
    em_dash_count = raw_text.count("\u2014")
    data = json.loads(raw_text)
    urls = collect_urls(data)

    ctx = ssl.create_default_context()
    passed: list[tuple[str, int | None, str]] = []
    waf_passed: list[tuple[str, int | None, str]] = []
    failed: list[tuple[str, int | None, str]] = []

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = [executor.submit(check_url, url, ctx) for url in urls]
        for future in as_completed(futures):
            url, verdict, status, detail = future.result()
            if verdict == "PASS":
                passed.append((url, status, detail))
            elif verdict == "WAF_PASS":
                waf_passed.append((url, status, detail))
            else:
                failed.append((url, status, detail))

    print(f"Checked {len(urls)} unique URLs in {DATA_PATH}")
    print(f"  PASS (2xx/3xx): {len(passed)}")
    print(f"  WAF_PASS (403/405/429/999): {len(waf_passed)}")
    print(f"  FAIL (dead/broken): {len(failed)}")
    print(f"  Em-dash count (U+2014): {em_dash_count}")

    if waf_passed:
        print("\nWAF/Bot-protected live URLs:")
        for url, _, detail in sorted(waf_passed):
            print(f"  [{detail}] {url}")

    if failed:
        print("\nFailed/dead URLs:")
        for url, _, detail in sorted(failed):
            refs = ", ".join(urls[url])
            print(f"  [{detail}] {url} <- {refs}")

    if em_dash_count > 0:
        print(f"\nERROR: Found {em_dash_count} em-dash character(s) in {DATA_PATH}")

    return 0 if (len(failed) == 0 and em_dash_count == 0) else 1


if __name__ == "__main__":
    raise SystemExit(main())
