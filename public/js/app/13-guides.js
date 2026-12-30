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
        // v302: 모집요강 보기(사용자 요청 2026-12-30 "몇 페이지로 이동은 넣어 주고, 페이지별로 나누지 않되 빠르게").
        // 처음부터 끝까지 이어진 한 줄로 보여 주되, 화면 가까이 온 쪽만 그때 그림(파일도 필요한 부분만 받음). 멀어진 쪽 그림은 비워 폰 메모리를 아낌.
        const GV_MAX_PX = 9000000;
        function openGuideViewer(box) {
          if (!box) return;
          const statusEl = box.querySelector('.gv-status');
          const pagesEl = box.querySelector('.gv-pages');
          const jumpForm = box.querySelector('.gv-jump');
          const jumpIn = box.querySelector('.gv-jump-in');
          const totalEl = box.querySelector('.gv-total');
          const proxyUrl = box.dataset.proxyUrl;
          (async () => {
            for (let w = 0; w < 40 && !window.pdfjsLib; w++) await new Promise(r => setTimeout(r, 200));
            if (!window.pdfjsLib) { statusEl.textContent = 'PDF 보기 도구를 못 불러왔어요. 위 [PDF 열기 · 받기]를 눌러 주세요.'; return; }
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            let pdf = null, lastErr = null;
            for (let attempt = 0; attempt < 2 && !pdf; attempt++) {
              try {
                const task = window.pdfjsLib.getDocument({ url: attempt ? proxyUrl + '&retry=1' : proxyUrl, disableRange: attempt > 0, disableStream: attempt === 0, disableAutoFetch: true, rangeChunkSize: 524288, cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/', cMapPacked: true });
                task.onProgress = (pr) => { if (pr && pr.total > 0 && !pdf) statusEl.textContent = `PDF 받는 중 ${Math.min(99, Math.round(pr.loaded / pr.total * 100))}%`; };
                pdf = await task.promise;
              } catch (e) { lastErr = e; }
            }
            if (!document.body.contains(box)) return;
            if (!pdf) {
              statusEl.textContent = '미리보기를 불러오지 못했어요. 대학을 다시 고르거나 위 [PDF 열기 · 받기]를 눌러 주세요.';
              if (typeof recordDebugLog === 'function') recordDebugLog('ERROR', '모집요강 미리보기', lastErr && lastErr.message ? lastErr.message : String(lastErr));
              return;
            }
            const N = pdf.numPages;
            const first = await pdf.getPage(1);
            const vp1 = first.getViewport({ scale: 1 });
            const ratio = vp1.height / vp1.width;
            const width = () => Math.max(260, Math.floor((pagesEl.clientWidth || 600) - 24));
            const slots = [];
            for (let i = 1; i <= N; i++) {
              const d = document.createElement('div');
              d.className = 'gv-page relative bg-white shadow-sm rounded border border-slate-200 mx-auto mb-3 overflow-hidden';
              d.style.width = width() + 'px';
              d.style.height = Math.round(width() * ratio) + 'px';
              d.dataset.n = String(i);
              d.innerHTML = `<span class="absolute inset-0 flex items-center justify-center text-[11px] text-slate-300 font-semibold">${i}쪽</span>`;
              pagesEl.appendChild(d);
              slots.push(d);
            }
            totalEl.textContent = `/ ${N}쪽`;
            jumpIn.max = String(N);
            jumpForm.classList.remove('hidden');
            statusEl.textContent = `총 ${N}쪽 · 넘기면 그 쪽을 바로 그려요`;
            const dpr = Math.max(1, window.devicePixelRatio || 1);
            const near = new Set();
            const queue = [];
            let busy = false;
            async function draw(slot) {
              const n = Number(slot.dataset.n);
              const page = await pdf.getPage(n);
              const base = page.getViewport({ scale: 1 });
              const cssW = parseFloat(slot.style.width) || width();
              // 그림으로 바꾸는 단계 없이 바로 화면 캔버스에 그림(빠름). 글자가 또렷하게 화면 화소의 2배로
              let sc = (cssW / base.width) * dpr * 2;
              const area = base.width * base.height * sc * sc;
              if (area > GV_MAX_PX) sc *= Math.sqrt(GV_MAX_PX / area);
              const vp = page.getViewport({ scale: sc });
              const cv = document.createElement('canvas');
              cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
              cv.className = 'block w-full h-full';
              cv.style.filter = 'contrast(1.18)';
              const ctx = cv.getContext('2d');
              ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
              await page.render({ canvasContext: ctx, viewport: vp }).promise;
              if (!near.has(slot)) { cv.width = cv.height = 0; return; } // 그리는 사이 멀어짐
              slot.querySelectorAll('canvas').forEach(x => { x.width = x.height = 0; x.remove(); });
              slot.appendChild(cv);
              slot.dataset.drawn = '1';
              const h = Math.round(cssW * (base.height / base.width));
              if (Math.abs(h - parseFloat(slot.style.height)) > 2) slot.style.height = h + 'px';
            }
            async function pump() {
              if (busy) return;
              busy = true;
              try {
                while (queue.length) {
                  // 지금 화면 한가운데에 가까운 쪽부터
                  const mid = pagesEl.scrollTop + pagesEl.clientHeight / 2;
                  queue.sort((a, b) => Math.abs(a.offsetTop - mid) - Math.abs(b.offsetTop - mid));
                  const slot = queue.shift();
                  if (!near.has(slot) || slot.dataset.drawn === '1') continue;
                  try { await draw(slot); } catch (e) {}
                  if (!document.body.contains(box)) return;
                }
              } finally { busy = false; }
            }
            const io = new IntersectionObserver((ents) => {
              ents.forEach((en) => {
                const slot = en.target;
                if (en.isIntersecting) {
                  near.add(slot);
                  if (slot.dataset.drawn !== '1' && !queue.includes(slot)) queue.push(slot);
                } else {
                  near.delete(slot);
                  if (slot.dataset.drawn === '1') {
                    slot.querySelectorAll('canvas').forEach(x => { x.width = x.height = 0; x.remove(); });
                    slot.dataset.drawn = '';
                  }
                }
              });
              pump();
            }, { root: pagesEl, rootMargin: '120% 0px' });
            slots.forEach(s => io.observe(s));
            let curShown = 0;
            pagesEl.addEventListener('scroll', () => {
              const mid = pagesEl.scrollTop + 40;
              let cur = 1;
              for (const s of slots) { if (s.offsetTop <= mid) cur = Number(s.dataset.n); else break; }
              if (cur !== curShown) { curShown = cur; statusEl.textContent = `${cur}쪽 / 총 ${N}쪽`; }
            }, { passive: true });
            jumpForm.addEventListener('submit', (e) => {
              e.preventDefault();
              const n = Math.max(1, Math.min(N, Math.round(Number(jumpIn.value) || 1)));
              jumpIn.value = String(n);
              pagesEl.scrollTop = slots[n - 1].offsetTop - 12;
              jumpIn.blur();
            });
          })();
        }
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
              <div id="${vid}" class="guide-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pdf-proxy?url=${encodeURIComponent(d.url)}&name=${encodeURIComponent(title)}">
                <div class="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                  <span class="gv-status font-semibold text-slate-600 basis-full sm:basis-auto sm:flex-1 min-w-0">PDF 불러오는 중...</span>
                  <form class="gv-jump hidden flex items-center gap-1.5 ml-auto">
                    <input type="number" inputmode="numeric" min="1" class="gv-jump-in w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs" aria-label="이동할 쪽" />
                    <span class="gv-total text-slate-500"></span>
                    <button type="submit" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold">쪽으로 이동</button>
                  </form>
                </div>
                <div class="gv-pages relative p-3 max-h-[70vh] overflow-y-auto custom-scrollbar"></div>
              </div>
            </div>`;
            safeIcons();
            openGuideViewer(document.getElementById(vid));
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
