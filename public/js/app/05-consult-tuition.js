    // 상담 기록: stu.consults = [{ id, date, who, how, body, next, nextDate, doneNext }]
    function renderConsultTab() {
      const listEl = document.getElementById('consultList');
      if (!listEl) return;
      const dIn = document.getElementById('csDate');
      if (dIn && !dIn.value) dIn.value = tdLocalDate(new Date());
      const stu = getActiveStudent();
      if (!stu) { listEl.innerHTML = '<p class="text-center py-8 text-sm text-slate-400">먼저 학생을 추가해 주세요.</p>'; return; }
      const items = [...(Array.isArray(stu.consults) ? stu.consults : [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));
      if (!items.length) { listEl.innerHTML = `<p class="text-center py-8 text-sm text-slate-400">${escapeHtml(stu.name)} 학생 상담 기록이 아직 없어요.</p>`; return; }
      const today = tdLocalDate(new Date());
      listEl.innerHTML = `<div class="ap-rows">${items.map(c => {
        const nextDue = c.nextDate && !c.doneNext && c.nextDate <= today;
        return `<div class="ap-row" style="align-items:flex-start">
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-sm font-bold text-slate-900">${apMd(c.date)}</span>
                <span class="ap-tag">${escapeHtml(c.who || '학부모')}</span>
                <span class="ap-tag">${escapeHtml(c.how || '전화')}</span>
              </div>
              <p class="text-sm text-slate-700 mt-1.5 whitespace-pre-wrap" style="overflow-wrap:anywhere">${escapeHtml(c.body || '')}</p>
              ${c.next || c.nextDate ? `<div class="mt-2 flex items-center gap-2 flex-wrap">
                  <span class="ap-tag ${c.doneNext ? 'is-ok' : (nextDue ? 'is-due' : '')}">${c.doneNext ? '연락함' : (c.nextDate ? `${apMd(c.nextDate)} 연락` : '할 일')}</span>
                  ${c.next ? `<span class="text-xs text-slate-600">${escapeHtml(c.next)}</span>` : ''}
                  ${c.nextDate && !c.doneNext ? `<button type="button" data-cs-done="${escapeHtml(c.id)}" class="text-xs font-semibold text-indigo-600 hover:underline">연락했어요</button>` : ''}
                </div>` : ''}
            </div>
            <button type="button" data-cs-del="${escapeHtml(c.id)}" class="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="삭제" aria-label="삭제"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>`;
      }).join('')}</div>`;
      safeIcons();
    }
    function consultFollowUps() {
      const today = tdLocalDate(new Date());
      const out = [];
      (state.students || []).forEach(s => (Array.isArray(s.consults) ? s.consults : []).forEach(c => {
        if (c && c.nextDate && !c.doneNext && c.nextDate <= today) out.push({ s, c });
      }));
      return out.sort((a, b) => String(a.c.nextDate).localeCompare(String(b.c.nextDate)));
    }

    // 수업료: stu.tuition = { mode: 'month'|'count', amount, payDay, count, since }, stu.payments = [{ id, period, amount, paidAt }]
    // 고친 점(사용자 요청 2026-12-13 "수강료 오류 많던데"): 31일 같은 날은 짧은 달엔 그달 마지막 날로, 지난달 안 받은 것도 이어서 알려 줌,
    // 횟수마다는 받은 묶음 수 × 횟수에서 들은 수업을 빼서 남은 횟수를 셈(늦게 받아도 넘긴 수업이 사라지지 않음).
    function tuCfg(s) {
      const t = s && s.tuition;
      if (!t || !(Number(t.amount) > 0)) return null;
      return { mode: t.mode === 'count' ? 'count' : 'month', amount: Math.round(Number(t.amount)), payDay: Math.min(31, Math.max(1, Number(t.payDay) || 1)), count: Math.min(40, Math.max(1, Number(t.count) || 4)), since: /^\d{4}-\d{2}-\d{2}$/.test(String(t.since || '')) ? String(t.since) : '' };
    }
    function tuMonthKey(d) { const x = d || new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; }
    function tuMonthAdd(key, n) { const m = String(key).match(/^(\d{4})-(\d{2})$/); if (!m) return key; return tuMonthKey(new Date(Number(m[1]), Number(m[2]) - 1 + n, 1)); }
    function tuMonthLabel(key) {
      const m = String(key || '').match(/^(\d{4})-(\d{2})$/);
      if (!m) return '';
      return Number(m[1]) === new Date().getFullYear() ? `${Number(m[2])}월` : `${m[1]}년 ${Number(m[2])}월`;
    }
    function tuPayDayIn(cfg, d) { const x = d || new Date(); return Math.min(cfg.payDay, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()); }
    function tuWon(n) { return (Number(n) || 0).toLocaleString('ko-KR') + '원'; }
    function tuIsLesson(a) { return a && ['출석', '지각', '보강'].includes(a.status) && /^\d{4}-\d{2}-\d{2}/.test(String(a.date || '')); }
    function tuStatus(s) {
      const cfg = tuCfg(s);
      if (!cfg) return null;
      const pays = Array.isArray(s.payments) ? s.payments.filter(x => x && typeof x === 'object') : [];
      const now = new Date();
      if (cfg.mode === 'month') {
        const cur = tuMonthKey(now);
        const paidKeys = new Set(pays.filter(x => /^\d{4}-\d{2}$/.test(String(x.period || ''))).map(x => x.period));
        // 언제부터 셀지: 정한 날 → 없으면 가장 먼저 받은 달 → 없으면 이번 달 (예전 달을 지어내 밀렸다고 하지 않음)
        let start = cfg.since ? cfg.since.slice(0, 7) : ([...paidKeys].sort()[0] || cur);
        if (start > cur) start = cur;
        if (start < tuMonthAdd(cur, -11)) start = tuMonthAdd(cur, -11);
        const dayNow = tuPayDayIn(cfg, now);
        const curDue = now.getDate() >= dayNow;
        const owed = [];
        for (let k = start; k <= cur; k = tuMonthAdd(k, 1)) {
          if (paidKeys.has(k)) continue;
          if (k < cur || curDue) owed.push(k);
        }
        if (owed.length) {
          const text = owed.length === 1
            ? (owed[0] === cur ? `${dayNow}일부터 받을 차례` : `${tuMonthLabel(owed[0])}분 아직 안 받음`)
            : `${owed.length}달 밀림 · ${tuMonthLabel(owed[0])}분부터`;
          return { cfg, state: 'due', text, owed, nextKey: owed[0], left: cfg.amount * owed.length };
        }
        if (paidKeys.has(cur)) {
          const p = pays.filter(x => x.period === cur).sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt)))[0];
          return { cfg, state: 'paid', text: `${apMd(p.paidAt)} 받음`, pay: p, owed, nextKey: tuMonthAdd(cur, 1), left: 0 };
        }
        return { cfg, state: 'soon', text: `${now.getMonth() + 1}월 ${dayNow}일 예정`, owed, nextKey: cur, left: cfg.amount };
      }
      // 횟수마다(사용자 요청 2026-12-13 "수업을 더 했는데 수업료를 더 못 받게 되어있는게 어딨어"):
      // 1회 값 = 금액 ÷ 횟수. 받은 수업 수(받은 기록마다 lessons, 예전 기록은 정한 횟수)보다 더 한 수업은 1회 값 × 더 한 횟수만큼 받을 돈이 쌓임.
      const countPays = pays.filter(x => x.period === 'count');
      const firstPaid = countPays.map(x => String(x.paidAt || '')).filter(Boolean).sort()[0] || '';
      const anchor = cfg.since && (!firstPaid || cfg.since <= firstPaid) ? cfg.since : firstPaid;
      const taken = (s.attendance || []).filter(a => tuIsLesson(a) && (!anchor || String(a.date).slice(0, 10) >= anchor)).length;
      const unit = cfg.amount / cfg.count;
      const paidLessons = countPays.reduce((n, p) => n + (Number(p.lessons) > 0 ? Math.round(Number(p.lessons)) : cfg.count), 0);
      const over = taken - paidLessons;
      if (over > 0) {
        return { cfg, state: 'due', text: `수업 ${over}회분 아직 안 받음`, n: taken, over, remaining: 0, left: Math.round(unit * over) };
      }
      if (!countPays.length) {
        return { cfg, state: 'soon', text: '아직 수업 전', n: taken, over: 0, remaining: 0, left: 0 };
      }
      const remaining = -over;
      if (remaining === 0) {
        return { cfg, state: 'soon', text: '받은 수업 다 함 · 다음 수업부터 쌓임', n: taken, over: 0, remaining: 0, left: 0 };
      }
      return { cfg, state: remaining <= 1 ? 'soon' : 'paid', text: `미리 받은 수업 ${remaining}회 남음`, n: taken, over: 0, remaining, left: 0 };
    }
    function tuModeText(cfg) { return cfg.mode === 'month' ? `월 ${tuWon(cfg.amount)} · 매월 ${cfg.payDay}일` : (Number(cfg.count) > 1 ? `${cfg.count}회 ${tuWon(cfg.amount)} · 1회 ${tuWon(Math.round(cfg.amount / cfg.count))}` : `1회 ${tuWon(cfg.amount)}`); }
    function renderTuitionTab() {
      const listEl = document.getElementById('tuStudentList');
      if (!listEl) return;
      const now = new Date();
      const key = tuMonthKey(now);
      const students = state.students || [];
      const title = document.getElementById('tuMonthTitle');
      if (title) title.textContent = `${now.getMonth() + 1}월 수업료`;
      let expect = 0, got = 0, owe = 0;
      students.forEach(s => {
        const st = tuStatus(s);
        (Array.isArray(s.payments) ? s.payments : []).forEach(p => { if (p && String(p.paidAt || '').startsWith(key)) got += Number(p.amount) || 0; });
        if (!st) return;
        // v269: '받을 차례'인 돈만 더함(아직 받을 날이 안 된 달은 빼서 실제 밀린 돈만 보이게)
        if (st.state === 'due') { owe++; expect += Number(st.left) || 0; }
      });
      const sum = document.getElementById('tuSummary');
      if (sum) sum.innerHTML = `<div><dt>받을 차례인 금액</dt><dd>${tuWon(expect)}</dd></div>
        <div class="is-in"><dt>이번 달 받은 금액</dt><dd>${tuWon(got)}</dd></div>
        <div class="${owe ? 'is-out' : ''}"><dt>받을 차례</dt><dd>${owe}명</dd></div>`;
      // v269: 최근 6달 받은 금액(모든 학생 합계, 받은 날 기준)
      const byMonth = document.getElementById('tuByMonth');
      if (byMonth) {
        const months = [];
        for (let i = 5; i >= 0; i--) months.push(tuMonthAdd(key, -i));
        const tot = {};
        students.forEach(s => (Array.isArray(s.payments) ? s.payments : []).forEach(p => { const k = String((p && p.paidAt) || '').slice(0, 7); if (tot[k] !== undefined || months.includes(k)) tot[k] = (tot[k] || 0) + (Number(p.amount) || 0); }));
        const max = Math.max(1, ...months.map(k => tot[k] || 0));
        byMonth.innerHTML = `<div class="text-xs font-semibold text-slate-500 mb-1.5">최근 6달 받은 금액</div><div class="grid grid-cols-6 gap-1.5 items-end">${months.map(k => `<div class="flex flex-col items-center gap-1 min-w-0"><div class="text-[10px] text-slate-500 whitespace-nowrap">${(tot[k] || 0) ? Math.round((tot[k] || 0) / 10000).toLocaleString('ko-KR') + '만' : '-'}</div><div class="w-full rounded-md bg-indigo-500/80" style="height:${Math.max(3, Math.round(48 * (tot[k] || 0) / max))}px"></div><div class="text-[10px] text-slate-600">${Number(k.slice(5))}월</div></div>`).join('')}</div>`;
      }
      if (!students.length) { listEl.innerHTML = '<p class="text-center py-6 text-sm text-slate-400">먼저 학생을 추가해 주세요.</p>'; }
      else {
        listEl.innerHTML = `<div class="ap-rows">${students.map(s => {
          const st = tuStatus(s);
          const active = s.id === state.activeStudentId;
          if (!st) return `<div class="ap-row">
              <div class="flex-1 min-w-0"><div class="ap-row-t truncate">${escapeHtml(s.name)}</div><div class="ap-row-sub">수업료를 아직 정하지 않았어요</div></div>
              <button type="button" data-tu-set="${escapeHtml(s.id)}" class="shrink-0 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">정하기</button>
            </div>`;
          const tag = st.state === 'paid' ? 'is-ok' : (st.state === 'due' ? 'is-due' : 'is-soon');
          return `<div class="ap-row tu-row ${active ? 'is-next' : ''}">
              <button type="button" data-tu-set="${escapeHtml(s.id)}" class="flex-1 min-w-0 text-left">
                <div class="ap-row-t truncate">${escapeHtml(s.name)}</div>
                <div class="ap-row-sub">${escapeHtml(tuModeText(st.cfg))}</div>
              </button>
              <span class="ap-tag ${tag}">${escapeHtml(st.text)}</span>
              ${st.state === 'due' ? `<button type="button" data-tu-sms="${escapeHtml(s.id)}" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">안내 문자</button>` : ''}
              ${st.cfg.mode === 'month' && st.state === 'paid' && !st.owed.length
                ? `<button type="button" data-tu-undo="${escapeHtml(s.id)}" class="shrink-0 px-2.5 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 text-xs font-semibold">되돌리기</button><button type="button" data-tu-pay="${escapeHtml(s.id)}" class="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold" title="다음 달 수업료를 미리 받은 걸로 적어요">${escapeHtml(tuMonthLabel(st.nextKey))}분 미리</button>`
                : `<button type="button" data-tu-pay="${escapeHtml(s.id)}" class="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">받음</button>`}
            </div>`;
        }).join('')}</div>`;
      }
      // 고른 학생의 설정과 받은 기록
      const stu = getActiveStudent();
      const setTitle = document.getElementById('tuSetTitle');
      const histTitle = document.getElementById('tuHistTitle');
      const hist = document.getElementById('tuHistory');
      const form = document.getElementById('tuSettingForm');
      if (setTitle) setTitle.textContent = stu ? `${stu.name} 학생 수업료 정하기` : '수업료 정하기';
      if (histTitle) histTitle.textContent = stu ? `${stu.name} 학생 받은 기록` : '받은 기록';
      if (form && (form.dataset.sid !== String((stu && stu.id) || '') || form.dataset.fresh === '1')) {
        // 고른 학생이 바뀌었거나 방금 저장했을 때만 칸을 다시 채움 (적던 금액이 '받음' 누를 때 지워지지 않게)
        form.dataset.sid = String((stu && stu.id) || '');
        form.dataset.fresh = '';
        const t = (stu && stu.tuition) || {};
        const mode = t.mode === 'count' ? 'count' : 'month';
        form.querySelectorAll('input[name="tuMode"]').forEach(r => { r.checked = r.value === mode; });
        document.getElementById('tuAmount').value = t.amount ? String(t.amount) : '';
        document.getElementById('tuPayDay').value = t.payDay ? String(t.payDay) : '';
        document.getElementById('tuCount').value = t.count ? String(t.count) : '';
        tuModeUi(mode);
      }
      if (hist) {
        const pays = stu ? [...(Array.isArray(stu.payments) ? stu.payments : [])].sort((a, b) => String(b.paidAt).localeCompare(String(a.paidAt))) : [];
        hist.innerHTML = pays.length ? `<div class="ap-rows">${pays.slice(0, 24).map(p => `<div class="ap-row">
            <div class="flex-1 min-w-0"><div class="ap-row-t">${tuWon(p.amount)}</div><div class="ap-row-sub">${apMd(p.paidAt)} 받음 · ${p.period === 'count' ? `수업 ${Number(p.lessons) > 0 ? Math.round(Number(p.lessons)) : (tuCfg(stu) ? tuCfg(stu).count : '')}회분` : `${tuMonthLabel(p.period)}분`}</div></div>
            <button type="button" data-tu-del="${escapeHtml(p.id)}" class="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="삭제" aria-label="삭제"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>`).join('')}</div>` : `<p class="text-center py-6 text-sm text-slate-400">${stu ? '아직 받은 기록이 없어요.' : '먼저 학생을 추가해 주세요.'}</p>`;
      }
      safeIcons();
    }
    function tuModeUi(mode) {
      const isCount = mode === 'count';
      const dw = document.getElementById('tuDayWrap'), cw = document.getElementById('tuCountWrap'), hint = document.getElementById('tuModeHint');
      if (dw) dw.classList.toggle('hidden', isCount);
      if (cw) cw.classList.toggle('hidden', !isCount);
      if (hint) hint.textContent = isCount ? '출결에 출석·지각·보강으로 적은 수업을 세요. 수업할 때마다 1회 값(금액 ÷ 횟수)이 받을 돈에 쌓여요.' : '달이 바뀌면 새로 받을 차례가 돼요.';
    }
    // 앱 안 확인 창 (브라우저 confirm 대신: 설치한 앱·미리보기에서도 막히지 않음)
    function appConfirm(message, okLabel = '확인') {
      return new Promise(resolve => {
        const wrap = document.createElement('div');
        wrap.setAttribute('role', 'dialog');
        wrap.setAttribute('aria-modal', 'true');
        wrap.style.cssText = 'position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)';
        const box = document.createElement('div');
        box.style.cssText = 'width:100%;max-width:360px;background:#fff;border-radius:18px;box-shadow:0 20px 50px rgba(15,23,42,.25);padding:20px';
        const msg = document.createElement('p');
        msg.style.cssText = 'margin:0 0 16px;font-size:15px;line-height:1.55;color:#0f172a;font-weight:600;word-break:keep-all;white-space:pre-line';
        msg.textContent = message;
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
        const mk = (label, primary) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.style.cssText = 'min-height:42px;padding:0 16px;border-radius:12px;font-size:14px;font-weight:700;border:1px solid ' + (primary ? '#7c3aed;background:#7c3aed;color:#fff' : '#e2e8f0;background:#fff;color:#334155');
          return b;
        };
        const no = mk('취소', false), yes = mk(okLabel, true);
        row.append(no, yes); box.append(msg, row); wrap.append(box);
        const done = v => { document.removeEventListener('keydown', onKey, true); wrap.remove(); resolve(v); };
        const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
        no.addEventListener('click', () => done(false));
        yes.addEventListener('click', () => done(true));
        wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(wrap);
        yes.focus();
      });
    }
    // 버튼 여러 개 중 고르기(v282). 바깥을 누르거나 Esc면 null
    function appChoose(message, choices) {
      return new Promise(resolve => {
        const wrap = document.createElement('div');
        wrap.setAttribute('role', 'dialog');
        wrap.setAttribute('aria-modal', 'true');
        wrap.style.cssText = 'position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)';
        const box = document.createElement('div');
        box.style.cssText = 'width:100%;max-width:380px;max-height:90vh;overflow-y:auto;background:#fff;border-radius:18px;box-shadow:0 20px 50px rgba(15,23,42,.25);padding:20px';
        const msg = document.createElement('p');
        msg.style.cssText = 'margin:0 0 16px;font-size:15px;line-height:1.55;color:#0f172a;font-weight:600;word-break:keep-all;white-space:pre-line';
        msg.textContent = message;
        const col = document.createElement('div');
        col.style.cssText = 'display:grid;gap:8px';
        const done = v => { document.removeEventListener('keydown', onKey, true); wrap.remove(); resolve(v); };
        const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
        choices.forEach(c => {
          const b = document.createElement('button');
          b.type = 'button';
          b.style.cssText = 'text-align:left;min-height:46px;padding:10px 14px;border-radius:12px;font-size:14px;font-weight:700;border:1px solid ' + (c.primary ? '#7c3aed;background:#7c3aed;color:#fff' : '#e2e8f0;background:#fff;color:#334155');
          b.textContent = c.label;
          if (c.sub) { const sm = document.createElement('div'); sm.textContent = c.sub; sm.style.cssText = 'font-size:12px;font-weight:500;opacity:.8;margin-top:2px'; b.appendChild(sm); }
          b.addEventListener('click', () => done(c.key));
          col.appendChild(b);
        });
        box.append(msg, col); wrap.append(box);
        wrap.addEventListener('click', e => { if (e.target === wrap) done(null); });
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(wrap);
      });
    }
    // v269: '받음'을 누르면 받은 금액·날짜(횟수마다는 수업 수도)를 확인하고 고칠 수 있게(할인·일부만 받은 경우, 늦게 적는 경우)
    function tuPayDialog({ title, amount, date, lessons, unit }) {
      return new Promise(resolve => {
        const wrap = document.createElement('div');
        wrap.setAttribute('role', 'dialog');
        wrap.setAttribute('aria-modal', 'true');
        wrap.style.cssText = 'position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.45)';
        const box = document.createElement('div');
        box.style.cssText = 'width:100%;max-width:380px;max-height:90vh;overflow-y:auto;background:#fff;border-radius:18px;box-shadow:0 20px 50px rgba(15,23,42,.25);padding:20px';
        const inp = 'width:100%;min-height:42px;border:1px solid #cbd5e1;border-radius:10px;padding:0 12px;font-size:15px;box-sizing:border-box';
        const lab = 'display:block;font-size:12px;font-weight:600;color:#64748b;margin:10px 0 4px';
        box.innerHTML = `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px"><p style="margin:0;font-size:15px;line-height:1.5;color:#0f172a;font-weight:700;word-break:keep-all"></p><button type="button" data-x aria-label="닫기" style="flex:none;width:32px;height:32px;border:0;background:#f1f5f9;border-radius:10px;font-size:18px;line-height:1;color:#475569">×</button></div>`
          + (lessons != null ? `<label style="${lab}">수업 몇 회분</label><input data-l type="number" min="1" max="200" inputmode="numeric" style="${inp}" />` : '')
          + `<label style="${lab}">받은 금액 (원)</label><input data-a type="number" min="0" step="1" inputmode="numeric" style="${inp}" />`
          + `<label style="${lab}">받은 날</label><input data-d type="date" style="${inp}" />`
          + `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button type="button" data-no style="min-height:42px;padding:0 16px;border-radius:12px;font-size:14px;font-weight:700;border:1px solid #e2e8f0;background:#fff;color:#334155">취소</button><button type="button" data-ok style="min-height:42px;padding:0 16px;border-radius:12px;font-size:14px;font-weight:700;border:1px solid #7c3aed;background:#7c3aed;color:#fff">받음으로 적기</button></div>`;
        box.querySelector('p').textContent = title;
        const aEl = box.querySelector('[data-a]'), dEl = box.querySelector('[data-d]'), lEl = box.querySelector('[data-l]');
        aEl.value = String(Math.round(Number(amount) || 0));
        dEl.value = date;
        if (lEl) {
          lEl.value = String(lessons);
          lEl.addEventListener('input', () => { const n = Math.round(Number(lEl.value)); if (n > 0 && unit > 0) aEl.value = String(Math.round(unit * n)); });
        }
        wrap.append(box);
        const done = v => { document.removeEventListener('keydown', onKey, true); wrap.remove(); resolve(v); };
        const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
        box.querySelector('[data-x]').addEventListener('click', () => done(null));
        box.querySelector('[data-no]').addEventListener('click', () => done(null));
        box.querySelector('[data-ok]').addEventListener('click', () => {
          const a = Math.round(Number(aEl.value));
          const d = String(dEl.value || '');
          const l = lEl ? Math.round(Number(lEl.value)) : null;
          if (!(a >= 0) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) { showToast('금액과 받은 날을 확인해 주세요.', 'warning'); return; }
          if (lEl && !(l >= 1 && l <= 200)) { showToast('수업 횟수를 1회 이상으로 넣어 주세요.', 'warning'); return; }
          done({ amount: a, date: d, lessons: l });
        });
        wrap.addEventListener('click', e => { if (e.target === wrap) done(null); });
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(wrap);
        aEl.focus();
      });
    }
    async function tuMarkPaid(sid) {
      const s = (state.students || []).find(x => x.id === sid);
      const cfg = tuCfg(s);
      if (!s || !cfg) return;
      const st = tuStatus(s);
      if (!Array.isArray(s.payments)) s.payments = [];
      const today = tdLocalDate(new Date());
      if (cfg.mode === 'count') {
        // 더 한 수업이 있으면 그 횟수만큼(1회 값 × 횟수), 없으면 다음 묶음을 미리 받은 걸로 적음
        const over = (st && st.over) || 0;
        const unit = cfg.amount / cfg.count;
        const r = await tuPayDialog({
          title: over > 0 ? `${s.name} 학생 · 더 한 수업 ${over}회분 (1회 ${tuWon(Math.round(unit))})` : `${s.name} 학생 · 더 한 수업이 없어요. 다음 수업을 미리 받은 걸로 적어요.`,
          amount: over > 0 ? st.left : cfg.amount, date: today, lessons: over > 0 ? over : cfg.count, unit
        });
        if (!r) return;
        const lessons = r.lessons, amount = r.amount;
        if (!cfg.since && !s.payments.some(p => p && p.period === 'count')) s.tuition.since = today;
        s.payments.push({ id: 'pay-' + Date.now(), period: 'count', lessons, amount, paidAt: r.date });
        saveState();
        renderTuitionTab();
        showToast(`${s.name} 학생 수업 ${lessons}회분 ${tuWon(amount)}을 받음으로 적었어요.`, 'success');
        return;
      }
      const period = (st && st.nextKey) || tuMonthKey(new Date());
      if (s.payments.some(p => p.period === period)) return;
      const r = await tuPayDialog({ title: `${s.name} 학생 · ${tuMonthLabel(period)}분 수업료`, amount: cfg.amount, date: today, lessons: null });
      if (!r) return;
      if (s.payments.some(p => p.period === period)) return;
      s.payments.push({ id: 'pay-' + Date.now(), period, amount: r.amount, paidAt: r.date });
      saveState();
      renderTuitionTab();
      showToast(`${s.name} 학생 ${tuMonthLabel(period)}분 수업료 ${tuWon(r.amount)}을 받음으로 적었어요.`, 'success');
    }
    function tuSms(sid) {
      const s = (state.students || []).find(x => x.id === sid);
      const cfg = tuCfg(s);
      if (!s || !cfg) return;
      tdSelectStudent(s.id);
      switchTab('sms');
      const st = tuStatus(s);
      const owed = (st && st.owed && st.owed.length) ? st.owed : [tuMonthKey(new Date())];
      const monthText = owed.length > 1
        ? `${tuMonthLabel(owed[0])}부터 ${tuMonthLabel(owed[owed.length - 1])}까지 ${owed.length}달 수업료 ${tuWon(cfg.amount * owed.length)}`
        : `${tuMonthLabel(owed[0])} 수업료 ${tuWon(cfg.amount)}`;
      const body = cfg.mode === 'month'
        ? `안녕하세요, ${s.name} 학생 과외 선생님입니다.\n${monthText} 안내드립니다.\n편하실 때 보내 주시면 감사하겠습니다.`
        : (st && st.over > 0
          ? `안녕하세요, ${s.name} 학생 과외 선생님입니다.\n수업 ${st.over}회분 수업료 ${tuWon(st.left)}(1회 ${tuWon(Math.round(cfg.amount / cfg.count))}) 안내드립니다.\n편하실 때 보내 주시면 감사하겠습니다.`
          : `안녕하세요, ${s.name} 학생 과외 선생님입니다.\n다음 ${cfg.count}회 수업료 ${tuWon(cfg.amount)} 안내드립니다.\n편하실 때 보내 주시면 감사하겠습니다.`);
      const el = document.getElementById('smsBodyInput');
      if (el) { el.value = body; el.dispatchEvent(new Event('input', { bubbles: true })); }
      if (typeof updateSmsLinkAndCount === 'function') updateSmsLinkAndCount();
      showToast('수업료 안내 문자를 채웠어요. 내용을 보고 보내 주세요.', 'info');
    }

    function initExtraFeatures() {
      document.querySelectorAll('#tab-guide [data-guide-go]').forEach(b => b.addEventListener('click', () => {
        const go = b.dataset.guideGo;
        if (go === 'student') { window.scrollTo(0, 0); const sb = document.getElementById('studentDropdownBtn'); if (sb) sb.click(); return; }
        if (go === 'export') { const ds = document.getElementById('openDevSettingsBtn'); if (ds) ds.click(); return; }
        switchTab(go);
      }));
      { const _c = document.getElementById('closeMakeupPlanBtn'); if (_c) _c.onclick = () => tdCloseModal('makeupPlanModal'); }
      { const _s = document.getElementById('mpSaveBtn'); if (_s) _s.onclick = () => saveMakeupPlan(false); }
      { const _x = document.getElementById('mpCancelBtn'); if (_x) _x.onclick = () => saveMakeupPlan(true); }
      const _schBtn = document.getElementById('scheduleEditBtn');
      if (_schBtn) _schBtn.onclick = () => openScheduleEditor();
      document.getElementById('attStatusInput')?.addEventListener('change', mkSyncAddForm);
      document.getElementById('editAttStatus')?.addEventListener('change', (e) => {
        const w = document.getElementById('editAttMakeupWrap');
        const stu = getActiveStudent();
        const id = document.getElementById('editAttId').value;
        const rec = stu && (stu.attendance || []).find(a => a.id === id);
        if (e.target.value === '보강') mkFillSelect(document.getElementById('editAttMakeupFor'), stu, id, rec && rec.makeupFor || '');
        if (w) w.classList.toggle('hidden', e.target.value !== '보강');
      });
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
      on('todayDdayAddBtn', openDdayModal);
      on('closeDdayBtn', () => tdCloseModal('ddayModal'));
      on('ddSaveBtn', saveDday);
      const ddm = document.getElementById('ddayModal');
      if (ddm) ddm.addEventListener('click', (e) => { if (e.target === ddm) tdCloseModal('ddayModal'); });

      document.getElementById('addConsultForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        const body = document.getElementById('csBody').value.trim();
        if (!body) return;
        if (!Array.isArray(stu.consults)) stu.consults = [];
        stu.consults.push({
          id: 'cs-' + Date.now(),
          date: document.getElementById('csDate').value || tdLocalDate(new Date()),
          who: document.getElementById('csWho').value,
          how: document.getElementById('csHow').value,
          body: body.slice(0, 2000),
          next: document.getElementById('csNext').value.trim().slice(0, 200),
          nextDate: document.getElementById('csNextDate').value,
          doneNext: false
        });
        ['csBody', 'csNext', 'csNextDate'].forEach(id => { document.getElementById(id).value = ''; });
        saveState();
        renderConsultTab();
        showToast('상담 기록을 남겼어요.', 'success');
      });
      document.getElementById('consultList')?.addEventListener('click', (e) => {
        const stu = getActiveStudent();
        if (!stu || !Array.isArray(stu.consults)) return;
        const del = e.target.closest('[data-cs-del]');
        if (del) {
          if (!confirm('이 상담 기록을 지울까요?')) return;
          stu.consults = stu.consults.filter(c => c.id !== del.dataset.csDel);
          saveState(); renderConsultTab(); return;
        }
        const dn = e.target.closest('[data-cs-done]');
        if (dn) {
          const c = stu.consults.find(x => x.id === dn.dataset.csDone);
          if (c) { c.doneNext = true; saveState(); renderConsultTab(); }
        }
      });

      document.querySelectorAll('#tuSettingForm input[name="tuMode"]').forEach(r => r.addEventListener('change', () => tuModeUi(r.value)));
      document.getElementById('tuSettingForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        const mode = (document.querySelector('#tuSettingForm input[name="tuMode"]:checked') || {}).value === 'count' ? 'count' : 'month';
        const amount = Math.round(Number(document.getElementById('tuAmount').value));
        if (!(amount > 0)) { showToast('금액을 넣어 주세요.', 'warning'); return; }
        const prevT = stu.tuition || {};
        const payDayRaw = Number(document.getElementById('tuPayDay').value);
        const countRaw = Number(document.getElementById('tuCount').value);
        if (mode === 'month' && document.getElementById('tuPayDay').value && !(payDayRaw >= 1 && payDayRaw <= 31)) { showToast('받는 날은 1일부터 31일 사이로 넣어 주세요.', 'warning'); return; }
        if (mode === 'count' && document.getElementById('tuCount').value && !(countRaw >= 1 && countRaw <= 40)) { showToast('수업 횟수는 1회부터 40회 사이로 넣어 주세요.', 'warning'); return; }
        stu.tuition = {
          since: (prevT.mode === mode && prevT.since) ? prevT.since : tdLocalDate(new Date()),
          mode,
          amount,
          payDay: Math.min(31, Math.max(1, Number(document.getElementById('tuPayDay').value) || 1)),
          count: Math.min(40, Math.max(1, Number(document.getElementById('tuCount').value) || 4))
        };
        saveState();
        const f = document.getElementById('tuSettingForm');
        if (f) f.dataset.fresh = '1';
        renderTuitionTab();
        showToast(`${stu.name} 학생 수업료를 저장했어요.`, 'success');
      });
      document.getElementById('tab-tuition')?.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-tu-set],[data-tu-pay],[data-tu-undo],[data-tu-sms],[data-tu-del]');
        if (!b) return;
        if (b.dataset.tuSet) { tdSelectStudent(b.dataset.tuSet); renderTuitionTab(); const f = document.getElementById('tuAmount'); if (f) f.focus(); return; }
        if (b.dataset.tuPay) { tuMarkPaid(b.dataset.tuPay); return; }
        if (b.dataset.tuSms) { tuSms(b.dataset.tuSms); return; }
        if (b.dataset.tuUndo) {
          const s = (state.students || []).find(x => x.id === b.dataset.tuUndo);
          if (!s || !Array.isArray(s.payments) || !(await appConfirm(`${s.name} 학생 이번 달 받음 표시를 지울까요?`, '지우기'))) return;
          const key = tuMonthKey(new Date());
          s.payments = s.payments.filter(p => p.period !== key);
          saveState(); renderTuitionTab(); return;
        }
        if (b.dataset.tuDel) {
          const s = getActiveStudent();
          if (!s || !Array.isArray(s.payments) || !(await appConfirm('이 받은 기록을 지울까요?', '지우기'))) return;
          s.payments = s.payments.filter(p => p.id !== b.dataset.tuDel);
          saveState(); renderTuitionTab();
        }
      });
    }

    // 보강은 결석이 있을 때만 (사용자 요청 2026-12-12). 보강 기록은 makeupFor 에 어느 결석의 보강인지 적어 둠.
    // 예전 보강(makeupFor 없음)은 오래된 결석부터 하나씩 채운 것으로 봄.
    function mkInfo(stu, excludeId) {
      const recs = ((stu && stu.attendance) || []).filter(a => a && a.id !== excludeId);
      const abs = recs.filter(a => a.status === '결석').sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const absIds = new Set(abs.map(a => a.id));
      const linked = {};
      let legacy = 0;
      recs.filter(a => a.status === '보강').forEach(m => {
        if (m.makeupFor && absIds.has(m.makeupFor) && !linked[m.makeupFor]) linked[m.makeupFor] = m;
        else legacy++;
      });
      const free = [];
      abs.forEach(a => {
        if (linked[a.id]) return;
        if (legacy > 0) { legacy--; linked[a.id] = { legacy: true }; return; }
        free.push(a);
      });
      return { free, linked };
    }
    function mkFillSelect(sel, stu, excludeId, current) {
      if (!sel) return 0;
      const info = mkInfo(stu, excludeId);
      const opts = info.free.slice();
      if (current) {
        const cur = ((stu && stu.attendance) || []).find(a => a.id === current && a.status === '결석');
        if (cur && !opts.some(o => o.id === cur.id)) opts.unshift(cur);
      }
      sel.innerHTML = opts.length
        ? opts.map(a => `<option value="${escapeHtml(a.id)}" ${a.id === current ? 'selected' : ''}>${apMd(a.date)} 결석 보강</option>`).join('')
        : '<option value="">보강할 결석이 없어요</option>';
      return opts.length;
    }
    function mkSyncAddForm() {
      const stu = getActiveStudent();
      const st = document.getElementById('attStatusInput');
      const wrap = document.getElementById('attMakeupWrap');
      const sel = document.getElementById('attMakeupFor');
      if (!st) return;
      const n = mkInfo(stu).free.length;
      const opt = st.querySelector('option[value="보강"]');
      if (opt) { opt.disabled = !n; opt.textContent = '보강'; opt.title = n ? '' : '결석이 있어야 보강을 고를 수 있어요'; }
      if (st.value === '보강' && !n) st.value = '출석';
      if (wrap) wrap.classList.toggle('hidden', st.value !== '보강');
      if (st.value === '보강') mkFillSelect(sel, stu, null, '');
    }
    // 시간표 탭 (사용자 요청 2026-12-12): 한 주 전체 + 학생별 수업 시간
    function schMin(t) { const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*[~\-–]\s*(\d{1,2}):(\d{2})/); return m ? [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])] : null; }
    // ===== v278 시간표 캘린더 연동 (사용자 요청 2026-12-29) =====
    // stu.lessonChanges = [{ id, date, t, type:'cancel'|'move', toDate, toTime }] — 매주 수업은 그대로 두고 그날 한 번만 휴강/옮김
    // state.calSync = { importUrl, events:[{date,start,end,allDay,title}], importedAt, showTitles }
    function smYmdDate(ds) { const [y, m, d] = String(ds).split('-').map(Number); return new Date(y, m - 1, d); }
    function smLessonChanges(stu) { return (stu && Array.isArray(stu.lessonChanges) ? stu.lessonChanges : []).filter(c => c && c.date); }
    function smDayLessons(stu, ds) {
      const dow = smYmdDate(ds).getDay();
      const ch = smLessonChanges(stu);
      const out = [];
      tdLessons(stu).filter(l => l.d === dow).forEach(l => {
        const c = ch.find(x => x.date === ds && String(x.t || '') === String(l.t || ''));
        out.push(c ? { t: l.t || '', kind: c.type === 'move' ? 'movedAway' : 'cancel', change: c } : { t: l.t || '', kind: 'lesson' });
      });
      ch.filter(c => c.type === 'move' && c.toDate === ds).forEach(c => out.push({ t: c.toTime || c.t || '', kind: 'moved', change: c }));
      mpPlans(stu).filter(p => p.date === ds).forEach(p => out.push({ t: p.time || '', kind: 'makeup', plan: p }));
      return out.sort((a, b) => a.t.localeCompare(b.t));
    }
    function smActive(x) { return x.kind === 'lesson' || x.kind === 'moved' || x.kind === 'makeup'; }
    function smCalSync() { if (!state.calSync || typeof state.calSync !== 'object') state.calSync = { importUrl: '', events: [], importedAt: 0, showTitles: true }; return state.calSync; }
    function smEventsOn(ds) { return (smCalSync().events || []).filter(e => e && e.date === ds); }
    const schView = { mode: 'week', off: 0, moff: 0 };

    function schDayRows(ds) {
      const students = state.students || [];
      const rows = [];
      students.forEach(s => smDayLessons(s, ds).forEach(x => rows.push({ s, ...x, r: schMin(x.t) })));
      const evs = smEventsOn(ds).map(e => ({ ev: e, r: (e.start && e.end) ? [Number(e.start.slice(0, 2)) * 60 + Number(e.start.slice(3)), Number(e.end.slice(0, 2)) * 60 + Number(e.end.slice(3))] : null }));
      rows.forEach((x, i) => {
        if (!smActive(x) || !x.r) return;
        x.clash = rows.some((y, j) => j !== i && smActive(y) && y.r && x.r[0] < y.r[1] && y.r[0] < x.r[1]);
        x.evClash = evs.find(y => y.r && x.r[0] < y.r[1] && y.r[0] < x.r[1]);
      });
      const dd = [];
      students.forEach(s => (Array.isArray(s.ddays) ? s.ddays : []).forEach(x => { if (x && x.date === ds) dd.push({ s, x }); }));
      return { rows, evs, dd };
    }
    function schChipHtml(x, ds) {
      const off = x.kind === 'cancel' || x.kind === 'movedAway';
      const tag = x.kind === 'makeup' ? '<span class="text-indigo-600 font-semibold">보강</span> · '
        : x.kind === 'moved' ? `<span class="text-emerald-700 font-semibold">${apMd(x.change.date)}에서 옮김</span> · `
        : x.kind === 'cancel' ? '<span class="text-slate-500 font-semibold">이번만 휴강</span> · '
        : x.kind === 'movedAway' ? `<span class="text-slate-500 font-semibold">${apMd(x.change.toDate)}로 옮김</span> · ` : '';
      const warn = x.clash ? ' · 시간 겹침' : x.evClash ? ' · 내 일정과 겹침' : '';
      return `<button type="button" data-sch-lesson="${escapeHtml(x.s.id)}" data-ds="${ds}" data-t="${escapeHtml(x.t)}" data-kind="${x.kind}" class="w-full text-left mb-1.5 rounded-xl px-2.5 py-2 ${off ? 'bg-slate-100 opacity-70' : 'bg-white border'} ${(x.clash || x.evClash) ? 'border-rose-300' : 'border-slate-200'}">
          <div class="text-[11px] tabular-nums ${(x.clash || x.evClash) ? 'text-rose-600 font-semibold' : 'text-slate-500'} ${off ? 'line-through' : ''}">${escapeHtml(x.t || '시간 미정')}${warn}</div>
          <div class="text-sm font-semibold text-slate-900 truncate ${off ? 'line-through' : ''}">${escapeHtml(x.s.name)}</div>
          <div class="text-[11px] text-slate-500 truncate">${tag}${escapeHtml(x.s.subject || '')}</div>
        </button>`;
    }
    function schEventHtml(e) {
      const showT = smCalSync().showTitles !== false;
      return `<div class="mb-1.5 rounded-xl px-2.5 py-1.5 bg-slate-200/70 text-slate-600">
          <div class="text-[11px] tabular-nums">${e.allDay ? '하루 종일' : escapeHtml(e.start + (e.end ? '~' + e.end : ''))}</div>
          <div class="text-xs font-medium truncate">${escapeHtml(showT ? (e.title || '일정') : '내 일정')}</div>
        </div>`;
    }
    function renderScheduleTab() {
      const grid = document.getElementById('scheduleWeekGrid');
      if (!grid) return;
      const students = state.students || [];
      const today = tdLocalDate();
      const now = new Date();
      const nav = document.getElementById('scheduleNav');
      const lbl = document.getElementById('scheduleCountLabel');
      if (schView.mode === 'week') {
        const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + schView.off * 7);
        const days = TD_WEEK_ORDER.map((d, i) => { const dt = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i); return { d, dt, ds: tdLocalDate(dt) }; });
        let nLesson = 0, nMk = 0;
        grid.innerHTML = `<div class="grid grid-cols-7 gap-2 min-w-[700px]">${days.map(({ d, dt, ds }) => {
          const { rows, evs, dd } = schDayRows(ds);
          rows.forEach(x => { if (x.kind === 'makeup') nMk++; else if (smActive(x)) nLesson++; });
          const items = [...rows.map(x => ({ k: x.t || '99', h: schChipHtml(x, ds) })), ...evs.map(y => ({ k: y.ev.allDay ? '00' : y.ev.start, h: schEventHtml(y.ev) }))].sort((a, b) => a.k.localeCompare(b.k));
          const isToday = ds === today;
          return `<div class="rounded-2xl p-2.5 ${isToday ? 'bg-indigo-50' : 'bg-slate-50'} ${ds < today ? 'opacity-70' : ''} min-h-[220px]">
              <div class="text-sm font-bold ${isToday ? 'text-indigo-700' : 'text-slate-600'} mb-2">${TD_DAYS[d]} <span class="font-normal text-slate-400">${dt.getMonth() + 1}/${dt.getDate()}</span></div>
              ${dd.map(({ s, x }) => `<div class="mb-1.5 rounded-lg px-2 py-1 bg-amber-100 text-amber-900 text-[11px] font-semibold truncate">시험 · ${escapeHtml(s.name)} ${escapeHtml(x.name || '')}</div>`).join('')}
              ${items.length ? items.map(i => i.h).join('') : '<p class="text-xs text-slate-400 pt-1">수업 없음</p>'}
            </div>`;
        }).join('')}</div>`;
        const first = days[0].dt, last = days[6].dt;
        if (nav) nav.querySelector('[data-sch-range]').textContent = `${first.getMonth() + 1}/${first.getDate()} ~ ${last.getMonth() + 1}/${last.getDate()}${schView.off === 0 ? ' (이번 주)' : ''}`;
        if (lbl) lbl.textContent = `이 주 수업 ${nLesson}개` + (nMk ? ` · 보강 ${nMk}개` : '');
      } else {
        const base = new Date(now.getFullYear(), now.getMonth() + schView.moff, 1);
        const start = new Date(base.getFullYear(), base.getMonth(), 1 - ((base.getDay() + 6) % 7));
        const cells = [];
        for (let i = 0; i < 42; i++) { const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); cells.push({ dt, ds: tdLocalDate(dt), inM: dt.getMonth() === base.getMonth() }); if (i === 34 && cells[cells.length - 1].dt.getMonth() !== base.getMonth()) break; }
        let nAll = 0;
        grid.innerHTML = `<div class="min-w-[700px]"><div class="grid grid-cols-7 gap-1 mb-1">${TD_WEEK_ORDER.map(d => `<div class="text-xs font-bold text-slate-500 text-center">${TD_DAYS[d]}</div>`).join('')}</div>
          <div class="grid grid-cols-7 gap-1">${cells.map(({ dt, ds, inM }) => {
            const { rows, evs, dd } = schDayRows(ds);
            const act = rows.filter(smActive);
            if (inM) nAll += act.length;
            const lines = [...dd.map(({ s, x }) => `<div class="truncate text-[10px] font-semibold text-amber-800">시험 ${escapeHtml(s.name)}</div>`),
              ...act.map(x => `<div class="truncate text-[10px] ${x.clash || x.evClash ? 'text-rose-600 font-semibold' : x.kind === 'makeup' ? 'text-indigo-700' : 'text-slate-700'}">${escapeHtml((x.t || '').slice(0, 5))} ${escapeHtml(x.s.name)}${x.kind === 'makeup' ? ' 보강' : ''}</div>`),
              ...evs.map(y => `<div class="truncate text-[10px] text-slate-400">${escapeHtml(y.ev.allDay ? '' : y.ev.start)} ${escapeHtml(smCalSync().showTitles !== false ? (y.ev.title || '일정') : '내 일정')}</div>`)];
            return `<button type="button" data-sch-day="${ds}" class="text-left rounded-lg p-1.5 min-h-[84px] ${ds === today ? 'bg-indigo-50 ring-1 ring-indigo-300' : inM ? 'bg-slate-50' : 'bg-white opacity-50'}">
                <div class="text-xs font-bold ${ds === today ? 'text-indigo-700' : 'text-slate-600'}">${dt.getDate()}</div>
                ${lines.slice(0, 4).join('')}${lines.length > 4 ? `<div class="text-[10px] text-slate-400">외 ${lines.length - 4}개</div>` : ''}
              </button>`;
          }).join('')}</div></div>`;
        if (nav) nav.querySelector('[data-sch-range]').textContent = `${base.getFullYear()}년 ${base.getMonth() + 1}월${schView.moff === 0 ? ' (이번 달)' : ''}`;
        if (lbl) lbl.textContent = `이 달 수업·보강 ${nAll}개`;
      }
      if (nav) nav.querySelectorAll('[data-sch-mode]').forEach(b => { const on = b.dataset.schMode === schView.mode; b.classList.toggle('bg-white', on); b.classList.toggle('shadow-sm', on); b.classList.toggle('text-slate-900', on); b.classList.toggle('text-slate-500', !on); });
      const list = document.getElementById('scheduleStuList');
      if (list) {
        list.innerHTML = students.length ? `<div class="ap-rows">${students.map(s => {
          const ls = tdLessons(s).slice().sort((a, b) => TD_WEEK_ORDER.indexOf(a.d) - TD_WEEK_ORDER.indexOf(b.d));
          const chN = smLessonChanges(s).filter(c => (c.toDate || c.date) >= today).length;
          return `<div class="ap-row">
              <div class="flex-1 min-w-0">
                <div class="ap-row-t truncate">${escapeHtml(s.name)}</div>
                <div class="ap-row-sub">${ls.length ? ls.map(l => `<span>${TD_DAYS[l.d]} ${escapeHtml(l.t || '시간 미정')}</span>`).join('') : '<span>아직 수업 시간을 정하지 않았어요</span>'}${chN ? `<span class="text-emerald-700">이번만 바꾼 수업 ${chN}개</span>` : ''}</div>
              </div>
              <button type="button" data-sch-stu="${escapeHtml(s.id)}" class="shrink-0 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">매주 시간 고치기</button>
            </div>`;
        }).join('')}</div>` : '<p class="text-center py-6 text-sm text-slate-400">먼저 학생을 추가해 주세요.</p>';
      }
      renderMakeupPlanList();
      renderCalSyncPanel();
      document.querySelectorAll('#tab-schedule [data-sch-stu]').forEach(b => b.onclick = () => { tdSelectStudent(b.dataset.schStu); openScheduleEditor(); });
      document.querySelectorAll('#tab-schedule [data-sch-lesson]').forEach(b => b.onclick = () => openLessonOnce(b.dataset.schLesson, b.dataset.ds, b.dataset.t, b.dataset.kind));
      document.querySelectorAll('#tab-schedule [data-sch-day]').forEach(b => b.onclick = () => {
        const dt = smYmdDate(b.dataset.schDay);
        const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
        const mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - ((dt.getDay() + 6) % 7));
        schView.mode = 'week'; schView.off = Math.round((mon - thisMon) / (7 * 86400000));
        renderScheduleTab();
      });
    }
    (function schBindNav() {
      const nav = document.getElementById('scheduleNav');
      if (!nav) return;
      nav.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sch-go],[data-sch-mode]');
        if (!b) return;
        if (b.dataset.schMode) schView.mode = b.dataset.schMode;
        const g = b.dataset.schGo;
        const k = schView.mode === 'week' ? 'off' : 'moff';
        if (g === 'prev') schView[k]--; else if (g === 'next') schView[k]++; else if (g === 'now') schView[k] = 0;
        renderScheduleTab();
      });
    })();
    // 이번 수업만 바꾸기
    let _loCtx = null;
    function openLessonOnce(stuId, ds, t, kind) {
      const stu = (state.students || []).find(s => s.id === stuId);
      if (!stu) return;
      if (kind === 'makeup') { const p = smDayLessons(stu, ds).find(x => x.kind === 'makeup' && x.t === t); if (p) openMakeupPlan(stu.id, p.plan.absId); return; }
      const x = smDayLessons(stu, ds).find(y => y.kind === kind && y.t === t);
      if (!x) return;
      _loCtx = { stuId, ds, t, kind, change: x.change || null };
      const dt = smYmdDate(ds);
      const what = kind === 'moved' ? `${stu.name} · ${apMd(x.change.date)} ${x.change.t}에서 ${apMd(ds)} ${t}로 옮긴 수업`
        : `${stu.name} · ${dt.getMonth() + 1}월 ${dt.getDate()}일(${TD_DAYS[dt.getDay()]}) ${t || '시간 미정'}`;
      document.getElementById('loWhat').textContent = what;
      const changed = kind !== 'lesson';
      document.getElementById('loCancelBtn').classList.toggle('hidden', changed);
      document.getElementById('loMoveBtn').classList.toggle('hidden', kind === 'cancel');
      document.getElementById('loMoveBtn').textContent = changed ? '옮길 날짜·시간 다시 정하기' : '이번만 날짜·시간 옮기기';
      document.getElementById('loRevertBtn').classList.toggle('hidden', !changed);
      document.getElementById('loDeleteBtn').classList.toggle('hidden', kind === 'moved');
      document.getElementById('loMoveBox').classList.add('hidden');
      document.getElementById('loDate').value = (x.change && x.change.toDate) || ds;
      document.getElementById('loTime').value = (x.change && x.change.toTime) || (x.change ? x.change.t : t) || '';
      tdOpenModal('lessonOnceModal');
      safeIcons();
    }
    function saveLessonOnce(action) {
      if (!_loCtx) return;
      const stu = (state.students || []).find(s => s.id === _loCtx.stuId);
      if (!stu) return;
      if (!Array.isArray(stu.lessonChanges)) stu.lessonChanges = [];
      const orig = _loCtx.change ? { date: _loCtx.change.date, t: _loCtx.change.t } : { date: _loCtx.ds, t: _loCtx.t };
      stu.lessonChanges = stu.lessonChanges.filter(c => !(c && c.date === orig.date && String(c.t || '') === String(orig.t || '')));
      let msg = '원래 수업 시간으로 되돌렸어요.';
      if (action === 'cancel') { stu.lessonChanges.push({ id: 'lc-' + Date.now(), date: orig.date, t: orig.t, type: 'cancel' }); msg = `${apMd(orig.date)} 수업만 휴강으로 바꿨어요. 매주 수업은 그대로예요.`; }
      if (action === 'move') {
        const toDate = document.getElementById('loDate').value;
        const toTime = document.getElementById('loTime').value.trim().slice(0, 30);
        if (!toDate) { showToast('옮길 날짜를 골라 주세요.', 'warning'); return; }
        const te = smTimeErr(toTime); if (te) { showToast(te, 'warning'); return; }
        stu.lessonChanges.push({ id: 'lc-' + Date.now(), date: orig.date, t: orig.t, type: 'move', toDate, toTime });
        msg = `${apMd(orig.date)} 수업을 ${apMd(toDate)} ${toTime}로 옮겼어요. 매주 수업은 그대로예요.`;
      }
      const cut = tdLocalDate(new Date(Date.now() - 60 * 86400000));
      stu.lessonChanges = stu.lessonChanges.filter(c => (c.toDate || c.date) >= cut).slice(-200);
      saveState(); smCalFlush();
      tdCloseModal('lessonOnceModal');
      renderScheduleTab();
      renderTodayTab();
      showToast(msg, 'success');
    }
    (function loBind() {
      const g = (id) => document.getElementById(id);
      if (!g('lessonOnceModal')) return;
      g('closeLessonOnceBtn').onclick = () => tdCloseModal('lessonOnceModal');
      g('loCancelBtn').onclick = () => saveLessonOnce('cancel');
      g('loRevertBtn').onclick = () => saveLessonOnce('revert');
      g('loMoveBtn').onclick = () => g('loMoveBox').classList.remove('hidden');
      g('loMoveSaveBtn').onclick = () => saveLessonOnce('move');
      g('loDeleteBtn').onclick = async () => {
        if (!_loCtx) return;
        const stu = (state.students || []).find(s => s.id === _loCtx.stuId);
        if (!stu) return;
        const dow = smYmdDate(_loCtx.ds).getDay();
        const t = _loCtx.change ? _loCtx.change.t : _loCtx.t;
        tdCloseModal('lessonOnceModal');
        if (!(await appConfirm(`${stu.name} 학생의 매주 ${TD_DAYS[dow]} ${t || '시간 미정'} 수업을 지울까요?\n앞으로의 수업이 시간표와 캘린더에서 모두 빠져요. 지난 출결 기록은 그대로예요.`, '지우기'))) return;
        stu.lessons = tdLessons(stu).filter(l => !(l.d === dow && String(l.t || '') === String(t || '')));
        stu.lessonChanges = smLessonChanges(stu).filter(c => !(String(c.t || '') === String(t || '') && smYmdDate(c.date).getDay() === dow));
        saveState(); smCalFlush();
        renderScheduleTab(); renderTodayTab();
        showToast(`매주 ${TD_DAYS[dow]} ${t} 수업을 지웠어요. 다시 넣으려면 '매주 시간 고치기'를 눌러 주세요.`, 'success');
      };
      g('loWeeklyBtn').onclick = () => { tdCloseModal('lessonOnceModal'); if (_loCtx) { tdSelectStudent(_loCtx.stuId); openScheduleEditor(); } };
    })();
    // 구글 캘린더 연동 (v278): 동의 창 → 구글 동의 화면 → 연동됨. 서버가 수업을 캘린더에 넣고 내 일정을 읽어 옴
    let _gcal = null;
    // 사용자 요청(2026-12-29 "20초보다 더 빠르게"): 캘린더와 연동돼 있으면 수업을 바꾸는 저장은 3초 기다리지 않고 바로 보냄(서버도 1.5초 안에 캘린더로)
    function smCalFlush() {
      try { if (_gcal && _gcal.on && _gcal.push !== false && _cloudPending) _cloudSendNow(false); } catch (e) {}
    }
    async function gcalApi(path, body) {
      try {
        const r = await fetch('/api/gcal/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
        const d = await r.json();
        if (d && d.ok) return d;
        showToast((d && d.error) || '캘린더 연동에 문제가 생겼어요. 잠시 뒤 다시 해 주세요.', 'warning');
      } catch (e) { showToast('캘린더에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', 'warning'); }
      return null;
    }
    async function gcalLoad() { const d = await gcalApi('status'); _gcal = d || { on: false }; renderCalSyncPanel(); return _gcal; }
    let _gcalLastPull = 0, _gcalAsking = false;
    async function gcalPullEvents(quiet) {
      if (!_gcal || !_gcal.on) return;
      _gcalLastPull = Date.now();
      const d = await gcalApi('events');
      if (!d) return;
      const cs = smCalSync();
      if (_gcal.busy !== false) { cs.events = d.events || []; cs.importedAt = d.at || Date.now(); saveState(); }
      renderScheduleTab();
      if (!quiet && _gcal.busy !== false) showToast(`내 일정 ${cs.events.length}개를 맞췄어요.`, 'success');
      if (Array.isArray(d.deleted) && d.deleted.length) gcalApplyDeleted(d.deleted);
    }
    // 캘린더 앱에서 지운 수업 → 묻고 그날만 휴강 (사용자 요청 2026-12-29). 매주 수업은 그대로
    async function gcalApplyDeleted(list) {
      if (_gcalAsking) return;
      const stuById = {}; (state.students || []).forEach(s => { stuById[s.id] = s; });
      const items = list.filter(x => stuById[x.stuId] && smDayLessons(stuById[x.stuId], x.date).some(y => smActive(y) && y.t === x.t));
      if (!items.length) return;
      const nm = (x) => { const dt = smYmdDate(x.date); return `${dt.getMonth() + 1}/${dt.getDate()}(${TD_DAYS[dt.getDay()]}) ${stuById[x.stuId].name} ${x.t}${x.kind === 'makeup' ? ' 보강' : ''}`; };
      const lines = items.slice(0, 5).map(x => '· ' + nm(x)).join('\n') + (items.length > 5 ? `\n외 ${items.length - 5}개` : '');
      _gcalAsking = true;
      const pick = await appChoose(`캘린더 앱에서 수업 ${items.length}개를 지우셨어요. 사이트에서는 어떻게 할까요?\n${lines}`, [
        { key: 'cancel', label: '그날만 휴강', sub: '사이트에서도 그날만 휴강이 돼요. 매주 수업은 그대로예요.', primary: true },
        { key: 'only', label: '캘린더에서만 지우기', sub: '사이트 수업은 그대로 두고, 캘린더에서만 빠져요.' },
        { key: 'restore', label: '캘린더에 다시 넣기', sub: '잘못 지웠으면 캘린더에 다시 넣어요.' }
      ]);
      _gcalAsking = false;
      if (!pick) return; // 나중에 사이트를 다시 열면 또 물어봐요
      if (pick === 'restore') { await gcalApi('restore', {}); showToast('지운 수업을 캘린더에 다시 넣을게요.', 'info'); return; }
      if (pick === 'only') { await gcalApi('ack', {}); showToast('사이트 수업은 그대로 두고 캘린더에서만 뺐어요.', 'success'); return; }
      items.forEach(x => {
        const stu = stuById[x.stuId];
        if (!Array.isArray(stu.lessonChanges)) stu.lessonChanges = [];
        if (x.kind === 'makeup') { stu.makeups = (Array.isArray(stu.makeups) ? stu.makeups : []).filter(m => m.id !== x.makeupId); return; }
        if (x.kind === 'moved') { const c = stu.lessonChanges.find(c => c.type === 'move' && c.toDate === x.date && String(c.toTime || c.t || '') === String(x.t)); if (c) { c.type = 'cancel'; delete c.toDate; delete c.toTime; } return; }
        if (!stu.lessonChanges.some(c => c.date === x.date && String(c.t || '') === String(x.t))) stu.lessonChanges.push({ id: 'lc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), date: x.date, t: x.t, type: 'cancel' });
      });
      saveState(); smCalFlush();
      renderScheduleTab(); renderTodayTab();
      showToast(`수업 ${items.length}개를 그날만 휴강으로 바꿨어요. 수업을 누르면 되돌릴 수 있어요.`, 'success');
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && _gcal && _gcal.on && Date.now() - _gcalLastPull > 60000) gcalPullEvents(true); });
    function openCalConsent() {
      document.getElementById('calConsentInitial').checked = !!(_gcal && _gcal.names === 'initial');
      tdOpenModal('calConsentModal'); safeIcons();
    }
    function renderCalSyncPanel() {
      const box = document.getElementById('calSyncPanel');
      if (!box) return;
      if (_gcal === null && !box.dataset.loading) { box.dataset.loading = '1'; gcalLoad().then(() => { delete box.dataset.loading; calMaybeAsk(); if (_gcal && _gcal.on) gcalPullEvents(true); }); }
      const g = _gcal || { on: false };
      const cs = smCalSync();
      const on = !!g.on;
      setTimeout(calMaybeAsk, 300);
      document.getElementById('calOnBox').classList.toggle('hidden', !on);
      document.getElementById('calConnectBtn').classList.toggle('hidden', on);
      document.getElementById('calSyncSub').textContent = on ? `${g.email || '구글 계정'}과 연동돼 있어요.` : '수업을 폰 캘린더에 자동으로 넣고, 내 다른 일정과 겹치는지 알려 드려요.';
      const bt = document.getElementById('scheduleCalBtnText'); if (bt) bt.textContent = on ? '캘린더 연동됨' : '캘린더 연동';
      if (on) {
        document.getElementById('calOptPush').checked = g.push !== false;
        document.getElementById('calOptBusy').checked = g.busy !== false;
        document.getElementById('calOptInitial').checked = g.names === 'initial';
        document.getElementById('calShowTitles').checked = cs.showTitles !== false;
        const at = cs.importedAt ? new Date(cs.importedAt) : null;
        const st = g.syncedAt ? new Date(g.syncedAt) : at;
        const hm = (d) => `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const el = document.getElementById('calSyncState');
        el.textContent = g.lastFail ? `${hm(new Date(g.lastFail.at))}에 일부 수업을 캘린더에 못 넣었어요. '지금 맞추기'를 눌러 주세요.` : (st ? `${hm(st)}에 맞춤${g.events ? ` · 캘린더에 ${g.events}개` : ''}` : '');
        el.classList.toggle('text-rose-600', !!g.lastFail);
        const em = document.getElementById('calAppleEmail'); if (em) em.textContent = g.email ? `연동한 구글 계정(${g.email})` : '여기 연동한 구글 계정';
        const ab = document.getElementById('calAppleBox'); if (ab && !ab.dataset.init) { ab.dataset.init = '1'; if (smIsApple()) ab.open = true; }
      }
    }
    // v304: 아이폰·아이패드·맥에서 열면 애플 캘린더 안내를 펼쳐 둠(아이패드는 맥처럼 보일 때도 있어 터치로 한 번 더 봄)
    function smIsApple() {
      const ua = navigator.userAgent || '';
      return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && !/Android/.test(ua));
    }
    function calMaybeAsk() {
      // 처음 시간표를 열 때 한 번만 묻기. 허용 안 함을 누르면 다시 묻지 않고 '캘린더 연동' 버튼으로만 열어요
      const cs = smCalSync();
      const tab = document.getElementById('tab-schedule');
      if (!_gcal || _gcal.on || _gcal.ready === false || cs.askedAt || !tab || tab.classList.contains('hidden')) return;
      cs.askedAt = Date.now(); saveState();
      openCalConsent();
    }
    (function calBind() {
      const g = (id) => document.getElementById(id);
      if (!g('calSyncPanel') || !g('calConsentModal')) return;
      const openOrPanel = () => { if (_gcal && _gcal.on) g('calSyncPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); else openCalConsent(); };
      g('scheduleCalBtn').onclick = openOrPanel;
      g('calConnectBtn').onclick = openCalConsent;
      g('closeCalConsentBtn').onclick = () => tdCloseModal('calConsentModal');
      g('calConsentNo').onclick = () => { const cs = smCalSync(); cs.askedAt = cs.askedAt || Date.now(); saveState(); tdCloseModal('calConsentModal'); showToast('나중에 시간표 위 \'캘린더 연동\'에서 켤 수 있어요.', 'info'); };
      g('calConsentYes').onclick = async () => {
        const btn = g('calConsentYes'); btn.disabled = true;
        const d = await gcalApi('start', { names: g('calConsentInitial').checked ? 'initial' : 'full' });
        btn.disabled = false;
        if (!d) return;
        if (d.url) { location.href = d.url; return; } // 구글 동의 화면으로 갔다가 연동되면 이 화면으로 돌아와요
        tdCloseModal('calConsentModal');
        await gcalLoad(); await gcalPullEvents(true);
        showToast('구글 캘린더와 연동했어요. 수업이 캘린더에 들어가요.', 'success');
      };
      const setOpt = async (patch, msg) => { const d = await gcalApi('settings', patch); if (d) { Object.assign(_gcal, patch); renderCalSyncPanel(); if (msg) showToast(msg, 'success'); } else renderCalSyncPanel(); };
      g('calOptPush').onchange = (e) => setOpt({ push: e.target.checked }, e.target.checked ? '수업을 캘린더에 넣을게요.' : '캘린더에 넣은 수업을 뺐어요.');
      g('calOptBusy').onchange = async (e) => { await setOpt({ busy: e.target.checked }); const cs = smCalSync(); if (!e.target.checked) { cs.events = []; saveState(); renderScheduleTab(); } else gcalPullEvents(true); };
      g('calOptInitial').onchange = (e) => setOpt({ names: e.target.checked ? 'initial' : 'full' }, e.target.checked ? '캘린더에 이름 첫 글자만 보여요.' : '캘린더에 학생 이름이 보여요.');
      g('calShowTitles').onchange = (e) => { smCalSync().showTitles = e.target.checked; saveState(); renderScheduleTab(); };
      g('calSyncNowBtn').onclick = async () => { await gcalApi('sync', {}); await gcalLoad(); await gcalPullEvents(false); };
      g('calOffBtn').onclick = async () => {
        if (!(await appConfirm('연동을 끊으면 캘린더에 넣은 수업이 빠지고, 내 일정도 시간표에서 사라져요. 끊을까요?', '연동 끊기'))) return;
        const d = await gcalApi('off', {});
        if (!d) return;
        const cs = smCalSync(); cs.events = []; cs.importedAt = 0; saveState();
        _gcal = { on: false }; renderScheduleTab(); showToast('구글 캘린더 연동을 끊었어요.', 'success');
      };
      // 구글 동의 화면에서 돌아왔을 때
      const q = new URLSearchParams(location.search);
      if (q.get('gcal')) {
        const ok = q.get('gcal') === 'ok';
        history.replaceState(null, '', location.pathname + location.hash);
        setTimeout(() => { showToast(ok ? '구글 캘린더와 연동했어요. 수업이 캘린더에 들어가요.' : '캘린더 연동을 마치지 못했어요. 다시 해 주세요.', ok ? 'success' : 'warning'); if (ok) { try { switchTab('schedule'); } catch (e) {} if (smIsApple()) setTimeout(() => { const ab = document.getElementById('calAppleBox'); if (ab) { ab.open = true; ab.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 900); gcalLoad().then(() => gcalPullEvents(true)); } }, 600);
      }
    })();
    // 보강 날짜 잡기 (사용자 요청 2026-12-12): stu.makeups=[{id,absId,date,time}], 남은 결석에만
    function mpPlans(stu) {
      const free = new Set(mkInfo(stu).free.map(a => a.id));
      return ((stu && stu.makeups) || []).filter(p => p && free.has(p.absId) && p.date).sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)));
    }
    // ===== 푸시 알림(사용자 요청 2026-12-15): 설정 › 알림 받기에서 동의한 기기에만. 앞으로 9일 알림 목록을 만들어 서버에 넘김 =====
    const SM_PUSH_TYPES = [['lesson', '수업 30분 전'], ['tuition', '수업료'], ['makeup', '보강'], ['dday', '시험 D-day']];
    function smPushKey(k) { return `sm_push_${k}_${String(currentUserId || '').toLowerCase()}`; }
    function smPushOn() { try { return localStorage.getItem(smPushKey('on')) === '1'; } catch (e) { return false; } }
    function smPushPrefs() {
      let p = {};
      try { p = JSON.parse(localStorage.getItem(smPushKey('prefs')) || '{}') || {}; } catch (e) {}
      const out = {};
      SM_PUSH_TYPES.forEach(([k]) => { out[k] = p[k] !== false; });
      return out;
    }
    function smPushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
    function smPushIsIos() { return /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
    function smPushPlan() {
      const prefs = smPushPrefs();
      const now = Date.now();
      const out = [];
      const ymd = (d) => tdLocalDate(d);
      const atOf = (dateStr, hh, mm) => { const [y, m, d] = String(dateStr).split('-').map(Number); return new Date(y, m - 1, d, hh, mm, 0, 0).getTime(); };
      const md = (dateStr) => { const m = String(dateStr).match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${Number(m[1])}월 ${Number(m[2])}일` : ''; };
      // 다음 아침 9시(3일에 한 번만 되풀이하는 알림용으로 날짜를 3일 간격에 맞춤)
      const next9 = (every3) => {
        const t = new Date(); t.setHours(9, 0, 0, 0);
        if (t.getTime() <= now) t.setDate(t.getDate() + 1);
        if (every3) { for (let i = 0; i < 3; i++) { const dayNo = Math.floor(new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime() / 86400000 + 0.5); if (dayNo % 3 === 0) break; t.setDate(t.getDate() + 1); } }
        return t;
      };
      const push = (at, title, body, tag) => { if (at > now - 5 * 60 * 1000 && at < now + 9 * 86400000) out.push({ at, title, body, tag }); };
      const day0 = new Date(); day0.setHours(0, 0, 0, 0);
      (state.students || []).forEach(s => {
        if (!s || !s.id) return;
        const nm = String(s.name || '학생');
        if (prefs.lesson) {
          const lessons = tdLessons(s);
          for (let k = 0; k <= 8; k++) {
            const d = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + k);
            const ds = ymd(d);
            smDayLessons(s, ds).filter(x => x.kind === 'lesson' || x.kind === 'moved').forEach(l => {
              const m = String(l.t || '').match(/^(\d{2}):(\d{2})/);
              if (!m) return;
              const start = atOf(ds, Number(m[1]), Number(m[2]));
              push(start - 30 * 60 * 1000, '수업 30분 전', `${nm} 학생 ${m[1]}:${m[2]} 수업이 있어요.`, `ls-${s.id}-${ds}-${m[1]}${m[2]}`);
            });
          }
        }
        if (prefs.makeup) {
          const plans = mpPlans(s);
          plans.forEach(p => {
            const m = String(p.time || '').match(/^(\d{2}):(\d{2})/);
            if (m) push(atOf(p.date, Number(m[1]), Number(m[2])) - 30 * 60 * 1000, '보강 30분 전', `${nm} 학생 ${m[1]}:${m[2]} 보강이 있어요.`, `mpl-${p.id}-${p.date}-${m[1]}${m[2]}`);
            else push(atOf(p.date, 9, 0), '오늘 보강', `${nm} 학생 보강이 오늘이에요.`, `mpl-${p.id}-${p.date}`);
          });
          const planned = new Set(plans.map(p => p.absId));
          const free = mkInfo(s).free.filter(a => !planned.has(a.id));
          if (free.length) {
            const t = next9(true);
            push(t.getTime(), '보강을 잡아 주세요', `${nm} 학생 결석 ${free.length}번의 보강 날짜가 아직 없어요. (${md(free[0].date)} 결석부터)`, `mk-${s.id}-${ymd(t)}`);
          }
        }
        if (prefs.tuition) {
          const st = tuStatus(s);
          if (st && st.cfg) {
            if (st.state === 'due') {
              const t = next9(true);
              push(t.getTime(), '받을 수업료가 있어요', `${nm} 학생: ${st.text}${st.left ? ` (${tuWon(st.left)})` : ''}`, `tu-${s.id}-${ymd(t)}`);
            } else if (st.cfg.mode === 'count' && st.remaining === 1) {
              // v269: 미리 받은 수업이 1회 남았을 때 한 번 알려 줌(다음 수업부터는 받을 돈이 쌓임)
              const t = next9(true);
              const nPays = (Array.isArray(s.payments) ? s.payments : []).filter(x => x && x.period === 'count').length;
              push(t.getTime(), '미리 받은 수업이 1회 남았어요', `${nm} 학생: 다음 수업이 미리 받은 마지막 수업이에요. 그다음부터는 1회 ${tuWon(Math.round(st.cfg.amount / st.cfg.count))}씩 받을 돈이 쌓여요.`, `tuc-${s.id}-${nPays}`);
            } else if (st.cfg.mode === 'month') {
              // 다음 받을 날 아침 9시
              for (let k = 0; k <= 8; k++) {
                const d = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + k);
                if (d.getDate() !== tuPayDayIn(st.cfg, d)) continue;
                const key = tuMonthKey(d);
                const paid = (Array.isArray(s.payments) ? s.payments : []).some(x => x && x.period === key);
                if (!paid) push(atOf(ymd(d), 9, 0), '오늘 수업료 받는 날', `${nm} 학생 ${d.getMonth() + 1}월 수업료 ${tuWon(st.cfg.amount)}을 받을 차례예요.`, `tup-${s.id}-${key}`);
              }
            }
          }
        }
        if (prefs.dday) {
          (Array.isArray(s.ddays) ? s.ddays : []).forEach(x => {
            if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) return;
            const ex = String(x.name || '시험').slice(0, 30);
            [[3, 'D-3'], [1, 'D-1']].forEach(([n, lb]) => {
              const [y, m, d] = x.date.split('-').map(Number);
              const t = new Date(y, m - 1, d - n, 9, 0, 0, 0);
              push(t.getTime(), `시험 ${lb}`, `${nm} 학생 ${ex} 날이 ${md(x.date)}이에요.`, `dd-${s.id}-${x.id || x.date}-${n}`);
            });
          });
        }
      });
      return out.sort((a, b) => a.at - b.at).slice(0, 200);
    }
    let _smPushTimer = null;
    function smPushSync(delay) {
      if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER || !currentUserId || !smPushOn()) return;
      clearTimeout(_smPushTimer);
      _smPushTimer = setTimeout(async () => {
        try {
          await fetch('/api/push/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: smPushPlan() }) });
        } catch (e) {}
      }, delay == null ? 4000 : delay);
    }
    setInterval(() => smPushSync(0), 30 * 60 * 1000);
    setTimeout(() => smPushSync(0), 8000);
    const smB64ToU8 = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
    async function smPushRender() {
      const sec = document.getElementById('pushSection');
      if (!sec) return;
      const btn = document.getElementById('pushToggleBtn');
      const hint = document.getElementById('pushHint');
      const types = document.getElementById('pushTypes');
      const testBtn = document.getElementById('pushTestBtn');
      const setHint = (t, warn) => { hint.textContent = t || ''; hint.classList.toggle('hidden', !t); hint.className = `${t ? '' : 'hidden '}text-xs leading-relaxed ${warn ? 'text-amber-700' : 'text-slate-500'}`; };
      let on = smPushOn();
      if (!smPushSupported()) {
        on = false;
        btn.disabled = true;
        setHint(smPushIsIos() ? '아이폰은 Safari에서 공유 버튼 → 홈 화면에 추가로 설치한 앱에서 켤 수 있어요.' : '이 브라우저는 알림을 지원하지 않아요. 크롬이나 홈 화면에 설치한 앱에서 켜 주세요.', true);
      } else {
        btn.disabled = false;
        if (on && Notification.permission !== 'granted') {
          on = false;
          try { localStorage.setItem(smPushKey('on'), '0'); } catch (e) {}
        }
        if (on) {
          try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (!sub) { on = false; try { localStorage.setItem(smPushKey('on'), '0'); } catch (e) {} }
          } catch (e) {}
        }
        setHint(Notification.permission === 'denied' ? '폰 설정에서 이 앱(또는 이 사이트)의 알림이 막혀 있어요. 설정에서 알림을 허용한 뒤 다시 눌러 주세요.' : '', true);
      }
      btn.textContent = on ? '켜짐' : '동의하고 켜기';
      btn.className = `shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${on ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50'}`;
      const prefs = smPushPrefs();
      types.innerHTML = SM_PUSH_TYPES.map(([k, lb]) => `<label class="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"><input type="checkbox" data-push-type="${k}" class="accent-violet-600" ${prefs[k] ? 'checked' : ''}> ${lb}</label>`).join('');
      types.classList.toggle('hidden', !on);
      testBtn.classList.toggle('hidden', !on);
      document.getElementById('pushOffBtn').classList.toggle('hidden', !on);
    }
    async function smPushTurnOn() {
      if (!smPushSupported()) return smPushRender();
      // 폰이 묻는 '알림 허용' 창은 버튼을 누른 그 순간에만 뜰 수 있어서 맨 먼저 물음
      let perm = Notification.permission;
      if (perm !== 'granted') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
      if (perm !== 'granted') { showToast('알림을 허용해야 켤 수 있어요.', 'warning'); return smPushRender(); }
      const btn = document.getElementById('pushToggleBtn');
      btn.disabled = true; btn.textContent = '켜는 중...';
      try {
        const kr = await fetch('/api/push/key');
        const kd = await kr.json();
        if (!kd.ok) throw new Error(kd.error || '');
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: smB64ToU8(kd.publicKey) });
        const r = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.ok) throw new Error(d.error || '');
        localStorage.setItem(smPushKey('on'), '1');
        smPushSync(0);
        showToast('알림을 켰어요. 시험 알림 보내기로 확인해 볼 수 있어요.', 'success');
      } catch (e) {
        showToast('알림을 켜지 못했어요.' + (e && e.message ? ` (${e.message})` : ''), 'error');
      }
      btn.disabled = false;
      smPushRender();
    }
    async function smPushTurnOff() {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await fetch('/api/push/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      } catch (e) {}
      try { localStorage.setItem(smPushKey('on'), '0'); } catch (e) {}
      showToast('이 기기의 알림을 껐어요.');
      smPushRender();
    }
    document.addEventListener('click', async (e) => {
      if (e.target.closest('#pushToggleBtn')) { if (!smPushOn()) smPushTurnOn(); return; }
      if (e.target.closest('#pushOffBtn')) { smPushTurnOff(); return; }
      if (e.target.closest('#pushTestBtn')) {
        try {
          const r = await fetch('/api/push/test', { method: 'POST' });
          const d = await r.json().catch(() => ({}));
          if (d.ok) showToast('시험 알림을 보냈어요. 몇 초 안에 폰에 떠요.', 'success');
          else showToast(d.error || '알림을 보내지 못했어요. 끄고 다시 켜 주세요.', 'warning');
        } catch (err) { showToast('알림을 보내지 못했어요.', 'error'); }
      }
    });
    document.addEventListener('change', (e) => {
      const cb = e.target.closest && e.target.closest('[data-push-type]');
      if (!cb) return;
      const p = smPushPrefs();
      p[cb.dataset.pushType] = cb.checked;
      try { localStorage.setItem(smPushKey('prefs'), JSON.stringify(p)); } catch (err) {}
      smPushSync(500);
    });

