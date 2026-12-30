      // v296: 모집요강 탭(사용자 요청 2026-12-30 "기출 아래에 모집요강 탭 … 년도는 안 정해도 돼, 그냥 대학만 선택하면 돼")
      // 대학을 고르면 서버가 가장 최근 수시 모집요강 PDF를 찾아 주고, 기출과 같은 보기 화면으로 띄움(쪽이 많아 15쪽씩 나눠 그림).
      (function setupGuideTab() {
        const sel = document.getElementById('guideUnivSelect');
        const area = document.getElementById('guideResultArea');
        if (!sel || !area || typeof EXAM_UNIV_DATA === 'undefined') return;
        const opt = u => `<option value="${u.id}">${escapeHtml(u.name)}</option>`;
        sel.innerHTML = '<option value="">대학을 골라 주세요</option>'
          + `<optgroup label="주요 13개 대학">${EXAM_UNIV_DATA.filter(u => u.group !== 'more').map(opt).join('')}</optgroup>`
          + `<optgroup label="더 많은 대학">${EXAM_UNIV_DATA.filter(u => u.group === 'more').map(opt).join('')}</optgroup>`;
        let run = 0;
        async function showGuide() {
          const id = sel.value;
          const u = EXAM_UNIV_DATA.find(x => x.id === id);
          if (!u) { area.innerHTML = ''; return; }
          const my = ++run;
          area.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm font-semibold text-slate-500">${escapeHtml(u.name)} 모집요강을 찾는 중...</div>`;
          let r = null;
          try { r = await fetch(`/api/admission-guide-find?univ=${encodeURIComponent(id)}`).then(x => x.ok ? x.json() : null); } catch (e) {}
          if (my !== run) return;
          if (!r || !r.ok || !r.url) {
            area.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">${escapeHtml(u.name)} 모집요강 파일을 지금 찾지 못했어요. 잠시 뒤 다시 골라 주세요.</div>`;
            return;
          }
          const title = `${r.year}학년도 ${u.name} 수시 모집요강`;
          const note = Number(r.year) >= 2027 ? '2028학년도 모집요강은 2027년 5월쯤 나와요. 나오면 바꿔 둘게요.' : '가장 최근에 찾은 모집요강이에요.';
          const vid = 'guidev_' + Math.random().toString(36).slice(2, 9);
          area.innerHTML = `
            <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <h3 class="text-sm sm:text-base font-bold text-slate-900">${escapeHtml(title)}</h3>
                  <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(note)}</p>
                </div>
                <button type="button" class="guide-open-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition" data-url="${escapeHtml(r.url)}" data-doc="${escapeHtml(title)}">PDF 열기 · 받기</button>
              </div>
              <div id="${vid}" class="pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pdf-proxy?url=${encodeURIComponent(r.url)}&name=${encodeURIComponent(title)}" data-chunk="15">
                <div class="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span class="pdfjs-status font-semibold text-slate-600">PDF 불러오는 중... (모집요강은 파일이 커서 처음엔 조금 걸려요)</span>
                </div>
                <div class="pdfjs-pages p-3 space-y-3 max-h-[640px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
              </div>
            </div>`;
          safeIcons();
          mountPdfJsViewers();
        }
        sel.addEventListener('change', showGuide);
        area.addEventListener('click', (e) => {
          const b = e.target.closest('.guide-open-btn');
          if (b) handlePdfLinkClick(e, b.dataset.url, b.dataset.doc);
        });
      })();
