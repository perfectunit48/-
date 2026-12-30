      // v298: 모집요강 탭(13-guides.js, 이 묶음 밖)에서 쓰도록 PDF 보기·열기 함수를 밖으로 내보냄
      window.smMountPdfViewers = function () { return mountPdfJsViewers(); };
      window.smOpenPdfLink = function (e, u, d) { return handlePdfLinkClick(e, u, d); };
      function handlePdfLinkClick(e, targetUrl, docName) {
        if (!targetUrl || targetUrl === '#') return;
        e.preventDefault();
        const opened = window.open(targetUrl, '_blank', 'noopener,noreferrer');
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            safeCopyText(targetUrl);
          }
        } catch (err) {}
        if (opened) {
          showToast(`${docName} PDF 페이지를 새 창으로 열었습니다.`, 'success');
        } else {
          showToast(`새 창이 차단되어 ${docName} 주소를 복사했습니다. 새 탭에 붙여넣기 해주세요!`, 'info');
        }
      }

      function renderExamPdfSection(containerId, linkId, labelId, url, isDirectPdf, fallbackSearchUrl, docName) {
        const container = document.getElementById(containerId);
        const link = document.getElementById(linkId);
        const label = document.getElementById(labelId);
        const targetUrl = url || fallbackSearchUrl;

        link.href = targetUrl;
        link.removeAttribute('download');
        link.onclick = (e) => handlePdfLinkClick(e, targetUrl, docName);

        if (url && isDirectPdf) {
          label.textContent = `${docName} PDF 새 창 열기 · 받기`;
          const viewerUrl = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`;
          container.innerHTML = `
            <div class="w-full space-y-2">
              <iframe src="${viewerUrl}" class="w-full h-[540px] border-0 rounded-lg" title="${docName} PDF 뷰어"></iframe>
              <div class="px-3 pb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>미리보기가 안 보일 경우 상단 버튼을 누르거나 주소를 복사해 새 탭에서 여세요.</span>
                <button type="button" class="copy-pdf-url-btn px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold" data-url="${escapeHtml(targetUrl)}">PDF 주소 복사</button>
              </div>
            </div>`;
        } else if (url) {
          label.textContent = `${docName} PDF 받기`;
          container.innerHTML = `<div class="space-y-2.5 py-2"><p class="text-slate-600 font-medium">아래 버튼을 누르면 해당 회차의 <strong>${docName} PDF</strong>를 바로 내려받으실 수 있습니다.</p><div class="flex flex-wrap items-center justify-center gap-2"><button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition" data-url="${escapeHtml(targetUrl)}" data-doc="${escapeHtml(docName)}">${docName} PDF 열기 · 다운로드</button><button type="button" class="copy-pdf-url-btn px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold" data-url="${escapeHtml(targetUrl)}">주소 복사</button></div></div>`;
        } else {
          label.textContent = `${docName} PDF 찾기`;
          container.innerHTML = `<div class="space-y-2.5 py-2"><p class="text-slate-600 font-medium">아래 버튼을 누르면 해당 대학·연도의 <strong>${docName} PDF</strong> 다운로드 페이지로 바로 이동합니다.</p><div class="flex flex-wrap items-center justify-center gap-2"><button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition" data-url="${escapeHtml(targetUrl)}" data-doc="${escapeHtml(docName)}">${docName} PDF 바로 찾기</button><button type="button" class="copy-pdf-url-btn px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold" data-url="${escapeHtml(targetUrl)}">주소 복사</button></div></div>`;
        }
      }

      function populateExamSelectors() {
        const univSel = document.getElementById('examUnivSelect');
        if (!univSel) return;
        const opt = u => `<option value="${u.id}">${u.name}</option>`;
        univSel.innerHTML = `<optgroup label="주요 13개 대학">${EXAM_UNIV_DATA.filter(u => u.group !== 'more').map(opt).join('')}</optgroup><optgroup label="더 많은 대학">${EXAM_UNIV_DATA.filter(u => u.group === 'more').map(opt).join('')}</optgroup>`;
      }


      async function mountPdfJsViewers() {
        const viewers = document.querySelectorAll('.pdfjs-inline-viewer');
        if (!viewers.length) return;
        // PDF 그리는 도구가 아직 받아지는 중이면(느린 폰) 최대 8초 기다림
        for (let w = 0; w < 40 && !window.pdfjsLib; w++) await new Promise(r => setTimeout(r, 200));
        if (!window.pdfjsLib) {
          viewers.forEach(v => {
            const st = v.querySelector('.pdfjs-status');
            if (st) st.textContent = 'PDF 뷰어 로딩 실패 — 상단 [PDF 열기 · 받기] 버튼을 이용해 주세요.';
          });
          return;
        }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

        for (const box of viewers) {
          if (box.dataset.lazy === '1' && box.classList.contains('hidden')) continue;
          if (box.dataset.mounted === '1') continue;
          box.dataset.mounted = '1';
          const proxyUrl = box.dataset.proxyUrl;
          const statusEl = box.querySelector('.pdfjs-status');
          const pagesEl = box.querySelector('.pdfjs-pages');
          // 무조건 뜨게(사용자 요청 2026-12-15 "기출들이 잘 안 뜨는데? 제대로 무조건 뜨게"): 실패하면 잠깐 쉬고 두 번 더 받아 봄.
          // 서버는 같은 PDF를 여러 곳에서 동시에 받아 가장 빨리 온 것을 주고, 한 번 받은 것은 기억해 둠.
          let lastErr = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            if (box.dataset.proxyUrl !== proxyUrl) break; // 이미 다른 주소로 전환된 뷰어
            if (attempt) {
              statusEl.textContent = `PDF를 다시 받아 오는 중 (${attempt + 1}/3)...`;
              await new Promise(r => setTimeout(r, 800 * attempt));
            }
            const url = attempt ? proxyUrl + (proxyUrl.includes('?') ? '&' : '?') + 'retry=' + attempt : proxyUrl;
            try {
              const rangeOk = box.dataset.rangeOk === '1'; // v299: 모집요강은 필요한 부분만 받아 첫 쪽부터 빨리
              const loadingTask = window.pdfjsLib.getDocument({ url, disableRange: !rangeOk, disableAutoFetch: true, rangeChunkSize: 524288, disableStream: rangeOk, cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/', cMapPacked: true }); // 한글 글자 읽기(문제 쪽 찾기)에 필요
              box._pdfTask = loadingTask; // 대체 주소로 바꿀 때 이전 다운로드를 끊어 같은 PDF를 두 번 받지 않게 (Render 대역폭)
              // 받는 도중 멈추면(8초 동안 한 바이트도 안 오면) 끊고 다시 받음. 느리게라도 오고 있으면 끊지 않음.
              let lastTick = Date.now();
              loadingTask.onProgress = (pr) => {
                lastTick = Date.now();
                if (pr && pr.total > 0 && /불러오는 중|다시 받아|받는 중/.test(statusEl.textContent)) statusEl.textContent = `PDF 받는 중 ${Math.min(99, Math.round(pr.loaded / pr.total * 100))}%`;
              };
              const stallTimer = setInterval(() => {
                if (Date.now() - lastTick > 8000) { clearInterval(stallTimer); try { loadingTask.destroy(); } catch (de) {} }
              }, 1000);
              let pdf;
              try { pdf = await loadingTask.promise; } finally { clearInterval(stallTimer); }
              if (box.dataset.proxyUrl !== proxyUrl) break;
              box._pdf = pdf;
              lastErr = null;
              pdfViewerAddZoom(box);
              await pdfViewerRenderAll(box, proxyUrl);
              break;
            } catch (err) {
              lastErr = err;
              if (box.dataset.proxyUrl !== proxyUrl) break; // 대체 주소로 전환하며 일부러 끊은 다운로드
            }
          }
          if (lastErr && box.dataset.proxyUrl === proxyUrl) {
            box.dataset.mounted = '';
            statusEl.innerHTML = '미리보기를 불러오지 못했습니다. <button type="button" class="pdfjs-retry underline font-bold text-indigo-700">다시 불러오기</button> 또는 상단 [PDF 열기] 버튼을 눌러 주세요.';
            const rb = statusEl.querySelector('.pdfjs-retry');
            if (rb) rb.addEventListener('click', () => { statusEl.textContent = 'PDF 불러오는 중...'; mountPdfJsViewers(); });
            recordDebugLog('ERROR', 'PDF 미리보기', lastErr && lastErr.message ? lastErr.message : String(lastErr));
          }
        }
      }

      // PDF 미리보기를 선명하게(사용자 요청 2026-12-13 "국어 기출 pdf가 너무 해상도가 안좋아"):
      // 화면 화소와 1:1로(핀치 확대하면 그 배율로 다시) 그리고(아이폰 캔버스 한도 안에서), 확대하면 그 크기로 다시 그림. 그린 그림은 PNG로 바꿔 캔버스 메모리를 비움.
      const PDF_ZOOMS = [1, 1.5, 2, 3];
      function pdfViewerAddZoom(box) {
        if (box.querySelector('.pdfjs-zoom')) return;
        const bar = box.querySelector('.pdfjs-status') && box.querySelector('.pdfjs-status').parentElement;
        if (!bar) return;
        // 폰에서 쪽수 글자가 버튼 옆에 눌려 여러 줄로 깨지지 않게: 글자는 한 줄 전체, 버튼은 그 아래 줄(사용자 요청 12-28 "줄맞춤 문제", v260)
        bar.classList.add('gap-2', 'flex', 'flex-wrap', 'items-center');
        const stEl = box.querySelector('.pdfjs-status');
        if (stEl) stEl.classList.add('basis-full', 'sm:basis-auto', 'sm:flex-1', 'min-w-0');
        const z = document.createElement('div');
        z.className = 'pdfjs-zoom flex items-center gap-1 shrink-0 ml-auto';
        z.innerHTML = '<button type="button" data-z="-1" class="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold" aria-label="작게">−</button>'
          + '<span class="pdfjs-zoom-t w-11 text-center font-semibold text-slate-600">100%</span>'
          + '<button type="button" data-z="1" class="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold" aria-label="크게">+</button>';
        bar.appendChild(z);
        z.addEventListener('click', (e) => {
          const b = e.target.closest('[data-z]');
          if (!b || !box._pdf) return;
          const cur = PDF_ZOOMS.indexOf(Number(box.dataset.zoom || 1));
          const next = Math.min(PDF_ZOOMS.length - 1, Math.max(0, (cur < 0 ? 0 : cur) + Number(b.dataset.z)));
          if (PDF_ZOOMS[next] === Number(box.dataset.zoom || 1)) return;
          box.dataset.zoom = String(PDF_ZOOMS[next]);
          pdfViewerRenderAll(box, box.dataset.proxyUrl);
        });
      }
      function pdfViewerSetChunkBar(box, total, chunk) {
        let bar = box.querySelector('.pdfjs-chunk');
        if (!bar) {
          bar = document.createElement('div');
          bar.className = 'pdfjs-chunk px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap gap-1.5';
          const head = box.querySelector('.pdfjs-status') && box.querySelector('.pdfjs-status').parentElement;
          if (head) head.insertAdjacentElement('afterend', bar); else box.prepend(bar);
          const parts = [];
          for (let st = 0; st < total; st += chunk) parts.push(`<button type="button" data-range="${st}" class="px-2.5 py-1 rounded-lg border text-[11px] font-semibold">${st + 1}~${Math.min(total, st + chunk)}쪽</button>`);
          bar.innerHTML = parts.join('');
          bar.addEventListener('click', (e) => {
            const b = e.target.closest('[data-range]');
            if (!b || b.dataset.range === (box.dataset.range || '0')) return;
            box.dataset.range = b.dataset.range;
            const pe = box.querySelector('.pdfjs-pages'); if (pe) pe.scrollTop = 0;
            pdfViewerRenderAll(box, box.dataset.proxyUrl);
          });
        }
        const cur = box.dataset.range || '0';
        bar.querySelectorAll('[data-range]').forEach(b => {
          const on = b.dataset.range === cur;
          b.className = 'px-2.5 py-1 rounded-lg border text-[11px] font-semibold ' + (on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50');
        });
      }

      async function pdfViewerRenderAll(box, proxyUrl) {
        const pdf = box._pdf;
        const statusEl = box.querySelector('.pdfjs-status');
        const pagesEl = box.querySelector('.pdfjs-pages');
        if (!pdf || !pagesEl) return;
        const zoom = Number(box.dataset.zoom || 1);
        // 같은 PDF·같은 확대 단계는 딱 한 번만: 빠르게 한 번 그리고 고화질로 한 번 바꾸면 끝(그리는 중이거나 이미 끝났으면 다시 시작 안 함)
        const onlyQ = box.dataset.only === 'questions';
        const drawKey = `${proxyUrl}|${zoom}|${onlyQ ? 'q' : 'all'}|${box.dataset.sess || ''}|${box.dataset.range || ''}`;
        if (box._drawKey === drawKey) return;
        box._drawKey = drawKey;
        const runId = (box._renderRun = (box._renderRun || 0) + 1);
        // 논술 기출: 보고서에서 문제·제시문 쪽만 골라 그림(사용자 요청 2026-12-27 "선행학습영향평가 보고서 말고 문제와 제시문이 보여지게")
        let pageList = null;
        if (onlyQ) {
          pageList = await pdfFindQuestionPages(box, pdf, proxyUrl, () => box._renderRun !== runId);
          if (box._renderRun !== runId) return;
        }
        pdfViewerSetOnlyBar(box, pageList, pdf.numPages);
        pdfViewerSetSessBar(box, onlyQ);
        // 회차 버튼을 골랐으면 그 회차 쪽만(사용자 요청 2026-12-27 "어 그렇게 해줘")
        if (onlyQ && pageList && box._qsess && box.dataset.sess) {
          const ss = box._qsess.find(x => x.label === box.dataset.sess);
          if (ss) pageList = pageList.filter(n => ss.pages.includes(n));
        }
        if (!pageList || !pageList.length) pageList = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
        // v296: 쪽이 많은 파일(모집요강)은 data-chunk 쪽씩 나눠 그림(폰 메모리 넘치지 않게). 위 '1~15쪽' 버튼으로 넘김
        const chunk = Number(box.dataset.chunk || 0);
        if (chunk > 0 && pageList.length > chunk) {
          pdfViewerSetChunkBar(box, pageList.length, chunk);
          const st = Math.max(0, Math.min(pageList.length - 1, Number(box.dataset.range || 0)));
          pageList = pageList.slice(st, st + chunk);
        }
        const zt = box.querySelector('.pdfjs-zoom-t');
        if (zt) zt.textContent = `${Math.round(zoom * 100)}%`;
        // 가운데 정렬은 유지하면서 확대했을 때 왼쪽이 잘리지 않게 블록 배치 + 가로 스크롤
        pagesEl.classList.remove('flex', 'flex-col', 'items-center');
        pagesEl.style.overflowX = 'auto';
        pagesEl.style.scrollbarGutter = 'stable'; // 세로 스크롤 막대가 생겨도 폭이 줄어 그림이 다시 줄여지지(흐려지지) 않게
        const gutterFix = (window.CSS && CSS.supports && CSS.supports('scrollbar-gutter', 'stable')) || !(window.matchMedia && matchMedia('(pointer: fine)').matches) ? 0 : 17;
        const containerW = Math.max(280, Math.floor((pagesEl.clientWidth || 640) - 24 - gutterFix));
        // 두 번 그림(사용자 요청 2026-12-13 "선명도 10배 더 화소 높혀줘"):
        // 1) 먼저 화면 화소와 1:1로 빨리 그려 바로 보이게, 2) 이어서 가로세로 3.16배(화소 수 약 10배)로 다시 그려 바꿔 끼움.
        //    지금 보고 있는 쪽부터 바꿈. 핀치 확대해도 3배까지는 다시 그리지 않아도 또렷함. 아이폰 캔버스 한도 안에서만.
        const pinch = 1;
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const SHARP = Math.sqrt(10);
        const total = pageList.length;
        const keepTop = pagesEl.scrollTop / Math.max(1, pagesEl.scrollHeight);
        const canvas = document.createElement('canvas');
        const MAX_PX = 16000000; // 아이폰 캔버스 한도(1,677만 화소)보다 작게
        const cssW = Math.round(containerW * zoom);
        const drawPage = async (pNum, density, img) => {
          const page = await pdf.getPage(pNum);
          const baseVp = page.getViewport({ scale: 1 });
          let pxScale = (cssW / baseVp.width) * density;
          const area = baseVp.width * baseVp.height * pxScale * pxScale;
          if (area > MAX_PX) pxScale *= Math.sqrt(MAX_PX / area);
          const vp = page.getViewport({ scale: pxScale });
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          if (box._renderRun !== runId) return false;
          const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
          if (box._renderRun !== runId) return false;
          if (!blob && density > dpr * 1.01) return true; // 아주 큰 그림을 만들지 못하면 고화질 바꿔 끼우기만 건너뜀(빠른 그림은 그대로)
          const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
          if (density > dpr * 1.01) { // 고화질 그림: 버리지 않고 따로 들고 있다가 화면 가까이 올 때만 보여 줌(폰 메모리가 넘쳐 화면이 꺼지지 않게)
            if (img._hi && img._hi.startsWith('blob:')) URL.revokeObjectURL(img._hi);
            img._hi = url;
            img.dataset.px = String(canvas.width);
            if (!img._near) return true;
            const pre = new Image();
            pre.src = url;
            try { await pre.decode(); } catch (de) {}
            if (box._renderRun !== runId) return false;
            if (img._near && img._hi === url) img.src = url;
            return true;
          }
          if (img._hi && img._hi.startsWith('blob:')) URL.revokeObjectURL(img._hi);
          img._hi = '';
          const prev = img._url;
          if (img.src) { // 이미 보이는 그림은 새 그림을 다 풀어 둔 뒤 바꿔 끼움(깜빡임 없게)
            const pre = new Image();
            pre.src = url;
            try { await pre.decode(); } catch (de) {}
            if (box._renderRun !== runId) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); return false; }
          }
          img._url = url;
          img.src = url;
          if (prev && prev !== url && prev.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(prev), 1500);
          img.dataset.px = String(canvas.width);
          return true;
        };
        // 화면 가까이(위아래로 한 화면 반) 있는 쪽만 고화질 그림을 보여 주고, 멀어지면 빠른 그림으로 돌려놓음.
        // 다시 그리는 게 아니라 이미 만든 그림을 바꿔 끼우기만 함(그림 그리기는 처음 한 번, 고화질 한 번뿐).
        if (box._nearObs) box._nearObs.disconnect();
        box._nearObs = ('IntersectionObserver' in window) ? new IntersectionObserver((ents) => {
          ents.forEach((en) => {
            const im = en.target;
            im._near = en.isIntersecting;
            if (im._near && im._hi && im.src !== im._hi) {
              const want = im._hi;
              const pre = new Image();
              pre.src = want;
              (pre.decode ? pre.decode() : Promise.resolve()).catch(() => {}).then(() => { if (im._near && im._hi === want) im.src = want; });
            } else if (!im._near && im._url && im.src !== im._url) {
              im.src = im._url;
            }
          });
        }, { root: pagesEl, rootMargin: '150% 0px' }) : null;
        const old = Array.from(pagesEl.querySelectorAll('img.pdfjs-page'));
        const imgs = [];
        for (let k = 1; k <= total; k++) {
          const pNum = pageList[k - 1];
          if (box._renderRun !== runId || box.dataset.proxyUrl !== proxyUrl) return; // 그사이 확대 단계를 바꾸거나 다른 PDF로 바뀜
          statusEl.textContent = `그리는 중 (${k}/${total})...`;
          const img = old[k - 1] || document.createElement('img');
          img.alt = `${pNum}쪽`;
          img.className = 'pdfjs-page block bg-white shadow-sm rounded border border-slate-200';
          img.style.width = `${cssW}px`;
          img.style.maxWidth = 'none';
          img.style.filter = 'contrast(1.18)'; // 글자 가장자리의 회색을 짙게 해 또렷하게
          img.style.height = 'auto';
          img.style.margin = '0 auto 12px';
          if (!(await drawPage(pNum, dpr * pinch, img))) return;
          if (!img.parentNode) pagesEl.appendChild(img);
          if (box._nearObs) box._nearObs.observe(img); else img._near = true;
          imgs.push(img);
          if (k === 1) statusEl.textContent = `그리는 중 (1/${total})...`;
          if (k === 1 && old.length) pagesEl.scrollTop = keepTop * pagesEl.scrollHeight;
        }
        old.slice(total).forEach(x => { if (x._url && x._url.startsWith('blob:')) URL.revokeObjectURL(x._url); if (x._hi && x._hi.startsWith('blob:')) URL.revokeObjectURL(x._hi); x.remove(); });
        if (typeof box._onPdf === 'function') { const cb = box._onPdf; box._onPdf = null; setTimeout(() => cb(pdf), 0); } // 글자 읽기는 같은 PDF로(두 번 받지 않음)
        // 2) 고해상도로 바꿔 끼우기: 지금 화면에 보이는 쪽부터
        let first = 0;
        imgs.forEach((im, i) => { if (im.offsetTop <= pagesEl.scrollTop + 40) first = i; });
        const order = imgs.map((_, i) => i).sort((x, y) => Math.abs(x - first) - Math.abs(y - first) || x - y);
        let n = 0;
        for (const i of order) {
          if (box._renderRun !== runId || box.dataset.proxyUrl !== proxyUrl) return;
          statusEl.textContent = `더 선명하게 바꾸는 중 (${++n}/${total})...`;
          if (!(await drawPage(pageList[i], dpr * SHARP * pinch, imgs[i]))) return;
        }
        canvas.width = canvas.height = 0; // 캔버스 메모리 비움
        statusEl.textContent = (onlyQ && total < pdf.numPages) ? `문제·제시문 ${total}쪽 · 고해상도로 표시됨` : `총 ${total}페이지 · 고해상도로 표시됨`;
        if (box._qdebug) { const d = document.createElement('span'); d.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap'; d.textContent = ' 점검 ' + box._qdebug; statusEl.appendChild(d); } // 점검용 글은 화면에 안 보이게
      }

      // 보고서 안의 문항카드에서 '문항 및 제시문' 부분이 있는 쪽만 찾음. 자연계열(과학·수학만)·면접 문항은 뺌.
      // 글자가 없는(스캔) PDF이거나 찾은 쪽이 없으면 빈 목록 → 전체를 보여 줌. 찾은 결과는 이 기기에 기억(다시 찾지 않게).
      async function pdfFindQuestionPages(box, pdf, proxyUrl, cancelled) {
        // 글자가 없는(스캔한) 보고서는 직접 보고 고른 쪽 번호를 씀
        const FIXED_QPAGES = {
          '홍익대학교(서울)_2025학년도_선행학습영향평가.pdf': [56, 57, 58, 67, 68, 69],
          '2026학년도 경희대학교 논술고사 기출문제집': [6, 7, 8, 9, 16, 17, 18, 19], // 인문·체육계, 사회계 문제지(표지 빼고)
        };
        let decUrl = proxyUrl;
        try { decUrl = decodeURIComponent(proxyUrl); decUrl = decodeURIComponent(decUrl); } catch (e) {}
        const FIXED_QSESS = {
          '2026학년도 경희대학교 논술고사 기출문제집': [{ label: '인문·체육계', pages: [6, 7, 8, 9] }, { label: '사회계', pages: [16, 17, 18, 19] }],
        };
        box._qsess = null;
        for (const k in FIXED_QPAGES) if (decUrl.includes(k)) { box._qsess = FIXED_QSESS[k] || null; return FIXED_QPAGES[k].filter(n => n <= pdf.numPages); }
        const ck = 'sm_qpages_v18::' + proxyUrl.replace(/[?&]retry=\d+/, '');
        if (box._qmemo && box._qmemo.k === ck && box._qmemo.n === pdf.numPages) { box._qsess = box._qmemo.s; return box._qmemo.p; } // 회차 버튼을 바꿀 때 다시 찾지 않게
        const dbg = /[?&]qdebug=[12]/.test(location.search), dbg2 = /[?&]qdebug=2/.test(location.search);
        if (!dbg) { try { const c = JSON.parse(localStorage.getItem(ck) || 'null'); if (c && c.n === pdf.numPages && Array.isArray(c.p)) { box._qsess = Array.isArray(c.s) ? c.s : null; return c.p; } } catch (e) {} }
        const statusEl = box.querySelector('.pdfjs-status');
        // 글자 사이 띄어쓰기가 제각각이라 공백을 모두 지우고 비교
        const START = /문항및제시문|문항및자료|문제및제시문|제시문및문항|논술문제지/;
        const END = /출제의도|출제근거|문항해설|채점기준|예시답안|평가기준|모범답안|답안사례|우수답안|채점요소/;
        const PAPER = /\d+쪽중\d+쪽|수험번호/; // 실제 시험지에만 있는 머리말
        const QWORD = /하시오|하라\.|논술하시오|서술하시오|설명하시오|\(\d+점\)|\[\d+점\]|\d+점\)|【문제\d|\[문제\d|논제\d|문제\d/;
        const PASS = /\[[가-하]\]|\([가-하]\)|<[가-하]>|〈[가-하]〉|［[가-하]］|제시문|지문[A-Z가-하]|\[지문|<지문|〈지문|\[자료|<자료|〈자료/;
        const SCI = /물리학|화학|생명과학|지구과학|미적분|기하|확률과통계|수학Ⅰ|수학Ⅱ/;
        const HUM = /국어|문학|독서|화법|언어와매체|사회|윤리|도덕|역사|정치|경제|지리|철학|인문/;
        const NAT = /자연계열|자연계[1-4]교시|의과대학|의학계열|의예|의학부|자연\(|수리논술/;
        // 수학·과학 낱말이 많은 쪽(수리형 문항카드는 계열 칸이 글자로 안 잡히는 일이 많아 내용으로 판단)
        const MATHG = /함수|좌표|곡선|접선|미분|적분|수열|극한|방정식|부등식|넓이|부피|벡터|행렬|이차|삼각형|직선|원의|점P|점Q|f\(x\)|log|sin|cos|lim|∫|√|질량|이온|반응식|효소|유전자|에너지|중력|타원|포물선|평균변화율|자연수|확률|기댓값|분산|표준편차|≤|≥/g;
        // 카드 안에서 뺄 수리 쪽: 수식 낱말만 셈(제시문 속 '에너지·넓이' 같은 말로 인문 제시문 쪽이 빠지지 않게, 경희 2023)
        const MATHS = /함수|좌표|곡선|접선|미분|적분|수열|극한|방정식|부등식|벡터|행렬|점P|점Q|f\(x\)|log|sin|cos|lim|∫|√|기댓값|확률변수|≤|≥|풀이과정/g;
        const mathPage = (t) => new Set(t.match(MATHS) || []).size >= 3; // 한 쪽에 수식 낱말이 3가지 이상
        // 문항카드 머리(일반정보~문항 및 제시문 앞)의 과목명으로 먼저 판단, 없으면 본문의 수학·과학 낱말 가짓수로
        const HUMH = /국어|사회|윤리|도덕|문학|독서|화법|언어형|인문/;
        const mathy = (t, hdr) => {
          if (/수리형|수리논술|수학|미적분|확률과통계|기하|물리|화학|생명과학|지구과학/.test(hdr) && !HUMH.test(hdr)) return true;
          if (HUMH.test(hdr)) return false;
          return new Set(t.match(MATHG) || []).size >= 4 && !/언어형|인문계열/.test(t);
        };
        // 시험 회차 이름(문항카드 머리·시험지 머리에서): 1교시, 2회차, 오전·오후, 인문계열Ⅰ 같은 것
        const sessLabel = (h) => {
          let m, name = '', per = '', tm = '';
          if ((m = h.match(/(인문사회|경영경제|사회과학|인문|사회|상경|경상|어문|언어)(?:계열|계)?\(?([ⅠⅡⅢⅣ]|[1-4])\)?(?![\d쪽점번회교])/))) name = m[1] + ('ⅠⅡⅢⅣ'.includes(m[2]) ? m[2] : 'ⅠⅡⅢⅣ'[Number(m[2]) - 1]);
          else if ((m = h.match(/(인문사회|경영경제|사회과학|인문|사회|상경|경상|어문)(계열|계(?!열))/))) name = m[1] + '계열';
          if ((m = h.match(/([1-4])교시/))) per = `${m[1]}교시`;
          else if ((m = h.match(/([1-4])회차/))) per = `${m[1]}회차`;
          else if ((m = h.match(/T([1-4])(?!\d)/))) per = `T${m[1]}`;
          if ((m = h.match(/([토일])요일(오전|오후)?/))) tm = `${m[1]}요일${m[2] ? ' ' + m[2] : ''}`;
          else if ((m = h.match(/(오전|오후)/))) tm = m[1];
          return [name, per, tm].filter(Boolean).join(' ');
        };
        const sessOf = {};
        const info = [];
        let anyText = false;
        for (let p = 1; p <= pdf.numPages; p++) {
          if (cancelled()) return [];
          if (statusEl && (p === 1 || p % 5 === 0)) statusEl.textContent = `문제·제시문 쪽 찾는 중 (${p}/${pdf.numPages})...`;
          let t = '';
          try { const tc = await (await pdf.getPage(p)).getTextContent(); t = tc.items.map(it => it.str).join(''); } catch (e) {}
          const tt = t.replace(/[\s\u0000]+/g, ''); // 띄어쓰기가 NUL 글자로 잡히는 보고서도 있음(홍익 2019)
          if (tt.length > 30) anyText = true;
          info.push({ p, tt, len: tt.length, start: tt.search(START), end: tt.search(END), paper: PAPER.test(tt), q: QWORD.test(tt), pass: PASS.test(tt), cardInfo: /일반정보/.test(tt) && !/일반정보중출제범위|일반정보[,·ㆍ]/.test(tt) && /전형명|문항번호|출제범위/.test(tt) }); // '일반정보 중 출제범위 항목과 일치' 같은 작성 안내 문구는 카드가 아님(건국 2022)
        }
        // 해설·채점 쪽이 하나도 없는 짧은 PDF는 시험 문제지 자체: 고르지 않고 전부 보여 줌(건국 2023 등 2쪽 문제지)
        if (anyText && pdf.numPages <= 12 && !info.some(x => x.end >= 0)) { box._qsess = null; if (dbg) box._qdebug = '문제지 전체(해설 쪽 없음)'; return []; }
        const isNatural = (tt) => (NAT.test(tt) && !/인문계|인문사회|사회계열|인문\(|상경|언어형/.test(tt)) || (SCI.test(tt) && !HUM.test(tt));
        // 1) 시험지 쪽(시험지 머리말·수험번호 등이 있고 문제나 제시문이 있는 쪽): 가장 정확하므로 먼저
        let paper = info.filter(x => x.paper && (x.q || x.pass) && x.end < 0);
        // 시험지 쪽 사이에 낀 제시문 쪽도 넣고, 자연계열 시험지 묶음은 뺌
        const groups = [];
        // 시험지 한 부가 시작하는 쪽("전체 N쪽 중 1쪽")에서 묶음을 나눔(인문·자연·면접 시험지가 붙어 있어도 따로 판단)
        const firstOfPaper = (tt) => /(^|[^\d])1쪽중1쪽|중1쪽$|전체\d+쪽중1쪽|\d+쪽중1쪽/.test(tt.slice(0, 60)) || /전체\d+쪽중1쪽/.test(tt);
        paper.forEach(x => { const g = groups[groups.length - 1]; if (g && x.p - g[g.length - 1] <= 2 && !firstOfPaper(x.tt)) g.push(x.p); else groups.push([x.p]); });
        let fromPaper = [];
        groups.forEach(g => {
          const pages = []; for (let k = g[0]; k <= g[g.length - 1]; k++) pages.push(k);
          const txt = pages.map(k => info[k - 1].tt).join('');
          if (isNatural(txt)) return;
          if (/면접|지원자의|지원자가|구술/.test(txt) && !/논술고사|논술시험/.test(txt)) return; // 면접 문제지는 뺌
          if (/모집인원|논술고사개요|전형일정/.test(txt)) return; // 보고서 앞쪽의 전형 안내(숙명 2022: '수험번호' 같은 말 때문에 시험지로 잘못 잡힘)
          if (pages.some(k => info[k - 1].end >= 0 && info[k - 1].end < 40)) return;
          // 한 시험지 안에 수리(수학) 문제 쪽이 섞여 있으면 그 쪽만 뺌: 제시문 표시는 없고 수학 낱말이 있는 쪽
          const MATH = /함수|좌표|곡선|접선|미분|적분|수열|극한|방정식|부등식|그래프|넓이|부피|확률|실수|자연수|정수|벡터|행렬|이차|삼각형|원의|점P|점Q|f\(x\)|log|sin|cos|lim|∫|√|≤|≥/;
          // 시험지 첫 쪽에 머리말이 글자로 안 잡혀도, 바로 앞에 이어지는 제시문 쪽은 넣음(최대 3쪽)
          const before = [];
          for (let k = pages[0] - 1, n = 0; k >= 1 && n < 3; k--, n++) {
            const y = info[k - 1];
            if (!y.pass || y.end >= 0 || y.cardInfo || y.len < 200 || fromPaper.includes(k)) break;
            before.unshift(k);
          }
          const kept = [...before, ...pages.filter(k => { const y = info[k - 1]; return y.pass || !MATH.test(y.tt); })];
          const gl = sessLabel(info[pages[0] - 1].tt.slice(0, 300));
          if (gl) kept.forEach(k => { sessOf[k] = sessOf[k] || gl; });
          fromPaper.push(...kept);
        });
        // 2) 문항카드의 '문항 및 제시문' 부분
        const fromCard = [];
        let inQ = false, skipCard = false, lastCard = -9, curSess = ''; const skipWhy = []; const cardSess = {}; const cardRuns = []; let curRun = null; const addedCont = []; const skipPg = new Set();
        info.forEach(x => {
          if (x.cardInfo) {
            lastCard = x.p;
            // 문항카드 표의 '유형' 칸: 표시된(■☑✔) 쪽이 면접이면 뺌. 표시가 글자로 안 잡히면 전형 이름으로 판단
            const tickE = /[■☑✔✓◼▣☒●◉]논술/.test(x.tt), tickI = /[■☑✔✓◼▣☒●◉]면접/.test(x.tt);
            const tickS = /[■☑✔✓◼▣☒●◉](선다형|선택형)/.test(x.tt);
            // 선다형(적성고사) 카드도 뺌(홍익 2020: 영어 객관식 문항이 인문계열 카드로 섞여 보이던 것)
            const interview = (tickI && !tickE) || (tickS && !tickE) || /전형명.{0,12}적성/.test(x.tt) || (/면접/.test(x.tt) && !/논술/.test(x.tt));
            const otherTrack = (/계열적합|학교추천|학업우수|활동우수|면접형|추천형|기회균형|학생부종합|특기자|재외국민/.test(x.tt) && !/논술전형|논술우수/.test(x.tt)) || (/전형/.test(x.tt) && !/논술/.test(x.tt));
            // 계열 판단은 카드 머리(과목명 표)에서만: 제시문 속 '자연(' 같은 말에 속지 않게
            let hdr0 = x.start > 30 ? x.tt.slice(0, x.start) : x.tt;
            // '문항 및 제시문'이 카드 맨 앞에 오고 계열 표가 뒤에 있는 쪽(중앙대 등): 계열 칸부터 읽음
            let kx = x.tt.indexOf('해당대학의계열');
            // 성균관 2021 자연계 카드처럼 표의 '계열(과목)' 칸이 '문항 및 제시문' 뒤에 글자로 잡히는 경우도 그 칸부터 읽음
            if (!(kx > x.start)) { const k2 = x.tt.indexOf('계열(과목)', Math.max(0, x.start)); if (k2 > x.start) kx = k2; }
            if (x.start >= 0 && kx > x.start) hdr0 = x.tt.slice(kx, kx + 200);
            const kc = hdr0.indexOf('핵심개념'); if (kc > 30) hdr0 = hdr0.slice(0, kc); // 핵심 개념 낱말(예: 자연)은 계열 판단에서 뺌
            const why = isNatural(hdr0) ? 'N' : mathy(x.tt, hdr0) ? 'M' : interview ? 'I' : otherTrack ? 'O' : '';
            skipCard = !!why;
            if (why) skipWhy.push(x.p + why);
            curSess = sessLabel(hdr0);
          }
          if (skipCard && lastCard > 0) skipPg.add(x.p); // 뺀 카드(자연계 등)에 속한 쪽: 추정 모드에서도 쓰지 않음
          // '문항 및 제시문' 제목은 문항카드 첫 쪽 바로 뒤(2쪽 안)에 있을 때만 믿음(보고서 본문에 같은 말이 나와도 무시)
          if (x.start >= 0 && x.p - lastCard <= 2) { if (!skipCard) { fromCard.push(x.p); cardSess[x.p] = curSess; cardRuns.push(curRun = [x.p]); } else curRun = null; inQ = x.end < 0 || x.end < x.start; return; }
          if (inQ) {
            // 한 문항카드에 언어·수리 문제가 같이 있으면 수리 쪽은 뺌
            // (가)(나) 같은 제시문 표시가 있는 쪽은 과학 낱말이 있어도 인문 제시문으로 봄
            const hangulMark = /\([가-하]\)|\[[가-하]\]|<[가-하]>|〈[가-하]〉|［[가-하]］|<제시문\d|〈제시문\d|\[제시문\d/.test(x.tt) && !/f\(x\)|lim|∫|미분|적분|접선/.test(x.tt);
            if (!skipCard && !(x.end >= 0 && x.end < 40) && (hangulMark || !mathPage(x.tt))) { fromCard.push(x.p); cardSess[x.p] = curSess; if (curRun) curRun.push(x.p); }
            if (x.end >= 0) inQ = false;
          }
        });
        // 2-1) 제시문이 다음 쪽으로 넘어갔는데 그 쪽 글자 순서상 '출제의도'가 앞에 잡혀 빠지는 경우(서강 2023 인문 1차 2번: [라]~[바]가 다음 쪽)
        // 문제에서 부른 제시문 기호([가]~[바])가 고른 쪽에 제시문으로 다 나오지 않으면, 빠진 기호가 있는 바로 다음 쪽을 붙임(최대 2쪽)
        {
          const LET = '가나다라마바사아자차카타파하';
          const MK = /\[([가나다라마바사아자차카타파하])\]|\(([가나다라마바사아자차카타파하])\)|<([가나다라마바사아자차카타파하])>|〈([가나다라마바사아자차카타파하])〉|［([가나다라마바사아자차카타파하])］|([가나다라마바사아자차카타파하])\(\)|【([가나다라마바사아자차카타파하])】/g; // 마지막은 글자 층에서 '(다)'가 '다()'로 잡히는 보고서(홍익 2022)
          const marks = (t) => { const r = []; let m; MK.lastIndex = 0; while ((m = MK.exec(t))) r.push(m[1] || m[2] || m[3] || m[4] || m[5] || m[6] || m[7]); return r; };
          const count = (arr) => arr.reduce((o, L) => (o[L] = (o[L] || 0) + 1, o), {});
          cardRuns.forEach(run => {
            const first = info[run[0] - 1];
            const after = marks(first.tt.slice(Math.max(0, first.start)));
            // 문제 부분: 기호가 처음 되풀이되기 전까지(되풀이가 없으면 문제가 기호를 안 부른 것으로 보고 건너뜀)
            const seen = new Set(); let qEnd = -1;
            for (let i = 0; i < after.length; i++) { if (seen.has(after[i])) { qEnd = i; break; } seen.add(after[i]); }
            const qc = qEnd >= 1 ? count(after.slice(0, qEnd)) : {};
            const maxL = qEnd >= 1 ? Math.max(...Object.keys(qc).map(L => LET.indexOf(L))) : -1;
            for (let n = 0; n < 2; n++) {
              const rm = marks(run.map(k => info[k - 1].tt).join('')), rc = count(rm);
              const nx = run[run.length - 1] + 1, y = info[nx - 1];
              if (!y || y.cardInfo || fromCard.includes(nx)) break;
              if (n > 0 && info[nx - 2].end >= 0) break; // 방금 붙인 쪽에서 이미 해설(출제의도 등)이 시작됐으면 더 붙이지 않음(홍익 2019: 출제근거 표의 (사)·(아) 때문에 한 쪽 더 붙던 것)
              const ym = marks(y.tt);
              // ① 문제에서 부른 기호가 제시문으로 다 안 나옴 ② 고른 쪽 마지막 기호의 다음 기호가 고른 쪽엔 없고 다음 쪽에만 있음(홍익 2022처럼 문제가 기호를 안 부를 때)
              const missing = [...LET.slice(0, maxL + 1)].filter(L => (rc[L] || 0) <= (qc[L] || 0));
              const hi = rm.length ? Math.max(...rm.map(L => LET.indexOf(L))) : -1;
              const nextL = hi >= 0 && hi + 1 < LET.length ? LET[hi + 1] : '';
              const need = missing.length ? missing[0] : (nextL && !rc[nextL] ? nextL : '');
              // ③ 제시문만 있고 물음(…하시오)이 고른 쪽에 없는데 다음 쪽에 있음(경희 2022: 제시문 뒤 [논제]가 다음 쪽, 글자 순서상 '출제의도'가 앞에 잡힘)
              const noInstr = (t) => t.replace(/다음제시문을읽고.{0,30}?답하시오\.?/g, '').replace(/논제에답하시오/g, '');
              const tail = !QWORD.test(noInstr(run.map(k => info[k - 1].tt).join(''))) && QWORD.test(noInstr(y.tt));
              // ④ 고른 마지막 쪽에 해설 시작이 없고, 다음 쪽 글이 '3.출제의도' 바로 뒤에 (2)·[논제] 같은 물음으로 이어짐(경희 2022 논제Ⅲ (2): 글자 순서상 제목이 먼저 잡힘)
              const lastPg = info[run[run.length - 1] - 1], ySlice = y.end >= 0 ? y.tt.slice(y.end, y.end + 600) : '';
              const tail2 = lastPg.end < 0 && y.end >= 0 && y.end < 40 && QWORD.test(ySlice) && /\(\d\)|\[논제|논제[ⅠⅡⅢⅣ]|문제\d/.test(ySlice.slice(0, 60));
              if (!tail && !tail2 && (!need || !ym.includes(need))) break;
              fromCard.push(nx); cardSess[nx] = cardSess[run[0]]; run.push(nx); addedCont.push(nx);
            }
          });
        }
        // 2-2) 한 문항카드 안에서 앞뒤 쪽은 골랐는데 가운데 한 쪽만 빠진 경우(수식이 섞인 제시문 끝 쪽 등, 건국 2022 인문사회Ⅱ) 그 쪽도 넣음
        cardRuns.forEach(run => {
          run.sort((a, b) => a - b);
          for (let i = 0; i + 1 < run.length; i++) {
            if (run[i + 1] - run[i] !== 2) continue;
            const g = run[i] + 1, y = info[g - 1];
            if (!y || y.cardInfo || fromCard.includes(g) || (y.end >= 0 && y.end < 40)) continue;
            fromCard.push(g); cardSess[g] = cardSess[run[i]]; addedCont.push(g);
          }
        });
        // 3) 위 둘 다 없으면: 문제(…하시오, 점수)와 제시문이 함께 있고 해설이 아닌 쪽 + 그 앞의 제시문 쪽
        const fromGuess = [];
        if (!fromPaper.length && !fromCard.length) {
          info.forEach(x => {
            if (!(x.q && x.pass && x.end < 0) || skipPg.has(x.p) || isNatural(x.tt.slice(0, 200))) return; // 계열 판단은 쪽 머리만(제시문 속 '의학' 같은 말에 속지 않게)
            for (let k = x.p - 1, n = 0; k >= 1 && n < 4; k--, n++) {
              const y = info[k - 1];
              if (y.end >= 0 || y.cardInfo || !y.pass || fromGuess.includes(k) || skipPg.has(k)) break;
              fromGuess.push(k);
            }
            fromGuess.push(x.p);
            // 바로 뒤에 이어지는 문제 쪽(해설 전까지, 최대 2쪽)
            for (let k = x.p + 1, n = 0; k <= info.length && n < 2; k++, n++) {
              const y = info[k - 1];
              if (y.end >= 0 || y.cardInfo || !(y.q || y.pass) || fromGuess.includes(k) || skipPg.has(k)) break;
              fromGuess.push(k);
            }
          });
        }
        // 시험지가 2쪽 이상 잡히면 시험지만(가장 적은 쪽수), 아니면 문항카드, 그것도 없으면 추정
        const pick = (fromPaper.length >= 2 || (fromPaper.length && !fromCard.length)) ? fromPaper : (fromCard.length ? fromCard : fromGuess);
        const out = Array.from(new Set(pick)).sort((a, b) => a - b);
        const res = (anyText && out.length) ? out : [];
        // 회차별 묶음: 이름이 2가지 이상일 때만(이름 없는 쪽은 바로 앞 회차에 붙임)
        const lab = pick === fromCard ? cardSess : pick === fromPaper ? sessOf : {};
        const sess = [];
        let curL = '';
        res.forEach(n => {
          if (lab[n]) curL = lab[n];
          const L = curL || (res.map(k => lab[k]).find(Boolean) || '');
          if (!L) return;
          let g = sess.find(x => x.label === L);
          if (!g) sess.push(g = { label: L, pages: [] });
          g.pages.push(n);
        });
        box._qsess = (sess.length >= 2 && sess.length <= 8) ? sess : null;
        box._qmemo = { k: ck, n: pdf.numPages, p: res, s: box._qsess };
        if (dbg) {
          box._qdebug = `회차:${(box._qsess || []).map(x => x.label + '=' + x.pages.join('.')).join(';') || '-'} 시험지:${fromPaper.join(',') || '-'} 카드:${fromCard.join(',') || '-'} 추정:${fromGuess.join(',') || '-'} 이어붙임:${addedCont.join(',') || '-'} 뺀카드:${skipWhy.join(',') || '-'} | ` +
            info.filter(x => x.paper || x.q || x.start >= 0 || x.cardInfo).map(x => `${x.p}${x.paper ? 'H' : ''}${x.q ? 'Q' : ''}${x.pass ? 'P' : ''}${x.start >= 0 ? 'S' : ''}${x.end >= 0 ? 'E' : ''}${x.cardInfo ? 'C' : ''}`).join(' ').slice(0, 400);
          if (dbg2) box._qdebug += ' || ' + info.filter(x => x.cardInfo || x.start >= 0 || out.includes(x.p)).map(x => { const i = x.tt.search(/일반정보/); const kx = x.tt.indexOf('해당대학의계열'); return `#${x.p}${x.cardInfo ? 'C' : ''}s${x.start}:` + (i >= 0 ? x.tt.slice(i, i + 110) : x.tt.slice(0, 50)) + (kx >= 0 ? ' [계열]' + x.tt.slice(kx, kx + 120) : ''); }).join(' ').slice(0, 14000);
          if (dbg2) box._qdebug += ' || 뒤쪽: ' + info.filter(x => out.includes(x.p - 1) && !out.includes(x.p)).map(x => `#${x.p} e${x.end} m${new Set(x.tt.match(MATHS) || []).size} L${x.len}:` + x.tt.slice(0, 70)).join(' ').slice(0, 4000);
        } else if (res.length || !anyText) {
          try { localStorage.setItem(ck, JSON.stringify({ n: pdf.numPages, p: res, s: box._qsess })); } catch (e) {}
        }
        return res;
      }
      // '문제·제시문만 / 전체 보기' 바꾸기 버튼
      function pdfViewerSetOnlyBar(box, pageList, numPages) {
        if (!('only' in box.dataset) && !box.dataset.onlyAble) return;
        box.dataset.onlyAble = '1';
        const bar = box.querySelector('.pdfjs-status') && box.querySelector('.pdfjs-status').parentElement;
        if (!bar) return;
        let b = bar.querySelector('.pdfjs-only-toggle');
        if (!b) {
          b = document.createElement('button');
          b.type = 'button';
          b.className = 'pdfjs-only-toggle shrink-0 px-2.5 h-7 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold';
          bar.insertBefore(b, bar.querySelector('.pdfjs-zoom'));
          b.addEventListener('click', () => {
            box.dataset.only = box.dataset.only === 'questions' ? 'all' : 'questions';
            pdfViewerRenderAll(box, box.dataset.proxyUrl);
          });
        }
        const q = box.dataset.only === 'questions';
        const found = Array.isArray(pageList) && pageList.length > 0 && pageList.length < numPages;
        b.classList.toggle('hidden', q && !found && !box._qFound);
        if (found) box._qFound = true;
        b.textContent = q ? '전체 보기(해설 포함)' : '문제·제시문만';
      }

      // 시험 회차별로 나눠 보는 버튼(사용자 요청 2026-12-27 "어 그렇게 해줘"): 문제·제시문만 볼 때, 회차가 2개 이상이면
      function pdfViewerSetSessBar(box, onlyQ) {
        let row = box.querySelector('.pdfjs-sess');
        const list = onlyQ && Array.isArray(box._qsess) && box._qsess.length >= 2 ? box._qsess : null;
        if (!list) { if (row) row.classList.add('hidden'); return; }
        if (box.dataset.sess && !list.some(x => x.label === box.dataset.sess)) box.dataset.sess = '';
        if (!row) {
          row = document.createElement('div');
          row.className = 'pdfjs-sess flex flex-wrap gap-1.5 px-3 py-2 bg-white border-b border-slate-200';
          const pagesEl = box.querySelector('.pdfjs-pages');
          box.insertBefore(row, pagesEl);
          row.addEventListener('click', (e) => {
            const b = e.target.closest('[data-sess]');
            if (!b || b.dataset.sess === (box.dataset.sess || '')) return;
            box.dataset.sess = b.dataset.sess;
            const pe = box.querySelector('.pdfjs-pages'); if (pe) pe.scrollTop = 0;
            pdfViewerRenderAll(box, box.dataset.proxyUrl);
          });
        }
        row.classList.remove('hidden');
        const cur = box.dataset.sess || '';
        const btn = (v, t) => `<button type="button" data-sess="${escapeHtml(v)}" class="px-2.5 h-7 rounded-lg border text-xs font-semibold ${v === cur ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'}">${escapeHtml(t)}</button>`;
        row.innerHTML = btn('', '모두') + list.map(x => btn(x.label, `${x.label} · ${x.pages.length}쪽`)).join('');
      }

      // 핀치 확대 때 다시 그리던 코드는 뺌(사용자 요청 2026-12-14 "한 번 그리고, 한 번 고화질로 바뀌고 끝내야지"). 고화질 그림이 3배 확대까지 또렷함.

      document.getElementById('openExamViewerBtn').addEventListener('click', () => {
        const univId = document.getElementById('examUnivSelect').value;
        const univ = EXAM_UNIV_DATA.find(u => u.id === univId) || EXAM_UNIV_DATA[0];
        const year = document.getElementById('examYearSelect').value;
        const duration = univ.tracks[0] ? univ.tracks[0].duration : '';

        document.getElementById('examResultBadge').textContent = `${year}학년도 · ${univ.name}`;
        document.getElementById('examDurationText').textContent = `논술 시간: ${duration}`;
        document.getElementById('examResultTitle').textContent = `${year}학년도 ${univ.name} 논술 기출 문제·제시문`;
        document.getElementById('examResultMeta').textContent = univ.meta;

        const noticeBox = document.getElementById('examNoticeBox');
        if (univ.note) {
          noticeBox.textContent = univ.note;
          noticeBox.classList.remove('hidden');
        } else {
          noticeBox.classList.add('hidden');
        }

        const item = PRESET_EXAM_PDFS[`${univId}_${year}`];
        const area = document.getElementById('examPdfDynamicArea');

        const canPreviewPdf = (url) => !!(url && USE_LOCAL_NODE_SERVER);

        const buildPdfCardHtml = (title, desc, url, colorTheme, lazyPreview = false, wholeFile = false) => {
          const badgeCls = colorTheme === 'emerald' ? 'border-emerald-200 bg-emerald-50/30' : colorTheme === 'amber' ? 'border-amber-200 bg-amber-50/40' : 'border-indigo-200 bg-indigo-50/30';
          const btnCls = colorTheme === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : colorTheme === 'amber' ? 'bg-amber-500 hover:bg-amber-600 text-slate-900' : 'bg-indigo-600 hover:bg-indigo-700 text-white';
          const viewerId = 'pdfv_' + Math.random().toString(36).slice(2, 9);
          const previewBtnHtml = (canPreviewPdf(url) && lazyPreview)
            ? `<button type="button" class="toggle-pdf-preview-btn px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition" data-target="${viewerId}">미리보기</button>`
            : '';
          const previewHtml = canPreviewPdf(url)
            ? `<div id="${viewerId}" class="${lazyPreview ? 'hidden ' : ''}pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pdf-proxy?url=${encodeURIComponent(url)}" ${wholeFile ? '' : 'data-only="questions"'} ${lazyPreview ? 'data-lazy="1"' : ''}>
                <div class="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span class="pdfjs-status font-semibold text-slate-600">PDF 전체 페이지 불러오는 중...</span>
                </div>
                <div class="pdfjs-pages p-3 space-y-3 max-h-[640px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
              </div>`
            : `<div class="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-400">미리보기 없음</div>`;
          return `
            <div class="rounded-2xl border ${badgeCls} p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 class="text-sm font-bold text-slate-900">${escapeHtml(title)}</h4>
                  <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(desc)}</p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  ${previewBtnHtml}
                  <button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ${btnCls} text-xs font-semibold transition" data-url="${escapeHtml(url)}" data-doc="${escapeHtml(title)}">PDF 열기 · 받기</button>
                  <button type="button" class="copy-pdf-url-btn px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold" data-url="${escapeHtml(url)}">PDF 주소 복사</button>
                </div>
              </div>
              ${previewHtml}
            </div>`;
        };

        if (item && item.type === 'none') {
          area.innerHTML = `<div class="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">고려대는 2025학년도부터 수시 논술전형을 실시하여, ${year}학년도 기출 및 모의논술 PDF가 없습니다. (2024학년도는 모의논술, 2025학년도부터는 실제 기출이 제공됩니다.)</div>`;
        } else if (item && item.type === 'none_mock') {
          area.innerHTML = `<div class="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm font-semibold text-slate-500">미리보기 없음 · 2023학년도 고려대 모의논술 PDF 파일이 등록되어 있지 않습니다.</div>`;
        } else if (item && item.type === 'mock') {
          area.innerHTML = buildPdfCardHtml(
            item.title,
            '2024년 고려대학교 모의논술 인문계 출제의도 및 문항해설 PDF입니다.',
            item.url,
            'amber'
          );
        } else if (item && item.type === 'dual') {
          area.innerHTML =
            buildPdfCardHtml(`1. ${year}학년도 ${univ.name} 기출문제 PDF`, '해당 대학에서 별도로 공개한 기출문제(제시문) PDF입니다.', item.passageUrl, 'indigo') +
            buildPdfCardHtml(`2. ${year}학년도 ${univ.name} 공식 해설 · 선행학습영향평가 PDF`, '출제의도, 채점기준, 예시답안이 수록된 공식 해설 PDF입니다.', item.guideUrl, 'emerald');
        } else if (item && item.type === 'link_notice') {
          area.innerHTML = `<div class="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-3">
            <div>
              <h4 class="text-sm font-bold text-slate-900">${escapeHtml(item.title)}</h4>
              <p class="text-xs text-slate-600 mt-1 leading-relaxed">${escapeHtml(item.note)}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition" data-url="${escapeHtml(item.url)}" data-doc="${escapeHtml(item.title)}">2026 보고서 첨부 페이지 열기</button>
              <button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition" data-url="${escapeHtml(item.officialUrl)}" data-doc="${escapeHtml(univ.name + ' 입학처 자료실')}">${escapeHtml(univ.name)} 입학처 자료실 열기</button>
            </div>
          </div>`;
        } else if (item && (item.type === 'multi' || item.type === 'legend')) {
          // 시험 회차·계열별로 따로 공개된 문제지: 회차 버튼으로 하나씩 골라 봄(사용자 요청 2026-12-27 회차별 버튼 "어 그렇게 해줘")
          const renderMulti = (item) => {
          // 설명은 짧게, 출처 이름 없이(사용자 요청 12-28 "너무 길어 그냥 간단하게만", v260)
          const isMockPart = (pt) => /모의/.test(pt.label) || (!pt.note && /모의/.test(item.note || ''));
          const partCard = (i) => buildPdfCardHtml(
            `${year}학년도 ${univ.name} 논술 ${item.parts[i].label} 문제·제시문`,
            isMockPart(item.parts[i]) ? '실제 기출 대신 대학 모의논술이에요.' : item.parts[i].whole ? '시험 문제지예요.' : '문제·제시문만 보여 드려요.',
            item.parts[i].url, 'indigo', false, !!item.parts[i].whole);
          const tabs = item.parts.length > 1
            ? `<div class="exam-multi-tabs flex flex-wrap gap-1.5 mb-3">${item.parts.map((pt, i) => `<button type="button" data-part="${i}" class="exam-sess-btn px-3 h-8 rounded-lg border text-xs font-semibold ${i === 0 ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'}">${escapeHtml(pt.label)}</button>`).join('')}</div>`
            : '';
          area.innerHTML = tabs + `<div class="exam-multi-slot">${partCard(0)}</div>`;
          const tabBox = area.querySelector('.exam-multi-tabs');
          if (tabBox) tabBox.addEventListener('click', (ev) => {
            const tb = ev.target.closest('[data-part]');
            if (!tb) return;
            tabBox.querySelectorAll('[data-part]').forEach(x => { const on = x === tb; x.className = `exam-sess-btn px-3 h-8 rounded-lg border text-xs font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`; });
            area.querySelector('.exam-multi-slot').innerHTML = partCard(Number(tb.dataset.part));
            safeIcons();
            mountPdfJsViewers();
          });
          };
          if (item.type === 'multi') renderMulti(item);
          else {
            // v256: 레전드스터디닷컴 글에 올라온 실제 기출(사용자 요청 12-28 "레전드스터디닷컴도 확인좀"). 첨부 주소는 기한이 있어 서버가 볼 때마다 글에서 새로 찾음
            const myToken = (area.dataset.legendTok = String(Date.now() + Math.random()));
            area.innerHTML = `<div class="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-6 text-center text-xs sm:text-sm font-semibold text-indigo-700">${year}학년도 ${escapeHtml(univ.name)} 문제지를 불러오는 중...</div>`;
            const fallback = () => {
              const fb = item.fallback;
              if (fb && fb.type === 'multi') renderMulti(fb);
              else if (fb && fb.type === 'report') area.innerHTML = buildPdfCardHtml(`${year}학년도 ${univ.name} 논술 문제·제시문`, '문제·제시문만 보여 드려요.', fb.url, 'indigo');
              else { delete PRESET_EXAM_PDFS[`${univId}_${year}`]; document.getElementById('openExamViewerBtn').click(); return; } // 못 불러오면 예전처럼 서버가 보고서를 찾아 보여 줌
            };
            fetch(`/api/legend-files?post=${encodeURIComponent(item.post)}`)
              .then(r => r.ok ? r.json() : null).catch(() => null)
              .then(d => {
                if (area.dataset.legendTok !== myToken) return;
                const names = (d && Array.isArray(d.names)) ? d.names : [];
                // 문제지만 따로 있거나 '문제,해설,답안'이 한 파일인 것 모두 받음(한 파일이면 문제·제시문 쪽만 골라 보여 줌, v257)
                const bad = /모의|자연|의학|의예|수리|약대|약학|간호|공학|경쟁률|요강/;
                const picked = names.filter(n => /문제/.test(n) && !bad.test(n) && (!item.inc || item.inc.some(w => n.includes(w))));
                if (!picked.length) { fallback(); safeIcons(); mountPdfJsViewers(); return; }
                const labelOf = (n) => { const t = n.replace(/\.pdf$/i, '').split('_').pop().replace(/\s*문제.*$/, '').replace(/\s+/g, ' ').trim(); return t || '문제지'; };
                renderMulti({ type: 'multi', note: '레전드스터디닷컴(legendstudy.com)에 올라온 실제 시험 자료입니다.', parts: picked.map(n => ({ label: labelOf(n), url: `https://legendstudy.com/${item.post}?file=${encodeURIComponent(n)}`, whole: !/해설|답안|채점|출제/.test(n) })) });
                safeIcons();
                mountPdfJsViewers();
              });
          }
        } else if (item && item.type === 'report') {
          area.innerHTML = buildPdfCardHtml(
            `${year}학년도 ${univ.name} 논술 문제·제시문`,
            '문제·제시문만 보여 드려요.',
            item.url,
            'indigo'
          );
        } else {
          const fallbackHtml = `<div class="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-3"><p class="text-sm font-semibold text-slate-500">미리보기 없음 · 해당 회차의 직접 PDF 주소를 찾지 못했습니다.</p><div class="flex flex-wrap justify-center gap-2"><button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition" data-url="${escapeHtml(univ.officialUrl)}" data-doc="${escapeHtml(univ.name + ' 입학처 자료실')}">${escapeHtml(univ.name)} 입학처 자료실 열기</button><button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition" data-url="https://www.google.com/search?q=${encodeURIComponent(`${year}학년도 ${univ.name} 선행학습 영향평가 보고서 filetype:pdf`)}" data-doc="구글에서 PDF 바로 검색">구글에서 PDF 바로 검색</button><button type="button" class="open-pdf-action-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition" data-url="https://www.ebsi.co.kr/ebs/ent/entNgn/retrieveUnivEsyQstInfoList.ebs" data-doc="EBSi 대학별 논술 기출 검색">EBSi 논술 기출 검색</button></div></div>`;
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            area.innerHTML = `<div class="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-6 text-center text-xs sm:text-sm font-semibold text-indigo-700">${year}학년도 ${escapeHtml(univ.name)} PDF 자료를 자동으로 찾는 중...</div>`;
            // v216: 서버가 공개 자료 주소(입학처 보고서 모음·기출 자료실)를 직접 열어 보고 찾은 PDF를 사이트 안에서 바로 보여 줌
            fetch(`/api/essay-pdf-find?univ=${encodeURIComponent(univId)}&year=${encodeURIComponent(year)}`)
              .then(r => r.ok ? r.json() : null)
              .catch(() => null)
              .then(f => {
                if (f && f.ok && f.url) {
                  const isMock = f.kind === 'mock';
                  const isGuide = f.kind === 'guide';
                  area.innerHTML = buildPdfCardHtml(
                    isMock ? `${year}학년도 ${univ.name} 모의논술 문제·제시문` : isGuide ? `${year}학년도 ${univ.name} 논술 문제·제시문 (논술 가이드북)` : `${year}학년도 ${univ.name} 논술 문제·제시문`,
                    isMock ? '실제 기출 대신 대학 모의논술이에요.' : '문제·제시문만 보여 드려요.',
                    f.url, isMock ? 'amber' : 'indigo');
                  safeIcons();
                  mountPdfJsViewers();
                  return;
                }
            fetch(`/api/horaeng-pdfs?univ=${encodeURIComponent(univ.name)}&year=${encodeURIComponent(year)}`)
              .then(r => r.ok ? r.json() : null)
              .then(d => {
                if (d && d.ok && (d.passageUrl || (Array.isArray(d.allPdfs) && d.allPdfs.length > 0))) {
                  const list = (Array.isArray(d.allPdfs) && d.allPdfs.length > 0)
                    ? d.allPdfs.slice(0, 3)
                    : [{ url: d.passageUrl, label: `${year}학년도 ${univ.name} 논술 기출` }, ...(d.guideUrl && d.guideUrl !== d.passageUrl ? [{ url: d.guideUrl, label: `${year}학년도 ${univ.name} 공식 해설` }] : [])];
                  const useLazy = list.length >= 2;
                  area.innerHTML = list.map((pdf, i) => buildPdfCardHtml(pdf.label || `${year}학년도 ${univ.name} 자료 ${i+1}`, '외부 기출 아카이브에서 자동 연결된 PDF입니다.', pdf.url, i % 2 === 0 ? 'indigo' : 'emerald', useLazy)).join('');
                  safeIcons();
                  mountPdfJsViewers();
                } else {
                  area.innerHTML = fallbackHtml;
                }
              })
              .catch(() => { area.innerHTML = fallbackHtml; });
              });
          } else {
            area.innerHTML = fallbackHtml;
          }
        }

        const info27 = INFO_2027_MAP[univId];
        { const ib = document.getElementById('exam2027InfoBox'); if (ib) ib.classList.toggle('hidden', !info27); }
        if (info27) {
          document.getElementById('exam2027Title').textContent = `2028학년도 ${univ.name} 인문논술 모집인원 · 시험 날짜 및 시간`;
          document.getElementById('exam2027QuotaSummary').textContent = info27.quota;
          // v292: 숫자가 어느 자료에서 왔고 언제 확인했는지 보여 줌
          { const srcEl = document.getElementById('exam2027Source'); if (srcEl) srcEl.textContent = `출처: ${info27.src || (univ.name + ' 2028학년도 입학전형 시행계획(2026년 4월 발표)')} · 2026년 12월 29일 확인`; }

          document.getElementById('exam2027TableBody').innerHTML = info27.slots.map(sl => `
            <tr class="hover:bg-slate-50">
              <td class="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(sl.date)}</td>
              <td class="py-2.5 px-3 font-semibold text-indigo-700 whitespace-nowrap">${escapeHtml(sl.time)}</td>
              <td class="py-2.5 px-3 text-slate-700 leading-relaxed">${escapeHtml(sl.depts)}</td>
            </tr>
          `).join('');
        }

        document.getElementById('examResultCard').classList.remove('hidden');
        safeIcons();
        mountPdfJsViewers();
      });

      document.getElementById('examResultCard').addEventListener('click', async (e) => {
        const openBtn = e.target.closest('.open-pdf-action-btn');
        if (openBtn) {
          handlePdfLinkClick(e, openBtn.dataset.url, openBtn.dataset.doc);
          return;
        }
        const prevToggleBtn = e.target.closest('.toggle-pdf-preview-btn');
        if (prevToggleBtn) {
          const box = document.getElementById(prevToggleBtn.dataset.target);
          if (!box) return;
          const isHidden = box.classList.contains('hidden');
          if (isHidden) {
            box.classList.remove('hidden');
            prevToggleBtn.textContent = '미리보기 그만하기';
            prevToggleBtn.classList.remove('bg-indigo-50', 'text-indigo-700', 'border-indigo-300');
            prevToggleBtn.classList.add('bg-slate-200', 'text-slate-800', 'border-slate-300');
            mountPdfJsViewers();
          } else {
            box.classList.add('hidden');
            prevToggleBtn.textContent = '미리보기';
            prevToggleBtn.classList.add('bg-indigo-50', 'text-indigo-700', 'border-indigo-300');
            prevToggleBtn.classList.remove('bg-slate-200', 'text-slate-800', 'border-slate-300');
          }
          return;
        }
        const copyBtn = e.target.closest('.copy-pdf-url-btn');
        if (copyBtn) {
          const u = copyBtn.dataset.url;
          await safeCopyText(u);
          showToast('PDF 주소를 복사했습니다. 새 탭 주소창에 붙여넣기 하세요!', 'success');
        }
      });


      // Mobile Debug Log Modal
      const debugModal = document.getElementById('debugLogModal');
      const renderDebugModal = async () => {
        let dbStatusTxt = '';
        if (USE_LOCAL_NODE_SERVER) {
          try {
            const hr = await fetch('/api/health');
            if (hr.ok) {
              const hd = await hr.json();
              dbStatusTxt = hd.supabaseOk
                ? ' · <strong>영구 DB:</strong> Supabase 연결됨'
                : ` · <strong>영구 DB:</strong> 미연결 (${escapeHtml(hd.supabaseError || '확인 필요')})`;
            }
          } catch (e) {}
        }
        const envEl = document.getElementById('debugEnvSummary');
        const listEl = document.getElementById('debugLogList');
        const ua = navigator.userAgent || '';
        const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
        const modeLabel = (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) ? '서버 연동 모드' : '단독 HTML 모드';
        envEl.innerHTML = `<strong>환경:</strong> ${isMobile ? '모바일' : 'PC'} · ${modeLabel} · 온라인: ${navigator.onLine ? '연결됨' : '오프라인'}<br/><strong>저장된 학생:</strong> ${(state.students || []).length}명 · <strong>기록된 로그:</strong> ${APP_DEBUG_LOGS.length}건${dbStatusTxt}`;
        if (APP_DEBUG_LOGS.length === 0) {
          listEl.innerHTML = '<div class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-center text-xs font-semibold text-emerald-700">현재 감지된 오류가 없습니다.</div>';
        } else {
          listEl.innerHTML = APP_DEBUG_LOGS.map(l => `
            <div class="rounded-xl border ${l.level === 'ERROR' ? 'border-rose-200 bg-rose-50/60' : 'border-amber-200 bg-amber-50/60'} p-2.5 text-xs space-y-0.5">
              <div class="flex items-center justify-between text-[11px] font-bold ${l.level === 'ERROR' ? 'text-rose-700' : 'text-amber-700'}">
                <span>[${escapeHtml(l.level)}] ${escapeHtml(l.source)}</span>
                <span>${escapeHtml(l.time)}</span>
              </div>
              <p class="text-slate-800 break-all font-mono text-[11px]">${escapeHtml(l.detail)}</p>
            </div>
          `).join('');
        }
        safeIcons();
      };
      const closeDebugModal = () => { debugModal.classList.add('hidden'); debugModal.classList.remove('flex'); };
      document.getElementById('openDebugLogBtn').addEventListener('click', () => {
        renderDebugModal();
        debugModal.classList.remove('hidden');
        debugModal.classList.add('flex');
      });
      document.getElementById('closeDebugLogBtn').addEventListener('click', closeDebugModal);
      document.getElementById('clearDebugLogBtn').addEventListener('click', () => {
        APP_DEBUG_LOGS.length = 0;
        const badge = document.getElementById('debugErrorBadge');
        if (badge) badge.classList.add('hidden');
        renderDebugModal();
        showToast('오류 로그를 비웠습니다.');
      });
      document.getElementById('copyDebugLogBtn').addEventListener('click', async () => {
        const dump = [
          document.getElementById('debugEnvSummary').innerText,
          ...APP_DEBUG_LOGS.map(l => `[${l.time}] [${l.level}] ${l.source}: ${l.detail}`)
        ].join('\n');
        await safeCopyText(dump);
        showToast('오류 로그를 복사했습니다.', 'success');
      });


      // jace48 Exclusive 12-University Essay Studio Chat Rooms
      const STUDIO_UNIVS = [
        { id: 'yonsei', name: '연세대', meta: '2문항(소문항 포함), 다제시문 비교·평가·적용형, 영어 제시문 및 도표/수리 통계 포함 가능, 120분' },
        { id: 'korea', name: '고려대', meta: '제시문 기반 요약·비교·논증·적용형, 핵심 개념 대립 구조, 80~100분' },
        { id: 'sogang', name: '서강대', meta: '2문항(각 800~1,000자 내외), 다제시문 통합·비교·적용형, 100분' },
        { id: 'skku', name: '성균관대', meta: '3문항, 요약/분류형 + 자료해석(도표·수치) + 견해 제시형, 100분' },
        { id: 'hanyang', name: '한양대', meta: '인문논술 1문항(1,200자) / 상경(인문 600자+수리 1문항), 단문·심층 논증형, 90분' },
        { id: 'cau', name: '중앙대', meta: '3문항, 인문사회(언어 3문항) / 경영경제(언어 2+수리 1), 개념 적용·비판형, 120분' },
        { id: 'khu', name: '경희대', meta: '인문·체육(2문항) / 사회(언어 2+수리 1), 요약·비판·논증형, 120분' },
        { id: 'hufs', name: '한국외대', meta: '3문항, 영어 제시문 1개 포함, 분류·비판·자료해석형, 90분' },
        { id: 'konkuk', name: '건국대', meta: '인문사회Ⅰ(2문항) / 인문사회Ⅱ(언어 1+수리 1), 도표·제시문 연계형, 100분' },
        { id: 'dongguk', name: '동국대', meta: '3문항(총 1,400자 내외), 제시문 기반 요약·비교·해결방안 제시형, 100분' },
        { id: 'hongik', name: '홍익대', meta: '2문항(각 800자 내외), 단일/복합 제시문 심층 분석 및 논증형, 120분' },
        { id: 'sookmyung', name: '숙명여대', meta: '2문항(소문항 포함), 제시문 요약·비교·적용형, 100분' }
      ];

      function ensureStudioRooms() {
        if (!state.studioRooms || typeof state.studioRooms !== 'object') {
          state.studioRooms = {};
        }
        // Migrate any earlier single-room chat into 연세대 room
        if (Array.isArray(state.studioChats) && state.studioChats.length > 0) {
          if (!Array.isArray(state.studioRooms.yonsei) || state.studioRooms.yonsei.length === 0) {
            state.studioRooms.yonsei = state.studioChats;
          }
          delete state.studioChats;
        }
        // Seed Yonsei room with the user's Yonsei essay-creation agent guidelines if empty
        if (!Array.isArray(state.studioRooms.yonsei) || state.studioRooms.yonsei.length === 0) {
          state.studioRooms.yonsei = [
            {
              role: 'model',
              text: `[연세대 논술 제시문 · 읽기자료 제작 기준 반영 완료]\n\n• 기출 문체 변환: 시중 출처나 원문을 단순 복붙하지 않고 연세대 인문계열 기출 특유의 압축적·개념적 문체로 재가공합니다.\n• 다제시문 관계 설계: (가)~(다)/(라) 제시문이 대립·보완·반례 구도를 이루며 필요 시 영어 제시문·도표 자료를 함께 구성합니다.\n• 출력 형식: [제시문] → [논제] → [출제 의도 및 채점기준] → [예시 답안] 또는 [연세대 논술 대비 읽기 자료] 형태로 바로 제작합니다.\n\n원하시는 주제나 참고 출처를 입력해 주세요!`
            }
          ];
        }
        if (!state.activeStudioUnivId || !STUDIO_UNIVS.some(u => u.id === state.activeStudioUnivId)) {
          state.activeStudioUnivId = 'yonsei';
        }
      }

