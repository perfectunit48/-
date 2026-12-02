# 과외 학생 관리 (Student Manager) - 프로젝트 지침 (현재 기준: v177)

## 1. 아키텍처 및 파일 구조
- **배포/DB**: Render (`https://student-manager-0rsy.onrender.com`), Supabase (`tutor_accounts` 테이블)
- **루트(`/`)**:
  - `server.js`: Express 백엔드, 인증/보안, AI 하이브리드 라우팅, 기출 PDF 프록시, 대역폭 캐시
  - `mock_orchestrator.js`: 적응형 큐 및 Python 워커 연동
  - `mock_engine.py`: Python3 표준 라이브러리 기반 병렬 출제·품질 검수(`audit`)·약점 분석(`weakness`)
  - `security_audit.py`: Python3 보안 자가 진단(`--audit-server`) 및 XSS/SQLi/SSRF/프로토타입 오염 스캐너
  - `fast_qa.c`: C99 네이티브 초고속 텍스트·보안 스캐너 (`gcc` 있으면 자동 컴파일, 없으면 Python 우회)
  - `package.json`: `express`, `cors`만 사용 (추가 외부 npm/pip 패키지 없이 표준 라이브러리 유지)
- **`public/`**:
  - `public/index.html`: 단일 파일 프론트엔드 (성적/진도/과제/출결/문자/기출 PDF 뷰어/모의고사 PDF 조판/논술 스튜디오)
  - `public/sw.js`: Service Worker (앱 캐시 + 영구 PDF 캐시 `sm-pdf-cache-v1`)
  - 로그인 전 공개 화면(`#publicLandingView`)·로그인 창(`#loginScreen`)은 `lp-*` CSS(같은 `<style>` 끝)로 꾸밈. 콘셉트는 Apple 제품 페이지(사용자 요청: 내용만 살리고 디자인은 처음부터 Apple답게): 얇은 반투명 상단 메뉴(`.lp-gnav`, 로고·12.5px 링크·공유 아이콘·로그인 버튼) → 흰 히어로 가운데 정렬(모드 전환 → 연보라 이름 줄 `.lp-eyebrow` → 최대 80px 제목(`word-break: keep-all`) → 회색 설명 → 채운 버튼 + 연보라 글자 링크 `›`) → 연보라 띠 위 macOS 창 미리보기(`.lp-showcase`/`.lp-window`, 휴대폰 숨김) → 크기가 다른 기능 칸(`.lp-bento`: 넓은 칸 → 작은 칸 둘(인문논술 모드), 국어 모드는 + 넓은 검정 칸, 글은 왼쪽 정렬). 칸마다 큰 아이콘 대신 그 기능의 실제 화면을 작게 그림— 반드시 실제 앱 화면을 본뜰 것(사용자 요청). 첨삭 = 앱의 '첨삭 요약 결과' 카드(제목·학부모 문자로 보내기/학생 글 데이터에 저장·강점(초록)·약점(빨강)·다음 수업 처방(주황)·약점 유형 태그), 진도·과제·출결 = 앱의 진도 목록(완료 취소선·다음 진도 표시·진행 막대) + 출결 요약 4칸(정상 출석/지각/결석/보강 완료), 성적표와 문자 = 맞춤 성적표 항목 체크 + 학부모 문자 말풍선. 검정 '논술 기출 아카이브' 칸(2026 대학 이름 표지)은 사용자가 빼 달라고 해서 없앰 — 되살리지 말 것. 공개 화면 광고 자리(#pubAdSlot·#pubKorAdSlot)는 보이게 유지(사용자 요청), ( 12개 대학 보고서 표지 / 국어: 등급 추이 그래프, 성적표 항목 체크, 문항 ①~⑤+AI 해설) — 사용자가 큰 아이콘 타일을 거절함 → 단색 숫자 한 줄(`.lp-nums`, 그라데이션 글자 금지) → 아래 섹션은 흰 바탕·회색 카드, FAQ는 상자 없는 가는 선 목록, 밝은 회색 푸터. 글꼴은 Apple 기기 시스템 글꼴(SF·Apple SD 산돌고딕 Neo) 먼저, 그 밖엔 Pretendard. **버튼은 둥근 직사각형(radius 9~12px) — 알약·동그란 버튼 금지(사용자 요청)**. 강조는 연보라 `#6553e0`, 국어 모드만 민트 `#0f9f83`. CSS 주석 안에 `*/`가 들어가는 글자(예: `pubMode*/`)를 쓰지 말 것 — 주석이 일찍 끝나 첫 규칙(변수)이 통째로 깨져 버튼이 투명해졌음. 오로라·점 격자·카드 hover 들썩임·제목 일부만 색 바꾸기는 쓰지 말 것. 움직임은 검색창 커서 + 문항 수 1→45 카운터(17·34·45문항에서 독서·문학·선택과목 순서로 체크) + 누르면 scale(.97)뿐. 대역폭: 이미지 파일 추가 금지, 장식은 CSS·인라인 SVG로만. 기존 id·onclick·폼 동작은 그대로 유지(모드 버튼 클래스는 `setPubMode`가 `lp-seg-btn is-on-essay/is-on-korean`으로 바꿈).
  - 히어로 오른쪽 장식은 '기출 찾기 검색창 + 결과' 카드와 '만들기' 카드(국어: AI 모의고사 만들기 진행 1→45, 인문논술: 첨삭 분석). 모드별 내용은 `.lp-only-essay`/`.lp-only-korean` + `setPubMode`가 `#publicLandingView`에 붙이는 `is-korean` 클래스로 바꿈. 아래 숫자 띠도 모드별로 다르고 '로그인 없이 무료' 문구는 쓰지 않음(사용자 요청).
  - 앱 아이콘: 연보라 로고(`#9d8cff→#6553e0`, 모니터 그림). `icon-192/512.png`(any, 둥근 모서리), `icon-maskable-512.png`(꽉 찬 배경·안전 영역), `apple-touch-icon.png`(180), `/icon.svg`. 아이콘을 바꾸면 manifest 아이콘 주소 버전(`?v=7`)과 `manifestLink`(`?v=36`)를 올려야 설치된 앱도 새 아이콘을 받음. manifest `id`(`/?v=6`)는 설치 앱의 정체성이라 절대 바꾸지 말 것. 버전이 붙은 PNG는 `express.static` `setHeaders`로 1년 immutable 캐시.
  - 모의고사 만들기 진행 화면(`#korMockProgressWrap`)은 첫 화면 'AI 모의고사 만들기' 카드와 같은 `gp-*` 카드: 5개 파트 줄(대기/출제 중(돌아가는 원)/검토 중/다시 출제 중/완성 체크/○문항 빠짐) + 연보라 막대 + "○ / 45문항" + 한 줄 안내. 안내 문구는 `simplifyGenMsg`로 "1~9번 출제 중"·"빠진 3문항 다시 출제 중"처럼 짧게만 — 모델 이름·HTTP·한도 같은 기술 용어를 화면에 보이지 말 것(사용자 요청). 오류도 괄호 속 기술 내용은 잘라서 보여 줌.
  - 로그인 후 앱 화면은 Apple 스타일(사용자 요청: "AI 같아서" 갈아엎음): 바탕 `#f5f5f7`, 테두리 없는 흰 카드(18px, 아주 옅은 그림자), 강조색은 연보라 `#6553e0` 하나, 글꼴 Pretendard, 제목 앞 아이콘·그라데이션 숨김, 입력칸은 회색 채움(포커스 때 흰 바탕+연보라 링), 버튼은 둥근 직사각형(10~12px, 알약 금지)·버튼 글자는 한 줄(white-space: nowrap), 글꼴은 Apple 시스템 글꼴 먼저·굵기 한 단계 가볍게·작은 글씨 키움, 머리줄·아래 탭바·학생 메뉴는 반투명 흐림, 누르면 `scale(.97)`, 창(`[id$="Modal"]`)은 흐림→선명 등장·휴대폰은 아래 시트. 색은 `tailwind.config`가 slate/indigo/purple/violet을 CSS 변수(`--c-*`)로 바꿔 `#appHeader, #appMain, #mobileBottomNav, [id$="Modal"]` 안에서만 Apple 회색·연보라가 되고 첫 화면·PDF 측정 칸은 `:root` 원래 Tailwind 색 그대로. Tailwind CDN 스타일이 우리 `<style>` 뒤에 붙으므로 덮어쓰기 규칙은 반드시 `#id`로 범위를 잡을 것. 초록·빨강·주황은 뜻(완료·오류·경고)이 있는 곳에만.
  - 서버는 시작할 때 `index.html`을 메모리에 경량화·압축해 두므로, 로컬 테스트 중 HTML을 고치면 서버를 다시 켜야 반영됨.

## 2. 보안 절대 규칙 (절대 후퇴 금지)
- **이메일 인증 백업(아이디·비밀번호 찾기)**: 이메일은 계정 state가 아닌 시스템 행 `__sys_email_index__`(`{ byUid: { 아이디: 이메일 } }`)에만 저장(클라이언트 state 덮어쓰기와 분리). 인증번호 6자리는 `crypto.randomInt` → 메모리에 HMAC 해시만, 10분 만료, 5회 틀리면 폐기, 같은 주소 1분 1회·30분 4회, IP 1시간 10회. `/api/email/send-code`·`verify-code`(purpose: signup/add/recover)·`reset-password`(15분 서명 토큰 + 그 이메일에 연결된 아이디만)·`status`. 가입 시 이메일은 선택이지만 적었다면 서명된 `emailProof`(30분)가 있어야 가입됨. 찾기에서 등록 안 된 이메일도 같은 응답(가입 여부 노출 금지, 메일은 안 보냄). 이메일 하나에 계정 5개까지. 메일 발송은 무료 경로만: Gmail SMTP(`SMTP_USER`+`SMTP_PASS` 앱 비밀번호, 외부 패키지 없이 `tls`로 직접) 또는 Brevo(`BREVO_API_KEY`+`MAIL_FROM`). 설정 버튼은 모든 계정에 보이고 일반 계정은 '이메일 주소 추가'만(이미 있으면 '이메일 주소 추가됨' 흐리게·클릭 불가), jace48은 관리자 항목(`#devAdminSection`)까지.
- `HMAC-SHA256` 무상태 세션 토큰(`HttpOnly; SameSite=Lax; Secure` 쿠키 + `Authorization: Bearer`) 사용.
- `/api/state/:userId`는 `requireOwnerOrAdmin` 필수 (`__sys_*` 접근 차단, 비인증 `401`, 타 계정 `403`).
- 관리자/제작 API(`/api/admin/*`, `/api/notices` 쓰기, `/api/essay-studio-chat`, `/api/korean-mock-generate/*`)는 요청의 `userId`가 아닌 검증된 토큰의 `uid === 'jace48'`(`requireAdmin`)만 허용.
- 비밀번호는 `scrypt` 솔트 해시만 저장, `localStorage`에 평문 비밀번호 저장 금지.
- `/api/pdf-proxy`는 `isSafePublicPdfUrl`로 사설 IP·메타데이터 SSRF 차단 + 리다이렉트마다 재검사 + `safePublicLookup`(DNS 해석 IP 검사), `requireAuth` 로그인 필수 + 계정당 10분 120건 + 40MB 상한 + `%PDF` 매직 바이트 확인, 캐시는 `private`.
- 비밀번호가 빈 계정은 로그인 차단(`verifyPasswordSafe` 빈 값 `false`).
- `app.disable('x-powered-by')` 및 프로토타입 오염(`__proto__`, `constructor`, `prototype`) 차단 미들웨어 유지.

## 3. AI 모의고사 하이브리드 & 대역폭 규칙
- **출제 엔진 체인 (로컬 문제 모음집 없음 — 절대 되살리지 말 것)**: Claude 출제위원(`ANTHROPIC_API_KEY` 있을 때 1순위, `CLAUDE_GEN_MODEL` 기본 `claude-opus-5-5`·`CLAUDE_GEN_EFFORT` 기본 `medium`, 한도·과부하 시 1회 재시도, 키·크레딧 오류 시 10분 건너뜀) → Gemini(5파트 분산 샤딩. 429 본문의 quotaId/retryDelay로 분당·하루 한도 구분: 분당은 그 모델만 retryDelay만큼 쉬고, 하루 한도는 태평양 자정까지 `MODEL_DAY_EXHAUSTED`로 제외. 쉬지 않는 모델을 최대 3개 시도 → 출제 스트리밍·이미지 입력·`_noAux` 호출은 가장 빨리 풀리는 429 모델을 최대 2번 기다렸다 재시도(호출당 `_budgetMs` 예산, 기본 150초/100초). 400은 요청 탓일 수 있어 모델 영구 제외 안 함(404만). 예전의 "2개만 시도 후 45초간 Gemini 전체 건너뛰기"로 되돌리지 말 것) → Gemma(같은 `GEMINI_API_KEY`, Gemini와 별개의 넉넉한 무료 한도. `callGemmaWithFallback`: `/models`에서 12B 이상 gemma 자동 탐색(활성 매개변수가 적은 MoE `-aNb`를 먼저 — 글자 생성이 빠름), systemInstruction은 본문 앞에 합치고 JSON 모드·thinking 빼고 보냄, 코드 블록 걷어 냄, 분당 429는 대기 재시도·하루 한도는 태평양 자정까지 제외. 분당 토큰 관리 `gemmaAcquire`: 모델별 최근 60초 입력 토큰(글자수/1.5 추정)이 `GEMMA_TPM`(기본 13,000)을 넘거나 동시 요청 `GEMMA_MAX_ACTIVE`(2)를 넘으면 429를 맞기 전에 차례를 기다림. 파트 마감 `_deadlineAt`까지 대기·재시도(분당 429는 최대 6번 대기). '다시 풀기' 검토는 Gemma로 하지 않음(`_noAux`면 Gemma 단계 건너뜀) — 지문 전체를 보내 분당 토큰을 잡아먹어 다른 파트 출제가 실패했음(45문항 중 37문항 누락 사고). 독서·문학 파트가 통째로 실패하면 `SET_SPLITS`로 지문 세트 단위([1~3]/[4~9] 등)로 나눠 차례로 재출제) → OpenRouter(라이브 무료 모델 자동 탐색, 이름상 20B 미만 소형 모델 제외(다 걸러지면 원래 목록), 429는 모델별로 계속 시도하다 4회 시 15초 쿨다운, 본문이 `free-models-per-day`면 UTC 자정까지 건너뜀) → GitHub Models(2026-07-30 서비스 종료 — 모든 요청에 200 "OK"만 돌아와 기본 꺼 둠, `GITHUB_MODELS_ENABLE=1`일 때만) → 선택과목 2분할(`35~39` + `40~45`). 모두 실패하면 해당 파트는 오류로 끝나고 클라이언트가 재시도(미리 만들어 둔 지문으로 대체하지 않음). 제작 시간 10분 이내: 클라이언트는 5개 파트를 동시에 출제(예전 3슬롯 금지)하고 전체 출제 마감 9분(`genDeadlineAt`, 남은 시간 1분 미만이면 새 시도 안 함)을 `deadlineAt`으로 서버에 보냄. 서버 스트리밍 큐는 동시 5개(`AdaptiveGeminiQueue(5, 700)`), 파트 마감(`partTimeLeft`, 최대 420초)이 가까우면 지문 재출제(180초 미만)·두 번째 보충(120초 미만)·다시 풀기 검토(100초 미만)를 건너뜀. 실측(가짜 AI 응답 40초): 5개 파트 46초에 45문항. 클라이언트 파트 대기는 무응답 110초·총 570초. 첫 출제는 9분 마감, 그래도 빠진 문항이 있으면 45문항이 다 나올 때까지 전체 40분(`genHardCapAt`)까지 복구 라운드를 이어 감(대기 10·20·30·45·60초…, 429면 다음 시도 전 20초 대기). 복구는 파트 전체가 아니라 빠진 번호가 든 지문 세트만 요청(`RECOVERY_SETS`: [1~3]/[4~9]/[10~13]/[14~17]/[18~21]/[22~26]/[27~30]/[31~34]/[35~39]/[40~45], 12초 간격) → 서버 `/start`의 `subRange:[a,b]`가 그 번호만 짧게 출제하고 범위 밖 번호는 버림. 새 세트가 그 범위를 더 많이 채우면 기존 세트와 바꿔 끼움(`mergeSet`). 빠진 번호는 파트별 번호 범위로 셈(`missingNosOf`). 실측(18~26번 파트가 18~21번만 오고 서버 보충도 실패하는 가짜 AI): 세트 복구로 45문항 완성. 그래도 빠지면 "45문항 중 ○문항이 빠졌습니다(번호)" 빨간 안내. 서버 `ensureRangeComplete`는 빠진 문항 보충 최대 2회(두 번째는 파트 시작 240초 이내), finalize는 `qaReport.missingNos`로 최종 누락 번호 보고.
- **기출 대조**: finalize가 `kiceCompareWithGichul`로 완성 시험지를 `KICE_SET_BLUEPRINTS`의 번호별 기출 발문과 비교(글자 2개씩 묶은 겹침 비율 55% 미만이면 '기출 발문과 다름'), [3점] 위치(`6·8·12·17·21·25·30·34·39·44`), 부정 발문 비율(기출 40~55%), 정답 분포·같은 번호 연속을 검사해 `qaReport.gichul`로 보고 → 결과 화면 '기출 대조' 상자(번호·기출 발문·이번 발문 표). 보고만 하고 자동 수정하지 않음.
- **'다시 풀기' 검토(무료)**: 파트 출제 직후 `selfSolveCheck`가 정답 키를 숨기고 무료 엔진으로 문항을 직접 풀어 고른 선지 문장·의심 사항을 `q._sc`에 남김(파트 시작 270초 이내 + 지금 쓸 수 있는 Gemini 모델이 있을 때만(`geminiAnyModelReady`), 한도 대기 중에도 `_onModelStatus`로 진행 상황 갱신). finalize의 `kiceCollectSelfCheck`가 선지 재배열 후 문장으로 다시 찾아 정답 키와 비교 → `qaReport.selfCheck` 확인 목록. 무료 모델 풀이는 틀릴 수 있으므로 정답 자동 변경 금지, `_sc`는 응답 전에 삭제. 검토는 `_noAux`(보조 엔진 금지)·`_budgetMs: 100000`·파트 시작 270초 이내. finalize의 무료 보조 엔진 선지 자동 수정(`reviewMockQualityWithAux`)은 품질·대역폭 문제로 꺼 둠 — 되살리지 말 것.
- **KICE 조판·출제 V4.1**:
  - 매 회차 단골 소재 재탕 금지(프롬프트에 예시 작품을 두지 말 것 — 예시가 곧 단골이 됨), 회차별 소재 설계표(독서 4세트·선택과목 세트·문학 4세트 정서/주제)를 5개 파트가 `examSeed`로 공유, `'○○ 계열'`, `'창작'`, `'재구성'` 표기 금지, 실존 작품 원문만 사용.
  - 작품이 둘 이상인 문학 지문(`[22~26]`, `[31~34]`)은 작품마다 `(가)`·`(나)`·`(다)` 단독 줄 표지 필수. 서버 `kiceEnsureWorkLabels`가 출처 줄 개수로 작품을 세어 표지가 빠지거나 일부만 있으면 순서대로 다시 매김.
  - 소설(`[18~21]`, `[27~30]`) 및 수필(`[22~26] (다)`) 출처(`- 작가명, 「작품명」`)는 지문 맨 마지막 줄에만 1회 표기.
  - PUA 옛한글(`U+E000~U+F8FF`) 금지, `㉠~㉤`·`ⓐ~ⓔ`·`①~⑤` 보존, `<보기>` 마크다운 표는 HTML `<table>` 변환, 과학·기술 3점 문항 SVG(`position: relative`) 포함.
  - 문항 블록 `break-inside: avoid` + 문항↔문항 간격 `KICE_Q_GAP=100px`(세트 마지막 문항 아래는 `KICE_Q_GAP_SET_END=50px` + 다음 지문 머리글 46px, 지문 끝↔첫 문항 28px, 단 여유 시 문항↔문항 간격당 최대 +44px — 지문 안 문단 간격은 건드리지 말 것), 단을 넘는 지문은 박스 좌우선을 단 끝까지 늘리고 아랫변·다음 단 윗변을 닫음, 단 끝 공백 56px 이상이면 [발문+<보기>+앞 선지]/[나머지 선지]로 분할, 1~45번 오름차순 정렬, 하단 출처 URL(`https://student-manager-0rsy.onrender.com`) 유지.
  - 지문 단 넘김(빈칸 방지): 모든 산문 문단은 쪼갤 수 있는 단위(`pid`+`chunkInner`). 통째로 안 들어가면 `trySplitPassageUnit`이 남은 높이를 실제로 재며 이진 탐색해 단어 단위로 앞부분만 넣고(밑줄·굵게가 열려 있으면 앞에서 닫고 뒤에서 다시 엶) 나머지는 다음 단 맨 위로. 같은 문단 조각은 이어 붙인 높이로 계산(`joinCost`/`placeInCur`), 지문 블록은 단 한도 위로 `PASSAGE_EXTRA=20px`까지(측정 칸 89.5mm가 실제 단보다 좁아 보수적으로 재지므로 안전 — 24px은 여유 6px로 위험), 1줄(`PASSAGE_SPLIT_MIN=22px`)만 남아도 이어 감. 그림·대화창은 15% 이내로 모자라면 `zoom`으로 축소(`trySquashVisual`). 실측(테스트 3회분): 단 끝 빈칸 최대 405~491px → 40px 이하, 넘침 0, 단 아래 최소 여유 9px.
  - 지문 완결성(서버): 파트 출제 직후 `kicePassageCompleteness`로 독서 지문이 문장 중간에서 끝났거나(cut) 세트 기준 분량 70% 미만(short)이면 파트 시작 150초 이내에 1회 재출제 후 온전한 세트로 교체, 그래도 끊기면 `kiceTrimToLastSentence`로 마지막 완결 문장까지만 남김.
  - 지문 문단(기출 기준): 문단 사이 여백 0(들여쓰기로만 구분), 단 채우기용으로 자른 문단 조각(`pid`)은 같은 단 안에서 `mergeParagraphChunks`로 다시 한 문단으로 합치고 단 끝에서 이어지면 `text-align-last: justify`. 서버 `kiceTidyPassage`→`kiceMergeShortParagraphs`가 독서(1~17번)의 문장 중간 줄바꿈·토막 문단을 합치고 구간당 6문단 이하로 정리. 문항 간격 펼치기 목표 높이는 실제 단보다 낮게(`924/962`) 잡아 넘침 방지.
  - [10~13] 과학·기술 세트의 <그림>은 지문이 아닌 [3점] <보기> 문항의 question.visual에만 1개(svg 구조·그래프 또는 diagram 흐름, <보기> 글에서 '<그림>' 지칭). 독서 1~17번 지문은 그림 없음 — AI가 지문에 넣으면 `kiceMoveReadingFigureToBogi`가 그림 없는 <보기> 문항(3점 우선)으로 옮기고 본문의 '<그림>' 언급 문장을 지움.
  - 세트별 기출 청사진(`KICE_SET_BLUEPRINTS`)·발문 표준화(`kiceNormalizeStem`)·정답 분포 균형(`kiceRebalanceAnswers`, 순서형 선지 고정)·3점 위치 `6·8·12·17·21·25·30·34·39·44` 유지.
- **100회 이상 반복 방지 (절대 후퇴 금지)**: 출제 이력은 Supabase `__sys_mock_history__` 행에 영구 저장(`loadMockHistory`/`saveMockHistorySoon`: 소재 `seeds` 400, 지문 요약 `topics` 120, 문학 작품 `works` 400). 소재는 가장 오래 안 쓴 것부터 고르는 LRU(`pickFresh`), 독서 후보 24~36개·선택과목 후보 20개 이상 유지, 최근 문학 작품 80개를 프롬프트에 금지 목록으로 전달.
- **Claude 검토위원**: finalize 후 `/api/korean-mock-generate/claude-review` 작업(관리자 전용, `ANTHROPIC_API_KEY` 있을 때만)이 세트별로 정답 직접 풀이·독서 지문 사실성·문학 원문 진위·난이도를 검토. 자동 반영은 `confidence: high` + 형식 검증 통과분만(문학 원문은 고치지 않고 확인 목록), 나머지는 보고서의 "선생님 확인 필요"로. 외부 SDK 없이 내장 `fetch` + SSE 스트리밍, 모델 기본 `claude-opus-5-5`.
- **Render 5GB 대역폭 절약 (절대 후퇴 금지)**:
  - `index.html`: 시작 시 공백 경량화 + Brotli-11 메모리 캐시 + 파일 해시 `ETag`(`Cache-Control: no-cache` → 바뀐 게 없으면 `304`). `sw.js` 내비게이션 요청은 `cache: 'no-cache'`(절대 `no-store` 금지 — ETag 재검증을 건너뛰어 매번 전체 다운로드).
  - 응답 압축 미들웨어: 1KB 넘는 텍스트·JSON은 Brotli(q5, 2MB 초과 q3) → gzip. 폴링 GET(`/api/notices`, `/api/system-status`)은 `ETag` + `private, no-cache`로 `304`.
  - 상태 동기화: 클라이언트 `cloudUpsertAccount`는 마지막으로 보낸 JSON과 같으면 전송 안 함 + 3초 디바운스 + `pagehide`/숨김 시 즉시 전송. 서버 `dbSaveAccount`는 메모리 캐시(`ACCOUNT_CACHE`)와 같으면 Supabase 업로드 생략, `dbGetAccount`는 10분 캐시(쓰기는 write-through, 원격 실패 시 재전송 표시).
  - 폴링: `syncSystemStatus` 60초, 백그라운드 탭에서는 중지. 하트비트는 클라이언트 5분 1회, DB 기록은 사용자당 5분 1회(접속 표시는 메모리 `ONLINE_HEARTBEATS`).
  - 관리자 계정 목록은 `dbListAllRows(true)`로 `state->students`만 조회. `/api/pdf-proxy` 7일 캐시, `sw.js` 영구 PDF 캐시 유지.
  - 모의고사 상태 확인은 롱폴링(`/status/:jobId?wait=1&since=<updatedAt>`, 서버가 변화 시까지 최대 20초 대기, 클라이언트 3초 간격). 매초 폴링으로 되돌리지 말 것. 실측: 45문항 1회 ≈ 0.16MB(2000회 ≈ 0.3GB).
  - 기출 정답 추출 결과는 Supabase `__sys_korean_answers__`에 영구 저장(실패는 Gemini가 답했는데 정답표가 없을 때만 7일 기록). 서버 시작 시 정답 PDF 일괄 추출(구 `prewarmKoreanExamCache`) 절대 되살리지 말 것 — Render 무료 인스턴스는 깰 때마다 로컬 파일이 사라져 깰 때마다 수십 MB PDF를 Gemini에 다시 올렸음. PDF 뷰어 대체 주소 전환 시 이전 다운로드(`box._pdfTask`)는 `destroy()`.
  - 대역폭 측정기: 응답(압축 후)·외부 요청 본문을 기능별(`page`/`mock`/`pdf`/`api`/`static`/`ai_out`/`db_out`)·한국 날짜별로 집계해 `__sys_bandwidth__`에 30분마다 저장, 관리자 `/api/admin/bandwidth` + 계정 관리 창 "대역폭 사용량" 버튼. 새 기능을 넣으면 이 화면으로 사용량을 확인할 것.

## 4. 수정 후 필수 검증 명령어
```bash
python3 -m py_compile mock_engine.py security_audit.py
node --check mock_orchestrator.js
node --check server.js
node --check public/sw.js
python3 security_audit.py --audit-server
```
