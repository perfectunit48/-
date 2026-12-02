---
name: active-review
description: 이 프로젝트(과외 학생 관리)에서 코드·화면·모의고사 출력이 바뀐 뒤 "끝났다"고 말하기 전에 반드시 쓰는 적극 검수 절차. 문법 검사, 보안·대역폭 절대 규칙 대조, 로컬 서버에서 PC·휴대폰 화면 직접 확인, 모의고사 45문항·기출 대조 점검, 남은 위험 보고까지. "검수해줘", "검토해줘", "확인해줘", 배포("반영해줘") 직전, 또는 server.js·public/index.html·sw.js를 고친 직후에 사용.
---

# 적극 검수 (active-review)

"고쳤으니 될 것"이 아니라 **직접 돌려 보고 증거를 남긴 것만 완료로 보고**한다. 하나라도 확인 못 했으면 못 했다고 쓴다.

## 1. 바뀐 범위 파악
- 이번에 고친 파일·함수·CSS 선택자를 적는다. 고친 함수는 호출하는 곳을 모두 grep 해서 영향 범위를 적는다.
- CLAUDE.md의 관련 절(보안 절대 규칙 / 대역폭 / 출제 엔진 / 디자인)을 다시 읽고, 이번 변경이 "되돌리지 말 것" 항목을 건드렸는지 확인한다.

## 2. 기계 검사 (전부 통과해야 함)
```bash
python3 -m py_compile mock_engine.py security_audit.py
node --check mock_orchestrator.js
node --check server.js
node --check public/sw.js
python3 security_audit.py --audit-server
```
- 새로 넣은 파서·분기·정규식은 작은 assert 자가 시험을 `node -e`로 돌린다(함수만 잘라 eval). 실패 입력(빈 값, 이상한 형식)도 하나 넣는다.
- `public/index.html` 안 인라인 스크립트를 고쳤으면 브라우저 콘솔 오류(`read_console_messages` onlyErrors)를 확인한다. 테스트 중 일부러 낸 404/409는 오류로 치지 않는다.

## 3. 보안·대역폭 대조 (하나라도 어기면 고치고 다시 1번부터)
- 관리자·제작 API는 토큰의 `uid === 'jace48'`(`requireAdmin`)만, `/api/state/:userId`는 `requireOwnerOrAdmin`, `__sys_*` 접근 차단.
- 비밀번호·인증번호·이메일이 응답·로그·localStorage에 평문으로 나가지 않는지.
- 새 외부 요청: SSRF 검사(`isSafePublicPdfUrl`/`safePublicLookup`) 경유인지, 무료 경로인지.
- 대역폭: 이미지 파일 추가 금지, 매초 폴링 금지(롱폴링 유지), `sw.js` 내비게이션 `no-cache`(no-store 금지), 새 응답은 압축 미들웨어를 타는지. 큰 기능이면 관리자 "대역폭 사용량"으로 확인할 항목을 적는다.

## 4. 직접 실행 확인
1. `.claude/launch.json`의 `app-local`로 서버를 켠다(포트 3917). **HTML을 고친 뒤에는 서버를 껐다 켠다**(index.html을 시작 때 메모리에 압축해 둠).
2. 로컬 전용 테스트 계정(jace48 / test1234)은 localhost에서만 쓴다. 없으면 `/api/signup`으로 만든 뒤 로그인 폼으로 들어간다.
3. 화면 확인은 두 크기 모두: PC(1024~1280 폭)와 휴대폰(`resize_window` mobile). 확인 뒤 `preset: desktop`으로 되돌린다.
   - 바뀐 탭·창을 실제로 열어 본다. 창은 휴대폰에서 아래 시트로 열리고 내용이 길면 스크롤되는지.
   - 가로 넘침: `document.documentElement.scrollWidth === innerWidth`.
   - 첫 화면은 인문논술/국어 두 모드를 모두 눌러 본다.
4. 디자인 규칙: 앱은 `#f5f5f7` + 흰 카드 + 연보라 `#6553e0` 하나, 첫 화면은 흰 바탕·큰 제목·연보라 포인트. 오로라·점 격자·색 칩·카드 hover 들썩임·버튼 끝 '→'·모델 이름 노출이 다시 생기지 않았는지.

## 5. 모의고사·기출 기능을 건드렸다면
- 가짜 AI(`fake_gemini.js`, `node --require`)로 45문항이 끝까지 나오는지: 정상, 일부 파트 누락(`FAKE_PART3_HALF`), Gemini 하루 한도(`FAKE_GEMINI_DAYOUT`) 세 경우.
- 결과: 1~45번 빠짐없이·오름차순, `qaReport.missingNos` 비어 있음, `qaReport.gichul`([3점] 위치 6·8·12·17·21·25·30·34·39·44, 부정 발문 비율, 정답 분포) 확인.
- 진행 화면 문구가 "1~9번 출제 중"처럼 짧고 모델 이름·HTTP·한도 용어가 없는지.
- 기출 정답: `/api/korean-cached-answers?year=…&type=…`가 공통 34(2022~)/45개 + 화작·언매 11개를 돌려주는지. 정답은 절대 AI가 풀어서 채우지 않는다.

## 6. 보고 (한국어, 짧게)
- 확인한 것: 명령·화면·시험 결과를 실제 출력 기준으로.
- 확인 못 한 것과 남은 위험을 한두 줄로 따로.
- 배포는 사용자가 "반영해줘"라고 한 뒤에만. 배포 전 `appVersion`·`SW_VERSION`을 올리고, 배포 후 라이브 `/api/health`의 `appVersion`(또는 `/sw.js` 첫 줄)으로 확인한다. `/api/system-status`에는 버전이 없다.
