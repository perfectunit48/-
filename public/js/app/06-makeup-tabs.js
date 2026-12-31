    function mpDropFor(stu, absId) {
      if (stu && Array.isArray(stu.makeups) && absId) stu.makeups = stu.makeups.filter(p => p && p.absId !== absId);
    }
    function mpWeekDates() {
      const now = new Date();
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
      const out = {};
      TD_WEEK_ORDER.forEach((d, i) => { out[d] = tdLocalDate(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)); });
      return out;
    }
    let _mpCtx = null;
    function openMakeupPlan(stuId, absId) {
      const stu = (state.students || []).find(s => s.id === stuId);
      if (!stu) return;
      const abs = mkInfo(stu).free.find(a => a.id === absId);
      if (!abs) { showToast('보강할 결석이 없어요.', 'warning'); return; }
      const plan = mpPlans(stu).find(p => p.absId === absId);
      _mpCtx = { stuId, absId };
      document.getElementById('mpWhat').textContent = `${stu.name} · ${apMd(abs.date)} 결석분`;
      const dEl = document.getElementById('mpDate');
      dEl.min = abs.date;
      dEl.value = plan ? plan.date : '';
      const lesson = tdLessons(stu)[0];
      document.getElementById('mpTime').value = plan ? (plan.time || '') : ((abs.time) || (lesson && lesson.t) || '');
      document.getElementById('mpCancelBtn').classList.toggle('hidden', !plan);
      tdOpenModal('makeupPlanModal');
    }
    function saveMakeupPlan(cancel) {
      if (!_mpCtx) return;
      const stu = (state.students || []).find(s => s.id === _mpCtx.stuId);
      if (!stu) return;
      const abs = mkInfo(stu).free.find(a => a.id === _mpCtx.absId);
      if (!abs) { tdCloseModal('makeupPlanModal'); return; }
      const date = document.getElementById('mpDate').value;
      if (!cancel) {
        if (!date) { showToast('보강 날짜를 골라 주세요.', 'warning'); return; }
        if (date < abs.date) { showToast('보강은 결석한 날 뒤로 잡아 주세요.', 'warning'); return; }
        const _te = smTimeErr(document.getElementById('mpTime').value); if (_te) { showToast(_te, 'warning'); return; }
      }
      mpDropFor(stu, abs.id);
      if (!cancel) {
        if (!Array.isArray(stu.makeups)) stu.makeups = [];
        stu.makeups.push({ id: 'mp-' + Date.now(), absId: abs.id, date, time: document.getElementById('mpTime').value.trim().slice(0, 30) });
      }
      saveState(); smCalFlush();
      tdCloseModal('makeupPlanModal');
      renderScheduleTab();
      renderTodayTab();
      showToast(cancel ? '잡은 보강 날짜를 취소했어요.' : `${stu.name} 학생 보강을 ${apMd(document.getElementById('mpDate').value)}로 잡았어요.`, 'success');
    }
    function renderMakeupPlanList() {
      const box = document.getElementById('makeupPlanList');
      if (!box) return;
      const today = tdLocalDate();
      const rows = [];
      (state.students || []).forEach(s => {
        const plans = mpPlans(s);
        mkInfo(s).free.forEach(a => rows.push({ s, a, p: plans.find(p => p.absId === a.id) }));
      });
      if (!rows.length) { box.innerHTML = '<p class="ap-empty">보강할 결석이 없어요.</p>'; return; }
      box.innerHTML = `<div class="ap-rows">${rows.map(({ s, a, p }) => {
        const late = p && p.date < today;
        const tag = p
          ? `<span class="ap-tag ${late ? 'is-due' : 'is-tint'}">${apMd(p.date)}${p.time ? ' ' + escapeHtml(p.time) : ''} ${late ? '지남' : '보강 예정'}</span>`
          : '<span class="ap-tag is-soon">날짜 안 잡음</span>';
        return `<div class="ap-row">
            <div class="flex-1 min-w-0">
              <div class="ap-row-t truncate">${escapeHtml(s.name)} · ${apMd(a.date)} 결석분</div>
              <div class="ap-row-sub">${tag}${a.memo ? `<span>${escapeHtml(a.memo)}</span>` : ''}</div>
            </div>
            <button type="button" data-mp-stu="${escapeHtml(s.id)}" data-mp-abs="${escapeHtml(a.id)}" class="shrink-0 px-3 py-1.5 rounded-lg ${p ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-indigo-600 hover:bg-indigo-700 text-white'} text-xs font-semibold">${p ? '바꾸기' : '날짜 잡기'}</button>
          </div>`;
      }).join('')}</div>`;
      box.querySelectorAll('[data-mp-stu]').forEach(b => b.onclick = () => openMakeupPlan(b.dataset.mpStu, b.dataset.mpAbs));
    }
    var _lrPlanAbs = '';
    // 메뉴 정리 (2026-12-12): 선생님이 안 쓰는 메뉴를 꺼 둠. state.hiddenTabs 에 저장(다른 기기와 함께 맞춰짐)
    // v292: 진도·과제는 메뉴 하나로 합침(위쪽 '진도 | 과제' 버튼으로 오감) → 숨기기도 같이
    const SM_TOGGLE_TABS = [['schedule', '시간표'], ['progress', '진도·과제'], ['attendance', '출결'], ['sms', '학부모 문자'], ['consult', '상담'], ['tuition', '수업료'], ['exams', '기출'], ['guides', '모집요강'], ['guide', '설명']];
    function smHiddenTabs() { return Array.isArray(state && state.hiddenTabs) ? state.hiddenTabs.filter(t => SM_TOGGLE_TABS.some(x => x[0] === t)) : []; }
    function applyHiddenTabs() {
      const hid = smHiddenTabs();
      if (hid.includes('progress')) hid.push('homework');
      let st = document.getElementById('smHiddenTabsStyle');
      if (!st) { st = document.createElement('style'); st.id = 'smHiddenTabsStyle'; document.head.appendChild(st); }
      st.textContent = hid.map(t => `.tab-btn[data-tab="${t}"],.mobile-tab-btn[data-tab="${t}"],#mobileBottomNavGrid [data-tab="${t}"],[data-seg-tab="${t}"]`).join(',') + (hid.length ? '{display:none!important}' : '');
      // 아래 메뉴가 모두 꺼진 묶음 제목도 숨김
      document.querySelectorAll('#appMain .ap-side-h, #mobileMoreModal .ap-more-h').forEach(h => {
        let n = h.nextElementSibling, any = false;
        while (n && !n.classList.contains('ap-side-h') && !n.classList.contains('ap-more-h')) {
          if (n.dataset && n.dataset.tab && !n.classList.contains('hidden') && !hid.includes(n.dataset.tab)) any = true;
          n = n.nextElementSibling;
        }
        h.style.display = any ? '' : 'none';
      });
      const list = document.getElementById('menuToggleList');
      if (list) {
        list.innerHTML = SM_TOGGLE_TABS.map(([k, label]) => `<label class="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"><input type="checkbox" data-menu-toggle="${k}" ${hid.includes(k) ? '' : 'checked'} class="w-4 h-4 accent-violet-600" />${label}</label>`).join('');
        list.querySelectorAll('[data-menu-toggle]').forEach(cb => cb.onchange = () => {
          const k = cb.dataset.menuToggle;
          const cur = smHiddenTabs().filter(t => t !== k);
          if (!cb.checked) cur.push(k);
          state.hiddenTabs = cur;
          saveState();
          applyHiddenTabs();
          const act = document.querySelector('.tab-panel:not(.hidden)');
          if (act && act.id === 'tab-' + k && !cb.checked) switchTab('today');
          showToast(cb.checked ? `${cb.parentElement.textContent.trim()} 메뉴를 다시 보여요.` : `${cb.parentElement.textContent.trim()} 메뉴를 숨겼어요.`, 'info');
        });
      }
    }
    function switchTab(tabName) {
      const _stu = (typeof getActiveStudent === 'function') ? getActiveStudent() : null;
      const _isKor = Boolean(_stu && String(_stu.subject || '').includes('국어'));
      const _isJace = (typeof currentUserId !== 'undefined' && String(currentUserId || '').trim() === 'jace48');
      if (tabName === 'studio' && window.innerWidth < 768) {
        if (typeof showToast === 'function') showToast('자료 제작 기능은 PC 또는 태블릿에서 이용해 주세요.', 'warning');
        tabName = _isKor ? 'history' : 'essay';
      }
      if (tabName === 'studio' && !_isJace) {
        tabName = _isKor ? 'history' : 'essay';
      }
      document.querySelectorAll('.tab-btn, .mobile-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName || String(btn.dataset.tabAlso || '').split(',').includes(tabName));
      });
      document.querySelectorAll('[data-seg-tab]').forEach(b => { const on = b.dataset.segTab === tabName; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
      });
      if (tabName === 'history') renderHistoryTab();
      if (tabName === 'progress') renderProgressTab();
      if (tabName === 'homework' && typeof renderHomeworkTab === 'function') renderHomeworkTab();
      if (tabName === 'attendance') renderAttendanceTab();
      if (tabName === 'sms') renderSmsTab('feedback');
      if (tabName === 'today') renderTodayTab();
      if (tabName === 'consult') renderConsultTab();
      if (tabName === 'tuition') renderTuitionTab();
      if (tabName === 'schedule') renderScheduleTab();
      const _moreBtn = document.getElementById('mobileMoreBtn');
      if (_moreBtn) _moreBtn.classList.toggle('active', ['essay', 'history', 'progress', 'homework', 'exams', 'guides', 'consult', 'tuition', 'guide'].includes(tabName));
    }

    // v292: 진도·과제 위쪽 '진도 | 과제' 버튼
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-seg-tab]'); if (b) switchTab(b.dataset.segTab); });
    // v292: 더보기의 '앱 · 도움' 칸은 위쪽 버튼을 대신 눌러 줌(휴대폰에선 위쪽 버튼을 숨김). 관리자 전용 버튼은 원래 버튼이 보일 때만
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('#mobileMoreBtn')) {
        document.querySelectorAll('[data-more-proxy]').forEach(p => { const o = document.getElementById(p.dataset.moreProxy); p.classList.toggle('hidden', !o || o.classList.contains('hidden')); });
      }
      const p = e.target.closest && e.target.closest('[data-more-proxy]');
      if (!p) return;
      const close = document.getElementById('closeMobileMoreBtn'); if (close) close.click();
      const o = document.getElementById(p.dataset.moreProxy); if (o) setTimeout(() => o.click(), 30);
    }, true);

    function updateSubjectExamMode() {
      const stu = (typeof getActiveStudent === 'function') ? getActiveStudent() : null;
      const isKor = Boolean(stu && String(stu.subject || '').includes('국어'));
      const isJace = (typeof currentUserId !== 'undefined' && String(currentUserId || '').trim() === 'jace48');
      const dEssBtn = document.getElementById('desktopEssayTabBtn');
      const mEssBtn = document.getElementById('mobileEssayTabBtn');
      if (dEssBtn) {
        dEssBtn.classList.toggle('hidden', isKor);
        dEssBtn.style.display = isKor ? 'none' : '';
      }
      if (mEssBtn) {
        mEssBtn.classList.toggle('hidden', isKor);
        mEssBtn.style.display = isKor ? 'none' : '';
      }
      const hideKorStudio = !isJace; // 사용자 요청 2026-12-12: 국어·논술 모두 자료 제작은 jace48만
      document.querySelectorAll('.tab-btn[data-tab="studio"], .mobile-tab-btn[data-tab="studio"]').forEach(btn => {
        btn.classList.toggle('hidden', hideKorStudio);
        btn.style.display = hideKorStudio ? 'none' : '';
      });
      const tabStudio = document.getElementById('tab-studio');
      if (hideKorStudio && tabStudio && !tabStudio.classList.contains('hidden') && typeof switchTab === 'function') {
        switchTab('history');
      }
      const mGrid = document.getElementById('mobileBottomNavGrid');
      if (mGrid) {
        const visTabs = Array.from(mGrid.querySelectorAll('.mobile-tab-btn')).filter(b => !b.classList.contains('hidden') && b.style.display !== 'none').length;
        mGrid.style.gridTemplateColumns = `repeat(${Math.max(1, visTabs)}, minmax(0, 1fr))`;
      }
      const dHistLbl = document.getElementById('desktopHistoryTabLabel');
      const mHistLbl = document.getElementById('mobileHistoryTabLabel');
      if (dHistLbl) dHistLbl.textContent = isKor ? '성적 데이터' : '누적 글 데이터';
      if (mHistLbl) mHistLbl.textContent = isKor ? '성적 데이터' : '누적 글 데이터';
      const essHistPanel = document.getElementById('essayHistoryPanel');
      const korScorePanel = document.getElementById('koreanScorePanel');
      if (essHistPanel) essHistPanel.classList.toggle('hidden', isKor);
      if (korScorePanel) korScorePanel.classList.toggle('hidden', !isKor);

      const dLbl = document.getElementById('desktopExamsTabLabel');
      const mLbl = document.getElementById('mobileExamsTabLabel');
      if (dLbl) dLbl.textContent = isKor ? '국어 기출' : '논술 기출';
      if (mLbl) mLbl.textContent = isKor ? '국어 기출' : '기출';
      const essayPanel = document.getElementById('essayExamPanel');
      const korPanel = document.getElementById('koreanExamPanel');
      if (essayPanel) essayPanel.classList.toggle('hidden', isKor);
      if (korPanel) korPanel.classList.toggle('hidden', !isKor);

      const essStudio = document.getElementById('essayStudioPanel');
      const korStudio = document.getElementById('koreanStudioPanel');
      const allowKorStudio = isKor && isJace;
      if (essStudio) essStudio.classList.toggle('hidden', isKor);
      if (korStudio) {
        korStudio.classList.toggle('hidden', !allowKorStudio);
        korStudio.style.display = allowKorStudio ? '' : 'none';
      }


      const tabEssay = document.getElementById('tab-essay');
      if (isKor && tabEssay && !tabEssay.classList.contains('hidden') && typeof switchTab === 'function') {
        switchTab('history');
      }
    }

    function renderAll() {
      try { applyHiddenTabs(); } catch (e) {}
      renderStudentSelector();
      if (typeof updateSubjectExamMode === 'function') updateSubjectExamMode();
      renderHistoryTab();
      renderProgressTab();
      renderAttendanceTab();
      renderSmsTab('feedback');
      if (typeof renderTodayTab === 'function') renderTodayTab();
      if (typeof renderHomeworkTab === 'function') renderHomeworkTab();
      if (typeof renderConsultTab === 'function') renderConsultTab();
      if (typeof renderTuitionTab === 'function') renderTuitionTab();
      if (typeof renderScheduleTab === 'function') renderScheduleTab();
    }

    // Event Listeners
    document.addEventListener('DOMContentLoaded', () => {

      document.getElementById('attDateInput').value = new Date().toISOString().slice(0, 10);
      document.getElementById('progressDateInput').value = new Date().toISOString().slice(0, 10);

      document.querySelectorAll('.tab-btn, .mobile-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => { if (typeof updateSubjectExamMode === 'function') updateSubjectExamMode(); switchTab(btn.dataset.tab); });
      });
      if (typeof initTodayFeatures === 'function') initTodayFeatures();
      if (typeof initExtraFeatures === 'function') initExtraFeatures();

      // Dynamic PWA Icon & Manifest Setup
      (function setupPwaManifest() {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 512;
          canvas.height = 512;
          const ctx = canvas.getContext('2d');
          const bgGrad = ctx.createLinearGradient(0, 0, 512, 512);
          bgGrad.addColorStop(0, '#6366f1');
          bgGrad.addColorStop(0.55, '#8b5cf6');
          bgGrad.addColorStop(1, '#ec4899');
          ctx.fillStyle = bgGrad;
          ctx.beginPath();
          ctx.roundRect(0, 0, 512, 512, 112);
          ctx.fill();
          ctx.fillStyle = '#eef2ff';
          ctx.strokeStyle = '#1e1b4b';
          ctx.lineWidth = 18;
          ctx.beginPath();
          ctx.roundRect(76, 102, 360, 248, 34);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(104, 130, 304, 178, 18);
          ctx.fill();
          ctx.fillStyle = '#e0e7ff';
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.roundRect(126, 152, 122, 132, 14);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#4f46e5';
          ctx.lineCap = 'round';
          ctx.lineWidth = 10;
          [184, 214, 244].forEach((y, idx) => {
            ctx.beginPath(); ctx.moveTo(148, y); ctx.lineTo(226 - idx * 14, y); ctx.stroke();
          });
          const bars = [
            { x: 274, y: 220, h: 64, color: '#34d399' },
            { x: 316, y: 190, h: 94, color: '#f472b6' },
            { x: 358, y: 162, h: 122, color: '#6366f1' }
          ];
          bars.forEach(b => {
            ctx.fillStyle = b.color;
            ctx.beginPath();
            ctx.roundRect(b.x, b.y, 28, b.h, 8);
            ctx.fill();
          });
          ctx.fillStyle = '#c7d2fe';
          ctx.strokeStyle = '#1e1b4b';
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.moveTo(220, 350); ctx.lineTo(292, 350); ctx.lineTo(308, 396); ctx.lineTo(204, 396); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.lineWidth = 18;
          ctx.beginPath(); ctx.moveTo(166, 404); ctx.lineTo(346, 404); ctx.stroke();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(426, 62); ctx.lineTo(436, 86); ctx.lineTo(460, 96); ctx.lineTo(436, 106);
          ctx.lineTo(426, 130); ctx.lineTo(416, 106); ctx.lineTo(392, 96); ctx.lineTo(416, 86);
          ctx.closePath(); ctx.fill();
          const iconUrl = canvas.toDataURL('image/png');
          document.getElementById('appleTouchIcon').href = (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) ? '/apple-touch-icon.png?v=7' : iconUrl;

          const manifest = {
            name: '학생관리 - 과외 관리',
            short_name: '학생관리',
            description: '과외 학생 글 첨삭 요약, 진도, 출결, 학부모 카톡 안내 통합 앱',
            start_url: '.',
            display: 'standalone',
            background_color: '#f8fafc',
            theme_color: '#6366f1',
            icons: [{ src: iconUrl, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }]
          };
          if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
            document.getElementById('manifestLink').href = '/manifest.json?v=36';
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.register('/sw.js').then(reg => reg.update()).catch(() => {});
            }
          } else {
            const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
            document.getElementById('manifestLink').href = URL.createObjectURL(blob);
          }
        } catch (e) {}
      })();

      let deferredInstallPrompt = null;
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        document.getElementById('nativeInstallSection').classList.remove('hidden');
      });

      const installModal = document.getElementById('installAppModal');
      const closeInstallModal = () => { installModal.classList.add('hidden'); installModal.classList.remove('flex'); };
      let confirmedAppInstalled = false;
      window.addEventListener('appinstalled', () => {
        confirmedAppInstalled = true;
        refreshInstallButtonState();
      });

      async function checkRealAppInstalled() {
        if (deferredInstallPrompt) return false;
        const ua = navigator.userAgent || '';
        const isInAppBrowser = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line/i.test(ua);
        if (navigator.getInstalledRelatedApps) {
          try {
            const apps = await navigator.getInstalledRelatedApps();
            if (Array.isArray(apps)) return apps.length > 0;
          } catch (e) {}
        }
        if (confirmedAppInstalled) return true;
        if (!isInAppBrowser) {
          const standalone = Boolean(
            (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
            window.navigator.standalone === true
          );
          if (standalone) return true;
        }
        return false;
      }

      async function refreshInstallButtonState() {
        const isInstalled = await checkRealAppInstalled();
        const banner = document.getElementById('alreadyInstalledBanner');
        const saveBtn = document.getElementById('saveAppToDeviceBtn');
        if (banner) banner.classList.toggle('hidden', !isInstalled);
        if (saveBtn) {
          saveBtn.disabled = isInstalled;
          saveBtn.classList.toggle('opacity-40', isInstalled);
          saveBtn.classList.toggle('cursor-not-allowed', isInstalled);
          saveBtn.classList.toggle('pointer-events-none', isInstalled);
        }
      }
      document.getElementById('openInstallModalBtn').addEventListener('click', async () => {
        await refreshInstallButtonState();
        installModal.classList.remove('hidden');
        installModal.classList.add('flex');
      });
      function formatBytesKr(bytes) {
        if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
        return Math.max(1, Math.round(bytes / 1024)) + ' KB';
      }

      async function downloadAppBundleWithProgress() {
        const box = document.getElementById('appDownloadProgressBox');
        const statusEl = document.getElementById('appDownloadStatusText');
        const pctEl = document.getElementById('appDownloadPercentText');
        const barEl = document.getElementById('appDownloadProgressBar');
        const bytesEl = document.getElementById('appDownloadBytesText');
        const saveBtn = document.getElementById('saveAppToDeviceBtn');
        box.classList.remove('hidden');
        saveBtn.disabled = true;

        const isServer = (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER);
        const assetUrls = isServer
          ? ['/', '/manifest.json?v=36', '/icon-192.png?v=7', '/icon-512.png?v=7', '/sw.js']
          : [];

        let loadedBytes = 0;
        let totalKnownBytes = 0;
        const cache = ('caches' in window && isServer) ? await caches.open('student-mgr-v6').catch(() => null) : null;

        if (assetUrls.length > 0) {
          statusEl.textContent = '앱 파일 다운로드 중...';
          for (let idx = 0; idx < assetUrls.length; idx++) {
            const u = assetUrls[idx];
            try {
              const resp = await fetch(u, { cache: 'reload' });
              const cl = Number(resp.headers.get('content-length') || 0);
              if (cl > 0) totalKnownBytes += cl;
              if (resp.body && resp.body.getReader) {
                const reader = resp.body.getReader();
                const chunks = [];
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  chunks.push(value);
                  loadedBytes += value.byteLength;
                  const estTotal = Math.max(totalKnownBytes, loadedBytes, 340 * 1024);
                  const pct = Math.min(96, Math.round(((idx + 0.5) / assetUrls.length) * 100));
                  pctEl.textContent = pct + '%';
                  barEl.style.width = pct + '%';
                  bytesEl.textContent = `${formatBytesKr(loadedBytes)} / 약 ${formatBytesKr(estTotal)}`;
                }
                if (cache) {
                  const blob = new Blob(chunks, { type: resp.headers.get('content-type') || 'application/octet-stream' });
                  await cache.put(u, new Response(blob, { status: 200, headers: resp.headers })).catch(() => {});
                }
              } else {
                const buf = await resp.arrayBuffer();
                loadedBytes += buf.byteLength;
                if (cache) {
                  await cache.put(u, new Response(buf, { status: 200, headers: resp.headers })).catch(() => {});
                }
              }
            } catch (e) {}
          }
        } else {
          const htmlBytes = new Blob(['<!DOCTYPE html>\n' + document.documentElement.outerHTML]).size;
          loadedBytes = htmlBytes;
        }

        pctEl.textContent = '100%';
        barEl.style.width = '100%';
        bytesEl.textContent = `${formatBytesKr(loadedBytes)} / ${formatBytesKr(loadedBytes)} 완료`;
        statusEl.textContent = '다운로드 완료!';
        saveBtn.disabled = false;

        if (deferredInstallPrompt) {
          statusEl.textContent = '기기에 앱 설치 창 여는 중...';
          deferredInstallPrompt.prompt();
          const { outcome } = await deferredInstallPrompt.userChoice;
          deferredInstallPrompt = null;
          if (outcome === 'accepted') {
            confirmedAppInstalled = true;
            refreshInstallButtonState();
            closeInstallModal();
            showToast('기기에 앱이 설치되었습니다!', 'success');
            return;
          }
        }

        const isAndroid = /Android/i.test(navigator.userAgent || '');
        const isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line/i.test(navigator.userAgent || '');
        const chromeLink = document.getElementById('openChromeInstallLink');
        if (isAndroid && isInApp && chromeLink && isServer) {
          chromeLink.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
          chromeLink.classList.remove('hidden');
          statusEl.textContent = '인앱 브라우저에서는 위 초록 버튼으로 Chrome을 열어 앱을 설치해 주세요.';
        } else {
          statusEl.textContent = '리소스 저장 완료! 브라우저 메뉴(⋮ 또는 공유)에서 [앱 설치 / 홈 화면에 추가]를 눌러 주세요.';
          showToast('다운로드 준비 완료! 브라우저 메뉴에서 앱 설치를 눌러 주세요.', 'info');
        }
      }

      document.getElementById('saveAppToDeviceBtn').addEventListener('click', async () => {
        if (document.getElementById('saveAppToDeviceBtn').disabled) return;
        await downloadAppBundleWithProgress();
      });
      document.getElementById('closeInstallModalBtn').addEventListener('click', closeInstallModal);
      document.getElementById('triggerNativeInstallBtn').addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        document.getElementById('nativeInstallSection').classList.add('hidden');
        if (outcome === 'accepted') {
          closeInstallModal();
          showToast('홈 화면에 학생관리 앱이 설치되었습니다!', 'success');
        }
      });
      document.getElementById('downloadHtmlAppBtn').addEventListener('click', () => {
        const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = '학생관리_과외관리.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('HTML 앱 파일이 다운로드되었습니다.', 'success');
      });

      // 학부모 보기 링크 (/s/:토큰, 서버 `__sys_share_links__`)
      (function(){
        const modal = document.getElementById('shareLinkModal');
        const openBtn = document.getElementById('studentShareLinkBtn');
        if (!modal || !openBtn) return;
        const $ = (id) => document.getElementById(id);
        let sid = '';
        const close = () => { modal.classList.add('hidden'); modal.classList.remove('flex'); };
        const fields = () => Array.from(modal.querySelectorAll('[data-share-field]'));
        const paint = (d) => {
          const on = Boolean(d && d.on);
          $('shareLinkOff').classList.toggle('hidden', on);
          $('shareLinkOn').classList.toggle('hidden', !on);
          if (!on) return;
          $('shareLinkUrl').value = location.origin + '/s/' + d.token;
          fields().forEach(cb => { cb.checked = !(d.show && d.show[cb.dataset.shareField] === false); });
          $('shareLinkMemo').value = d.memo || '';
        };
        const call = async (method, body) => {
          const url = '/api/share-link' + (method === 'GET' || method === 'DELETE' ? ('?sid=' + encodeURIComponent(sid)) : '');
          const r = await fetch(url, {
            method,
            credentials: 'same-origin',
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.ok) throw new Error((d && d.error) || '잠시 후 다시 시도해 주세요.');
          return d;
        };
        const collect = () => {
          const show = {};
          fields().forEach(cb => { show[cb.dataset.shareField] = cb.checked; });
          return { sid, show, memo: $('shareLinkMemo').value.trim() };
        };
        const flushState = async () => {
          try { saveState(); if (typeof _cloudSendNow === 'function') await _cloudSendNow(false); } catch (e) {}
        };
        openBtn.addEventListener('click', async () => {
          document.getElementById('studentDropdownMenu')?.classList.add('hidden');
          const stu = getActiveStudent();
          if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
          sid = stu.id;
          $('shareLinkStuName').textContent = stu.name || '학생';
          paint(null);
          modal.classList.remove('hidden');
          modal.classList.add('flex');
          try { paint(await call('GET')); } catch (e) { showToast(e.message, 'warning'); }
        });
        $('closeShareLinkBtn').addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        $('shareLinkCreateBtn').addEventListener('click', async () => {
          try { await flushState(); paint(await call('POST', collect())); showToast('보기 링크를 만들었어요.', 'success'); }
          catch (e) { showToast(e.message, 'warning'); }
        });
        $('shareLinkSaveBtn').addEventListener('click', async () => {
          try { paint(await call('POST', collect())); showToast('보기 링크 설정을 저장했어요.', 'success'); }
          catch (e) { showToast(e.message, 'warning'); }
        });
        $('shareLinkOffBtn').addEventListener('click', async () => {
          try { paint(await call('DELETE')); showToast('보기 링크를 껐어요.', 'success'); }
          catch (e) { showToast(e.message, 'warning'); }
        });
        $('shareLinkCopyBtn').addEventListener('click', async () => {
          const v = $('shareLinkUrl').value;
          try { await navigator.clipboard.writeText(v); }
          catch (e) { $('shareLinkUrl').select(); try { document.execCommand('copy'); } catch (e2) {} }
          showToast('링크를 복사했어요.', 'success');
        });
      })();

      (function(){
        const ddBtn = document.getElementById('studentDropdownBtn');
        const ddMenu = document.getElementById('studentDropdownMenu');
        const ddAdd = document.getElementById('studentDropdownAddBtn');
        if (ddBtn && ddMenu) {
          if (ddMenu.parentElement !== document.body) {
            document.body.appendChild(ddMenu);
          }
          ddBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const isHidden = ddMenu.classList.contains('hidden');
            if (isHidden) {
              const rect = ddBtn.getBoundingClientRect();
              const leftPos = Math.max(8, Math.min(rect.left, window.innerWidth - 268));
              ddMenu.style.top = (rect.bottom + 8) + 'px';
              ddMenu.style.left = leftPos + 'px';
              ddMenu.classList.remove('hidden');
            } else {
              ddMenu.classList.add('hidden');
            }
          });
          document.addEventListener('click', (ev) => {
            const wrap = document.getElementById('studentDropdownWrap');
            if ((wrap && !wrap.contains(ev.target)) && !ddMenu.contains(ev.target)) {
              ddMenu.classList.add('hidden');
            }
          });
          window.addEventListener('resize', () => ddMenu.classList.add('hidden'));
        }
        if (ddAdd && ddMenu) {
          ddAdd.addEventListener('click', () => {
            ddMenu.classList.add('hidden');
            const addModal = document.getElementById('addStudentModal');
            if (addModal) {
              addModal.classList.remove('hidden');
              addModal.classList.add('flex');
              const nm = document.getElementById('newStudentName');
              if (nm) setTimeout(() => nm.focus(), 60);
            }
          });
        }
      })();
      document.getElementById('studentSelect').addEventListener('change', (e) => {
        state.activeStudentId = e.target.value;
        saveState();
        currentAnalysisDraft = null;
        document.getElementById('analysisResultCard').classList.add('hidden');
        renderAll();
        const activeStu = getActiveStudent(); if (activeStu) showToast(`${activeStu.name} 학생으로 전환했습니다.`);
      });

      document.getElementById('studentEssayInput').addEventListener('input', updateEssayInputStats);
      document.getElementById('teacherFeedbackInput').addEventListener('input', updateEssayInputStats);

      // v262/v270: 예시 보기. 직접 만든 글·제시문이고 실제 학생 글·이름·기출 지문은 없음
      // v316: 실제 인문논술 기출 유형(관점 적용·분석, 비교·한계 논증, 분류·요약)과 제시문 길이·수준에 맞춘 직접 만든 예시 (사용자 요청 12-31)
      const ESSAY_EXAMPLES = [
        {
          "kind": "관점 적용·분석형 · 학생 글 + 첨삭",
          "photo": "기울어진 사진",
          "title": "3회차 - (가)의 관점으로 알고리즘 노동과 자기 기록 분석",
          "passage": [
            "(가) 근대 이전의 권력은 화려한 의식과 공개적인 처벌로 자신을 드러냈다. 죄인은 광장에서 많은 사람이 지켜보는 가운데 처벌되었고, 사람들은 그 장면을 보며 군주의 힘이 얼마나 큰지를 실감했다. 그러나 근대에 들어서면서 권력은 전혀 다른 방식으로 작동하기 시작했다. 18세기 말 한 사상가가 제안한 원형 감옥은 그 변화를 잘 보여 준다. 감옥 한가운데에는 감시탑이 서 있고, 그 둘레에 수감자의 방이 둥글게 늘어선다. 각 방은 밝게 비치지만 감시탑 안은 어두워서, 수감자는 감시자가 지금 자신을 보고 있는지 알 수 없다. 반면 감시자는 언제든 원하는 방을 들여다볼 수 있다. 이 구조에서 중요한 것은 감시자가 실제로 늘 지켜보느냐가 아니다. 수감자가 자신이 언제든 관찰될 수 있다고 의식하는 것만으로 충분하다. 수감자는 처벌을 피하려고 스스로 자신의 행동을 점검하게 되고, 마침내 감시자의 시선을 자기 안으로 들여온다. 이렇게 되면 권력은 몸에 직접 폭력을 가하지 않고도, 개인이 스스로를 규율하게 함으로써 효율적으로 작동한다. 감시가 늘 이루어질 필요가 없으므로 적은 비용으로 많은 사람을 다스릴 수 있고, 처벌받을 일이 생기기 전에 미리 행동을 바로잡게 한다는 점에서 더 철저하기도 하다. 이러한 감시의 원리는 감옥에만 머물지 않았다. 학교의 시험과 성적표, 공장의 작업 기록과 근태 관리, 병원의 진료 기록은 모두 개인을 관찰하고 기록하며 서로 비교하는 장치이다. 사람들은 정상과 비정상, 우수와 미달을 나누는 기준에 따라 평가받고, 그 기준에 맞추어 스스로를 고쳐 나간다. 더 중요한 것은 이 기준이 누군가의 명령처럼 보이지 않고 당연한 규범처럼 받아들여진다는 점이다. 근대의 권력은 이처럼 보이지 않는 곳에서 작동하며, 순응하는 개인을 만들어 내는 힘이다.",
            "(나) 배달 플랫폼에서 일하는 노동자는 앱을 켜고 끄는 시간을 스스로 정할 수 있어 겉으로는 자유로워 보인다. 정해진 출근 시간도, 지시를 내리는 상사도 없다. 그러나 노동자가 실제로 일하는 방식을 들여다보면 사정이 다르다. 배차 알고리즘은 들어온 주문을 자주 거절하는 노동자, 곧 수락률이 낮은 노동자에게 일감을 덜 준다. 정해진 시간 안에 배달을 마치지 못하면 평점이 깎이고, 평점이 일정 수준 아래로 떨어지면 한동안 주문을 받지 못하기도 한다. 고객이 남긴 별점과 짧은 후기도 기록으로 쌓여, 노동자는 배달을 마칠 때마다 친절함까지 평가받는다. 앱 화면에는 그날의 수락률과 평균 배달 시간, 다른 노동자와 비교한 순위가 쉴 새 없이 표시된다. 노동자는 이 기준이 어떻게 계산되는지 알지 못하며, 언제 자신의 기록이 평가되는지도 알 수 없다. 기준에 이의를 제기할 길도 마땅치 않다. 회사는 기준을 자세히 공개하면 이를 악용하는 사람이 생긴다고 설명하지만, 노동자에게 그 기준은 그때그때 결과로만 확인되는 보이지 않는 규칙이다. 결국 노동자는 일감을 잃지 않기 위해 들어오는 주문을 거의 다 받아들이고, 앱이 안내하는 경로와 시간에 맞추어 움직인다. 쉬고 싶은 날에도 다음 날 배차가 줄어들까 봐 앱을 끄지 못한다는 노동자도 많다. 한 노동자는 \"누가 시키는 사람은 없는데, 늘 누군가에게 점수를 매겨지는 기분\"이라고 말했다. 사람 관리자가 직접 지시하지 않을 뿐, 이런 방식은 사실상 업무 지시와 다르지 않다. 겉으로 드러난 선택의 자유는 일감을 얻기 위한 조건 앞에서 크게 줄어든다.",
            "(다) 최근 많은 사람이 손목에 찬 기기나 휴대폰 앱으로 자신의 몸을 기록한다. 하루 걸음 수, 잠든 시간과 깊은 잠의 비율, 심장 박동, 먹은 음식의 열량까지 숫자로 남긴다. 이 기록은 누가 시켜서 하는 것이 아니다. 사람들은 스스로 기기를 사고, 스스로 목표를 정하며, 목표를 이루면 화면에 나타나는 배지와 축하 문구를 보며 뿌듯해한다. 친구와 걸음 수를 겨루거나 기록을 공유하는 기능도 인기가 높다. 기록이 쌓이면 앱은 지난주보다 얼마나 나아졌는지, 같은 나이대의 평균과 비교해 어느 수준인지를 그래프로 보여 준다. 이용자들은 숫자를 보면서 자신의 생활 습관을 돌아보게 되었고, 건강을 스스로 관리하게 되었다고 말한다. 실제로 기록을 시작한 뒤 운동량이 늘고 생활이 규칙적으로 바뀌었다는 사람도 적지 않다. 그런데 이러한 기록은 개인의 기기 안에만 머물지 않는다. 일부 보험사는 하루 평균 걸음 수가 일정 기준을 넘는 가입자에게 보험료를 깎아 주는 상품을 내놓았고, 어떤 회사는 직원들의 건강 기록을 모아 건강 관리 점수를 매긴다. 이용자들은 처음에는 재미로 시작했지만, 어느새 하루 목표를 채우지 못하면 불안해지고, 잠들기 전 걸음 수를 채우려고 집 안을 서성이기도 한다. 숫자가 낮게 나온 날에는 스스로를 게으르다고 탓하기도 한다. 이들은 아무도 자신을 감시하지 않는다고 생각하지만, 매일 기록되는 숫자는 무엇이 건강하고 바람직한 몸인지를 끊임없이 알려 준다."
          ],
          "question": "[문제] 제시문 (가)의 관점에서 (나)와 (다)에 나타난 현상을 각각 분석하고, 두 현상의 공통점과 차이점을 논하시오. (800자 안팎, 50점)",
          "guide": [
            "1. (가)의 핵심(언제든 관찰될 수 있다는 의식, 시선의 내면화, 자기 규율)을 정확히 제시했는가 (10점)",
            "2. (나)의 평점·배차 기준을 보이지 않는 감시와 자기 규율로 분석했는가 (15점)",
            "3. (다)가 자발적 선택처럼 보이지만 숫자 기준이 규범으로 내면화된 현상임을 분석했는가 (15점)",
            "4. 공통점(기준의 내면화)과 차이점(강제로 드러나는가, 자발로 보이는가)을 (가)의 관점에서 논리적으로 정리했는가 (10점)"
          ],
          "student": "제시문 (가)는 근대 권력이 공개적인 처벌 대신 감시를 통해 작동한다고 본다. 원형 감옥의 수감자는 감시자가 자신을 보고 있는지 알 수 없기 때문에 언제든 관찰될 수 있다고 의식하고, 그 결과 스스로 행동을 점검한다. 즉 (가)에서 권력은 감시자의 시선을 개인이 내면화하게 만들어 스스로를 규율하게 하는 힘이다.\n이 관점에서 보면 (나)의 배달 노동자는 원형 감옥의 수감자와 같은 처지에 있다. 노동자는 평점과 수락률이 언제, 어떻게 계산되는지 알지 못한다. 그래서 일감이 줄어드는 불이익을 피하려고 주문을 거의 다 받고, 쉬고 싶은 날에도 앱을 끄지 못한다. 알고리즘은 감시탑처럼 눈에 보이지 않지만, 노동자는 늘 평가받는다고 의식하며 스스로를 규율한다. \"늘 누군가에게 점수를 매겨지는 기분\"이라는 노동자의 말은 감시자의 시선이 이미 내면화되었음을 보여 준다.\n반면 (다)의 사람들은 스스로 기기를 사고 스스로 목표를 정한다. 누가 시키지 않았는데도 자신의 몸을 기록하고 건강을 관리하므로, (다)의 기록은 개인이 자유롭게 선택한 것이다. 따라서 (다)는 (가)가 말하는 감시와는 관련이 없다.\n두 현상의 공통점은 둘 다 디지털 기술을 이용한다는 것이다. 차이점은 (나)는 일감을 얻기 위해 어쩔 수 없이 따르는 강제적인 감시이고, (다)는 이용자가 즐겁게 참여하는 자발적인 기록이라는 점이다. 결국 (나)의 노동자는 알고리즘에 통제받지만, (다)의 이용자는 오히려 자신의 몸을 스스로 통제하는 주인이 된다. 따라서 (나)와 같은 플랫폼 노동은 법으로 규제해야 하지만, (다)와 같은 자기 기록은 개인의 자유이므로 문제 삼을 필요가 없다.",
          "feedback": "[강점] (가)의 핵심을 '언제든 관찰될 수 있다는 의식 → 시선의 내면화 → 자기 규율'로 정확히 정리하고, 이 틀을 (나)에 그대로 적용함.\n[강점] (나)에서 '기준이 언제, 어떻게 계산되는지 모름'을 감시탑의 어두움과 연결하고, 노동자의 말을 내면화의 근거로 써서 분석이 구체적임.\n[보완] (다)를 '스스로 선택했으니 감시와 관련 없다'고 본 것은 (가)의 관점을 놓친 것임. (가)는 명령이 없어도 기준을 당연한 규범으로 받아들이는 것이 권력이라고 함. (다)의 '목표를 못 채우면 불안', '보험료 기준'을 근거로 다시 분석해야 함.\n[보완] 공통점을 '디지털 기술 이용'으로 쓴 것은 (가)의 관점과 상관없는 겉모습임. '보이지 않는 기준을 내면화해 스스로를 규율한다'는 공통점을 써야 차이점과 이어짐.\n[보완] 마지막 문장의 법 규제 이야기는 문제가 요구하지 않은 주장이고, 앞의 분석에서 이어지지 않는 결론임.",
          "look": {
            "rot": -2.5,
            "dark": 0.12,
            "blur": 0.4
          }
        },
        {
          "kind": "비교·한계 논증형 · 학생 글 + 첨삭",
          "photo": "어두운 사진",
          "title": "5회차 - (가)·(나)의 행복관 비교와 (다)를 활용한 한계 논증",
          "passage": [
            "(가) 행복은 원하는 것을 얻었을 때 느끼는 만족이다. 배고픈 사람이 음식을 먹을 때, 추위에 떨던 사람이 따뜻한 방에 들어갈 때, 오래 갖고 싶던 물건을 마침내 손에 넣을 때 사람은 행복하다고 말한다. 이때의 행복은 누가 가르쳐 주지 않아도 누구나 곧바로 알 수 있는 분명한 느낌이다. 쾌락은 그 자체로 좋은 것이고, 고통은 그 자체로 나쁜 것이다. 사람이 무엇을 하든 결국 쾌락을 얻고 고통을 피하려 한다는 사실이 이를 보여 준다. 우리가 공부를 하거나 돈을 버는 것도 그 자체가 목적이라기보다, 결국 그것으로 얻게 될 만족을 바라기 때문이다. 그러므로 행복을 늘리는 길도 분명하다. 원하는 것을 더 많이, 더 자주 채우고 고통을 줄이면 된다. 욕구가 채워질수록 사람은 더 행복해지고, 채워지지 못한 욕구가 많을수록 불행해진다. 물론 욕구에는 큰 것과 작은 것이 있지만, 크든 작든 채워졌을 때 기쁨을 느낀다는 점에서는 다르지 않다. 그러므로 어떤 욕구는 고상하고 어떤 욕구는 천하다고 가를 근거는 없으며, 중요한 것은 얼마나 많은 만족이 생겨나는가이다. 이 관점에 따르면 행복은 각 개인이 느끼는 만족의 양으로 잴 수 있다. 어떤 삶이 좋은지 판단하는 기준도 여기에서 나온다. 한 사람이 바라는 것을 얼마나 이루었는지, 그가 얼마나 자주, 얼마나 크게 만족을 느끼는지를 보면 그 삶이 행복한지 알 수 있다. 사회 역시 구성원이 원하는 것을 더 많이 얻을 수 있게 할 때 더 행복한 사회가 된다.",
            "(나) 행복은 한순간의 만족이 아니라 덕을 꾸준히 실천하는 삶 그 자체에 있다. 제비 한 마리가 날아왔다고 봄이 온 것이 아니듯, 하루 기분이 좋았다고 행복한 삶을 산다고 말할 수는 없다. 행복은 느낌이 아니라 활동이며, 그것도 삶 전체에 걸쳐 이어지는 활동이다. 덕은 같은 행동을 오랫동안 되풀이하며 몸에 밴 성품이다. 한 번 용감하게 행동했다고 용감한 사람이 되지 않으며, 용감한 행동을 거듭할 때 비로소 용기가 성품이 된다. 그리고 덕은 혼자 있을 때가 아니라 이웃과 공동체 안에서 함께 살아가며 길러진다. 정의로움은 다른 사람과 무엇을 나눌 때 드러나고, 너그러움은 다른 사람의 잘못을 마주할 때 시험된다. 절제 역시 함께 나누어야 할 것을 혼자 차지하고 싶은 마음을 누를 때 길러진다. 공동체를 떠나 홀로 사는 사람은 이런 덕을 기를 기회조차 갖기 어렵다. 사람은 본래 공동체 안에서 살아가는 존재이며, 공동체 속에서 자신의 역할을 다할 때 비로소 사람다운 능력을 온전히 발휘한다. 그러므로 행복은 개인의 마음속에 홀로 있는 것이 아니라 다른 사람과의 관계 속에서 완성된다. 이렇게 보면 원하는 것을 많이 얻은 사람이 반드시 행복한 것은 아니다. 좋은 삶은 내가 무엇을 얼마나 가졌는지가 아니라, 함께 사는 사람들 속에서 내가 어떤 사람이 되었는지로 판단해야 한다.",
            "(다) 한 심리학 연구팀은 큰돈을 얻은 복권 당첨자들과 사고로 몸을 크게 다친 사람들의 행복감을 오랫동안 조사했다. 당첨 직후 복권 당첨자들은 매우 큰 기쁨을 느꼈고, 사고를 당한 사람들은 깊은 절망에 빠졌다. 그러나 1년쯤 지나자 두 집단이 스스로 느끼는 행복의 정도는 처음 예상과 달리 크게 차이 나지 않았다. 당첨자들은 오히려 예전에는 즐겁던 일상의 작은 일에서 기쁨을 덜 느낀다고 답했다. 사고를 당한 사람들 역시 처음의 절망에서 벗어나 새로운 생활에 맞추어 가며, 시간이 지날수록 일상에서 즐거움을 다시 찾았다. 연구자들은 이를 '쾌락 적응'이라고 불렀다. 사람은 좋은 일이든 나쁜 일이든 새로운 상황에 금세 익숙해지고, 그 결과 감정은 곧 원래의 수준으로 돌아온다는 것이다. 그래서 같은 만족을 다시 얻으려면 더 큰 자극이 필요해지고, 사람은 마치 제자리에서 계속 달려야 하는 러닝머신 위에 선 것처럼 끝없이 새로운 것을 원하게 된다. 소득이 크게 늘어난 나라에서도 국민이 스스로 느끼는 행복의 평균은 생각만큼 오르지 않았다는 조사 결과도 같은 현상으로 설명된다. 한편 여러 후속 연구에서 오래 유지되는 행복감과 관련이 깊은 것으로 나타난 것은 가까운 사람들과의 관계, 그리고 스스로 의미 있다고 여기는 일에 꾸준히 참여하는 경험이었다."
          ],
          "question": "[문제] 제시문 (가)와 (나)의 행복관을 비교하고, 제시문 (다)를 활용하여 (가)의 행복관이 지닌 한계를 논하시오. (700자 안팎, 40점)",
          "guide": [
            "1. (가)의 욕구 충족·만족의 양과 (나)의 덕의 실천·공동체를 같은 기준으로 대비했는가 (15점)",
            "2. (다)의 쾌락 적응을 근거로 (가)의 '욕구를 채울수록 행복해진다'는 전제의 한계를 밝혔는가 (15점)",
            "3. (다)의 관계·의미 있는 활동이 (가)가 놓친 부분임을 연결했는가 (10점)"
          ],
          "student": "제시문 (가)는 행복을 욕구의 충족에서 오는 만족으로 본다. 원하는 것을 얻을 때 느끼는 쾌락이 곧 행복이며, 욕구가 더 많이, 더 자주 채워질수록 더 행복해진다는 것이다. 반면 제시문 (나)는 행복을 덕을 꾸준히 실천하는 삶 그 자체로 본다. (나)에 따르면 행복은 한순간의 느낌이 아니라 삶 전체에 걸친 활동이다. 두 제시문은 행복을 개인의 내면에서 찾는다는 점에서는 같지만, (가)는 순간의 만족에, (나)는 오랜 실천에 초점을 둔다는 점에서 다르다. (가)에서 좋은 삶의 기준은 바라는 것을 얼마나 이루었는가이고, (나)에서 좋은 삶의 기준은 어떤 사람이 되었는가이다.\n(가)의 행복관에는 한계가 있다. 나는 작년에 새 휴대폰을 샀을 때 매우 기뻤지만, 몇 주가 지나자 그 기쁨은 사라지고 다른 모델을 갖고 싶어졌다. 친구들도 새 옷이나 게임기를 사면 처음에만 좋아하다가 곧 다른 것을 찾는다. 이처럼 욕구는 하나를 채우면 곧 또 다른 욕구가 생긴다. (다)에서도 사람은 새로운 상황에 금세 익숙해진다고 하였다. 그러므로 욕구를 채워서 얻는 행복은 오래가지 않는다.\n또한 (가)는 행복을 만족의 양으로 잴 수 있다고 보지만, 사람마다 원하는 것이 다르기 때문에 행복을 똑같이 잴 수는 없다. 그러므로 (가)의 행복관은 옳지 않다. 결국 행복은 욕구를 채우는 데 있는 것이 아니라, (나)처럼 덕을 꾸준히 실천하는 데 있다. 우리는 눈앞의 만족보다 꾸준한 노력을 더 소중히 여겨야 한다.",
          "feedback": "[강점] (가)를 '욕구 충족의 양', (나)를 '삶 전체에 걸친 덕의 실천'으로 대비해 비교의 기준(순간인가, 지속인가)이 분명함.\n[보완] '두 제시문은 행복을 개인의 내면에서 찾는다'는 틀림. (나)는 덕이 공동체 안에서 길러지고 행복이 관계 속에서 완성된다고 함. (나)의 공동체 논지가 빠져 비교가 반쪽이 됨.\n[보완] 한계의 근거를 자기 휴대폰 경험과 친구 이야기로 채움. 문제는 (다)를 활용하라고 했으므로 복권 당첨자 연구와 쾌락 적응을 중심 근거로 써야 함.\n[보완] (다)의 마지막 부분(관계와 의미 있는 활동이 오래가는 행복과 관련됨)을 쓰지 않음. 이것을 쓰면 (가)가 놓친 것이 무엇인지 드러남.\n[보완] '사람마다 원하는 것이 다르다'는 제시문에 근거가 없는 주장이고, 마지막 문장의 다짐은 문제와 상관없음.",
          "look": {
            "rot": 1.8,
            "dark": 0.42,
            "blur": 0.3
          }
        },
        {
          "kind": "분류·요약형 · 학생 글 + 첨삭",
          "photo": "흐린 사진",
          "title": "7회차 - 기술 발전과 일자리에 대한 입장 분류·요약",
          "passage": [
            "(가) 19세기 초 영국의 직물 공장에 방적기와 역직기가 들어오자 손으로 실을 잣고 천을 짜던 수많은 직공이 일자리를 잃었다. 분노한 일부 직공은 밤마다 공장에 몰래 들어가 기계를 부수었고, 사람들은 기계가 결국 모든 노동자를 거리로 내몰 것이라고 걱정했다. 그러나 그 뒤의 역사는 이 걱정과 다르게 흘러갔다. 기계를 설계하고 만들고 고치는 일, 늘어난 옷감을 실어 나르는 일, 옷감을 염색하고 옷을 지어 파는 일처럼 전에 없던 일자리가 새로 생겨났다. 무엇보다 기계 덕분에 옷감 값이 크게 싸지자, 예전에는 옷을 한두 벌밖에 갖지 못하던 사람들도 여러 벌을 사게 되었다. 늘어난 수요를 채우기 위해 공장은 더 늘어났고, 직물 산업 전체에서 일하는 사람의 수는 기계가 들어오기 전보다 오히려 많아졌다. 비슷한 일은 그 뒤에도 되풀이되었다. 자동차가 마차를 밀어내자 마부는 사라졌지만 정비공, 운전기사, 도로를 닦는 노동자가 생겨났다. 20세기 후반 은행에 현금 자동 인출기가 퍼질 때도 창구 직원이 사라질 것이라는 예상이 많았지만, 지점 운영 비용이 줄자 은행은 지점을 더 열었고 직원들은 상담과 판매 업무를 맡게 되었다. 이처럼 기술은 특정한 일을 없애지만, 생산성을 높여 물건값을 낮추고 새로운 수요를 만들어 냄으로써 다른 일자리를 만든다. 기술 발전은 일자리를 없애기보다 일의 모습을 바꾸어 왔다.",
            "(나) 기술 발전이 결국 더 많은 일자리를 만든다는 믿음은 과거의 경험에 기대고 있다. 그러나 오늘날의 인공지능은 지난 기계들과 성격이 다르다. 산업혁명기의 기계가 대신한 것은 주로 사람의 근육이었다. 실을 잣고, 무거운 짐을 옮기고, 같은 동작을 되풀이하는 일이 기계로 넘어가자 사람들은 계산하고, 기록하고, 판단하는 일로 옮겨 갔다. 기계가 할 수 없는 생각하는 일이 사람에게 남아 있었기 때문이다. 그런데 인공지능은 바로 그 생각하는 일을 대신한다. 보고서를 쓰고, 외국어를 번역하고, 엑스레이 사진에서 병을 찾아내는 일은 오랫동안 사람만 할 수 있다고 여겨졌지만, 이제는 인공지능이 더 빠르고 싸게 해내고 있다. 과거의 자동화가 수십 년에 걸쳐 산업을 하나씩 바꾸었다면, 인공지능은 프로그램을 고치는 것만으로 여러 산업에 한꺼번에 퍼진다. 사람이 새 기술을 배우는 속도보다 기술이 일을 대신하는 속도가 더 빠를 수 있다. 더구나 인공지능 때문에 새로 생기는 일자리마저 인공지능이 곧 배워서 대신할 수 있다. 과거에는 기계에 밀려난 사람이 옮겨 갈 다음 자리가 있었지만, 이번에는 그 자리가 남지 않을 수 있는 것이다. 게다가 생산성이 높아져 생긴 이익은 인공지능을 가진 소수 기업에 집중되기 쉽다. 이번만큼은 과거와 다르다는 경고를 가볍게 넘겨서는 안 된다.",
            "(다) 기술 발전이 일자리를 빼앗는다는 걱정은 오래되었지만, 역사를 길게 보면 기술 발전이 일자리의 전체 수를 반드시 줄인다고 단정하기는 어렵다. 직물 공장에 기계가 들어온 뒤에도, 공장이 자동화된 뒤에도 일자리의 총량은 결국 회복되거나 늘어났다. 문제는 그 과정이 저절로, 그리고 고르게 이루어지지 않는다는 데 있다. 기계에 일자리를 잃은 직공이 곧바로 기계를 고치는 기술자가 될 수는 없었다. 새 일을 하려면 새 기술이 필요했지만 이를 배울 기회와 시간은 주어지지 않았고, 그사이 많은 가정이 오랫동안 가난에 시달렸다. 새로 생긴 일자리는 대개 젊고 새 기술을 익힌 다른 사람들에게 돌아갔다. 기계화가 진행된 지역에서는 한 세대 동안 임금이 떨어지고, 일자리를 잃은 노동자의 자녀들까지 교육의 기회를 잃는 일이 이어졌다. 통계 속에서 일자리의 수는 회복되었지만, 일자리를 잃은 바로 그 사람들의 삶은 회복되지 않은 것이다. 오늘날 인공지능과 자동화를 둘러싼 걱정도 이와 닮아 있다. 전체 일자리의 수가 결국 회복될지와는 별개로, 전환의 시기에 누가 그 비용을 떠안는지가 중요한 문제가 된다. 따라서 기술 발전의 혜택을 함께 누리려면, 일자리를 잃은 사람이 새 기술을 배울 수 있는 재교육과, 그 기간의 생활을 받쳐 줄 사회 안전망이 함께 마련되어야 한다."
          ],
          "question": "[문제] 제시문 (가)~(다)를 기술 발전이 일자리에 미치는 영향에 대한 입장에 따라 두 갈래로 분류하고, 각 입장의 논거를 요약하시오. (단, 자신의 견해는 쓰지 말 것) (600자 안팎, 30점)",
          "guide": [
            "1. (가)·(다)를 '일자리의 전체 수는 줄지 않고 일의 모습이 바뀐다', (나)를 '이번에는 일자리가 사라질 수 있다'로 바르게 분류했는가 (10점)",
            "2. (가)의 논거(생산성 → 값 하락 → 수요 증가 → 새 일자리)와 (나)의 논거(인지 노동 대체, 옮겨 갈 자리 없음, 이익 집중)를 정확히 요약했는가 (10점)",
            "3. (다)가 (가)의 입장에 서면서 전환의 고통과 재교육·안전망이라는 조건을 덧붙였음을 담았는가 (5점)",
            "4. 자신의 견해나 평가를 넣지 않았는가 (넣으면 감점) (5점)"
          ],
          "student": "제시문 (가)~(다)는 기술 발전이 일자리에 미치는 영향을 두고 두 입장으로 나뉜다. 첫째는 기술 발전이 일자리를 줄이지 않는다는 (가)의 입장이고, 둘째는 기술 발전이 일자리를 빼앗는다는 (나), (다)의 입장이다.\n(가)는 19세기 영국의 직물 공장을 예로 든다. 기계가 들어오며 직공들이 일자리를 잃었지만, 기계를 만들고 고치는 일, 옷감을 나르고 파는 일 같은 새 일자리가 생겨났다. 자동차가 마차를 밀어낸 뒤에도 정비공과 운전기사가 생겨났다. 따라서 기술은 일을 없애기보다 일의 모습을 바꾼다는 것이다.\n(나)는 과거의 기계가 사람의 근육 노동을 대신했다면, 인공지능은 글쓰기, 번역, 진단 같은 인지 노동까지 대신한다고 본다. 과거에는 사람이 인지 노동으로 옮겨 갈 수 있었지만, 이번에는 새로 생기는 일자리마저 인공지능이 대신해 옮겨 갈 곳이 남지 않을 수 있다는 것이다. (다) 역시 일자리를 잃은 직공이 곧바로 기술자가 될 수 없었고 많은 가정이 오랫동안 가난에 시달렸다고 하여, 기술 발전이 사람들에게 큰 피해를 준다는 점을 강조한다.\n이처럼 두 입장은 기술이 일자리에 주는 영향을 서로 다르게 본다. 하지만 인공지능의 발전 속도를 생각하면 (나)의 걱정이 더 현실적이므로, 우리 사회는 미리 대비해야 한다.",
          "feedback": "[강점] (나)의 핵심 논거(과거 기계는 근육 노동, 인공지능은 인지 노동까지 대체 → 옮겨 갈 곳이 없음)를 정확히 요약함.\n[보완] (다)를 (나)와 같은 입장으로 분류한 것은 틀림. (다)는 '일자리의 전체 수를 반드시 줄인다고 단정하기 어렵다'고 하여 (가)와 같은 입장이고, 전환이 저절로 되지 않으니 재교육·안전망이 필요하다는 조건을 덧붙인 것임.\n[보완] (가)의 논거 중 '옷감 값이 싸져 수요와 공장이 늘었다'가 빠져, 새 일자리가 왜 생기는지가 드러나지 않음.\n[보완] (나)의 '이익이 소수 기업에 집중된다'는 논거가 빠짐.\n[보완] 마지막 문장은 자신의 견해라 '견해는 쓰지 말 것' 조건을 어김(감점 요인).",
          "look": {
            "rot": 0.8,
            "dark": 0.15,
            "blur": 1.4
          }
        }
      ];
      // 예시 사진: 화면에서 시험지를 그린 뒤 '대충 찍은 사진'처럼 기울이기·어둡게·흐리게 해서 만듦(서버·외부 파일 없음)
      const BODY_FONT = '22px "Noto Serif KR", "Nanum Myeongjo", serif';
      const BOLD_FONT = 'bold 22px "Noto Serif KR", "Nanum Myeongjo", serif';
      const HEAD_FONT = 'bold 25px "Noto Sans KR", sans-serif';
      const HAND_FONT = '25px "Nanum Pen Script", "Gaegu", serif';
      const EXAMPLE_PHOTO_CACHE = new Map(); // 같은 화면에서는 같은 예시 = 같은 사진 → 다시 돌리면 저장된 결과(API 0회)
      function makeExamplePhoto(ex, part) {
        const ck = ex.title + '|' + part;
        if (!EXAMPLE_PHOTO_CACHE.has(ck)) EXAMPLE_PHOTO_CACHE.set(ck, drawExamplePhoto(ex, part));
        return EXAMPLE_PHOTO_CACHE.get(ck);
      }
      function drawExamplePhoto(ex, part) {
        const W = 900, PAD = 56, LH = 34;
        const paper = document.createElement('canvas');
        const pctx = paper.getContext('2d');
        const font = BODY_FONT;
        pctx.font = font;
        const wrapLines = (text) => {
          const out = []; let line = '';
          for (const ch of String(text)) {
            const t = line + ch;
            if (pctx.measureText(t).width > W - PAD * 2 && line && !/[.,!?)'"」]/.test(ch)) { out.push(line); line = ch.trim() ? ch : ''; } else line = t;
          }
          if (line) out.push(line);
          return out;
        };
        const blocks = [];
        const isGuide = part === 'guide';
        // v316: 제시문은 한 장에 하나씩(실제 시험지처럼), 글씨는 모든 사진에서 같은 크기·같은 글꼴
        const pageNo = isGuide ? ex.passage.length + 1 : Number(String(part).split(':')[1] || 0) + 1;
        if (!isGuide) {
          if (pageNo === 1) blocks.push({ t: '인문논술 예시 문제지 (직접 만든 예시)', f: HEAD_FONT, gap: 18 });
          blocks.push({ lines: wrapLines(ex.passage[pageNo - 1] || ''), gap: 18 });
        } else {
          blocks.push({ t: '문제 및 채점 기준 (직접 만든 예시)', f: HEAD_FONT, gap: 18 });
          blocks.push({ lines: wrapLines(ex.question), f: BOLD_FONT, gap: 22 });
          blocks.push({ t: '[채점 기준]', f: BOLD_FONT, gap: 4 });
          (ex.guide || []).forEach(g => blocks.push({ lines: wrapLines(g), gap: 10 }));
        }
        let H = PAD;
        blocks.forEach(b => { H += (b.t ? 40 : b.lines.length * LH) + b.gap; });
        H += PAD;
        paper.width = W; paper.height = H;
        pctx.fillStyle = '#fbfaf6'; pctx.fillRect(0, 0, W, H);
        pctx.fillStyle = '#1f2328'; pctx.textBaseline = 'top';
        let y = PAD;
        blocks.forEach(b => {
          if (b.t) { pctx.font = b.f; pctx.fillText(b.t, b.center ? (W - pctx.measureText(b.t).width) / 2 : PAD, y); y += 40 + b.gap; return; }
          pctx.font = b.f || font;
          b.lines.forEach(l => { pctx.fillText(l, PAD, y); y += LH; });
          y += b.gap;
        });
        // '사진' 만들기
        const lk0 = ex.look || {};
        const lk = (pageNo % 2 === 0) ? { rot: -(lk0.rot || 0) * 0.7 + 1.2, dark: (lk0.dark || 0) * 0.9, blur: (lk0.blur || 0) * 0.9 } : lk0;
        const photo = document.createElement('canvas');
        photo.width = W + 160; photo.height = H + 160;
        const c = photo.getContext('2d');
        c.fillStyle = '#6b5a48'; c.fillRect(0, 0, photo.width, photo.height); // 책상
        c.save();
        c.translate(photo.width / 2, photo.height / 2);
        c.rotate((lk.rot || 0) * Math.PI / 180);
        c.filter = `blur(${lk.blur || 0}px)`;
        c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 18;
        c.drawImage(paper, -W / 2, -H / 2);
        c.restore();
        c.filter = 'none';
        // 한쪽이 어두운 조명
        const g = c.createLinearGradient(0, 0, photo.width, photo.height);
        g.addColorStop(0, `rgba(0,0,0,${(lk.dark || 0) * 0.3})`);
        g.addColorStop(1, `rgba(0,0,0,${lk.dark || 0})`);
        c.fillStyle = g; c.fillRect(0, 0, photo.width, photo.height);
        // 잡티
        const id = c.getImageData(0, 0, photo.width, photo.height); const d = id.data;
        let seed = 20261229 + (ex.title.length * 131) + pageNo * 7; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; // 같은 예시는 늘 같은 사진 → 다시 하면 저장된 결과(API 0회)
        for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        c.putImageData(id, 0, 0);
        return photo.toDataURL('image/jpeg', 0.72);
      }
      // v314: 학생 글·첨삭도 '사진'으로 넣는 예시(사용자 요청 12-31 "예시에 학생의 글, 첨삭한 글도 있게 하는 거 혹은 사진 넣어서 하는 예시 두 가지 중 하나 선택할 수 있게")
      // 학생 답안: 줄 공책에 파란 펜, 첨삭: 빨간 펜 첨삭지. 같은 예시는 늘 같은 사진이라 다시 읽으면 서버에 저장된 결과를 씀.
      function drawHandPhoto(ex, part) {
        const isFb = part === 'feedback';
        const W = 900, PAD = 64, LH = 46;
        const paper = document.createElement('canvas');
        const pctx = paper.getContext('2d');
        const font = HAND_FONT;
        pctx.font = font;
        const wrapLines = (text) => {
          const out = [];
          String(text).split('\n').forEach(par => {
            let line = '';
            for (const ch of par) {
              const t = line + ch;
              // 마침표·쉼표 같은 문장부호는 줄 맨 앞에 오지 않게 앞줄 끝에 붙임
              if (pctx.measureText(t).width > W - PAD * 2 && line && !/[.,!?)'"」]/.test(ch)) { out.push(line); line = ch.trim() ? ch : ''; } else line = t;
            }
            out.push(line);
          });
          return out;
        };
        const head = ''; // 제목을 쓰면 글자 읽기에서 칸 첫 줄로 들어가서 학생 답안·첨삭 모두 제목 없이(v315, v317)
        const lines = wrapLines(isFb ? ex.feedback : ex.student);
        const TOP = head ? 52 : 6;
        const H = PAD + TOP + lines.length * LH + PAD;
        paper.width = W; paper.height = H;
        pctx.fillStyle = isFb ? '#fffdf7' : '#fdfdfb'; pctx.fillRect(0, 0, W, H);
        pctx.strokeStyle = 'rgba(70,110,170,.28)'; pctx.lineWidth = 1;
        for (let y = PAD + TOP + LH - 6; y < H - PAD / 2; y += LH) { pctx.beginPath(); pctx.moveTo(24, y); pctx.lineTo(W - 24, y); pctx.stroke(); }
        if (!isFb) { pctx.strokeStyle = 'rgba(210,80,80,.35)'; pctx.beginPath(); pctx.moveTo(PAD - 16, 0); pctx.lineTo(PAD - 16, H); pctx.stroke(); }
        pctx.textBaseline = 'alphabetic';
        pctx.fillStyle = isFb ? '#c0262d' : '#1f2a44';
        pctx.font = 'bold ' + HAND_FONT;
        if (head) pctx.fillText(head, PAD, PAD + 30);
        pctx.font = font;
        pctx.fillStyle = isFb ? '#c8252c' : '#1d3a8a';
        let seed = 31 + ex.title.length * 17 + (isFb ? 5 : 0); const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        lines.forEach((l, k) => { pctx.save(); pctx.translate(PAD + (rnd() - 0.5) * 3, PAD + TOP + (k + 1) * LH - 14); pctx.rotate((rnd() - 0.5) * 0.008); pctx.fillText(l, 0, 0); pctx.restore(); });
        const lk = isFb ? { rot: 2.2, dark: 0.16, blur: 0.35 } : { rot: -(ex.look && ex.look.rot ? Math.sign(ex.look.rot) * 2.6 : 2.6), dark: 0.2, blur: 0.4 };
        const photo = document.createElement('canvas');
        photo.width = W + 140; photo.height = H + 140;
        const c = photo.getContext('2d');
        c.fillStyle = '#7a6a58'; c.fillRect(0, 0, photo.width, photo.height);
        c.save(); c.translate(photo.width / 2, photo.height / 2); c.rotate(lk.rot * Math.PI / 180);
        c.filter = `blur(${lk.blur}px)`; c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 16;
        c.drawImage(paper, -W / 2, -H / 2); c.restore(); c.filter = 'none';
        const g = c.createLinearGradient(0, 0, photo.width, photo.height);
        g.addColorStop(0, `rgba(0,0,0,${lk.dark * 0.3})`); g.addColorStop(1, `rgba(0,0,0,${lk.dark})`);
        c.fillStyle = g; c.fillRect(0, 0, photo.width, photo.height);
        return photo.toDataURL('image/jpeg', 0.8);
      }
      const HAND_PHOTO_CACHE = new Map();
      const handPhoto = (ex, part) => { const k = ex.title + '|' + part; if (!HAND_PHOTO_CACHE.has(k)) HAND_PHOTO_CACHE.set(k, drawHandPhoto(ex, part)); return HAND_PHOTO_CACHE.get(k); };
      // 손글씨 글꼴은 사진 예시를 쓸 때만 불러옴(다 불러온 뒤에 그려야 늘 같은 사진 → 다시 읽으면 저장된 결과)
      let handFontReady = false, handFontP = null;
      function ensureHandFont() {
        if (handFontP) return handFontP;
        // v316: 구글 글꼴은 글자 묶음별로 나눠 받아서, 쓰는 글자를 다 받기 전에 그리면 일부 글자만 다른 글꼴(다른 크기)로 그려졌음
        // (사용자 12-31 "사진 속 글 폰트 크기가 뒤죽박죽") → 사진에 쓰는 글자를 전부 먼저 받은 뒤에 그림
        handFontP = new Promise(res => {
          const done = () => { if (!handFontReady) { handFontReady = true; HAND_PHOTO_CACHE.clear(); EXAMPLE_PHOTO_CACHE.clear(); } res(); };
          try {
            const t = setTimeout(done, 8000);
            const printed = ESSAY_EXAMPLES.map(ex => [ex.passage.join(''), ex.question, (ex.guide || []).join(''), '인문논술 예시 문제지 (직접 만든 예시)문제 및 채점 기준[채점 기준]- 0123456789 -'].join('')).join('');
            const hand = ESSAY_EXAMPLES.map(ex => ex.student + ex.feedback).join('') + '첨삭 (선생님)';
            const uniq = (t) => Array.from(new Set(Array.from(t))).join('');
            const loadAll = () => {
              if (!(document.fonts && document.fonts.load)) return Promise.resolve();
              const P = uniq(printed), H = uniq(hand);
              return Promise.all([document.fonts.load(BODY_FONT, P), document.fonts.load(BOLD_FONT, P), document.fonts.load(HEAD_FONT, P), document.fonts.load(HAND_FONT, H), document.fonts.load('bold ' + HAND_FONT, H)]);
            };
            const l = document.createElement('link');
            l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap';
            l.onload = () => { loadAll().then(() => { clearTimeout(t); done(); }, () => { clearTimeout(t); done(); }); };
            l.onerror = () => { loadAll().then(() => { clearTimeout(t); done(); }, () => { clearTimeout(t); done(); }); };
            document.head.appendChild(l);
          } catch (e) { done(); }
        });
        return handFontP;
      }
      let essayExMode = 'text';
      try { if (localStorage.getItem('sm_essay_ex_mode') === 'photo') essayExMode = 'photo'; } catch (e) {}
      const exPromptText = (ex) => `${ex.passage.join('\n\n')}\n\n${ex.question}\n[채점 기준]\n${(ex.guide || []).join('\n')}`;
      async function fillEssayExample(i) {
        const ex = ESSAY_EXAMPLES[i];
        if (!ex) return;
        const photoMode = essayExMode === 'photo';
        document.getElementById('essayTitleInput').value = ex.title;
        const note = document.getElementById('promptNoteInput');
        const ar = document.getElementById('analysisResultCard'); if (ar) ar.classList.add('hidden');
        if (typeof window.smClearOcrPhotos === 'function') window.smClearOcrPhotos();
        if (!photoMode) {
          // 글 예시: 제시문·문제도 글로, 학생 글·첨삭도 글로
          if (typeof window.smSetPassagePhotos === 'function') window.smSetPassagePhotos([], []);
          if (note) note.value = exPromptText(ex);
          document.getElementById('studentEssayInput').value = ex.student;
          document.getElementById('teacherFeedbackInput').value = ex.feedback;
          ['essay', 'feedback'].forEach(k => window.smOcrSetStatus && window.smOcrSetStatus(k, '글을 붙여 넣거나, 사진을 올리면 글자를 읽어 넣어요'));
          updateEssayInputStats();
          return true;
        }
        // 사진 예시: 제시문·문제 사진 + 학생 답안 사진 + 첨삭 사진, 학생 글·첨삭은 사진에서 글자를 읽어 넣음
        if (note) note.value = '';
        document.getElementById('studentEssayInput').value = '';
        document.getElementById('teacherFeedbackInput').value = '';
        updateEssayInputStats();
        await ensureHandFont();
        const tags = ['가', '나', '다', '라', '마'];
        if (typeof window.smSetPassagePhotos === 'function') window.smSetPassagePhotos(
          ex.passage.map((_, k) => ({ name: `예시 ${i + 1} 제시문 (${tags[k]}) (${ex.photo}).jpg`, dataUrl: makeExamplePhoto(ex, 'passage:' + k), mimeType: 'image/jpeg' })),
          [{ name: `예시 ${i + 1} 문제·채점 기준 (${ex.photo}).jpg`, dataUrl: makeExamplePhoto(ex, 'guide'), mimeType: 'image/jpeg' }]);
        if (typeof window.smOcrImages !== 'function') return false;
        const jobs = [window.smOcrImages('essay', [{ name: `예시 ${i + 1} 학생 답안 사진.jpg`, dataUrl: handPhoto(ex, 'student'), mimeType: 'image/jpeg' }])];
        if (ex.feedback) jobs.push(window.smOcrImages('feedback', [{ name: `예시 ${i + 1} 첨삭 사진.jpg`, dataUrl: handPhoto(ex, 'feedback'), mimeType: 'image/jpeg' }]));
        const res = await Promise.all(jobs);
        return res.every(Boolean);
      }
      // v316: 예시를 넣으면 제시문·문제 요약까지 바로 함(사용자 12-31 "요약도 안 되고")
      async function summarizeAfterFill() {
        const btn = document.getElementById('summarizePromptBtn');
        if (!btn || btn.disabled) return;
        btn.click();
        const t0 = Date.now();
        await new Promise(r => setTimeout(r, 300));
        while (btn.disabled && Date.now() - t0 < 120000) await new Promise(r => setTimeout(r, 400));
      }
      async function fillAndSummarize(i) {
        const ok = await fillEssayExample(i);
        if (ok === false) return false;
        await summarizeAfterFill();
        return true;
      }
      async function runEssayExample(i) {
        if (await fillAndSummarize(i) === false) return;
        handleAnalyzeEssay();
      }
      function renderEssayExamples() {
        const list = document.getElementById('essayExampleList');
        if (!list) return;
        const photoMode = essayExMode === 'photo';
        const photosReady = !photoMode || handFontReady;
        if (photoMode && !handFontReady) ensureHandFont().then(() => { if (essayExMode === 'photo') renderEssayExamples(); });
        document.querySelectorAll('[data-ex-mode]').forEach(b => { const on = b.dataset.exMode === essayExMode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
        const help = document.getElementById('essayExampleModeHelp');
        if (help) help.textContent = photoMode
          ? '분석기에 제시문 사진(한 장에 하나씩), 문제·채점 기준 사진, 학생 답안 사진, 첨삭 사진을 그대로 넣고 돌려요. 학생 글과 첨삭은 사진에서 글자를 읽어 칸에 넣고, 제시문 요약까지 바로 해요. 사진은 일부러 기울이거나 어둡거나 흐리게 찍은 것처럼 만들었어요.'
          : '제시문·문제, 학생 글, 첨삭을 모두 글로 칸에 넣고 제시문 요약까지 바로 해요. 사진 없이 붙여 넣어 쓰는 방식이에요.';
        list.innerHTML = ESSAY_EXAMPLES.map((ex, i) => `
          <div class="rounded-xl border border-slate-200 bg-white p-3 flex flex-col gap-2 min-w-0">
            <div class="text-[11px] font-semibold text-indigo-600">${escapeHtml(ex.kind)}${photoMode ? ' · ' + escapeHtml(ex.photo) : ''}</div>
            <div class="text-xs font-bold text-slate-900 break-keep">${escapeHtml(ex.title)}</div>
            ${photoMode && !photosReady ? '<div class="text-xs text-slate-400" style="height:96px;display:flex;align-items:center">사진을 준비하는 중이에요...</div>' : photoMode
              ? `<div class="grid grid-cols-${ex.feedback ? 2 : 1} gap-1.5"><img src="${handPhoto(ex, 'student')}" alt="학생 답안 사진" class="w-full object-cover rounded-lg border border-slate-200" style="height:96px;object-position:top">${ex.feedback ? `<img src="${handPhoto(ex, 'feedback')}" alt="첨삭 사진" class="w-full object-cover rounded-lg border border-slate-200" style="height:96px;object-position:top">` : ''}</div>`
              : `<p class="text-xs text-slate-600 leading-relaxed line-clamp-3">${escapeHtml(ex.student)}</p>`}
            <details class="text-xs text-slate-600">
              <summary class="cursor-pointer font-semibold text-slate-700">전문 보기</summary>
              <div class="mt-1.5 space-y-2 max-h-60 overflow-y-auto">
                <div><div class="font-semibold text-slate-800">${photoMode ? `1번 칸 사진: 제시문 ${ex.passage.length}장` : '제시문 (글로 넣음)'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.passage.join('\n\n'))}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '2번 칸 사진: 문제·채점 기준' : '문제·채점 기준 (글로 넣음)'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.question + '\n[채점 기준]\n' + (ex.guide || []).join('\n'))}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '학생 답안 사진의 글' : '학생 글'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.student)}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '첨삭 사진의 글' : '선생님 첨삭'}</div><p class="whitespace-pre-wrap leading-relaxed">${ex.feedback ? escapeHtml(ex.feedback) : '(없음, 학생 글만으로 분석)'}</p></div>
              </div>
            </details>
            <div class="flex flex-wrap gap-1.5 mt-auto pt-1">
              <button type="button" data-ex-fill="${i}" class="px-2.5 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700">${photoMode ? '사진 넣고 요약' : '글 넣고 요약'}</button>
              <button type="button" data-ex-run="${i}" class="px-2.5 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">넣고 바로 분석</button>
            </div>
          </div>`).join('');
      }
      (function setupEssayExamples() {
        const list = document.getElementById('essayExampleList');
        if (!list) return;
        renderEssayExamples();
        document.querySelectorAll('[data-ex-mode]').forEach(b => b.addEventListener('click', () => {
          essayExMode = b.dataset.exMode === 'photo' ? 'photo' : 'text';
          try { localStorage.setItem('sm_essay_ex_mode', essayExMode); } catch (e) {}
          renderEssayExamples();
        }));
        list.addEventListener('click', async (e) => {
          const f = e.target.closest('[data-ex-fill]');
          const r = e.target.closest('[data-ex-run]');
          if (f) {
            document.getElementById('essayExamplePanel').classList.add('hidden');
            showToast(essayExMode === 'photo' ? '예시 사진을 분석기에 넣었어요. 사진의 글자를 읽고 제시문을 요약하는 중이에요.' : '예시 글을 넣었어요. 제시문을 요약하는 중이에요.');
            const ok = await fillAndSummarize(Number(f.dataset.exFill));
            if (ok) showToast('요약까지 끝났어요. 아래 "강점 · 약점 포인트 요약하기"를 누르면 분석해요.', 'success');
          }
          if (r) { document.getElementById('essayExamplePanel').classList.add('hidden'); runEssayExample(Number(r.dataset.exRun)); }
        });
      })();
      const toggleExamplePanel = () => {
        const p = document.getElementById('essayExamplePanel');
        p.classList.toggle('hidden');
        if (!p.classList.contains('hidden')) { safeIcons(); p.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      };
      document.getElementById('loadSampleEssayBtn').addEventListener('click', toggleExamplePanel);
      document.getElementById('essayExampleTopBtn')?.addEventListener('click', toggleExamplePanel);
      document.getElementById('essayExampleCloseBtn').addEventListener('click', () => document.getElementById('essayExamplePanel').classList.add('hidden'));

      document.getElementById('clearEssayInputsBtn').addEventListener('click', () => {
        document.getElementById('essayTitleInput').value = '';
        document.getElementById('studentEssayInput').value = '';
        document.getElementById('teacherFeedbackInput').value = '';
        document.getElementById('analysisResultCard').classList.add('hidden');
        currentAnalysisDraft = null;
        updateEssayInputStats();
      });

      document.getElementById('analyzeEssayBtn').addEventListener('click', handleAnalyzeEssay);
      document.getElementById('saveAnalysisBtn').addEventListener('click', saveAnalysisToStudent);
      document.getElementById('sendToSmsBtn').addEventListener('click', () => {
        switchTab('sms');
        renderSmsTab('feedback');
      });

      document.getElementById('historySearchInput').addEventListener('input', renderEssayList);

      document.getElementById('essayHistoryList').addEventListener('click', (e) => {
        const viewBtn = e.target.closest('.view-essay-btn');
        if (viewBtn) {
          openEssayDetail(viewBtn.dataset.id);
          return;
        }
        const delBtn = e.target.closest('.delete-essay-btn');
        if (delBtn) {
          const stu = getActiveStudent();
          if (!stu) return;
          stu.essays = stu.essays.filter(item => item.id !== delBtn.dataset.id);
          saveState();
          renderStudentSelector();
          renderHistoryTab();
          showToast('글 기록을 삭제했습니다.');
        }
      });

      document.getElementById('closeEssayModalBtn').addEventListener('click', () => {
        const m = document.getElementById('essayDetailModal');
        m.classList.add('hidden');
        m.classList.remove('flex');
      });

      // Progress
      document.getElementById('addProgressForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const title = document.getElementById('progressTitleInput').value.trim();
        if (!title) return;
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        stu.progress.push({
          id: 'p-' + Date.now(),
          title,
          targetDate: document.getElementById('progressDateInput').value,
          hwStatus: (document.getElementById('progressHwStatusInput')?.value || ''),
          note: document.getElementById('progressNoteInput').value.trim(),
          done: false
        });
        document.getElementById('progressTitleInput').value = '';
        document.getElementById('progressNoteInput').value = '';
        saveState();
        renderStudentSelector();
        renderProgressTab();
        showToast('새 진도를 추가했습니다.', 'success');
      });

      document.getElementById('progressList').addEventListener('change', (e) => {
        if (e.target.classList.contains('progress-toggle')) {
          const stu = getActiveStudent();
          if (!stu) return;
          const item = stu.progress.find(p => p.id === e.target.dataset.id);
          if (item) {
            item.done = e.target.checked;
            saveState();
            renderStudentSelector();
            renderProgressTab();
          }
        }
      });

      document.getElementById('progressList').addEventListener('click', (e) => {
        const hwBtn = e.target.closest('.hw-cycle-btn');
        if (hwBtn) {
          e.preventDefault();
          e.stopPropagation();
          const stu = getActiveStudent();
          if (!stu) return;
          const item = stu.progress.find(p => p.id === hwBtn.dataset.id);
          if (item) {
            const order = ['', '완료', '부분완료', '미완료'];
            const idx = order.indexOf(item.hwStatus || '');
            item.hwStatus = order[(idx + 1) % order.length];
            saveState();
            renderProgressTab();
          }
          return;
        }
        const delBtn = e.target.closest('.delete-progress-btn');
        if (delBtn) {
          const stu = getActiveStudent();
          if (!stu) return;
          stu.progress = stu.progress.filter(p => p.id !== delBtn.dataset.id);
          saveState();
          renderStudentSelector();
          renderProgressTab();
          showToast('진도 항목을 삭제했습니다.');
        }
      });


      document.querySelectorAll('.hw-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          currentHwFilter = btn.dataset.filter;
          document.querySelectorAll('.hw-filter-btn').forEach(b => {
            const act = b.dataset.filter === currentHwFilter;
            b.className = `hw-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold ${act ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`;
          });
          renderHomeworkTab();
        });
      });

      document.getElementById('addHomeworkForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = document.getElementById('hwTitleInput').value.trim();
        if (!title) return;
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        const _hs = document.getElementById('hwStartDateInput').value, _hd = document.getElementById('hwDueDateInput').value;
        if (_hs && _hd && _hd < _hs) { showToast('마감일이 시작일보다 빨라요. 날짜를 다시 골라 주세요.', 'warning'); return; }
        if (!Array.isArray(stu.homeworks)) stu.homeworks = [];
        stu.homeworks.push({
          id: 'hw-' + Date.now(),
          title,
          startDate: document.getElementById('hwStartDateInput').value || tdLocalDate(new Date()),
          dueDate: document.getElementById('hwDueDateInput').value,
          category: document.getElementById('hwCategoryInput').value,
          status: document.getElementById('hwStatusInput').value,
          note: document.getElementById('hwNoteInput').value.trim(),
          feedback: ''
        });
        document.getElementById('hwTitleInput').value = '';
        document.getElementById('hwNoteInput').value = '';
        saveState();
        renderHomeworkTab();
        showToast('과제를 등록했습니다.', 'success');
      });

      document.getElementById('homeworkList')?.addEventListener('click', (e) => {
        const cyc = e.target.closest('.hw-status-cycle');
        if (cyc) {
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.homeworks)) return;
          const item = stu.homeworks.find(h => h.id === cyc.dataset.id);
          if (item) {
            const ord = ['미완료', '부분완료', '완료'];
            item.status = ord[(ord.indexOf(item.status || '미완료') + 1) % ord.length];
            saveState();
            renderHomeworkTab();
          }
          return;
        }
        const del = e.target.closest('.delete-hw-btn');
        if (del) {
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.homeworks)) return;
          stu.homeworks = stu.homeworks.filter(h => h.id !== del.dataset.id);
          saveState();
          renderHomeworkTab();
          showToast('과제를 삭제했습니다.');
        }
      });

      document.getElementById('homeworkList')?.addEventListener('change', (e) => {
        if (e.target.classList.contains('hw-date-input')) {
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.homeworks)) return;
          const item = stu.homeworks.find(h => h.id === e.target.dataset.id);
          const field = e.target.dataset.field === 'startDate' ? 'startDate' : 'dueDate';
          if (!item) return;
          const next = { startDate: item.startDate || '', dueDate: item.dueDate || '', [field]: e.target.value };
          if (next.startDate && next.dueDate && next.dueDate < next.startDate) {
            showToast('마감일이 시작일보다 빨라요. 날짜를 다시 골라 주세요.', 'warning');
            e.target.value = item[field] || '';
            return;
          }
          item[field] = e.target.value;
          saveState();
          renderHomeworkTab();
          showToast('과제 기간을 바꿨어요.', 'success');
          return;
        }
        if (e.target.classList.contains('hw-feedback-input')) {
          const stu = getActiveStudent();
          if (!stu || !Array.isArray(stu.homeworks)) return;
          const item = stu.homeworks.find(h => h.id === e.target.dataset.id);
          if (item) {
            item.feedback = e.target.value.trim();
            saveState();
            showToast('과제 피드백을 저장했습니다.', 'success');
          }
        }
      });

      // Attendance
      document.querySelectorAll('.att-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          currentAttendanceFilter = btn.dataset.filter;
          document.querySelectorAll('.att-filter-btn').forEach(b => {
            const active = b.dataset.filter === currentAttendanceFilter;
            b.className = `att-filter-btn px-3 py-1 rounded-lg text-xs font-semibold ${active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`;
          });
          renderAttendanceTab();
        });
      });

      document.getElementById('addAttendanceForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const date = document.getElementById('attDateInput').value;
        if (!date) return;
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        { const _te = smTimeErr(document.getElementById('attTimeInput').value); if (_te) { showToast(_te, 'warning'); return; } }
        const _st = document.getElementById('attStatusInput').value;
        let _mf = '';
        if (_st === '보강') {
          _mf = document.getElementById('attMakeupFor').value;
          if (!_mf || !mkInfo(stu).free.some(a => a.id === _mf)) { showToast('결석이 있어야 보강을 기록할 수 있어요.', 'warning'); mkSyncAddForm(); return; }
        }
        stu.attendance.push({
          id: 'a-' + Date.now(),
          date,
          status: _st,
          ...(_mf ? { makeupFor: _mf } : {}),
          time: document.getElementById('attTimeInput').value.trim() || '19:00~21:00',
          memo: document.getElementById('attMemoInput').value.trim()
        });
        if (_mf) mpDropFor(stu, _mf);
        document.getElementById('attMemoInput').value = '';
        saveState();
        renderStudentSelector();
        renderAttendanceTab();
        showToast('출결 기록을 저장했습니다.', 'success');
      });

      const editAttModal = document.getElementById('editAttendanceModal');
      const closeEditAttModal = () => { editAttModal.classList.add('hidden'); editAttModal.classList.remove('flex'); };
      document.getElementById('closeEditAttBtn').addEventListener('click', closeEditAttModal);
      document.getElementById('cancelEditAttBtn').addEventListener('click', closeEditAttModal);

      document.getElementById('editAttendanceForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('editAttId').value;
        const stu = getActiveStudent();
        if (!stu) return;
        const rec = stu.attendance.find(a => a.id === id);
        if (rec) {
          { const _te = smTimeErr(document.getElementById('editAttTime').value); if (_te) { showToast(_te, 'warning'); return; } }
          const _ns = document.getElementById('editAttStatus').value;
          if (rec.status === '결석' && _ns !== '결석' && mkInfo(stu).linked[rec.id]) { showToast('이 결석에는 보강 기록이 있어요. 보강 기록을 먼저 지우거나 바꿔 주세요.', 'warning'); return; }
          if (_ns === '보강') {
            const _mf = document.getElementById('editAttMakeupFor').value;
            const _ok = mkInfo(stu, rec.id).free.some(a => a.id === _mf);
            if (!_mf || !_ok) { showToast('결석이 있어야 보강으로 바꿀 수 있어요.', 'warning'); return; }
            rec.makeupFor = _mf;
          } else delete rec.makeupFor;
          rec.date = document.getElementById('editAttDate').value;
          rec.status = _ns;
          rec.time = document.getElementById('editAttTime').value.trim() || '19:00~21:00';
          rec.memo = document.getElementById('editAttMemo').value.trim();
          saveState();
          renderStudentSelector();
          renderAttendanceTab();
          showToast('출결 기록을 수정했습니다.', 'success');
        }
        closeEditAttModal();
      });

      document.getElementById('attendanceTableBody').addEventListener('click', (e) => {
        const editBtn = e.target.closest('.edit-att-btn');
        if (editBtn) {
          const stu = getActiveStudent();
          if (!stu) return;
          const rec = stu.attendance.find(a => a.id === editBtn.dataset.id);
          if (rec) {
            document.getElementById('editAttId').value = rec.id;
            document.getElementById('editAttDate').value = rec.date;
            document.getElementById('editAttStatus').value = rec.status;
            { const _w = document.getElementById('editAttMakeupWrap'); const _n = mkFillSelect(document.getElementById('editAttMakeupFor'), stu, rec.id, rec.makeupFor || ''); const _o = document.querySelector('#editAttStatus option[value="보강"]'); if (_o) _o.disabled = !_n && rec.status !== '보강'; if (_w) _w.classList.toggle('hidden', rec.status !== '보강'); }
            document.getElementById('editAttTime').value = rec.time || '';
            document.getElementById('editAttMemo').value = rec.memo || '';
            editAttModal.classList.remove('hidden');
            editAttModal.classList.add('flex');
          }
          return;
        }
        const delBtn = e.target.closest('.delete-att-btn');
        if (delBtn) {
          const stu = getActiveStudent();
          if (!stu) return;
          if (mkInfo(stu).linked[delBtn.dataset.id] && !mkInfo(stu).linked[delBtn.dataset.id].legacy) { showToast('이 결석에는 보강 기록이 있어요. 보강 기록을 먼저 지워 주세요.', 'warning'); return; }
          stu.attendance = stu.attendance.filter(a => a.id !== delBtn.dataset.id);
          saveState();
          renderStudentSelector();
          renderAttendanceTab();
          showToast('출결 기록을 삭제했습니다.');
        }
      });


      // SMS Custom Format
      document.querySelectorAll('.sms-var-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const ta = document.getElementById('customSmsFormatInput');
          const v = chip.dataset.var;
          const start = ta.selectionStart || 0;
          const end = ta.selectionEnd || 0;
          ta.value = ta.value.slice(0, start) + v + ta.value.slice(end);
          ta.focus();
          ta.setSelectionRange(start + v.length, start + v.length);
        });
      });

      document.getElementById('saveCustomFormatBtn').addEventListener('click', () => {
        state.customSmsFormat = document.getElementById('customSmsFormatInput').value;
        saveState();
        document.getElementById('smsBodyInput').value = applyCustomSmsFormat(state.customSmsFormat);
        updateSmsLinkAndCount();
        showToast('나만의 문자 양식이 저장되었습니다.', 'success');
      });

      document.getElementById('applyCustomFormatBtn').addEventListener('click', () => {
        const fmt = document.getElementById('customSmsFormatInput').value;
        document.getElementById('smsBodyInput').value = applyCustomSmsFormat(fmt);
        updateSmsLinkAndCount();
        showToast('지정한 양식으로 문자 내용을 채웠습니다.', 'info');
      });

      document.getElementById('smsPhoneInput').addEventListener('input', updateSmsLinkAndCount);
      document.getElementById('smsBodyInput').addEventListener('input', updateSmsLinkAndCount);

      document.getElementById('copySmsBtn').addEventListener('click', async () => {
        const text = document.getElementById('smsBodyInput').value;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            throw new Error('fallback');
          }
          showToast('카톡/문자에 바로 붙여넣기 할 수 있게 복사했어요!', 'success');
        } catch (err) {
          const ta = document.getElementById('smsBodyInput');
          ta.select();
          document.execCommand('copy');
          showToast('카톡/문자에 바로 붙여넣기 할 수 있게 복사했어요!', 'success');
        }
      });

      // 카톡 공유하기: 휴대폰 공유 창(무료, 등록 필요 없음). 공유 창이 없는 PC에서는 복사로 대신함
      document.getElementById('shareKakaoBtn').addEventListener('click', async () => {
        const text = document.getElementById('smsBodyInput').value.trim();
        if (!text) { showToast('먼저 보낼 내용을 만들어 주세요.', 'warning'); return; }
        if (navigator.share) {
          try { await navigator.share({ text }); return; }
          catch (err) { if (err && err.name === 'AbortError') return; }
        }
        document.getElementById('copySmsBtn').click();
        showToast('이 기기는 공유 창이 없어서 복사했어요. 카카오톡에 붙여 넣어 주세요.', 'info');
      });

      document.getElementById('logSmsSentBtn').addEventListener('click', () => {
        const stu = getActiveStudent();
        if (!stu) { showToast('먼저 학생을 추가해 주세요.', 'warning'); return; }
        const phone = document.getElementById('smsPhoneInput').value.trim();
        const body = document.getElementById('smsBodyInput').value.trim();
        if (!body) return;
        stu.smsHistory = stu.smsHistory || [];
        stu.smsHistory.push({
          id: 's-' + Date.now(),
          date: new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
          phone,
          body
        });
        if (phone && phone !== stu.parentPhone) stu.parentPhone = phone;
        saveState();
        renderSmsTab('feedback');
        showToast('문자 발송 이력을 저장했습니다.', 'success');
      });

      // Add Student Modal
      const addStuModal = document.getElementById('addStudentModal');
      const closeAddModal = () => { addStuModal.classList.add('hidden'); addStuModal.classList.remove('flex'); };
      document.getElementById('openAddStudentBtn')?.addEventListener('click', () => {
        addStuModal.classList.remove('hidden');
        addStuModal.classList.add('flex');
      });
      document.getElementById('closeAddStudentBtn').addEventListener('click', closeAddModal);
      document.getElementById('cancelAddStudentBtn').addEventListener('click', closeAddModal);
      document.getElementById('addStudentForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = document.getElementById('newStudentName').value.trim();
        if (!name) return;
        const newStu = {
          id: 'stu-' + Date.now(),
          name,
          grade: document.getElementById('newStudentGrade').value.trim() || '학년 미정',
          subject: document.getElementById('newStudentSubject').value || '인문논술',
          parentPhone: '',
          goal: '',
          koreanScores: [],
          essays: [],
          progress: [],
          attendance: [],
          smsHistory: []
        };
        state.students.push(newStu);
        state.activeStudentId = newStu.id;
        saveState();
        closeAddModal();
        e.target.reset();
        renderAll();
        showToast(`${name} 학생이 추가되었습니다.`, 'success');
      });

      // Delete Student Modal
      const deleteStuModal = document.getElementById('deleteStudentModal');
      const closeDeleteModal = () => { deleteStuModal.classList.add('hidden'); deleteStuModal.classList.remove('flex'); };
      document.getElementById('deleteStudentBtn')?.addEventListener('click', () => {
        const stu = getActiveStudent();
        if (!stu) {
          showToast('삭제할 학생이 없습니다.', 'warning');
          return;
        }
        document.getElementById('deleteStudentTargetName').textContent = `${stu.name} (${stu.grade || '학년 미정'})`;
        deleteStuModal.classList.remove('hidden');
        deleteStuModal.classList.add('flex');
      });
      document.getElementById('closeDeleteStudentBtn').addEventListener('click', closeDeleteModal);
      document.getElementById('cancelDeleteStudentBtn').addEventListener('click', closeDeleteModal);
      document.getElementById('confirmDeleteStudentBtn').addEventListener('click', () => {
        const targetId = window._pendingDeleteStudentId || (getActiveStudent() && getActiveStudent().id);
        window._pendingDeleteStudentId = null;
        const stu = (state.students || []).find(s => s.id === targetId);
        if (!stu) {
          closeDeleteModal();
          return;
        }
        const deletedName = stu.name;
        state.students = state.students.filter(s => s.id !== stu.id);
        if (state.activeStudentId === stu.id) {
          state.activeStudentId = state.students.length ? state.students[0].id : null;
        }
        saveState();
        closeDeleteModal();
        renderAll();
        showToast(`${deletedName} 학생을 삭제했습니다.`, 'info');
      });



      // Prompt & Guide Screenshot Summarizer
      let passageImages = [];
      let guideImages = [];

