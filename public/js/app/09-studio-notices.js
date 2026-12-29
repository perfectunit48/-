      function isJace48() {
        return String(currentUserId || '').trim() === 'jace48';
      }

      function updateStudioVisibility() {
        const allowed = isJace48();
        const dBtn = document.getElementById('studioDesktopTabBtn');
        const mBtn = document.getElementById('studioMobileTabBtn');
        const mGrid = document.getElementById('mobileBottomNavGrid');
        if (dBtn) dBtn.classList.toggle('hidden', !allowed);
        const devSetBtn = document.getElementById('openDevSettingsBtn');
        if (devSetBtn) { devSetBtn.classList.remove('hidden'); devSetBtn.title = allowed ? '관리자 설정' : '설정 (이메일 주소 추가)'; }
        const bugBtn = document.getElementById('openDebugLogBtn');
        if (bugBtn) bugBtn.classList.toggle('hidden', !allowed);
        const guideBtn = document.getElementById('openUserGuideBtn');
        if (guideBtn) guideBtn.classList.remove('hidden'); // 사용자 요청 2026-12-12: 설명은 모든 계정에 보임
        if (typeof syncSystemStatus === 'function') syncSystemStatus();
        if (mBtn) mBtn.classList.toggle('hidden', !allowed);
        if (mGrid) {
          mGrid.classList.toggle('grid-cols-7', allowed);
          mGrid.classList.toggle('grid-cols-6', !allowed);
        }
        if (!allowed) {
          const studioPanel = document.getElementById('tab-studio');
          if (studioPanel && !studioPanel.classList.contains('hidden')) {
            switchTab('essay');
          }
        } else {
          ensureStudioRooms();
          renderStudioUnivTabs();
          renderStudioChat();
        }
      }

      function renderStudioUnivTabs() {
        const listEl = document.getElementById('studioUnivRoomList');
        if (!listEl) return;
        ensureStudioRooms();
        const activeId = state.activeStudioUnivId || 'yonsei';
        const activeUniv = STUDIO_UNIVS.find(u => u.id === activeId) || STUDIO_UNIVS[0];
        const badge = document.getElementById('studioActiveUnivBadge');
        if (badge) badge.textContent = `${activeUniv.name} 채팅방`;

        listEl.innerHTML = STUDIO_UNIVS.map(u => {
          const count = Array.isArray(state.studioRooms[u.id]) ? state.studioRooms[u.id].length : 0;
          const isAct = u.id === activeId;
          return `<button type="button" class="studio-univ-btn px-3 py-1.5 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${isAct ? 'bg-purple-600 text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-purple-50 hover:text-purple-700'}" data-univ="${u.id}">
            <span>${u.name}</span>
            
          </button>`;
        }).join('');
      }

      function renderStudioChat() {
        const box = document.getElementById('studioChatMessages');
        if (!box) return;
        ensureStudioRooms();
        const activeId = state.activeStudioUnivId || 'yonsei';
        const activeUniv = STUDIO_UNIVS.find(u => u.id === activeId) || STUDIO_UNIVS[0];
        const chats = Array.isArray(state.studioRooms[activeId]) ? state.studioRooms[activeId] : [];
        if (chats.length === 0) {
          box.innerHTML = `<div class="text-center py-10 text-xs sm:text-sm text-slate-400 leading-relaxed"><strong>${activeUniv.name}</strong> 전용 논술 자료 제작 채팅방입니다.<br/>주제나 참고 출처를 입력하시면 ${activeUniv.name} 기출 스타일에 맞춰 제작됩니다.</div>`;
          return;
        }
        box.innerHTML = chats.map((m, idx) => {
          if (m.role === 'user') {
            return `<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-purple-600 text-white px-4 py-2.5 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed shadow-xs">${escapeHtml(m.text)}</div></div>`;
          }
          return `<div class="flex justify-start"><div class="max-w-[92%] rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-4 py-3 text-xs sm:text-sm text-slate-800 space-y-2 shadow-xs">
            <div class="whitespace-pre-wrap leading-relaxed">${escapeHtml(m.text)}</div>
            <div class="pt-1.5 border-t border-slate-100 flex flex-wrap gap-1.5">
              ${m.examPaper ? `<div class="w-full mb-1.5 rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold shrink-0">PDF</span>
                  <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml((m.examPaper.title || '모의논술_시험지') + '.pdf')}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  <button type="button" class="studio-download-pdf-btn px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[11px] font-bold text-white" data-idx="${idx}">PDF 파일 다운로드</button>
                  <button type="button" class="studio-open-paper-btn px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-[11px] font-bold text-white" data-idx="${idx}">시험지 미리보기</button>
                </div>
              </div>` : ''}
              <button type="button" class="studio-copy-btn px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700" data-idx="${idx}">내용 복사</button>
              <button type="button" class="studio-to-prompt-btn px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-700" data-idx="${idx}">첨삭 탭 제시문에 반영</button>
            </div>
          </div></div>`;
        }).join('');
        box.scrollTop = box.scrollHeight;
      }

      document.getElementById('studioUnivRoomList').addEventListener('click', (e) => {
        const btn = e.target.closest('.studio-univ-btn');
        if (!btn) return;
        state.activeStudioUnivId = btn.dataset.univ;
        saveState();
        renderStudioUnivTabs();
        renderStudioChat();
      });

      document.getElementById('studioClearChatBtn').addEventListener('click', () => {
        ensureStudioRooms();
        const activeId = state.activeStudioUnivId || 'yonsei';
        state.studioRooms[activeId] = [];
        saveState();
        renderStudioUnivTabs();
        renderStudioChat();
        showToast('현재 대학 채팅방 대화를 비웠습니다.');
      });

      let currentEssayPaperObj = null;
      function buildYonseiEssayPaperHtml(paper) {
        const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const serif = "'Noto Serif KR','Batang','바탕','Nanum Myeongjo',serif";
        const engSerif = "'Times New Roman','Noto Serif KR',Georgia,serif";
        const sans = "'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";
        const fmtParas = (txt, isEn) => String(txt || '').split(/\n+/).map(s => s.trim()).filter(Boolean)
          .map(s => `<p style="text-indent:1em;margin:0 0 4px 0;text-align:justify;line-height:1.68;font-family:${isEn ? engSerif : serif};font-size:${isEn ? '11.5px' : '11.8px'};">${esc(s)}</p>`).join('');

        const renderTable = (tb) => {
          if (!tb || !Array.isArray(tb.headers)) return '';
          const ths = tb.headers.map(h => `<th style="border:1px solid #111;padding:4px 6px;font-weight:700;background:#f8fafc;text-align:center;">${esc(h)}</th>`).join('');
          const trs = (tb.rows || []).map(r => `<tr>${(Array.isArray(r) ? r : []).map(c => `<td style="border:1px solid #111;padding:4px 6px;text-align:center;">${esc(c)}</td>`).join('')}</tr>`).join('');
          return `<div style="flex:1;min-width:220px;">
            <div style="font-family:${sans};font-size:11px;font-weight:700;text-align:center;margin-bottom:4px;">${esc(tb.title || '')}</div>
            <table style="width:100%;border-collapse:collapse;border:1px solid #111;font-family:${serif};font-size:10.5px;">
              <thead><tr>${ths}</tr></thead><tbody>${trs}</tbody>
            </table>
          </div>`;
        };

        const renderChart = (ch) => {
          if (!ch || !Array.isArray(ch.labels) || !Array.isArray(ch.values)) return '';
          const yMax = Math.max(10, Number(ch.yMax || Math.max(...ch.values.map(Number)) * 1.15));
          const W = 360, H = 155, padL = 34, padB = 28, padT = 14, padR = 12;
          const pW = W - padL - padR, pH = H - padT - padB;
          const step = pW / Math.max(1, ch.labels.length);
          const bw = Math.min(26, step * 0.5);
          let svg = `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H-padB}" stroke="#111" stroke-width="1"/>
            <line x1="${padL}" y1="${H-padB}" x2="${W-padR}" y2="${H-padB}" stroke="#111" stroke-width="1"/>`;
          [0, 20, 40, 60, 80, 100].filter(v => v <= yMax).forEach(v => {
            const y = H - padB - (v / yMax) * pH;
            svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W-padR}" y2="${y.toFixed(1)}" stroke="#cbd5e1" stroke-width="0.6"/>
              <text x="${padL-5}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="#111">${v}</text>`;
          });
          ch.labels.forEach((lb, i) => {
            const val = Number(ch.values[i] || 0);
            const bh = (val / yMax) * pH;
            const x = padL + i * step + (step - bw) / 2;
            const y = H - padB - bh;
            svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="#e2e8f0" stroke="#111" stroke-width="0.8"/>
              <text x="${(x+bw/2).toFixed(1)}" y="${(y-3).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="#111">${val}</text>
              <text x="${(x+bw/2).toFixed(1)}" y="${H-padB+13}" text-anchor="middle" font-size="8.5" fill="#111">${esc(lb)}</text>`;
          });
          return `<div style="margin:10px auto 4px auto;max-width:380px;">
            <div style="font-family:${sans};font-size:11px;font-weight:700;text-align:center;margin-bottom:3px;">${esc(ch.title || '')}</div>
            <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">${svg}</svg>
          </div>`;
        };

        const passages = Array.isArray(paper.passages) ? paper.passages : [];
        const p1Passages = passages.slice(0, 2);
        const p2Passages = passages.slice(2);

        const renderPassageItem = (p) => {
          const tbs = Array.isArray(p.tables) && p.tables.length
            ? `<div style="display:flex;flex-wrap:wrap;gap:14px;margin:10px 0;">${p.tables.map(renderTable).join('')}</div>`
            : '';
          const ch = p.chart ? renderChart(p.chart) : '';
          const fn = p.footnote ? `<div style="font-family:${serif};font-size:10px;color:#334155;margin-top:4px;">${esc(p.footnote)}</div>` : '';
          return `<div style="margin-bottom:12px;">
            <div style="font-family:${sans};font-weight:700;font-size:12px;margin-bottom:4px;">${esc(p.label || '')}</div>
            ${fmtParas(p.body || '', p.lang === 'en')}
            ${fn}${tbs}${ch}
          </div>`;
        };

        const qsHtml = (Array.isArray(paper.questions) ? paper.questions : []).map(q => {
          const boxHtml = q.extraBoxBody
            ? `<div style="margin:6px 0 6px 14px;border:1px solid #111;padding:8px 11px;">
                 <div style="font-family:${sans};font-size:11px;font-weight:700;text-align:center;margin-bottom:4px;">${esc(q.extraBoxTitle || '[지문 A]')}</div>
                 ${fmtParas(q.extraBoxBody, false)}
               </div>`
            : '';
          return `<div style="margin-bottom:9px;break-inside:avoid;">
            <div style="font-family:${serif};font-size:11.6px;line-height:1.62;text-align:justify;">
              <strong style="font-family:${sans};">${esc(q.label || '')}</strong> ${esc(q.stem || '')}
            </div>
            ${boxHtml}
          </div>`;
        }).join('');

        return `<div style="color:#111;">
          <div class="yonsei-page" style="width:210mm;max-width:100%;min-height:297mm;margin:0 auto 18px auto;background:#fff;padding:12mm 14mm;border:1px solid #cbd5e1;box-shadow:0 2px 10px rgba(15,23,42,0.06);box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;break-after:page;">
            <div>
              <div style="text-align:right;font-family:${sans};font-size:10px;color:#475569;margin-bottom:10px;">${esc(paper.collectionLabel || '2027학년도 연세대학교 대학별고사 자료집')}</div>
              <div style="text-align:center;font-family:${sans};font-size:19px;font-weight:800;letter-spacing:-0.02em;margin-bottom:14px;">${esc(paper.title || '연세대학교 수시모집 모의논술시험 문제 인문계열')}</div>
              <div style="display:flex;justify-content:flex-end;margin-bottom:14px;">
                <table style="border-collapse:collapse;font-family:${serif};font-size:9.5px;border:1px solid #111;">
                  <tr>
                    <td style="border:1px solid #111;padding:3px 5px;text-align:center;line-height:1.15;">모<br/>집<br/>단<br/>위</td>
                    <td style="border:1px solid #111;width:95px;"></td>
                    <td style="border:1px solid #111;padding:3px 5px;text-align:center;line-height:1.15;">수<br/>험<br/>번<br/>호</td>
                    <td style="border:1px solid #111;width:95px;"></td>
                    <td style="border:1px solid #111;padding:3px 5px;text-align:center;line-height:1.25;">성<br/><br/>명</td>
                    <td style="border:1px solid #111;width:85px;"></td>
                  </tr>
                </table>
              </div>
              <div style="border-top:1px solid #111;padding-top:8px;margin-bottom:5px;font-family:${sans};font-size:11px;font-weight:700;">※ 아래 제시문을 읽고 문제에 답하시오. (${esc(paper.totalScore || '총 100점')})</div>
              <div style="border:1px solid #111;padding:11px 13px;">
                ${p1Passages.map(renderPassageItem).join('')}
              </div>
            </div>
            <div style="text-align:center;font-family:${sans};font-size:10.5px;color:#334155;padding-top:8px;">2쪽 중 1쪽</div>
          </div>

          <div class="yonsei-page" style="width:210mm;max-width:100%;min-height:297mm;margin:0 auto;background:#fff;padding:12mm 14mm;border:1px solid #cbd5e1;box-shadow:0 2px 10px rgba(15,23,42,0.06);box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <div style="font-family:${serif};font-size:12px;letter-spacing:0.06em;color:#1e3a8a;margin-bottom:8px;">YONSEI UNIVERSITY</div>
              ${p2Passages.length ? `<div style="border:1px solid #111;padding:11px 13px;margin-bottom:12px;">${p2Passages.map(renderPassageItem).join('')}</div>` : ''}
              <div>${qsHtml}</div>
            </div>
            <div style="text-align:center;font-family:${sans};font-size:10.5px;color:#334155;padding-top:8px;">2쪽 중 2쪽</div>
          </div>
        </div>`;
      }

      function openEssayPaperModal(paper) {
        if (!paper) return;
        currentEssayPaperObj = paper;
        const m = document.getElementById('essayPaperModal');
        const body = document.getElementById('essayPaperModalBody');
        const title = document.getElementById('essayPaperModalTitle');
        if (title) title.textContent = paper.title || '연세대 양식 인문논술 시험지';
        if (body) body.innerHTML = buildYonseiEssayPaperHtml(paper);
        if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
      }

      const closeEssayPaperBtn = document.getElementById('closeEssayPaperModalBtn');
      if (closeEssayPaperBtn) {
        closeEssayPaperBtn.addEventListener('click', () => {
          const m = document.getElementById('essayPaperModal');
          if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
        });
      }
      const essayPaperPrintBtn = document.getElementById('essayPaperPrintBtn');
      if (essayPaperPrintBtn) {
        essayPaperPrintBtn.addEventListener('click', () => {
          const body = document.getElementById('essayPaperModalBody');
          if (!body || !body.innerHTML) return;
          const w = window.open('', '_blank');
          if (!w) return;
          w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${escapeHtml(currentEssayPaperObj ? currentEssayPaperObj.title : '인문논술 시험지')}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;800&family=Noto+Serif+KR:wght@400;600;700&display=swap" /><style>*{box-sizing:border-box;} html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;} .yonsei-page{border:none !important;box-shadow:none !important;margin:0 auto !important;} @media print { @page { size: A4 portrait; margin: 0; } }</style></head><body>${body.innerHTML}<script>(function(){var printed=false;function fitPages(){try{document.querySelectorAll('.kice-page').forEach(function(pg){var ch=pg.clientHeight;var sh=pg.scrollHeight;if(ch>0&&sh>ch+1){var ratio=Math.max(0.86,(ch-2)/sh);pg.style.zoom=ratio.toFixed(4);}});}catch(e){}}function go(){if(printed)return;printed=true;fitPages();setTimeout(function(){window.print();},120);}if(document.fonts&&document.fonts.ready){document.fonts.ready.then(function(){setTimeout(go,300);});}setTimeout(go,2200);})();<\/script>  <div id="essayPaperModal" class="fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
      <div class="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
        <div>
          <h3 id="essayPaperModalTitle" class="text-sm sm:text-base font-extrabold text-slate-900">연세대 양식 인문논술 시험지</h3>
          <p class="text-[11px] text-slate-500">2025학년도 연세대학교 수시모집 인문계열 시험지 틀을 그대로 반영했습니다.</p>
        </div>
        <div class="flex items-center gap-2">
          <button id="essayPaperCopyRichBtn" type="button" class="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition">시험지 서식 복사</button>
          <button id="essayPaperPrintBtn" type="button" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition">인쇄 · PDF 저장</button>
          <button id="closeEssayPaperModalBtn" type="button" class="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-600">닫기</button>
        </div>
      </div>
      <div id="essayPaperModalBody" class="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-100"></div>
    </div>
  </div>
</body></html>`);
          w.document.close();
        });
      }
      const essayPaperCopyRichBtn = document.getElementById('essayPaperCopyRichBtn');
      if (essayPaperCopyRichBtn) {
        essayPaperCopyRichBtn.addEventListener('click', async () => {
          const body = document.getElementById('essayPaperModalBody');
          if (!body) return;
          try {
            if (navigator.clipboard && window.ClipboardItem) {
              const htmlBlob = new Blob([body.innerHTML], { type: 'text/html' });
              const txtBlob = new Blob([body.innerText], { type: 'text/plain' });
              await navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': txtBlob })]);
            } else {
              await safeCopyText(body.innerText);
            }
            showToast('연세대 시험지 서식을 복사했습니다. 한글/워드에 그대로 붙여넣으세요!', 'success');
          } catch (err) {
            await safeCopyText(body.innerText);
            showToast('시험지 텍스트를 복사했습니다.', 'success');
          }
        });
      }
      const yonseiTplBtn = document.getElementById('studioYonseiTemplateBtn');
      if (yonseiTplBtn) {
        yonseiTplBtn.addEventListener('click', () => {
          const inp = document.getElementById('studioChatInput');
          if (!inp) return;
          inp.value = '2025학년도 연세대학교 수시모집 인문계열 논술시험 문제와 완전히 동일한 틀(제시문 가·나·다 영어+각주·라 도표 및 그래프, 문제 1-1·1-2 [지문 A]·2-1·2-2 수리논술 포함)로 새로운 주제의 모의논술 시험지 1세트를 출제해 줘.';
          document.getElementById('studioChatForm').requestSubmit();
        });
      }

      async function downloadEssayPaperPdf(paperObj) {
        if (!paperObj) return;
        if (typeof window.html2canvas === 'undefined' || typeof window.jspdf === 'undefined') {
          openEssayPaperModal(paperObj);
          showToast('시험지 창에서 인쇄 · PDF 저장을 눌러 저장해 주세요.', 'info');
          return;
        }
        showToast('논술 시험지 PDF 파일을 생성 중입니다...', 'info');
        const holder = document.createElement('div');
        holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:794px;background:#fff;z-index:-1;';
        holder.innerHTML = buildYonseiEssayPaperHtml(paperObj);
        document.body.appendChild(holder);
        try {
          if (document.fonts && document.fonts.ready) await document.fonts.ready;
          await new Promise(r => setTimeout(r, 150));
          const { jsPDF } = window.jspdf;
          const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
          const pages = Array.from(holder.querySelectorAll('.yonsei-page'));
          const targets = pages.length ? pages : [holder];
          for (let i = 0; i < targets.length; i++) {
            const cvs = await window.html2canvas(targets[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true });
            const imgData = cvs.toDataURL('image/jpeg', 0.95);
            const pdfW = 210;
            const pdfH = Math.min(297, (cvs.height * pdfW) / cvs.width);
            if (i > 0) pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
          }
          const safeTitle = String(paperObj.title || '모의논술_시험지').replace(/[\\/:*?"<>|]/g, '_');
          pdf.save(`${safeTitle}.pdf`);
          showToast('모의논술 시험지 PDF가 다운로드되었습니다.', 'success');
        } catch (err) {
          openEssayPaperModal(paperObj);
          showToast('직접 PDF 변환에 실패해 시험지 인쇄 창을 열었습니다.', 'warning');
        } finally {
          document.body.removeChild(holder);
        }
      }

      document.getElementById('studioChatMessages').addEventListener('click', async (e) => {
        const dlPdfBtn = e.target.closest('.studio-download-pdf-btn');
        if (dlPdfBtn) {
          const activeId = state.activeStudioUnivId || 'yonsei';
          const msg = (state.studioRooms && state.studioRooms[activeId] || [])[Number(dlPdfBtn.dataset.idx)];
          if (msg && msg.examPaper) await downloadEssayPaperPdf(msg.examPaper);
          return;
        }
        const openPaperBtn = e.target.closest('.studio-open-paper-btn');
        if (openPaperBtn) {
          const activeId = state.activeStudioUnivId || 'yonsei';
          const msg = (state.studioRooms && state.studioRooms[activeId] || [])[Number(openPaperBtn.dataset.idx)];
          if (msg && msg.examPaper) openEssayPaperModal(msg.examPaper);
          return;
        }
        const copyBtn = e.target.closest('.studio-copy-btn');
        if (copyBtn) {
          const activeId = state.activeStudioUnivId || 'yonsei';
          const msg = (state.studioRooms && state.studioRooms[activeId] || [])[Number(copyBtn.dataset.idx)];
          if (!msg) return;
          await safeCopyText(msg.text);
          showToast('제작된 논술 자료를 복사했습니다.', 'success');
          return;
        }
        const refBtn = e.target.closest('.studio-to-prompt-btn');
        if (refBtn) {
          const activeId = state.activeStudioUnivId || 'yonsei';
          const msg = (state.studioRooms && state.studioRooms[activeId] || [])[Number(refBtn.dataset.idx)];
          if (!msg) return;
          document.getElementById('promptSummaryOutput').value = msg.text;
          document.getElementById('promptSummaryBox').classList.remove('hidden');
          switchTab('essay');
          showToast('첨삭 탭 제시문·논제 요약란에 반영했습니다.', 'success');
        }
      });

      let studioAttachments = [];
      function renderStudioAttachments() {
        const box = document.getElementById('studioAttachPreview');
        if (!box) return;
        if (studioAttachments.length === 0) {
          box.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        box.classList.remove('hidden');
        box.innerHTML = studioAttachments.map((a, idx) => `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-800">
            <span>${escapeHtml(a.name)}</span>
            <button type="button" class="studio-rm-att text-purple-500 hover:text-rose-600 font-bold" data-idx="${idx}">×</button>
          </span>
        `).join('');
      }
      document.getElementById('studioFileInput').addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        for (const f of files) {
          if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
            if (f.size > 15 * 1024 * 1024) {
              showToast(`${f.name}: PDF는 15MB 이하만 첨부 가능합니다.`, 'warning');
              continue;
            }
            const reader = new FileReader();
            reader.onload = (ev) => {
              studioAttachments.push({ name: f.name, mimeType: 'application/pdf', dataUrl: ev.target.result });
              renderStudioAttachments();
            };
            reader.readAsDataURL(f);
          } else if (f.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = async (ev) => {
              const comp = await compressImageDataUrl(ev.target.result);
              studioAttachments.push({ name: f.name, mimeType: comp.mimeType, dataUrl: comp.dataUrl });
              renderStudioAttachments();
            };
            reader.readAsDataURL(f);
          }
        }
      });
      document.getElementById('studioAttachPreview').addEventListener('click', (e) => {
        const rm = e.target.closest('.studio-rm-att');
        if (!rm) return;
        studioAttachments.splice(Number(rm.dataset.idx), 1);
        renderStudioAttachments();
      });

      document.getElementById('studioChatForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (window._studioSending) {
          showToast('이전 응답이 완료될 때까지 잠시 기다려 주세요.', 'warning');
          return;
        }
        if (!isJace48()) {
          showToast('jace48 계정에서만 사용할 수 있습니다.', 'warning');
          return;
        }
        ensureStudioRooms();
        const activeId = state.activeStudioUnivId || 'yonsei';
        const activeUniv = STUDIO_UNIVS.find(u => u.id === activeId) || STUDIO_UNIVS[0];
        const inp = document.getElementById('studioChatInput');
        let textVal = inp.value.trim();
        if (!textVal && studioAttachments.length === 0) return;
        if (!textVal && studioAttachments.length > 0) {
          textVal = '첨부한 자료를 읽고 핵심 내용·문체·출제 포인트를 학습 및 정리해 줘.';
        }
        const pendingAtts = [...studioAttachments];
        const attLabel = pendingAtts.length ? `\n[첨부 자료: ${pendingAtts.map(a => a.name).join(', ')}]` : '';

        state.studioRooms[activeId] = state.studioRooms[activeId] || [];
        state.studioRooms[activeId].push({ role: 'user', text: textVal + attLabel });
        inp.value = '';
        studioAttachments = [];
        renderStudioAttachments();
        renderStudioUnivTabs();
        renderStudioChat();

        window._studioSending = true;
        const sendBtn = document.getElementById('studioSendBtn');
        const tmplBtn = document.getElementById('studioYonseiTemplateBtn');
        sendBtn.disabled = true;
        inp.disabled = true;
        if (tmplBtn) tmplBtn.disabled = true;
        let studioSec = 0;
        sendBtn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>응답 중 (0초)...</span>';
        safeIcons();
        const studioTimer = setInterval(() => {
          studioSec++;
          const sp = sendBtn.querySelector('span');
          if (sp) sp.textContent = `응답 중 (${studioSec}초)...`;
        }, 1000);

        const sourceRef = '';

        let replyText = '';
        if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
          try {
            const r = await fetch('/api/essay-studio-chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: currentUserId,
                targetUniv: activeUniv.name,
                univMeta: activeUniv.meta,
                messages: state.studioRooms[activeId],
                sourceRef,
                attachments: pendingAtts
              })
            });
            const d = await r.json().catch(() => ({}));
            var receivedExamPaper = null;
            if (r.ok && d.ok && d.reply) {
              replyText = d.reply;
              if (d.examPaper) receivedExamPaper = d.examPaper;
            } else {
              replyText = `[생성 오류] ${d.reason || 'HTTP ' + r.status}`;
              recordDebugLog('ERROR', '논술 자료 제작', d.reason || ('HTTP ' + r.status));
            }
          } catch (err) {
            replyText = `[연결 오류] ${err.message || err}`;
            recordDebugLog('ERROR', '논술 자료 제작', err.message || err);
          }
        } else {
          replyText = '이 기능은 Render 서버 주소로 접속해 jace48로 로그인했을 때 AI API와 연동되어 작동합니다.';
        }

        clearInterval(studioTimer);
        window._studioSending = false;
        state.studioRooms[activeId].push({ role: 'model', text: replyText, examPaper: (typeof receivedExamPaper !== 'undefined' ? receivedExamPaper : null) });
        saveState();
        renderStudioUnivTabs();
        renderStudioChat();
        sendBtn.disabled = false;
        inp.disabled = false;
        if (tmplBtn) tmplBtn.disabled = false;
        sendBtn.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i><span>전송</span>';
        safeIcons();
      });


      // Notices + jace48 Dev Settings + Maintenance + Heartbeat
      let cachedNotices = [];
      let pendingDeleteAccountId = '';

      function getSeenNoticeIds() {
        try {
          const raw = safeGetItem('tutor_seen_notices_' + (currentUserId || 'anon'));
          const arr = JSON.parse(raw || '[]');
          return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
      }

      function markNoticesSeen(ids) {
        const cur = new Set(getSeenNoticeIds());
        (ids || []).forEach(id => { if (id) cur.add(id); });
        safeSetItem('tutor_seen_notices_' + (currentUserId || 'anon'), JSON.stringify(Array.from(cur)));
        updateNoticeUnreadDot();
      }

      function updateNoticeUnreadDot() {
        const dot = document.getElementById('noticeUnreadDot');
        if (!dot) return;
        const lastClicked = Number(safeGetItem('tutor_notice_last_clicked_at') || 0);
        const latestNoticeMs = cachedNotices.reduce((mx, n) => {
          const ts = Date.parse((n && (n.updatedAt || n.createdAt)) || '') || 0;
          return Math.max(mx, ts);
        }, 0);
        const hasUnread = cachedNotices.length > 0 && (latestNoticeMs > 0 ? lastClicked < latestNoticeMs : !lastClicked);
        dot.classList.toggle('hidden', !hasUnread);
      }

      function showNoticesListView() {
        document.getElementById('noticeDetailView').classList.add('hidden');
        document.getElementById('noticesListView').classList.remove('hidden');
      }

      function showNoticeDetailView(notice) {
        if (!notice) return;
        document.getElementById('noticeDetailTitle').textContent = notice.title || '';
        document.getElementById('noticeDetailTime').textContent = (notice.createdAt || '') + (notice.updatedAt ? ` (수정: ${notice.updatedAt})` : '');
        document.getElementById('noticeDetailBody').textContent = notice.body || '';
        document.getElementById('noticesListView').classList.add('hidden');
        document.getElementById('noticeDetailView').classList.remove('hidden');
        markNoticesSeen([notice.id]);
      }

      async function fetchNotices() {
        if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
          try {
            const r = await fetch('/api/notices');
            if (r.ok) {
              const d = await r.json();
              if (d && d.ok && Array.isArray(d.notices)) cachedNotices = d.notices;
            }
          } catch (e) {}
        } else {
          try { cachedNotices = JSON.parse(safeGetItem('tutor_local_notices_v1') || '[]'); } catch (e) { cachedNotices = []; }
        }
        updateNoticeUnreadDot();
      }

      function renderNoticesList() {
        const listEl = document.getElementById('noticesList');
        const writeBtn = document.getElementById('toggleWriteNoticeBtn');
        if (writeBtn) writeBtn.classList.toggle('hidden', !isJace48());
        if (!cachedNotices.length) {
          listEl.innerHTML = '<div class="py-12 text-center text-sm text-slate-400">등록된 공지사항이 없습니다.</div>';
          return;
        }
        listEl.innerHTML = cachedNotices.map(n => `
          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 hover:border-indigo-300 transition">
            <div class="flex items-start justify-between gap-2">
              <button type="button" class="notice-toggle-btn text-left flex-1 min-w-0" data-id="${escapeHtml(n.id)}">
                <div class="text-sm sm:text-base font-bold text-slate-900 hover:text-indigo-700">${escapeHtml(n.title)}</div>
                <div class="text-[11px] text-slate-500 mt-1">${escapeHtml(n.createdAt)}${n.updatedAt ? ` (수정: ${escapeHtml(n.updatedAt)})` : ''}</div>
              </button>
              ${isJace48() ? `
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" class="edit-notice-btn px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-xs font-semibold text-indigo-700" data-id="${escapeHtml(n.id)}">수정</button>
                  <button type="button" class="del-notice-btn px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-600" data-id="${escapeHtml(n.id)}">삭제</button>
                </div>` : ''}
            </div>
          </div>
        `).join('');
      }

      const noticesModal = document.getElementById('noticesModal');
      const closeNoticesModal = () => {
        noticesModal.classList.add('hidden');
        noticesModal.classList.remove('flex');
        showNoticesListView();
      };
      document.getElementById('openNoticesBtn').addEventListener('click', async () => {
        safeSetItem('tutor_notice_last_clicked_at', String(Date.now()));
        const dot = document.getElementById('noticeUnreadDot');
        if (dot) dot.classList.add('hidden');
        await fetchNotices();
        markNoticesSeen(cachedNotices.map(n => n.id));
        showNoticesListView();
        renderNoticesList();
        noticesModal.classList.remove('hidden');
        noticesModal.classList.add('flex');
      });
      document.getElementById('closeNoticesBtn').addEventListener('click', closeNoticesModal);
      document.getElementById('closeNoticesDetailBtn').addEventListener('click', closeNoticesModal);
      document.getElementById('noticeDetailBackBtn').addEventListener('click', () => {
        showNoticesListView();
        renderNoticesList();
      });
      document.getElementById('toggleWriteNoticeBtn').addEventListener('click', () => {
        document.getElementById('editNoticeId').value = '';
        document.getElementById('noticeTitleInput').value = '';
        document.getElementById('noticeBodyInput').value = '';
        document.getElementById('submitNoticeBtn').textContent = '등록하기';
        document.getElementById('writeNoticeForm').classList.toggle('hidden');
      });
      document.getElementById('cancelWriteNoticeBtn').addEventListener('click', () => {
        document.getElementById('writeNoticeForm').classList.add('hidden');
      });
      document.getElementById('writeNoticeForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!isJace48()) return;
        const editId = document.getElementById('editNoticeId').value;
        const title = document.getElementById('noticeTitleInput').value.trim();
        const body = document.getElementById('noticeBodyInput').value.trim();
        if (!title || !body) return;
        if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
          const url = editId ? `/api/notices/${encodeURIComponent(editId)}` : '/api/notices';
          const method = editId ? 'PUT' : 'POST';
          const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUserId, title, body }) });
          if (r.ok) { const d = await r.json(); if (d.notices) cachedNotices = d.notices; }
        } else {
          const now = new Date();
          const pad = (x) => String(x).padStart(2, '0');
          const ts = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
          if (editId) {
            const t = cachedNotices.find(x => x.id === editId);
            if (t) { t.title = title; t.body = body; t.updatedAt = ts; }
          } else {
            cachedNotices.unshift({ id: 'n-' + Date.now(), title, body, createdAt: ts, updatedAt: '' });
          }
          safeSetItem('tutor_local_notices_v1', JSON.stringify(cachedNotices));
        }
        document.getElementById('writeNoticeForm').classList.add('hidden');
        renderNoticesList();
        showToast(editId ? '공지사항을 수정했습니다.' : '공지사항을 등록했습니다.', 'success');
      });
      document.getElementById('noticesList').addEventListener('click', async (e) => {
        const tog = e.target.closest('.notice-toggle-btn');
        if (tog) {
          const targetNotice = cachedNotices.find(n => n.id === tog.dataset.id);
          if (targetNotice) showNoticeDetailView(targetNotice);
          return;
        }
        const editBtn = e.target.closest('.edit-notice-btn');
        if (editBtn && isJace48()) {
          const target = cachedNotices.find(n => n.id === editBtn.dataset.id);
          if (!target) return;
          document.getElementById('editNoticeId').value = target.id;
          document.getElementById('noticeTitleInput').value = target.title;
          document.getElementById('noticeBodyInput').value = target.body;
          document.getElementById('submitNoticeBtn').textContent = '수정 저장';
          document.getElementById('writeNoticeForm').classList.remove('hidden');
          return;
        }
        const delBtn = e.target.closest('.del-notice-btn');
        if (delBtn && isJace48()) {
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            const r = await fetch(`/api/notices/${encodeURIComponent(delBtn.dataset.id)}?userId=${encodeURIComponent(currentUserId)}`, { method: 'DELETE' });
            if (r.ok) { const d = await r.json(); if (d.notices) cachedNotices = d.notices; }
          } else {
            cachedNotices = cachedNotices.filter(n => n.id !== delBtn.dataset.id);
            safeSetItem('tutor_local_notices_v1', JSON.stringify(cachedNotices));
          }
          renderNoticesList();
          showToast('공지사항을 삭제했습니다.');
        }
      });

      // jace48 Dev Settings + Dev Mode + Maintenance

      // Floating Suggestion Box + Gemini Review
      const suggestionModal = document.getElementById('suggestionModal');
      async function loadAdminSuggestions() {
        const box = document.getElementById('adminSuggestionsBox');
        const listEl = document.getElementById('adminSuggestionsList');
        if (!isJace48() || typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) {
          if (box) box.classList.add('hidden');
          return;
        }
        box.classList.remove('hidden');
        listEl.innerHTML = '<div class="text-xs text-slate-400 py-3 text-center">불러오는 중...</div>';
        try {
          const r = await fetch(`/api/admin/suggestions?userId=${encodeURIComponent(currentUserId)}`);
          const d = await r.json();
          const items = (d && Array.isArray(d.suggestions)) ? d.suggestions : [];
          if (!items.length) {
            listEl.innerHTML = '<div class="text-xs text-slate-400 py-3 text-center">접수된 건의사항이 없습니다.</div>';
            return;
          }
          listEl.innerHTML = items.map(s => `
            <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
              <div class="flex items-center justify-between text-[11px] text-slate-500">
                <span class="font-bold text-indigo-700">[${escapeHtml(s.category)}] ${escapeHtml(s.userId)}</span>
                <span>${escapeHtml(s.createdAt)}</span>
              </div>
              <p class="text-slate-800 whitespace-pre-wrap">${escapeHtml(s.content)}</p>
            </div>
          `).join('');
        } catch (e) {
          listEl.innerHTML = '<div class="text-xs text-rose-500 py-3 text-center">불러오지 못했습니다.</div>';
        }
      }
      // 개발 현황 · 업데이트 소식 (v212): /changelog.json을 읽어 보여 주고, 여기서 바로 건의 창을 엶
      (function setupDevStatus() {
        const modal = document.getElementById('devStatusModal');
        const body = document.getElementById('devStatusBody');
        const openBtn = document.getElementById('openDevStatusBtn');
        if (!modal || !body || !openBtn) return;
        const show = (on) => { modal.classList.toggle('hidden', !on); modal.classList.toggle('flex', on); };
        const list = (arr) => (arr || []).map(t => `<li class="leading-relaxed">${escapeHtml(String(t))}</li>`).join('');
        openBtn.addEventListener('click', async () => {
          show(true);
          body.innerHTML = '<div class="text-xs text-slate-400 py-6 text-center">불러오는 중...</div>';
          try {
            const r = await fetch('/changelog.json', { cache: 'no-store' });
            const d = await r.json();
            const cur = window.__SM_APP_VERSION || '';
            body.innerHTML = `
              <div class="text-xs text-slate-500">지금 버전: <strong class="text-slate-800">${escapeHtml(cur)}</strong></div>
              ${(d.known && d.known.length) ? `<div class="rounded-xl border border-amber-200 bg-amber-50 p-3"><div class="text-xs font-bold text-amber-800 mb-1">알려진 문제</div><ul class="list-disc pl-4 text-xs text-amber-800 space-y-0.5">${list(d.known)}</ul></div>` : ''}
              ${(d.next && d.next.length) ? `<div class="rounded-xl border border-slate-200 bg-slate-50 p-3"><div class="text-xs font-bold text-slate-800 mb-1">다음 계획</div><ul class="list-disc pl-4 text-xs text-slate-600 space-y-0.5">${list(d.next)}</ul></div>` : ''}
              <div class="space-y-3">${(d.versions || []).map(v => `
                <div>
                  <div class="flex items-baseline gap-2"><span class="text-sm font-bold text-slate-900">${escapeHtml(String(v.v || ''))}</span><span class="text-xs text-slate-400">${escapeHtml(String(v.date || ''))}</span></div>
                  <ul class="list-disc pl-4 text-xs text-slate-600 space-y-0.5 mt-1">${list(v.items)}</ul>
                </div>`).join('')}</div>`;
          } catch (e) {
            body.innerHTML = '<div class="text-xs text-rose-500 py-6 text-center">불러오지 못했어요. 잠시 후 다시 열어 주세요.</div>';
          }
        });
        document.getElementById('closeDevStatusBtn').addEventListener('click', () => show(false));
        modal.addEventListener('click', (e) => { if (e.target === modal) show(false); });
        document.getElementById('devStatusSuggestBtn').addEventListener('click', () => {
          show(false);
          const sb = document.getElementById('openSuggestionBtn');
          if (sb) sb.click();
        });
      })();
      document.getElementById('openSuggestionBtn').addEventListener('click', () => {
        document.getElementById('suggestionWarningBox').classList.add('hidden');
        suggestionModal.classList.remove('hidden');
        suggestionModal.classList.add('flex');
        loadAdminSuggestions();
      });
      document.getElementById('closeSuggestionBtn').addEventListener('click', () => {
        suggestionModal.classList.add('hidden');
        suggestionModal.classList.remove('flex');
      });
      document.getElementById('suggestionForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const category = document.getElementById('suggestionCategory').value;
        const contentEl = document.getElementById('suggestionContentInput');
        const content = contentEl.value.trim();
        const warnBox = document.getElementById('suggestionWarningBox');
        const submitBtn = document.getElementById('submitSuggestionBtn');
        warnBox.classList.add('hidden');
        if (content.length < 5) {
          warnBox.textContent = '건의 내용을 5자 이상 구체적으로 작성해 주세요.';
          warnBox.classList.remove('hidden');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = '검토 및 전송 중...';
        try {
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            const r = await fetch('/api/suggestions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId: currentUserId || 'guest', category, content })
            });
            const d = await r.json();
            if (!d.ok) {
              warnBox.textContent = d.reason || '장난스럽거나 무의미한 건의는 접수할 수 없습니다. 다시 작성해 주세요.';
              warnBox.classList.remove('hidden');
              contentEl.focus();
              return;
            }
          }
          contentEl.value = '';
          if (isJace48()) await loadAdminSuggestions();
          else {
            suggestionModal.classList.add('hidden');
            suggestionModal.classList.remove('flex');
          }
          showToast('건의사항이 정상적으로 접수되었습니다.', 'success');
        } catch (err) {
          warnBox.textContent = '전송 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
          warnBox.classList.remove('hidden');
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = '건의 보내기';
        }
      });

      const userGuideModal = document.getElementById('userGuideModal');
      document.getElementById('openUserGuideBtn').addEventListener('click', () => switchTab('guide'));
      const _guideMore = document.getElementById('guideMoreBtn');
      if (_guideMore) _guideMore.addEventListener('click', () => {
        userGuideModal.classList.remove('hidden');
        userGuideModal.classList.add('flex');
      });
      document.getElementById('closeUserGuideBtn').addEventListener('click', () => {
        userGuideModal.classList.add('hidden');
        userGuideModal.classList.remove('flex');
      });

      const devSettingsModal = document.getElementById('devSettingsModal');
      const devModeModal = document.getElementById('devModeModal');
      const confirmDelAccModal = document.getElementById('confirmDeleteAccountModal');
      const otherErrorsModal = document.getElementById('otherErrorsModal');
      // Auto-save in-progress typing drafts across refresh (without losing unsaved text)
      const DRAFT_FIELDS = ['essayTitleInput', 'studentEssayInput', 'teacherFeedbackInput', 'promptNoteInput', 'promptSummaryOutput', 'smsMessageInput', 'studioChatInput'];
      function getDraftStorageKey() {
        return 'tutor_draft_inputs_' + (currentUserId || 'anon');
      }
      function saveDraftInputs() {
        try {
          const obj = {};
          DRAFT_FIELDS.forEach(id => {
            const el = document.getElementById(id);
            if (el) obj[id] = el.value || '';
          });
          if (typeof passageImages !== 'undefined' && Array.isArray(passageImages)) obj._passageImages = passageImages;
          if (typeof guideImages !== 'undefined' && Array.isArray(guideImages)) obj._guideImages = guideImages;
          const serialized = JSON.stringify(obj);
          if (serialized.length < 3500000) {
            window.localStorage.setItem(getDraftStorageKey(), serialized);
          } else {
            delete obj._passageImages;
            delete obj._guideImages;
            window.localStorage.setItem(getDraftStorageKey(), JSON.stringify(obj));
          }
        } catch (e) {}
      }
      function restoreDraftInputs() {
        try {
          const raw = window.localStorage.getItem(getDraftStorageKey());
          if (!raw) return;
          const obj = JSON.parse(raw);
          if (!obj || typeof obj !== 'object') return;
          DRAFT_FIELDS.forEach(id => {
            const el = document.getElementById(id);
            if (el && typeof obj[id] === 'string' && obj[id] && !el.value) {
              el.value = obj[id];
            }
          });
          if (Array.isArray(obj._passageImages) && obj._passageImages.length && typeof passageImages !== 'undefined' && passageImages.length === 0) {
            passageImages = obj._passageImages;
            if (typeof renderImagePreviews === 'function') renderImagePreviews(passageImages, 'passageImgPreview');
          }
          if (Array.isArray(obj._guideImages) && obj._guideImages.length && typeof guideImages !== 'undefined' && guideImages.length === 0) {
            guideImages = obj._guideImages;
            if (typeof renderImagePreviews === 'function') renderImagePreviews(guideImages, 'guideImgPreview');
          }
          if (obj.promptSummaryOutput && document.getElementById('promptSummaryBox')) {
            document.getElementById('promptSummaryBox').classList.remove('hidden');
          }
          if (typeof updateEssayInputStats === 'function') updateEssayInputStats();
        } catch (e) {}
      }
      const quickSaveBtn = document.getElementById('quickSaveAllBtn');
      if (quickSaveBtn) {
        quickSaveBtn.addEventListener('click', () => {
          saveDraftInputs();
          if (typeof saveState === 'function') saveState();
          showToast('현재까지 작성한 글과 올린 자료가 저장되었습니다.', 'success');
        });
      }
      function clearEssayDraftInputs() {
        try {
          const raw = window.localStorage.getItem(getDraftStorageKey());
          const obj = raw ? JSON.parse(raw) : {};
          ['essayTitleInput', 'studentEssayInput', 'teacherFeedbackInput', 'promptNoteInput', 'promptSummaryOutput'].forEach(k => { delete obj[k]; });
          window.localStorage.setItem(getDraftStorageKey(), JSON.stringify(obj));
        } catch (e) {}
      }
      DRAFT_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', saveDraftInputs);
      });
      setInterval(() => {
        if (!currentUserId) return;
        try {
          saveDraftInputs();
          if (typeof saveState === 'function') saveState();
        } catch (e) {}
      }, 7000);

      let maintenanceOn = false;
      let maintenanceStatus = 'idle';

