# 과외 학생 관리 (Student Manager) - 프로젝트 지침 (현재 기준: v175)

## 1. 아키텍처 및 파일 구조
- **배포/DB**: Render (`https://student-manager-0rsy.onrender.com`), Supabase (`tutor_accounts` 테이블)
- **루트(`/`)**:
  - `server.js`: Express 백엔드, 인증/보안, AI 하이브리드 라우팅, 기출 PDF 프록시, 대역폭 캐시
  - `mock_orchestrator.js`: 적응형 큐 및 Python 워커 연동
  - `mock_engine.py`: Python3 표준 라이브러리 기반 병렬 출제·품질 검수(`audit`)·로컬 뱅크(`local_bank`)·약점 분석(`weakness`)
  - `security_audit.py`: Python3 보안 자가 진단(`--audit-server`) 및 XSS/SQLi/SSRF/프로토타입 오염 스캐너
  - `fast_qa.c`: C99 네이티브 초고속 텍스트·보안 스캐너 (`gcc` 있으면 자동 컴파일, 없으면 Python 우회)
  - `kice_local_bank.json`: 평가원형 로컬 출제 뱅크(`_format: 2`, `_sets`에 세트(range)별 여러 변형 + 소재 `tags`). 외부 API 전멸 시 `mock_engine.py`가 세트마다 같은 회차의 다른 세트와 태그가 겹치지 않고 최근 3회에 안 쓴 변형을 골라 조립(서버가 `examPlan.usedTags`를 `avoidTags`로 전달). 문학은 원문을 확실히 아는 저작권 만료 작품·고전 현대역만 추가, 수식·그리스 문자 기호 금지.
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
  - 매 회차 단골 소재 재탕 금지(프롬프트에 예시 작품을 두지 말 것 — 예시가 곧 단골이 됨), 회차별 소재 설계표(독서 4세트·선택과목 세트·문학 4세트 정서/주제)를 5개 파트가 `examSeed`로 공유, `'○○ 계열'`, `'창작'`, `'재구성'` 표기 금지, 실존 작품 원문만 사용.
  - 소설(`[18~21]`, `[27~30]`) 및 수필(`[22~26] (다)`) 출처(`- 작가명, 「작품명」`)는 지문 맨 마지막 줄에만 1회 표기.
  - PUA 옛한글(`U+E000~U+F8FF`) 금지, `㉠~㉤`·`ⓐ~ⓔ`·`①~⑤` 보존, `<보기>` 마크다운 표는 HTML `<table>` 변환, 과학·기술 3점 문항 SVG(`position: relative`) 포함.
  - 문항 블록 `break-inside: avoid` + 문항 간격 `KICE_Q_GAP=50px`(지문 끝↔첫 문항 28px, 문항↔다음 지문 머리글 46px, 단 여유 시 간격당 최대 +44px), 단을 넘는 지문은 박스 좌우선을 단 끝까지 늘리고 아랫변·다음 단 윗변을 닫음, 단 끝 공백 56px 이상이면 [발문+<보기>+앞 선지]/[나머지 선지]로 분할, 1~45번 오름차순 정렬, 하단 출처 URL(`https://student-manager-0rsy.onrender.com`) 유지.
  - 지문 문단(기출 기준): 문단 사이 여백 0(들여쓰기로만 구분), 단 채우기용으로 자른 문단 조각(`pid`)은 같은 단 안에서 `mergeParagraphChunks`로 다시 한 문단으로 합치고 단 끝에서 이어지면 `text-align-last: justify`. 서버 `kiceTidyPassage`→`kiceMergeShortParagraphs`가 독서(1~17번)의 문장 중간 줄바꿈·토막 문단을 합치고 구간당 6문단 이하로 정리. 문항 간격 펼치기 목표 높이는 실제 단보다 낮게(`924/962`) 잡아 넘침 방지.
  - [10~13] 과학·기술 지문은 passage.visual에 <그림> 1개 필수(svg 구조·그래프 또는 diagram 흐름, 본문에서 '<그림>' 지칭), 나머지 독서 지문은 그림 없음.
  - 세트별 기출 청사진(`KICE_SET_BLUEPRINTS`)·발문 표준화(`kiceNormalizeStem`)·정답 분포 균형(`kiceRebalanceAnswers`, 순서형 선지 고정)·3점 위치 `6·8·12·17·21·25·30·34·39·44` 유지.
- **100회 이상 반복 방지 (절대 후퇴 금지)**: 출제 이력은 Supabase `__sys_mock_history__` 행에 영구 저장(`loadMockHistory`/`saveMockHistorySoon`: 소재 `seeds` 400, 지문 요약 `topics` 120, 문학 작품 `works` 400, 로컬 뱅크 조합 `combos` 1000, 변형 사용 `bankUse` 300). 소재는 가장 오래 안 쓴 것부터 고르는 LRU(`pickFresh`), 독서 후보 24~36개·선택과목 후보 20개 이상 유지, 최근 문학 작품 80개를 프롬프트에 금지 목록으로 전달. 로컬 뱅크는 `kicePlanBankCombo`가 회차 전체 조합을 미리 정해(이미 낸 조합 제외 + 최근 12회 조합과의 겹침 최소화) `forceIds`로 넘김. Python 호출은 UTF-8 고정(`PYTHONIOENCODING`).
- **Claude 검토위원**: finalize 후 `/api/korean-mock-generate/claude-review` 작업(관리자 전용, `ANTHROPIC_API_KEY` 있을 때만)이 세트별로 정답 직접 풀이·독서 지문 사실성·문학 원문 진위·난이도를 검토. 자동 반영은 `confidence: high` + 형식 검증 통과분만(문학 원문은 고치지 않고 확인 목록), 나머지는 보고서의 "선생님 확인 필요"로. 외부 SDK 없이 내장 `fetch` + SSE 스트리밍, 모델 기본 `claude-opus-5-5`.
- **Render 5GB 대역폭 절약 (절대 후퇴 금지)**:
  - `index.html`: 시작 시 공백 경량화 + Brotli-11 메모리 캐시 + 파일 해시 `ETag`(`Cache-Control: no-cache` → 바뀐 게 없으면 `304`). `sw.js` 내비게이션 요청은 `cache: 'no-cache'`(절대 `no-store` 금지 — ETag 재검증을 건너뛰어 매번 전체 다운로드).
  - 응답 압축 미들웨어: 1KB 넘는 텍스트·JSON은 Brotli(q5, 2MB 초과 q3) → gzip. 폴링 GET(`/api/notices`, `/api/system-status`)은 `ETag` + `private, no-cache`로 `304`.
  - 상태 동기화: 클라이언트 `cloudUpsertAccount`는 마지막으로 보낸 JSON과 같으면 전송 안 함 + 3초 디바운스 + `pagehide`/숨김 시 즉시 전송. 서버 `dbSaveAccount`는 메모리 캐시(`ACCOUNT_CACHE`)와 같으면 Supabase 업로드 생략, `dbGetAccount`는 10분 캐시(쓰기는 write-through, 원격 실패 시 재전송 표시).
  - 폴링: `syncSystemStatus` 60초, 백그라운드 탭에서는 중지. 하트비트는 클라이언트 5분 1회, DB 기록은 사용자당 5분 1회(접속 표시는 메모리 `ONLINE_HEARTBEATS`).
  - 관리자 계정 목록은 `dbListAllRows(true)`로 `state->students`만 조회. `/api/pdf-proxy` 7일 캐시, `sw.js` 영구 PDF 캐시 유지.

## 4. 수정 후 필수 검증 명령어
```bash
python3 -m py_compile mock_engine.py security_audit.py
node --check mock_orchestrator.js
node --check server.js
node --check public/sw.js
python3 security_audit.py --audit-server
```
