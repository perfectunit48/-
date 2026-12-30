      // v296: 모집요강 탭(사용자 요청 2026-12-30 "기출 아래에 모집요강 탭 … 년도는 안 정해도 돼, 그냥 대학만 선택하면 돼")
      // 대학을 고르면 서버가 가장 최근 수시 모집요강 PDF를 찾아 주고, 기출과 같은 보기 화면으로 띄움(쪽이 많아 15쪽씩 나눠 그림).
      function setupGuideTab() {
        const sel = document.getElementById('guideUnivSelect');
        const area = document.getElementById('guideResultArea');
        if (!sel || !area) return;
        // 대학 목록은 논술 기출 탭의 목록을 그대로 씀(그 목록이 채워진 뒤에 복사)
        const fillUnivs = () => {
          const src = document.getElementById('examUnivSelect');
          if (!src || !src.options.length || sel.options.length > 1) return;
          sel.innerHTML = '<option value="">대학을 골라 주세요</option>' + src.innerHTML;
          sel.value = '';
        };
        fillUnivs();
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-tab="guides"]')) setTimeout(fillUnivs, 0); });
        let run = 0;
        async function showGuide() {
          const id = sel.value;
          const o = sel.options[sel.selectedIndex];
          const u = id && o ? { id, name: o.textContent.trim() } : null;
          if (!u) { area.innerHTML = ''; return; }
          const my = ++run;
          area.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm font-semibold text-slate-500">${escapeHtml(u.name)} 모집요강을 찾는 중...</div>`;
          let r = null;
          try { r = await fetch(`/api/admission-guide-find?univ=${encodeURIComponent(id)}`).then(x => x.ok ? x.json() : null); } catch (e) {}
          if (my !== run) return;
          const docs = (r && Array.isArray(r.docs)) ? r.docs : [];
          if (!docs.length) {
            area.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">${escapeHtml(u.name)} 모집요강 파일을 지금 찾지 못했어요. 잠시 뒤 다시 골라 주세요.</div>`;
            return;
          }
          // 사용자 요청 2026-12-30 "최대한 28학년도로": 2028 모집요강(나오면) → 2028 시행계획 → 2027 모집요강. 맨 앞 문서를 먼저 보여 줌
          const docTitle = d => `${d.year}학년도 ${u.name} ${d.kind === 'plan' ? '입학전형 시행계획' : '수시 모집요강'}`;
          const docNote = d => d.kind === 'plan'
            ? '2028학년도 모집요강은 2027년 5월쯤 나와요. 그전까지는 대학이 2026년 4월에 발표한 2028학년도 시행계획(전형·인원·일정 계획)이 가장 최신이에요.'
            : (d.year >= 2028 ? '2028학년도 수시 모집요강이에요.' : '지난해(2027학년도) 수시 모집요강이에요. 논술 방식·시험 안내를 자세히 볼 수 있어요.');
          const draw = (k) => {
            const d = docs[k];
            const title = docTitle(d);
            const vid = 'guidev_' + Math.random().toString(36).slice(2, 9);
            const switcher = docs.length > 1 ? `<div class="flex flex-wrap gap-1.5">${docs.map((x, i) => `<button type="button" data-guide-doc="${i}" class="px-3 py-1.5 rounded-xl border text-xs font-semibold ${i === k ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}">${x.year}학년도 ${x.kind === 'plan' ? '시행계획' : '모집요강'}</button>`).join('')}</div>` : '';
            area.innerHTML = `
            <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-3">
              ${switcher}
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="min-w-0">
                  <h3 class="text-sm sm:text-base font-bold text-slate-900">${escapeHtml(title)}</h3>
                  <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(docNote(d))}</p>
                </div>
                <button type="button" class="guide-open-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition" data-url="${escapeHtml(d.url)}" data-doc="${escapeHtml(title)}">PDF 열기 · 받기</button>
              </div>
              <div id="${vid}" class="pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pdf-proxy?url=${encodeURIComponent(d.url)}&name=${encodeURIComponent(title)}" data-chunk="15" data-range-ok="1">
                <div class="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span class="pdfjs-status font-semibold text-slate-600">PDF 불러오는 중... (파일이 커서 처음엔 조금 걸려요)</span>
                </div>
                <div class="pdfjs-pages p-3 space-y-3 max-h-[640px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
              </div>
            </div>`;
            safeIcons();
            if (window.smMountPdfViewers) window.smMountPdfViewers();
          };
          area._guideDraw = draw;
          draw(0);
        }
        sel.addEventListener('change', showGuide);
        area.addEventListener('click', (e) => {
          const sw = e.target.closest('[data-guide-doc]');
          if (sw && typeof area._guideDraw === 'function') { area._guideDraw(Number(sw.dataset.guideDoc)); return; }
          const b = e.target.closest('.guide-open-btn');
          if (b && window.smOpenPdfLink) window.smOpenPdfLink(e, b.dataset.url, b.dataset.doc);
        });
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupGuideTab); else setupGuideTab();
