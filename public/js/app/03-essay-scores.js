    // v319: AI 글에 섞여 나오는 수식 표기($\rightarrow$ 같은 글자)를 보통 기호로 바꾸고, 요약·분석을 문단과 줄로 나눠 보기 쉽게 함(사용자 요청 12-31 "엔터키같이 문단 나누거나 줄바꿈으로 보기 쉽게, $RIGHTARROW$ 이런 건 없애줘")
    function smTidyMath(t) {
      return String(t == null ? '' : t)
        .replace(/\$+\s*\\*\s*(?:long)?leftrightarrow\s*\$+/gi, '↔').replace(/\\+(?:long)?leftrightarrow/gi, '↔')
        .replace(/\$+\s*\\*\s*(?:long)?(?:rightarrow|to)\s*\$+/gi, '→').replace(/\\+(?:long)?rightarrow|\\+to\b/gi, '→')
        .replace(/\$+\s*\\*\s*(?:long)?leftarrow\s*\$+/gi, '←').replace(/\\+(?:long)?leftarrow/gi, '←')
        .replace(/\$+\s*(?:\\+)?(?:right|left)?arrow\s*\$+/gi, '→')
        .replace(/\\+times/g, '×').replace(/\\+cdot/g, '·').replace(/\\+neq\b/g, '≠').replace(/\\+leq?\b/g, '≤').replace(/\\+geq?\b/g, '≥')
        .replace(/\\+(?:text|mathrm|textbf)\{([^{}]*)\}/g, '$1')
        .replace(/\$\$?([^$\n]{1,60})\$\$?/g, '$1')
        .replace(/\$(?!\d)/g, '')
        .replace(/\*\*([^*\n]+)\*\*/g, '$1')
        .replace(/[ \t]+$/gm, '');
    }
    function smTidySummary(t) {
      let x = smTidyMath(t).replace(/\r/g, '');
      // 큰 제목([핵심 개념어] 등)은 앞에 빈 줄을 두고 제목만 한 줄로
      x = x.replace(/[ \t]*(\[(?:핵심 개념어|제시문별 상세 요약|제시문 간[^\]\n]*|질문\(논제\)[^\]\n]*|논제별[^\]\n]*|해설 및[^\]\n]*|판독한 원문[^\]\n]*|판독 원문|정리|제시문·논제 \d+|해설·채점기준 \d+|붙여 넣은 글)\])[ \t]*/g, '\n\n$1\n');
      // 제시문 (가)(나)…마다 문단을 나누고, 개요·분석·요약문은 각각 새 줄
      x = x.replace(/[ \t]*(?:^|\n|[ \t])-?[ \t]*(\([가-하]\))[ \t]*(?=\n?[ \t]*1\)[ \t]*개요)/g, '\n\n$1');
      x = x.replace(/[ \t]*(\d\)[ \t]*(?:개요|분석|요약문)[^\n·]{0,12}?)[ \t]*(?=·|\n|[가-힣(])/g, '\n$1\n');
      // · 주장, · 근거 ① 같은 항목은 한 줄에 하나씩
      x = x.replace(/[ \t]+(·[ \t])/g, '\n$1');
      x = x.replace(/[ \t]+(-[ \t](?=[(가-힣\[]))/g, '\n$1');
      return x.replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    // 강점·약점 한 항목: 인용 줄 / 이유 / 고쳐 쓰기를 줄로 나누고, 항목 사이에는 빈 줄
    function smFmtPoint(s) {
      return smTidyMath(s).replace(/[ \t]*→[ \t]*(고쳐 쓰기|더 살리기):[ \t]*/g, '\n$1: ')
        .replace(/^((?:\(직접 판단\)\s*)?"[^"\n]{4,200}"):[ \t]*/, '$1\n').trim();
    }
    function smFmtPoints(arr) { return (Array.isArray(arr) ? arr : []).map(x => `• ${smFmtPoint(x)}`).join('\n\n'); }
    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function updateEssayInputStats() {
      const st = document.getElementById('studentEssayInput').value;
      const fb = document.getElementById('teacherFeedbackInput').value;
      const charCount = st.replace(/\s+/g, '').length;
      const sentenceCount = st.split(/[.!?。\n]+/).map(s => s.trim()).filter(Boolean).length;
      document.getElementById('studentEssayStats').textContent = `${charCount}자(공백제외) · ${sentenceCount}문장`;

      const fbLines = fb.split(/\n+/).map(s => s.trim()).filter(Boolean).length;
      document.getElementById('teacherFeedbackStats').textContent = `${fb.length}자 · ${fbLines}줄`;


    }

    function renderDraftWeaknessTags() {
      const tagsEl = document.getElementById('resultWeaknessTags');
      if (!tagsEl) return;
      const tags = (currentAnalysisDraft && Array.isArray(currentAnalysisDraft.tags)) ? currentAnalysisDraft.tags : [];
      if (tags.length === 0) {
        tagsEl.innerHTML = '<span class="text-xs text-slate-400">남은 약점 태그가 없습니다.</span>';
        return;
      }
      tagsEl.innerHTML = tags.map((t, idx) => `
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
          <span># ${escapeHtml(t)}</span>
          <button type="button" class="remove-draft-tag-btn ml-0.5 rounded-full hover:bg-rose-200 text-rose-700 w-4 h-4 inline-flex items-center justify-center leading-none" data-idx="${idx}" title="태그 삭제" aria-label="태그 삭제">×</button>
        </span>
      `).join('');
    }

    document.getElementById('resultWeaknessTags').addEventListener('click', (e) => {
      const btn = e.target.closest('.remove-draft-tag-btn');
      if (!btn || !currentAnalysisDraft || !Array.isArray(currentAnalysisDraft.tags)) return;
      const idx = Number(btn.dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < currentAnalysisDraft.tags.length) {
        currentAnalysisDraft.tags.splice(idx, 1);
        renderDraftWeaknessTags();
      }
    });

    function addCustomWeaknessTag() {
      const inp = document.getElementById('newWeaknessTagInput');
      const val = (inp?.value || '').trim().replace(/^#+/, '').trim();
      if (!val) return;
      if (!currentAnalysisDraft) currentAnalysisDraft = { strengths: [], weaknesses: [], tags: [], actionPlan: '' };
      if (!Array.isArray(currentAnalysisDraft.tags)) currentAnalysisDraft.tags = [];
      if (!currentAnalysisDraft.tags.includes(val)) {
        currentAnalysisDraft.tags.push(val);
        renderDraftWeaknessTags();
      }
      inp.value = '';
    }
    document.getElementById('addWeaknessTagBtn').addEventListener('click', addCustomWeaknessTag);
    document.getElementById('newWeaknessTagInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addCustomWeaknessTag(); }
    });

    async function handleAnalyzeEssay() {
      const title = document.getElementById('essayTitleInput').value.trim() || '제목 없는 글쓰기 과제';
      const studentText = document.getElementById('studentEssayInput').value.trim();
      const feedbackText = document.getElementById('teacherFeedbackInput').value.trim();
      const promptSummary = (document.getElementById('promptSummaryOutput')?.value || '').trim();

      if (!studentText && !feedbackText) {
        showToast('학생의 글 또는 선생님 첨삭 내용을 먼저 붙여넣어 주세요.', 'warning');
        return;
      }

      const btn = document.getElementById('analyzeEssayBtn');
      btn.disabled = true;
      btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>분석 중...</span>';
      safeIcons();

      let result = null;
      if (USE_LOCAL_NODE_SERVER) {
        try {
          // v262: 답이 없으면 기다리지 않고 기본 분석으로 보여 줌. v283: 서버가 60초까지 모델 3개를 시도하므로 70초까지 기다림
          const ac = new AbortController();
          const acTimer = setTimeout(() => ac.abort(), 70000);
          const r = await fetch('/api/analyze-essay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentText, feedbackText, promptSummary }),
            signal: ac.signal
          }).finally(() => clearTimeout(acTimer));
          if (r.ok) {
            const d = await r.json();
            if (d && d.ok && d.result) result = d.result;
            else if (d && d.reason && d.reason !== 'NO_API_KEY') recordDebugLog('ERROR', '서버 첨삭분석', d.reason);
          }
        } catch (e) { recordDebugLog('ERROR', '서버 분석', e.message || e); }
      }
      const usedLocal = !result;
      if (!result) result = analyzeLocally(studentText, feedbackText, promptSummary);

      currentAnalysisDraft = {
        title,
        studentText,
        feedbackText,
        ...result
      };

      document.getElementById('resultEssayTitle').textContent = title;
      document.getElementById('resultStrengthsText').value = smFmtPoints(result.strengths);
      document.getElementById('resultWeaknessesText').value = smFmtPoints(result.weaknesses);
      document.getElementById('resultActionPlanText').value = smTidyMath(result.actionPlan).replace(/([.다요])[ \t]+(?=[가-힣A-Za-z(])/g, '$1\n');
      // v283: 장단점이 길어져 다섯 줄 칸에서 잘려 보이지 않게 내용 길이만큼 칸을 늘림
      setTimeout(() => ['resultStrengthsText', 'resultWeaknessesText', 'resultActionPlanText'].forEach(id => { const ta = document.getElementById(id); if (!ta || !ta.offsetParent) return; ta.style.height = 'auto'; const h = ta.scrollHeight; if (h > 40) ta.style.height = Math.min(h + 4, 900) + 'px'; else ta.style.height = ''; }), 60);
      { // v270: 제시문과 맞는지 확인
        const fb = document.getElementById('factCheckBox'), fl = document.getElementById('factCheckList');
        const fcs = Array.isArray(result.factChecks) ? result.factChecks : [];
        if (fb && fl) {
          fb.classList.toggle('hidden', !fcs.length);
          const cls = (v) => v === '맞음' ? 'bg-emerald-100 text-emerald-800' : v === '틀림' ? 'bg-rose-100 text-rose-800' : 'bg-slate-200 text-slate-700';
          fl.innerHTML = fcs.map(f => `<div class="flex items-start gap-2 rounded-lg bg-white/80 p-2"><span class="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-bold ${cls(f.verdict)}">${escapeHtml(f.verdict || '확인 불가')}</span><div class="min-w-0 text-xs text-slate-700 leading-relaxed"><div class="font-semibold text-slate-900">"${escapeHtml(f.quote || '')}"</div><div>${escapeHtml(smTidyMath(f.reason || ''))}</div></div></div>`).join('');
        }
      }

      renderDraftWeaknessTags();

      document.getElementById('analysisResultCard').classList.remove('hidden');
      document.getElementById('analysisResultCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });

      btn.disabled = false;
      btn.innerHTML = '<i data-lucide="wand-2" class="w-4 h-4"></i><span>강점 · 약점 포인트 요약하기</span>';
      safeIcons();
      if (usedLocal) showToast(feedbackText ? 'AI 분석이 늦어 첨삭 내용만으로 정리했어요. 잠시 뒤 다시 눌러 보세요.' : 'AI 분석이 늦어 기본 분석으로 보여 드려요. 잠시 뒤 다시 눌러 보세요.', 'warning');
      else showToast('강점과 약점 포인트 요약이 완료되었습니다.', 'success');
    }

    function parseBulletLines(text) {
      // v319: 한 항목이 여러 줄(인용·이유·고쳐 쓰기)이라 • 로 시작하는 줄마다 한 항목으로 나눔
      const t = String(text || '');
      if (/(^|\n)\s*•/.test(t)) return t.split(/\n(?=\s*•)/).map(l => l.replace(/^\s*•\s*/, '').replace(/\n{2,}/g, '\n').trim()).filter(Boolean);
      return t.split(/\n+/).map(l => l.replace(/^[•\-\*]\s*/, '').trim()).filter(Boolean);
    }

    function saveAnalysisToStudent() {
      if (!currentAnalysisDraft) return;
      const stu = getActiveStudent();
      if (!stu) {
        showToast('먼저 상단 학생 목록(▾)을 눌러 새 학생을 등록해 주세요.', 'warning');
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const entry = {
        id: 'e-' + Date.now(),
        date: today,
        title: document.getElementById('essayTitleInput').value.trim() || currentAnalysisDraft.title,
        studentText: document.getElementById('studentEssayInput').value.trim(),
        feedbackText: document.getElementById('teacherFeedbackInput').value.trim(),
        strengths: parseBulletLines(document.getElementById('resultStrengthsText').value),
        weaknesses: parseBulletLines(document.getElementById('resultWeaknessesText').value),
        tags: currentAnalysisDraft.tags,
        actionPlan: document.getElementById('resultActionPlanText').value.trim()
      };
      stu.essays.push(entry);
      saveState();
      renderStudentSelector();
      renderHistoryTab();
      showToast(`${stu.name} 학생의 글 데이터에 저장되었습니다.`, 'success');
    }


    function korJosa(word, pair) {
      const w = String(word || '').trim();
      const [withB, withoutB] = pair.split('/');
      if (!w) return withoutB;
      const ch = w.charCodeAt(w.length - 1);
      if (ch >= 0xAC00 && ch <= 0xD7A3) {
        return ((ch - 0xAC00) % 28 !== 0) ? withB : withoutB;
      }
      return withB;
    }

    let korShowMockRecords = true;
    let korShowIndRecords = false;
    function getSortedKoreanScores(stu) {
      const all = (stu && Array.isArray(stu.koreanScores)) ? [...stu.koreanScores] : [];
      return all.filter(sc => {
        const isInd = sc && sc.inputMode === 'count';
        if (korShowMockRecords && korShowIndRecords) return true;
        if (korShowMockRecords && !isInd) return true;
        if (korShowIndRecords && isInd) return true;
        return false;
      });
    }

    let korChartPoints = [];
    function drawKoreanScoreChart(scores) {
      korChartPoints = [];
      const canvas = document.getElementById('korScoreChartCanvas');
      if (!canvas) return;
      const isMob = window.innerWidth < 768;
      const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
      const parentW = canvas.parentElement ? canvas.parentElement.clientWidth : 0;
      const cssW = isMob
        ? Math.max(280, parentW || (window.innerWidth - 44))
        : Math.max(300, Math.min(680, parentW || 680));
      const cssH = isMob ? 235 : 280;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = cssW;
      const H = cssH;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      if (!scores || scores.length === 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('성적을 1회 이상 입력하면 성적 추이 그래프가 표시됩니다.', W / 2, H / 2);
        return;
      }

      const getChartLabel = (sc) => {
        const full = String(sc.title || sc.date || '').trim();
        if (scores.length <= 4) return full;
        return full.replace(/대학수학능력시험/, '수능').replace(/모의평가/, '모평').slice(0, 14);
      };
      ctx.font = '600 11px sans-serif';
      const firstLblW = scores.length ? ctx.measureText(getChartLabel(scores[0])).width : 0;
      const lastLblW = scores.length ? ctx.measureText(getChartLabel(scores[scores.length - 1])).width : 0;
      const padL = isMob ? 36 : Math.max(54, Math.ceil(firstLblW / 2) + 18);
      const padR = isMob ? 16 : Math.max(78, Math.ceil(lastLblW / 2) + 18);
      const padT = isMob ? 50 : 46;
      const padB = isMob ? 36 : 50;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const isCount = scores.every(x => x.inputMode === 'count');
      const hasTotal = scores.some(sc => sc.total !== '' && sc.total !== null && sc.total !== undefined && !isNaN(Number(sc.total)));
      const hasCommon = scores.some(sc => sc.common !== '' && sc.common !== null && sc.common !== undefined && !isNaN(Number(sc.common)));
      const hasPct = scores.some(sc => sc.pct !== '' && sc.pct !== null && sc.pct !== undefined && !isNaN(Number(sc.pct)));
      const hasStd = scores.some(sc => sc.std !== '' && sc.std !== null && sc.std !== undefined && Number(sc.std) > 0);

      // Dynamic Y-axis scaling based on actual entered values (excluding 선택 과목)
      const plottedVals = [];
      scores.forEach(sc => {
        if (sc.total !== '' && sc.total !== null && sc.total !== undefined && !isNaN(Number(sc.total))) plottedVals.push(Number(sc.total));
        if (sc.common !== '' && sc.common !== null && sc.common !== undefined && !isNaN(Number(sc.common))) plottedVals.push(Number(sc.common));
        if (sc.pct !== '' && sc.pct !== null && sc.pct !== undefined && !isNaN(Number(sc.pct))) plottedVals.push(Number(sc.pct));
        if (sc.std !== '' && sc.std !== null && sc.std !== undefined && Number(sc.std) > 0) plottedVals.push(Number(sc.std));
      });
      const rawMin = plottedVals.length ? Math.min(...plottedVals) : 0;
      const rawMax = plottedVals.length ? Math.max(...plottedVals) : 100;
      const span = rawMax - rawMin;
      const stepUnit = span <= 16 ? 2 : 5;
      const padMargin = span <= 12 ? 4 : Math.max(5, Math.round(span * 0.14));
      let yMin = Math.max(0, Math.floor((rawMin - padMargin) / stepUnit) * stepUnit);
      let yMax = Math.ceil((rawMax + padMargin) / stepUnit) * stepUnit;
      if (yMax - yMin < 12) {
        yMin = Math.max(0, yMin - 6);
        yMax = yMax + 6;
      }
      const ySpan = Math.max(1, yMax - yMin);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      for (let step = 0; step <= 4; step++) {
        const val = Math.round(yMin + (ySpan / 4) * step);
        const y = padT + plotH - ((val - yMin) / ySpan) * plotH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(W - padR, y);
        ctx.stroke();
        ctx.fillText(String(val), padL - 10, y + 4);
      }

      const legends = [
        ...(hasTotal ? [{ label: isCount ? '맞춘 개수' : '전체(100)', color: '#059669' }] : []),
        ...(hasCommon ? [{ label: isCount ? '공통(34)' : '공통(76)', color: '#4f46e5' }] : []),
        ...(hasPct ? [{ label: '백분위(%)', color: '#9333ea' }] : []),
        ...(hasStd ? [{ label: '표준점수', color: '#0284c7' }] : [])
      ];
      let lx = padL;
      let ly = 14;
      ctx.textAlign = 'left';
      ctx.font = isMob ? 'bold 10.5px sans-serif' : 'bold 11px sans-serif';
      legends.forEach(lg => {
        const itemW = Math.max(isMob ? 58 : 68, ctx.measureText(lg.label).width + 22);
        if (lx + itemW > W - 8 && lx > padL) {
          lx = padL;
          ly += 16;
        }
        ctx.fillStyle = lg.color;
        ctx.fillRect(lx, ly - 4, 12, 4);
        ctx.fillStyle = '#1e293b';
        ctx.fillText(lg.label, lx + 15, ly + 2);
        lx += itemW;
      });

      const n = scores.length;
      const getX = (i) => n === 1 ? (padL + plotW / 2) : (padL + (i / (n - 1)) * plotW);
      const getY = (v) => padT + plotH - ((Math.min(yMax, Math.max(yMin, Number(v || 0))) - yMin) / ySpan) * plotH;

      const drawSeries = (getter, color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let started = false;
        scores.forEach((sc, i) => {
          const val = getter(sc);
          if (val === '' || val === null || val === undefined) return;
          const x = getX(i), y = getY(val);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        scores.forEach((sc, i) => {
          const val = getter(sc);
          if (val === '' || val === null || val === undefined) return;
          const x = getX(i), y = getY(val);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.stroke();
        });
      };

      if (hasCommon) drawSeries(sc => sc.common, '#4f46e5');
      if (hasTotal) drawSeries(sc => sc.total, '#059669');
      if (hasPct) drawSeries(sc => sc.pct, '#9333ea');
      if (hasStd) drawSeries(sc => (Number(sc.std) > 0 ? sc.std : ''), '#0284c7');

      korChartPoints = scores.map((sc, i) => ({
        i,
        x: getX(i),
        title: String(sc.title || sc.date || `${i + 1}회`),
        total: sc.total,
        common: sc.common,
        pct: sc.pct,
        std: sc.std,
        unit: sc.inputMode === 'count' ? '개' : '점'
      }));

      if (scores.length <= 5) {
        ctx.fillStyle = '#334155';
        ctx.font = '600 11px sans-serif';
        ctx.textAlign = 'center';
        scores.forEach((sc, i) => {
          const x = getX(i);
          const lbl = getChartLabel(sc);
          ctx.fillText(lbl, x, H - 18);
        });
      } else {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`총 ${scores.length}회 기록 · 점에 마우스를 올리면 시험명이 표시됩니다`, W / 2, H - 16);
      }

      if (!canvas.dataset.tooltipBound) {
        canvas.dataset.tooltipBound = '1';
        const showTipAt = (clientX, clientY) => {
          const tip = document.getElementById('korChartTooltip');
          if (!tip || !korChartPoints.length) return;
          const rect = canvas.getBoundingClientRect();
          const cx = clientX - rect.left;
          let nearest = korChartPoints[0];
          let minD = Math.abs(cx - nearest.x);
          for (const pt of korChartPoints) {
            const d = Math.abs(cx - pt.x);
            if (d < minD) { minD = d; nearest = pt; }
          }
          if (minD > 60) { tip.classList.add('hidden'); return; }
          const lines = [`<div class="font-bold text-emerald-300 mb-0.5">${escapeHtml(nearest.title)}</div>`];
          if (nearest.total !== '' && nearest.total !== null && nearest.total !== undefined) lines.push(`<div>전체: <strong class="text-white">${escapeHtml(String(nearest.total))}${nearest.unit}</strong></div>`);
          if (nearest.common !== '' && nearest.common !== null && nearest.common !== undefined) lines.push(`<div>공통: <strong class="text-indigo-300">${escapeHtml(String(nearest.common))}${nearest.unit}</strong></div>`);
          if (nearest.elective !== '' && nearest.elective !== null && nearest.elective !== undefined) lines.push(`<div>선택: <strong class="text-amber-300">${escapeHtml(String(nearest.elective))}${nearest.unit}</strong></div>`);
          if (nearest.pct !== '' && nearest.pct !== null && nearest.pct !== undefined) lines.push(`<div>백분위: <strong class="text-purple-300">${escapeHtml(String(nearest.pct))}%</strong></div>`);
          tip.innerHTML = lines.join('');
          tip.classList.remove('hidden');
          const leftPos = Math.min(Math.max(8, nearest.x - 50), Math.max(8, rect.width - 150));
          const topPos = Math.max(6, (clientY - rect.top) - 82);
          tip.style.left = leftPos + 'px';
          tip.style.top = topPos + 'px';
        };
        canvas.addEventListener('mousemove', (ev) => showTipAt(ev.clientX, ev.clientY));
        canvas.addEventListener('mouseleave', () => {
          const tip = document.getElementById('korChartTooltip');
          if (tip) tip.classList.add('hidden');
        });
        canvas.addEventListener('touchstart', (ev) => {
          if (ev.touches && ev.touches[0]) showTipAt(ev.touches[0].clientX, ev.touches[0].clientY);
        }, { passive: true });
        canvas.addEventListener('touchmove', (ev) => {
          if (ev.touches && ev.touches[0]) showTipAt(ev.touches[0].clientX, ev.touches[0].clientY);
        }, { passive: true });
      }
    }

    function buildKoreanGrowthText(stu) {
      const scores = getSortedKoreanScores(stu);
      const korCrBtn = document.getElementById('korCustomReportBtn');
      if (korCrBtn) {
        korCrBtn.classList.toggle('md:inline-flex', scores.length > 0);
      }
      if (scores.length === 0) {
        return '아직 입력된 국어 모의고사 성적 데이터가 없습니다. 공통·선택 점수(또는 맞힌 개수)와 영역별 정답 수를 입력하면 성적 변화와 성장 흐름이 자동 요약됩니다.';
      }
      const fmtItemSummary = (sc) => {
        const parts = [];
        if (sc.readTot > 0 && sc.readHit !== '' && sc.readHit !== null && sc.readHit !== undefined) parts.push(`독서 ${sc.readHit}/${sc.readTot}`);
        if (sc.litTot > 0 && sc.litHit !== '' && sc.litHit !== null && sc.litHit !== undefined) parts.push(`문학 ${sc.litHit}/${sc.litTot}`);
        if (sc.selTot > 0 && sc.selHit !== '' && sc.selHit !== null && sc.selHit !== undefined) parts.push(`선택 ${sc.selHit}/${sc.selTot}`);
        return parts.join(', ');
      };
      const unitOf = (sc) => (sc && sc.inputMode === 'count' ? '개' : '점');
      if (scores.length === 1) {
        const s0 = scores[0];
        const u = unitOf(s0);
        const sStr = (s0.strengths || []).join(', ') || '전반적 독해 감각';
        const wStr = (s0.weaknesses || []).join(', ') || '세부 선지 검증';
        const itemTxt = fmtItemSummary(s0);
        const stdPct = [s0.std ? `표준점수 ${s0.std}점` : '', s0.pct ? `백분위 ${s0.pct}%` : ''].filter(Boolean).join(', ');
        return `${stu.name} 학생은 '${s0.title}'에서 전체 ${s0.total}${u}(공통 ${s0.common !== '' ? s0.common : '-'}${u} · 선택 ${s0.elective !== '' ? s0.elective : '-'}${u}${stdPct ? `, ${stdPct}` : ''})를 기록했습니다.${itemTxt ? ` 영역별로는 ${itemTxt} 문항을 맞혔으며,` : ''} ${sStr}${korJosa(sStr, '이/가')} 강점으로 나타났고 ${wStr} 부분을 중점 보완할 계획입니다.`;
      }
      const first = scores[0];
      const latest = scores[scores.length - 1];
      const u = unitOf(latest);
      const dTot = Number(latest.total || 0) - Number(first.total || 0);
      const dCom = Number(latest.common || 0) - Number(first.common || 0);
      const dSel = Number(latest.elective || 0) - Number(first.elective || 0);
      const fmtChg = (n, un) => n > 0 ? `${n}${un} 상승` : (n < 0 ? `${Math.abs(n)}${un} 하락` : '동점 유지');
      const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
      const stdDelta = (latest.std && first.std) ? `, 표준점수 ${latest.std}점(${sign(Number(latest.std) - Number(first.std))}점)` : '';
      const pctDelta = (latest.pct && first.pct) ? `, 백분위 ${latest.pct}%(${sign(Number(latest.pct) - Number(first.pct))}%p)` : '';
      const itemTxt = fmtItemSummary(latest);
      const latestStr = (latest.strengths || []).join(', ') || '지문 핵심 파악';
      const latestWeak = (latest.weaknesses || []).join(', ') || '고난도 선지 판별';
      return `${stu.name} 학생은 총 ${scores.length}회 모의고사 기록(날짜순) 기준으로 '${first.title}'(${first.total}${u}) 대비 최근 '${latest.title}'(${latest.total}${u})에서 전체 ${fmtChg(dTot, u)}(공통 ${sign(dCom)}${u} · 선택 ${sign(dSel)}${u}${stdDelta}${pctDelta})을 기록했습니다.${itemTxt ? ` 최근 영역별 정답은 ${itemTxt}입니다.` : ''} 최근 시험에서 ${latestStr}${korJosa(latestStr, '이/가')} 강점으로 자리 잡았으며, 앞으로는 ${latestWeak}${korJosa(latestWeak, '을/를')} 집중 훈련해 성적을 더욱 끌어올릴 계획입니다.`;
    }

    function renderKoreanScoreTab() {
      const stu = getActiveStudent();
      const kpiEl = document.getElementById('korScoreKpiGrid');
      const sumEl = document.getElementById('korGrowthSummary');
      const listEl = document.getElementById('korScoreHistoryList');
      if (!kpiEl || !sumEl || !listEl) return;

      if (!stu) {
        const korCrBtn0 = document.getElementById('korCustomReportBtn');
        if (korCrBtn0) korCrBtn0.classList.remove('md:inline-flex');
        kpiEl.innerHTML = '';
        sumEl.innerHTML = '<p>먼저 학생을 등록해 주세요.</p>';
        listEl.innerHTML = '';
        drawKoreanScoreChart([]);
        return;
      }
      const scores = getSortedKoreanScores(stu);
      const latest = scores.length ? scores[scores.length - 1] : null;
      const prev = scores.length >= 2 ? scores[scores.length - 2] : null;
      const u = (latest && latest.inputMode === 'count') ? '개' : '점';
      const fmtDelta = (cur, prv, unit = '점') => {
        if (cur === '' || cur === null || cur === undefined) return '-';
        if (prv === '' || prv === null || prv === undefined) return `${cur}${unit}`;
        const diff = Number(cur) - Number(prv);
        const cls = diff > 0 ? 'text-emerald-600' : (diff < 0 ? 'text-rose-600' : 'text-slate-500');
        const s = diff > 0 ? `+${diff}` : `${diff}`;
        return `${cur}${unit} <span class="text-xs font-bold ${cls}">(${s}${unit})</span>`;
      };

      const fmtRate = (cur, prv, unit = '') => {
        if (cur === '' || cur === null || cur === undefined) return '-';
        if (prv === '' || prv === null || prv === undefined || Number(prv) <= 0) return `${cur}${unit}`;
        const pctChg = (((Number(cur) - Number(prv)) / Number(prv)) * 100).toFixed(1);
        const cls = Number(pctChg) > 0 ? 'text-emerald-600' : (Number(pctChg) < 0 ? 'text-rose-600' : 'text-slate-500');
        const s = Number(pctChg) > 0 ? `+${pctChg}` : `${pctChg}`;
        return `${cur}${unit} <span class="text-xs font-bold ${cls}">(${s}%)</span>`;
      };
      const showElectiveCard = Boolean(latest && latest.elective !== '' && latest.elective !== null && latest.elective !== undefined);

      const isLatestInd = Boolean(latest && latest.inputMode === 'count');
      if (isLatestInd) {
        const accPct = latest.totalQuestions > 0 ? Math.round((Number(latest.total || 0) / Number(latest.totalQuestions)) * 100) + '%' : '-';
        kpiEl.className = 'grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3';
        kpiEl.innerHTML = `
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[11px] font-medium text-slate-500 whitespace-nowrap">직전 대비 맞춘 문항 변화</p>
            <p class="text-base sm:text-lg font-bold text-emerald-700 mt-0.5">${fmtDelta(latest.total, prev ? prev.total : null, '개')}</p>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[11px] font-medium text-slate-500 whitespace-nowrap">최근 학습 총 문항 · 오답</p>
            <p class="text-sm sm:text-base font-bold text-slate-900 mt-0.5">${latest.totalQuestions ? `${latest.totalQuestions}문항` : '-'} <span class="text-xs font-bold text-rose-600">${latest.wrongCount !== '' && latest.wrongCount !== undefined ? `(틀림 ${latest.wrongCount}개)` : ''}</span></p>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[11px] font-medium text-slate-500 whitespace-nowrap">정답률 · 백분위</p>
            <p class="text-sm sm:text-base font-bold text-indigo-700 mt-0.5">${accPct}${latest.pct ? ` · ${latest.pct}%` : ''}</p>
          </div>`;
      } else {
        kpiEl.className = showElectiveCard ? 'grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3' : 'grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3';
        kpiEl.innerHTML = `
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[10.5px] sm:text-[11px] font-medium text-slate-500 leading-tight">직전 대비 원점수 변화 (전체)</p>
            <p class="text-base sm:text-lg font-bold text-emerald-700 mt-0.5">${latest ? fmtDelta(latest.total, prev ? prev.total : null, u) : '-'}</p>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[10.5px] sm:text-[11px] font-medium text-slate-500 leading-tight">직전 대비 원점수 변화 (공통)</p>
            <p class="text-base sm:text-lg font-bold text-slate-900 mt-0.5">${latest && latest.common !== '' ? fmtDelta(latest.common, prev ? prev.common : null, u) : '-'}</p>
          </div>
          ${showElectiveCard ? `<div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[10.5px] sm:text-[11px] font-medium text-slate-500 leading-tight">직전 대비 원점수 변화 (선택)</p>
            <p class="text-base sm:text-lg font-bold text-slate-900 mt-0.5">${fmtDelta(latest.elective, prev ? prev.elective : null, u)}</p>
          </div>` : ''}
          <div class="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-xs">
            <p class="text-[10.5px] sm:text-[11px] font-medium text-slate-500 leading-tight">직전 대비 표점 · 백분위</p>
            <p class="text-xs sm:text-sm font-bold text-indigo-700 mt-1">${latest && (latest.std || latest.pct) ? `${latest.std ? '표점 ' + fmtRate(latest.std, prev ? prev.std : null, '') : ''} ${latest.pct ? '백분위 ' + fmtRate(latest.pct, prev ? prev.pct : null, '%') : ''}` : '-'}</p>
          </div>`;
      }

      drawKoreanScoreChart(scores);
      if (window.innerWidth < 768 && scores.length > 0) {
        const lStr = (latest.strengths && latest.strengths.length) ? latest.strengths[0] : '핵심 파악';
        const lWeak = (latest.weaknesses && latest.weaknesses.length) ? latest.weaknesses[0] : '오답 보완';
        const diffTxt = prev
          ? (() => { const d = Number(latest.total || 0) - Number(prev.total || 0); return d > 0 ? ` (직전 대비 +${d}${u})` : (d < 0 ? ` (직전 대비 ${d}${u})` : ' (직전과 동일)'); })()
          : '';
        sumEl.innerHTML = `<p>${escapeHtml(`${stu.name} 학생은 최근 '${latest.title}'에서 ${latest.total}${u}${diffTxt}을 기록했습니다. 강점은 '${lStr}'이며 '${lWeak}'을 집중 보완할 계획입니다.`)}</p>`;
      } else {
        sumEl.innerHTML = `<p>${escapeHtml(buildKoreanGrowthText(stu))}</p>`;
      }

      if (scores.length === 0) {
        listEl.innerHTML = '<div class="text-center py-6 text-xs text-slate-400">저장된 국어 모의고사 성적이 없습니다. 위 입력 칸에서 첫 성적을 등록해 보세요.</div>';
        return;
      }

      listEl.innerHTML = [...scores].reverse().map(sc => {

        const hitBadges = [
          sc.readHit !== '' && sc.readHit !== undefined ? `독서 ${sc.readHit}/${sc.readTot || 17}` : '',
          sc.litHit !== '' && sc.litHit !== undefined ? `문학 ${sc.litHit}/${sc.litTot || 17}` : '',
          sc.selHit !== '' && sc.selHit !== undefined ? `선택 ${sc.selHit}/${sc.selTot || 11}` : ''
        ].filter(Boolean).map(t => `<span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">${escapeHtml(t)}</span>`).join('');
        const sBadges = (sc.strengths || []).map(x => `<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold">강점: ${escapeHtml(x)}</span>`).join('');
        const wBadges = (sc.weaknesses || []).map(x => `<span class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-semibold">약점: ${escapeHtml(x)}</span>`).join('');
        return `<div class="rounded-xl border border-slate-200 p-3.5 space-y-2 hover:bg-slate-50/50 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="text-xs font-semibold text-emerald-600">${escapeHtml(sc.date || '')}</span>
              <h4 class="text-sm font-bold text-slate-900">${escapeHtml(sc.title)}</h4>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-extrabold">${sc.inputMode === "count" ? `맞음 ${escapeHtml(String(sc.correctCount !== '' && sc.correctCount !== undefined ? sc.correctCount : sc.total))}${sc.totalQuestions ? '/' + escapeHtml(String(sc.totalQuestions)) : ''}개` : `전체 ${escapeHtml(String(sc.total))}점`}${sc.grade ? ` · ${escapeHtml(String(sc.grade))}등급` : ''}</span>
              <span class="text-xs text-slate-500">${sc.inputMode === "count" ? `${sc.totalQuestions ? `총 ${escapeHtml(String(sc.totalQuestions))}문항` : ''}${sc.wrongCount !== '' && sc.wrongCount !== undefined ? ` · 틀림 ${escapeHtml(String(sc.wrongCount))}개` : ''}${sc.pct ? ` · ${escapeHtml(String(sc.pct))}%` : ''}` : `공통 ${escapeHtml(String(sc.common || '-'))} · 선택 ${escapeHtml(String(sc.elective || '-'))}${sc.std ? ` · 표점 ${escapeHtml(String(sc.std))}` : ''}${sc.pct ? ` · ${escapeHtml(String(sc.pct))}%` : ''}`}</span>
              <button type="button" class="edit-kor-score-btn p-1 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600" data-sid="${escapeHtml(sc.id)}" title="수정">
                <i data-lucide="pencil" class="w-4 h-4"></i>
              </button>
              <button type="button" class="del-kor-score-btn p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600" data-sid="${escapeHtml(sc.id)}" title="삭제">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
          ${(hitBadges || sBadges || wBadges) ? `<div class="flex flex-wrap gap-1.5">${hitBadges}${sBadges}${wBadges}</div>` : ''}
        </div>`;
      }).join('');
      safeIcons();
    }

    function renderHistoryTab() {
      if (typeof renderKoreanScoreTab === 'function') renderKoreanScoreTab();
      const stu = getActiveStudent();
      const essCrBtn = document.getElementById('essayCustomReportBtn');
      if (!stu) {
        if (essCrBtn) essCrBtn.classList.remove('md:inline-flex');
        document.getElementById('historyKpiGrid').innerHTML = `
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"><p class="text-xs font-medium text-slate-500">누적 작성 글</p><p class="text-2xl font-bold text-slate-400 mt-1">0편</p></div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"><p class="text-xs font-medium text-slate-500">최근 글 작성일</p><p class="text-lg sm:text-xl font-bold text-slate-400 mt-1.5">-</p></div>
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"><p class="text-xs font-medium text-slate-500">진도 완료율</p><p class="text-2xl font-bold text-slate-400 mt-1">0%</p></div>`;
        const sumEl = document.getElementById('narrativeGrowthSummary');
        if (sumEl) sumEl.innerHTML = '<p>상단 학생 추가 아이콘을 눌러 학생을 먼저 등록해 주세요.</p>';
        document.getElementById('essayHistoryList').innerHTML = '<div class="text-center py-8 text-sm text-slate-400">등록된 학생이 없습니다.</div>';
        return;
      }
      const essays = stu.essays || [];
      if (essCrBtn) essCrBtn.classList.toggle('md:inline-flex', essays.length > 0);
      const latestDate = essays.length ? essays[essays.length - 1].date : '-';
      const doneProg = (stu.progress || []).filter(p => p.done).length;
      const totalProg = (stu.progress || []).length;
      const progPct = totalProg ? Math.round((doneProg / totalProg) * 100) : 0;

      document.getElementById('historyKpiGrid').innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">누적 작성 글</p>
          <p class="text-2xl font-bold text-slate-900 mt-1">${essays.length}편</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">최근 글 작성일</p>
          <p class="text-lg sm:text-xl font-bold text-indigo-600 mt-1.5">${escapeHtml(latestDate)}</p>
        </div>
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p class="text-xs font-medium text-slate-500">진도 완료율</p>
          <p class="text-2xl font-bold text-emerald-600 mt-1">${progPct}%</p>
        </div>
      `;

      renderNarrativeGrowthSummary(stu);
      renderEssayList();
    }

    function renderEssayList() {
      const stu = getActiveStudent();
      if (!stu) {
        document.getElementById('essayHistoryList').innerHTML = '<div class="text-center py-8 text-sm text-slate-400">등록된 학생이 없습니다.</div>';
        return;
      }
      const query = (document.getElementById('historySearchInput').value || '').trim().toLowerCase();
      const filtered = [...stu.essays].reverse().filter(e => {
        if (!query) return true;
        const blob = `${e.title} ${(e.strengths || []).join(' ')} ${(e.weaknesses || []).join(' ')} ${(e.tags || []).join(' ')}`.toLowerCase();
        return blob.includes(query);
      });

      const listEl = document.getElementById('essayHistoryList');
      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="text-center py-8 text-sm text-slate-400">저장된 글 데이터가 없습니다.</div>`;
        return;
      }

      listEl.innerHTML = filtered.map(e => `
        <div class="rounded-xl border border-slate-200 p-4 hover:border-indigo-300 transition bg-slate-50/40">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <span class="text-xs font-semibold text-indigo-600">${escapeHtml(e.date)}</span>
              <h4 class="text-sm sm:text-base font-bold text-slate-900">${escapeHtml(e.title)}</h4>
            </div>
            <div class="flex items-center gap-2">
              <button class="view-essay-btn px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700" data-id="${e.id}">상세 보기</button>
              <button class="delete-essay-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" data-id="${e.id}" title="삭제">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 text-xs">
            <div class="bg-emerald-50/70 rounded-lg p-2.5 border border-emerald-100">
              <span class="font-bold text-emerald-800 block mb-1">강점 요약</span>
              <ul class="list-disc list-inside text-slate-700 space-y-0.5">${(e.strengths || []).map(s => `<li style="white-space:pre-line">${escapeHtml(smTidyMath(s))}</li>`).join('')}</ul>
            </div>
            <div class="bg-rose-50/70 rounded-lg p-2.5 border border-rose-100">
              <span class="font-bold text-rose-800 block mb-1">약점 요약</span>
              <ul class="list-disc list-inside text-slate-700 space-y-0.5">${(e.weaknesses || []).map(w => `<li style="white-space:pre-line">${escapeHtml(smTidyMath(w))}</li>`).join('')}</ul>
            </div>
          </div>
        </div>
      `).join('');
      safeIcons();
    }

    function openEssayDetail(essayId) {
      const stu = getActiveStudent();
      if (!stu) return;
      const e = stu.essays.find(item => item.id === essayId);
      if (!e) return;
      document.getElementById('modalEssayDate').textContent = e.date;
      document.getElementById('modalEssayTitle').textContent = e.title;
      document.getElementById('modalEssayBody').innerHTML = `
        <div class="rounded-xl bg-blue-50/60 border border-blue-100 p-3.5">
          <h4 class="font-bold text-blue-900 mb-1.5">학생 원문</h4>
          <p class="whitespace-pre-wrap text-slate-800 leading-relaxed">${escapeHtml(e.studentText)}</p>
        </div>
        <div class="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3.5">
          <h4 class="font-bold text-indigo-900 mb-1.5">선생님 첨삭</h4>
          <p class="whitespace-pre-wrap text-slate-800 leading-relaxed">${escapeHtml(e.feedbackText)}</p>
        </div>
        <div class="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5">
          <h4 class="font-bold text-amber-900 mb-1">처방 및 과제</h4>
          <p class="text-slate-800" style="white-space:pre-line">${escapeHtml(smTidyMath(e.actionPlan || '-'))}</p>
        </div>
      `;
      const modal = document.getElementById('essayDetailModal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }

    function renderProgressTab() {
      const stu = getActiveStudent();
      if (!stu) {
        document.getElementById('progressPercentLabel').textContent = '0%';
        document.getElementById('progressCountLabel').textContent = '0 / 0 완료';
        document.getElementById('progressBarFill').style.width = '0%';
        document.getElementById('progressList').innerHTML = '<div class="text-center py-8 text-sm text-slate-400">먼저 상단 학생 목록(▾)을 눌러 새 학생을 등록해 주세요.</div>';
        return;
      }
      const items = stu.progress || [];
      const done = items.filter(i => i.done).length;
      const pct = items.length ? Math.round((done / items.length) * 100) : 0;

      document.getElementById('progressPercentLabel').textContent = `${pct}%`;
      document.getElementById('progressCountLabel').textContent = `${done} / ${items.length} 완료`;
      const hwTotal = items.filter(i => i.hwStatus).length;
      const hwDone = items.filter(i => i.hwStatus === '완료').length;
      const hwLbl = document.getElementById('progressHwCountLabel');
      if (hwLbl) hwLbl.textContent = `과제 완료 ${hwDone} / ${hwTotal}`;
      document.getElementById('progressBarFill').style.width = `${pct}%`;

      const listEl = document.getElementById('progressList');
      if (items.length === 0) {
        listEl.innerHTML = `<div class="text-center py-8 text-sm text-slate-400">등록된 진도가 없습니다. 위 입력창에서 진도를 추가하세요.</div>`;
        return;
      }

      const firstPendingId = (items.find(i => !i.done) || {}).id;
      listEl.innerHTML = `<div class="ap-rows">${items.map(item => `
        <div class="ap-row ${item.done ? 'is-done' : ''} ${item.id === firstPendingId ? 'is-next' : ''}">
          <label class="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
            <input type="checkbox" class="progress-toggle ap-check" data-id="${item.id}" ${item.done ? 'checked' : ''} aria-label="${escapeHtml(item.title)} 마침" />
            <div class="min-w-0">
              <div class="ap-row-t">${escapeHtml(item.title)}</div>
              ${item.targetDate || item.note ? `<div class="ap-row-sub">
                ${item.targetDate ? `<span>목표일 ${escapeHtml(item.targetDate)}</span>` : ''}
                ${item.note ? `<span>${escapeHtml(item.note)}</span>` : ''}
              </div>` : ''}
            </div>
          </label>
          ${item.id === firstPendingId ? '<em class="ap-next">다음 진도</em>' : ''}
          <button class="delete-progress-btn shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" data-id="${item.id}" title="삭제" aria-label="삭제">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      `).join('')}</div>`;
      safeIcons();
    }


