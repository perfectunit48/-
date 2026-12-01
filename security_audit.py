#!/usr/bin/env python3
"""
Dedicated Python 3 Security Guard & Static Auditor (security_audit.py)
- Zero external dependencies (standard library only)
- 1) Payload & URL threat scanner (XSS, SQLi, Prototype Pollution, Path Traversal, SSRF)
- 2) Static security audit for server.js (checks auth guards, scrypt, CORS, SSRF, x-powered-by)
"""
import ipaddress
import json
import os
import re
import sys
import urllib.parse

DANGEROUS_KEYS = {"__proto__", "constructor", "prototype"}

XSS_PATTERNS = [
    re.compile(r"<\s*script\b", re.IGNORECASE),
    re.compile(r"javascript\s*:", re.IGNORECASE),
    re.compile(r"\bon(?:error|load|click|mouseover|focus)\s*=", re.IGNORECASE),
]

SQLI_PATTERNS = [
    re.compile(r"(?:\bunion\b\s+\bselect\b|\bdrop\b\s+\btable\b|;\s*delete\s+from\b)", re.IGNORECASE),
]


def has_prototype_pollution(obj, depth: int = 0) -> bool:
    if depth > 12:
        return False
    if isinstance(obj, dict):
        for k, v in obj.items():
            if str(k) in DANGEROUS_KEYS:
                return True
            if has_prototype_pollution(v, depth + 1):
                return True
    elif isinstance(obj, list):
        for item in obj:
            if has_prototype_pollution(item, depth + 1):
                return True
    return False


def is_safe_public_url(raw_url: str) -> dict:
    try:
        parsed = urllib.parse.urlparse(str(raw_url or "").strip())
        if parsed.scheme not in ("http", "https"):
            return {"safe": False, "reason": "invalid_scheme"}
        host = (parsed.hostname or "").lower()
        if not host or host in ("localhost", "0.0.0.0", "::1") or host.endswith(".local"):
            return {"safe": False, "reason": "local_host_blocked"}
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return {"safe": False, "reason": "private_ip_blocked"}
        except ValueError:
            pass
        return {"safe": True, "reason": ""}
    except Exception as e:
        return {"safe": False, "reason": str(e)}


def scan_payload(payload: dict) -> dict:
    findings = []
    if has_prototype_pollution(payload):
        findings.append("prototype_pollution_key")
    serialized = json.dumps(payload, ensure_ascii=False)
    for pat in XSS_PATTERNS:
        if pat.search(serialized):
            findings.append("xss_pattern")
            break
    for pat in SQLI_PATTERNS:
        if pat.search(serialized):
            findings.append("sqli_pattern")
            break
    if "../" in serialized or "..\\" in serialized:
        findings.append("path_traversal")
    return {"safe": len(findings) == 0, "findings": findings}


def audit_server_js(server_path: str) -> dict:
    if not os.path.exists(server_path):
        return {"ok": False, "error": "server.js not found"}
    with open(server_path, "r", encoding="utf-8") as f:
        code = f.read()

    checks = {
        "x_powered_by_disabled": "app.disable('x-powered-by')" in code,
        "hmac_session_tokens": "signSessionToken" in code and "timingSafeEqual" in code,
        "httponly_cookie": "HttpOnly" in code and "SameSite=Lax" in code,
        "state_idor_guard": "requireOwnerOrAdmin" in code,
        "admin_auth_guard": "requireAdmin" in code,
        "scrypt_password_hash": "hashPasswordScrypt" in code,
        "ssrf_pdf_guard": "isSafePublicPdfUrl" in code,
        "ssrf_dns_redirect_guard": "lookup: safePublicLookup" in code and "isPrivateOrReservedIp" in code,
        "empty_password_blocked": "if (!s || !inp) return false" in code,
        "pdf_proxy_auth_and_limits": bool(re.search(r"app\.get\('/api/pdf-proxy'[\s\S]{0,400}?requireAuth\(req, res\)", code))
            and "pdfproxy::" in code and "looksLikePdf(" in code and "PDF_PROXY_MAX_BYTES" in code,
        "claude_review_admin_guard": bool(re.search(r"app\.post\('/api/korean-mock-generate/claude-review'[\s\S]{0,200}?requireAdmin\(req, res\)", code)),
        "rate_limiter": "checkRateLimit" in code,
        "cors_allowlist": "student-manager-0rsy" in code,
    }
    passed = sum(1 for v in checks.values() if v)
    total = len(checks)
    return {
        "ok": passed == total,
        "score": f"{passed}/{total}",
        "checks": checks,
    }


def main():
    args = sys.argv[1:]
    if "--audit-server" in args:
        srv_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "server.js")
        print(json.dumps(audit_server_js(srv_path), ensure_ascii=False))
        return

    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)}))
        return

    mode = payload.get("mode", "scan")
    if mode == "url":
        print(json.dumps(is_safe_public_url(payload.get("url", "")), ensure_ascii=False))
    else:
        print(json.dumps(scan_payload(payload), ensure_ascii=False))


if __name__ == "__main__":
    main()
