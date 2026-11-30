#!/usr/bin/env python3
"""
과외생 관리 · 대입 인문논술 SEO 종합 진단 & 검색엔진 알림 도구 (Python)
사용법: python3 seo_check_and_ping.py
"""
import json
import time
import urllib.request
import urllib.error
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

BASE_URL = "https://student-manager-0rsy.onrender.com"

class SeoHtmlParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.in_h1 = False
        self.in_h2 = False
        self.in_ld = False
        self.title = ""
        self.h1_list = []
        self.h2_list = []
        self.meta_desc = ""
        self.canonical = ""
        self.ld_blocks = []
        self._buf = ""

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "title":
            self.in_title = True
        elif tag == "h1":
            self.in_h1 = True
            self._buf = ""
        elif tag == "h2":
            self.in_h2 = True
            self._buf = ""
        elif tag == "meta" and d.get("name", "").lower() == "description":
            self.meta_desc = d.get("content", "")
        elif tag == "link" and "canonical" in d.get("rel", "").lower():
            self.canonical = d.get("href", "")
        elif tag == "script" and d.get("type", "").lower() == "application/ld+json":
            self.in_ld = True
            self._buf = ""

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag == "h1":
            self.in_h1 = False
            if self._buf.strip():
                self.h1_list.append(self._buf.strip())
        elif tag == "h2":
            self.in_h2 = False
            if self._buf.strip():
                self.h2_list.append(self._buf.strip())
        elif tag == "script" and self.in_ld:
            self.in_ld = False
            if self._buf.strip():
                self.ld_blocks.append(self._buf.strip())

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif self.in_h1 or self.in_h2 or self.in_ld:
            self._buf += data

def fetch(path):
    t0 = time.time()
    req = urllib.request.Request(
        BASE_URL + path,
        headers={"User-Agent": "Mozilla/5.0 SEO-Auditor/2.0", "Accept-Encoding": "gzip"}
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        raw = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            import gzip
            raw = gzip.decompress(raw)
        ms = int((time.time() - t0) * 1000)
        return r.status, dict(r.headers), raw.decode("utf-8", errors="ignore"), ms

def main():
    score = 0
    print("=== 1. 메인 페이지 SEO & 속도 진단 ===")
    try:
        st, hdrs, html, ms = fetch("/")
        print(f"[HTTP {st}] 응답 시간: {ms}ms | 압축: {hdrs.get('Content-Encoding', 'none')}")
        if st == 200: score += 20
        if ms < 1500: score += 10
        p = SeoHtmlParser()
        p.feed(html)
        print(f"  - Title ({len(p.title.strip())}자): {p.title.strip()}")
        if 10 <= len(p.title.strip()) <= 65: score += 15
        print(f"  - Meta Description ({len(p.meta_desc)}자)")
        if 50 <= len(p.meta_desc) <= 170: score += 15
        print(f"  - H1 개수: {len(p.h1_list)}, H2 개수: {len(p.h2_list)}")
        if len(p.h1_list) >= 1 and len(p.h2_list) >= 2: score += 10
        print(f"  - Canonical: {p.canonical or '없음'}")
        if p.canonical: score += 10
        ld_ok = False
        for blk in p.ld_blocks:
            json.loads(blk)
            ld_ok = True
        print(f"  - JSON-LD 구조화 데이터: {'정상' if ld_ok else '없음'}")
        if ld_ok: score += 10
    except Exception as e:
        print(f"[FAIL] 메인 페이지 점검 실패: {e}")

    print("\n=== 2. 크롤러 필수 파일 점검 ===")
    for ep in ["/robots.txt", "/sitemap.xml", "/llms.txt", "/ads.txt"]:
        try:
            st, _, body, ms = fetch(ep)
            extra = ""
            if ep == "/sitemap.xml":
                root = ET.fromstring(body)
                extra = f" (URL {len(root)}개)"
                score += 10
            print(f"  [OK] {ep} -> HTTP {st} ({ms}ms){extra}")
        except Exception as e:
            print(f"  [FAIL] {ep} -> {e}")

    print(f"\n>>> 종합 기술적 SEO 점수: {min(100, score)} / 100점")

if __name__ == "__main__":
    main()
