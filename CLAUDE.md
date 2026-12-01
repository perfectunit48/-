# 과외 학생 관리 (Student Manager) - 프로젝트 지침 (현재 기준: v175)

## 1. 아키텍처 및 파일 구조
- **배포/DB**: Render (`https://student-manager-0rsy.onrender.com`), Supabase (`tutor_accounts` 테이블)
- **루트(`/`)**:
  - `server.js`: Express 백엔드, 인증/보안, AI 하이브리드 라우팅, 기출 PDF 프록시, 대역폭 캐시
  - `mock_orchestrator.js`: 적응형 큐 및 Python 워커 연동
  - `mock_engine.py`: Python3 표준 라이브러리 기반 병렬 출제·품질 검수(`audit`)·로컬 뱅크(`local_bank`)·약점 분석(`weakness`)
  - `security_audit.py`: Python3 보안 자가 진단(`--audit-server`) 및 XSS/SQLi/SSRF/프로토타입 오염 스캐너
  - `fast_qa.c`: C99 네이티브 초고속 텍스트·보안 스캐너 (`gcc` 있으면 자동 컴파일, 없으면 Python 우회)
  - `kice_local_bank.json`: 전 영역 45문항 평가원형 로컬 출제 뱅크 (외부 API 전멸 시 자동 대체)
  - `package.json`: `express`, `cors`만 사용 (추가 외부 npm/pip 패키지 없이 표준 라이브러리 유지)
- **`public/`**:
  - `public/index.html`: 단일 파일 프론트엔드 (성적/진도/과제/출결/문자/기출 PDF 뷰어/모의고사 PDF 조판/논술 스튜디오)
  - `public/sw.js`: Service Worker (앱 캐시 + 영구 PDF 캐시 `sm-pdf-cache-v1`)

## 2. 보안 절대 규칙 (절대 후퇴 금지)
- `HMAC-SHA256` 무상태 세션 토큰(`HttpOnly; SameSite=Lax; Secure` 쿠키 + `Authorization: Bearer`) 사용.
- `/api/state/:userId`는 `requireOwnerOrAdmin` 필수 (`__sys_*` 접근 차단, 비인증 `401`, 타 계정 `403`).
- 관리자/제작 API(`/api/admin/*`, `/api/notices` 쓰기, `/api/essay-studio-chat`, `/api/korean-mock-generate/*`)는 요청의 `userId`가 아닌 검증된 토큰의 `uid === 'jace48'`(`requireAdmin`)만 허용.
- 비밀번호는 `scrypt` 솔트 해시만 저장, `localStorage`에 평문 비밀번호 저장 금지.
- `/api/pdf-proxy`는 `isSafePublicPdfUrl`로 사설 IP·메타데이터 SSRF 차단 + 리다이렉트마다 재검사 + `safePublicLookup`(DNS 해석 IP 검사), `requireAuth` 로그인 필수 + 계정당 10분 120건 + 40MB 상한 + `%PDF` 매직 바이트 확인, 캐시는 `private`.
- 비밀번호가 빈 계정은 로그인 차단(`verifyPasswordSafe` 빈 값 `false`).
- `app.disable('x-powered-by')` 및 프로토타입 오염(`__proto__`, `constructor`, `prototype`) 차단 미들웨어 유지.

## 3. AI 모의고사 하이브리드 & 대역폭 규칙
- **6중 출제/우회 체인**: Gemini(5파트 분산 샤딩 + 45초 글로벌 쿨다운 후 자동 복귀) → OpenRouter(라이브 무료 모델 자동 탐색 + 429 2회 시 15초 쿨다운) → GitHub Models(`openai/` 전용 `response_format`) → 선택과목 2분할(`35~39` + `40~45`) → `kice_local_bank.json` + Python/C 셔플.
- **KICE 조판·출제 V4.1**:
  - 매 회차 단골 소재 재탕 금지, `'○○ 계열'`, `'창작'`, `'재구성'` 표기 금지, 실존 작품 원문만 사용.
  - 소설(`[18~21]`, `[27~30]`) 및 수필(`[22~26] (다)`) 출처(`- 작가명, 「작품명」`)는 지문 맨 마지막 줄에만 1회 표기.
  - PUA 옛한글(`U+E000~U+F8FF`) 금지, `㉠~㉤`·`ⓐ~ⓔ`·`①~⑤` 보존, `<보기>` 마크다운 표는 HTML `<table>` 변환, 과학·기술 3점 문항 SVG(`position: relative`) 포함.
  - 문항 블록 `break-inside: avoid` + `margin-bottom: 24px`, 1~45번 오름차순 정렬, 하단 출처 URL(`https://student-manager-0rsy.onrender.com`) 유지.
  - 세트별 기출 청사진(`KICE_SET_BLUEPRINTS`)·발문 표준화(`kiceNormalizeStem`)·정답 분포 균형(`kiceRebalanceAnswers`, 순서형 선지 고정)·3점 위치 `6·8·12·17·21·25·30·34·39·44` 유지.
- **Claude 검토위원**: finalize 후 `/api/korean-mock-generate/claude-review` 작업(관리자 전용, `ANTHROPIC_API_KEY` 있을 때만)이 세트별로 정답 직접 풀이·독서 지문 사실성·문학 원문 진위·난이도를 검토. 자동 반영은 `confidence: high` + 형식 검증 통과분만(문학 원문은 고치지 않고 확인 목록), 나머지는 보고서의 "선생님 확인 필요"로. 외부 SDK 없이 내장 `fetch` + SSE 스트리밍, 모델 기본 `claude-opus-5-5`.
- **Render 5GB 대역폭 절약**: `index.html` 시작 시 공백 경량화 + Brotli-11 메모리 캐시 + `ETag`(`304`), `/api/pdf-proxy` 7일 캐시, `sw.js` 영구 PDF 캐시, 폴링 60초 유지.

## 4. 수정 후 필수 검증 명령어
```bash
python3 -m py_compile mock_engine.py security_audit.py
node --check mock_orchestrator.js
node --check server.js
node --check public/sw.js
python3 security_audit.py --audit-server
```
