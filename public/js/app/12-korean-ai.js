      async function preloadKoreanQuestionPdfText(proxyUrl, loadedPdf) {
        const badge = document.getElementById('korPdfExtractBadge');
        if (!loadedPdf && (!proxyUrl || typeof pdfjsLib === 'undefined')) return;
        if (badge) badge.textContent = 'PDF 지문·문항 인식 준비 중...';
        try {
          const pdf = loadedPdf || await pdfjsLib.getDocument({ url: proxyUrl, disableRange: true, disableStream: true }).promise;
          currentKorExamContext.pdfDoc = pdf;
          const pages = [];
          for (let p = 1; p <= pdf.numPages; p++) {
            const page = await pdf.getPage(p);
            const tc = await page.getTextContent();
            pages.push(tc.items.map(it => it.str).join(' '));
          }
          currentKorExamContext.qPages = pages;
          const secSel = document.getElementById('korAiSectionSelect');
          if (secSel) {
            const commonSecs = [];
            const hwajakSecs = [];
            const eonmaeSecs = [];
            let inEonmae = false;
            let maxHwajakEnd = 0;
            let lastMatchEnd = 0;
            pages.forEach((txt, pIdx) => {
              const norm = txt.replace(/\s+/g, ' ');
              lastMatchEnd = 0;
              const matches = [...norm.matchAll(/\[\s*(\d{1,2})\s*[~～〜\-–—]\s*(\d{1,2})\s*\]/g)];
              for (const m of matches) {
                const a = Number(m[1]), b = Number(m[2]);
                if (a < 1 || b > 45 || a >= b) continue;
                const afterTxt = norm.slice(m.index + m[0].length, m.index + m[0].length + 40);
                // Skip false positives that are not passage headers (must be near 다음/물음 or have gap <= 12)
                if (!/다음|물음|\(가\)/.test(afterTxt) && (b - a) > 10) continue;
                if (a <= 34) {
                  if (!commonSecs.some(x => x.a === a && x.b === b)) {
                    commonSecs.push({ a, b, pageIdx: pIdx, label: `[공통] [${a}~${b}]번 제시문` });
                  }
                } else {
                  const betweenTxt = norm.slice(lastMatchEnd, m.index);
                  if (/언어와\s*매체/.test(betweenTxt) && !/화법과\s*작문/.test(betweenTxt)) {
                    inEonmae = true;
                  }
                  if (!inEonmae && maxHwajakEnd > 0 && a < maxHwajakEnd) {
                    inEonmae = true;
                  }
                  const target = inEonmae ? eonmaeSecs : hwajakSecs;
                  const prefix = inEonmae ? '[언어와 매체]' : '[화법과 작문]';
                  if (!target.some(x => x.a === a && x.b === b)) {
                    target.push({ a, b, pageIdx: pIdx, label: `${prefix} [${a}~${b}]번 제시문` });
                  }
                  if (!inEonmae) maxHwajakEnd = Math.max(maxHwajakEnd, b);
                }
                lastMatchEnd = m.index + m[0].length;
              }
            });
            const mergeOverlaps = (arr, prefix) => {
              const sorted = [...arr].sort((x, y) => (y.b - y.a) - (x.b - x.a) || x.a - y.a);
              const kept = [];
              for (const item of sorted) {
                const overlapped = kept.some(k => item.a <= k.b && item.b >= k.a);
                if (!overlapped) kept.push({ ...item, label: `${prefix} [${item.a}~${item.b}]번 제시문` });
              }
              return kept.sort((x, y) => x.a - y.a);
            };
            const fCommon = mergeOverlaps(commonSecs, '[공통]');
            const fHwajak = mergeOverlaps(hwajakSecs, '[화법과 작문]');
            const fEonmae = mergeOverlaps(eonmaeSecs, '[언어와 매체]');
            commonSecs.length = 0; commonSecs.push(...fCommon);
            hwajakSecs.length = 0; hwajakSecs.push(...fHwajak);
            eonmaeSecs.length = 0; eonmaeSecs.push(...fEonmae);
            let htmlOpts = '<option value="0">전체 범위 (자동 탐색)</option>';
            if (commonSecs.length) {
              htmlOpts += '<optgroup label="공통과목 (1~34번)">' + commonSecs.map(sec => `<option value="${sec.a}-${sec.b}-${sec.pageIdx}">${escapeHtml(sec.label)}</option>`).join('') + '</optgroup>';
            }
            if (hwajakSecs.length) {
              htmlOpts += '<optgroup label="화법과 작문 (35~45번)">' + hwajakSecs.map(sec => `<option value="${sec.a}-${sec.b}-${sec.pageIdx}">${escapeHtml(sec.label)}</option>`).join('') + '</optgroup>';
            }
            if (eonmaeSecs.length) {
              htmlOpts += '<optgroup label="언어와 매체 (35~45번)">' + eonmaeSecs.map(sec => `<option value="${sec.a}-${sec.b}-${sec.pageIdx}">${escapeHtml(sec.label)}</option>`).join('') + '</optgroup>';
            }
            secSel.innerHTML = htmlOpts;
          }
          if (badge) badge.textContent = `PDF ${pdf.numPages}페이지 AI 인식 완료`;
        } catch (e) {
          if (badge) badge.textContent = '이미지 인식 모드로 해설 가능';
        }
      }

      async function renderPdfPagesAsJpegBase64(pdfDoc, pageIndices) {
        const out = [];
        if (!pdfDoc) return out;
        for (const pIdx of pageIndices.slice(0, 4)) {
          if (pIdx < 1 || pIdx > pdfDoc.numPages) continue;
          try {
            const page = await pdfDoc.getPage(pIdx);
            const vp = page.getViewport({ scale: 2.2 });
            const canvas = document.createElement('canvas');
            canvas.width = vp.width;
            canvas.height = vp.height;
            const ctx = canvas.getContext('2d');
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            out.push(canvas.toDataURL('image/jpeg', 0.92));
          } catch (e) {}
        }
        return out;
      }

      let korAiMode = 'question';
      const aiModeQBtn = document.getElementById('korAiModeQuestionBtn');
      const aiModePBtn = document.getElementById('korAiModePassageBtn');
      const setKorAiMode = (mode) => {
        korAiMode = mode;
        const isPass = mode === 'passage';
        if (aiModeQBtn && aiModePBtn) {
          aiModeQBtn.className = !isPass ? 'px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold transition' : 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-bold transition';
          aiModePBtn.className = isPass ? 'px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold transition' : 'px-3 py-1 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-bold transition';
        }
        const sw = document.getElementById('korAiSectionWrap');
        const qw = document.getElementById('korAiQNumWrap');
        const cw = document.getElementById('korAiChoiceWrap');
        const pw = document.getElementById('korAiPromptWrap');
        if (sw) sw.classList.toggle('hidden', !isPass);
        if (qw) qw.classList.toggle('hidden', isPass);
        if (cw) cw.classList.toggle('hidden', isPass);
        if (pw) pw.className = isPass ? 'sm:col-span-6' : 'sm:col-span-6';
        const pi = document.getElementById('korAiPromptInput');
        if (pi) pi.placeholder = isPass ? '지문 내용·구조·핵심 개념을 질문하세요...' : '왜 정답/오답인지 질문...';
      };
      if (aiModeQBtn) aiModeQBtn.addEventListener('click', () => setKorAiMode('question'));
      if (aiModePBtn) aiModePBtn.addEventListener('click', () => setKorAiMode('passage'));

      const aiSecSel = document.getElementById('korAiSectionSelect');
      if (aiSecSel) {
        aiSecSel.addEventListener('change', () => {
          const v = aiSecSel.value;
          if (v && v.includes('-')) {
            const a = Number(v.split('-')[0]);
            const qIn = document.getElementById('korAiQNum');
            if (qIn && a > 0) qIn.value = String(a);
          }
        });
      }

      let korAiChatHistory = [];
      let korAiLastContext = null;

      function formatAiRichText(txt) {
        return escapeHtml(String(txt || ''))
          .replace(/\*\*(.+?)\*\*/g, '<strong class="text-slate-900 font-bold">$1</strong>')
          .replace(/\n/g, '<br/>');
      }

      function renderKorAiChat() {
        const wrap = document.getElementById('korAiChatWrap');
        const box = document.getElementById('korAiChatMessages');
        if (!wrap || !box) return;
        if (korAiChatHistory.length === 0) {
          wrap.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        wrap.classList.remove('hidden');
        box.innerHTML = korAiChatHistory.map(m => {
          if (m.role === 'user') {
            return `<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-indigo-600 text-white px-3.5 py-2 leading-relaxed">${escapeHtml(m.text)}</div></div>`;
          }
          return `<div class="flex justify-start"><div class="max-w-[95%] rounded-2xl rounded-tl-sm bg-slate-100 text-slate-800 px-3.5 py-2.5 leading-relaxed">${formatAiRichText(m.text)}</div></div>`;
        }).join('');
        box.scrollTop = box.scrollHeight;
      }

      async function sendKorAiMessage(isFollowup) {
        const qBtn = document.getElementById('korAiExplainBtn');
        const fBtn = document.getElementById('korAiFollowupBtn');
        const fIn = document.getElementById('korAiFollowupInput');
        if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) {
          korAiChatHistory.push({ role: 'model', text: 'AI 문항·지문 해설은 서버 환경(Render 배포 사이트)에서 동작합니다.' });
          renderKorAiChat();
          return;
        }

        let ctxPayload = korAiLastContext;
        let userMsg = '';
        if (!isFollowup || !ctxPayload) {
          const rawQVal = String(document.getElementById('korAiQNum').value || '').trim();
          const qNo = korAiMode === 'passage' ? 0 : (rawQVal ? Number(rawQVal) : 0);
          const secVal = (document.getElementById('korAiSectionSelect')?.value || '0');
          const choiceFocus = document.getElementById('korAiChoiceSelect').value;
          const userQuestion = document.getElementById('korAiPromptInput').value.trim();

          const pages = currentKorExamContext.qPages || [];
          let matchedIdx = -1;
          const qRegex = new RegExp(`(?:^|\\s)${qNo}\\.\\s`);
          for (let i = 0; i < pages.length; i++) {
            if (qRegex.test(pages[i])) { matchedIdx = i; break; }
          }
          let examText = '';
          let pageImagesBase64 = [];
          if (korAiMode === 'passage' && secVal && secVal.includes('-')) {
            const pIdx = Number(secVal.split('-')[2] || 0);
            const start = Math.max(0, pIdx);
            const end = Math.min(pages.length - 1, pIdx + 2);
            for (let i = start; i <= end; i++) examText += `\n[${i + 1}페이지]\n${pages[i]}`;
          } else if (qNo > 0 && matchedIdx >= 0) {
            const start = Math.max(0, matchedIdx - 1);
            const end = Math.min(pages.length - 1, matchedIdx + 1);
            for (let i = start; i <= end; i++) examText += `\n[${i + 1}페이지]\n${pages[i]}`;
          } else if (pages.length > 0) {
            if (qNo === 0 && userQuestion) {
              const kws = userQuestion.split(/[\s,?.!]+/).filter(w => w.length >= 2);
              const scored = pages.map((txt, idx) => ({ idx, score: kws.reduce((acc, w) => acc + (txt.includes(w) ? 1 : 0), 0) })).sort((a, b) => b.score - a.score);
              const topIdxs = scored.slice(0, 3).map(x => x.idx).sort((a, b) => a - b);
              for (const idx of topIdxs) examText += `\n[${idx + 1}페이지]\n${pages[idx]}`;
            } else {
              const estPage = Math.min(pages.length - 1, Math.max(0, Math.floor(((qNo || 1) / 45) * pages.length)));
              const start = Math.max(0, estPage - 1);
              const end = Math.min(pages.length - 1, estPage + 1);
              for (let i = start; i <= end; i++) examText += `\n[${i + 1}페이지]\n${pages[i]}`;
            }
          }

          if (examText.trim().length < 150 && currentKorExamContext.pdfDoc) {
            const estPage1Based = Math.min(currentKorExamContext.pdfDoc.numPages, Math.max(1, Math.ceil(((qNo || 1) / 45) * currentKorExamContext.pdfDoc.numPages)));
            pageImagesBase64 = await renderPdfPagesAsJpegBase64(currentKorExamContext.pdfDoc, [Math.max(1, estPage1Based - 1), estPage1Based]);
          }

          let answerText = '';
          if (currentKorExamContext.aText) {
            const at = currentKorExamContext.aText;
            const aPos = qNo > 0 ? at.search(new RegExp(`(?:^|\\s)0?${qNo}\\.`)) : -1;
            answerText = aPos >= 0 ? at.slice(Math.max(0, aPos - 200), aPos + 2000) : at.slice(0, 2500);
          }

          ctxPayload = {
            year: currentKorExamContext.year || document.getElementById('korExamYearSelect').value,
            type: currentKorExamContext.type || document.getElementById('korExamTypeSelect').value,
            questionNo: qNo,
            choiceFocus,
            examText,
            answerText,
            pageImagesBase64
          };
          korAiLastContext = ctxPayload;
          const secLabel = (korAiMode === 'passage' && secVal !== '0') ? (document.getElementById('korAiSectionSelect')?.selectedOptions?.[0]?.text || '제시문') : '';
          userMsg = userQuestion || (qNo > 0 ? `${qNo}번 문항 (${choiceFocus === '전체' ? '전체 선지' : choiceFocus + '번'}) 해설 부탁드립니다.` : `${secLabel || '지문'} 핵심 내용 해설 부탁드립니다.`);
          korAiChatHistory = [{ role: 'user', text: userMsg }];
        } else {
          userMsg = (fIn && fIn.value || '').trim();
          if (!userMsg) return;
          fIn.value = '';
          korAiChatHistory.push({ role: 'user', text: userMsg });
        }

        const priorHistory = korAiChatHistory.slice(0, -1);
        korAiChatHistory.push({ role: 'model', text: '답변을 작성하는 중입니다...' });
        renderKorAiChat();
        if (qBtn) qBtn.disabled = true;
        if (fBtn) fBtn.disabled = true;

        try {
          const r = await fetch('/api/korean-explain', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...ctxPayload,
              userQuestion: userMsg,
              chatHistory: isFollowup ? priorHistory : []
            })
          });
          const d = await r.json().catch(() => ({}));
          korAiChatHistory.pop();
          if (r.ok && d.ok && d.explanation) {
            korAiChatHistory.push({ role: 'model', text: d.explanation });
          } else {
            korAiChatHistory.push({ role: 'model', text: d.error || 'AI 해설을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
          }
        } catch (e) {
          korAiChatHistory.pop();
          korAiChatHistory.push({ role: 'model', text: 'AI 해설 요청 중 네트워크 오류가 발생했습니다.' });
        } finally {
          if (qBtn) qBtn.disabled = false;
          if (fBtn) fBtn.disabled = false;
          renderKorAiChat();
        }
      }

      const korAiBtn = document.getElementById('korAiExplainBtn');
      if (korAiBtn) korAiBtn.addEventListener('click', () => sendKorAiMessage(false));
      const korFollowForm = document.getElementById('korAiFollowupForm');
      if (korFollowForm) korFollowForm.addEventListener('submit', (e) => { e.preventDefault(); sendKorAiMessage(true); });
      const korClearChatBtn = document.getElementById('korAiClearChatBtn');
      if (korClearChatBtn) korClearChatBtn.addEventListener('click', () => { korAiChatHistory = []; korAiLastContext = null; renderKorAiChat(); });

      const openKorBtn = document.getElementById('openKorExamBtn');
      if (openKorBtn) {
        openKorBtn.addEventListener('click', async () => {
          const year = document.getElementById('korExamYearSelect').value;
          const type = document.getElementById('korExamTypeSelect').value;
          const typeLabel = type === '수능' ? '대학수학능력시험(수능)' : `${type} 모의평가`;
          const card = document.getElementById('korExamResultCard');
          const titleEl = document.getElementById('korExamResultTitle');
          const actionsEl = document.getElementById('korExamActionLinks');
          const pdfArea = document.getElementById('korPdfViewerArea');
          const statusEl = document.getElementById('korAnswerStatusBadge');
          korAiChatHistory = []; korAiLastContext = null; renderKorAiChat();

          currentKorExamContext = { year, type, qProxyUrl: '', aProxyUrl: '', qPages: [], aText: '', pdfDoc: null };
          

          card.classList.remove('hidden');
          titleEl.textContent = `${year}학년도 ${typeLabel} 국어 영역`;
          actionsEl.innerHTML = '';
          pdfArea.innerHTML = '<div class="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs font-semibold text-slate-500">기출 문제지와 정답을 불러오는 중입니다...</div>';
          if (statusEl) statusEl.textContent = '정답 불러오는 중...';
          renderKoreanAnswerGrid(null, '', '', year);
          window._korGradeCutsEditing = false;
          renderKoreanGradeCuts(null, true);
          korLoadGradeCuts(year, type, false);

          let data = null;
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            try {
              const r = await fetch(`/api/korean-exam?year=${encodeURIComponent(year)}&type=${encodeURIComponent(type)}`);
              if (r.ok) data = await r.json();
            } catch (e) {}
          }
          const qUrl = (data && data.questionPdfUrl) || '';
          const aUrl = (data && data.answerPdfUrl) || '';
          const ebsiUrl = (data && data.ebsiUrl) || 'https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D300';

          let btns = '<div class="grid grid-cols-3 gap-1.5 w-full sm:w-auto sm:flex sm:flex-wrap sm:gap-2">';
          if (qUrl) btns += `<a href="${escapeHtml(qUrl)}" target="_blank" rel="noopener" class="inline-flex items-center justify-center px-1.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold whitespace-nowrap text-center">문제 PDF 열기</a>`;
          if (aUrl) btns += `<a href="${escapeHtml(aUrl)}" target="_blank" rel="noopener" class="inline-flex items-center justify-center px-1.5 sm:px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs font-bold whitespace-nowrap text-center">정답·해설 PDF 열기</a>`;
          btns += `<a href="${escapeHtml(ebsiUrl)}" target="_blank" rel="noopener" class="inline-flex items-center justify-center px-1.5 sm:px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-semibold whitespace-nowrap text-center">EBSi 기출 자료실</a>`;
          btns += '</div>';
          actionsEl.innerHTML = btns;

          if (qUrl && typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            const qProxy = `/api/pdf-proxy?url=${encodeURIComponent(qUrl)}&year=${encodeURIComponent(year)}&type=${encodeURIComponent(type)}&kind=q`;
            currentKorExamContext.qProxyUrl = qProxy;
            const vid = 'korpdf_' + Math.random().toString(36).slice(2, 9);
            pdfArea.innerHTML = `
              <div id="${vid}" class="pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="${qProxy}">
                <div class="px-3 py-2 bg-white border-b border-slate-200 flex items-center justify-between text-xs">
                  <span class="pdfjs-status font-semibold text-slate-600">문제지 PDF 전체 페이지 불러오는 중...</span>
                </div>
                <div class="pdfjs-pages p-3 space-y-3 max-h-[720px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
              </div>`;
            const vBox = document.getElementById(vid);
            const myCtx = currentKorExamContext;
            if (vBox) vBox._onPdf = (pdf) => { if (currentKorExamContext === myCtx) preloadKoreanQuestionPdfText('', pdf); };
            mountPdfJsViewers();
          } else {
            pdfArea.innerHTML = `<div class="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600">서버 환경에서 문제지 PDF 미리보기를 지원합니다. 상단 <strong>EBSi 기출 자료실</strong> 또는 PDF 열기 버튼을 이용해 주세요.</div>`;
          }

          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            let parsed = (data && data.cachedAnswers) || null;
            // 정답을 5초 안에(사용자 요청 2026-12-15 "정답도 바로바로 5초 이내에"): 정답지 글자 읽기와 서버 저장본 확인을 동시에.
            // 서버는 처음 보는 시험이면 뒤에서 한 번만 AI로 추출하고, 화면은 1.5초마다 다 됐는지 물어봄. 5초가 되면 그때까지 읽은 것부터 보여 줌.
            const ansComplete = (ca) => {
              if (!ca) return false;
              const c = Object.keys(ca.commonMap || {}).length, h = Object.keys(ca.hwajakMap || {}).length, e = Object.keys(ca.eonmaeMap || {}).length;
              return Number(year) >= 2022 ? (c >= 34 && h >= 11 && e >= 11) : (c >= 45);
            };
            const myAnsCtx = currentKorExamContext;
            const ansPoll = { stop: false };
            let ansPollP = null;
            const pollServerAnswers = async (ms) => {
              const end = Date.now() + ms;
              while (!ansPoll.stop && Date.now() < end && currentKorExamContext === myAnsCtx) {
                try {
                  const cr = await fetch(`/api/korean-cached-answers?year=${encodeURIComponent(year)}&type=${encodeURIComponent(type)}`, { cache: 'no-store' });
                  if (cr.ok) { const cd = await cr.json(); if (ansComplete(cd)) return cd; }
                } catch (e) {}
                await new Promise(r => setTimeout(r, 1500));
              }
              return null;
            };
            if (!ansComplete(parsed) && aUrl) {
              const aProxy = `/api/pdf-proxy?url=${encodeURIComponent(aUrl)}&year=${encodeURIComponent(year)}&type=${encodeURIComponent(type)}&kind=a`;
              currentKorExamContext.aProxyUrl = aProxy;
              let extracted = null;
              const extP = extractKoreanAnswersFromPdf(aProxy, year).then(r => (extracted = r)).catch(() => null);
              const pollP = pollServerAnswers(60000);
              ansPollP = pollP;
              const sleep = (ms) => new Promise(r => setTimeout(r, ms));
              const first = await Promise.race([
                extP.then(r => ansComplete(r) ? r : pollP),
                pollP,
                sleep(5000).then(() => null)
              ]);
              if (ansComplete(first)) parsed = first;
              else {
                if (!extracted) await Promise.race([extP, pollP.then(r => { if (ansComplete(r)) extracted = r; }), sleep(4000)]);
                parsed = extracted || parsed;
                // 나중에라도 서버가 다 채운 정답을 내놓으면 바로 바꿔 보여 줌
                pollP.then((late) => {
                  if (!ansComplete(late) || currentKorExamContext !== myAnsCtx) return;
                  renderKoreanAnswerGrid(late, aUrl, ebsiUrl, year);
                  const stEl2 = document.getElementById('korAnswerStatusBadge');
                  if (stEl2) stEl2.textContent = '공식 정답 불러옴';
                });
              }
              if (ansComplete(parsed)) ansPoll.stop = true;
            }
            const isElectiveEra = Number(year) >= 2022;
            const cLen = parsed && parsed.commonMap ? Object.keys(parsed.commonMap).length : 0;
            const hLen = parsed && parsed.hwajakMap ? Object.keys(parsed.hwajakMap).length : 0;
            const eLen = parsed && parsed.eonmaeMap ? Object.keys(parsed.eonmaeMap).length : 0;
            const needsAiFallback = isElectiveEra ? (cLen < 34 || hLen < 11 || eLen < 11) : (cLen < 45);
            if (needsAiFallback) {
              renderKoreanAnswerGrid(parsed, aUrl, ebsiUrl, year);
              const stEl = document.getElementById('korAnswerStatusBadge');
              if (stEl) stEl.textContent = isElectiveEra ? '화법과 작문 · 언어와 매체 정답 확인 중...' : '1~45번 공식 정답 확인 중...';
              // 서버가 이미 AI로 정답을 추출하는 중이면 잠시 기다려 그 결과를 씀(AI를 두 번 부르지 않게)
              if (ansPollP) {
                const late = await Promise.race([ansPollP, new Promise(r => setTimeout(() => r(null), 12000))]);
                if (ansComplete(late)) parsed = late;
              }
              if (!ansComplete(parsed)) try {
                let ansImgs = [];
                if (currentKorExamContext.ansPdfDoc) {
                  const nP = currentKorExamContext.ansPdfDoc.numPages;
                  const pTexts = currentKorExamContext.aPageTexts || [];
                  const targetSet = new Set([1]);
                  for (let pi = 1; pi <= nP; pi++) {
                    const pt = pTexts[pi] || '';
                    if (/(\[선택\s*:?\s*(화법과\s*작문|언어와\s*매체)|(화법과\s*작문|언어와\s*매체)[\s\S]{0,400}35)/.test(pt)) {
                      targetSet.add(pi);
                    }
                  }
                  if (targetSet.size < 3 && nP > 4) {
                    for (let pi = nP; pi >= 4 && targetSet.size < 4; pi--) {
                      const pt = pTexts[pi] || '';
                      if (/화법과\s*작문|언어와\s*매체/.test(pt)) targetSet.add(pi);
                    }
                  }
                  if (nP >= 2 && targetSet.size === 1) {
                    targetSet.add(2);
                    if (nP > 3) targetSet.add(nP);
                  }
                  const ansPagesToScan = Array.from(targetSet).slice(0, 4);
                  ansImgs = await renderPdfPagesAsJpegBase64(currentKorExamContext.ansPdfDoc, ansPagesToScan);
                }
                const ar = await fetch('/api/korean-parse-answers', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    year,
                    type,
                    answerText: (() => {
                      const full = currentKorExamContext.aText || '';
                      const hwMatches = [...full.matchAll(/(?:\[선택\s*:?\s*)?화법과\s*작문\]?[\s\S]{0,600}(?:35|①)/g)];
                      const emMatches = [...full.matchAll(/(?:\[선택\s*:?\s*)?언어와\s*매체\]?[\s\S]{0,600}(?:35|①)/g)];
                      const hwIdx = hwMatches.length ? hwMatches[hwMatches.length - 1].index : full.lastIndexOf('화법과');
                      const emIdx = emMatches.length ? emMatches[emMatches.length - 1].index : full.lastIndexOf('언어와');
                      const hwSlice = hwIdx >= 0 ? full.slice(hwIdx, hwIdx + 2200) : '';
                      const emSlice = emIdx >= 0 ? full.slice(emIdx, emIdx + 2200) : '';
                      return [full.slice(0, 3500), hwSlice, emSlice].filter(Boolean).join('\n');
                    })(),
                    pageImageBase64: ansImgs[0] || '',
                    pageImagesBase64: ansImgs
                  })
                });
                if (ar.ok) {
                  const ad = await ar.json();
                  if (ad && ad.ok) {
                    parsed = parsed || { commonMap: {}, hwajakMap: {}, eonmaeMap: {} };
                    parsed.commonMap = Object.assign({}, ad.commonMap || {}, parsed.commonMap || {});
                    parsed.hwajakMap = Object.assign({}, ad.hwajakMap || {}, parsed.hwajakMap || {});
                    parsed.eonmaeMap = Object.assign({}, ad.eonmaeMap || {}, parsed.eonmaeMap || {});
                  }
                }
                const c2 = parsed && parsed.commonMap ? Object.keys(parsed.commonMap).length : 0;
                const h2 = parsed && parsed.hwajakMap ? Object.keys(parsed.hwajakMap).length : 0;
                const e2 = parsed && parsed.eonmaeMap ? Object.keys(parsed.eonmaeMap).length : 0;
                const stillNeed2 = isElectiveEra ? (c2 < 34 || h2 < 11 || e2 < 11) : (c2 < 45);
                if (stillNeed2 && currentKorExamContext.ansPdfDoc) {
                  const nP2 = currentKorExamContext.ansPdfDoc.numPages;
                  const tailPages = [];
                  for (let pi = Math.max(1, nP2 - 3); pi <= nP2; pi++) tailPages.push(pi);
                  const tailImgs = await renderPdfPagesAsJpegBase64(currentKorExamContext.ansPdfDoc, tailPages);
                  const ar2 = await fetch('/api/korean-parse-answers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      year,
                      type,
                      answerText: (currentKorExamContext.aText || '').slice(-10000),
                      pageImageBase64: tailImgs[0] || '',
                      pageImagesBase64: tailImgs
                    })
                  });
                  if (ar2.ok) {
                    const ad2 = await ar2.json();
                    if (ad2 && ad2.ok) {
                      parsed = parsed || { commonMap: {}, hwajakMap: {}, eonmaeMap: {} };
                      parsed.commonMap = Object.assign({}, ad2.commonMap || {}, parsed.commonMap || {});
                      parsed.hwajakMap = Object.assign({}, ad2.hwajakMap || {}, parsed.hwajakMap || {});
                      parsed.eonmaeMap = Object.assign({}, ad2.eonmaeMap || {}, parsed.eonmaeMap || {});
                    }
                  }
                }
              } catch (e) {}
            }
            if (aUrl && parsed && Object.keys(parsed.commonMap || {}).length >= 25) {
              window._korAnsCache = window._korAnsCache || {};
              window._korAnsCache[`${year}::/api/pdf-proxy?url=${encodeURIComponent(aUrl)}`] = parsed;
              fetch('/api/korean-cache-answers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year, type, commonMap: parsed.commonMap, hwajakMap: parsed.hwajakMap || {}, eonmaeMap: parsed.eonmaeMap || {} })
              }).catch(() => {});
            }
            renderKoreanAnswerGrid(parsed, aUrl, ebsiUrl, year);
          } else {
            renderKoreanAnswerGrid(null, aUrl, ebsiUrl, year);
          }
          safeIcons();
        });
      }
      updateSubjectExamMode();
      safeIcons();

      renderSavedAccountsChips();
      try {
        const explicitlyLoggedOut = safeGetItem(EXPLICIT_LOGOUT_KEY) === '1';
        const sessionUid = (function(){ try { return sessionStorage.getItem(SESSION_USER_KEY); } catch(e){ return null; } })();
        const persistedUid = safeGetItem(REMEMBER_KEY);
        const remembered = explicitlyLoggedOut ? null : (sessionUid || persistedUid);
        const _pp = document.getElementById('prepaintAuthHide');
        if (_pp) _pp.remove();
        if (explicitlyLoggedOut) {
          try { safeRemoveItem(REMEMBER_KEY); safeRemoveItem(LOGIN_AT_KEY); sessionStorage.removeItem(SESSION_USER_KEY); } catch(e) {}
        }
        if (remembered) {
          completeLogin(remembered, Boolean(persistedUid));
        } else {
          renderAll();
          if (!explicitlyLoggedOut) {
            try { if (authChannel) authChannel.postMessage({ type: 'who', ts: Date.now() }); } catch (e) {}
          }
        }
      } catch (e) {
        renderAll();
      }
    });
