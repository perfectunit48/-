#!/usr/bin/env python3
"""
High-speed parallel Gemini JSON worker for Korean mock exam parts.
Uses only Python standard library (zero external dependencies) for Render compatibility.
"""
import json
import sys
import urllib.request
import urllib.error


def call_gemini(api_key: str, model: str, body_obj: dict, timeout_sec: int = 45) -> dict:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    data = json.dumps(body_obj).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            parsed = json.loads(raw)
            text = (
                parsed.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            return {"ok": bool(text), "text": text, "model": model, "error": "" if text else "empty"}
    except urllib.error.HTTPError as e:
        return {"ok": False, "text": "", "model": model, "error": f"HTTP {e.code}"}
    except Exception as e:
        return {"ok": False, "text": "", "model": model, "error": str(e)}


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except Exception as e:
        print(json.dumps({"ok": False, "error": f"Invalid stdin JSON: {e}"}))
        return
    api_key = payload.get("apiKey", "")
    models = payload.get("models") or ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"]
    body_obj = payload.get("bodyObj") or {}
    timeout_sec = int(payload.get("timeoutSec") or 45)
    errors = []
    for m in models:
        res = call_gemini(api_key, m, body_obj, timeout_sec)
        if res.get("ok"):
            print(json.dumps(res, ensure_ascii=False))
            return
        errors.append(f"{m}: {res.get('error')}")
    print(json.dumps({"ok": False, "text": "", "error": " / ".join(errors)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
