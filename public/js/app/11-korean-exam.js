      function buildClaudeReviewHtml(rv) {
        if (!rv) return '';
        const esc = (v) => escapeHtml(v == null ? '' : String(v));
        const authLabel = { matches_known_text: '원문 일치', minor_deviation: '일부 차이', likely_fabricated_or_altered: '원문과 다름/창작 의심', wrong_attribution: '작가·작품 오류', cannot_verify: '확인 불가' };
        const targetLabel = { too_easy: '목표보다 쉬움', on_target: '목표 수준', too_hard: '목표보다 어려움' };
        const list = (items, tone) => items.length
          ? `<ul class="space-y-1">${items.map(it => `<li class="rounded-lg ${tone} px-2.5 py-1.5"><strong>${esc(it.where)} · ${esc(it.type)}</strong> — ${esc(it.detail)}</li>`).join('')}</ul>`
          : '<p class="text-slate-400">없음</p>';
        const sets = (rv.sets || []).map(s => `<tr class="border-t border-slate-100"><td class="py-1 pr-2 font-semibold">${esc(s.range)}</td><td class="pr-2">${esc(s.level)}</td><td class="pr-2">${esc(s.expectedCorrectRate)}%</td><td class="pr-2">${esc(targetLabel[s.vsTarget] || s.vsTarget)}</td><td class="pr-2">${esc(s.quality)}</td><td class="text-slate-500">${esc(s.comment)}</td></tr>`).join('');
        const lit = (rv.literature || []).map(w => `<li><strong>${esc(w.attribution)}</strong> — ${esc(authLabel[w.authenticity] || w.authenticity)}${w.corrected ? ` → ${esc(w.corrected)}로 수정` : ''}${w.note ? ` · ${esc(w.note)}` : ''}</li>`).join('');
        const failed = (rv.failedSets || []).map(f => `<li>${esc(f.range)}: ${esc(f.error)}</li>`).join('');
        return `<div class="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 text-xs text-slate-700 space-y-3">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h4 class="text-sm font-bold text-indigo-900">Claude 검토 보고서</h4>
            <span class="text-[11px] text-slate-500">${esc((rv.servedModels && rv.servedModels.length ? rv.servedModels : [rv.model]).join(', '))} · 검토 ${esc(rv.reviewedQuestions)}문항${rv.expectedAvgScore != null ? ` · 예상 평균 원점수 ${esc(rv.expectedAvgScore)}점` : ''}</span>
          </div>
          <div><h5 class="font-bold text-emerald-800 mb-1">자동 수정 (${(rv.applied || []).length}건)</h5>${list(rv.applied || [], 'bg-emerald-50')}</div>
          <div><h5 class="font-bold text-amber-800 mb-1">선생님 확인 필요 (${(rv.flags || []).length}건)</h5>${list(rv.flags || [], 'bg-amber-50')}</div>
          ${lit ? `<div><h5 class="font-bold text-slate-800 mb-1">문학 원문 진위</h5><ul class="list-disc pl-4 space-y-0.5">${lit}</ul></div>` : ''}
          ${sets ? `<div class="overflow-x-auto"><h5 class="font-bold text-slate-800 mb-1">세트별 난이도 (목표: 1등급 컷 84~91점)</h5><table class="w-full text-left"><thead class="text-[11px] text-slate-500"><tr><th class="pr-2">세트</th><th class="pr-2">난이도</th><th class="pr-2">예상 정답률</th><th class="pr-2">목표 대비</th><th class="pr-2">품질</th><th>의견</th></tr></thead><tbody>${sets}</tbody></table></div>` : ''}
          ${failed ? `<div class="text-rose-700"><h5 class="font-bold mb-1">검토하지 못한 세트</h5><ul class="list-disc pl-4">${failed}</ul></div>` : ''}
          <p class="text-[11px] text-slate-500">Claude의 판정도 틀릴 수 있습니다. 확신도가 높은 수정만 자동 반영했고, 나머지는 위 확인 목록에 남겼습니다.</p>
        </div>`;
      }

      const korToggleAnsBtn = document.getElementById('korGenToggleAnsBtn');
      if (korToggleAnsBtn) {
        korToggleAnsBtn.addEventListener('click', () => {
          const ansEl = document.getElementById('korMockAnswerPreview');
          if (!ansEl) return;
          const hidden = ansEl.classList.toggle('hidden');
          korToggleAnsBtn.textContent = hidden ? '정답 · 해설 보기' : '정답 · 해설 숨기기';
        });
      }

      const korPrintBtn = document.getElementById('korGenPrintBtn');
      if (korPrintBtn) {
        korPrintBtn.addEventListener('click', () => {
          const paperEl = document.getElementById('korMockPaperPreview');
          if (!paperEl || !paperEl.innerHTML) return;
          const w = window.open('', '_blank');
          if (!w) return;
          w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${escapeHtml(lastGeneratedKorMock ? lastGeneratedKorMock.title : '국어 모의고사')}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;800;900&family=Noto+Serif+KR:wght@400;500;600;700;900&display=swap" /><style>*{box-sizing:border-box;} html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:'Noto Serif KR','Batang','바탕','Nanum Myeongjo',serif;} .kice-page{width:210mm;height:296.5mm;min-height:296.5mm;max-height:296.5mm;overflow:hidden;margin:0 auto;padding:7mm 10mm 9.5mm 10mm;background:#fff;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;break-after:page;} .kice-page:last-child{page-break-after:auto;break-after:auto;} .kice-cols{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:0;align-items:stretch;align-content:stretch;} .kice-col-left{min-width:0;padding-right:3.5mm;border-right:0.75pt solid #111;} .kice-col-right{min-width:0;padding-left:3.5mm;} @media print { @page { size: A4 portrait; margin: 0; } }</style></head><body class="bg-white">${paperEl.innerHTML}<script>${window.kiceFixLastLines.toString()}(function(){var printed=false;function fitPages(){kiceFixLastLines(document);try{document.querySelectorAll('.kice-page').forEach(function(pg){var ch=pg.clientHeight;var sh=pg.scrollHeight;if(ch>0&&sh>ch+1){var ratio=Math.max(0.88,(ch-2)/sh);pg.style.zoom=ratio.toFixed(4);}});}catch(e){}}function go(){if(printed)return;printed=true;fitPages();setTimeout(function(){window.print();},120);}if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){setTimeout(go,250);});}setTimeout(go,2200);})();<\/script></body></html>`);
          w.document.close();
        });
      }
      populateExamSelectors();

      let currentKorExamContext = { year: '', type: '', qProxyUrl: '', aProxyUrl: '', qPages: [], aText: '', pdfDoc: null };



      // Score vs Count input mode toggle
      let korInputMode = 'score';
      const updateKorElectiveUi = () => {
        const chk = document.getElementById('korNoElectiveChk');
        const btn = document.getElementById('korElectiveToggleBtn');
        const ei = document.getElementById('korScoreElective');
        const ci = document.getElementById('korScoreCommon');
        const cl = document.getElementById('korCommonLabel');
        const elLbl = document.getElementById('korElectiveLabel');
        const noEle = Boolean(chk && chk.checked);
        const isCnt = korInputMode === 'count';
        if (btn) {
          btn.textContent = noEle ? '없음' : '있음';
          btn.className = noEle
            ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600 transition whitespace-nowrap shrink-0'
            : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white transition whitespace-nowrap shrink-0';
        }
        if (ei) {
          ei.disabled = noEle;
          if (noEle) { ei.value = ''; ei.classList.add('bg-slate-100'); }
          else { ei.classList.remove('bg-slate-100'); }
        }
        if (elLbl) elLbl.textContent = isCnt ? (noEle ? '선택 (0문항)' : '선택 (11문항)') : (noEle ? '선택 (0점)' : '선택 (24점)');
        if (cl) cl.textContent = isCnt ? (noEle ? '공통 맞힌 개수 (45문항)' : '공통 맞힌 개수 (34문항)') : (noEle ? '공통 점수 (100점)' : '공통 점수 (76점)');
        if (ci) ci.max = isCnt ? (noEle ? '45' : '34') : (noEle ? '100' : '76');
      };

      const setKorInputMode = (mode) => {
        korInputMode = mode;
        const isCnt = mode === 'count';
        const sb = document.getElementById('korModeScoreBtn');
        const cb = document.getElementById('korModeCountBtn');
        if (sb && cb) {
          sb.className = !isCnt ? 'px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold transition' : 'px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-bold transition';
          cb.className = isCnt ? 'px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold transition' : 'px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-bold transition';
        }
        const comWrap = document.getElementById('korScoreCommonWrap');
        const eleWrap = document.getElementById('korScoreElectiveWrap');
        const indRow = document.getElementById('korIndividualCountRow');
        if (comWrap) comWrap.classList.toggle('hidden', isCnt);
        if (eleWrap) eleWrap.classList.toggle('hidden', isCnt);
        if (indRow) indRow.classList.toggle('hidden', !isCnt);
        const stdWrap = document.getElementById('korScoreStdWrap');
        if (stdWrap) stdWrap.classList.toggle('hidden', isCnt);

        const el = document.getElementById('korElectiveLabel');
        const tl = document.getElementById('korTotalLabel');
        if (el) el.textContent = isCnt ? '선택 (11문항)' : '선택 (24점)';
        if (tl) tl.textContent = isCnt ? '맞춘 문제 개수' : '전체 점수 (100점)';
        const ci = document.getElementById('korScoreCommon');
        const ei = document.getElementById('korScoreElective');
        if (ci) ci.placeholder = isCnt ? '예: 30' : '예: 68';
        if (ei) { ei.max = isCnt ? '11' : '24'; ei.placeholder = isCnt ? '예: 10' : '예: 21'; }
        updateKorElectiveUi();
      };
      const msb = document.getElementById('korModeScoreBtn');
      const mcb = document.getElementById('korModeCountBtn');
      if (msb) msb.addEventListener('click', () => { korShowMockRecords = true; korShowIndRecords = false; setKorInputMode('score'); if (typeof updateKorFilterBtns === 'function') updateKorFilterBtns(); renderKoreanScoreTab(); });
      if (mcb) mcb.addEventListener('click', () => { korShowMockRecords = false; korShowIndRecords = true; setKorInputMode('count'); if (typeof updateKorFilterBtns === 'function') updateKorFilterBtns(); renderKoreanScoreTab(); });

      const saveChartBtn = document.getElementById('saveKorChartBtn');
      if (saveChartBtn) {
        saveChartBtn.addEventListener('click', () => {
          const canvas = document.getElementById('korScoreChartCanvas');
          if (!canvas) return;
          const stu = getActiveStudent();
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = `${stu ? stu.name : '학생'}_국어성적추이.png`;
          a.click();
          showToast('성적 추이 그래프 이미지가 저장되었습니다.', 'success');
        });
      }

      // Public landing page: Essay vs Korean switcher + 2027 Korean preview
      const pubEssayBtn = document.getElementById('pubModeEssayBtn');
      const pubKorBtn = document.getElementById('pubModeKoreanBtn');
      const setPubMode = (mode) => {
        const isKor = mode === 'korean';
        const landRoot = document.getElementById('publicLandingView');
        if (landRoot) landRoot.classList.toggle('is-korean', isKor);
        if (pubEssayBtn && pubKorBtn) {
          pubEssayBtn.className = !isKor ? 'lp-seg-btn is-on-essay' : 'lp-seg-btn';
          pubKorBtn.className = isKor ? 'lp-seg-btn is-on-korean' : 'lp-seg-btn';
        }
        const eh = document.getElementById('pubEssayHeroWrap');
        const kh = document.getElementById('pubKoreanHeroWrap');
        const es = document.getElementById('pubEssaySection');
        const ks = document.getElementById('pubKoreanSection');
        if (eh) eh.classList.toggle('hidden', isKor);
        if (kh) kh.classList.toggle('hidden', !isKor);
        if (es) es.classList.toggle('hidden', isKor);
        if (ks) ks.classList.toggle('hidden', !isKor);

        const navUniv = document.getElementById('pubNavUnivLink');
        const navRep = document.getElementById('pubNavReportLink');
        const navFaq = document.getElementById('pubNavFaqLink');
        if (navUniv) navUniv.classList.toggle('hidden', isKor);
        if (navRep) {
          navRep.textContent = isKor ? '2027 국어 기출' : '2026 논술 기출';
          navRep.setAttribute('href', isKor ? '#pubKorSearch' : '#pubSearch');
        }
        if (navFaq) {
          navFaq.setAttribute('href', isKor ? '#pubKorFaq' : '#pubFaq');
        }
      };
      document.querySelectorAll('.pub-nav-link').forEach(a => {
        a.addEventListener('click', (e) => {
          const href = a.getAttribute('href');
          if (href && href.startsWith('#')) {
            const target = document.querySelector(href);
            if (target) {
              e.preventDefault();
              target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        });
      });
      if (pubEssayBtn) pubEssayBtn.addEventListener('click', () => setPubMode('essay'));
      if (pubKorBtn) pubKorBtn.addEventListener('click', () => setPubMode('korean'));

      const pubKorSearchBtn = document.getElementById('pubKorSearchBtn');
      if (pubKorSearchBtn) {
        pubKorSearchBtn.addEventListener('click', async () => {
          const type = document.getElementById('pubKorTypeSelect').value;
          const out = document.getElementById('pubKorSearchOutput');
          out.classList.remove('hidden');
          out.innerHTML = '<div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs font-semibold text-slate-500">2027학년도 국어 기출 PDF를 불러오는 중...</div>';
          let qUrl = '';
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            try {
              const r = await fetch(`/api/korean-exam?year=2027&type=${encodeURIComponent(type)}`);
              if (r.ok) { const d = await r.json(); qUrl = d.questionPdfUrl || ''; }
            } catch (e) {}
          }
          if (qUrl) {
            const vid = 'pubkor_' + Math.random().toString(36).slice(2, 9);
            out.innerHTML = `
              <div class="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h4 class="text-sm font-bold text-slate-900">2027학년도 ${escapeHtml(type === '수능' ? '대학수학능력시험(수능)' : type + ' 모의평가')} 국어 문제지</h4>
                  <a href="${escapeHtml(qUrl)}" target="_blank" rel="noopener" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">PDF 열기 · 받기</a>
                </div>
                <div id="${vid}" class="pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pdf-proxy?url=${encodeURIComponent(qUrl)}">
                  <div class="px-3 py-2 bg-white border-b border-slate-200 text-xs"><span class="pdfjs-status font-semibold text-slate-600">PDF 전체 페이지 불러오는 중...</span></div>
                  <div class="pdfjs-pages p-3 space-y-3 max-h-[600px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
                </div>
              </div>`;
            mountPdfJsViewers();
          } else {
            out.innerHTML = '<div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">해당 회차 PDF는 <a href="https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D300" target="_blank" rel="noopener" class="text-emerald-700 underline font-semibold">EBSi 기출문제 자료실</a>에서 확인하거나 선생님 로그인 후 조회하실 수 있습니다.</div>';
          }
        });
      }

      // Auto-calc total Korean score & save/delete score handlers
      const korComIn = document.getElementById('korScoreCommon');
      const korEleIn = document.getElementById('korScoreElective');
      const korTotIn = document.getElementById('korScoreTotal');
      const clampKorField = (el, maxVal, label) => {
        if (!el || el.value === '') return;
        let v = Number(el.value);
        if (isNaN(v)) return;
        if (v < 0) { el.value = '0'; return; }
        if (v > maxVal) {
          el.value = String(maxVal);
          if (typeof showToast === 'function') showToast(`${label} 최대치(${maxVal})를 초과해 자동 조정되었습니다.`, 'warning');
        }
      };
      const syncKorTot = () => {
        if (!korComIn || !korEleIn || !korTotIn) return;
        const noEle = Boolean(document.getElementById('korNoElectiveChk')?.checked);
        const maxCom = korInputMode === 'count' ? (noEle ? 45 : 34) : (noEle ? 100 : 76);
        const maxEle = korInputMode === 'count' ? 11 : 24;
        const maxTot = korInputMode === 'count' ? 45 : 100;
        clampKorField(korComIn, maxCom, korInputMode === 'count' ? '공통 개수' : '공통 점수');
        clampKorField(korEleIn, maxEle, korInputMode === 'count' ? '선택 개수' : '선택 점수');
        const c = korComIn.value !== '' ? Number(korComIn.value) : 0;
        const e = korEleIn.value !== '' ? Number(korEleIn.value) : 0;
        if (korComIn.value !== '' || korEleIn.value !== '') korTotIn.value = String(Math.min(maxTot, c + e));
      };
      if (korTotIn) korTotIn.addEventListener('input', () => clampKorField(korTotIn, korInputMode === 'count' ? 45 : 100, korInputMode === 'count' ? '전체 개수' : '전체 점수'));
      const korPctIn = document.getElementById('korScorePct');
      if (korPctIn) korPctIn.addEventListener('input', () => clampKorField(korPctIn, 100, '백분위'));
      const korStdIn = document.getElementById('korScoreStd');
      if (korStdIn) korStdIn.addEventListener('input', () => clampKorField(korStdIn, 200, '표준점수'));
      [['korReadHit','korReadTot','독서'],['korLitHit','korLitTot','문학'],['korSelHit','korSelTot','선택']].forEach(([hid, tid, lbl]) => {
        const he = document.getElementById(hid);
        const te = document.getElementById(tid);
        if (he && te) he.addEventListener('input', () => clampKorField(he, Number(te.value || 45), `${lbl} 맞힌 개수`));
      });
      if (korComIn) korComIn.addEventListener('input', syncKorTot);
      if (korEleIn) korEleIn.addEventListener('input', syncKorTot);
      const korNoEleChk = document.getElementById('korNoElectiveChk');
      const korEleToggleBtn = document.getElementById('korElectiveToggleBtn');
      if (korEleToggleBtn && korNoEleChk) {
        korEleToggleBtn.addEventListener('click', () => {
          korNoEleChk.checked = !korNoEleChk.checked;
          updateKorElectiveUi();
        });
      }
      if (korNoEleChk) {
        korNoEleChk.addEventListener('change', updateKorElectiveUi);
      }

      // ? help modal & individual count sync & 누적 기록 toggles
      const helpBtn = document.getElementById('korInputHelpBtn');
      const helpModal = document.getElementById('korInputHelpModal');
      const closeHelp = () => { if (helpModal) { helpModal.classList.add('hidden'); helpModal.classList.remove('flex'); } };
      if (helpBtn && helpModal) helpBtn.addEventListener('click', () => { helpModal.classList.remove('hidden'); helpModal.classList.add('flex'); });
      const chb1 = document.getElementById('closeKorInputHelpBtn');
      const chb2 = document.getElementById('confirmKorInputHelpBtn');
      if (chb1) chb1.addEventListener('click', closeHelp);
      if (chb2) chb2.addEventListener('click', closeHelp);
      if (helpModal) helpModal.addEventListener('click', (e) => { if (e.target === helpModal) closeHelp(); });

      const indTotEl = document.getElementById('korIndTotalQ');
      const indCorEl = document.getElementById('korIndCorrectQ');
      const indWrgEl = document.getElementById('korIndWrongQ');
      const syncIndCounts = (src) => {
        const tot = Number(indTotEl && indTotEl.value ? indTotEl.value : 0);
        if (src === 'correct' && indCorEl) {
          const c = Number(indCorEl.value || 0);
          if (korTotIn) korTotIn.value = String(c);
          if (tot > 0 && indWrgEl) indWrgEl.value = String(Math.max(0, tot - c));
        } else if (src === 'wrong' && indWrgEl && tot > 0) {
          const w = Number(indWrgEl.value || 0);
          const c = Math.max(0, tot - w);
          if (indCorEl) indCorEl.value = String(c);
          if (korTotIn) korTotIn.value = String(c);
        } else if (src === 'total' && tot > 0 && indCorEl && indCorEl.value !== '') {
          const c = Number(indCorEl.value || 0);
          if (indWrgEl) indWrgEl.value = String(Math.max(0, tot - c));
        }
      };
      if (indTotEl) indTotEl.addEventListener('input', () => syncIndCounts('total'));
      if (indCorEl) indCorEl.addEventListener('input', () => syncIndCounts('correct'));
      if (indWrgEl) indWrgEl.addEventListener('input', () => syncIndCounts('wrong'));

      const fMockBtn = document.getElementById('korFilterMockToggle');
      const fIndBtn = document.getElementById('korFilterIndToggle');
      const updateKorFilterBtns = () => {
        if (fMockBtn) {
          fMockBtn.className = korShowMockRecords
            ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 text-white shadow-xs transition'
            : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 transition';
        }
        if (fIndBtn) {
          fIndBtn.className = korShowIndRecords
            ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 text-white shadow-xs transition'
            : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 transition';
        }
      };
      if (fMockBtn) fMockBtn.addEventListener('click', () => {
        korShowMockRecords = true; korShowIndRecords = false;
        setKorInputMode('score');
        updateKorFilterBtns(); renderKoreanScoreTab();
      });
      if (fIndBtn) fIndBtn.addEventListener('click', () => {
        korShowMockRecords = false; korShowIndRecords = true;
        setKorInputMode('count');
        updateKorFilterBtns(); renderKoreanScoreTab();
      });

      const korScoreForm = document.getElementById('addKorScoreForm');
      if (korScoreForm) {
        const dtEl = document.getElementById('korScoreDate');
        if (dtEl && !dtEl.value) dtEl.value = new Date().toISOString().slice(0, 10);
        korScoreForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const stu = getActiveStudent();
          if (!stu) return;
          if (!Array.isArray(stu.koreanScores)) stu.koreanScores = [];
          const splitTags = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
          const item = {
            id: 'ksc-' + Date.now(),
            inputMode: korInputMode,
            title: document.getElementById('korScoreTitle').value.trim(),
            date: document.getElementById('korScoreDate').value || new Date().toISOString().slice(0, 10),
            common: korInputMode === 'score' && document.getElementById('korScoreCommon').value !== '' ? Number(document.getElementById('korScoreCommon').value) : '',
            elective: korInputMode === 'score' && document.getElementById('korScoreElective').value !== '' ? Number(document.getElementById('korScoreElective').value) : '',
            totalQuestions: korInputMode === 'count' && document.getElementById('korIndTotalQ').value !== '' ? Number(document.getElementById('korIndTotalQ').value) : '',
            correctCount: korInputMode === 'count' && document.getElementById('korIndCorrectQ').value !== '' ? Number(document.getElementById('korIndCorrectQ').value) : '',
            wrongCount: korInputMode === 'count' && document.getElementById('korIndWrongQ').value !== '' ? Number(document.getElementById('korIndWrongQ').value) : '',
            total: korInputMode === 'count' && document.getElementById('korIndCorrectQ').value !== '' ? Number(document.getElementById('korIndCorrectQ').value) : Number(document.getElementById('korScoreTotal').value || 0),
            std: korInputMode === 'score' && document.getElementById('korScoreStd').value !== '' ? Number(document.getElementById('korScoreStd').value) : '',
            pct: document.getElementById('korScorePct').value !== '' ? Number(document.getElementById('korScorePct').value) : '',
            grade: (document.getElementById('korScoreGrade') && document.getElementById('korScoreGrade').value !== '') ? Number(document.getElementById('korScoreGrade').value) : '',
            readHit: document.getElementById('korReadHit').value !== '' ? Number(document.getElementById('korReadHit').value) : '',
            readTot: Number(document.getElementById('korReadTot').value || 17),
            litHit: document.getElementById('korLitHit').value !== '' ? Number(document.getElementById('korLitHit').value) : '',
            litTot: Number(document.getElementById('korLitTot').value || 17),
            selHit: document.getElementById('korSelHit').value !== '' ? Number(document.getElementById('korSelHit').value) : '',
            selTot: Number(document.getElementById('korSelTot').value || 11),
            strengths: splitTags(document.getElementById('korScoreStrengths').value),
            weaknesses: splitTags(document.getElementById('korScoreWeaknesses').value)
          };
          stu.koreanScores.push(item);
          saveState();
          e.target.reset();
          if (dtEl) dtEl.value = new Date().toISOString().slice(0, 10);
          document.getElementById('korReadTot').value = '17';
          document.getElementById('korLitTot').value = '17';
          document.getElementById('korSelTot').value = '11';
          renderAll();
          showToast('국어 모의고사 성적이 저장되었습니다.', 'success');
        });
      }

      const korListEl = document.getElementById('korScoreHistoryList');
      if (korListEl) {

      const editKorModal = document.getElementById('editKorScoreModal');
      const closeEditKorModal = () => {
        if (!editKorModal) return;
        editKorModal.classList.add('hidden');
        editKorModal.classList.remove('flex');
      };
      const ceks1 = document.getElementById('closeEditKorScoreBtn');
      const ceks2 = document.getElementById('cancelEditKorScoreBtn');
      if (ceks1) ceks1.addEventListener('click', closeEditKorModal);
      if (ceks2) ceks2.addEventListener('click', closeEditKorModal);
      if (editKorModal) editKorModal.addEventListener('click', (e) => { if (e.target === editKorModal) closeEditKorModal(); });

      const editKorForm = document.getElementById('editKorScoreForm');
      if (editKorForm) {
        editKorForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.koreanScores)) return;
          const sid = document.getElementById('editKorScoreId').value;
          const idx = stu.koreanScores.findIndex(x => x.id === sid);
          if (idx === -1) return;
          const cur = stu.koreanScores[idx];
          const isCnt = cur.inputMode === 'count';
          const splitTags = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
          const clampN = (val, maxV) => val === '' ? '' : Math.min(maxV, Math.max(0, Number(val)));
          stu.koreanScores[idx] = {
            ...cur,
            title: document.getElementById('editKorScoreTitle').value.trim() || cur.title,
            date: document.getElementById('editKorScoreDate').value || cur.date,
            common: clampN(document.getElementById('editKorScoreCommon').value, isCnt ? 34 : 76),
            elective: clampN(document.getElementById('editKorScoreElective').value, isCnt ? 11 : 24),
            total: clampN(document.getElementById('editKorScoreTotal').value, isCnt ? 45 : 100) || 0,
            std: clampN(document.getElementById('editKorScoreStd').value, 200),
            pct: clampN(document.getElementById('editKorScorePct').value, 100),
            grade: (document.getElementById('editKorScoreGrade') && document.getElementById('editKorScoreGrade').value !== '') ? Number(document.getElementById('editKorScoreGrade').value) : '',
            readHit: clampN(document.getElementById('editKorReadHit').value, Number(cur.readTot || 17)),
            litHit: clampN(document.getElementById('editKorLitHit').value, Number(cur.litTot || 17)),
            selHit: clampN(document.getElementById('editKorSelHit').value, Number(cur.selTot || 11)),
            strengths: splitTags(document.getElementById('editKorScoreStrengths').value),
            weaknesses: splitTags(document.getElementById('editKorScoreWeaknesses').value)
          };
          saveState();
          closeEditKorModal();
          renderAll();
          showToast('성적과 강·약점이 수정되었습니다.', 'success');
        });
      }

        korListEl.addEventListener('click', (e) => {
          const eBtn = e.target.closest('.edit-kor-score-btn');
          if (eBtn) {
            const stu = getActiveStudent();
            if (!stu || !Array.isArray(stu.koreanScores)) return;
            const sc = stu.koreanScores.find(x => x.id === eBtn.dataset.sid);
            if (!sc || !editKorModal) return;
            const isCnt = sc.inputMode === 'count';
            document.getElementById('editKorScoreId').value = sc.id;
            document.getElementById('editKorScoreTitle').value = sc.title || '';
            document.getElementById('editKorScoreDate').value = sc.date || '';
            const ec = document.getElementById('editKorScoreCommon');
            const ee = document.getElementById('editKorScoreElective');
            const et = document.getElementById('editKorScoreTotal');
            ec.max = isCnt ? '34' : '76'; ee.max = isCnt ? '11' : '24'; et.max = isCnt ? '45' : '100';
            ec.value = sc.common !== undefined && sc.common !== '' ? sc.common : '';
            ee.value = sc.elective !== undefined && sc.elective !== '' ? sc.elective : '';
            et.value = sc.total !== undefined && sc.total !== '' ? sc.total : '';
            document.getElementById('editKorScoreStd').value = sc.std || '';
            document.getElementById('editKorScorePct').value = sc.pct || '';
            if (document.getElementById('editKorScoreGrade')) document.getElementById('editKorScoreGrade').value = sc.grade || '';
            document.getElementById('editKorReadHit').value = sc.readHit !== undefined && sc.readHit !== '' ? sc.readHit : '';
            document.getElementById('editKorLitHit').value = sc.litHit !== undefined && sc.litHit !== '' ? sc.litHit : '';
            document.getElementById('editKorSelHit').value = sc.selHit !== undefined && sc.selHit !== '' ? sc.selHit : '';
            document.getElementById('editKorScoreStrengths').value = (sc.strengths || []).join(', ');
            document.getElementById('editKorScoreWeaknesses').value = (sc.weaknesses || []).join(', ');
            editKorModal.classList.remove('hidden');
            editKorModal.classList.add('flex');
            safeIcons();
            return;
          }
          const btn = e.target.closest('.del-kor-score-btn');
          if (!btn) return;
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.koreanScores)) return;
          stu.koreanScores = stu.koreanScores.filter(x => x.id !== btn.dataset.sid);
          saveState();
          renderAll();
          showToast('성적 기록이 삭제되었습니다.');
        });
      }

      const pushSmsBtn = document.getElementById('pushKorSummaryToSmsBtn');
      if (pushSmsBtn) {
        pushSmsBtn.addEventListener('click', () => {
          renderSmsTab();
          switchTab('sms');
          showToast('국어 성적·성장 요약이 학부모 문자에 반영되었습니다.', 'success');
        });
      }

      window._korAnsCache = window._korAnsCache || {};
      // PDF 글자 조각을 줄 단위로 다시 이어 붙임: 같은 줄의 조각을 왼쪽→오른쪽으로, 조각 사이가 거의 붙어 있으면 띄어쓰지 않음.
      // (어떤 정답지는 "12."를 "1" + "2." 두 조각으로 넣어 두어, 그냥 이어 붙이면 12·13·22·23번… 정답이 빠졌음)
      function korLineText(tc) {
        const its = (tc && tc.items || []).filter(it => it && it.transform && String(it.str || '') !== '');
        const rows = [];
        for (const it of its) {
          const y = it.transform[5], h = Math.abs(it.transform[3]) || Math.abs(it.height) || 10;
          let row = rows.find(r => Math.abs(r.y - y) <= Math.max(2, h * 0.35));
          if (!row) { row = { y, items: [] }; rows.push(row); }
          row.items.push(it);
        }
        rows.sort((a, b) => b.y - a.y);
        return rows.map(r => {
          r.items.sort((a, b) => a.transform[4] - b.transform[4]);
          let out = '', prevEnd = null;
          for (const it of r.items) {
            const x = it.transform[4], h = Math.abs(it.transform[3]) || Math.abs(it.height) || 10;
            if (prevEnd !== null) out += (x - prevEnd > h * 0.18) ? ' ' : '';
            out += String(it.str);
            prevEnd = x + (Number(it.width) || 0);
          }
          return out;
        }).join('\n');
      }
      // 문항 번호마다 따로 찾아 빈칸만 채움: "12. ③", "12) ③", "12번 ③", "12 ③" 모두. 이미 찾은 번호는 건드리지 않음
      function korFillAnswers(map, txt, minQ, maxQ) {
        const t = String(txt || '');
        for (let q = minQ; q <= maxQ; q++) {
          if (map[q]) continue;
          const qs = q < 10 ? `0?${q}` : String(q);
          const strict = new RegExp(`(?:^|[^0-9])${qs}\\s*(?:[.)．]|번)\\s*(?:[23]\\s*점\\s*)?([①②③④⑤])`);
          const m = t.match(strict);
          if (m) map[q] = m[1];
        }
        return map;
      }
      async function extractKoreanAnswersFromPdf(proxyUrl, year) {
        if (!proxyUrl || typeof pdfjsLib === 'undefined') return null;
        const cKey = `${year}::${proxyUrl}`;
        if (window._korAnsCache[cKey]) return window._korAnsCache[cKey];
        try {
          const pdf = await pdfjsLib.getDocument({ url: proxyUrl, disableRange: true, disableStream: true }).promise;
          currentKorExamContext.ansPdfDoc = pdf;
          const pageTexts = [];
          const pageLines = [];
          const firstLimit = pdf.numPages <= 2 ? pdf.numPages : Math.min(3, pdf.numPages);
          for (let p = 1; p <= firstLimit; p++) {
            const page = await pdf.getPage(p);
            const tc = await page.getTextContent();
            pageTexts[p] = tc.items.map(it => it.str).join(' ');
            try { pageLines[p] = korLineText(tc); } catch (e) {}
          }
          if (pdf.numPages > 3) {
            const startTail = Number(year) >= 2022 ? 4 : Math.max(4, pdf.numPages - 2);
            for (let p = startTail; p <= pdf.numPages; p++) {
              const page = await pdf.getPage(p);
              const tc = await page.getTextContent();
              pageTexts[p] = tc.items.map(it => it.str).join(' ');
              try { pageLines[p] = korLineText(tc); } catch (e) {}
            }
          }
          let fullText = pageTexts.filter(Boolean).join(' ');
          currentKorExamContext.aText = fullText;
          currentKorExamContext.aPageTexts = pageTexts;
          const circled = { '①':'①','②':'②','③':'③','④':'④','⑤':'⑤','1':'①','2':'②','3':'③','4':'④','5':'⑤' };

          const parseAnswerBlock = (txt, minQ, maxQ) => {
            const map = {};
            const re1 = /(?:^|\s)0?([1-9]|[1-3][0-9]|4[0-5])\s*(?:[\.\)]|번)?\s*(?:[23](?:\s*점)?\s+)?([①②③④⑤])(?=\s|$|[123]점?|[0-9])/g;
            let m;
            while ((m = re1.exec(txt)) !== null) {
              const q = Number(m[1]);
              if (q >= minQ && q <= maxQ && !map[q]) map[q] = circled[m[2]] || m[2];
            }
            return map;
          };

          const isElectiveEra = Number(year) >= 2022;
          if (isElectiveEra) {
            const commonMap = {};
            let hwajakMap = {};
            let eonmaeMap = {};

            // 1) 1~2 page KICE answer table: find exact x-positions of 화법과 작문 & 언어와 매체 headers!
            if (pdf.numPages <= 2) {
              for (let pNum = 1; pNum <= pdf.numPages; pNum++) {
                if (pNum === 2) {
                  const p2Txt = String(pageTexts[2] || '');
                  if (/짝\s*수\s*형/.test(p2Txt)) continue;
                  if (Object.keys(commonMap).length >= 34 && Object.keys(hwajakMap).length >= 11 && Object.keys(eonmaeMap).length >= 11) break;
                }
                const pg = await pdf.getPage(pNum);
                const vp = pg.getViewport({ scale: 1.0 });
                const tc = await pg.getTextContent();
                const W = vp.width || 600;
                let hwX = W * 0.55;
                let emX = W * 0.78;
                for (const it of tc.items) {
                  const st = String(it.str || '').replace(/\s+/g, '');
                  if (st.includes('화법과작문') || st === '화법과' || st === '화법') hwX = Math.min(hwX, it.transform[4] - 25);
                  if (st.includes('언어와매체') || st === '언어와' || st === '언어') emX = Math.min(emX, it.transform[4] - 25);
                }
                if (emX <= hwX) emX = W * 0.75;

                const colCommon = [], colHw = [], colEm = [];
                // Sort by x-bucket first (left-to-right subcolumns), then top-to-bottom y!
                const sortedItems = [...tc.items].sort((a, b) => {
                  const bxA = Math.floor(a.transform[4] / 45);
                  const bxB = Math.floor(b.transform[4] / 45);
                  if (bxA !== bxB) return bxA - bxB;
                  return b.transform[5] - a.transform[5];
                });
                for (const it of sortedItems) {
                  const x = it.transform[4];
                  if (x < hwX) colCommon.push(it.str);
                  else if (x < emX) colHw.push(it.str);
                  else colEm.push(it.str);
                }
                Object.assign(commonMap, parseAnswerBlock(colCommon.join(' '), 1, 34));
                Object.assign(hwajakMap, parseAnswerBlock(colHw.join(' '), 35, 45));
                Object.assign(eonmaeMap, parseAnswerBlock(colEm.join(' '), 35, 45));
              }
            }

            // 2) EBSi 해설지 header markers: from ■ [공통...] up to ■ [선택 or [1~3]
            if (Object.keys(commonMap).length < 34) {
              const cIdx = fullText.search(/\[공통[^\]]*\]/);
              const startC = cIdx >= 0 ? cIdx : 0;
              const endC = fullText.indexOf('[선택', startC + 10);
              const sliceC = fullText.slice(startC, endC > startC ? Math.min(endC, startC + 2500) : startC + 2200);
              Object.assign(commonMap, parseAnswerBlock(sliceC, 1, 34));
            }
            if (Object.keys(hwajakMap).length < 11) {
              for (const hm of fullText.matchAll(/(?:■\s*)?(?:\[선택\s*:?\s*)?화법과\s*작문\]?/g)) {
                const sliceH = fullText.slice(hm.index, hm.index + 1600);
                const parsedH = parseAnswerBlock(sliceH, 35, 45);
                if (Object.keys(parsedH).length > Object.keys(hwajakMap).length) hwajakMap = parsedH;
              }
            }
            if (Object.keys(eonmaeMap).length < 11) {
              for (const em of fullText.matchAll(/(?:■\s*)?(?:\[선택\s*:?\s*)?언어와\s*매체\]?/g)) {
                const sliceE = fullText.slice(em.index, em.index + 1600);
                const parsedE = parseAnswerBlock(sliceE, 35, 45);
                if (Object.keys(parsedE).length > Object.keys(eonmaeMap).length) eonmaeMap = parsedE;
              }
            }

            // 줄 단위로 다시 이은 글자로 빈칸 채우기 (공통은 앞쪽, 선택은 각 과목 제목 뒤에서)
            const lineFull = pageLines.filter(Boolean).join('\n');
            if (Object.keys(commonMap).length < 34) {
              const ci = lineFull.search(/\[\s*공통/);
              const st = ci >= 0 ? ci : 0;
              const en = lineFull.indexOf('[선택', st + 5);
              korFillAnswers(commonMap, lineFull.slice(st, en > st ? Math.min(en, st + 3000) : st + 3000), 1, 34);
            }
            const fillSel = (map, re) => {
              if (Object.keys(map).length >= 11) return;
              for (const mm of lineFull.matchAll(re)) {
                korFillAnswers(map, lineFull.slice(mm.index, mm.index + 1200), 35, 45);
                if (Object.keys(map).length >= 11) break;
              }
            };
            fillSel(hwajakMap, /화법과\s*작문/g);
            fillSel(eonmaeMap, /언어와\s*매체/g);

            const resObj = (Object.keys(commonMap).length > 0 || Object.keys(hwajakMap).length > 0 || Object.keys(eonmaeMap).length > 0)
              ? { commonMap, hwajakMap, eonmaeMap }
              : null;
            if (resObj && Object.keys(commonMap).length >= 34 && Object.keys(hwajakMap).length >= 11 && Object.keys(eonmaeMap).length >= 11) {
              window._korAnsCache[cKey] = resObj;
            }
            return resObj;
          } else {
            // Find the exact page containing the (홀수형) answer table — never read question pages or 짝수형 pages!
            let targetTxt = '';
            const loadedPages = Object.keys(pageTexts).map(Number).filter(n => !isNaN(n) && pageTexts[n]).sort((a, b) => a - b);
            for (const pNum of loadedPages) {
              const pt = String(pageTexts[pNum] || '');
              const hasOdd = /홀\s*수/.test(pt);
              const hasEven = /짝\s*수/.test(pt);
              const hasAnsTbl = /정\s*답\s*표|문항\s*번호/.test(pt);
              if (hasAnsTbl && hasOdd && !hasEven) { targetTxt = pt; break; }
            }
            if (!targetTxt) {
              for (const pNum of loadedPages) {
                const pt = String(pageTexts[pNum] || '');
                if (/짝\s*수\s*형/.test(pt) && !/홀\s*수\s*형/.test(pt)) continue;
                if (/정\s*답\s*표|정답\s*및\s*해설/.test(pt)) { targetTxt += ' ' + pt; }
              }
            }
            if (!targetTxt) {
              // Fall back to tail pages only (never page 1~3 question pages)
              targetTxt = loadedPages.filter(n => pdf.numPages <= 2 || n > 3).map(n => pageTexts[n]).join(' ');
            }
            const commonMap = parseAnswerBlock(targetTxt.slice(0, 4500), 1, 45);
            if (Object.keys(commonMap).length < 45) {
              // 정답표가 있는 쪽(홀수형, 짝수형 아님)을 줄 단위 글자로 다시 읽어 빈칸 채우기
              const lp = loadedPages.filter(n => pageLines[n]);
              const pickPages = lp.filter(n => /정\s*답\s*표|문항\s*번호|정답\s*및\s*해설/.test(pageLines[n]) && !(/짝\s*수\s*형/.test(pageLines[n]) && !/홀\s*수\s*형/.test(pageLines[n])));
              for (const n of (pickPages.length ? pickPages : lp.filter(n => pdf.numPages <= 2 || n > 3))) {
                korFillAnswers(commonMap, String(pageLines[n]).slice(0, 4500), 1, 45);
                if (Object.keys(commonMap).length >= 45) break;
              }
            }
            const resObj = Object.keys(commonMap).length >= 25 ? { commonMap, hwajakMap: {}, eonmaeMap: {} } : null;
            if (resObj && Object.keys(commonMap).length >= 45) window._korAnsCache[cKey] = resObj;
            return resObj;
          }
        } catch (e) {
          return null;
        }
      }

      function renderKoreanGradeCuts(gd, loading) {
        const boxEl = document.getElementById('korGradeCutsBox');
        const yrSel = document.getElementById('korExamYearSelect');
        const tpSel = document.getElementById('korExamTypeSelect');
        const curYr = yrSel ? Number(yrSel.value) : 2027;
        const curType = tpSel ? tpSel.value : '수능';
        if (boxEl) boxEl.classList.toggle('hidden', curYr < 2017);
        if (curYr < 2017) return;

        const tbody = document.getElementById('korGradeCutsBody');
        const stEl = document.getElementById('korGradeCutsStatus');
        const hdrEl = boxEl ? boxEl.querySelector('h4') : null;
        if (!tbody) return;

        const BUILTIN_GRADE_CUTS = {
          '2027_9월': { g1: '화작90/언매86', g2: '화작82/언매79', g3: '화작75/언매71' },
          '2027_6월': { g1: '화작95/언매95', g2: '화작90/언매90', g3: '화작82/언매82' },
          '2026_수능': { g1: '화작90/언매85', g2: '화작82/언매78', g3: '화작73/언매69' },
          '2026_9월': { g1: '화작92/언매86', g2: '화작86/언매81', g3: '화작78/언매73' },
          '2026_6월': { g1: '화작97/언매92', g2: '화작90/언매85', g3: '화작81/언매77' },
          '2025_수능': { g1: '화작94/언매91', g2: '화작88/언매85', g3: '화작79/언매76' },
          '2025_9월': { g1: '화작100/언매97', g2: '화작96/언매93', g3: '화작88/언매86' },
          '2025_6월': { g1: '화작85/언매83', g2: '화작78/언매76', g3: '화작70/언매68' },
          '2024_수능': { g1: '화작87/언매84', g2: '화작79/언매76', g3: '화작71/언매68' },
          '2024_9월': { g1: '화작90/언매86', g2: '화작82/언매79', g3: '화작75/언매72' },
          '2024_6월': { g1: '화작97/언매93', g2: '화작90/언매86', g3: '화작82/언매77' },
          '2023_수능': { g1: '화작96/언매91', g2: '화작91/언매87', g3: '화작86/언매82' },
          '2023_9월': { g1: '화작92/언매87', g2: '화작85/언매81', g3: '화작78/언매75' },
          '2023_6월': { g1: '화작85/언매82', g2: '화작78/언매75', g3: '화작70/언매67' },
          '2022_수능': { g1: '화작84/언매83', g2: '화작78/언매77', g3: '화작71/언매70' },
          '2022_9월': { g1: '화작100/언매96', g2: '화작96/언매93', g3: '화작90/언매86' },
          '2022_6월': { g1: '화작90/언매85', g2: '화작81/언매78', g3: '화작73/언매69' },
          '2021_수능': { g1: '88', g2: '82', g3: '74' },
          '2021_9월': { g1: '90', g2: '84', g3: '77' },
          '2021_6월': { g1: '92', g2: '85', g3: '75' },
          '2020_수능': { g1: '91', g2: '85', g3: '77' },
          '2020_9월': { g1: '90', g2: '83', g3: '76' },
          '2020_6월': { g1: '87', g2: '80', g3: '72' },
          '2019_수능': { g1: '84', g2: '78', g3: '70' },
          '2019_9월': { g1: '97', g2: '92', g3: '85' },
          '2019_6월': { g1: '91', g2: '84', g3: '75' },
          '2018_수능': { g1: '94', g2: '89', g3: '82' },
          '2018_9월': { g1: '93', g2: '88', g3: '81' },
          '2018_6월': { g1: '89', g2: '80', g3: '72' },
          '2017_수능': { g1: '92', g2: '86', g3: '79' },
          '2017_9월': { g1: '90', g2: '83', g3: '75' },
          '2017_6월': { g1: '90', g2: '83', g3: '75' }
        };
        const isMock = (gd && typeof gd.isMock === 'boolean') ? gd.isMock : !(curYr === 2027 && curType === '수능');
        if (hdrEl) {
          hdrEl.textContent = isMock
            ? '대표 원점수 1 · 2 · 3등급 컷 (평가원·주요기관 기준)'
            : '기관별 원점수 1 · 2 · 3등급 컷 (EBSi · 메가 · 대성 · 종로 · 이투스)';
        }
        if (stEl) {
          let label = isMock ? '원점수 대표 컷' : '기관별 원점수 컷';
          if (loading) label = '등급컷 불러오는 중...';
          else if (gd && gd.ok) {
            const fmt = (ts) => { const d = new Date(Number(ts)); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
            if (gd.source === 'admin' && gd.updatedAt) label += ` · 관리자 입력 ${fmt(gd.updatedAt)}`;
            else if (gd.source === 'auto') label += ` · 자동 검색${gd.updatedAt ? ' ' + fmt(gd.updatedAt) + ' 갱신' : ''}`;
            else label += ' · 확인된 값';
            if (gd.checkedAt) label += ` (확인 ${fmt(gd.checkedAt).split(' ')[1]})`;
          }
          stEl.textContent = label;
        }
        if (!loading) { window._korGradeCutsLast = { year: String(curYr), type: curType, gd: gd || null, isMock }; }
        const editBtn = document.getElementById('korGradeCutsEditBtn');
        if (editBtn) editBtn.classList.toggle('hidden', !(typeof isJace48 === 'function' && isJace48()) || loading || window._korGradeCutsEditing);

        if (isMock) {
          const sc = (gd && gd.singleCut && gd.singleCut.g1 && gd.singleCut.g1 !== '-') ? gd.singleCut : (BUILTIN_GRADE_CUTS[`${curYr}_${curType}`] || { g1: '-', g2: '-', g3: '-' });
          tbody.innerHTML = `<tr class="hover:bg-slate-50/70">
            <td class="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">대표 원점수 등급컷</td>
            <td class="py-2.5 px-3 text-center font-bold text-emerald-700">${escapeHtml(sc.g1 || '-')}</td>
            <td class="py-2.5 px-3 text-center font-bold text-indigo-700">${escapeHtml(sc.g2 || '-')}</td>
            <td class="py-2.5 px-3 text-center font-semibold text-slate-700">${escapeHtml(sc.g3 || '-')}</td>
          </tr>`;
          return;
        }

        const cuts = (gd && gd.cuts) ? gd.cuts : gd;
        const rows = [
          { key: 'ebsi', name: 'EBSi' },
          { key: 'megastudy', name: '메가스터디' },
          { key: 'mimac', name: '대성마이맥' },
          { key: 'jongro', name: '종로학원' },
          { key: 'etoos', name: '이투스' }
        ];
        tbody.innerHTML = rows.map(r => {
          const c = (cuts && cuts[r.key]) || { g1: '-', g2: '-', g3: '-' };
          return `<tr class="hover:bg-slate-50/70">
            <td class="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">${escapeHtml(r.name)}</td>
            <td class="py-2 px-3 text-center font-bold text-emerald-700">${escapeHtml(c.g1 || '-')}</td>
            <td class="py-2 px-3 text-center font-bold text-indigo-700">${escapeHtml(c.g2 || '-')}</td>
            <td class="py-2 px-3 text-center font-semibold text-slate-700">${escapeHtml(c.g3 || '-')}</td>
          </tr>`;
        }).join('');
      }

      // 등급컷 불러오기 + 자동 갱신: 등급컷 표가 화면에 보이는 동안 1분마다 다시 확인(고치는 중에는 건드리지 않음)
      function korLoadGradeCuts(year, type, quiet) {
        if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER || Number(year) < 2017) {
          if (!quiet) renderKoreanGradeCuts(null, false);
          return Promise.resolve();
        }
        return fetch(`/api/korean-grade-cuts?year=${encodeURIComponent(year)}&type=${encodeURIComponent(type)}`, { cache: 'no-store' })
          .then(r => r.ok ? r.json() : null)
          .then(gd => {
            const yrSel = document.getElementById('korExamYearSelect');
            const tpSel = document.getElementById('korExamTypeSelect');
            const curY = yrSel ? yrSel.value : String(year);
            const curT = tpSel ? tpSel.value : type;
            if (String(curY) !== String(year) || curT !== type) return; // 그 사이 다른 시험을 고름
            if (window._korGradeCutsEditing) return; // 관리자가 고치는 중이면 표를 다시 그리지 않음
            if (quiet && (!gd || !gd.ok)) return; // 갱신 실패 시 보던 값 유지
            renderKoreanGradeCuts(gd, false);
          })
          .catch(() => { if (!quiet) renderKoreanGradeCuts(null, false); });
      }
      (function korGradeCutsAutoRefresh() {
        const tick = () => {
          const last = window._korGradeCutsLast;
          const box = document.getElementById('korGradeCutsBox');
          if (!last || !box || document.hidden || window._korGradeCutsEditing) return;
          if (!box.offsetParent) return; // 표가 안 보이면 쉼
          korLoadGradeCuts(last.year, last.type, true);
        };
        setInterval(tick, 60 * 1000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
      })();
      function korGradeCutsStartEdit() {
        const last = window._korGradeCutsLast;
        const tbody = document.getElementById('korGradeCutsBody');
        if (!last || !tbody || !isJace48()) return;
        window._korGradeCutsEditing = true;
        document.getElementById('korGradeCutsEditBtn')?.classList.add('hidden');
        document.getElementById('korGradeCutsEditBar')?.classList.remove('hidden');
        const inp = (name, val) => `<input type="text" data-gc="${name}" maxlength="22" value="${escapeHtml(val && val !== '-' ? val : '')}" placeholder="-" class="w-full min-w-[84px] rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-center font-semibold text-slate-800">`;
        const rowHtml = (key, name, c) => `<tr><td class="py-1.5 px-3 font-bold text-slate-800 whitespace-nowrap">${escapeHtml(name)}</td>
          <td class="py-1.5 px-2">${inp(key + '.g1', c.g1)}</td><td class="py-1.5 px-2">${inp(key + '.g2', c.g2)}</td><td class="py-1.5 px-2">${inp(key + '.g3', c.g3)}</td></tr>`;
        const gd = last.gd || {};
        // 지금 표에 보이는 값을 그대로 채워 넣음
        const shown = {};
        tbody.querySelectorAll('tr').forEach((tr, i) => {
          const tds = tr.querySelectorAll('td');
          if (tds.length >= 4) shown[i] = { g1: tds[1].textContent.trim(), g2: tds[2].textContent.trim(), g3: tds[3].textContent.trim() };
        });
        if (last.isMock) {
          const c = (gd.singleCut && gd.singleCut.g1 && gd.singleCut.g1 !== '-') ? gd.singleCut : (shown[0] || {});
          tbody.innerHTML = rowHtml('single', '대표 원점수 등급컷', c);
        } else {
          const rows = [['ebsi', 'EBSi'], ['megastudy', '메가스터디'], ['mimac', '대성마이맥'], ['jongro', '종로학원'], ['etoos', '이투스']];
          tbody.innerHTML = rows.map(([k, n], i) => rowHtml(k, n, (gd.cuts && gd.cuts[k]) || shown[i] || {})).join('');
        }
      }
      function korGradeCutsEndEdit(reload) {
        window._korGradeCutsEditing = false;
        document.getElementById('korGradeCutsEditBar')?.classList.add('hidden');
        const last = window._korGradeCutsLast;
        if (!last) return;
        if (reload) korLoadGradeCuts(last.year, last.type, false);
        else renderKoreanGradeCuts(last.gd, false);
      }
      async function korGradeCutsSave(clear) {
        const last = window._korGradeCutsLast;
        if (!last) return;
        const body = { year: last.year, type: last.type };
        if (clear) {
          if (!confirm('관리자 입력을 지우고 자동 값으로 돌릴까요?')) return;
          body.clear = true;
        } else {
          const vals = {};
          let bad = false;
          document.querySelectorAll('#korGradeCutsBody input[data-gc]').forEach(el => {
            const [k, g] = el.dataset.gc.split('.');
            const v = el.value.replace(/\s+/g, ' ').trim();
            if (v && (!/^[0-9화작언매~/\-·, ]+$/.test(v) || (v.match(/\d+/g) || []).some(n => Number(n) > 100))) bad = true;
            (vals[k] = vals[k] || {})[g] = v || '-';
          });
          if (bad) { showToast('등급컷은 숫자와 화작·언매, /, ~ 만 쓸 수 있어요(100점 이하).', 'warning'); return; }
          if (last.isMock) body.singleCut = vals.single || {};
          else body.cuts = vals;
        }
        const btn = document.getElementById('korGradeCutsSaveBtn');
        if (btn) btn.disabled = true;
        try {
          const r = await fetch('/api/admin/grade-cuts', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) { showToast(j.error || '저장하지 못했어요.', 'error'); return; }
          showToast(clear ? '자동 값으로 돌렸어요.' : '등급컷을 저장했어요. 모든 화면에 반영돼요.', 'success');
          korGradeCutsEndEdit(true);
        } catch (e) {
          showToast('저장하지 못했어요. 인터넷 연결을 확인해 주세요.', 'error');
        } finally { if (btn) btn.disabled = false; }
      }
      document.getElementById('korGradeCutsEditBtn')?.addEventListener('click', korGradeCutsStartEdit);
      document.getElementById('korGradeCutsCancelBtn')?.addEventListener('click', () => korGradeCutsEndEdit(false));
      document.getElementById('korGradeCutsSaveBtn')?.addEventListener('click', () => korGradeCutsSave(false));
      document.getElementById('korGradeCutsResetBtn')?.addEventListener('click', () => korGradeCutsSave(true));

      function renderKoreanAnswerGrid(parsed, answerPdfUrl, ebsiUrl, year) {
        const grid = document.getElementById('korAnswerGrid');
        const boxTitle = document.getElementById('korAnswerBoxTitle');
        const statusEl = document.getElementById('korAnswerStatusBadge');
        const hwSec = document.getElementById('korAnswerHwajakSection');
        const hwGrid = document.getElementById('korAnswerHwajakGrid');
        const altSec = document.getElementById('korAnswerAltSection');
        const altGrid = document.getElementById('korAnswerAltGrid');
        if (!grid) return;

        const isElectiveEra = Number(year || 2026) >= 2022;
        const commonMap = (parsed && parsed.commonMap) || {};
        const hwajakMap = (parsed && parsed.hwajakMap) || {};
        const eonmaeMap = (parsed && parsed.eonmaeMap) || {};

        if (isElectiveEra) {
          if (boxTitle) boxTitle.textContent = '정답표 (홀수형 기준 · 공통 1~34번 · 화법과 작문 · 언어와 매체)';
          grid.className = 'w-full grid grid-cols-5 sm:grid-cols-9 lg:grid-cols-[repeat(17,minmax(0,1fr))] gap-1.5';
          grid.innerHTML = Array.from({ length: 34 }, (_, idx) => {
            const q = idx + 1;
            const ans = commonMap[q] || '-';
            return `<div class="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-1.5 px-1 text-center shadow-2xs">
              <span class="text-[10px] font-bold text-slate-400 leading-none">${q}번</span>
              <span class="text-sm font-extrabold ${ans === '-' ? 'text-slate-300' : 'text-emerald-700'} mt-1 leading-none">${escapeHtml(ans)}</span>
            </div>`;
          }).join('');

          if (hwSec && hwGrid) {
            hwSec.classList.remove('hidden');
            hwGrid.innerHTML = Array.from({ length: 11 }, (_, idx) => {
              const q = 35 + idx;
              const ans = hwajakMap[q] || '-';
              return `<div class="flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-white py-1.5 px-1 text-center">
                <span class="text-[10px] font-bold text-emerald-500 leading-none">${q}번</span>
                <span class="text-sm font-extrabold ${ans === '-' ? 'text-slate-300' : 'text-emerald-700'} mt-1 leading-none">${escapeHtml(ans)}</span>
              </div>`;
            }).join('');
          }

          if (altSec && altGrid) {
            altSec.classList.remove('hidden');
            altGrid.innerHTML = Array.from({ length: 11 }, (_, idx) => {
              const q = 35 + idx;
              const ans = eonmaeMap[q] || '-';
              return `<div class="flex flex-col items-center justify-center rounded-xl border border-indigo-200 bg-white py-1.5 px-1 text-center">
                <span class="text-[10px] font-bold text-indigo-400 leading-none">${q}번</span>
                <span class="text-sm font-extrabold ${ans === '-' ? 'text-slate-300' : 'text-indigo-700'} mt-1 leading-none">${escapeHtml(ans)}</span>
              </div>`;
            }).join('');
          }
        } else {
          if (boxTitle) boxTitle.textContent = '정답표 (홀수형 기준 · 1번 ~ 45번)';
          grid.className = 'w-full grid grid-cols-5 sm:grid-cols-9 lg:grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5';
          grid.innerHTML = Array.from({ length: 45 }, (_, idx) => {
            const q = idx + 1;
            const ans = commonMap[q] || '-';
            return `<div class="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-1.5 px-1 text-center shadow-2xs">
              <span class="text-[10px] font-bold text-slate-400 leading-none">${q}번</span>
              <span class="text-sm font-extrabold ${ans === '-' ? 'text-slate-300' : 'text-emerald-700'} mt-1 leading-none">${escapeHtml(ans)}</span>
            </div>`;
          }).join('');
          if (hwSec) hwSec.classList.add('hidden');
          if (altSec) altSec.classList.add('hidden');
        }

        const foundCount = Object.keys(commonMap).length;
        const hwCount = Object.keys(hwajakMap).length;
        const emCount = Object.keys(eonmaeMap).length;
        if (statusEl) {
          if (foundCount >= 30) {
            statusEl.textContent = '';
          } else if (answerPdfUrl) {
            statusEl.innerHTML = `<a href="${escapeHtml(answerPdfUrl)}" target="_blank" rel="noopener" class="text-emerald-700 underline">정답 PDF 직접 열기</a>`;
          } else {
            statusEl.innerHTML = `<a href="${escapeHtml(ebsiUrl || 'https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D300')}" target="_blank" rel="noopener" class="text-emerald-700 underline">EBSi 정답표 확인하기</a>`;
          }
        }
      }

