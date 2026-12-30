      // v303: 사용 설명 새로 만듦(사용자 요청 2026-12-30 "사용 설명부분 ui 라든지 그런게 좀 불편하고 별로야. 많이 수정 보완해줘").
      // 한 화면에 다 펼쳐 두던 12단계 글과 따로 뜨던 설명서 창을 합쳐서,
      // 기능별로 눌러서 펼치는 짧은 설명 + 그 화면으로 바로 가는 버튼('처음 시작하기' 묶음은 사용자 요청으로 뺌).
      // 과목(전체·인문논술·수능 국어)을 고르면 그 과목에 맞는 기능만 보여 줌.
      (function setupHelpTab() {
        const HELP_GROUPS = [
          { name: '수업', items: [
            { id: 'record', ic: 'clipboard-check', t: '수업 기록', s: '수업이 끝나면 출결·진도·과제를 한 번에 남겨요.', sub: 'all',
              steps: ['<b>오늘</b> 화면에서 학생 옆이나 위의 <b>수업 기록</b>을 눌러요.', '출석·지각·결석, 오늘 나간 진도, 과제 확인, 새 과제, 메모를 골라요.', '저장하면 바로 학부모 문자도 쓸 수 있어요.'],
              go: 'record', gl: '수업 기록 열기' },
            { id: 'schedule', ic: 'calendar', t: '시간표', s: '매주 수업 시간을 넣고, 이번만 휴강하거나 옮겨요.', sub: 'all',
              steps: ['<b>시간표</b>에서 <b>수업 시간 정하기</b>로 학생마다 요일과 시간을 넣어요.', '주 보기와 달 보기를 바꿔 가며 볼 수 있어요.', '수업을 누르면 <b>이번만 휴강</b>이나 <b>옮기기</b>를 할 수 있어요.'],
              go: 'schedule', gl: '시간표 열기' },
            { id: 'cal', ic: 'calendar-check', t: '휴대폰 캘린더 연동', s: '수업이 구글·삼성·애플 캘린더에 저절로 들어가요.', sub: 'all',
              steps: ['<b>시간표</b> 아래 <b>구글 캘린더 연동</b>에서 <b>연동하기</b>를 눌러요.', '구글 계정을 고르고 허용해요. 구글이 \'확인되지 않은 앱\' 화면을 한 번 보여 주면 <b>고급</b> → <b>이동</b>을 누르면 돼요.', '캘린더에 \'과외 수업\'이 생기고, 시간을 바꾸면 몇 초 안에 캘린더에도 바뀌어요.', '아이폰·아이패드·맥은 연동한 뒤 같은 곳의 <b>아이폰·아이패드·맥 캘린더에서도 보기</b>대로 구글 계정을 추가하면 애플 캘린더 앱에도 떠요.'],
              go: 'cal', gl: '연동하러 가기' },
            { id: 'att', ic: 'check-square', t: '출결과 보강', s: '결석한 수업은 보강 날짜를 잡아 두면 그날 알려 드려요.', sub: 'all',
              steps: ['<b>출결</b>에서 날짜별 기록을 보고 고칠 수 있어요.', '결석한 수업은 <b>시간표</b> 아래 <b>보강 날짜 잡기</b>에서 날짜를 정해요.', '그날 <b>오늘</b> 화면에 보강 수업으로 떠요.'],
              go: 'attendance', gl: '출결 열기' },
            { id: 'prog', ic: 'list-checks', t: '진도와 과제', s: '나갈 진도를 순서대로 넣고, 과제는 마감일로 챙겨요.', sub: 'all',
              steps: ['<b>진도 · 과제</b> 맨 위에서 진도와 과제를 바꿔 봐요.', '진도는 앞으로 나갈 단원이나 기출을 순서대로 넣어 두면 다음 진도가 표시돼요.', '과제는 시작일과 마감일을 넣어요. 마감이 지나면 <b>오늘</b> 화면 \'확인할 과제\'에 떠요.'],
              go: 'progress', gl: '진도 · 과제 열기' },
            { id: 'dday', ic: 'clock', t: '시험 D-day', s: '학생의 시험 날짜를 넣으면 며칠 남았는지 보여요.', sub: 'all',
              steps: ['<b>오늘</b> 화면 아래 <b>시험 D-day</b>에서 <b>추가</b>를 눌러요.', '시험 이름과 날짜를 넣으면 시간표에도 함께 보여요.'],
              go: 'dday', gl: '시험 추가하기' }
          ] },
          { name: '글 · 성적', items: [
            { id: 'essay', ic: 'file-edit', t: '첨삭 분석', s: '학생 글과 첨삭을 넣으면 장단점과 고쳐 쓸 문장을 정리해 줘요.', sub: 'essay',
              steps: ['처음이면 맨 위 <b>예시 보기</b>에서 예시 하나를 골라 어떻게 나오는지 먼저 봐요.', '제시문·문제 사진을 올리거나 글을 붙여 넣고 <b>사진 반영하기</b>를 누르면 제시문 요약과 논제 요구사항을 정리해 줘요. 기울거나 어둡게 찍어도 괜찮아요.', '학생 글과 선생님 첨삭은 붙여 넣거나, 칸 위 <b>사진으로 넣기</b>로 답안·첨삭 사진을 올리면 글자를 읽어 넣어요. 읽은 글은 칸에서 고치고 복사할 수 있어요.', '<b>강점 · 약점 포인트 요약하기</b>를 눌러요. 30초쯤 걸려요.', '결과에서 제시문과 다르게 쓴 문장, 장단점, 고쳐 쓰기가 나와요.'],
              go: 'essay', gl: '첨삭 열기' },
            { id: 'hist', ic: 'line-chart', t: '누적 글 데이터 · 성적표', s: '회차별로 쌓인 글을 보고, 학부모용 성적표를 PDF로 만들어요.', sub: 'essay',
              steps: ['<b>누적 글 데이터</b>에서 회차별 성장과 자주 나온 약점을 봐요.', '<b>맞춤 성적표</b>에서 넣을 항목을 고르고 끌어서 순서를 바꾼 뒤 PDF로 저장하거나 인쇄해요.'],
              go: 'history', gl: '누적 글 데이터 열기' },
            { id: 'score', ic: 'bar-chart-3', t: '성적 데이터 · 성적표', s: '모의고사와 개별 풀이 성적을 넣으면 그래프와 성적표가 만들어져요.', sub: 'kor',
              steps: ['<b>성적 데이터</b>에서 <b>모의고사 입력</b>이나 <b>개별 입력</b>을 골라 넣어요. 왼쪽 위 <b>?</b>에 입력 방법이 있어요.', '원점수·표준점수·백분위·등급을 넣은 만큼 그래프로 보여요.', '성적이 하나라도 있으면 <b>맞춤 성적표</b>로 PDF를 만들 수 있어요.'],
              go: 'history', gl: '성적 데이터 열기' }
          ] },
          { name: '자료', items: [
            { id: 'exams', ic: 'book-open', t: '논술 기출', s: '26개 대학 인문논술 문제와 제시문을 해마다 볼 수 있어요.', sub: 'essay',
              steps: ['<b>기출</b>에서 대학과 학년도를 고르면 그해 문제·제시문이 바로 떠요.', '회차가 여러 개면 위 버튼으로 바꿔 봐요.', '<b>전체 보기</b>로 원래 파일 전체를 열 수 있어요.'],
              go: 'exams', gl: '논술 기출 열기' },
            { id: 'guides', ic: 'file-text', t: '모집요강', s: '대학만 고르면 2028 시행계획과 최근 모집요강이 떠요.', sub: 'essay',
              steps: ['<b>모집요강</b>에서 대학을 골라요.', '2028학년도 시행계획이 먼저 뜨고, 위 버튼으로 2027학년도 모집요강도 볼 수 있어요.', '위 칸에 쪽 번호를 넣으면 그 쪽으로 바로 가요.'],
              go: 'guides', gl: '모집요강 열기' },
            { id: 'kexam', ic: 'book-marked', t: '국어 기출', s: '2017~2027 6월·9월·수능 문제지, 정답, 등급컷을 바로 봐요.', sub: 'kor',
              steps: ['<b>국어 기출</b>에서 학년도와 시험을 골라요.', '문제지와 홀수형 정답, 원점수 등급컷이 함께 떠요.', '아래 질문 칸에 지문이나 선지를 물어보면 AI가 근거를 설명해 줘요.'],
              go: 'exams', gl: '국어 기출 열기' }
          ] },
          { name: '학부모 · 수업료', items: [
            { id: 'sms', ic: 'message-square', t: '학부모 문자', s: '수업 내용과 과제로 문자를 채워 주고, 카톡으로 바로 보내요.', sub: 'all',
              steps: ['<b>문자</b>에서 내 문자 양식을 한 번 저장해 두면 학생 기록이 자동으로 채워져요.', '내용을 고친 뒤 휴대폰에서는 <b>카톡 공유하기</b>, PC에서는 <b>전체 복사하기</b>를 눌러요.'],
              go: 'sms', gl: '문자 열기' },
            { id: 'link', ic: 'users', t: '학부모 보기 링크', s: '진도·과제·출결을 학부모가 읽기만 하는 페이지로 보내요.', sub: 'all',
              steps: ['맨 위 학생 이름(<b>▾</b>)을 눌러 <b>학부모 보기 링크</b>를 골라요.', '링크를 켜고 복사해서 보내요. 링크는 언제든 끌 수 있어요.'],
              go: 'student', gl: '학생 목록 열기' },
            { id: 'consult', ic: 'history', t: '상담 기록', s: '상담 내용과 다음에 연락할 날을 남겨 둬요.', sub: 'all',
              steps: ['<b>상담 기록</b>에 상담 내용과 다음 연락일을 넣어요.', '그날 <b>오늘</b> 화면 \'연락할 일\'에 떠요.'],
              go: 'consult', gl: '상담 기록 열기' },
            { id: 'tuition', ic: 'wallet', t: '수업료', s: '월마다 또는 몇 회마다 받을지 정하면 받을 차례를 알려 드려요.', sub: 'all',
              steps: ['<b>수업료</b>에서 학생마다 받는 방식과 금액을 정해요.', '받으면 <b>수업료 받음</b>을 눌러 날짜와 금액을 남겨요.', '1회 남으면 알려 드리고, 안내 문자도 바로 채울 수 있어요.'],
              go: 'tuition', gl: '수업료 열기' }
          ] },
          { name: '앱 · 계정', items: [
            { id: 'install', ic: 'smartphone', t: '휴대폰에 앱으로 설치', s: '홈 화면에 아이콘을 두고 앱처럼 열어요.', sub: 'all',
              steps: ['<b>더보기</b> → <b>앱 설치</b>를 눌러요. PC에서는 위의 <b>앱 설치</b> 버튼이에요.', '안내대로 하면 홈 화면에 \'학생관리\' 아이콘이 생겨요.'],
              go: 'install', gl: '앱 설치 열기' },
            { id: 'push', ic: 'bell', t: '알림 받기', s: '수업 30분 전, 수업료, 보강, 시험 D-day를 알려 드려요.', sub: 'all',
              steps: ['위의 <b>설정</b>(톱니)을 눌러요.', '<b>알림 받기</b>에서 <b>동의하고 켜기</b>를 눌러요. 켠 기기에만 알림이 가요.'],
              go: 'settings', gl: '설정 열기' },
            { id: 'menu', ic: 'settings', t: '메뉴 정리', s: '안 쓰는 메뉴는 숨겨서 화면을 간단하게 해요.', sub: 'all',
              steps: ['위의 <b>설정</b>(톱니) → <b>메뉴 정리</b>에서 안 쓰는 메뉴를 꺼요.', '꺼도 기록은 지워지지 않고, 다시 켜면 그대로 보여요.'],
              go: 'settings', gl: '설정 열기' },
            { id: 'export', ic: 'download', t: '기록 내려받기', s: '모든 학생 기록을 엑셀 파일로 받아 따로 보관해요.', sub: 'all',
              steps: ['위의 <b>설정</b>(톱니) → <b>학생 기록 내려받기</b>를 눌러요.', '출결·과제·진도·상담·수업료가 엑셀 파일(.xlsx)로 저장돼요.'],
              go: 'settings', gl: '설정 열기' },
            { id: 'notice', ic: 'megaphone', t: '공지와 건의', s: '새 소식을 보고, 불편한 점이나 바라는 기능을 보내요.', sub: 'all',
              steps: ['위의 확성기 버튼에서 공지를 봐요.', '<b>더보기</b> → <b>건의사항</b>으로 불편한 점이나 바라는 기능을 보내 주세요. PC에서는 오른쪽 아래 편지 버튼이에요.'],
              go: 'suggest', gl: '건의 보내기' }
          ] }
        ];
        const HELP_FAQ = [
          { q: '다른 기기에서도 기록이 보이나요?', a: '네. 기록은 계정에 저장돼서, 휴대폰·태블릿·PC 어디서든 같은 아이디로 로그인하면 그대로 보여요.' },
          { q: '쓰던 글이 날아가지 않나요?', a: '첨삭·문자 칸에 쓰던 글은 새로고침해도 남아 있어요. 바로 저장하고 싶으면 <b>더보기</b> → <b>지금 저장</b>을 눌러요.' },
          { q: '학생을 지우려면 어떻게 하나요?', a: '맨 위 학생 이름(<b>▾</b>)을 눌러 목록에서 그 학생 옆 <b>✕</b>를 눌러요. 지우기 전에 한 번 더 물어봐요.' },
          { q: '국어 학생인데 첨삭 메뉴가 안 보여요.', a: '과목에 맞는 메뉴만 보여요. 인문논술 학생은 첨삭·누적 글 데이터·논술 기출, 수능 국어 학생은 성적 데이터·국어 기출이 나와요.' },
          { q: '오류가 나거나 화면이 이상해요.', a: '<b>더보기</b> → <b>건의사항</b>으로 어떤 화면에서 무엇을 눌렀는지 알려 주시면 빨리 고칠게요.' }
        ];
        const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        let helpSub = '';
        const activeSub = () => {
          const stu = (typeof getActiveStudent === 'function') ? getActiveStudent() : null;
          if (!stu) return 'all';
          return String(stu.subject || '').includes('국어') ? 'kor' : 'essay';
        };
        function helpGo(go) {
          const click = (id) => { const el = document.getElementById(id); if (el) el.click(); };
          const scrollTo = (id) => setTimeout(() => { const el = document.getElementById(id); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150);
          if (go === 'record') { switchTab('today'); setTimeout(() => click('todayRecordBtn'), 60); return; }
          if (go === 'dday') { switchTab('today'); setTimeout(() => click('todayDdayAddBtn'), 60); return; }
          if (go === 'cal') { switchTab('schedule'); scrollTo('calSyncPanel'); return; }
          if (go === 'student') { window.scrollTo(0, 0); click('studentDropdownBtn'); return; }
          if (go === 'settings') { click('openDevSettingsBtn'); return; }
          if (go === 'install') { click('openInstallModalBtn'); return; }
          if (go === 'suggest') { click('openSuggestionBtn'); return; }
          switchTab(go);
        }
        function renderHelp() {
          const root = document.getElementById('helpRoot');
          if (!root) return;
          if (!helpSub) helpSub = activeSub();
          const openIds = new Set(Array.from(root.querySelectorAll('details.hp-item[open]')).map(d => d.dataset.id));
          const chip = (k, label) => `<button type="button" class="hp-chip${helpSub === k ? ' is-on' : ''}" data-hp-sub="${k}" aria-pressed="${helpSub === k}">${label}</button>`;
          const item = (it) => `<details class="hp-item" data-id="${it.id}"${openIds.has(it.id) ? ' open' : ''}>
              <summary><span class="hp-ic"><i data-lucide="${it.ic}" class="w-4 h-4"></i></span><span class="hp-tx"><b>${esc(it.t)}</b><span>${esc(it.s)}</span></span><span class="hp-chev" aria-hidden="true"></span></summary>
              <div class="hp-body"><ol>${it.steps.map(s => `<li>${s}</li>`).join('')}</ol><button type="button" class="hp-go" data-hp-go="${it.go}">${esc(it.gl)}</button></div>
            </details>`;
          const groups = HELP_GROUPS.map(g => {
            const its = g.items.filter(it => helpSub === 'all' || it.sub === 'all' || it.sub === helpSub);
            return its.length ? `<div class="hp-group"><p class="hp-glabel">${esc(g.name)}</p><div class="hp-list">${its.map(item).join('')}</div></div>` : '';
          }).join('');
          root.innerHTML = `
            <div class="hp-card hp-head">
              <h2>사용 설명</h2>
              <p>궁금한 기능을 눌러 보세요. 아래 버튼을 누르면 그 화면으로 바로 가요.</p>
              <div class="hp-chips" role="group" aria-label="과목 고르기">${chip('all', '전체')}${chip('essay', '인문논술')}${chip('kor', '수능 국어')}</div>
            </div>
            <div class="hp-card">
              <h3>기능별로 찾아보기</h3>
              ${groups}
            </div>
            <div class="hp-card">
              <h3>자주 묻는 질문</h3>
              <div class="hp-list">${HELP_FAQ.map((f, i) => `<details class="hp-item hp-faq" data-id="faq${i}"${openIds.has('faq' + i) ? ' open' : ''}><summary><span class="hp-tx"><b>${esc(f.q)}</b></span><span class="hp-chev" aria-hidden="true"></span></summary><div class="hp-body"><p>${f.a}</p></div></details>`).join('')}</div>
            </div>
            <div class="hp-card hp-foot">
              <span>찾는 설명이 없으면 알려 주세요.</span>
              <button type="button" class="hp-go" data-hp-go="suggest">건의 보내기</button>
            </div>`;
          if (typeof safeIcons === 'function') safeIcons();
        }
        document.addEventListener('click', (e) => {
          const t = e.target;
          if (!t || !t.closest) return;
          const subBtn = t.closest('#helpRoot [data-hp-sub]');
          if (subBtn) { helpSub = subBtn.dataset.hpSub; renderHelp(); return; }
          const goBtn = t.closest('#helpRoot [data-hp-go]');
          if (goBtn) { helpGo(goBtn.dataset.hpGo); return; }
        });
        // 사용 설명 화면이 열릴 때마다 새로 그림(그동안 한 일이 ✓로 바뀌고, 과목은 지금 고른 학생 기준으로 돌아감)
        const panel = document.getElementById('tab-guide');
        if (panel && typeof MutationObserver === 'function') {
          new MutationObserver((recs) => {
            const opened = recs.some(r => /(^|\s)hidden(\s|$)/.test(r.oldValue || ''));
            if (opened && !panel.classList.contains('hidden')) { helpSub = ''; renderHelp(); }
          }).observe(panel, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderHelp); else renderHelp();
        window.smRenderHelp = renderHelp;
      })();
