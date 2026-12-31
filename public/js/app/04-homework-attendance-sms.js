    let currentHwFilter = 'all';
    function renderHomeworkTab() {
      const stu = getActiveStudent();
      const sumGrid = document.getElementById('homeworkSummaryGrid');
      const listEl = document.getElementById('homeworkList');
      if (!stu) {
        if (sumGrid) sumGrid.innerHTML = `<div><dt>전체 과제</dt><dd>0건</dd></div><div><dt>완료율</dt><dd>0%</dd></div><div><dt>남은 과제</dt><dd>0건</dd></div>`;
        const _l = document.getElementById('hwDoneLabel'), _b = document.getElementById('hwDoneBar');
        if (_l) _l.textContent = '0 / 0 완료';
        if (_b) _b.style.width = '0%';
        if (listEl) listEl.innerHTML = '<div class="text-center py-8 text-sm text-slate-400">먼저 학생을 등록해 주세요.</div>';
        return;
      }
      if (!Array.isArray(stu.homeworks)) stu.homeworks = [];
      const items = stu.homeworks;
      const doneCnt = items.filter(h => h.status === '완료').length;
      const pendingCnt = items.filter(h => h.status !== '완료').length;
      const pct = items.length ? Math.round((doneCnt / items.length) * 100) : 0;
      if (sumGrid) {
        sumGrid.innerHTML = `<div><dt>전체 과제</dt><dd>${items.length}건</dd></div>
          <div class="is-in"><dt>완료율</dt><dd>${pct}%</dd></div>
          <div class="${pendingCnt ? 'is-out' : ''}"><dt>남은 과제</dt><dd>${pendingCnt}건</dd></div>`;
      }
      const _hl = document.getElementById('hwDoneLabel'), _hb = document.getElementById('hwDoneBar');
      if (_hl) _hl.textContent = `${doneCnt} / ${items.length} 완료`;
      if (_hb) _hb.style.width = `${pct}%`;
      const _si = document.getElementById('hwStartDateInput');
      if (_si && !_si.value) _si.value = tdLocalDate(new Date());
      const filtered = currentHwFilter === 'all' ? items : items.filter(h => h.status === currentHwFilter);
      if (!listEl) return;
      if (!filtered.length) {
        listEl.innerHTML = '<div class="text-center py-8 text-sm text-slate-400">해당 조건의 과제가 없습니다. 위 입력창에서 과제를 등록해 보세요.</div>';
        return;
      }
      const todayStr = tdLocalDate(new Date());
      listEl.innerHTML = [...filtered].reverse().map(h => {
        const stCls = h.status === '완료' ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
          : h.status === '부분완료' ? 'bg-amber-100 text-amber-800 border-amber-200'
          : 'bg-rose-100 text-rose-800 border-rose-200';
        const isLate = h.dueDate && h.status !== '완료' && h.dueDate < todayStr;
        return `
          <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="space-y-1 flex-1 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">${escapeHtml(h.category || '필수')}</span>
                  <button type="button" class="hw-status-cycle px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stCls} transition" data-id="${h.id}" title="클릭하여 상태 변경">${escapeHtml(h.status || '미완료')}</button>
                  ${isLate ? '<span class="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">기한 지연</span>' : ''}
                  ${h.startDate && h.startDate > todayStr ? '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">시작 전</span>' : ''}
                  ${hwPeriodText(h) ? `<span class="text-[11px] text-slate-500">${escapeHtml(hwPeriodText(h))}</span>` : ''}
                </div>
                <div class="text-sm font-bold ${h.status === '완료' ? 'line-through text-slate-400' : 'text-slate-900'}">${escapeHtml(h.title)}</div>
                ${h.note ? `<div class="text-xs text-slate-600">${escapeHtml(h.note)}</div>` : ''}
              </div>
              <button type="button" class="delete-hw-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0" data-id="${h.id}" title="삭제">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <label class="flex items-center gap-1 text-[11px] text-slate-500 shrink-0">시작<input type="date" class="hw-date-input rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-xs" data-id="${h.id}" data-field="startDate" value="${escapeHtml(h.startDate || '')}" aria-label="시작일" /></label>
              <label class="flex items-center gap-1 text-[11px] text-slate-500 shrink-0">마감<input type="date" class="hw-date-input rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 text-xs" data-id="${h.id}" data-field="dueDate" value="${escapeHtml(h.dueDate || '')}" aria-label="마감일" /></label>
              <input type="text" class="hw-feedback-input flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500" data-id="${h.id}" value="${escapeHtml(h.feedback || '')}" placeholder="선생님 피드백 한 줄 입력 후 Enter..." />
            </div>
          </div>`;
      }).join('');
      safeIcons();
    }

    function renderAttendanceTab() {
      const stu = getActiveStudent();
      if (!stu) {
        document.getElementById('attendanceSummaryGrid').innerHTML = apAttHtml(null);
        { const _t = document.getElementById('attTotalLabel'); if (_t) _t.textContent = '수업 0회'; }
        document.getElementById('attendanceTableBody').innerHTML = '<tr><td colspan="5" class="py-8 text-center text-slate-400">먼저 상단 학생 목록(▾)을 눌러 새 학생을 등록해 주세요.</td></tr>';
        return;
      }
      const records = stu.attendance || [];
      mkSyncAddForm();
      const _mk = mkInfo(stu);
      const counts = { 출석: 0, 지각: 0, 결석: 0, 보강: 0 };
      records.forEach(r => { if (counts[r.status] !== undefined) counts[r.status]++; });

      document.getElementById('attendanceSummaryGrid').innerHTML = apAttHtml(stu);
      { const _t = document.getElementById('attTotalLabel'); if (_t) _t.textContent = `수업 ${records.length}회` + (_mk.free.length ? ` · 보강할 결석 ${_mk.free.length}회` : ''); }

      const filtered = [...records].sort((a, b) => b.date.localeCompare(a.date)).filter(r => currentAttendanceFilter === 'all' || r.status === currentAttendanceFilter);
      const tbody = document.getElementById('attendanceTableBody');
      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="py-8 text-center text-slate-400">해당 조건의 출결 기록이 없습니다.</td></tr>`;
        return;
      }

      const badgeStyle = {
        출석: 'bg-emerald-100 text-emerald-800',
        지각: 'bg-amber-100 text-amber-800',
        결석: 'bg-rose-100 text-rose-800',
        보강: 'bg-indigo-100 text-indigo-800'
      };

      tbody.innerHTML = filtered.map(r => `
        <tr class="hover:bg-slate-50">
          <td class="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">${escapeHtml(r.date)}</td>
          <td class="py-2.5 px-3">
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${badgeStyle[r.status] || 'bg-slate-100 text-slate-700'}">${escapeHtml(r.status)}</span>
            ${r.status === '결석' ? (_mk.linked[r.id] ? '<span class="ml-1 text-[11px] font-semibold text-indigo-600">보강함</span>' : '<span class="ml-1 text-[11px] font-semibold text-rose-600">보강 전</span>') : ''}
            ${r.status === '보강' && r.makeupFor ? (() => { const _a = records.find(x => x.id === r.makeupFor); return _a ? `<span class="ml-1 text-[11px] text-slate-500">${apMd(_a.date)} 결석분</span>` : ''; })() : ''}
          </td>
          <td class="py-2.5 px-3 text-slate-600 whitespace-nowrap">${escapeHtml(r.time || '-')}</td>
          <td class="py-2.5 px-3 text-slate-600">${escapeHtml(r.memo || '-')}</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <button class="edit-att-btn p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50" data-id="${r.id}" title="수정">
              <i data-lucide="pencil" class="w-4 h-4"></i>
            </button>
            <button class="delete-att-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" data-id="${r.id}" title="삭제">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </td>
        </tr>
      `).join('');
      safeIcons();
    }

    // v324: 사용자 요청 "문자부분 퀄리티 올려주고". 과목에 맞는 수업 내용 문장, 학부모용으로 짧게 다듬은 장단점, 없는 내용은 지어내지 않음
    const DEFAULT_CUSTOM_SMS_FORMAT =
`안녕하세요, {학생이름} 학생 학부모님. 담당 선생님입니다.

{수업내용}

[잘한 점]
{강점}

[보완할 점]
{약점}

{다음계획}

궁금하신 점은 편하게 말씀해 주세요. 감사합니다.`;
    // 예전 기본 양식(그대로 저장된 경우 새 양식으로 바꿔 씀)
    const OLD_DEFAULT_SMS_FORMAT =
`안녕하세요 어머님, {학생이름} 학생 담당 과외 선생님입니다.

오늘 수업에서는 '{최근글제목}' 글쓰기 첨삭을 진행했습니다.

[잘한 점]
{강점}

[보완할 점]
{약점}

다음 수업에서는 '{다음진도}' 진도를 나갈 예정입니다. 감사합니다!`;

    // 분석 결과 한 항목(인용 + 이유 → 고쳐 쓰기)을 학부모가 읽기 좋은 한 줄로 줄임
    function smParentPoint(x) {
      let t = (typeof smTidyMath === 'function' ? smTidyMath(String(x || '')) : String(x || ''));
      t = t.replace(/^\s*\(직접 판단\)\s*/, '');
      t = t.split(/\s*(?:→\s*)?(?:고쳐 쓰기|더 살리기)\s*:/)[0];
      const quoteOnly = (t.match(/^\s*"([^"\n]{2,200})"/) || [])[1] || '';
      t = t.replace(/^\s*"[^"\n]{2,200}"\s*[:：-]?\s*/, '');
      t = t.replace(/\s+/g, ' ').trim() || quoteOnly.trim();
      const first = (t.match(/^.+?[.!?](?=\s|$)/) || [t])[0].trim();
      const two = (t.match(/^.+?[.!?](?=\s|$)\s*.+?[.!?](?=\s|$)/) || [t])[0].trim();
      t = first.length >= 22 ? first : two;
      if (t.length > 70) {
        const cut = t.slice(0, 70);
        const sp = cut.lastIndexOf(' ');
        t = (sp > 40 ? cut.slice(0, sp) : cut).replace(/[,·\s]+$/, '') + ' 등';
      }
      return t;
    }
    function smParentList(arr) {
      const seen = new Set();
      return (Array.isArray(arr) ? arr : []).map(smParentPoint).filter(t => {
        if (!t || seen.has(t)) return false; seen.add(t); return true;
      }).slice(0, 3);
    }
    function smJosa(word, pair) {
      if (typeof korJosa === 'function') return korJosa(word, pair);
      return pair.split('/')[0];
    }

    function buildNarrativeGrowthText(stu) {
      const essays = stu.essays || [];
      if (essays.length === 0) {
        return '아직 저장된 글 데이터가 없습니다. 첫 번째 글과 첨삭 내용을 저장하면 회차별 성장 흐름이 줄글로 요약됩니다.';
      }
      if (essays.length === 1) {
        const e = essays[0];
        const s = (e.strengths || []).join(', ') || '주제 의식';
        const w = (e.weaknesses || []).join(', ') || '세부 표현 다듬기';
        return `${stu.name} 학생은 첫 번째 글 '${e.title}'에서 ${s} 측면의 강점을 보여주었습니다. 다만 ${w} 부분은 앞으로의 수업에서 중점적으로 보완해 나갈 핵심 과제입니다.`;
      }
      const first = essays[0];
      const latest = essays[essays.length - 1];
      const firstWeak = (first.weaknesses || [])[0] || '초기 표현 및 근거 부족';
      const latestStr = (latest.strengths || []).slice(0, 2).join(', ') || '안정적인 문장 구성';
      const latestWeak = (latest.weaknesses || []).slice(0, 2).join(', ') || '심화 논증 보완';

      return `${stu.name} 학생은 총 ${essays.length}회차에 걸쳐 꾸준히 글쓰기 훈련을 이어오며 눈에 띄는 변화를 보여주고 있습니다. 초기('${first.title}')에는 '${firstWeak}' 등의 과제가 주로 지적되었으나, 회차가 거듭되면서 최근('${latest.title}')에는 ${latestStr} 면에서 한층 성숙한 역량이 자리 잡았습니다. 앞으로는 최근 글에서 확인된 '${latestWeak}' 부분을 집중적으로 다듬어 글의 완성도를 더욱 끌어올릴 계획입니다.`;
    }


    function renderWeaknessPrescription(stu) {
      const rxGuide = (tag) => {
        const t = String(tag || '');
        if (/근거|인용|제시문/.test(t)) return '제시문 핵심 논거 2개 이상 직접 찾아 밑줄 후 문단 첫머리에 배치하는 훈련';
        if (/논지|이탈|발문|요구/.test(t)) return '발문 요구 조건(대상·기준·분량) 3단계 체크리스트 작성 후 개요 짜기';
        if (/비교|대조|연결/.test(t)) return '공통 기준축(쟁점) 표를 먼저 그린 뒤 양측 입장 대립쌍 문장화';
        if (/어휘|문장|비문|분량/.test(t)) return '단문 끊어 쓰기(한 문장 45자 이내) 및 접속어 점검 루틴';
        if (/독서|비문학|추론|시간/.test(t)) return '지문 문단별 중심 화제 5자 요약 + 1지문 12분 타임어택 훈련';
        if (/문학|시|소설|보기/.test(t)) return '<보기> 외적 준거 핵심어와 지문 인용구 1:1 대응 선지 소거 훈련';
        if (/화법|작문|언어|매체|문법/.test(t)) return '개념 암기 카드 주 2회 회독 및 고난도 2세트 연속 풀이';
        return '최근 오답/첨삭 노트를 주말마다 재점검하고 유사 기출 2문항 반복 풀이';
      };

      // Essay weakness aggregation
      const eBody = document.getElementById('essayWeaknessRxBody');
      if (eBody) {
        const counts = {};
        (stu.essays || []).forEach(e => {
          (e.weaknesses || []).forEach(w => {
            const k = String(w || '').trim();
            if (k) counts[k] = (counts[k] || 0) + 1;
          });
        });
        const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
        if (!ranked.length) {
          eBody.innerHTML = '<div class="text-slate-400 py-2">누적된 논술 약점 데이터가 쌓이면 Top 3 약점과 맞춤 처방이 자동 표시됩니다.</div>';
        } else {
          eBody.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">${ranked.map(([k, cnt], idx) => `
            <div class="rounded-xl border border-rose-200 bg-white p-3 space-y-1">
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-extrabold text-rose-700">${idx + 1}순위 · ${escapeHtml(k)}</span>
                <span class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">${cnt}회 누적</span>
              </div>
              <p class="text-[11px] text-slate-600 leading-relaxed">${escapeHtml(rxGuide(k))}</p>
            </div>`).join('')}</div>`;
        }
      }

      // Korean weakness & domain aggregation
      const kBody = document.getElementById('korWeaknessRxBody');
      if (kBody) {
        const kScores = Array.isArray(stu.koreanScores) ? stu.koreanScores : [];
        const kCounts = {};
        kScores.forEach(s => {
          (s.weaknesses || []).forEach(w => {
            const k = String(w || '').trim();
            if (k) kCounts[k] = (kCounts[k] || 0) + 1;
          });
        });
        const rankedK = Object.entries(kCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);
        if (!kScores.length) {
          kBody.innerHTML = '<div class="text-slate-400 py-2">모의고사/개별 성적 데이터를 입력하면 취약 유형 Top 3와 자동 처방이 표시됩니다.</div>';
        } else if (!rankedK.length) {
          kBody.innerHTML = '<div class="text-slate-500 py-2">기록된 성적에 취약점 태그를 함께 입력하시면 맞춤형 집중 처방을 생성합니다.</div>';
        } else {
          kBody.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">${rankedK.map(([k, cnt], idx) => `
            <div class="rounded-xl border border-rose-200 bg-white p-3 space-y-1">
              <div class="flex items-center justify-between gap-1">
                <span class="text-xs font-extrabold text-rose-700">${idx + 1}순위 · ${escapeHtml(k)}</span>
                <span class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">${cnt}회 누적</span>
              </div>
              <p class="text-[11px] text-slate-600 leading-relaxed">${escapeHtml(rxGuide(k))}</p>
            </div>`).join('')}</div>`;
        }
      }
    }

    function renderNarrativeGrowthSummary(stu) {
      const el = document.getElementById('narrativeGrowthSummary');
      if (!el) return;
      const essays = stu.essays || [];
      const narrative = buildNarrativeGrowthText(stu);
      if (essays.length <= 1) {
        el.innerHTML = `<p>${escapeHtml(narrative)}</p>`;
        return;
      }
      const milestones = essays.map((e, i) => `${i + 1}회차(${e.date.slice(5)})`).join(' → ');
      el.innerHTML = `
        <p>${escapeHtml(narrative)}</p>
        <p class="text-xs text-indigo-700 font-semibold pt-1">누적 작성 흐름: ${escapeHtml(milestones)}</p>
      `;
    }

    function applyCustomSmsFormat(formatStr) {
      const stu = getActiveStudent();
      const essays = stu && Array.isArray(stu.essays) ? stu.essays : [];
      const progress = stu && Array.isArray(stu.progress) ? stu.progress : [];
      const attendance = stu && Array.isArray(stu.attendance) ? stu.attendance : [];

      const latestEssay = essays.length ? essays[essays.length - 1] : null;
      const nextProgress = progress.find(p => !p.done);
      const latestAtt = [...attendance].sort((a, b) => b.date.localeCompare(a.date))[0];

      const draftTitle = (document.getElementById('essayTitleInput')?.value || '').trim();
      const isKorStu = Boolean(stu && String(stu.subject || '').includes('국어'));
      const korScores = stu && Array.isArray(stu.koreanScores) ? stu.koreanScores : [];
      const latestKor = korScores.length ? korScores[korScores.length - 1] : null;

      const sList = smParentList(isKorStu
        ? (latestKor && latestKor.strengths)
        : ((currentAnalysisDraft && currentAnalysisDraft.strengths && currentAnalysisDraft.strengths.length)
          ? currentAnalysisDraft.strengths
          : (latestEssay && latestEssay.strengths)));
      const wList = smParentList(isKorStu
        ? (latestKor && latestKor.weaknesses)
        : ((currentAnalysisDraft && currentAnalysisDraft.weaknesses && currentAnalysisDraft.weaknesses.length)
          ? currentAnalysisDraft.weaknesses
          : (latestEssay && latestEssay.weaknesses)));

      const stuName = stu ? stu.name : '학생';
      const essayTitle = (currentAnalysisDraft && (draftTitle || currentAnalysisDraft.title))
        ? (draftTitle || currentAnalysisDraft.title)
        : (latestEssay ? latestEssay.title : '');
      const recentTitle = isKorStu
        ? (latestKor ? String(latestKor.title || '국어 모의고사') : '국어 수업')
        : (essayTitle || (stu ? (stu.subject || '인문논술') : '인문논술'));
      const has = (v) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v));
      let lessonStr = '오늘 수업 내용을 정리해 보내드립니다.';
      if (isKorStu && latestKor) {
        const u = latestKor.inputMode === 'count' ? '개' : '점';
        const prevKor = korScores.length > 1 ? korScores[korScores.length - 2] : null;
        const parts = [];
        if (has(latestKor.total)) {
          const sub = [has(latestKor.common) ? `공통 ${latestKor.common}${u}` : '', has(latestKor.elective) ? `선택 ${latestKor.elective}${u}` : ''].filter(Boolean).join(' · ');
          parts.push(`${latestKor.inputMode === 'count' ? '맞힌 개수' : '원점수'} ${latestKor.total}${u}${sub ? `(${sub})` : ''}`);
        }
        if (has(latestKor.pct) && Number(latestKor.pct) > 0) parts.push(`백분위 ${latestKor.pct}%`);
        let line = `'${recentTitle}' 결과를 함께 살펴봤습니다.`;
        if (parts.length) {
          line += ` 점수는 ${parts.join(', ')}`;
          if (prevKor && has(prevKor.total) && has(latestKor.total)) {
            const d = Number(latestKor.total) - Number(prevKor.total);
            line += d > 0 ? `로 직전 시험보다 ${d}${u} 올랐습니다.` : (d < 0 ? `로 직전 시험보다 ${-d}${u} 내려갔습니다.` : `로 직전 시험과 같습니다.`);
          } else {
            line += '입니다.';
          }
        }
        const area = [];
        if (latestKor.readTot > 0 && has(latestKor.readHit)) area.push(`독서 ${latestKor.readHit}/${latestKor.readTot}`);
        if (latestKor.litTot > 0 && has(latestKor.litHit)) area.push(`문학 ${latestKor.litHit}/${latestKor.litTot}`);
        if (latestKor.selTot > 0 && has(latestKor.selHit)) area.push(`선택 ${latestKor.selHit}/${latestKor.selTot}`);
        if (area.length) line += `\n영역별 정답: ${area.join(', ')}`;
        // 강점·약점 태그가 없으면 영역별 정답률로만 사실대로 적음
        const rates = [['독서', latestKor.readHit, latestKor.readTot], ['문학', latestKor.litHit, latestKor.litTot], ['선택', latestKor.selHit, latestKor.selTot]]
          .filter(r => r[2] > 0 && has(r[1])).map(r => ({ n: r[0], h: Number(r[1]), t: Number(r[2]), q: Number(r[1]) / Number(r[2]) }));
        if (rates.length >= 2) {
          const sorted = [...rates].sort((x, y) => y.q - x.q);
          const hi = sorted[0], lo = sorted[sorted.length - 1];
          if (hi.q > lo.q) {
            if (!sList.length) sList.push(`${hi.n} 영역 정답률이 가장 높음(${hi.h}/${hi.t})`);
            if (!wList.length) wList.push(`${lo.n} 영역 정답률이 상대적으로 낮음(${lo.h}/${lo.t})`);
          }
        }
        lessonStr = line;
      } else if (!isKorStu && essayTitle) {
        lessonStr = `오늘은 '${essayTitle}' 글을 함께 첨삭했습니다.`;
      }
      const sText = sList.map(x => `• ${x}`).join('\n');
      const wText = wList.map(x => `• ${x}`).join('\n');
      const nextTitle = nextProgress ? nextProgress.title : '';
      const planStr = nextTitle
        ? `다음 수업에서는 '${nextTitle}'${smJosa(nextTitle, '을/를')} 진행할 예정입니다.`
        : (wList.length ? '다음 수업에서는 오늘 보완할 점을 중심으로 이어서 연습하겠습니다.' : '다음 수업도 오늘 내용을 바탕으로 이어 가겠습니다.');
      const attStr = latestAtt ? `${latestAtt.date} ${latestAtt.status}` : '출석';
      const growthStr = stu ? (isKorStu ? buildKoreanGrowthText(stu) : buildNarrativeGrowthText(stu)) : '꾸준한 학습을 통해 실력을 높여가고 있습니다.';

      const hwList = stu && Array.isArray(stu.homeworks) ? stu.homeworks : [];
      const hwItems = hwList.length ? hwList : progress.filter(p => p.hwStatus);
      const latestHw = hwItems.length ? hwItems[hwItems.length - 1] : null;
      const hwSt = latestHw ? (latestHw.status || latestHw.hwStatus || '미완료') : '';
      const hwStr = latestHw
        ? `'${latestHw.title}' ${hwSt}${latestHw.feedback ? ' (' + latestHw.feedback + ')' : (latestHw.note ? ' (' + latestHw.note + ')' : '')}`
        : '과제 특이사항 없음';

      let fmtUse = (!formatStr || String(formatStr).trim() === OLD_DEFAULT_SMS_FORMAT.trim()) ? DEFAULT_CUSTOM_SMS_FORMAT : String(formatStr);
      // 예전 양식 문장(국어 학생에게도 '글쓰기 첨삭'이라 나오던 것)은 과목에 맞는 문장으로
      fmtUse = fmtUse.replace("오늘 수업에서는 '{최근글제목}' 글쓰기 첨삭을 진행했습니다.", '{수업내용}')
        .replace("다음 수업에서는 '{다음진도}' 진도를 나갈 예정입니다.", '{다음계획}');
      formatStr = fmtUse;
      let outMsg = fmtUse
        .replace(/\{학생이름\}/g, stuName)
        .replace(/\{수업내용\}/g, lessonStr)
        .replace(/\{다음계획\}/g, planStr)
        .replace(/\{최근글제목\}/g, recentTitle)
        .replace(/\{강점\}/g, sText)
        .replace(/\{약점\}/g, wText)
        .replace(/\{다음진도\}/g, nextTitle)
        .replace(/\{출결상태\}/g, attStr)
        .replace(/\{과제현황\}/g, hwStr)
        .replace(/\{성장요약\}/g, growthStr);
      if (latestHw && !/\{과제현황\}/.test(formatStr || '') && !outMsg.includes(hwStr)) {
        outMsg = outMsg.replace(/\n*(궁금하신 점은[^\n]*|감사합니다[^\n]*)\s*$/, (m, last) => `\n\n[과제 확인]\n${hwStr}\n\n${last}`);
        if (!outMsg.includes(hwStr)) outMsg += `\n\n[과제 확인]\n${hwStr}`;
      }
      // 내용이 없는 [제목] 칸은 지우고, 빈 줄은 한 줄로
      const lines = outMsg.split('\n');
      const kept = lines.filter((ln, i) => {
        if (!/^\s*\[[^\]\n]{1,12}\]\s*$/.test(ln)) return true;
        const next = lines[i + 1];
        return next !== undefined && next.trim() !== '' && !/^\s*\[[^\]\n]{1,12}\]\s*$/.test(next);
      });
      return kept.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    function updateSmsLinkAndCount() {
      const body = document.getElementById('smsBodyInput').value || '';
      document.getElementById('smsCharCount').textContent = `${body.length}자 (${body.length > 45 ? 'LMS 장문' : 'SMS 단문'})`;
    }

    function renderSmsTab() {
      const stu = getActiveStudent();
      const fmt = (!state.customSmsFormat || String(state.customSmsFormat).trim() === OLD_DEFAULT_SMS_FORMAT.trim()) ? DEFAULT_CUSTOM_SMS_FORMAT : state.customSmsFormat;
      document.getElementById('customSmsFormatInput').value = fmt;
      if (!stu) {
        document.getElementById('smsPhoneInput').value = '';
        document.getElementById('smsBodyInput').value = applyCustomSmsFormat(fmt);
        updateSmsLinkAndCount();
        document.getElementById('smsHistoryList').innerHTML = '<div class="text-center py-8 text-xs text-slate-400">먼저 상단 학생 목록(▾)을 눌러 새 학생을 등록해 주세요.</div>';
        return;
      }
      document.getElementById('smsPhoneInput').value = stu.parentPhone || '';
      document.getElementById('smsBodyInput').value = applyCustomSmsFormat(fmt);
      updateSmsLinkAndCount();

      const histEl = document.getElementById('smsHistoryList');
      const logs = [...(stu.smsHistory || [])].reverse();
      if (logs.length === 0) {
        histEl.innerHTML = `<div class="text-center py-8 text-xs text-slate-400">아직 기록된 문자 발송 이력이 없습니다.</div>`;
        return;
      }
      histEl.innerHTML = logs.map(l => `
        <div class="rounded-xl border border-slate-200 p-3 bg-slate-50/70 text-xs space-y-1">
          <div class="flex items-center justify-between text-slate-500 font-medium">
            <span>${l.phone ? escapeHtml(l.phone) : '학부모 안내'}</span>
            <span>${escapeHtml(l.date)}</span>
          </div>
          <p class="text-slate-800 whitespace-pre-wrap leading-relaxed">${escapeHtml(l.body)}</p>
        </div>
      `).join('');
    }

    // ── '오늘' 화면 · 수업 기록 창 · 수업 시간표 · 전체 검색 (사용자 요청 2026-12-12: "내부 ui는 너가 말한대로 바꿔줘") ──
    // 수업 요일·시간은 학생마다 stu.lessons = [{ d: 0~6(일~토), t: '19:00~21:00' }] 로 계정 state에 함께 저장.
    const TD_DAYS = ['일', '월', '화', '수', '목', '금', '토'];
    const TD_WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
    function tdLocalDate(dt) {
      const d = dt || new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function tdLessons(stu) {
      return (stu && Array.isArray(stu.lessons) ? stu.lessons : [])
        .filter(l => l && Number.isInteger(l.d) && l.d >= 0 && l.d <= 6)
        .slice().sort((a, b) => String(a.t || '').localeCompare(String(b.t || '')));
    }
    function tdOpenModal(id) { const m = document.getElementById(id); if (m) { m.classList.remove('hidden'); m.classList.add('flex'); } }
    function tdCloseModal(id) { const m = document.getElementById(id); if (m) { m.classList.add('hidden'); m.classList.remove('flex'); } }
    function tdSelectStudent(id) {
      if (!id || id === state.activeStudentId) return;
      state.activeStudentId = id;
      saveState();
      renderAll();
    }

    // v292: 처음 온 선생님에게 시작 순서를 보여 줌(학생 → 수업 시간 → 수업료 → 캘린더). 앞의 셋을 다 하거나 닫으면 안 보임
    function renderStartCard() {
      const box = document.getElementById('todayStartCard');
      if (!box) return;
      const students = Array.isArray(state.students) ? state.students : [];
      const steps = [
        { k: 'stu', t: '학생 추가하기', d: '이름과 학년만 넣으면 돼요.', done: students.length > 0, b: '학생 추가' },
        { k: 'time', t: '매주 수업 시간 정하기', d: '오늘 탭과 시간표에 수업이 떠요.', done: students.some(s => tdLessons(s).length), b: '시간 정하기' },
        { k: 'fee', t: '수업료 정하기', d: '월마다 또는 횟수마다, 받을 차례를 알려 드려요.', done: typeof tuCfg === 'function' && students.some(s => tuCfg(s)), b: '수업료 정하기' },
        { k: 'cal', t: '휴대폰 캘린더와 연동하기 (선택)', d: '수업이 구글·삼성 캘린더에 자동으로 들어가요.', done: typeof _gcal !== 'undefined' && Boolean(_gcal && _gcal.on), b: '연동하기' }
      ];
      const need = steps.slice(0, 3).some(x => !x.done);
      if (!need || state.startCardClosed) { box.classList.add('hidden'); box.innerHTML = ''; return; }
      const doneN = steps.filter(x => x.done).length;
      box.classList.remove('hidden');
      box.innerHTML = `<div class="sm-start-head"><div><b>처음이면 이 순서로 해 보세요</b><span>${doneN} / ${steps.length} 완료</span></div><button type="button" class="sm-start-x" data-start="close" aria-label="시작 안내 닫기">닫기</button></div>
        <ol class="sm-start-list">${steps.map((x, i) => `<li class="${x.done ? 'is-done' : ''}"><span class="sm-start-n">${x.done ? '✓' : i + 1}</span><div class="sm-start-t"><b>${x.t}</b><span>${x.d}</span></div>${x.done ? '<em>했어요</em>' : `<button type="button" data-start="${x.k}">${x.b}</button>`}</li>`).join('')}</ol>`;
      box.querySelectorAll('[data-start]').forEach(btn => btn.onclick = () => {
        const k = btn.dataset.start;
        if (k === 'close') { state.startCardClosed = true; saveState(); renderStartCard(); return; }
        if (k === 'stu') { const m = document.getElementById('addStudentModal'); if (m) { m.classList.remove('hidden'); m.classList.add('flex'); const nm = document.getElementById('newStudentName'); if (nm) setTimeout(() => nm.focus(), 60); } return; }
        if (k === 'time') { if (typeof openScheduleEditor === 'function') openScheduleEditor(); return; }
        if (k === 'fee') { switchTab('tuition'); return; }
        if (k === 'cal') { switchTab('schedule'); setTimeout(() => { const el = document.getElementById('calSyncPanel'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120); }
      });
    }
    function renderTodayTab() {
      const panel = document.getElementById('tab-today');
      if (!panel) return;
      renderStartCard();
      const now = new Date();
      const today = tdLocalDate(now);
      const dow = now.getDay();
      const students = Array.isArray(state.students) ? state.students : [];
      const lbl = document.getElementById('todayDateLabel');
      if (lbl) lbl.textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${TD_DAYS[dow]}요일`;

      const todays = [];
      students.forEach(s => smDayLessons(s, today).filter(smActive).forEach(x => todays.push({ s, t: x.t || '', mk: x.kind === 'makeup' })));
      todays.sort((a, b) => a.t.localeCompare(b.t));
      const anyLessons = students.some(s => tdLessons(s).length);
      const title = document.getElementById('todayTitle');
      if (title) title.textContent = todays.length ? `오늘 수업 ${todays.length}개` : '오늘';

      const list = document.getElementById('todayLessonList');
      if (list) {
        if (!students.length) {
          list.innerHTML = '<p class="text-sm text-slate-500 py-6 text-center">먼저 학생을 추가해 주세요.</p>';
        } else if (!todays.length) {
          list.innerHTML = `<div class="py-5 text-center space-y-3">
              <p class="text-sm text-slate-500">${anyLessons ? '오늘은 수업이 없어요.' : '학생마다 수업 요일과 시간을 정하면 오늘 수업이 여기에 떠요.'}</p>
              ${anyLessons ? '' : '<button type="button" data-td-schedule class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold">수업 시간 정하기</button>'}
            </div>`;
        } else {
          list.innerHTML = todays.map(({ s, t, mk }) => {
            const done = (s.attendance || []).some(a => a && a.date === today);
            return `<div class="flex items-center gap-3 py-3 border-t border-slate-100 first:border-t-0">
                <div class="w-24 shrink-0 text-sm font-semibold text-slate-900 tabular-nums">${escapeHtml(t || '시간 미정')}</div>
                <button type="button" data-td-pick="${escapeHtml(s.id)}" class="flex-1 min-w-0 text-left">
                  <div class="text-sm font-bold text-slate-900 truncate">${escapeHtml(s.name)}</div>
                  <div class="text-xs text-slate-500 truncate">${mk ? '<span class="text-indigo-600 font-semibold">보강</span> · ' : ''}${escapeHtml(s.grade || '학년 미정')} · ${escapeHtml(s.subject || '인문논술')}</div>
                </button>
                ${done
                  ? '<span class="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold">기록함</span>'
                  : `<button type="button" data-td-record="${escapeHtml(s.id)}" class="shrink-0 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">수업 기록</button>`}
              </div>`;
          }).join('');
        }
      }

      const hwBox = document.getElementById('todayHwList');
      if (hwBox) {
        const items = [];
        students.forEach(s => (Array.isArray(s.homeworks) ? s.homeworks : []).forEach(h => {
          if (h && h.status !== '완료') items.push({ s, h });
        }));
        items.sort((a, b) => (a.h.dueDate || '9999').localeCompare(b.h.dueDate || '9999'));
        hwBox.innerHTML = items.length ? items.slice(0, 6).map(({ s, h }) => {
          const late = h.dueDate && h.dueDate < today;
          return `<button type="button" data-td-hw="${escapeHtml(s.id)}" class="w-full text-left py-2.5 border-t border-slate-100 first:border-t-0">
              <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(h.title)}</div>
              <div class="text-xs ${late ? 'text-rose-600' : 'text-slate-500'}">${escapeHtml(s.name)} · ${h.startDate && h.startDate > today ? apMd(h.startDate) + ' 시작 · ' : ''}${h.dueDate ? apMd(h.dueDate) + (late ? ' 기한 지남' : '까지') : '기한 없음'} · ${escapeHtml(h.status || '미완료')}</div>
            </button>`;
        }).join('') + (items.length > 6 ? `<p class="pt-2 text-xs text-slate-400">외 ${items.length - 6}개</p>` : '')
          : '<p class="text-sm text-slate-500 py-4 text-center">확인할 과제가 없어요.</p>';
      }

      // 이번주 수업 (사용자 요청 2026-12-12): 월~일 시간표 + 이번 주에 잡힌 보강, 아래에 오늘 일정
      const grid = document.getElementById('todayWeekGrid');
      if (grid) {
        const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((dow + 6) % 7));
        const days = TD_WEEK_ORDER.map((d, i) => {
          const dt = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
          const ds = tdLocalDate(dt);
          const rows = [];
          students.forEach(s => smDayLessons(s, ds).filter(smActive).forEach(x => rows.push({ s, t: x.t || '', mk: x.kind === 'makeup' })));
          rows.sort((a, b) => a.t.localeCompare(b.t));
          return { d, dt, ds, rows, isToday: ds === today, past: ds < today };
        });
        const chip = ({ s, t, mk }) => `<button type="button" data-td-sched="${escapeHtml(s.id)}" class="w-full text-left mb-1 rounded-lg bg-white px-2 py-1.5">
            <div class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(t || '시간 미정')}${mk ? ' · <span class="text-indigo-600 font-semibold">보강</span>' : ''}</div>
            <div class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(s.name)}</div>
          </button>`;
        const total = days.reduce((n, x) => n + x.rows.length, 0);
        if (!students.length || !total) {
          grid.innerHTML = `<p class="text-sm text-slate-500 py-3">${students.length ? '이번 주에 잡힌 수업이 없어요.' : '먼저 학생을 추가해 주세요.'}</p>`;
        } else {
          grid.innerHTML = `<div class="hidden md:grid grid-cols-7 gap-2">${days.map(x => `<div class="rounded-xl p-2 ${x.isToday ? 'bg-indigo-50' : 'bg-slate-50'} ${x.past ? 'opacity-60' : ''} min-h-[96px] min-w-0">
                <div class="text-xs font-bold ${x.isToday ? 'text-indigo-700' : 'text-slate-500'} mb-1.5">${TD_DAYS[x.d]} <span class="font-medium tabular-nums">${x.dt.getMonth() + 1}/${x.dt.getDate()}</span></div>
                ${x.rows.map(chip).join('')}
              </div>`).join('')}</div>
            <div class="md:hidden space-y-1.5">${days.filter(x => x.rows.length).map(x => `<div class="flex gap-3 rounded-xl p-2.5 ${x.isToday ? 'bg-indigo-50' : 'bg-slate-50'} ${x.past ? 'opacity-60' : ''}">
                <div class="w-12 shrink-0 text-xs font-bold ${x.isToday ? 'text-indigo-700' : 'text-slate-500'}">${TD_DAYS[x.d]}<div class="font-medium tabular-nums">${x.dt.getMonth() + 1}/${x.dt.getDate()}</div></div>
                <div class="flex-1 min-w-0 grid grid-cols-2 gap-1">${x.rows.map(chip).join('')}</div>
              </div>`).join('')}</div>`;
        }
      }

      panel.querySelectorAll('[data-td-record]').forEach(b => b.onclick = () => openLessonRecord(b.dataset.tdRecord));
      panel.querySelectorAll('[data-td-pick]').forEach(b => b.onclick = () => { tdSelectStudent(b.dataset.tdPick); const st = getActiveStudent(); if (st) showToast(`${st.name} 학생을 골랐어요.`, 'info'); });
      panel.querySelectorAll('[data-td-sched]').forEach(b => b.onclick = () => { tdSelectStudent(b.dataset.tdSched); openScheduleEditor(); });
      panel.querySelectorAll('[data-td-hw]').forEach(b => b.onclick = () => { tdSelectStudent(b.dataset.tdHw); switchTab('homework'); });
      panel.querySelectorAll('[data-td-schedule]').forEach(b => b.onclick = () => openScheduleEditor());
      const fw = document.getElementById('todayFollowWrap'), fl = document.getElementById('todayFollowList');
      if (fw && fl) {
        const fu = consultFollowUps();
        fw.classList.toggle('hidden', !fu.length);
        fl.innerHTML = fu.slice(0, 5).map(({ s, c }) => `<button type="button" data-td-follow="${escapeHtml(s.id)}" class="w-full text-left py-2 border-t border-slate-100 first:border-t-0">
            <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(c.next || c.body || '상담 후속 연락')}</div>
            <div class="text-xs ${c.nextDate < today ? 'text-rose-600' : 'text-slate-500'}">${escapeHtml(s.name)} · ${apMd(c.nextDate)} ${c.nextDate < today ? '연락일 지남' : '오늘 연락'}</div>
          </button>`).join('');
        fl.querySelectorAll('[data-td-follow]').forEach(b => b.onclick = () => { tdSelectStudent(b.dataset.tdFollow); switchTab('consult'); });
      }
      renderGlanceBox();
      renderDdayBox();
    }

    // 수업 기록 창: 출결 + 마친 진도 + 지난 과제 상태 + 새 과제 + 메모를 한 번에
    let _lrStuId = '';
    let _lrStatus = '출석';
    function openLessonRecord(stuId) {
      const stu = (state.students || []).find(s => s.id === stuId) || getActiveStudent();
      if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
      _lrStuId = stu.id;
      const now = new Date();
      const todayLesson = tdLessons(stu).find(l => l.d === now.getDay());
      document.getElementById('lrStuName').textContent = stu.name;
      document.getElementById('lrDate').value = tdLocalDate(now);
      document.getElementById('lrTime').value = (todayLesson && todayLesson.t) || '19:00~21:00';
      document.getElementById('lrMemo').value = '';
      document.getElementById('lrNewProgress').value = '';
      document.getElementById('lrHwTitle').value = '';
      document.getElementById('lrHwDue').value = '';
      lrSetStatus('출석');
      _lrPlanAbs = '';
      { const _mb = document.querySelector('#lessonRecordModal [data-lr-status="보강"]'); const _n = mkInfo(stu).free.length; if (_mb) { _mb.disabled = !_n; _mb.title = _n ? `보강할 결석 ${_n}회` : '보강할 결석이 없어요'; } }
      { const _p = mpPlans(stu).find(p => p.date === tdLocalDate(now)); if (_p) { _lrPlanAbs = _p.absId; lrSetStatus('보강'); if (_p.time) document.getElementById('lrTime').value = _p.time; } }
      const sel = document.getElementById('lrProgress');
      const pend = (stu.progress || []).filter(p => p && !p.done);
      sel.innerHTML = '<option value="">선택 안 함</option>' + pend.map((p, i) => `<option value="${escapeHtml(p.id)}" ${i === 0 ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('');
      const hwWrap = document.getElementById('lrOldHw');
      const open = (stu.homeworks || []).filter(h => h && h.status !== '완료');
      hwWrap.innerHTML = open.length ? open.map(h => `<div class="flex items-center justify-between gap-2 py-1.5">
          <span class="text-sm text-slate-700 truncate">${escapeHtml(h.title)}</span>
          <select data-lr-hw="${escapeHtml(h.id)}" class="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
            ${['미완료', '부분완료', '완료'].map(v => `<option value="${v}" ${v === (h.status || '미완료') ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>`).join('') : '<p class="text-xs text-slate-400">남은 과제가 없어요.</p>';
      tdOpenModal('lessonRecordModal');
    }
    function lrSetStatus(v) {
      _lrStatus = v;
      document.querySelectorAll('#lessonRecordModal [data-lr-status]').forEach(b => {
        const on = b.dataset.lrStatus === v;
        b.classList.toggle('bg-white', on);
        b.classList.toggle('shadow-sm', on);
        b.classList.toggle('text-slate-900', on);
        b.classList.toggle('text-slate-500', !on);
      });
    }
    function saveLessonRecord(thenSms) {
      const stu = (state.students || []).find(s => s.id === _lrStuId);
      if (!stu) return;
      const date = document.getElementById('lrDate').value || tdLocalDate();
      const memo = document.getElementById('lrMemo').value.trim();
      const stamp = Date.now();
      if (!Array.isArray(stu.attendance)) stu.attendance = [];
      { const _te = smTimeErr(document.getElementById('lrTime').value); if (_te) { showToast(_te, 'warning'); return; } }
      let _mkFor = '';
      if (_lrStatus === '보강') {
        const _fr = mkInfo(stu).free;
        const _f = _fr.find(a => a.id === _lrPlanAbs) || _fr[0];
        if (!_f) { showToast('결석이 있어야 보강을 기록할 수 있어요.', 'warning'); return; }
        _mkFor = _f.id;
      }
      stu.attendance.push({ id: 'a-' + stamp, date, status: _lrStatus, ...(_mkFor ? { makeupFor: _mkFor } : {}), time: document.getElementById('lrTime').value.trim() || '19:00~21:00', memo });
      if (_mkFor) mpDropFor(stu, _mkFor);
      if (!Array.isArray(stu.progress)) stu.progress = [];
      const pid = document.getElementById('lrProgress').value;
      const pItem = pid ? stu.progress.find(p => p.id === pid) : null;
      if (pItem) pItem.done = true;
      const newP = document.getElementById('lrNewProgress').value.trim();
      if (newP) stu.progress.push({ id: 'p-' + stamp, title: newP, targetDate: date, hwStatus: '', note: '', done: true });
      if (!Array.isArray(stu.homeworks)) stu.homeworks = [];
      document.querySelectorAll('#lrOldHw [data-lr-hw]').forEach(sel => {
        const h = stu.homeworks.find(x => x.id === sel.dataset.lrHw);
        if (h) h.status = sel.value;
      });
      const hwTitle = document.getElementById('lrHwTitle').value.trim();
      if (hwTitle) stu.homeworks.push({ id: 'hw-' + stamp, title: hwTitle, startDate: document.getElementById('lrDate').value, dueDate: document.getElementById('lrHwDue').value, category: '', status: '미완료', note: '', feedback: '' });
      state.activeStudentId = stu.id;
      saveState();
      tdCloseModal('lessonRecordModal');
      renderAll();
      showToast(`${stu.name} 학생 수업을 기록했어요.`, 'success');
      if (thenSms) switchTab('sms');
      else renderTodayTab();
    }

    // 수업 시간표 편집 (지금 고른 학생)
    function openScheduleEditor() {
      const stu = getActiveStudent();
      if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
      document.getElementById('scStuName').textContent = stu.name;
      const have = tdLessons(stu);
      document.getElementById('scRows').innerHTML = TD_WEEK_ORDER.map(d => {
        const l = have.find(x => x.d === d);
        return `<div class="flex items-center gap-3 py-1.5">
            <label class="flex items-center gap-2 w-20 shrink-0 text-sm font-semibold text-slate-700"><input type="checkbox" data-sc-day="${d}" ${l ? 'checked' : ''}> ${TD_DAYS[d]}요일</label>
            <input type="text" data-sc-time="${d}" data-time-range inputmode="numeric" autocomplete="off" maxlength="11" value="${escapeHtml((l && l.t) || '')}" placeholder="숫자만, 19:00~21:00" class="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm" />
          </div>`;
      }).join('');
      tdOpenModal('scheduleModal');
    }
    function saveScheduleEditor() {
      const stu = getActiveStudent();
      if (!stu) return;
      const next = [];
      let _scBad = '';
      document.querySelectorAll('#scRows [data-sc-day]').forEach(cb => {
        const _ti = document.querySelector(`#scRows [data-sc-time="${cb.dataset.scDay}"]`);
        if (cb.checked && !_scBad && _ti) _scBad = smTimeErr(_ti.value);
      });
      if (_scBad) { showToast(_scBad, 'warning'); return; }
      document.querySelectorAll('#scRows [data-sc-day]').forEach(cb => {
        const d = Number(cb.dataset.scDay);
        const t = (document.querySelector(`#scRows [data-sc-time="${d}"]`).value || '').trim().slice(0, 30);
        if (cb.checked) next.push({ d, t: t || '19:00~21:00' });
      });
      stu.lessons = next;
      saveState(); smCalFlush();
      tdCloseModal('scheduleModal');
      renderTodayTab();
      if (typeof renderScheduleTab === 'function') renderScheduleTab();
      showToast(`${stu.name} 학생 수업 시간을 저장했어요.`, 'success');
    }

    function initTodayFeatures() {
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
      on('todayRecordBtn', () => openLessonRecord(state.activeStudentId));
      on('todayScheduleBtn', openScheduleEditor);
      on('closeLessonRecordBtn', () => tdCloseModal('lessonRecordModal'));
      on('lrSaveBtn', () => saveLessonRecord(false));
      on('lrSaveSmsBtn', () => saveLessonRecord(true));
      document.querySelectorAll('#lessonRecordModal [data-lr-status]').forEach(b => b.addEventListener('click', () => lrSetStatus(b.dataset.lrStatus)));
      on('closeScheduleBtn', () => tdCloseModal('scheduleModal'));
      on('scSaveBtn', saveScheduleEditor);
      on('mobileMoreBtn', () => tdOpenModal('mobileMoreModal'));
      on('closeMobileMoreBtn', () => tdCloseModal('mobileMoreModal'));
      document.querySelectorAll('#mobileMoreModal .mobile-tab-btn').forEach(b => b.addEventListener('click', () => tdCloseModal('mobileMoreModal')));
      ['lessonRecordModal', 'scheduleModal', 'mobileMoreModal'].forEach(id => {
        const m = document.getElementById(id);
        if (m) m.addEventListener('click', (e) => { if (e.target === m) tdCloseModal(id); });
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          tdCloseModal('mobileMoreModal');
          tdCloseModal('ddayModal');
          tdCloseModal('makeupPlanModal');
        }
      });
    }

    // ===== 사용자 요청 2026-12-12: 진도·과제·출결 한눈에 / 시험 D-day / 상담 기록 / 수업료 =====
    function apAttHtml(stu) {
      const c = { 출석: 0, 지각: 0, 결석: 0, 보강: 0 };
      ((stu && stu.attendance) || []).forEach(a => { if (a && c[a.status] !== undefined) c[a.status]++; });
      return `<div class="is-in"><dt>출석</dt><dd>${c['출석']}회</dd></div>
        <div class="is-late"><dt>지각</dt><dd>${c['지각']}회</dd></div>
        <div class="is-out"><dt>결석</dt><dd>${c['결석']}회</dd></div>
        <div class="is-make"><dt>보강</dt><dd>${c['보강']}회</dd></div>`;
    }
    function apMd(dateStr) { const m = String(dateStr || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? `${Number(m[1])}.${Number(m[2])}` : ''; }
    function hwPeriodText(h) {
      if (!h) return '';
      if (h.startDate && h.dueDate) return `${apMd(h.startDate)} ~ ${apMd(h.dueDate)}`;
      if (h.dueDate) return `${apMd(h.dueDate)}까지`;
      if (h.startDate) return `${apMd(h.startDate)}부터`;
      return '';
    }

    function renderGlanceBox() {
      const box = document.getElementById('todayGlance');
      if (!box) return;
      const head = document.getElementById('todayGlanceTitle');
      const stu = getActiveStudent();
      if (!stu) { if (head) head.textContent = '진도·과제·출결'; box.innerHTML = '<p class="ap-empty text-center py-4">먼저 학생을 추가해 주세요.</p>'; return; }
      if (head) head.textContent = `${stu.name} 학생 진도·과제·출결`;
      const prog = Array.isArray(stu.progress) ? stu.progress : [];
      const done = prog.filter(p => p && p.done).length;
      const pct = prog.length ? Math.round(done / prog.length * 100) : 0;
      let idx = prog.findIndex(p => p && !p.done);
      const nextId = idx >= 0 ? prog[idx].id : '';
      if (idx < 0) idx = prog.length;
      const start = Math.max(0, Math.min(idx - 2, prog.length - 4));
      const shown = prog.slice(start, start + 4);
      const hws = Array.isArray(stu.homeworks) ? stu.homeworks : [];
      const hwDone = hws.filter(h => h && h.status === '완료').length;
      box.innerHTML = `<div class="grid xl:grid-cols-2 gap-3">
          <div class="ap-prog ap-glance min-w-0" role="button" tabindex="0" data-glance="progress" aria-label="진도 관리로 가기">
            <div class="ap-prog-head"><b>나아가야 할 진도</b><span>${done} / ${prog.length} 완료</span></div>
            <div class="ap-prog-bar"><i style="width:${pct}%"></i></div>
            ${shown.length ? `<ul class="ap-prog-list">${shown.map(p => `<li class="${p.done ? 'is-done' : ''} ${p.id === nextId ? 'is-next' : ''}"><i></i><span>${escapeHtml(p.title)}</span>${p.id === nextId ? '<em class="ap-next">다음 진도</em>' : ''}</li>`).join('')}</ul>` : '<p class="ap-empty">진도를 추가하면 여기에 보여요.</p>'}
          </div>
          <div class="flex flex-col gap-3 min-w-0">
            <div class="ap-prog ap-glance" role="button" tabindex="0" data-glance="homework" aria-label="과제 관리로 가기">
              <div class="ap-prog-head"><b>과제 완료도</b><span>${hwDone} / ${hws.length} 완료</span></div>
              <div class="ap-prog-bar" style="margin-bottom:0"><i style="width:${hws.length ? Math.round(hwDone / hws.length * 100) : 0}%"></i></div>
            </div>
            <dl class="ap-att ap-glance rounded-xl" role="button" tabindex="0" data-glance="attendance" aria-label="출결 관리로 가기">${apAttHtml(stu)}</dl>
          </div>
        </div>`;
      box.querySelectorAll('[data-glance]').forEach(el => {
        el.onclick = () => switchTab(el.dataset.glance);
        el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchTab(el.dataset.glance); } };
      });
    }

    // 시험 D-day: stu.ddays = [{ id, name, date, goal }]
    function ddDiff(dateStr) {
      const t = new Date(tdLocalDate(new Date()) + 'T00:00:00');
      const d = new Date(String(dateStr) + 'T00:00:00');
      return Math.round((d - t) / 86400000);
    }
    function ddLabel(n) { return n === 0 ? 'D-day' : (n > 0 ? `D-${n}` : `D+${-n}`); }
    function ddAll() {
      const out = [];
      (state.students || []).forEach(s => (Array.isArray(s.ddays) ? s.ddays : []).forEach(x => {
        if (!x || !x.date) return;
        const n = ddDiff(x.date);
        if (!isNaN(n) && n >= -1) out.push({ s, x, n });
      }));
      return out.sort((a, b) => a.n - b.n);
    }
    function openDdayModal() {
      const students = state.students || [];
      if (!students.length) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
      document.getElementById('ddStu').innerHTML = students.map(s => `<option value="${escapeHtml(s.id)}" ${s.id === state.activeStudentId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
      ['ddName', 'ddDate', 'ddGoal'].forEach(id => { document.getElementById(id).value = ''; });
      tdOpenModal('ddayModal');
      setTimeout(() => { const el = document.getElementById('ddName'); if (el) el.focus(); }, 50);
    }
    function saveDday() {
      const stu = (state.students || []).find(s => s.id === document.getElementById('ddStu').value);
      const name = document.getElementById('ddName').value.trim();
      const date = document.getElementById('ddDate').value;
      if (!stu) return;
      if (!name || !date) { showToast('시험 이름과 날짜를 넣어 주세요.', 'warning'); return; }
      if (!Array.isArray(stu.ddays)) stu.ddays = [];
      stu.ddays.push({ id: 'dd-' + Date.now(), name: name.slice(0, 60), date, goal: document.getElementById('ddGoal').value.trim().slice(0, 60) });
      saveState();
      tdCloseModal('ddayModal');
      renderTodayTab();
      showToast(`${stu.name} 학생 시험을 추가했어요.`, 'success');
    }
    function renderDdayBox() {
      const box = document.getElementById('todayDdayList');
      if (!box) return;
      const list = ddAll();
      box.innerHTML = list.length ? list.slice(0, 6).map(({ s, x, n }) => `<div class="flex items-center gap-3 py-2.5 border-t border-slate-100 first:border-t-0">
          <span class="ap-dday ${n <= 7 ? 'is-near' : ''}">${ddLabel(n)}</span>
          <div class="flex-1 min-w-0">
            <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(x.name)}</div>
            <div class="text-xs text-slate-500 truncate">${escapeHtml(s.name)} · ${apMd(x.date)}${x.goal ? ' · 목표 ' + escapeHtml(x.goal) : ''}</div>
          </div>
          <button type="button" data-dd-sid="${escapeHtml(s.id)}" data-dd-id="${escapeHtml(x.id)}" class="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="지우기" aria-label="${escapeHtml(x.name)} 지우기"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>`).join('') + (list.length > 6 ? `<p class="pt-2 text-xs text-slate-400">외 ${list.length - 6}개</p>` : '')
        : '<p class="text-sm text-slate-500 py-4 text-center">다가오는 시험이 없어요.</p>';
      box.querySelectorAll('[data-dd-id]').forEach(b => b.onclick = () => {
        const stu = (state.students || []).find(s => s.id === b.dataset.ddSid);
        if (!stu || !Array.isArray(stu.ddays) || !confirm('이 시험을 지울까요?')) return;
        stu.ddays = stu.ddays.filter(x => x.id !== b.dataset.ddId);
        saveState();
        renderTodayTab();
      });
      safeIcons();
    }

