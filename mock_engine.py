#!/usr/bin/env python3
"""
Dedicated Python 3 Concurrent Gemini Engine & CSAT Validator (mock_engine.py)
- Zero external dependencies (standard library only: urllib, json, re, concurrent.futures)
- Executes Gemini API calls with adaptive timeout, 429 backoff, and JSON recovery/validation.
"""
import concurrent.futures
import os
import random
import shutil
import subprocess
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




EXTREME_DISTRACTORS = ("무조건", "완전히", "오직", "전혀", "절대로")




def run_c_fast_qa(text: str) -> dict:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    bin_path = os.path.join(base_dir, "fast_qa")
    c_path = os.path.join(base_dir, "fast_qa.c")
    if not os.path.exists(bin_path) and os.path.exists(c_path) and shutil.which("gcc"):
        try:
            subprocess.run(["gcc", "-O3", c_path, "-o", bin_path], timeout=5, check=False)
        except Exception:
            pass
    if os.path.exists(bin_path) and os.access(bin_path, os.X_OK):
        try:
            r = subprocess.run([bin_path], input=text.encode("utf-8"), capture_output=True, timeout=2)
            if r.returncode == 0 and r.stdout:
                return json.loads(r.stdout.decode("utf-8", errors="replace").strip())
        except Exception:
            pass
    return {"ok": True, "fallback": "python", "bytes": len(text.encode("utf-8"))}


def _range_start(rng: str) -> int:
    m = re.search(r"\d+", str(rng))
    return int(m.group(0)) if m else 99


def _shuffle_choices(passages: list) -> None:
    circ = ["①", "②", "③", "④", "⑤"]
    for p in passages:
        for q in p.get("questions") or []:
            choices = q.get("choices") or []
            ans = str(q.get("answer") or "").strip()
            if len(choices) == 5 and ans in circ and "바꿔 쓰기" not in str(q.get("stem") or ""):
                old_idx = circ.index(ans)
                stripped = [re.sub(r"^\s*[①②③④⑤]\s*", "", str(c)).strip() for c in choices]
                perm = list(range(5))
                random.shuffle(perm)
                q["choices"] = [f"{circ[i]} {stripped[perm[i]]}" for i in range(5)]
                q["answer"] = circ[perm.index(old_idx)]


def load_from_local_bank(part_key: str, elective: str, avoid_tags=None, force_ids=None) -> dict:
    """로컬 출제 뱅크에서 한 파트를 조립한다.

    뱅크(_format 2)는 세트(range)마다 여러 변형을 가지며, 각 변형에는 소재 태그가 있다.
    세트마다 (1) 같은 회차의 다른 세트와 태그가 겹치지 않고 (2) 최근 회차에 쓰지 않은 변형을 우선 고른다.
    force_ids가 주어지면(서버가 회차 전체 조합을 미리 정해 둔 경우) 해당 id의 변형을 그대로 쓴다.
    반환: {"passages": [...], "tags": [이번에 쓴 태그], "ids": [고른 변형 id]}
    """
    forced = set(str(x) for x in (force_ids or []))
    base_dir = os.path.dirname(os.path.abspath(__file__))
    key = f"{part_key}_{elective}" if part_key == "p5_elec" else part_key
    try:
        with open(os.path.join(base_dir, "kice_local_bank.json"), "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        return {"passages": [], "tags": [], "ids": []}
    sets = (data.get("_sets") or {}).get(key) if isinstance(data, dict) else None
    if not isinstance(sets, dict) or not sets:
        return {"passages": [], "tags": [], "ids": []}

    hist_path = os.path.join(base_dir, "kice_bank_history.json")
    try:
        with open(hist_path, "r", encoding="utf-8") as hf:
            hist = json.load(hf) or {}
        if not isinstance(hist, dict):
            hist = {}
    except Exception:
        hist = {}

    used = set(str(t) for t in (avoid_tags or []))
    chosen, ids, new_tags = [], [], set()
    for rng in sorted(sets.keys(), key=_range_start):
        cands = [c for c in sets[rng] if isinstance(c, dict)]
        if not cands:
            continue
        recent = hist.get(f"{key}{rng}") or []
        if not isinstance(recent, list):
            recent = []

        def penalty(c):
            tags = set(str(t) for t in (c.get("tags") or []))
            score = 10 * len(tags & used)          # 같은 회차 다른 세트와 소재 겹침
            if recent and c.get("id") == recent[-1]:
                score += 4                          # 직전 회차에 쓴 변형
            elif c.get("id") in recent:
                score += 2                          # 최근 3회 안에 쓴 변형
            return score + random.random()

        forced_pick = [c for c in cands if str(c.get("id")) in forced]
        pick = forced_pick[0] if forced_pick else min(cands, key=penalty)
        tags = [str(t) for t in (pick.get("tags") or [])]
        used.update(tags)
        new_tags.update(tags)
        ids.append(pick.get("id"))
        recent = [x for x in recent if x != pick.get("id")] + [pick.get("id")]
        hist[f"{key}{rng}"] = recent[-3:]
        p = json.loads(json.dumps(pick, ensure_ascii=False))
        p.pop("id", None)
        p.pop("tags", None)
        chosen.append(p)

    try:
        with open(hist_path, "w", encoding="utf-8") as hf:
            json.dump(hist, hf, ensure_ascii=False)
    except Exception:
        pass
    _shuffle_choices(chosen)
    return {"passages": chosen, "tags": sorted(new_tags), "ids": ids}


KICE_3PT_TARGETS = {6, 8, 12, 17, 21, 25, 30, 34, 39, 44}
CIRC = ["①", "②", "③", "④", "⑤"]
NON_KICE_STEM_PATTERNS = (
    (re.compile(r"가장\s*적절하지\s*않은"), "'가장 적절하지 않은' → '적절하지 않은'"),
    (re.compile(r"(?<![윗])위\s?글(?=[을의에은과로를\s])"), "'위 글' → '윗글'"),
    (re.compile(r"알맞(?:은|지)"), "'알맞은' → '적절한'"),
)
ATTR_LINE_RE = re.compile(r"^\s*[―\-–—]\s*.*「.*」")


def _is_fixed_order(q: dict) -> bool:
    stem = str(q.get("stem") or "")
    if "바꿔 쓰기" in stem or re.search(r"바꿔\s*쓰기", stem):
        return True
    ch = [re.sub(r"^\s*[①②③④⑤]\s*", "", str(c)).strip() for c in (q.get("choices") or [])]
    if len(ch) != 5:
        return True
    for seq in (("ⓐ", "ⓑ", "ⓒ", "ⓓ", "ⓔ"), ("㉠", "㉡", "㉢", "㉣", "㉤")):
        if all(c.startswith(seq[i]) for i, c in enumerate(ch)):
            return True
    return all(re.match(r"^[ㄱ-ㅁ](?:\s*,\s*[ㄱ-ㅁ])*$", c) for c in ch)


def audit_kice_conformity(passages: list) -> dict:
    """실제 평가원 기출 대비 형식 정합성: 발문 표현, 부정 발문 비율, 정답 분포·연속, 3점 배치, 세트별 <보기> 수."""
    warnings = []
    qs = []
    for p in passages or []:
        for q in p.get("questions") or []:
            try:
                qs.append((int(q.get("no") or 0), q))
            except (TypeError, ValueError):
                continue
    qs.sort(key=lambda x: x[0])
    if not qs:
        return {"score": 0, "warnings": ["문항 없음"], "negativeRatio": 0, "maxStreak": 0}

    for no, q in qs:
        stem = str(q.get("stem") or "")
        for pat, msg in NON_KICE_STEM_PATTERNS:
            if pat.search(stem):
                warnings.append(f"{no}번 발문: 비기출 표현({msg})")
        if no <= 34 and re.search(r"옳(?:은|지)", stem):
            warnings.append(f"{no}번 발문: 공통과목에 '옳은' 대신 '적절한' 사용")
        if not re.search(r"\?\s*$", stem.replace("[3점]", "").strip()):
            warnings.append(f"{no}번 발문: 물음표(?)로 끝나지 않음")

    neg = sum(1 for _, q in qs if re.search(r"적절하지\s*않은|일치하지\s*않는|않은\s*것은", str(q.get("stem") or "")))
    neg_ratio = round(neg / len(qs) * 100, 1)
    if len(qs) >= 20 and not (30.0 <= neg_ratio <= 65.0):
        warnings.append(f"부정 발문 비율 {neg_ratio}% (기출 40~55% 권장)")

    answers = [str(q.get("answer") or "").strip() for _, q in qs]
    max_streak = streak = 0
    prev = None
    for a in answers:
        streak = streak + 1 if a == prev and a in CIRC else 1
        prev = a
        max_streak = max(max_streak, streak)
    if max_streak >= 3:
        warnings.append(f"같은 정답 번호 {max_streak}연속 (기출은 3연속 거의 없음)")
    if len(qs) == 45:
        dist = {c: answers.count(c) for c in CIRC}
        lo, hi = min(dist.values()), max(dist.values())
        if lo < 7 or hi > 11:
            warnings.append(f"정답 분포 불균형 {dist} (번호별 7~11개 권장)")
        three = sorted(no for no, q in qs if int(q.get("points") or 2) == 3)
        if len(three) != 10:
            warnings.append(f"3점 문항 {len(three)}개 (기출 10개)")
        off = [n for n in three if n not in KICE_3PT_TARGETS]
        if off:
            warnings.append(f"3점 위치가 <보기> 적용·감상 문항과 다름: {off}")

    for (s, e, need) in ((1, 3, 1), (4, 9, 2), (10, 13, 1), (14, 17, 1), (18, 21, 1), (27, 30, 1), (31, 34, 1)):
        cnt = sum(1 for no, q in qs if s <= no <= e and str(q.get("box") or "").strip())
        if any(s <= no <= e for no, _ in qs) and cnt < need:
            warnings.append(f"[{s}~{e}] <보기> 문항 {cnt}개 (기출 {need}개 이상)")

    for no, q in qs:
        ch = [re.sub(r"^\s*[①②③④⑤]\s*", "", str(c)) for c in (q.get("choices") or [])]
        if len(ch) == 5 and not _is_fixed_order(q):
            lens = [len(c) for c in ch]
            if min(lens) > 0 and max(lens) / max(1, min(lens)) > 2.6 and max(lens) > 30:
                warnings.append(f"{no}번: 선지 길이 편차 과다({min(lens)}~{max(lens)}자)")

    score = max(0, 100 - len(warnings) * 3)
    return {"score": score, "warnings": warnings[:25], "negativeRatio": neg_ratio, "maxStreak": max_streak}


def audit_korean_mock_quality(passages: list) -> dict:
    warnings = []
    present_nos = set()
    ans_dist = {"①": 0, "②": 0, "③": 0, "④": 0, "⑤": 0}
    for p in passages or []:
        body = str(p.get("body") or "")
        rng = str(p.get("range") or "")
        attr_lines = [ln for ln in body.split("\n") if ATTR_LINE_RE.match(ln)]
        if any(bad in body for bad in ("창작 재구성", "계열 재구성", "계열 창작", "계열,")) or any(
            re.search(r"계열|창작|재구성", ln.split("「")[0]) for ln in attr_lines
        ):
            warnings.append(f"{rng}: 문학 출처에 '계열/창작 재구성' 표기 금지")
        if ("18~21" in rng or "27~30" in rng) and len(body) < 1850:
            warnings.append(f"{rng}: 소설 분량 미달({len(body)}자 < 1,850자)")
        if ("10~13" in rng or "14~17" in rng) and len(body) < 1700:
            warnings.append(f"{rng}: 독서 분량 미달({len(body)}자 < 1,700자)")
        if "31~34" in rng and body.count("\n") < 25:
            warnings.append(f"{rng}: 현대시 28행+ 장시 또는 3지문 복합 기준 미달")
        if any(0xE000 <= ord(ch) <= 0xF8FF for ch in body):
            warnings.append(f"{rng}: 깨짐 위험 PUA 옛한글 문자 포함")
        if ("18~21" in rng or "27~30" in rng):
            body_lines = [ln.strip() for ln in body.split("\n") if ln.strip()]
            for li, bl in enumerate(body_lines[:-1]):
                if re.match(r"^[―\-–—]\s*.*「.*」", bl):
                    warnings.append(f"{rng}: 지문 중간에 출처({bl}) 삽입됨")
        qs = p.get("questions") or []
        for q in qs:
            no = int(q.get("no") or 0)
            if 1 <= no <= 45:
                present_nos.add(no)
            stem = str(q.get("stem") or "")
            box = str(q.get("box") or "")
            choices = q.get("choices") or []
            ans = str(q.get("answer") or "").strip()
            if ans in ans_dist:
                ans_dist[ans] += 1
            for mk in ("㉠", "㉡", "㉢", "㉣", "㉤"):
                if mk in stem and mk not in body and mk not in box:
                    warnings.append(f"{no}번: 지문/보기에 {mk} 누락")
            for idx, ch in enumerate(choices):
                ch_s = str(ch or "")
                for ex in EXTREME_DISTRACTORS:
                    if ex in ch_s and ans != ["①", "②", "③", "④", "⑤"][idx]:
                        warnings.append(f"{no}번 선지{idx+1}: 극단어('{ex}') 포함")
            if len(choices) == 5 and ans in ("①", "②", "③", "④", "⑤"):
                a_idx = ["①", "②", "③", "④", "⑤"].index(ans)
                lens = [len(str(c)) for c in choices]
                avg_other = (sum(lens) - lens[a_idx]) / 4.0
                if avg_other > 10 and lens[a_idx] > avg_other * 1.85:
                    warnings.append(f"{no}번: 정답 선지가 오답 대비 과도하게 김")
    missing = [n for n in range(1, 46) if n not in present_nos]
    if missing:
        warnings.append(f"누락 문항: {missing}")
    score = max(0, 100 - len(warnings) * 4 - len(missing) * 3)
    kice = audit_kice_conformity(passages)
    c_metrics = run_c_fast_qa(json.dumps(passages, ensure_ascii=False))
    return {
        "ok": True,
        "score": score,
        "kiceConformity": kice,
        "cMetrics": c_metrics,
        "totalQuestions": len(present_nos),
        "missing": missing,
        "answerDistribution": ans_dist,
        "warnings": warnings[:20],
    }


def analyze_student_weaknesses(scores: list) -> dict:
    lit_hit = lit_tot = read_hit = read_tot = sel_hit = sel_tot = 0
    for s in scores or []:
        lit_hit += int(s.get("litHit") or 0)
        lit_tot += int(s.get("litTot") or 0)
        read_hit += int(s.get("readHit") or 0)
        read_tot += int(s.get("readTot") or 0)
        sel_hit += int(s.get("selHit") or 0)
        sel_tot += int(s.get("selTot") or 0)
    rates = {}
    if read_tot > 0:
        rates["독서"] = round(read_hit / read_tot * 100, 1)
    if lit_tot > 0:
        rates["문학"] = round(lit_hit / lit_tot * 100, 1)
    if sel_tot > 0:
        rates["선택과목"] = round(sel_hit / sel_tot * 100, 1)
    weakest = min(rates, key=rates.get) if rates else ""
    focus_prompt = f"{weakest} 영역 정답률({rates[weakest]}%)이 가장 낮으므로 해당 영역 고난도 추론·선지 함정을 강화해 출제" if weakest else ""
    return {"ok": True, "rates": rates, "weakest": weakest, "focusPrompt": focus_prompt}

def main():
    # Windows 기본 인코딩(cp949)에서도 한글 입출력이 깨지지 않도록 UTF-8로 고정
    for stream in (sys.stdin, sys.stdout):
        try:
            stream.reconfigure(encoding="utf-8")
        except Exception:
            pass
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except Exception as e:
        print(json.dumps({"ok": False, "error": f"Invalid stdin JSON: {e}"}))
        return

    mode = payload.get("mode", "")
    if mode == "local_bank":
        res_bank = load_from_local_bank(payload.get("partKey", ""), payload.get("elective", "화법과 작문"), payload.get("avoidTags") or [], payload.get("forceIds") or [])
        print(json.dumps({"ok": len(res_bank["passages"]) > 0, **res_bank}, ensure_ascii=False))
        return
    if mode == "audit":
        print(json.dumps(audit_korean_mock_quality(payload.get("passages") or []), ensure_ascii=False))
        return
    if mode == "weakness":
        print(json.dumps(analyze_student_weaknesses(payload.get("scores") or []), ensure_ascii=False))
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
