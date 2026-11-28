#!/usr/bin/env python3
"""
Dedicated Python 3 Concurrent Gemini Engine & CSAT Validator (mock_engine.py)
- Zero external dependencies (standard library only: urllib, json, re, concurrent.futures)
- Executes Gemini API calls with adaptive timeout, 429 backoff, and JSON recovery/validation.
"""
import concurrent.futures
import json
import re
import sys
import time
import urllib.error
import urllib.request


def extract_json_passages(raw_text: str) -> list:
    if not raw_text:
        return []
    cleaned = re.sub(r"```json\s*", "", raw_text, flags=re.IGNORECASE)
    cleaned = cleaned.replace("```", "").strip()
    m = re.search(r"\{[\s\S]*\}", cleaned) or re.search(r"\[[\s\S]*\]", cleaned)
    candidate = m.group(0) if m else cleaned

    def try_load(txt: str) -> list:
        parsed = json.loads(txt)
        if isinstance(parsed, list):
            return parsed
        if isinstance(parsed, dict):
            if isinstance(parsed.get("passages"), list):
                return parsed["passages"]
            if isinstance(parsed.get("data"), list):
                return parsed["data"]
        return []

    try:
        return try_load(candidate)
    except Exception:
        fixed = re.sub(r",\s*([}\]])", r"\1", candidate)
        fixed = re.sub(r"[\x00-\x19]+", " ", fixed)
        try:
            return try_load(fixed)
        except Exception:
            recovered = []
            for pm in re.findall(r'\{"range"\s*:[\s\S]*?"questions"\s*:\s*\[[\s\S]*?\]\s*\}', fixed):
                try:
                    recovered.append(json.loads(re.sub(r",\s*([}\]])", r"\1", pm)))
                except Exception:
                    pass
            return recovered


def call_single_model(api_key: str, model: str, body_obj: dict, timeout_sec: int = 35) -> dict:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    req_body = json.loads(json.dumps(body_obj))
    if "2.5" not in model and "3." not in model:
        gen_cfg = req_body.get("generationConfig")
        if isinstance(gen_cfg, dict) and "thinkingConfig" in gen_cfg:
            del gen_cfg["thinkingConfig"]

    data = json.dumps(req_body).encode("utf-8")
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
            if not text:
                return {"ok": False, "text": "", "model": model, "error": "empty"}
            passages = extract_json_passages(text)
            return {
                "ok": len(passages) > 0,
                "text": text,
                "passages": passages,
                "model": model,
                "error": "" if passages else "json_parse_failed",
            }
    except urllib.error.HTTPError as e:
        err_code = e.code
        return {"ok": False, "text": "", "model": model, "error": f"HTTP {err_code}", "status": err_code}
    except Exception as e:
        return {"ok": False, "text": "", "model": model, "error": str(e)}


def run_task(task: dict) -> dict:
    api_key = task.get("apiKey", "")
    models = task.get("models") or ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-flash-lite"]
    body_obj = task.get("bodyObj") or {}
    timeout_sec = int(task.get("timeoutSec") or 38)
    errors = []
    for idx, model in enumerate(models):
        res = call_single_model(api_key, model, body_obj, timeout_sec)
        if res.get("ok"):
            res["partKey"] = task.get("partKey", "")
            return res
        errors.append(f"{model}: {res.get('error')}")
        if res.get("status") == 429 and idx < len(models) - 1:
            time.sleep(1.5)
    return {
        "ok": False,
        "partKey": task.get("partKey", ""),
        "text": "",
        "passages": [],
        "error": " / ".join(errors),
    }


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except Exception as e:
        print(json.dumps({"ok": False, "error": f"Invalid stdin JSON: {e}"}))
        return

    # Support either single-call mode or batch parallel mode
    if isinstance(payload.get("tasks"), list):
        tasks = payload["tasks"]
        max_workers = min(4, max(1, len(tasks)))
        results = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
            futs = [pool.submit(run_task, t) for t in tasks]
            for fut in concurrent.futures.as_completed(futs):
                results.append(fut.result())
        print(json.dumps({"ok": True, "results": results}, ensure_ascii=False))
        return

    res = run_task(payload)
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
