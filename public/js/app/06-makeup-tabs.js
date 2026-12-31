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
      const ESSAY_EXAMPLES = [
        {
          kind: '학생 글 + 첨삭', photo: '기울어진 사진',
          title: '3회차 - 플랫폼 노동자의 법적 보호 필요성',
          passage: ['(가) 플랫폼 노동자는 앱을 켜고 끄는 시간을 스스로 정할 수 있어 겉으로는 자유로워 보인다. 출근 시간도, 상사도 없다. 그러나 노동자가 실제로 일하는 방식을 들여다보면 사정이 다르다. 배차 알고리즘은 주문을 자주 거절하는 노동자, 곧 수락률이 낮은 노동자에게 일감을 덜 준다. 정해진 시간 안에 배달을 마치지 못하면 평점이 깎이고, 평점이 일정 수준 아래로 떨어지면 한동안 주문을 받지 못하기도 한다. 노동자는 이 기준이 어떻게 정해지는지 알지 못하며, 기준에 이의를 제기할 길도 마땅치 않다. 결국 노동자는 일감을 잃지 않기 위해 들어오는 주문을 거의 다 받아들이고, 정해진 경로와 시간에 맞춰 움직인다. 쉬고 싶은 날에도 다음 날 배차가 줄어들까 봐 앱을 끄지 못한다는 노동자도 많다. 사람 관리자가 직접 지시하지 않을 뿐, 이런 방식은 사실상 업무 지시와 다르지 않다. 겉으로 드러난 선택의 자유는 일감을 얻기 위한 조건 앞에서 크게 줄어든다.',
            '(나) 현행법은 사용자와 근로계약을 맺은 사람만 근로자로 보아 산재보험과 최저임금 같은 보호를 보장한다. 이 기준은 공장이나 사무실처럼 한 사용자 아래에서 정해진 시간에 일하는 노동을 전제로 만들어졌다. 계약서상 개인사업자로 등록된 플랫폼 노동자는 이 보호에서 빠진다. 배달 중에 다쳐도 치료비를 스스로 부담해야 하는 경우가 생기는 것이다. 오래 일하고도 최저임금보다 적게 버는 달이 있지만, 이를 문제 삼을 법적 근거도 약하다. 이런 문제가 커지자 일부 나라는 계약의 이름보다 일하는 방식에서 드러나는 실질적 종속성을 기준으로 노동자성을 판단하기 시작했다. 일하는 사람이 일의 방식과 대가를 스스로 정할 수 있는지, 다른 사람의 평가와 통제를 받는지를 따져 보는 것이다. 다만 이런 판단에는 반대 의견도 있다. 플랫폼 노동자를 모두 근로자로 보면 기업이 비용 부담 때문에 일감을 줄이거나, 노동자가 원하는 때에만 일하는 유연함이 사라질 수 있다는 것이다.'],
          question: '[문제] 제시문 (가)와 (나)를 바탕으로 플랫폼 노동자의 법적 보호 필요성에 대한 자신의 견해를 서술하시오. (400자 안팎)',
          guide: ['1. (가)에서 배차 불이익과 평점 감점을 사실상의 업무 지시로 해석했는가', '2. (나)의 계약 형식 기준과 실질적 종속성 기준의 차이를 짚었는가', '3. 두 제시문을 이어 법적 보호가 필요한 이유를 근거와 함께 밝혔는가'],
          student: '플랫폼 노동자는 앱을 켜고 끄는 시간을 스스로 정하므로 겉으로는 자유롭게 일하는 것처럼 보인다. 그러나 실제로는 알고리즘의 지시를 받는다. 수락률이 낮으면 일감이 줄고, 배달이 늦으면 평점이 깎이기 때문이다. 그런데 현행법은 근로계약을 맺은 사람만 근로자로 보기 때문에, 계약상 개인사업자인 플랫폼 노동자는 산재보험 같은 보호를 받기 어렵다. 일하는 방식은 근로자와 다르지 않은데 계약서의 이름 때문에 보호에서 빠지는 것은 공정하지 않다. 물론 이들을 근로자로 보면 일하는 시간을 고르는 자유가 줄어든다는 걱정도 있다. 하지만 시간을 고를 자유와 다쳤을 때 보호받을 권리는 함께 보장될 수 있다. 따라서 계약의 형식보다 실질적인 종속성을 기준으로 노동자성을 인정하도록 법을 고쳐야 한다.',
          feedback: '[강점] (가)의 배차 불이익과 평점 감점을 근거로 들어 "겉으로는 자유, 실제로는 지시"라는 대립을 정확히 잡음.\n[강점] 시간 선택의 자유가 줄어든다는 반론을 먼저 짚고 다시 답해 주장이 단단해짐.\n[보완] 반론에 대한 답("함께 보장될 수 있다")에 이유가 없음. 어떻게 함께 보장되는지 한 문장 더 필요.\n[보완] (나)의 "일부 나라" 사례를 쓰지 않아, 실질적 종속성 기준이 실제로 쓰일 수 있다는 점이 드러나지 않음.',
          look: { rot: -4.5, dark: 0.12, blur: 0.4 }
        },
        {
          kind: '학생 글만 (첨삭 없이)', photo: '어두운 사진',
          title: '5회차 - 제시문 (가)·(나)의 행복관 비교',
          passage: ['(가) 행복은 원하는 것을 얻었을 때 느끼는 만족이다. 배고픈 사람이 음식을 먹을 때, 추위에 떨던 사람이 따뜻한 방에 들어갈 때, 오래 갖고 싶던 물건을 마침내 손에 넣을 때 사람은 행복하다고 말한다. 이때의 행복은 누가 가르쳐 주지 않아도 누구나 바로 알 수 있는 분명한 느낌이다. 그러므로 행복을 늘리는 길도 분명하다. 원하는 것을 더 많이, 더 자주 채우면 된다. 욕구가 채워질수록 사람은 더 행복해지고, 채워지지 못한 욕구가 많을수록 불행해진다. 물론 욕구에는 큰 것과 작은 것이 있지만, 크든 작든 채워졌을 때 기쁨을 느낀다는 점에서는 다르지 않다. 어떤 삶이 좋은지 판단하는 기준도 여기에서 나온다. 한 사람이 바라는 것을 얼마나 이루었는지, 그 사람이 얼마나 자주 만족을 느끼는지를 보면 그 삶이 행복한지 알 수 있다.',
            '(나) 행복은 한순간의 만족이 아니라 덕을 꾸준히 실천하는 삶 그 자체에 있다. 한 번 용감하게 행동했다고 용감한 사람이 되지 않듯이, 하루 기분이 좋았다고 행복한 삶을 산다고 말할 수는 없다. 덕은 같은 행동을 오랫동안 되풀이하며 몸에 밴 성품이다. 그리고 덕은 혼자 있을 때가 아니라 이웃과 공동체 안에서 함께 살아가며 길러진다. 정의로움은 다른 사람과 무엇을 나눌 때 드러나고, 너그러움은 다른 사람의 잘못을 마주할 때 시험된다. 공동체를 떠나 홀로 사는 사람은 이런 덕을 기를 기회조차 갖기 어렵다. 그러므로 행복은 개인의 마음속에 홀로 있는 것이 아니라 다른 사람과의 관계 속에서 완성된다. 좋은 삶은 내가 무엇을 얼마나 가졌는지가 아니라, 함께 사는 사람들 속에서 내가 어떤 사람이 되었는지로 판단해야 한다.'],
          question: '[문제] 제시문 (가)와 (나)의 행복관을 비교하고, 어느 관점이 더 타당한지 자신의 견해를 밝히시오. (500자 안팎)',
          guide: ['1. (가)의 욕구 충족과 (나)의 덕의 실천을 정확히 대비했는가', '2. (나)가 행복을 개인의 마음이 아니라 공동체와 관계 속에서 찾는다는 점을 짚었는가', '3. 자신의 견해에 근거를 두 가지 이상 들었는가'],
          student: '제시문 (가)는 행복을 욕구의 충족으로 본다. 배고플 때 음식을 먹고 갖고 싶던 물건을 얻을 때처럼, 원하는 것을 얻었을 때 느끼는 만족이 곧 행복이며 욕구가 많이 채워질수록 더 행복해진다는 것이다. 반면 제시문 (나)는 행복을 덕을 꾸준히 실천하는 삶 그 자체로 본다. 즉 (나)에서 행복은 무엇을 얻은 결과가 아니라 꾸준한 활동 속에 있다. 두 제시문은 행복을 개인의 내면에서 찾는다는 점에서는 비슷하지만, (가)는 욕구가 채워질 때의 만족에, (나)는 삶 전체의 방향에 초점을 둔다는 점에서 다르다. 나는 (나)의 관점이 더 타당하다고 생각한다. 왜냐하면 욕구는 끝이 없어서 하나를 채워도 곧 또 다른 욕구가 생기기 때문이다. 새 휴대폰을 샀을 때의 기쁨이 몇 주 지나면 사라지고 다른 물건을 갖고 싶어지는 것처럼, 욕구 충족에서 오는 행복은 오래가지 않는다. 그러므로 행복을 오래 누리려면 (나)처럼 꾸준한 실천에서 행복을 찾아야 한다.',
          feedback: '',
          look: { rot: 1.8, dark: 0.42, blur: 0.3 }
        },
        {
          kind: '요약형 답안 + 짧은 첨삭', photo: '흐린 사진',
          title: '7회차 - 제시문 (다) 요약 (200자)',
          passage: ['(다) 기술 발전이 일자리를 없앤다는 걱정은 오래되었다. 19세기 영국의 직물 공장에 기계가 들어왔을 때 많은 직공이 일자리를 잃었고, 일부는 기계를 부수며 저항하기도 했다. 그러나 시간이 지나자 기계를 만들고 고치는 일, 늘어난 옷감을 실어 나르고 파는 일처럼 새로운 일자리가 생겨났다. 옷감 값이 싸지자 더 많은 사람이 옷을 사게 되었고, 그만큼 공장도 늘어났다. 이런 역사를 보면 기술 발전이 일자리의 전체 수를 반드시 줄인다고 단정하기는 어렵다. 다만 새 일자리로 옮겨 가는 과정은 저절로 이루어지지 않는다. 일자리를 잃은 직공이 곧바로 기계를 고치는 기술자가 될 수는 없었고, 그사이 많은 가정이 오랫동안 가난에 시달렸다. 새로 생긴 일자리가 일자리를 잃은 바로 그 사람들에게 돌아가지 않았기 때문이다. 오늘날 인공지능과 자동화를 둘러싼 걱정도 이와 닮아 있다. 따라서 기술 발전의 혜택을 함께 누리려면, 일자리를 잃은 사람이 새 기술을 배울 수 있는 재교육과 그동안의 생활을 받쳐 줄 사회 안전망이 함께 마련되어야 한다.'],
          question: '[문제] 제시문 (다)를 200자 안팎으로 요약하시오. (자신의 의견은 쓰지 말 것)',
          guide: ['1. 기계로 일자리를 잃는 면과 새 일자리가 생기는 면을 함께 요약했는가', '2. 일자리 전환이 저절로 되지 않는 이유와 재교육·사회 안전망을 담았는가', '3. 자신의 의견이나 평가를 넣지 않았는가 (넣으면 감점)'],
          student: '제시문 (다)는 기술 발전이 일자리를 없앤다는 오래된 걱정을 다룬다. 글쓴이는 과거 산업혁명 때도 기계가 사람을 대체했지만 새로운 직업이 많이 생겼고, 옷감 값이 싸져 공장도 늘어났다고 말한다. 또한 기술은 사람의 일을 돕는 도구이므로 걱정할 필요가 없다고 본다. 결국 기술 발전은 좋은 것이고 우리는 이를 받아들여야 한다.',
          feedback: '[보완] 마지막 문장은 제시문에 없는 학생 자신의 평가라 "의견은 쓰지 말 것" 조건에 어긋남.\n[보완] "새로운 직업이 많이 생겼다"의 제시문 속 사례(기계를 만들고 고치는 일)가 빠짐.',
          look: { rot: 0.8, dark: 0.15, blur: 1.6 }
        }
      ];
      // 예시 사진: 화면에서 시험지를 그린 뒤 '대충 찍은 사진'처럼 기울이기·어둡게·흐리게 해서 만듦(서버·외부 파일 없음)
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
        const font = '22px "Noto Serif KR", "Nanum Myeongjo", serif';
        pctx.font = font;
        const wrapLines = (text) => {
          const out = []; let line = '';
          for (const ch of String(text)) {
            const t = line + ch;
            if (pctx.measureText(t).width > W - PAD * 2 && line) { out.push(line); line = ch.trim() ? ch : ''; } else line = t;
          }
          if (line) out.push(line);
          return out;
        };
        const blocks = [];
        const isGuide = part === 'guide';
        if (!isGuide) {
          blocks.push({ t: '논술 예시 제시문 (직접 만든 예시)', f: 'bold 26px "Noto Sans KR", sans-serif', gap: 18 });
          ex.passage.forEach(p => blocks.push({ lines: wrapLines(p), gap: 18 }));
        } else {
          blocks.push({ t: '문제 및 채점 기준 (직접 만든 예시)', f: 'bold 26px "Noto Sans KR", sans-serif', gap: 18 });
          blocks.push({ lines: wrapLines(ex.question), f: 'bold 22px "Noto Sans KR", sans-serif', gap: 22 });
          blocks.push({ t: '[채점 기준]', f: 'bold 22px "Noto Sans KR", sans-serif', gap: 4 });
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
          if (b.t) { pctx.font = b.f; pctx.fillText(b.t, PAD, y); y += 40 + b.gap; return; }
          pctx.font = b.f || font;
          b.lines.forEach(l => { pctx.fillText(l, PAD, y); y += LH; });
          y += b.gap;
        });
        // '사진' 만들기
        const lk0 = ex.look || {};
        const lk = isGuide ? { rot: -(lk0.rot || 0) * 0.7 + 1.2, dark: (lk0.dark || 0) * 0.9, blur: (lk0.blur || 0) * 0.9 } : lk0;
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
        let seed = 20261229 + (ex.title.length * 131) + (isGuide ? 7 : 0); const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296; // 같은 예시는 늘 같은 사진 → 다시 하면 저장된 결과(API 0회)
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
        const font = '25px "Nanum Pen Script", "Gaegu", "Noto Serif KR", serif';
        pctx.font = font;
        const wrapLines = (text) => {
          const out = [];
          String(text).split('\n').forEach(par => {
            let line = '';
            for (const ch of par) {
              const t = line + ch;
              if (pctx.measureText(t).width > W - PAD * 2 && line) { out.push(line); line = ch.trim() ? ch : ''; } else line = t;
            }
            out.push(line);
          });
          return out;
        };
        const head = isFb ? '첨삭 (선생님)' : ''; // 학생 답안에는 제목을 안 씀(글자 읽기에서 제목이 학생 글 첫 줄로 들어가서)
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
        pctx.font = 'bold 27px "Nanum Pen Script", "Gaegu", "Noto Sans KR", sans-serif';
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
        handFontP = new Promise(res => {
          const done = () => { if (!handFontReady) { handFontReady = true; HAND_PHOTO_CACHE.clear(); } res(); };
          try {
            const t = setTimeout(done, 4000);
            const l = document.createElement('link');
            l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap';
            l.onload = () => { const p = (document.fonts && document.fonts.load) ? document.fonts.load('27px "Nanum Pen Script"', '첨삭 답안 가나다') : Promise.resolve(); p.then(() => { clearTimeout(t); done(); }, () => { clearTimeout(t); done(); }); };
            l.onerror = () => { clearTimeout(t); done(); };
            document.head.appendChild(l);
          } catch (e) { done(); }
        });
        return handFontP;
      }
      let essayExMode = 'text';
      try { if (localStorage.getItem('sm_essay_ex_mode') === 'photo') essayExMode = 'photo'; } catch (e) {}
      const exPromptText = (ex) => `${ex.passage.join('\n')}\n\n${ex.question}\n[채점 기준]\n${(ex.guide || []).join('\n')}`;
      async function fillEssayExample(i) {
        const ex = ESSAY_EXAMPLES[i];
        if (!ex) return;
        const photoMode = essayExMode === 'photo';
        document.getElementById('essayTitleInput').value = ex.title;
        const note = document.getElementById('promptNoteInput');
        const ar = document.getElementById('analysisResultCard'); if (ar) ar.classList.add('hidden');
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
        if (typeof window.smSetPassagePhotos === 'function') window.smSetPassagePhotos(
          [{ name: `예시 ${i + 1} 제시문 (${ex.photo}).jpg`, dataUrl: makeExamplePhoto(ex, 'passage'), mimeType: 'image/jpeg' }],
          [{ name: `예시 ${i + 1} 문제·채점 기준 (${ex.photo}).jpg`, dataUrl: makeExamplePhoto(ex, 'guide'), mimeType: 'image/jpeg' }]);
        if (typeof window.smOcrImages !== 'function') return false;
        await ensureHandFont();
        const jobs = [window.smOcrImages('essay', [{ dataUrl: handPhoto(ex, 'student'), mimeType: 'image/jpeg' }])];
        if (ex.feedback) jobs.push(window.smOcrImages('feedback', [{ dataUrl: handPhoto(ex, 'feedback'), mimeType: 'image/jpeg' }]));
        else if (window.smOcrSetStatus) window.smOcrSetStatus('feedback', '이 예시는 첨삭 없이 학생 글만 분석해요.');
        const res = await Promise.all(jobs);
        return res.every(Boolean);
      }
      async function runEssayExample(i) {
        const ok = await fillEssayExample(i);
        if (ok === false) return;
        const btn = document.getElementById('summarizePromptBtn');
        if (btn && !btn.disabled) {
          btn.click();
          const t0 = Date.now();
          await new Promise(r => setTimeout(r, 300));
          while (btn.disabled && Date.now() - t0 < 120000) await new Promise(r => setTimeout(r, 400));
        }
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
          ? '제시문·문제 사진, 학생 답안 사진, 첨삭 사진을 넣고, 학생 글과 첨삭은 사진에서 글자를 읽어 칸에 넣어요. 사진은 일부러 기울이거나 어둡거나 흐리게 찍은 것처럼 만들었어요.'
          : '제시문·문제, 학생 글, 첨삭을 모두 글로 칸에 넣어요. 사진 없이 붙여 넣어 쓰는 방식이에요.';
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
                <div><div class="font-semibold text-slate-800">${photoMode ? '1번 칸 사진: 제시문' : '제시문 (글로 넣음)'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.passage.join('\n'))}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '2번 칸 사진: 문제·채점 기준' : '문제·채점 기준 (글로 넣음)'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.question + '\n[채점 기준]\n' + (ex.guide || []).join('\n'))}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '학생 답안 사진의 글' : '학생 글'}</div><p class="whitespace-pre-wrap leading-relaxed">${escapeHtml(ex.student)}</p></div>
                <div><div class="font-semibold text-slate-800">${photoMode ? '첨삭 사진의 글' : '선생님 첨삭'}</div><p class="whitespace-pre-wrap leading-relaxed">${ex.feedback ? escapeHtml(ex.feedback) : '(없음, 학생 글만으로 분석)'}</p></div>
              </div>
            </details>
            <div class="flex flex-wrap gap-1.5 mt-auto pt-1">
              <button type="button" data-ex-fill="${i}" class="px-2.5 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700">${photoMode ? '사진 넣기' : '글 넣기'}</button>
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
            if (essayExMode === 'photo') {
              showToast('예시 사진을 넣었어요. 학생 글과 첨삭은 사진에서 글자를 읽는 중이에요.');
              const ok = await fillEssayExample(Number(f.dataset.exFill));
              if (ok) showToast('사진에서 읽은 글을 칸에 넣었어요. 사진 반영하기와 요약하기를 눌러 보세요.', 'success');
            } else {
              await fillEssayExample(Number(f.dataset.exFill));
              showToast('예시 글을 넣었어요. 사진 반영하기와 요약하기를 눌러 보세요.');
            }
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

