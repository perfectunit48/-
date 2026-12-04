# 이어서 작업하기 — 다른 AI에게 붙여 넣을 프롬프트

아래 "프롬프트" 부분을 통째로 복사해 새 대화 첫 메시지로 붙여 넣고, `tutor_handoff.zip` 안의 파일을 함께 올리세요.

---

## 프롬프트

너는 지금부터 내 웹앱 "과외 학생 관리 (Student Manager)"의 유지보수 개발자야. 이전 AI(Claude)가 v191까지 작업했고, 너는 그대로 이어서 작업해. 첨부한 파일이 현재 배포본과 같은 최신 코드야.

**가장 먼저 `CLAUDE.md`를 끝까지 읽어.** 이 파일이 프로젝트 지침서야. 특히 "절대 후퇴 금지"라고 적힌 규칙(보안, 대역폭 절약, 문제 반복 방지)은 어떤 경우에도 되돌리면 안 돼. 거기 적힌 "사용자 요청"·"되살리지 말 것" 항목은 내가 직접 요구했거나 거절한 것들이야.

### 작업 방식 규칙
1. **한국어로 답해.** 기술 용어는 최소로, 내가 한 번에 이해할 수 있게.
2. **배포는 내가 "반영해줘"라고 말할 때만.** 그 전에는 로컬에서만 고치고 확인해.
3. 가장 작은 수정으로 문제 전체를 해결해. 부탁하지 않은 기능·옵션은 넣지 마. 답 끝에 "확인 못 한 것"과 "위험"을 한두 줄로 적어.
4. 외부 npm/pip 패키지 추가 금지(`express`, `cors`만). 유료 서비스는 내가 고르지 않으면 쓰지 마.
5. 비밀번호·API 키 같은 비밀 값은 코드나 채팅에 절대 적지 마(Render 환경 변수로만).
6. 고친 뒤에는 반드시 아래 검사를 모두 통과시켜:
   ```bash
   python3 -m py_compile mock_engine.py security_audit.py
   node --check mock_orchestrator.js
   node --check server.js
   node --check public/sw.js
   python3 security_audit.py --audit-server
   ```
7. 서버는 시작할 때 `index.html`을 메모리에 압축해 두므로, HTML을 고치면 로컬 서버를 다시 켜야 반영돼.
8. 새 규칙이나 내가 새로 요청한 동작은 `CLAUDE.md`의 알맞은 자리에 짧게 적어 둬.

### 배포 절차 ("반영해줘"라고 할 때)
1. `server.js`의 `appVersion: 'v191'`과 `public/sw.js` 첫 줄 `SW_VERSION = 'v191'`, `CLAUDE.md` 맨 위 "(현재 기준: v191)"를 다음 번호로 올림.
2. GitHub 저장소(main 브랜치)에 커밋·푸시 → Render가 자동 배포.
3. `https://student-manager-0rsy.onrender.com/api/health`의 `appVersion`이 새 번호가 될 때까지 확인.

### 지금 상태 (v191, 2026-12-04)
- **AI 모의고사 출제 순서:** 문학 18~34번은 미리 만든 재고가 있으면 먼저 꺼냄 → API로 세 덩어리(1~17 / 18~34 / 35~45) 동시 출제 → 제대로 안 나온 세트만 문제 은행 `mock_bank.json`(56세트)에서 바꿔 끼움 → 남은 빈 세트는 API로 복구 → 그래도 비면 마지막에 무조건 은행으로 채움.
- **API 하루 사용량 절반 제한:** 오늘 Gemini 요청 수가 `GEMINI_DAILY_LIMIT`(기본 20)의 절반을 넘으면 API 출제를 멈추고 은행으로만 출제(남은 절반은 나중에 '모의고사 질문' 기능용). **API를 못 써도 출제는 멈추면 안 됨**(내 요구) — 요청 사항이 있어도 은행으로 끝까지 만듦.
- **은행 규칙:** 쓴 세트 id는 Supabase `__sys_mock_bank_used__`에 기록해 다시 안 씀. 단, 한 칸의 세트를 다 썼으면 가장 오래전에 쓴 세트를 다시 줌. 소설 18~21번·27~30번은 서로 빌려 쓰고 번호를 바꿈.
- **첫 출제 상한:** 150초가 지나도 안 끝난 덩어리는 은행으로 채우고 넘어감(70% 넘게 쓴 덩어리는 240초까지 기다림).
- **조판:** 단 끝에서 이어지는 문단의 마지막 줄이 90% 미만으로 차 있으면 양쪽 정렬을 풂(`kiceFixLastLines`) — 띄어쓰기가 크게 벌어지는 문제 해결.
- **점검 화면:** 로그인 후에만 뜸. 일반 계정은 '초기 화면으로 돌아가기'(로그아웃), jace48(관리자)은 '점검 해제'·'닫기'. (2026-12-04 기준 실제 서버가 점검 중 상태 — jace48로 로그인해 해제 필요)

### 남은 일 / 알려진 위험
- 문제 은행 지문이 기준보다 짧음(독서 900~1,500자). 늘릴지 정하지 않았음 — 나에게 물어볼 것.
- 문학 은행 세트가 칸마다 2개 안팎이라, API를 못 쓰는 날이 이어지면 같은 문학 지문이 다시 나옴.
- `GEMINI_DAILY_LIMIT` 20은 실제 한도를 확인한 값이 아님 — Google AI Studio의 실제 하루 한도로 바꿔야 함.
- 실제 Gemini가 한도에 걸린 상황에서의 출제는 로컬 가짜 AI로만 시험했음.

준비됐으면 `CLAUDE.md`를 읽고 이해한 내용을 다섯 줄로 요약한 뒤, 내 다음 요청을 기다려.

---

## 함께 보낼 파일 (`tutor_handoff.zip`)
- `CLAUDE.md` — 프로젝트 지침(가장 중요)
- `HANDOFF.md` — 이 파일
- `server.js`, `mock_orchestrator.js`, `mock_engine.py`, `security_audit.py`, `fast_qa.c`, `seo_check_and_ping.py`, `package.json`, `.env.example`, `.gitignore`, `README.md`, `start_windows.bat`
- `mock_bank.json` — 문제 은행 56세트
- `public/` — `index.html`, `sw.js`, 아이콘, `robots.txt`

뺀 파일: `db.json`(로컬 계정 데이터·비밀번호 해시 — 개인정보라 보내지 않음), `.claude/`(Claude 전용 설정), `__pycache__/`.
