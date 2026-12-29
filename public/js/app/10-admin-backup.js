      function showMaintenanceAlert(title, msg, sub = '') {
        const modal = document.getElementById('maintenanceAlertModal');
        if (!modal) return;
        document.getElementById('maintenanceAlertTitle').textContent = title;
        document.getElementById('maintenanceAlertMsg').textContent = msg;
        document.getElementById('maintenanceAlertSub').textContent = sub;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        safeIcons();
      }
      document.getElementById('closeMaintenanceAlertBtn').addEventListener('click', () => {
        const modal = document.getElementById('maintenanceAlertModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
      });

      let _lastStatusSyncAt = 0;
      async function syncSystemStatus() {
        if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) return;
        // 백그라운드 탭(최소화·다른 탭)에서는 폴링하지 않음 — 켜 둔 채 방치된 탭의 대역폭 낭비 방지
        if (document.visibilityState === 'hidden') return;
        _lastStatusSyncAt = Date.now();
        try {
          // 접속 표시는 system-status 요청이 서버에서 함께 기록하므로 하트비트는 5분에 1번만
          if (currentUserId && (!window._smLastHbAt || Date.now() - window._smLastHbAt > 5 * 60 * 1000)) {
            window._smLastHbAt = Date.now();
            fetch('/api/heartbeat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUserId }) }).catch(() => {});
          }
          const curLoginAt = safeGetItem(LOGIN_AT_KEY) || '0';
          const r = await fetch(`/api/system-status?userId=${encodeURIComponent(currentUserId || '')}&loginAt=${encodeURIComponent(curLoginAt)}`);
          if (r.ok) {
            const d = await r.json();
            if (d.forceLogout && currentUserId) {
              performGlobalLogoutClient(true);
              return;
            }
            if (d.clientVersion && d.clientVersion !== CLIENT_BUILD_VERSION) {
              try {
                const rKey = 'tutor_auto_reload_' + d.clientVersion;
                if (!sessionStorage.getItem(rKey)) {
                  sessionStorage.setItem(rKey, '1');
                  const bustUrl = location.pathname + '?_v=' + encodeURIComponent(d.clientVersion);
                  const cleanAndGo = () => location.replace(bustUrl);
                  if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))).catch(() => {});
                  }
                  if ('caches' in window) {
                    caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).finally(cleanAndGo);
                  } else {
                    cleanAndGo();
                  }
                  return;
                }
              } catch (e) {}
            }
            maintenanceStatus = d.status || (d.maintenance ? 'active' : 'idle');
            maintenanceOn = (maintenanceStatus === 'scheduled' || maintenanceStatus === 'active');

            const mBtn = document.getElementById('toggleMaintenanceBtn');
            if (mBtn) {
              if (maintenanceStatus === 'scheduled') {
                const secLeft = Math.max(0, Math.ceil((Number(d.startAt || 0) - Date.now()) / 1000));
                const minLeft = Math.floor(secLeft / 60);
                const remSec = secLeft % 60;
                mBtn.textContent = `점검 취소 (${minLeft}분 ${remSec}초 후 시행)`;
                mBtn.className = 'px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold transition whitespace-nowrap';
              } else if (maintenanceStatus === 'active') {
                mBtn.textContent = '점검 종료하기 (점검 중)';
                mBtn.className = 'px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold transition whitespace-nowrap';
              } else {
                mBtn.textContent = 'OFF';
                mBtn.className = 'px-4 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold transition whitespace-nowrap';
              }
            }

            if (maintenanceStatus === 'scheduled' && d.startAt) {
              const seenSched = safeGetItem('tutor_seen_maint_sched') || '';
              if (String(d.startAt) !== seenSched) {
                safeSetItem('tutor_seen_maint_sched', String(d.startAt));
                const dt = new Date(Number(d.startAt));
                const pad = (x) => String(x).padStart(2, '0');
                showMaintenanceAlert('서버 점검 예고', '서버 점검이 5분 뒤에 시행됩니다.', `예정 시각: ${pad(dt.getHours())}:${pad(dt.getMinutes())} (작성 중인 내용은 미리 저장해 주세요)`);
              }
            } else if (maintenanceStatus === 'ended' && d.endedAt) {
              const seenEnd = safeGetItem('tutor_seen_maint_end') || '';
              if (String(d.endedAt) !== seenEnd) {
                safeSetItem('tutor_seen_maint_end', String(d.endedAt));
                showMaintenanceAlert('서버 점검 완료', '서버 점검이 끝났습니다.', '이제 정상적으로 앱을 이용하실 수 있습니다.');
              }
            }

            const ov = document.getElementById('maintenanceOverlay');
            if (ov) {
              // 로그인한 뒤에만 띄움. jace48은 막히지 않지만 점검 중이면 해제 버튼과 함께 보여 줌(닫으면 이번 점검 동안 다시 안 띄움)
              const adminSee = isJace48() && d.maintenance && window._maintClosedAt !== d.startAt;
              const showBlock = Boolean(currentUserId) && (Boolean(d.blocked) || adminSee);
              const adm = document.getElementById('maintOverlayAdmin');
              if (adm) { adm.classList.toggle('hidden', !adminSee); adm.classList.toggle('flex', adminSee); }
              window._maintStartAt = d.startAt;
              const homeBtn = document.getElementById('maintOverlayHomeBtn'); if (homeBtn) homeBtn.classList.toggle('hidden', adminSee);
              ov.classList.toggle('hidden', !showBlock);
              ov.classList.toggle('flex', showBlock);
            }
          }
        } catch (e) {}
      }

      function formatLastSeenKr(ts, isOnline) {
        if (isOnline) return '현재 접속 중';
        const t = Number(ts || 0);
        if (!t) return '기록 없음';
        const diffSec = Math.max(0, Math.floor((Date.now() - t) / 1000));
        if (diffSec < 60) return '방금 전';
        const diffMin = Math.floor(diffSec / 60);
        if (diffMin < 60) return `${diffMin}분 전`;
        const diffHour = Math.floor(diffMin / 60);
        if (diffHour < 24) return `${diffHour}시간 전`;
        const diffDay = Math.floor(diffHour / 24);
        return `${diffDay}일 전`;
      }

      async function loadDevAccounts() {
        const listEl = document.getElementById('devAccountsList');
        if (!isJace48()) return;
        if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) {
          listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">서버 연동 모드(Render)에서 전체 계정 목록을 조회할 수 있습니다.</div>';
          return;
        }
        listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">계정 목록 불러오는 중...</div>';
        try {
          const r = await fetch(`/api/admin/accounts?userId=${encodeURIComponent(currentUserId)}`);
          const d = await r.json();
          const accs = (d && Array.isArray(d.accounts)) ? d.accounts : [];
          if (!accs.length) {
            listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">가입된 다른 계정이 없습니다.</div>';
            return;
          }
          listEl.innerHTML = accs.map(a => `
            <div class="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs">
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-bold text-slate-900">${escapeHtml(a.userId)}</span>
                  <span class="text-slate-500">(${escapeHtml(a.name)})</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${a.isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${a.isOnline ? '로그인 중' : '오프라인'}</span>
                </div>
                <div class="text-[11px] text-slate-500 mt-0.5">관리 중인 학생 수: <strong>${a.studentCount}명</strong> · 최근 접속: <strong>${formatLastSeenKr(a.lastSeenAt, a.isOnline)}</strong></div>
              </div>
              <button type="button" class="dev-del-acc-btn px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold" data-id="${escapeHtml(a.userId)}">계정 삭제</button>
            </div>
          `).join('');
        } catch (e) {
          listEl.innerHTML = '<div class="py-8 text-center text-xs text-rose-500">목록을 불러오지 못했습니다.</div>';
        }
      }

      document.getElementById('openDevSettingsBtn').addEventListener('click', () => {
        // 모든 계정: 이메일 주소 추가 / jace48: 관리자 항목까지
        const admin = isJace48();
        const adminSec = document.getElementById('devAdminSection');
        if (adminSec) adminSec.classList.toggle('hidden', !admin);
        const ttl = document.getElementById('devSettingsTitle');
        if (ttl) ttl.textContent = admin ? '관리자 설정 (jace48)' : '설정';
        if (typeof window.smLoadEmailStatus === 'function') window.smLoadEmailStatus();
        try { applyHiddenTabs(); } catch (e) {}
        if (admin) syncSystemStatus();
        try { smPushRender(); } catch (e) {}
        devSettingsModal.classList.remove('hidden');
        devSettingsModal.classList.add('flex');
      });
      // 학생 기록 내려받기 (CSV, 엑셀에서 바로 열리도록 UTF-8 BOM) — 2026-12-12 사용자 요청
      function buildStudentsCsv(st, raw) {
        const DOW = ['일', '월', '화', '수', '목', '금', '토'];
        const cell = (v) => {
          let t = (v === undefined || v === null) ? '' : String(v);
          if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // 엑셀 수식으로 실행되지 않게
          return '"' + t.replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
        };
        const won = (n) => (Number(n) || 0).toLocaleString('ko-KR') + '원';
        const rows = [['학생', '학년', '과목', '구분', '날짜', '내용', '상태', '메모']];
        (st.students || []).forEach(s => {
          const add = (kind, date, body, status, memo) => rows.push([s.name || '', s.grade || '', s.subject || '', kind, date || '', body || '', status || '', memo || '']);
          add('학생 정보', '', s.goal ? ('목표: ' + s.goal) : '', '', s.parentPhone ? ('학부모 연락처: ' + s.parentPhone) : '');
          (s.lessons || []).forEach(l => add('수업 시간', '', (DOW[l.d] || '') + '요일 ' + (l.t || ''), '', ''));
          (s.attendance || []).slice().sort((x, y) => String(x.date).localeCompare(String(y.date))).forEach(a => add('출결', a.date, a.time || '', a.status === '정상 출석' ? '출석' : (a.status === '보강 완료' ? '보강' : a.status), a.memo));
          (s.makeups || []).forEach(m => add('보강 예정', m.date, m.time || '', '예정', ''));
          (s.homeworks || []).forEach(h => add('과제', h.dueDate, (h.title || '') + (h.startDate ? (' (' + h.startDate + ' ~ ' + (h.dueDate || '') + ')') : ''), h.status, [h.category, h.note, h.feedback ? ('피드백: ' + h.feedback) : ''].filter(Boolean).join(' / ')));
          (s.progress || []).forEach(p => add('진도', p.targetDate, p.title, p.done ? '완료' : '진행 중', p.note));
          (s.consults || []).forEach(c => add('상담', c.date, [c.who, c.how].filter(Boolean).join(' · ') + (c.body ? (': ' + c.body) : ''), c.next ? (c.doneNext ? '다음 할 일 끝' : '다음 할 일 남음') : '', c.next ? ('다음: ' + c.next + (c.nextDate ? (' (' + c.nextDate + ')') : '')) : ''));
          (s.payments || []).forEach(p => add('수업료', p.paidAt, (p.period && p.period !== 'count' ? p.period + ' ' : '') + won(p.amount), '받음', ''));
          (s.ddays || []).forEach(d => add('D-day', d.date, d.name, '', d.goal ? ('목표: ' + d.goal) : ''));
          (s.koreanScores || []).forEach(k => add('국어 성적', k.date, k.title || '', k.grade !== '' && k.grade !== undefined ? (k.grade + '등급') : '', (k.total !== '' && k.total !== undefined ? ('점수 ' + k.total) : '') + (k.pct !== '' && k.pct !== undefined ? (' · 백분위 ' + k.pct) : '')));
          (s.essays || []).forEach(e => add('논술 첨삭', e.date, e.title || '', '', (e.feedbackText || '').slice(0, 300)));
        });
        if (raw) return rows;
        return rows.map(r => r.map(cell).join(',')).join('\r\n');
      }
      window.buildStudentsCsv = buildStudentsCsv;
      // 엑셀 파일(.xlsx) 만들기 (사용자 요청 2026-12-12: 한셀 대신 엑셀로). 새 패키지 없이 압축 안 한 zip으로 직접 만듦.
      // 글자 칸(inlineStr)으로만 넣어서 = + - @ 로 시작해도 수식으로 실행되지 않음.
      function buildXlsx(rows, sheetName) {
        const enc = new TextEncoder();
        const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const colName = (i) => { let n = '', x = i + 1; while (x > 0) { const m = (x - 1) % 26; n = String.fromCharCode(65 + m) + n; x = Math.floor((x - 1) / 26); } return n; };
        const widths = [10, 8, 10, 12, 12, 48, 14, 36];
        const sheetRows = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => '<c r="' + colName(ci) + (ri + 1) + '" t="inlineStr"' + (ri === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>').join('') + '</row>').join('');
        const files = [
          ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
          ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
          ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(sheetName || 'Sheet1') + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
          ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
          ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
          ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + sheetRows + '</sheetData></worksheet>']
        ];
        const crcT = buildXlsx._t || (buildXlsx._t = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })());
        const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
        const parts = [], central = []; let offset = 0;
        const u16 = (v) => [v & 0xFF, (v >>> 8) & 0xFF], u32 = (v) => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
        files.forEach(([name, text]) => {
          const nameB = enc.encode(name), data = enc.encode(text), crc = crc32(data);
          const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0)];
          const local = new Uint8Array([...u32(0x04034b50), ...common]);
          parts.push(local, nameB, data);
          central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nameB);
          offset += local.length + nameB.length + data.length;
        });
        const cdSize = central.reduce((a, b) => a + b.length, 0);
        const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
        return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      }
      window.buildXlsx = buildXlsx;
      document.getElementById('exportCsvBtn').addEventListener('click', () => {
        if (!state.students || state.students.length === 0) { showToast('내려받을 학생 기록이 아직 없어요.', 'warning'); return; }
        try {
          const blob = buildXlsx(buildStudentsCsv(state, true), '학생 기록');
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = '학생기록_' + new Date().toISOString().slice(0, 10) + '.xlsx';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          showToast('학생 기록을 엑셀 파일(.xlsx)로 내려받았어요.', 'success');
        } catch (e) { showToast('파일을 만들지 못했어요. 다시 눌러 주세요.', 'error'); }
      });
      document.getElementById('closeDevSettingsBtn').addEventListener('click', () => { devSettingsModal.classList.add('hidden'); devSettingsModal.classList.remove('flex'); });
      document.getElementById('openDevModeBtn').addEventListener('click', () => {
        devSettingsModal.classList.add('hidden');
        devSettingsModal.classList.remove('flex');
        loadDevAccounts();
        devModeModal.classList.remove('hidden');
        devModeModal.classList.add('flex');
      });
      document.getElementById('closeDevModeBtn').addEventListener('click', () => { devModeModal.classList.add('hidden'); devModeModal.classList.remove('flex'); });
      document.getElementById('refreshDevAccountsBtn').addEventListener('click', loadDevAccounts);
      document.getElementById('maintOverlayHomeBtn').addEventListener('click', () => { document.getElementById('logoutBtn').click(); }); // 점검 중 다른 계정: 로그아웃하고 로그인 전 첫 화면으로
      document.getElementById('maintOverlayCloseBtn').addEventListener('click', () => { window._maintClosedAt = window._maintStartAt; const ov = document.getElementById('maintenanceOverlay'); ov.classList.add('hidden'); ov.classList.remove('flex'); });
      document.getElementById('maintOverlayEndBtn').addEventListener('click', async () => {
        if (!isJace48()) return;
        const r = await fetch('/api/admin/maintenance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: currentUserId, enabled: false }) });
        if (r.ok) { await syncSystemStatus(); showToast('서버 점검을 종료했습니다.', 'info'); } else showToast('점검 해제에 실패했습니다.', 'error');
      });
      document.getElementById('toggleMaintenanceBtn').addEventListener('click', async () => {
        if (!isJace48() || typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) return;
        const r = await fetch('/api/admin/maintenance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: currentUserId, enabled: !maintenanceOn })
        });
        if (r.ok) {
          await syncSystemStatus();
          showToast(maintenanceStatus === 'scheduled' ? '5분 뒤 서버 점검이 예약되었습니다.' : '서버 점검을 종료했습니다.', 'info');
        }
      });
      document.getElementById('devAccountsList').addEventListener('click', (e) => {
        const btn = e.target.closest('.dev-del-acc-btn');
        if (!btn) return;
        pendingDeleteAccountId = btn.dataset.id;
        document.getElementById('confirmDeleteAccountId').textContent = pendingDeleteAccountId;
        confirmDelAccModal.classList.remove('hidden');
        confirmDelAccModal.classList.add('flex');
      });
      document.getElementById('cancelDeleteAccountBtn').addEventListener('click', () => { confirmDelAccModal.classList.add('hidden'); confirmDelAccModal.classList.remove('flex'); });
      document.getElementById('execDeleteAccountBtn').addEventListener('click', async () => {
        if (!pendingDeleteAccountId || !isJace48()) return;
        if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
          await fetch(`/api/admin/accounts/${encodeURIComponent(pendingDeleteAccountId)}?userId=${encodeURIComponent(currentUserId)}`, { method: 'DELETE' });
        }
        confirmDelAccModal.classList.add('hidden');
        confirmDelAccModal.classList.remove('flex');
        showToast(`${pendingDeleteAccountId} 계정을 삭제했습니다.`, 'info');
        pendingDeleteAccountId = '';
        loadDevAccounts();
      });
      // 데이터 백업 (관리자, 사용자 요청 2026-12-13): 서버 자동 백업 2개 + 파일 내려받기 + 계정 하나 되살리기 (같은 모달 재사용)
      async function smBackupDownload(slot) {
        const r = await fetch('/api/admin/backup/download?slot=' + encodeURIComponent(slot), { credentials: 'same-origin' });
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || '내려받지 못했습니다.'); }
        const blob = await r.blob();
        const cd = r.headers.get('Content-Disposition') || '';
        const m = cd.match(/filename="([^"]+)"/);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = m ? m[1] : 'student-manager-backup.json';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
      async function smBackupRender() {
        const el = document.getElementById('otherErrorsList');
        el.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">불러오는 중...</div>';
        try {
          const r = await fetch('/api/admin/backup/status', { credentials: 'same-origin' });
          const d = await r.json();
          if (!d || !d.ok) throw new Error((d && d.error) || '조회 실패');
          const kb = (b) => { const n = Number(b || 0); return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; };
          const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
          const rows = (d.slots || []).map(v => `
            <li class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5">
              <div class="min-w-0"><div class="font-bold text-slate-800">${escapeHtml(when(v.at))} <span class="font-medium text-slate-400">${v.reason === 'auto' ? '자동' : '직접'}</span></div>
              <div class="text-slate-500">계정 ${Number(v.accountCount || 0)}개 · 학생 ${Number(v.studentCount || 0)}명 · ${kb(v.bytes)}</div></div>
              <button type="button" data-bk-dl="${v.slot === 'a' ? 'a' : 'b'}" class="shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">파일로 받기</button>
            </li>`).join('');
          const opts = (d.slots || []).map(v => `<option value="${v.slot === 'a' ? 'a' : 'b'}">${escapeHtml(when(v.at))} 백업</option>`).join('');
          el.innerHTML = `
            <div class="space-y-3 text-xs">
              <p class="text-slate-600">서버가 7일마다 스스로 백업해 2개를 번갈아 보관해요. 서버와 다른 곳에도 남겨 두려면 가끔 파일로 받아 PC에 보관해 주세요.</p>
              ${d.lastError ? `<p class="rounded-xl bg-amber-50 text-amber-800 p-2.5">마지막 시도: ${escapeHtml(d.lastError)}</p>` : ''}
              <ul class="space-y-2">${rows || '<li class="py-4 text-center text-slate-400">아직 백업이 없어요. "지금 백업하기"를 눌러 주세요.</li>'}</ul>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-bk-run="1" class="px-3 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700">지금 백업하기</button>
                <button type="button" data-bk-dl="now" class="px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">지금 상태를 파일로 받기</button>
              </div>
              <div class="pt-3 border-t border-slate-100 space-y-2">
                <div class="font-bold text-slate-800">계정 하나 되살리기</div>
                <p class="text-slate-500">그 계정의 학생 기록을 고른 백업 시점으로 되돌려요. 비밀번호는 지금 것 그대로이고, 되살리기 직전 상태는 한 번 되돌릴 수 있어요.</p>
                <div class="flex flex-wrap gap-2">
                  <select id="bkRestoreSlot" class="min-w-0 flex-1 px-2 py-2 rounded-xl border border-slate-200 bg-white">${opts || '<option value="">백업 없음</option>'}</select>
                  <input id="bkRestoreUid" type="text" autocomplete="off" placeholder="아이디" class="min-w-0 flex-1 px-2 py-2 rounded-xl border border-slate-200" />
                </div>
                <div class="flex flex-wrap gap-2">
                  <button type="button" data-bk-restore="slot" class="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold">이 계정 되살리기</button>
                  <button type="button" data-bk-restore="undo" class="px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50">방금 되살리기 취소</button>
                </div>
              </div>
            </div>`;
        } catch (e) {
          el.innerHTML = `<div class="py-8 text-center text-xs text-rose-500">불러오지 못했습니다. (${escapeHtml(e.message || '')})</div>`;
        }
      }
      document.getElementById('openBackupBtn').addEventListener('click', () => {
        if (!isJace48()) return;
        const ttl = document.getElementById('otherErrorsTitle');
        if (ttl) ttl.textContent = '데이터 백업';
        otherErrorsModal.classList.remove('hidden');
        otherErrorsModal.classList.add('flex');
        smBackupRender();
      });
      document.getElementById('otherErrorsList').addEventListener('click', async (e) => {
        if (!isJace48()) return;
        const run = e.target.closest('[data-bk-run]');
        const dl = e.target.closest('[data-bk-dl]');
        const rs = e.target.closest('[data-bk-restore]');
        if (!run && !dl && !rs) return;
        const btn = run || dl || rs;
        if (btn.disabled) return;
        btn.disabled = true;
        try {
          if (run) {
            const r = await fetch('/api/admin/backup/run', { method: 'POST', credentials: 'same-origin' });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.ok) throw new Error(d.error || '백업하지 못했습니다.');
            showToast('백업했습니다.', 'success');
            smBackupRender();
          } else if (dl) {
            await smBackupDownload(dl.dataset.bkDl);
            showToast('백업 파일을 내려받았습니다.', 'success');
          } else {
            const uid = ((document.getElementById('bkRestoreUid') || {}).value || '').trim();
            const slot = rs.dataset.bkRestore === 'undo' ? 'undo' : ((document.getElementById('bkRestoreSlot') || {}).value || '');
            if (!uid || !slot) throw new Error('백업과 아이디를 확인해 주세요.');
            const msg = slot === 'undo' ? `${uid} 계정을 되살리기 직전 상태로 되돌릴까요?` : `${uid} 계정의 학생 기록을 고른 백업 시점으로 되돌릴까요? 그 뒤에 입력한 내용은 사라져요.`;
            if (!window.confirm(msg)) return;
            const r = await fetch('/api/admin/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slot, userId: uid }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.ok) throw new Error(d.error || '되살리지 못했습니다.');
            showToast(`${uid} 계정을 되살렸습니다. (학생 ${d.students}명)`, 'success');
          }
        } catch (err) {
          showToast(err.message || '처리하지 못했습니다.', 'error');
        } finally {
          btn.disabled = false;
        }
      });
      // 대역폭 사용량: 서버가 날짜·기능별로 센 실제 전송량 (같은 모달 재사용)
      document.getElementById('openBandwidthBtn').addEventListener('click', async () => {
        if (!isJace48()) return;
        const el = document.getElementById('otherErrorsList');
        const ttl = document.getElementById('otherErrorsTitle');
        if (ttl) ttl.textContent = 'Render 대역폭 사용량';
        el.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">불러오는 중...</div>';
        otherErrorsModal.classList.remove('hidden');
        otherErrorsModal.classList.add('flex');
        try {
          const r = await fetch('/api/admin/bandwidth');
          const d = await r.json();
          if (!d || !d.ok) throw new Error((d && d.error) || '조회 실패');
          const LABEL = { pdf: '기출 PDF 미리보기', page: '페이지 로딩', mock: '모의고사 출제 응답', api: '기타 기능(저장·공지 등)', static: '아이콘·기타 파일', ai_out: 'AI로 보낸 요청', db_out: 'DB로 보낸 요청' };
          const mb = (b) => (Number(b || 0) / 1048576).toFixed(1) + 'MB';
          const t = d.monthTotals || {};
          const groups = Object.keys(LABEL).filter(k => t[k]);
          const total = groups.reduce((a, k) => a + Number(t[k] || 0), 0);
          const pct = Math.min(100, Math.round((total / d.limitBytes) * 100));
          const exams = Number(t.exams || 0);
          const perExam = exams ? (Number(t.mock || 0) + Number(t.ai_out || 0)) / exams : 0;
          el.innerHTML = `
            <div class="rounded-xl border border-slate-200 p-3 text-xs space-y-2">
              <div class="flex justify-between font-bold text-slate-800"><span>${escapeHtml(d.month)} 누적</span><span>${mb(total)} / 5GB (${pct}%)</span></div>
              <div class="h-2 rounded-full bg-slate-100 overflow-hidden"><div class="h-full ${pct >= 80 ? 'bg-rose-500' : pct >= 50 ? 'bg-amber-500' : 'bg-emerald-500'}" style="width:${pct}%"></div></div>
              <ul class="space-y-0.5">${groups.sort((a, b) => t[b] - t[a]).map(k => `<li class="flex justify-between"><span>${LABEL[k]}</span><span class="font-semibold">${mb(t[k])}</span></li>`).join('')}</ul>
              ${exams ? `<div class="pt-1 border-t border-slate-100 text-slate-600">이번 달 모의고사 ${exams}회 · 1회당 약 ${(perExam / 1048576).toFixed(2)}MB (출제 응답 + AI 요청 기준)</div>` : ''}
              <p class="text-[11px] text-slate-400">이 서버가 직접 센 값이라 Render 청구서와 조금 다를 수 있습니다. 측정은 이 기능을 넣은 날부터 시작됩니다.</p>
            </div>`;
        } catch (e) {
          el.innerHTML = `<div class="py-8 text-center text-xs text-rose-500">불러오지 못했습니다. (${escapeHtml(e.message || '')})</div>`;
        }
      });
      // 오류가 난 날짜와 시각: 서버가 받은 시각(at)을 한국 시간으로 "12월 15일 15:42:07"처럼 보여 줌
      const fmtErrWhen = (x) => {
        let ms = Number(x && x.at) || 0;
        if (!ms && x && x.time && /\d{4}-\d{2}-\d{2}/.test(String(x.time))) ms = Date.parse(x.time) || 0;
        if (!ms) return (x && x.time) ? `${x.time} (날짜 기록 없음)` : '';
        try {
          const p = {};
          new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
            .formatToParts(new Date(ms)).forEach(t => { p[t.type] = t.value; });
          const nowY = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric' }).formatToParts(new Date()).find(t => t.type === 'year');
          const yr = nowY && nowY.value === p.year ? '' : `${p.year}년 `;
          return `${yr}${p.month}월 ${p.day}일 ${String(p.hour).replace(/^24$/, '00')}:${p.minute}:${p.second}`;
        } catch (e) { return new Date(ms).toLocaleString('ko-KR'); }
      };
      const loadOtherErrors = async () => {
        const el = document.getElementById('otherErrorsList');
        const clr = document.getElementById('clearOtherErrorsBtn');
        if (clr) clr.classList.add('hidden');
        try {
          const r = await fetch(`/api/admin/errors?userId=${encodeURIComponent(currentUserId)}`);
          const d = await r.json();
          const errs = (d && Array.isArray(d.errors)) ? d.errors : [];
          if (!errs.length) {
            el.innerHTML = '<div class="py-8 text-center text-xs font-semibold text-emerald-700">다른 계정에서 보고된 오류가 없습니다.</div>';
            return;
          }
          if (clr) clr.classList.remove('hidden');
          el.innerHTML = errs.map(x => `
            <div class="rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 text-xs space-y-0.5">
              <div class="flex flex-wrap items-center justify-between gap-x-2 text-[11px] font-bold text-rose-700">
                <span class="min-w-0 break-all">계정: ${escapeHtml(x.userId)} · ${escapeHtml(x.source)}</span>
                <span class="shrink-0">${escapeHtml(fmtErrWhen(x))}</span>
              </div>
              <p class="font-mono text-[11px] text-slate-800 break-all">${escapeHtml(x.detail)}</p>
            </div>
          `).join('');
        } catch (e) {
          el.innerHTML = '<div class="py-8 text-center text-xs text-rose-500">오류 로그를 불러오지 못했습니다.</div>';
        }
      };
      document.getElementById('clearOtherErrorsBtn').addEventListener('click', async () => {
        if (!isJace48()) return;
        if (!(await appConfirm('다른 계정 오류 로그를 모두 지울까요? 지운 기록은 되돌릴 수 없어요.', '비우기'))) return;
        try {
          const r = await fetch('/api/admin/errors', { method: 'DELETE' });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.ok) throw new Error(d.error || '');
          showToast('오류 로그를 비웠습니다.', 'success');
        } catch (e) {
          showToast('오류 로그를 비우지 못했습니다.' + (e.message ? ` (${e.message})` : ''), 'error');
        }
        loadOtherErrors();
      });
      document.getElementById('openOtherErrorsBtn').addEventListener('click', async () => {
        if (!isJace48()) return;
        const ttlE = document.getElementById('otherErrorsTitle');
        if (ttlE) ttlE.textContent = '다른 계정 오류 로그';
        const el = document.getElementById('otherErrorsList');
        el.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">오류 로그 불러오는 중...</div>';
        otherErrorsModal.classList.remove('hidden');
        otherErrorsModal.classList.add('flex');
        if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) {
          el.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">서버 연동 모드에서 다른 계정의 오류를 조회할 수 있습니다.</div>';
          return;
        }
        await loadOtherErrors();
      });
      document.getElementById('closeOtherErrorsBtn').addEventListener('click', () => { otherErrorsModal.classList.add('hidden'); otherErrorsModal.classList.remove('flex'); });

      fetchNotices();
      syncSystemStatus();
      setInterval(syncSystemStatus, 60000);
      // 탭으로 돌아오면 마지막 확인 후 60초가 지났을 때만 즉시 1번 확인
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - _lastStatusSyncAt > 60000) syncSystemStatus();
      });


      let lastGeneratedKorMock = null;
      function buildKicePaperHtml(data) {
        const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const fmtInline = (v, isPassage = false) => {
          const norm = String(v || '')
            .replace(/『([^』\n]{1,40})』/g, "'$1'")
            .replace(/<\s*보\s+기\s*>/g, '<보기>')
            .replace(/\[\s*보\s+기\s*\]/g, '<보기>')
            .replace(/\$\s*\[([A-D])\]\s*\\lfloor\s*\$/gi, '[$1]')
            .replace(/\$([^$\n]{1,30})\$/g, (_, m) => m.replace(/\^\{\\circ\}/g, '°').replace(/_\{([^}]+)\}/g, '_$1'));
          const base = esc(norm)
            .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<span style="text-decoration:underline;text-underline-offset:3px;">$1</span>');
          if (isPassage) {
            return base
              .replace(/&lt;(?:b|strong)&gt;([\s\S]*?)&lt;\/(?:b|strong)&gt;/gi, '<span style="font-weight:700;color:#000;">$1</span>')
              .replace(/\*\*([^*\n]{1,30})\*\*/g, '<span style="font-weight:700;color:#000;">$1</span>')
              .replace(/&lt;\/?(?:u|b|strong|em|i)&gt;/gi, '');
          }
          return base
            .replace(/&lt;(?:b|strong)&gt;([\s\S]*?)&lt;\/(?:b|strong)&gt;/gi, (_, w) => /^['‘].*['’]$/.test(w.trim()) ? w : `'${w}'`)
            .replace(/\*\*([^*\n]{1,30})\*\*/g, (_, w) => /^['‘].*['’]$/.test(w.trim()) ? w : `'${w}'`)
            .replace(/&lt;\/?(?:u|b|strong|em|i)&gt;/gi, '');
        };
        const passages = (Array.isArray(data.passages) ? [...data.passages] : []).sort((a, b) => {
          const aq = (a && a.questions && a.questions[0] && Number(a.questions[0].no)) || Number((String(a && (a.range || a.header) || '').match(/(\d+)/) || [])[1] || 99);
          const bq = (b && b.questions && b.questions[0] && Number(b.questions[0].no)) || Number((String(b && (b.range || b.header) || '').match(/(\d+)/) || [])[1] || 99);
          return aq - bq;
        });
        const serifFont = "'HCR Batang','함초롬바탕','Noto Serif KR','Batang','바탕','Nanum Myeongjo',serif";
        const sansFont = "'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

        const autoUnderlineMarkers = (htmlStr) => {
          if (/text-decoration:underline/.test(htmlStr)) return htmlStr;
          return htmlStr.replace(/([㉠-㉤ⓐ-ⓔ])\s*([가-힣A-Za-z0-9()\-]{1,18})/g, '$1 <span style="text-decoration:underline;text-underline-offset:3px;">$2</span>');
        };
        const fmtParagraph = (p, isPassageBody) => {
          const t = String(p || '').trim();
          if (!t) return '';
          if (/^\([가나다라]\)$/.test(t)) {
            return `<div style="font-family:${sansFont};font-weight:800;font-size:12px;letter-spacing:0.04em;margin:0;padding:6px 0 3px 0;">${fmtInline(t)}</div>`;
          }
          // 소설 줄거리(2026·2027 수능 PDF 실측): 표지·요약문 모두 고딕(본문은 명조). 표지 굵게 9.97pt, 요약문 10.45pt, 본문 10.93pt
          // → 본문 11.5px 기준 10.5px/11px. 줄 간격은 본문(행간 1.68)보다 좁은 1.48, 첫 줄 1글자 들여쓰기, 아래 본문과는 반 줄쯤 더 띄움
          const synM = t.match(/^[\[(]\s*(앞부분|중략\s*부분|중략|뒷부분)(?:의)?\s*줄거리\s*[\])]\s*([\s\S]*)$/);
          if (synM) {
            const lbl = `[${synM[1].replace(/^중략$/, '중략 부분').replace(/\s+/g, ' ')} 줄거리]`;
            return `<p style="font-family:${sansFont};text-indent:1em;margin:0;padding:2px 0 6px 0;text-align:justify;font-size:11px;line-height:1.48;letter-spacing:-0.02em;word-break:normal;overflow-wrap:break-word;"><span style="font-weight:700;font-size:10.5px;">${lbl}</span> ${fmtInline(synM[2])}</p>`;
          }
          // 소설·시 중간 생략 '(중략)': 기출은 고딕으로 단 가운데, 위아래로 반 줄씩 더 띄움
          if (/^\(\s*중\s*략\s*\)$/.test(t)) {
            return `<p style="font-family:${sansFont};text-indent:0;margin:0;padding:5px 0;text-align:center;font-size:11px;">(중략)</p>`;
          }
          // 방송 대본·대화 줄('진행자: …'): 기출처럼 말하는 사람 이름을 굵게, 둘째 줄부터는 이름 뒤에 맞춰 들여 씀
          const spkM = isPassageBody && t.match(/^([가-힣]{1,6}(?:\s?\d)?)\s*[:：]\s*([\s\S]{2,})$/);
          if (spkM) {
            return `<p style="margin:0;padding:0 0 1px 0;padding-left:3.6em;text-indent:-3.6em;text-align:justify;word-break:normal;overflow-wrap:break-word;"><b style="font-family:${sansFont};font-size:10.8px;">${esc(spkM[1])}:</b> ${fmtInline(spkM[2], true)}</p>`;
          }
          const brM = t.match(/^(\[[A-D]\])\s+([\s\S]+)$/);
          if (brM && isPassageBody) {
            const bInl = autoUnderlineMarkers(fmtInline(brM[2], true));
            return `<div style="display:flex;align-items:stretch;padding:4px 0;margin:0;">
              <div style="display:flex;align-items:center;font-family:${sansFont};font-weight:800;font-size:11px;padding-right:3px;shrink:0;">${esc(brM[1])}</div>
              <div style="width:6px;border-top:1px solid #111;border-bottom:1px solid #111;border-left:1px solid #111;flex-shrink:0;margin-right:4px;"></div>
              <p style="flex:1;text-indent:1em;margin:0;padding:2px 0;text-align:justify;word-break:normal;overflow-wrap:break-word;">${bInl}</p>
            </div>`;
          }
          if (/^[―\-–—]\s*[^\n]+「[^」]+」/.test(t) || /^\s*[―\-–—]\s*작자\s*미상/.test(t)) {
            return `<p style="text-indent:0;margin:0;padding:4px 0 3px 0;text-align:right;font-size:11.2px;font-weight:600;">${fmtInline(t)}</p>`;
          }
          if (/^\*\s*[^:：\n]{1,20}\s*[:：]/.test(t)) {
            return `<p style="text-indent:0;margin:0;padding:2px 0 1px 0;text-align:left;font-size:10.4px;color:#222;line-height:1.45;">${fmtInline(t)}</p>`;
          }
          const isVerseLine = t.length <= 44 && !/[.!?…"”'’]$/.test(t) && !/^["“'‘]/.test(t) && !/^\([가나다라]\)/.test(t);
          if (isVerseLine) {
            const inl = isPassageBody ? autoUnderlineMarkers(fmtInline(t, isPassageBody)) : fmtInline(t);
          return `<p style="text-indent:0;margin:0;padding:0 0 2px 0;text-align:left;word-break:normal;overflow-wrap:break-word;">${inl}</p>`;
          }
          const inl2 = isPassageBody ? autoUnderlineMarkers(fmtInline(t, isPassageBody)) : fmtInline(t);
          return `<p style="text-indent:1em;margin:0;padding:0;text-align:justify;word-break:normal;overflow-wrap:break-word;">${inl2}</p>`;
        };

        const fmtBody = (raw) => {
          const text = String(raw || '');
          const lines = text.split(/\n/);
          const out = [];
          let i = 0;
          while (i < lines.length) {
            const ln = lines[i].trim();
            if (ln.includes('|') && i + 1 < lines.length && /^\|?[\s:\-|]+\|?$/.test(lines[i + 1].trim()) && lines[i + 1].includes('-')) {
              const splitRow = (r) => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
              const headers = splitRow(ln);
              i += 2;
              const rows = [];
              while (i < lines.length && lines[i].trim().includes('|')) {
                rows.push(splitRow(lines[i].trim()));
                i++;
              }
              const ths = headers.map(hd => `<th style="border:1px solid #000;background:#f1f5f9;padding:3px 5px;font-weight:700;text-align:center;">${fmtInline(hd)}</th>`).join('');
              const trs = rows.map(rw => `<tr>${rw.map(cl => `<td style="border:1px solid #000;padding:3px 5px;text-align:center;">${fmtInline(cl)}</td>`).join('')}</tr>`).join('');
              out.push(`<table style="width:100%;border-collapse:collapse;border:1px solid #000;margin:6px 0;font-family:${sansFont};font-size:10.3px;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
              continue;
            }
            if (ln) out.push(fmtParagraph(ln, false));
            i++;
          }
          return out.join('');
        };

        const renderKiceVisual = (vis) => {
          if (!vis || typeof vis !== 'object' || !vis.type) return '';
          const titleHtml = vis.title
            ? `<div style="font-family:${sansFont};font-weight:700;font-size:11px;margin-bottom:5px;text-align:center;color:#111;">${esc(vis.title)}</div>`
            : '';
          const capHtml = '';

          if (vis.type === 'table' && Array.isArray(vis.headers)) {
            const ths = vis.headers.map(h => `<th style="border:1px solid #111;background:#f1f5f9;padding:3px 5px;font-weight:700;text-align:center;">${esc(h)}</th>`).join('');
            const trs = (vis.rows || []).map(r => `<tr>${(Array.isArray(r) ? r : []).map(c => `<td style="border:1px solid #111;padding:3px 5px;text-align:center;">${esc(c)}</td>`).join('')}</tr>`).join('');
            return `<div style="margin:7px 0;break-inside:avoid;font-family:${sansFont};font-size:10.5px;line-height:1.4;">
              ${titleHtml}
              <table style="width:100%;border-collapse:collapse;border:1px solid #111;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
              ${capHtml}
            </div>`;
          }

          if (vis.type === 'chat' && Array.isArray(vis.messages)) {
            const senders = [];
            vis.messages.forEach(m => { const s = String(m.sender || '').trim(); if (s && !senders.includes(s)) senders.push(s); });
            const mySender = senders.length >= 2 ? senders[0] : '';
            const msgs = vis.messages.map(m => {
              const sName = String(m.sender || '').trim();
              const isMine = mySender && sName === mySender;
              const initCh = sName ? sName.slice(0, 1) : '학';
              if (isMine) {
                return `<div style="display:flex;justify-content:flex-end;align-items:flex-end;gap:4px;margin-bottom:6px;">
                  ${m.time ? `<span style="font-size:8.5px;color:#475569;flex-shrink:0;">${esc(m.time)}</span>` : ''}
                  <div style="max-width:78%;border:1px solid #d4b800;border-radius:10px 2px 10px 10px;padding:6px 10px;background:#fef08a;font-size:10.6px;line-height:1.48;color:#111;word-break:normal;overflow-wrap:break-word;">${esc(m.text || '')}</div>
                </div>`;
              }
              return `<div style="display:flex;align-items:flex-start;gap:5px;margin-bottom:6px;">
                <div style="width:20px;height:20px;border-radius:999px;background:#e2e8f0;border:1px solid #64748b;display:flex;align-items:center;justify-content:center;font-size:9.5px;font-weight:800;color:#1e293b;flex-shrink:0;margin-top:1px;">${esc(initCh)}</div>
                <div style="max-width:78%;">
                  <div style="font-weight:700;font-size:9.5px;color:#1e293b;margin-bottom:1px;">${esc(sName)}</div>
                  <div style="display:flex;align-items:flex-end;gap:4px;">
                    <div style="border:1px solid #94a3b8;border-radius:2px 10px 10px 10px;padding:6px 10px;background:#ffffff;font-size:10.6px;line-height:1.48;color:#111;word-break:normal;overflow-wrap:break-word;">${esc(m.text || '')}</div>
                    ${m.time ? `<span style="font-size:8.5px;color:#475569;flex-shrink:0;">${esc(m.time)}</span>` : ''}
                  </div>
                </div>
              </div>`;
            }).join('');
            return `<div style="margin:6px 0;border:1.2px solid #111;border-radius:6px;overflow:hidden;background:#dbeafe;break-inside:avoid;font-family:${sansFont};">
              <div style="${vis._cont ? 'display:none;' : ''}background:#cbd5e1;border-bottom:1px solid #111;padding:4px 9px;font-weight:800;font-size:10.5px;display:flex;justify-content:space-between;align-items:center;">
                <span>${esc(vis.title || '학생들의 대화')}</span>
                <span style="font-size:9px;font-weight:600;color:#334155;">${senders.length ? senders.length + '명 참여' : ''}</span>
              </div>
              <div style="padding:7px 8px;background:#e8eff7;">${msgs}</div>
            </div>`;
          }

          if (vis.type === 'webpage') {
            const cmts = Array.isArray(vis.comments) && vis.comments.length
              ? `<div style="border-top:1px solid #94a3b8;margin-top:6px;padding-top:4px;font-size:10px;color:#1e293b;"><div style="font-weight:700;margin-bottom:2px;">댓글 ${vis.comments.length}</div>${vis.comments.map(c => { const cm = String(c || '').replace(/^\s*[•\-*]\s*/, '').replace(/^댓글\s*\d+\s*[:：]\s*/, '').match(/^([^:：]{1,10})[:：]\s*([\s\S]+)$/); return `<div style="display:flex;gap:5px;margin-top:3px;border:1px solid #e2e8f0;background:#f8fafc;padding:3px 5px;"><span style="width:14px;height:14px;border-radius:999px;background:#cbd5e1;flex-shrink:0;"></span><span>${cm ? `<b>${esc(cm[1])}</b> ${esc(cm[2])}` : esc(String(c || '').replace(/^\s*[•\-*]\s*/, ''))}</span></div>`; }).join('')}</div>`
              : '';
            // 기출 매체 화면처럼: 브라우저 창 틀(탭·주소창) + 제목·글쓴이 + 여러 문단 + 소제목별 글·그림 칸·표 + 댓글
            const blocksHtml = (Array.isArray(vis.blocks) ? vis.blocks : []).filter(b => b && typeof b === 'object').map(b => {
              const tb = b.table && Array.isArray(b.table.headers)
                ? `<table style="width:100%;border-collapse:collapse;margin:4px 0;font-size:9.8px;"><thead><tr>${b.table.headers.map(h => `<th style="border:1px solid #111;background:#f1f5f9;padding:2px 4px;">${esc(h)}</th>`).join('')}</tr></thead><tbody>${(Array.isArray(b.table.rows) ? b.table.rows : []).map(r => `<tr>${(Array.isArray(r) ? r : []).map(c => `<td style="border:1px solid #111;padding:2px 4px;text-align:center;">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
                : '';
              const fig = b.figure
                ? `<div style="margin:4px auto;width:88%;border:1px solid #64748b;background:#f8fafc;padding:6px 6px 4px;text-align:center;"><svg viewBox="0 0 120 44" width="120" height="44" aria-hidden="true"><rect x="1" y="1" width="118" height="42" fill="#e2e8f0" stroke="#94a3b8"/><circle cx="26" cy="15" r="6" fill="#94a3b8"/><path d="M6 40 L38 20 L58 34 L80 14 L114 40 Z" fill="#cbd5e1" stroke="#64748b" stroke-width="0.8"/></svg><div style="font-size:9.3px;color:#334155;margin-top:2px;">${esc(b.figure)}</div></div>`
                : '';
              return `<div style="margin-top:6px;">${b.heading ? `<div style="font-weight:800;font-size:10.8px;border-left:3px solid #334155;padding-left:5px;margin-bottom:2px;">${esc(b.heading)}</div>` : ''}${b.text ? `<div style="font-family:${serifFont};font-size:10.8px;text-align:justify;">${fmtBody(b.text)}</div>` : ''}${fig}${tb}</div>`;
            }).join('');
            return `<div style="margin:7px 0;border:1.2px solid #111;border-radius:4px;overflow:hidden;background:#fff;break-inside:avoid;font-family:${sansFont};">
              <div style="background:#e2e8f0;border-bottom:1px solid #94a3b8;padding:3px 6px 0;display:flex;align-items:flex-end;justify-content:space-between;font-size:9.5px;">
                <span style="background:#fff;border:1px solid #94a3b8;border-bottom:none;border-radius:4px 4px 0 0;padding:2px 10px;font-weight:700;">${esc(vis.site || '인터넷 누리집')}</span>
                <span style="letter-spacing:6px;color:#334155;padding-bottom:2px;">–□×</span>
              </div>
              <div style="display:flex;align-items:center;gap:5px;padding:3px 6px;border-bottom:1px solid #cbd5e1;font-size:9.5px;color:#475569;">
                <span>←</span><span>↻</span><span style="flex:1;border:1px solid #cbd5e1;border-radius:8px;height:13px;"></span>
              </div>
              <div style="padding:7px 9px;line-height:1.48;">
                <div style="font-weight:800;font-size:11.5px;margin-bottom:2px;">${esc(vis.title || '')}</div>
                ${vis.meta ? `<div style="font-size:9.5px;color:#475569;margin-bottom:4px;">${esc(vis.meta)}</div>` : ''}
                <div style="font-family:${serifFont};font-size:11px;text-align:justify;">${fmtBody(vis.body || '')}</div>
                ${blocksHtml}
                ${cmts}
              </div>
            </div>`;
          }

          if (vis.type === 'chart' && vis.chartType !== 'pie' && Array.isArray(vis.labels) && Array.isArray(vis.series) && vis.series.length) {
            const labels = vis.labels;
            const seriesList = vis.series.slice(0, 3);
            const allVals = seriesList.flatMap(s => Array.isArray(s.values) ? s.values.map(Number).filter(n => !isNaN(n)) : []);
            const rawMax = Math.max(10, ...allVals);
            const maxVal = Math.ceil(rawMax * 1.18);
            const W = 290, H = 148, padL = 34, padB = 26, padT = 16, padR = 12;
            const plotW = W - padL - padR, plotH = H - padT - padB;
            let svgInner = `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H-padB}" stroke="#111" stroke-width="1"/>
              <line x1="${padL}" y1="${H-padB}" x2="${W-padR}" y2="${H-padB}" stroke="#111" stroke-width="1"/>`;
            [0.5, 1].forEach(frac => {
              const gy = H - padB - frac * plotH;
              const gv = Math.round(maxVal * frac);
              svgInner += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W-padR}" y2="${gy.toFixed(1)}" stroke="#cbd5e1" stroke-dasharray="2,2" stroke-width="0.7"/>
                <text x="${padL-4}" y="${(gy+3).toFixed(1)}" text-anchor="end" font-size="7.5" fill="#475569">${gv}</text>`;
            });
            const fills = ['#334155', '#94a3b8', '#e2e8f0'];
            const dashes = ['', '4,2', '1.5,1.5'];
            if (vis.chartType === 'line') {
              seriesList.forEach((s, si) => {
                const vals = Array.isArray(s.values) ? s.values.map(Number) : [];
                const pts = labels.map((lb, i) => {
                  const x = padL + (labels.length > 1 ? (i * plotW) / (labels.length - 1) : plotW / 2);
                  const v = isNaN(vals[i]) ? 0 : vals[i];
                  const y = H - padB - (v / maxVal) * plotH;
                  return { x, y, v, lb };
                });
                svgInner += `<polyline fill="none" stroke="${si === 0 ? '#111' : '#475569'}" stroke-width="1.5" ${dashes[si] ? `stroke-dasharray="${dashes[si]}"` : ''} points="${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
                pts.forEach(p => {
                  svgInner += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="${si === 0 ? '#111' : '#fff'}" stroke="#111" stroke-width="1"/>
                    <text x="${p.x.toFixed(1)}" y="${(p.y - (si === 0 ? 5 : -10)).toFixed(1)}" text-anchor="middle" font-size="8" fill="#111">${p.v}</text>`;
                });
              });
              labels.forEach((lb, i) => {
                const x = padL + (labels.length > 1 ? (i * plotW) / (labels.length - 1) : plotW / 2);
                svgInner += `<text x="${x.toFixed(1)}" y="${H-padB+12}" text-anchor="middle" font-size="8" fill="#111">${esc(lb)}</text>`;
              });
            } else {
              const step = plotW / Math.max(1, labels.length);
              const sc = seriesList.length;
              const bw = Math.min(26, (step * 0.72) / sc);
              labels.forEach((lb, i) => {
                const groupW = bw * sc + (sc - 1) * 2;
                const gx = padL + i * step + (step - groupW) / 2;
                seriesList.forEach((s, si) => {
                  const vals = Array.isArray(s.values) ? s.values.map(Number) : [];
                  const v = isNaN(vals[i]) ? 0 : vals[i];
                  const bh = (v / maxVal) * plotH;
                  const x = gx + si * (bw + 2);
                  const y = H - padB - bh;
                  svgInner += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${fills[si % fills.length]}" stroke="#111" stroke-width="0.8"/>
                    <text x="${(x+bw/2).toFixed(1)}" y="${(y-3).toFixed(1)}" text-anchor="middle" font-size="7.8" fill="#111">${v}</text>`;
                });
                svgInner += `<text x="${(padL + i * step + step/2).toFixed(1)}" y="${H-padB+12}" text-anchor="middle" font-size="8" fill="#111">${esc(lb)}</text>`;
              });
            }
            if (vis.unit) {
              svgInner += `<text x="${padL-4}" y="${padT-4}" text-anchor="end" font-size="7.5" fill="#475569">${esc(vis.unit)}</text>`;
            }
            const legendHtml = seriesList.length > 1
              ? `<div style="display:flex;justify-content:center;gap:10px;margin-top:2px;font-family:${sansFont};font-size:8.5px;">${seriesList.map((s, si) => `<span style="display:inline-flex;align-items:center;gap:3px;"><span style="display:inline-block;width:8px;height:8px;background:${fills[si % fills.length]};border:0.8px solid #111;"></span>${esc(s.name || ('항목' + (si+1)))}</span>`).join('')}</div>`
              : '';
            return `<div style="margin:6px 0;border:1px solid #111;padding:6px 7px;background:#fff;break-inside:avoid;">
              ${titleHtml}
              <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:295px;height:auto;display:block;margin:0 auto;">${svgInner}</svg>
              ${legendHtml}
              ${capHtml}
            </div>`;
          }

          if (vis.type === 'chart' && vis.chartType === 'pie' && Array.isArray(vis.labels) && Array.isArray(vis.series) && vis.series.length) {
            const labels = vis.labels;
            const vals = (vis.series[0] && Array.isArray(vis.series[0].values)) ? vis.series[0].values.map(n => Math.max(0, Number(n) || 0)) : [];
            const sum = Math.max(1, vals.reduce((a, b) => a + b, 0));
            const shades = ['#1e293b', '#475569', '#94a3b8', '#cbd5e1', '#e2e8f0'];
            let acc = 0;
            const slices = vals.map((v, i) => {
              const startA = (acc / sum) * 2 * Math.PI - Math.PI / 2;
              acc += v;
              const endA = (acc / sum) * 2 * Math.PI - Math.PI / 2;
              const x1 = 55 + 42 * Math.cos(startA), y1 = 55 + 42 * Math.sin(startA);
              const x2 = 55 + 42 * Math.cos(endA), y2 = 55 + 42 * Math.sin(endA);
              const large = (v / sum) > 0.5 ? 1 : 0;
              return `<path d="M55,55 L${x1.toFixed(1)},${y1.toFixed(1)} A42,42 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${shades[i % shades.length]}" stroke="#fff" stroke-width="1"/>`;
            }).join('');
            const leg = labels.map((lb, i) => `<div style="display:flex;align-items:center;gap:4px;font-size:9.5px;"><span style="display:inline-block;width:8px;height:8px;background:${shades[i % shades.length]};border:0.5px solid #111;"></span><span>${esc(lb)} (${vals[i] || 0}${vis.unit ? esc(vis.unit) : ''})</span></div>`).join('');
            return `<div style="margin:7px 0;border:1px solid #111;padding:6px 8px;background:#fff;break-inside:avoid;">
              ${titleHtml}
              <div style="display:flex;align-items:center;justify-content:center;gap:12px;">
                <svg viewBox="0 0 110 110" style="width:96px;height:96px;flex-shrink:0;">${slices}</svg>
                <div style="font-family:${sansFont};space-y:2px;">${leg}</div>
              </div>
              ${capHtml}
            </div>`;
          }

          if (vis.type === 'svg' && typeof vis.svg === 'string' && vis.svg.trim()) {
            const safeSvg = vis.svg.replace(/<\s*script[\s\S]*?<\/\s*script>/gi, '').replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '');
            return `<div style="position:relative;overflow:hidden;margin:7px 0;border:1px solid #111;padding:6px 8px;background:#fff;break-inside:avoid;page-break-inside:avoid;">
              ${titleHtml}
              <div style="position:relative;width:100%;overflow:hidden;">${safeSvg}</div>
              ${capHtml}
            </div>`;
          }

          if (vis.type === 'diagram' && Array.isArray(vis.nodes) && vis.nodes.length) {
            const nodes = vis.nodes.slice(0, 4);
            const flowHtml = nodes.map((nd, i) => {
              const box = `<div style="flex:1;min-width:0;border:1px solid #111;border-radius:4px;background:#f8fafc;padding:5px 4px;text-align:center;font-family:${sansFont};font-size:9.5px;font-weight:700;line-height:1.3;word-break:keep-all;overflow-wrap:break-word;display:flex;align-items:center;justify-content:center;min-height:38px;">${esc(String(nd.label || nd.id || ''))}</div>`;
              const arrow = i < nodes.length - 1 ? `<div style="flex-shrink:0;font-size:11px;font-weight:900;color:#111;padding:0 2px;">→</div>` : '';
              return box + arrow;
            }).join('');
            return `<div style="margin:7px 0;border:1px solid #111;padding:7px 8px;background:#fff;break-inside:avoid;">
              ${titleHtml}
              <div style="display:flex;align-items:center;justify-content:space-between;gap:2px;">${flowHtml}</div>
              ${capHtml}
            </div>`;
          }
          return '';
        };

        // 기출 간격: 문항↔문항 50px, 지문 끝↔첫 문항 28px, 문항↔다음 지문 머리글 46px (단에 여유가 있으면 문항 간격을 더 벌림)
        const KICE_Q_GAP = 100; // 문항과 문항 사이 간격 (기출 비율에 맞춰 2배로)
        const KICE_Q_GAP_SET_END = 50; // 세트 마지막 문항 ↔ 다음 지문 머리글(머리글 자체 위 여백 별도) — 문항 간격을 늘려도 여기는 그대로
        const KICE_PASSAGE_END_GAP = 28;
        const KICE_HEADER_TOP_GAP = 46;
        const renderQuestionHtml = (q, opts) => {
          const no = Number(q.no || 0);
          let stemTxt = String(q.stem || '').replace(/\s*\[[23]점\]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
          if (no > 0 && !new RegExp('^' + no + '\\s*[\\.\\)]').test(stemTxt)) {
            stemTxt = `${no}. ${stemTxt}`;
          }
          if (/바꿔\s*쓰기/.test(stemTxt)) {
            stemTxt = stemTxt
              .replace(/문맥상\s*([ⓐ-ⓔ])(?!\s*[~～-])\s*(?:을|를)?\s*바꿔\s*쓰기에/, '문맥상 ⓐ～ⓔ를 바꿔 쓰기에')
              .replace(/\s*\[학습\s*활동\][\s\S]*$/i, '')
              .replace(/\s*\*\s*다음\s*단어의\s*의미를[\s\S]*$/i, '')
              .trim();
          }
          const isVocabNear = (no <= 17 || /문맥상\s*[ⓐ-ⓔ]/.test(stemTxt)) && (/문맥상\s*[ⓐ-ⓔ]/.test(stemTxt) || /문맥적\s*의미/.test(stemTxt)) && !/바꿔\s*쓰기/.test(stemTxt);
          if (isVocabNear) {
            stemTxt = stemTxt
              .replace(/^(\d+\.\s*)다음은\s*위\s*글을\s*읽은\s*학생이\s*어휘\s*학습을\s*위해\s*정리한\s*내용이다\.\s*/i, '$1')
              .replace(/([ⓐ-ⓔ])\s*['"‘’“”][가-힣]+['"‘’“”]/g, '$1');
          }
          const pts = Number(q.points) === 3 ? '&nbsp;<span style="font-weight:400;white-space:nowrap;">[3점]</span>' : '';
          let qVisObj = q.visual || null;
          let rawBox = q.box;
          if (rawBox && typeof rawBox === 'object') {
            if (rawBox.type && !qVisObj) { qVisObj = rawBox; rawBox = ''; }
            else if (Array.isArray(rawBox)) { rawBox = rawBox.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join('\n'); }
            else { rawBox = Object.entries(rawBox).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'); }
          }
          let cleanBox = String(rawBox || '')
            .replace(/\[object Object\]/g, '')
            .replace(/^\s*(?:<\s*보\s*기\s*>|\[\s*보\s*기\s*\])\s*/i, '')
            .replace(/^\s*[-•*]?\s*(?:labels|series|values|chartType|headers|rows)\s*:\s*.*$/gim, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          if (!cleanBox) {
            const inlineBogiM = stemTxt.match(/^([\s\S]*?[?？.])\s*(?:<\s*보\s*기\s*>|\[\s*보\s*기\s*\])\s*([\s\S]+)$/);
            if (inlineBogiM && inlineBogiM[2].trim().length >= 8) {
              stemTxt = inlineBogiM[1].trim();
              cleanBox = inlineBogiM[2].trim();
            }
          }
          const qVisList = Array.isArray(q.visuals) && q.visuals.length
            ? q.visuals.filter(v => v && typeof v === 'object' && v.type)
            : (qVisObj && qVisObj.type ? [qVisObj] : []);
          const standaloneList = qVisList.filter(v => v.type === 'chat' || v.type === 'webpage');
          const boxVisList = qVisList.filter(v => v.type !== 'chat' && v.type !== 'webpage');
          const innerVisInBox = boxVisList.map(renderKiceVisual).join('');
          const standaloneVisHtml = standaloneList.map(renderKiceVisual).join('');
          const boxHtml = (cleanBox || innerVisInBox)
            ? `<div style="position:relative;border:1px solid #111;padding:8px 9px 5px 9px;margin:6px 0 4px 0;font-family:${serifFont};font-size:11.2px;line-height:1.48;background:#fff;text-align:left;word-break:normal;overflow-wrap:break-word;">
                 <div style="position:absolute;top:-8px;left:50%;transform:translateX(-50%);background:#fff;padding:0 9px;font-family:${serifFont};font-weight:700;font-size:11px;letter-spacing:0.28em;white-space:nowrap;">&lt;보 기&gt;</div>
                 ${cleanBox ? `<div>${fmtBody(cleanBox).replace(/([㉠-㉤ⓐ-ⓔ])(\s*(?:<\/p>|$))/g, '<span style="display:inline-block;min-width:155px;border-bottom:1px solid #111;text-align:center;padding:0 6px;margin:0 2px;">$1</span>$2')}</div>` : ''}
                 ${innerVisInBox}
               </div>`
            : '';

          const cNums = ['①', '②', '③', '④', '⑤'];
          const choicesArr = (Array.isArray(q.choices) ? q.choices : []).map((c, ci) => {
            let cs = String(c || '').replace(/'([^'\n]+?)\s*\/\s*([^'\n]+?)'/g, "'$1 $2'");
            if (/바꿔\s*쓰기/.test(stemTxt)) {
              const symList = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ'];
              const arrM = cs.match(/^\s*([①②③④⑤])\s*([ⓐ-ⓔ])\s*[:：]?[\s\S]*?(?:->|→)\s*(.+)$/);
              if (arrM) {
                cs = `${arrM[1]} ${arrM[2]}: ${arrM[3].replace(/<\/?u>/gi, '').trim()}`;
              } else {
                const noSymM = cs.match(/^\s*([①②③④⑤])\s*(?![ⓐ-ⓔ])[^:：]+[:：]\s*(.+)$/);
                if (noSymM && ci < 5) cs = `${cNums[ci]} ${symList[ci]}: ${noSymM[2].replace(/<\/?u>/gi, '').trim()}`;
                else {
                  const parenM = cs.match(/^\s*([①②③④⑤])\s*(?![ⓐ-ⓔ])[가-힣]+\s*\(([^)]+)\)\s*$/);
                  if (parenM && ci < 5) cs = `${cNums[ci]} ${symList[ci]}: ${parenM[2].replace(/<\/?u>/gi, '').trim()}`;
                }
              }
            }
            if (isVocabNear && !/<u>/i.test(cs)) {
              if (/[ⓐ-ⓔ]\s*[가-힣]+/.test(cs)) {
                cs = cs.replace(/[ⓐ-ⓔ]\s*([가-힣]+)/g, '<u>$1</u>');
              } else {
                cs = cs.replace(/([가-힣]{2,6})([\.!?]?\s*)$/, '<u>$1</u>$2');
              }
            }
            if (ci < 5 && !/^[①②③④⑤]/.test(cs.trim())) {
              cs = cNums[ci] + ' ' + cs.replace(/^[1-5][\.\)]\s*/, '').trim();
            }
            cs = cs.trim().replace(/^([①②③④⑤])\s*/, '$1 ');
            return cs;
          });
          const maxChoiceLen = Math.max(0, ...choicesArr.map(c => String(c || '').trim().length));
          let chHtml = '';
          if (choicesArr.length === 5 && maxChoiceLen <= 11 && choicesArr.every(c => !/\n/.test(c))) {
            chHtml = `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px 6px;margin-top:3px;font-family:${serifFont};font-size:11.7px;line-height:1.56;">` +
              choicesArr.map(c => `<div style="white-space:nowrap;">${fmtInline(c)}</div>`).join('') +
              `</div>`;
          } else if (choicesArr.length === 5 && maxChoiceLen <= 18 && choicesArr.every(c => !/\n/.test(c))) {
            chHtml = `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;margin-top:3px;font-family:${serifFont};font-size:11.7px;line-height:1.56;">` +
              choicesArr.map(c => `<div>${fmtInline(c)}</div>`).join('') +
              `</div>`;
          } else {
            const choiceRows = choicesArr.map(c => {
              const cm = String(c || '').trim().match(/^([①②③④⑤])\s*([\s\S]*)$/);
              if (cm) {
                return `<div style="display:flex;align-items:flex-start;gap:4px;font-family:${serifFont};line-height:1.56;margin-top:2px;font-size:11.7px;"><span style="width:1.15em;flex-shrink:0;">${cm[1]}</span><span style="flex:1;text-align:justify;word-break:normal;overflow-wrap:break-word;">${fmtInline(cm[2])}</span></div>`;
              }
              return `<div style="font-family:${serifFont};padding-left:1.35em;text-indent:-1.35em;line-height:1.56;margin-top:2px;font-size:11.7px;text-align:justify;">${fmtInline(c)}</div>`;
            });
            chHtml = `<div style="margin-top:4px;">` + choiceRows.join('') + `</div>`;
          }

          const stemBlock = `<div style="font-family:${serifFont};font-weight:500;font-size:11.7px;line-height:1.56;text-align:justify;word-break:normal;overflow-wrap:break-word;">${fmtInline(stemTxt)}${pts}</div>
            ${standaloneVisHtml}
            ${boxHtml}`;
          return `<div style="margin-top:0;margin-bottom:${KICE_Q_GAP}px;break-inside:avoid;page-break-inside:avoid;">
            ${stemBlock}
            ${chHtml}
          </div>`;
        };

        // Build atomic layout units (split passage body by paragraph so long texts flow across columns/pages cleanly like real KICE CSAT)
        const units = [];
        const totalPassages = passages.length;
        passages.forEach((p, pIdx) => {
          const firstQ = (p.questions && p.questions[0] && Number(p.questions[0].no)) || 0;
          const isElective = firstQ >= 35;
          let hdrStr = String(p.header || p.range || '').trim();
          let bodyStr = String(p.body || '').trim();
          const hm = hdrStr.match(/^([\s\S]*?물음에\s*답하시오\.?)[\s\n]+([\s\S]+)$/);
          if (hm) {
            hdrStr = hm[1].trim();
            bodyStr = (hm[2].trim() + (bodyStr ? '\n\n' + bodyStr : '')).trim();
          } else if (hdrStr.length > 90 && !bodyStr) {
            bodyStr = hdrStr;
            hdrStr = `${p.range || ''} 다음 글을 읽고 물음에 답하시오.`.trim();
          }
          // Ensure clean line breaks before (가), (나), (다) and literary attributions (- 작가, 「작품」 -)
          bodyStr = bodyStr
            .replace(/(^|\n|\s+)(\([가나다라]\))\s+/g, '$1$2\n')
            .replace(/\s+([―—-]\s*[^\n,]{1,20},\s*「[^」]+」(?:\s*-)?)/g, '\n$1\n');
          if (/\[[A-D]\]\s*<u>/i.test(bodyStr)) {
            const inlineMap = { '[A]': '㉠', '[B]': '㉡', '[C]': '㉢', '[D]': '㉣' };
            bodyStr = bodyStr.replace(/(\[[A-D]\])\s*(<u>)/gi, (_, tag, uTag) => `${inlineMap[tag.toUpperCase()] || '㉠'} ${uTag}`);
          }
          if (firstQ >= 18 && firstQ <= 34) {
            bodyStr = bodyStr.replace(/(?<![㉠-㉤ⓐ-ⓔ]\s*)<u>([^<]{1,25})<\/u>/gi, '<b>$1</b>');
          }
          // Auto-bold key quoted phrases from <보기> appreciation choices in literary passages (18~34)
          if (firstQ >= 18 && firstQ <= 34 && !/<b>|\*\*/i.test(bodyStr)) {
            const stopKw = new Set(['화자','시인','서술자','주인공','작가','독자','인물','대상','현실','세계','자연','인간','사회','이것','그것','저것','자신']);
            const bogiKws = [];
            (Array.isArray(p.questions) ? p.questions : []).forEach(q => {
              if (!q || (!q.box && !/<보기>/.test(String(q.stem || '')))) return;
              (Array.isArray(q.choices) ? q.choices : []).forEach(ch => {
                const ms = String(ch || '').matchAll(/['‘]([^'’]{2,16})['’]/g);
                for (const m of ms) {
                  const kw = m[1].trim();
                  if (kw.length >= 2 && !stopKw.has(kw) && !bogiKws.includes(kw)) bogiKws.push(kw);
                }
              });
            });
            let boldCount = 0;
            for (const kw of bogiKws) {
              if (boldCount >= 8) break;
              const escKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const re = new RegExp(`(?<![<\w가-힣])(${escKw})(?![^<]*>)`);
              if (re.test(bodyStr)) {
                bodyStr = bodyStr.replace(re, '<b>$1</b>');
                boldCount++;
              }
            }
          }
          const hdrHtml = `<div style="font-family:${sansFont};font-weight:700;font-size:12px;margin:${KICE_HEADER_TOP_GAP}px 0 4px 0;line-height:1.42;break-after:avoid;">${esc(hdrStr.replace(/~/g, '～'))}</div>`;
          const rawParas = bodyStr.split(/\n+/).map(s => s.trim()).filter(Boolean);
          const paras = [];
          rawParas.forEach((pr, rawIdx) => {
            if (pr.length > 340 && !/^\([가나다라]\)/.test(pr) && !/^[―—]/.test(pr)) {
              const sents = pr.match(/[^.!?]+[.!?]+(?:\s|$)/g);
              // 문장 단위로 잘라 둔 조각은 단을 채우는 데만 쓰고, 같은 단 안에서는 다시 한 문단으로 이어 그린다(pid로 묶음)
              if (sents && sents.length >= 3 && sents.join('').replace(/\s+/g, '') === pr.replace(/\s+/g, '')) {
                const pid = `${pIdx}-${rawIdx}`;
                let buf = '';
                let isFirstChunk = true;
                sents.forEach((s) => {
                  if (buf && (buf.length + s.length) > 250) {
                    paras.push({ text: buf.trim(), cont: !isFirstChunk, pid });
                    isFirstChunk = false;
                    buf = s;
                  } else {
                    buf += s;
                  }
                });
                if (buf.trim()) paras.push({ text: buf.trim(), cont: !isFirstChunk, pid, chunkLast: true });
                return;
              }
            }
            paras.push({ text: pr, cont: false });
          });
          let pVisList = Array.isArray(p.visuals) && p.visuals.length
            ? p.visuals.filter(v => v && typeof v === 'object' && v.type)
            : (p.visual && typeof p.visual === 'object' && p.visual.type ? [p.visual] : []);
          if (firstQ >= 35 && !pVisList.some(v => v.type === 'chat')) {
            const dlgLines = bodyStr.split(/\n+/).filter(ln => /^[가-힣]{2,5}\s*[:：]\s*.{4,}/.test(ln.trim()));
            // 방송·강연 대본(진행자·전문가…)은 기출처럼 글로 둔다(말풍선은 메신저 대화방만)
            const isScript = dlgLines.some(ln => /^(진행자|사회자|앵커|기자|전문가|강연자|발표자|해설자)\s*[:：]/.test(ln.trim()));
            if (dlgLines.length >= 3 && !isScript) {
              const chatMsgs = dlgLines.map(ln => {
                const dm = ln.trim().match(/^([가-힣]{2,5})\s*[:：]\s*([\s\S]+)$/);
                return dm ? { sender: dm[1].trim(), text: dm[2].trim() } : null;
              }).filter(Boolean);
              if (chatMsgs.length >= 3) {
                const firstLbl = (bodyStr.match(/\([가나다]\)/) || [])[0];
                pVisList.unshift({ type: 'chat', title: '학생들의 대화', messages: chatMsgs, section: firstLbl });
                bodyStr = bodyStr.split(/\n+/).filter(ln => !/^[가-힣]{2,5}\s*[:：]\s*.{4,}/.test(ln.trim())).join('\n').trim();
              }
            }
          }
          const hasPVis = pVisList.length > 0;
          // Merge standalone (가)/(나)/(다) label with its immediately following paragraph so it never strands alone at column bottom
          const mergedParas = [];
          for (let mi = 0; mi < paras.length; mi++) {
            const cur = paras[mi];
            if (/^\([가나다라]\)$/.test(cur.text) && mi + 1 < paras.length && !/^\([가나다라]\)$/.test(paras[mi + 1].text)) {
              mergedParas.push({ label: cur.text, text: paras[mi + 1].text, cont: paras[mi + 1].cont, pid: paras[mi + 1].pid, chunkLast: paras[mi + 1].chunkLast });
              mi++;
            } else {
              mergedParas.push(cur);
            }
          }
          // 매체 자료(대화방·웹 화면)는 자기 (가)/(나) 자리 바로 뒤에 둔다 — 예전엔 글 문단 뒤에 몰아 붙여
          // '(가) 제목 / (나) 제목'만 연달아 보이고 화면들은 그 아래에 모였음(사용자 지적). section 없는 자료는 예전처럼 끝에.
          const seq = [];
          const visLeft = pVisList.slice();
          const takeVis = (lbl) => { for (let vi = 0; vi < visLeft.length;) { if (visLeft[vi].section === lbl) seq.push({ vis: visLeft.splice(vi, 1)[0] }); else vi++; } };
          let curLbl = null;
          mergedParas.forEach(pObj => {
            const lbl = pObj.label || (/^\([가나다라]\)$/.test(pObj.text) ? pObj.text : null);
            if (lbl && curLbl && lbl !== curLbl) takeVis(curLbl);
            if (lbl) curLbl = lbl;
            seq.push({ para: pObj });
          });
          if (curLbl) takeVis(curLbl);
          visLeft.forEach(v => seq.push({ vis: v }));
          if (mergedParas.length > 0) {
            seq.forEach((it, si) => {
              const isLastItem = si === seq.length - 1;
              if (it.vis) {
                const visBoxStyle = 'border-left:1px solid #111;border-right:1px solid #111;padding:2px 8px 6px 8px;background:#fff;' + (isLastItem ? 'border-bottom:1px solid #111;margin-bottom:5px;' : '');
                const visInner = renderKiceVisual(it.vis);
                units.push({ isElective, isPassageBody: true, isPassageEnd: isLastItem, isVisualUnit: true, visInner, visBoxStyle, chatVis: (it.vis.type === 'chat' && Array.isArray(it.vis.messages)) ? it.vis : null, html: `<div style="${visBoxStyle}">${visInner}</div>` });
                return;
              }
              const pObj = it.para;
              const pi = mergedParas.indexOf(pObj);
              const pr = pObj.text;
              const isFirstP = si === 0;
              const isLastP = isLastItem;
              const bTop = isFirstP ? 'border-top:1px solid #111;padding-top:6px;' : 'padding-top:0;';
              const bBot = isLastP ? `border-bottom:1px solid #111;padding-bottom:6px;margin-bottom:${KICE_PASSAGE_END_GAP}px;` : 'padding-bottom:0;';
              const boxCore = `display:flow-root;border-left:1px solid #111;border-right:1px solid #111;padding-left:8px;padding-right:8px;background:#fff;font-family:${serifFont};font-size:11.5px;line-height:1.58;letter-spacing:-0.025em;text-align:justify;`;
              const boxStyle = boxCore + bTop + bBot;
              const lblHtml = pObj.label ? fmtParagraph(pObj.label, true) : '';
              let innerHtml = fmtParagraph(pr, true);
              if (pObj.cont) innerHtml = innerHtml.replace('text-indent:1em;', 'text-indent:0;');
              // 산문 문단(양쪽 정렬 <p>)은 모두 '쪼갤 수 있는 문단'으로 표시: 단 끝에 들어갈 만큼만 앞부분을 넣고 나머지는 다음 단에서 이어 씀
              // (예전엔 340자 넘고 문장 분리가 깔끔한 문단만 쪼개져, 짧은 문단이 통째로 다음 단으로 넘어가며 지문이 중간에 끊긴 듯한 큰 공백이 생겼음)
              const chunkM = innerHtml.match(/^<p style="text-indent:(?:1em|0);margin:0;padding:0;text-align:justify;[^"]*">([\s\S]*)<\/p>$/);
              units.push({
                isElective,
                isPassageStart: isFirstP,
                bTrim: isLastP ? KICE_PASSAGE_END_GAP : 0,
                isPassageBody: true,
                isPassageEnd: isLastP,
                pid: chunkM ? (pObj.pid || `${pIdx}-p${pi}`) : null,
                chunkLast: pObj.pid ? Boolean(pObj.chunkLast) : true,
                chunkInner: chunkM ? chunkM[1] : '',
                cont: Boolean(pObj.cont),
                boxCore, bTop, bBot,
                hdr: isFirstP ? hdrHtml : '',
                lbl: lblHtml,
                html: (isFirstP ? hdrHtml : '') + `<div style="${boxStyle}">${lblHtml}${innerHtml}</div>`
              });
            });
          } else {
            units.push({ isElective, html: hdrHtml });
            pVisList.forEach((pv, pvi) => {
              const visInner = renderKiceVisual(pv);
              units.push({ isElective, isPassageBody: false, isPassageEnd: pvi === pVisList.length - 1, isVisualUnit: true, visInner, visBoxStyle: '', html: `<div>${visInner}</div>` });
            });
          }
          const qs = (Array.isArray(p.questions) ? [...p.questions] : []).sort((a, b) => Number(a && a.no || 0) - Number(b && b.no || 0));
          qs.forEach((q, qIdx) => {
            const isSetLastQ = qIdx === qs.length - 1;
            const qFullHtml0 = renderQuestionHtml(q);
            const qFullHtml = isSetLastQ ? qFullHtml0.replace(`margin-bottom:${KICE_Q_GAP}px;`, `margin-bottom:${KICE_Q_GAP_SET_END}px;`) : qFullHtml0;
            units.push({ isElective: Number(q.no || firstQ) >= 35, isGapTarget: true, qObj: q, html: qFullHtml, qGap: isSetLastQ ? KICE_Q_GAP_SET_END : KICE_Q_GAP, setLastQ: isSetLastQ });
            const isLastCommon = Number(q.no) === 34;
            const isLastOverall = (pIdx === totalPassages - 1) && (qIdx === qs.length - 1);
            if (isLastCommon) {
              units.push({
                isElective: false,
                html: `<div style="border:1px solid #111;padding:7px 9px;margin-top:12px;font-family:${sansFont};font-size:10.5px;line-height:1.5;break-inside:avoid;">
                  <div style="font-weight:700;margin-bottom:2px;">* 확인 사항</div>
                  <div>◦ 답안지의 해당란에 필요한 내용을 정확히 기입(표기)했는지 확인하시오.</div>
                  <div>◦ 이어서, 「선택과목(${esc(data.elective)})」 문제가 제시되오니, 자신이 선택한 과목인지 확인하시오.</div>
                </div>`
              });
            } else if (isLastOverall) {
              units.push({
                isElective: Number(q.no || firstQ) >= 35,
                html: `<div style="border:1px solid #111;padding:7px 9px;margin-top:12px;font-family:${sansFont};font-size:10.5px;line-height:1.5;break-inside:avoid;">
                  <div style="font-weight:700;margin-bottom:2px;">* 확인 사항</div>
                  <div>◦ 답안지의 해당란에 필요한 내용을 정확히 기입(표기)했는지 확인하시오.</div>
                </div>`
              });
            }
          });
        });

        // 실제 단과 같은 폭에서 잰다: 210mm − 좌우 여백 20mm = 190mm → 단 95mm − 안쪽 여백 3.5mm − 왼쪽 단 구분선 0.75pt(1px) = 91.5mm − 1px
        // (예전 89.5mm는 실제보다 좁아, 단 끝에서 자른 문단이 실제 단에서 다시 줄바꿈되며 마지막 줄 글자 사이가 벌어지고 지문 상자 아래가 비었음)
        const measurer = document.createElement('div');
        measurer.style.cssText = "position:fixed;left:-99999px;top:0;width:calc(91.5mm - 1px);visibility:hidden;pointer-events:none;box-sizing:border-box;font-family:'Noto Serif KR','Batang','바탕','Nanum Myeongjo',serif;";
        document.body.appendChild(measurer);
        const measureHtml = (html) => {
          const d = document.createElement('div');
          d.style.display = 'flow-root';
          d.innerHTML = html;
          measurer.appendChild(d);
          return Math.max(1, d.getBoundingClientRect().height);
        };
        units.forEach(u => {
          u.h = Math.max(16, measureHtml(u.html));
          u.topTrim = u.isGapTarget ? 0 : (u.isPassageStart ? KICE_HEADER_TOP_GAP - 2 : 0);
          if (u.isGapTarget) u.bTrim = u.qGap || KICE_Q_GAP;
          // 문항은 절대 쪼개지 않는다(평가원 기출: 발문~⑤가 늘 한 단 안에). 단 끝 남는 자리는 justifyColHtml이 문항 간격으로 고르게 나눔
        });
        // (측정용 measurer는 아래 단 채우기에서 지문 문단을 쪼갤 때도 쓰므로 배치가 끝난 뒤에 제거)

        // Simulate exact 2-column A4 page filling (1mm ≈ 3.7795px -> 297mm ≈ 1122px; minus padding/header/footer)
        const pages = [];
        let col1Units = [];
        let col2Units = [];
        let col = 1;
        let col1H = 0;
        let col2H = 0;
        let curIsElec = false;
        let hasElecStarted = false;

        const getColLimit = (isTopHeaderPage) => (isTopHeaderPage ? 936 : 972);

        const advanceColumn = (nextU, isFirstLike) => {
          if (col === 1) {
            col = 2;
          } else {
            pages.push({ col1: col1Units, col2: col2Units, isElective: curIsElec, isElectiveStart: isFirstLike && curIsElec });
            col1Units = [];
            col2Units = [];
            col = 1;
            col1H = 0;
            col2H = 0;
            curIsElec = nextU.isElective;
          }
        };
        // 같은 문단(pid)의 조각들은 실제로는 한 <p>로 이어 그려져 조각 높이의 합보다 낮다.
        // 그 차이만큼 단 높이를 과대평가하면 단 끝에 2~3줄 빈칸이 남으므로, 이어 붙인 모양 그대로 재서 반영한다.
        const groupHtmlOf = (g, lastJustify) => {
          const first = g[0];
          const last = g[g.length - 1];
          const pStyle = `text-indent:${first.cont ? '0' : '1em'};margin:0;padding:0;text-align:justify;${lastJustify ? 'text-align-last:justify;' : ''}word-break:normal;overflow-wrap:break-word;`;
          return first.hdr + `<div style="${first.boxCore}${first.bTop}${last.bBot}">${first.lbl}<p style="${pStyle}">${g.map((x, i) => (i && !x.glue ? ' ' : '') + x.chunkInner).join('')}</p></div>`;
        };
        const trailingGroup = (arr, pid) => {
          let j = arr.length;
          while (j > 0 && arr[j - 1].pid && arr[j - 1].pid === pid) j--;
          return { start: j, group: arr.slice(j) };
        };
        // u를 지금 단에 넣으면 실제로 늘어나는 높이 (같은 문단 조각 뒤에 붙으면 이어 붙인 높이 차이만)
        const joinCost = (u, fallbackH) => {
          const arr = col === 1 ? col1Units : col2Units;
          if (!u.pid || !u.chunkInner || !arr.length || arr[arr.length - 1].pid !== u.pid) return fallbackH;
          const { start, group } = trailingGroup(arr, u.pid);
          const trim = start === 0 ? (group[0].topTrim || 0) : 0;
          const before = group[0]._grpH != null ? group[0]._grpH : group.reduce((s, x) => s + (x._effH || x.h || 0), 0);
          const after = measureHtml(groupHtmlOf(group.concat([u]), !u.chunkLast)) - trim;
          return Math.max(0, after - before);
        };
        const placeInCur = (u, effH) => {
          const arr = col === 1 ? col1Units : col2Units;
          let add = effH;
          if (u.pid && u.chunkInner && arr.length && arr[arr.length - 1].pid === u.pid) {
            const { start, group } = trailingGroup(arr, u.pid);
            const trim = start === 0 ? (group[0].topTrim || 0) : 0;
            const before = group[0]._grpH != null ? group[0]._grpH : group.reduce((s, x) => s + (x._effH || x.h || 0), 0);
            const after = measureHtml(groupHtmlOf(group.concat([u]), !u.chunkLast)) - trim;
            add = after - before;
            group[0]._grpH = after;
          }
          u._effH = effH;
          arr.push(u);
          if (col === 1) col1H += add; else col2H += add;
        };
        // 지문 문단 쪼개기: 밑줄·굵게 같은 태그가 열려 있지 않은 공백에서만 자르고,
        // 이진 탐색으로 남은 높이(rem)에 실제로 들어가는 가장 긴 앞부분을 찾는다. 앞부분 마지막 줄은 양쪽 정렬,
        // 뒷부분은 다음 단 맨 위에서 들여쓰기 없이 이어 써서(같은 pid → mergeParagraphChunks) 한 문단처럼 보이게 한다.
        const trySquashVisual = (u, rem) => {
          if (!u || !u.isVisualUnit || !u.visInner || rem < 120 || u.h * 0.85 > rem) return null;
          for (let f = Math.min(0.98, Math.floor(((rem - 6) / u.h) * 100) / 100); f >= 0.85; f -= 0.03) {
            const html = `<div style="${u.visBoxStyle}"><div style="zoom:${f.toFixed(2)};">${u.visInner}</div></div>`;
            const h = measureHtml(html);
            if (h <= rem - 4) return Object.assign({}, u, { html, h });
          }
          return null;
        };
        // 대화방은 메시지 단위로 나눠 단 끝에서 이어 감(긴 대화방이 통째로 다음 단으로 넘어가 지문 상자 안에 큰 빈칸이 생기던 문제)
        const trySplitChat = (u, rem) => {
          const v = u && u.chatVis;
          if (!v || rem < 110 || v.messages.length < 3) return null;
          const midStyle = u.visBoxStyle.replace('border-bottom:1px solid #111;margin-bottom:5px;', '');
          let best = 0, bestHtml = '', bestH = 0;
          for (let k = 2; k < v.messages.length; k++) {
            const html = `<div style="${midStyle}">${renderKiceVisual(Object.assign({}, v, { messages: v.messages.slice(0, k) }))}</div>`;
            const h = measureHtml(html);
            if (h > rem - 4) break;
            best = k; bestHtml = html; bestH = h;
          }
          if (!best) return null;
          const restVis = Object.assign({}, v, { messages: v.messages.slice(best), _cont: true });
          const tailInner = renderKiceVisual(restVis);
          const tailHtml = `<div style="${u.visBoxStyle}">${tailInner}</div>`;
          return {
            head: Object.assign({}, u, { html: bestHtml, h: bestH, visInner: null, chatVis: null, isPassageEnd: false }),
            tail: Object.assign({}, u, { chatVis: restVis, visInner: tailInner, html: tailHtml, h: measureHtml(tailHtml) })
          };
        };
        const PASSAGE_SPLIT_MIN = 22; // 남은 공간이 1줄(약 18px)도 안 되면 쪼개지 않음 (기출도 단 끝 한 줄에서 지문을 이어 감)
        // 지문 블록에 한해 단 한도 위로 더 쓰는 높이: 한도는 실제 단(958/996px)보다 22~24px 낮고,
        // 측정 칸(89.5mm)이 실제 단보다 약 2mm 좁아 높이가 늘 조금 크게 재지므로 그 보수성이 안전 여유가 된다
        const PASSAGE_EXTRA = 20; // (24로 하면 단 아래 여유가 6px까지 줄어 PDF 저장 시 넘칠 위험 → 20)
        const trySplitPassageUnit = (u, rem) => {
          if (!u || !u.isPassageBody || !u.pid || !u.chunkInner) return null;
          // 지문 첫 문단은 머리글([14~17] 다음 글을…)까지 함께 들어갈 공간이 있을 때만
          if (rem < (u.isPassageStart ? 96 : PASSAGE_SPLIT_MIN)) return null;
          const toks = u.chunkInner.split(/(<[^>]+>|\s+)/).filter(t => t !== '');
          // 자를 수 있는 곳: 모든 공백. 밑줄·굵게가 열린 채 자르면 앞부분 끝에서 닫고 뒷부분 앞에서 다시 연다
          // (예전엔 태그 밖에서만 잘라, 긴 밑줄 구절 앞에서 멈추며 단 끝에 2~3줄이 비었음)
          const cuts = [];
          const opensAt = [];
          const stack = [];
          toks.forEach((t, i) => {
            if (/^<\//.test(t)) stack.pop();
            else if (/^<[a-z]/i.test(t) && !/\/>$/.test(t) && !/^<(br|img|hr|wbr)\b/i.test(t)) stack.push(t);
            else if (/^\s+$/.test(t) && i > 0) { cuts.push(i); opensAt.push(stack.slice()); }
          });
          if (cuts.length < 2) return null;
          const closeTags = (opens) => opens.slice().reverse().map(o => `</${(o.match(/^<([a-z0-9]+)/i) || [, 'span'])[1]}>`).join('');
          const headInnerAt = (k) => toks.slice(0, cuts[k]).join('') + closeTags(opensAt[k]);
          const tailInnerAt = (k) => opensAt[k].join('') + toks.slice(cuts[k] + 1).join('');
          const pStyle = (indent, lastJustify) => `text-indent:${indent};margin:0;padding:0;text-align:justify;${lastJustify ? 'text-align-last:justify;' : ''}word-break:normal;overflow-wrap:break-word;`;
          const headHtmlOf = (inner) => u.hdr + `<div style="${u.boxCore}${u.bTop}padding-bottom:0;">${u.lbl}<p style="${pStyle(u.cont ? '0' : '1em', true)}">${inner}</p></div>`;
          const limit = rem - 4; // 측정 오차 여유
          let lo = 0;
          let hi = cuts.length - 1;
          let best = -1;
          let bestH = 0;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            const inner = headInnerAt(mid);
            // 앞 조각과 같은 문단이면 이어 붙였을 때 실제로 늘어나는 높이로 판정
            const h = joinCost(Object.assign({}, u, { chunkInner: inner, chunkLast: false }), measureHtml(headHtmlOf(inner)));
            if (h <= limit) { best = mid; bestH = h; lo = mid + 1; } else { hi = mid - 1; }
          }
          if (best < 0) return null;
          let headInner = headInnerAt(best);
          let tailInner = tailInnerAt(best);
          let glue = false;
          // 어절 경계에서만 자르면 단 끝 줄이 덜 차서 text-align-last:justify가 띄어쓰기를 크게 벌림(사용자 지적: 띄어쓰기 들쭉날쭉).
          // 기출처럼 다음 어절 안에서 글자 단위로 이어 잘라 마지막 줄을 꽉 채움(본문은 word-break:normal이라 어절 중간 줄바꿈은 원래 일어남)
          const wIdx = cuts[best] + 1;
          const word = toks[wIdx];
          if (word && !/^</.test(word) && !/^\s/.test(word) && word.length > 1 && !/[&;]/.test(word)) {
            let lo2 = 1, hi2 = word.length - 1, bestJ = 0;
            const before = toks.slice(0, wIdx).join('');
            const after = toks.slice(wIdx + 1).join('');
            while (lo2 <= hi2) {
              const j = (lo2 + hi2) >> 1;
              const inner = before + word.slice(0, j) + closeTags(opensAt[best]);
              const h = joinCost(Object.assign({}, u, { chunkInner: inner, chunkLast: false }), measureHtml(headHtmlOf(inner)));
              if (h <= bestH + 0.5) { bestJ = j; lo2 = j + 1; } else { hi2 = j - 1; }
            }
            if (bestJ > 0) {
              headInner = before + word.slice(0, bestJ) + closeTags(opensAt[best]);
              tailInner = opensAt[best].join('') + word.slice(bestJ) + after;
              glue = true;
            }
          }
          if (!tailInner.trim() || !headInner.trim()) return null;
          const tailHtml = `<div style="${u.boxCore}padding-top:0;${u.bBot}"><p style="${pStyle('0', false)}">${tailInner}</p></div>`;
          const head = Object.assign({}, u, {
            isPassageEnd: false, bBot: 'padding-bottom:0;', bTrim: 0, chunkLast: false,
            chunkInner: headInner, html: headHtmlOf(headInner), h: bestH
          });
          const tail = Object.assign({}, u, {
            isPassageStart: false, hdr: '', lbl: '', bTop: 'padding-top:0;', cont: true, topTrim: 0, glue,
            chunkInner: tailInner, html: tailHtml, h: Math.max(16, measureHtml(tailHtml))
          });
          return { head, tail };
        };

        const queue = units.slice();
        for (let qi = 0; qi < queue.length; qi++) {
          const u = queue[qi];
          if (u.isElective && !hasElecStarted && (col1Units.length > 0 || col2Units.length > 0)) {
            pages.push({ col1: col1Units, col2: col2Units, isElective: curIsElec, isElectiveStart: false });
            col1Units = []; col2Units = [];
            col = 1; col1H = 0; col2H = 0;
            hasElecStarted = true;
            curIsElec = true;
          }
          if (u.isElective) hasElecStarted = true;

          const isFirstLike = (pages.length === 0) || (curIsElec && !pages.some(pg => pg.isElective));
          const maxColH = getColLimit(isFirstLike);
          const curUnits = col === 1 ? col1Units : col2Units;
          const curH = col === 1 ? col1H : col2H;
          const effH0 = curUnits.length === 0 ? Math.max(16, u.h - (u.topTrim || 0)) : u.h;
          // 같은 문단 조각 뒤에 붙는 경우 실제로 늘어나는 높이로 판정 (조각 높이 합으로 재면 과대평가)
          const effH = curUnits.length ? joinCost(u, effH0) : effH0;
          // 단의 마지막 블록은 아래 여백(문항 간격)이 필요 없으므로 맞춤 판정에서 뺀다
          const fitNeed = Math.max(16, effH - (u.bTrim || 0));
          const startNeed = u.isPassageStart ? Math.max(fitNeed, 60) : fitNeed;

          // 지문 블록(문단 조각·출처 줄)은 실제 높이를 재서 넣으므로 단 한도를 PASSAGE_EXTRA만큼 더 씀
          // (한도는 실제 단 958/996px보다 22~24px 낮게 잡혀 있어, 그대로 쓰면 단 끝에 2~3줄 빈칸이 남았음)
          const passageExtra = (u.isPassageBody && !u.isVisualUnit && !u.isPassageStart) ? PASSAGE_EXTRA : 0;
          if (curH === 0 || curH + startNeed <= maxColH + passageExtra) {
            placeInCur(u, effH);
            continue;
          }

          const rem = maxColH - curH;
          // 그림·대화창 같은 시각 자료는 쪼갤 수 없으므로, 조금(15% 이내) 모자랄 때만 축소해 남은 자리에 넣음 (큰 공백 방지)
          const vFit = trySquashVisual(u, rem);
          if (vFit) { placeInCur(vFit, vFit.h); continue; }
          const cSplit = trySplitChat(u, rem + PASSAGE_EXTRA);
          if (cSplit) {
            placeInCur(cSplit.head, cSplit.head.h);
            queue.splice(qi + 1, 0, cSplit.tail);
            advanceColumn(cSplit.tail, isFirstLike);
            continue;
          }
          // 지문 문단이 통째로 안 들어가면: 남은 높이를 실제로 재어 들어가는 만큼(단어 단위)만 이 단에 넣고 나머지는 다음 단 맨 위로
          // (단 높이 한도는 실제 단보다 22~24px 낮게 잡혀 있음 — 쪼갠 앞부분은 실제로 재므로 그중 PASSAGE_EXTRA까지 더 씀)
          const pSplit = trySplitPassageUnit(u, rem + PASSAGE_EXTRA);
          if (pSplit) {
            placeInCur(pSplit.head, pSplit.head.h);
            queue.splice(qi + 1, 0, pSplit.tail);
            advanceColumn(pSplit.tail, isFirstLike);
            continue;
          }
          advanceColumn(u, isFirstLike);
          qi--; // 새 단 맨 위에서 다시 배치
        }
        document.body.removeChild(measurer);
        if (col1Units.length > 0 || col2Units.length > 0) {
          const isElecStart = curIsElec && !pages.some(pg => pg.isElective);
          pages.push({ col1: col1Units, col2: col2Units, isElective: curIsElec, isElectiveStart: isElecStart });
        }

        const totalPages = pages.length;
        let elecPageCounter = 0;
        const pagesHtml = pages.map((pgObj, idx) => {
          const pageNo = idx + 1;
          const isFirst = idx === 0;
          if (pgObj.isElective) elecPageCounter += 1;
          const displayCornerNo = pgObj.isElective ? elecPageCounter : pageNo;
          const isEven = displayCornerNo % 2 === 0;

          let headerHtml = '';
          if (isFirst || pgObj.isElectiveStart) {
            const areaTitle = (pgObj.isElectiveStart || pgObj.isElective) ? `국어 영역(${esc(data.elective)})` : '국어 영역';
            headerHtml = `<div style="margin-bottom:4px;font-family:${sansFont};">
              <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin-bottom:3px;">
                <span></span>
                <span style="font-size:13.5px;font-weight:800;letter-spacing:-0.02em;">${esc((data.title || "2027학년도 대학수학능력시험 모의고사").trim())}${/문제지$/.test((data.title || "").trim()) ? "" : " 문제지"}</span>
                <span style="text-align:right;font-size:21px;font-weight:900;line-height:1;">${displayCornerNo}</span>
              </div>
              <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-bottom:7px;border-bottom:3px double #000;">
                <div><span style="display:inline-block;border:1.2px solid #000;border-radius:999px;padding:2px 15px;font-size:12.5px;font-weight:800;">제 1 교시</span></div>
                <div style="font-size:${pgObj.isElectiveStart ? '21px' : '26px'};font-weight:900;letter-spacing:${pgObj.isElectiveStart ? '0.08em' : '0.35em'};padding-left:${pgObj.isElectiveStart ? '0.08em' : '0.35em'};text-align:center;">${areaTitle}</div>
                <div style="text-align:right;"><span style="display:inline-block;background:#000;color:#fff;padding:3px 12px;font-size:14px;font-weight:900;">홀수형</span></div>
              </div>
            </div>`;
          } else {
            const areaTitle = pgObj.isElective ? `국어 영역(${esc(data.elective)})` : '국어 영역';
            const badgeHtml = `<span style="display:inline-block;border:1.2px solid #000;padding:1px 9px;font-size:12.5px;font-weight:800;">홀수형</span>`;
            const numHtml = `<span style="font-size:19px;font-weight:900;">${displayCornerNo}</span>`;
            headerHtml = `<div style="margin-bottom:4px;font-family:${sansFont};">
              <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-bottom:5px;border-bottom:1.2px solid #000;">
                <div>${isEven ? numHtml : badgeHtml}</div>
                <div style="font-size:18px;font-weight:900;letter-spacing:${pgObj.isElective ? '0.08em' : '0.25em'};text-align:center;">${areaTitle}</div>
                <div style="text-align:right;">${isEven ? badgeHtml : numHtml}</div>
              </div>
            </div>`;
          }

          // 같은 문단에서 잘린 조각이 한 단 안에 이어지면 다시 한 문단으로 합쳐 그림 (중간 줄바꿈으로 문단이 쪼개져 보이지 않게)
          const mergeParagraphChunks = (list) => {
            const out = [];
            for (let i = 0; i < list.length; i++) {
              const u = list[i];
              if (!u.pid) { out.push(u); continue; }
              const group = [u];
              while (i + 1 < list.length && list[i + 1].pid === u.pid) { group.push(list[i + 1]); i++; }
              const first = group[0];
              const last = group[group.length - 1];
              // 단 끝에서 문단이 다음 단으로 이어지면 마지막 줄도 양쪽 정렬해 줄이 끊긴 것처럼 보이지 않게
              const breaksAtColEnd = i === list.length - 1 && !last.chunkLast;
              const pStyle = `text-indent:${first.cont ? '0' : '1em'};margin:0;padding:0;text-align:justify;${breaksAtColEnd ? 'text-align-last:justify;' : ''}word-break:normal;overflow-wrap:break-word;`;
              const html = first.hdr + `<div style="${first.boxCore}${first.bTop}${last.bBot}">${first.lbl}<p style="${pStyle}">${group.map((g, i) => (i && !g.glue ? ' ' : '') + g.chunkInner).join('')}</p></div>`;
              // 높이는 이어 붙인 실제 높이(_grpH, 단 맨 위면 머리 여백을 뺀 값)로 — 조각 높이 합은 실제보다 커서 남는 높이를 적게 셌음
              const grpH = (group.length > 1 && first._grpH != null) ? first._grpH + (out.length === 0 ? (first.topTrim || 0) : 0) : group.reduce((sum, g) => sum + (g.h || 0), 0);
              out.push(Object.assign({}, first, { html, h: grpH, isPassageEnd: last.isPassageEnd, bTrim: last.bTrim, pid: null, chunkLast: last.chunkLast }));
            }
            return out;
          };
          const justifyColHtml = (colUnits, isTopHdr) => {
            const arr = mergeParagraphChunks(colUnits || []);
            if (!arr.length) return '';
            // 단의 마지막 블록 아래 여백은 그릴 때 0으로 지우므로 높이에서도 뺀다(빼지 않으면 남는 높이를 50~100px 적게 셈)
            const colH = arr.reduce((s, u, ui) => s + Math.max(16, (u.h || 0) - (ui === 0 ? (u.topTrim || 0) : 0)), 0) - (arr[arr.length - 1].bTrim || 0);
            // 문항 간격을 벌려 채울 목표 높이: 실제 단 높이(약 958/996px)보다 넉넉히 낮게 잡아 측정 오차로 넘치지 않게
            const maxH = isTopHdr ? 924 : 962;
            const spare = Math.max(0, maxH - colH);
            const blocks = [];
            let pBuf = [];
            const flushP = () => {
              if (pBuf.length) {
                blocks.push({ isPassage: true, html: pBuf.join('') });
                pBuf = [];
              }
            };
            // 문단 사이에는 여백을 넣지 않음 (기출처럼 들여쓰기로만 문단 구분)
            const pExtra = 0;
            // 문항이 있는 단은 남는 높이를 문항 사이 간격에 조금씩 나눠 단 아래가 갑자기 비지 않게 함 (간격당 최대 +22px)
            // 기출처럼 단 아래 남는 높이를 문항 사이(세트 끝 문항 아래 포함) 간격에 고르게 나눔 — 문항을 쪼개지 않는 대신 큰 빈칸이 한곳에 몰리지 않게
            let gapIdx = arr.map((u, ui) => ((u.isGapTarget && ui < arr.length - 1) ? ui : -1)).filter(i => i >= 0);
            // 지문 + 문항 하나뿐인 단은 문항 사이 간격이 없으므로 지문 끝↔첫 문항 간격에 나눔
            if (!gapIdx.length) gapIdx = arr.map((u, ui) => ((u.isPassageEnd && !u.isVisualUnit && ui < arr.length - 1 && arr[ui + 1].isGapTarget) ? ui : -1)).filter(i => i >= 0);
            const qExtra = (gapIdx.length >= 1 && colH >= maxH * 0.6 && spare > 8)
              ? Math.min(160, Math.floor(spare / gapIdx.length))
              : 0;
            arr.forEach((u, ui) => {
              let h = u.html;
              if (qExtra > 0 && gapIdx.includes(ui)) {
                h = !u.isGapTarget
                  ? h.replace(`margin-bottom:${KICE_PASSAGE_END_GAP}px;`, `margin-bottom:${KICE_PASSAGE_END_GAP + qExtra}px;`)
                  : u.setLastQ
                  ? h.replace(`margin-bottom:${KICE_Q_GAP_SET_END}px;`, `margin-bottom:${KICE_Q_GAP_SET_END + qExtra}px;`)
                  : h.replace(`margin-bottom:${KICE_Q_GAP}px;`, `margin-bottom:${KICE_Q_GAP + qExtra}px;`);
              }
              // 단의 마지막 블록 아래 여백은 쪽 아래로 밀려나 바닥글을 가리므로 제거
              if (ui === arr.length - 1) {
                h = h.replace(`margin-bottom:${KICE_Q_GAP}px;`, 'margin-bottom:0;').replace(`margin-bottom:${KICE_Q_GAP_SET_END}px;`, 'margin-bottom:0;').replace(`margin-bottom:${KICE_PASSAGE_END_GAP}px;`, 'margin-bottom:0;');
              }
              // 앞 단에서 이어지는 지문: 단 맨 위에서 박스 윗변을 닫아 줌
              if (ui === 0 && u.isPassageBody && !u.isPassageStart) {
                h = u.isVisualUnit
                  ? h.replace('border-left:1px solid #111;', 'border-top:1px solid #111;border-left:1px solid #111;')
                  : h.replace(/padding-top:0;/, 'border-top:1px solid #111;padding-top:6px;');
              }
              if (ui === 0) {
                h = h
                  .replace(/margin-top:28px;/, 'margin-top:2px;')
                  .replace(new RegExp('margin:' + KICE_HEADER_TOP_GAP + 'px 0 4px 0;'), 'margin:2px 0 4px 0;');
              }
              if (!u.isGapTarget) {
                if (pExtra > 0 && ui > 0) h = h.replace(/padding-top:0;/, `padding-top:${pExtra}px;`);
                pBuf.push(h);
              } else {
                flushP();
                blocks.push({ isPassage: false, html: h });
              }
            });
            flushP();
            // 지문이 다음 단으로 이어지면 박스 좌우 테두리를 단 맨 아래까지 늘리고 아랫변을 닫음 (중간에 박스가 끊겨 보이지 않게)
            const lastU = arr[arr.length - 1];
            const continuesBelow = Boolean(lastU && lastU.isPassageBody && !lastU.isPassageEnd);
            const fillerHtml = continuesBelow
              ? '<div style="flex:1 1 auto;min-height:0;border-left:1px solid #111;border-right:1px solid #111;border-bottom:1px solid #111;background:#fff;"></div>'
              : '';
            const wrapStyle = 'display:flex;flex-direction:column;justify-content:flex-start;height:100%;';
            return `<div style="${wrapStyle}">${blocks.map(b => `<div>${b.html}</div>`).join('')}${fillerHtml}</div>`;
          };
          const col1Html = justifyColHtml(pgObj.col1, isFirst || pgObj.isElectiveStart);
          const col2Html = justifyColHtml(pgObj.col2, isFirst || pgObj.isElectiveStart);
          const footerHtml = `<div style="margin-top:6px;padding-top:0;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;">
            <span style="font-family:${sansFont};font-size:9px;color:#64748b;">${isFirst ? esc(data.title) : ''}</span>
            <span style="display:inline-flex;align-items:center;justify-content:center;border:1px solid #000;padding:1px 9px;font-family:${sansFont};font-size:10px;font-weight:700;color:#000;">${pageNo} / ${totalPages}</span>
            <span style="text-align:right;font-family:${serifFont};font-size:8px;color:#1e40af;white-space:nowrap;">이 문제지에 관한 저작권은 https://student-manager-0rsy.onrender.com 에 있습니다.</span>
          </div>`;

          return `<div class="kice-page">
            ${headerHtml}
            <div class="kice-cols">
              <div class="kice-col-left">${col1Html}</div>
              <div class="kice-col-right">${col2Html}</div>
            </div>
            ${footerHtml}
          </div>`;
        }).join('');

        return `<div style="color:#111;">${pagesHtml}</div>`;
      }

      const korGenBtn = document.getElementById('korGenSubmitBtn');
      if (korGenBtn) {
        korGenBtn.addEventListener('click', async () => {
          if (typeof currentUserId === 'undefined' || String(currentUserId || '').trim() !== 'jace48') {
            showToast('AI 모의고사 제작은 jace48 전용 기능입니다.', 'error');
            return;
          }
          const title = (document.getElementById('korGenTitleInput').value || '').trim() || 'AI 자체제작 모의고사 1회';
          const elective = document.getElementById('korGenElectiveSelect').value || '화법과 작문';
          const userPrompt = (document.getElementById('korGenPromptInput').value || '').trim();
          const stEl = document.getElementById('korGenStatusText');
          const resWrap = document.getElementById('korGenResultWrap');
          const paperEl = document.getElementById('korMockPaperPreview');
          const ansEl = document.getElementById('korMockAnswerPreview');

          if (typeof USE_LOCAL_NODE_SERVER === 'undefined' || !USE_LOCAL_NODE_SERVER) {
            showToast('모의고사 생성은 서버 배포 환경에서 동작합니다.', 'warning');
            return;
          }
          if (window._korGenInFlight) {
            showToast('모의고사 생성이 이미 진행 중입니다. 완료될 때까지 기다려 주세요.', 'warning');
            return;
          }
          window._korGenInFlight = true;
          window._korLastPartErr = '';
          let _korWakeLock = null;
          try { if (navigator.wakeLock && navigator.wakeLock.request) _korWakeLock = await navigator.wakeLock.request('screen'); } catch (we) {}
          const mySeq = window._korMockSessionSeq || 0;
          // 같은 회차 5개 파트가 서버에서 하나의 소재 설계표를 공유하도록 회차 고유 시드를 보냄
          const examSeed = 'ex' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
          // 전체 제작 시간 상한: 출제(재시도·복구 포함)는 9분 안에 끝냄 → 마무리·조판까지 10분 이내
          const genStartedAt = Date.now();
          const GEN_DEADLINE_MS = 9 * 60 * 1000;
          const genDeadlineAt = genStartedAt + GEN_DEADLINE_MS;
          const timeLeft = () => genDeadlineAt - Date.now();
          // 무료 한도로 일부 파트가 늦어지면 45문항이 다 나올 때까지 최대 40분까지 이어서 만듦 (보통은 10분 안에 끝남)
          const genHardCapAt = genStartedAt + 40 * 60 * 1000;
          window._korMissingPartsMsg = '';
          korGenBtn.disabled = true;
          const pWrap = document.getElementById('korMockProgressWrap');
          const pBar = document.getElementById('korMockProgressBar');
          const pPct = document.getElementById('korMockProgressPct');
          const pLbl = document.getElementById('korMockProgressLabel');
          let curDispPct = 1;
          let curMsg = '17~27학년도 기출 기반 45문항 출제 시작...';
          // 진행 문구는 '1~9번 출제 중'처럼 짧게만 — 모델 이름·한도 같은 기술 용어는 보여 주지 않음
          const simplifyGenMsg = (m) => {
            m = String(m || '');
            if (/출제 완료|출제 끝|문항만 완성|^\d+\/45문항 작성됨$/.test(m)) return m;
            if (/^\d{1,2}~\d{1,2}번 (출제 중|완성|검토 중|다시 출제 중|다시 시도 예정)$/.test(m) || m === '잠시 기다렸다 이어서 출제하는 중') return m;
            const range = (m.match(/(\d{1,2})\s*~\s*(\d{1,2})번/) || []).slice(1, 3).join('~');
            const miss = (m.match(/빠진 (\d+)문항/) || [])[1];
            if (/조판|PDF|마무리|최종|정리 중/.test(m)) return '시험지로 조판하는 중';
            if (/검토|다시 풀/.test(m)) return range ? `${range}번 검토 중` : '문항 검토 중';
            if (miss) return `빠진 ${miss}문항 다시 출제 중`;
            if (/보충|복구|다시 출제|재출제/.test(m)) return range ? `${range}번 다시 출제 중` : '빠진 문항 다시 출제 중';
            if (/완료|완성/.test(m) && range) return `${range}번 완성`;
            if (/대기|한도|기다리|회복/.test(m)) return '잠시 기다렸다 이어서 출제하는 중';
            return range ? `${range}번 출제 중` : '출제 중';
          };
          const gpRows = {};
          document.querySelectorAll('#gpParts li').forEach(li => { gpRows[li.dataset.pk] = li; li.dataset.state = 'wait'; li.querySelector('em').textContent = '대기'; });
          const gpElec = document.getElementById('gpElecName');
          if (gpElec) gpElec.textContent = elective || '선택과목';
          const gpLive = document.getElementById('gpLive');
          const gpLiveText = document.getElementById('gpLiveText');
          if (gpLive) gpLive.classList.remove('is-done', 'is-warn');
          if (gpLiveText) gpLiveText.textContent = '출제 중';
          const gpCountEl = document.getElementById('gpQCount');
          if (gpCountEl) gpCountEl.textContent = '0';
          const gpSetPart = (pk, state, text) => {
            const li = gpRows[pk];
            if (!li) return;
            li.dataset.state = state;
            li.querySelector('em').textContent = text;
          };
          window._gpFinish = (qCount) => {
            if (!gpLive || !gpLiveText) return;
            if (qCount >= 45) { gpLive.classList.add('is-done'); gpLiveText.textContent = '완성'; }
            else { gpLive.classList.add('is-warn'); gpLiveText.textContent = qCount > 0 ? '일부 미완성' : '만들지 못함'; }
          };
          const renderGenProgress = () => {
            if (pWrap) pWrap.classList.remove('hidden');
            if (pBar) pBar.style.width = curDispPct + '%';
            if (pPct) pPct.textContent = curDispPct + '%';
            const sm = simplifyGenMsg(curMsg);
            if (pLbl && sm) pLbl.textContent = sm;
            if (stEl) stEl.textContent = '시간이 조금 걸려요. 이 화면을 켜 둔 채 커피 한 잔 하시거나 다른 업무 보고 오세요.';
          };
          const setGenProgress = (pct, msg) => {
            const p = Math.min(100, Math.max(1, Number(pct || 1)));
            if (p > curDispPct) curDispPct = p;
            if (msg) curMsg = msg;
            renderGenProgress();
          };
          const progTicker = null;
          setGenProgress(1, '17~27학년도 기출 기반 45문항 출제 시작...');
          try {
            const uidStr = typeof currentUserId !== 'undefined' ? currentUserId : '';
            let apiOff = false; // 서버가 '오늘 AI 사용량 절반 넘음'이라고 하면 true — 그 뒤로는 API 출제 요청을 보내지 않음
            const runSinglePartWithRetry =async (partKey, label, partDeadlineAt = genDeadlineAt, subRange = null) => {
              const timeLeft = () => partDeadlineAt - Date.now();
              for (let attempt = 1; attempt <= 3; attempt++) {
                if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
                // 남은 시간이 1분도 안 되면 새로 시작하지 않음 (끝나기 전에 시간 초과될 시도로 10분을 넘기지 않게)
                if (timeLeft() < 60000) throw new Error(`${label} 시간 안에 완성하지 못함`);
                try {
                  const sRes = await fetch('/api/korean-mock-generate/start', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ title, elective, userPrompt, userId: uidStr, partKey, examSeed, fastFallback: attempt >= 3, deadlineAt: partDeadlineAt, subRange })
                  });
                  const sData = await sRes.json().catch(() => ({}));
                  if (typeof sData.geminiCalls === 'number') window._korGc0 = Math.min(window._korGc0, sData.geminiCalls);
                  if (sData.code === 'API_HALF') { apiOff = true; throw new Error(sData.error); } // 오늘 사용량 절반 넘음 → 더 요청하지 않음
                  if (!sRes.ok || !sData.ok || !sData.jobId) {
                    if (attempt < 3) { await new Promise(r => setTimeout(r, 1000)); continue; }
                    throw new Error(sData.error || `${label} 시작 실패`);
                  }
                  const jId = sData.jobId;
                  const partStartedAt = Date.now();
                  let lastActivityAt = Date.now();
                  let lastSeenPct = -1;
                  let lastSeenMsg = '';
                  let failCnt = 0;
                  let lastUpdatedAt = 0;
                  while (true) {
                    // 롱폴링: 서버가 진행 상황이 바뀔 때까지(최대 20초) 응답을 붙잡으므로 요청 간격은 3초면 충분 (Render 대역폭 절약)
                    await new Promise(r => setTimeout(r, 3000));
                    if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
                    // Claude 출제위원은 한 파트에 3~6분 걸릴 수 있어 총 대기 시간을 넉넉히 (무응답 110초 감시는 유지)
                    if (timeLeft() <= 0) throw new Error(`${label} 시간 초과`);
                    if (Date.now() - lastActivityAt > 110000 || Date.now() - partStartedAt > 570000) {
                      if (attempt < 3) break;
                      throw new Error(`${label} 응답 시간 초과`);
                    }
                    let pRes = null, pData = {};
                    try {
                      pRes = await fetch(`/api/korean-mock-generate/status/${encodeURIComponent(jId)}?wait=1&since=${lastUpdatedAt}`);
                      pData = await pRes.json().catch(() => ({}));
                    } catch (ne) {
                      failCnt++;
                      if (failCnt <= 6) continue;
                      break;
                    }
                    if (typeof pData.geminiCalls === 'number') window._korGc1 = Math.max(window._korGc1, pData.geminiCalls);
                    if (pData.status === 'done' && pData.data && Array.isArray(pData.data.passages)) {
                      return pData.data.passages;
                    }
                    if (pData.status === 'error') {
                      if (attempt < 3) { const is429 = /429|한도/.test(String(pData.error || '')); await new Promise(r => setTimeout(r, is429 ? 20000 : 2500)); break; }
                      throw new Error(pData.error || `${label} 생성 오류`);
                    }
                    if (!pRes.ok) {
                      if (pRes.status === 404) {
                        // Render restarted mid-part: wait briefly and retry ONLY this single part!
                        await new Promise(r => setTimeout(r, 2500));
                        break;
                      }
                      failCnt++;
                      if (failCnt <= 6) continue;
                      break;
                    }
                    failCnt = 0;
                    if (pData.updatedAt) lastUpdatedAt = Number(pData.updatedAt) || lastUpdatedAt;
                    if ((pData.pct && Number(pData.pct) !== lastSeenPct) || (pData.msg && pData.msg !== lastSeenMsg)) {
                      lastActivityAt = Date.now();
                      lastSeenPct = Number(pData.pct || 0);
                      lastSeenMsg = pData.msg || '';
                    }
                    if (typeof window._korUpdateRealPartPct === 'function' && pData.pct) {
                      window._korUpdateRealPartPct(partKey === 'all' && subRange ? `all:${subRange[0]}` : partKey, pData.pct, pData.msg || `${label} 처리 중...`);
                    }
                  }
                } catch (err) {
                  if (err && err.message === 'CANCELLED') throw err;
                  if (apiOff || attempt >= 3) {
                    const msg = (err && err.message === 'Failed to fetch')
                      ? '서버/네트워크 연결이 일시적으로 끊겼습니다. 잠시 후 다시 시도해 주세요.'
                      : (err && err.message ? err.message : `${label} 생성 중 오류`);
                    throw new Error(msg);
                  }
                  await new Promise(r => setTimeout(r, 3000));
                }
              }
              throw new Error(`${label} 출제 중 서버 응답이 지연되었습니다.`);
            };

            let d = {};
            const completedMap = {};
            let donePartCount = 0;
            const partQueue = [
              ['p1', '독서 1~9번'],
              ['p2', '독서 10~17번'],
              ['p3_lit1', '문학 18~26번'],
              ['p4_lit2', '문학 27~34번'],
              ['p5_elec', `${elective} 35~45번`]
            ];
            const totalParts = partQueue.length;
            const realPartPct = {};
            const chunkDone = {}; // 덩어리별로 스트림에서 다 쓴 문항 수(아직 끝나지 않은 덩어리만 셈)
            const chunkFinished = {};
            window._korGc0 = Infinity; window._korGc1 = 0; window._korGcHide = false; // 이번 1회분 Gemini 호출 수(시작 전·끝난 뒤 서버 누적값)
            // 진행률 = 실제로 만들어진 문항 수 / 45 (사용자 지적: 17문항인데 88% — 예전엔 파트 평균·복구 단계 고정값 88%로 올라갔음)
            const doneCount = () => {
              const got = new Set();
              Object.values(completedMap).forEach(list => (Array.isArray(list) ? list : []).forEach(p => ((p && p.questions) || []).forEach(q => { const n = Number(q && q.no); if (n >= 1 && n <= 45) got.add(n); })));
              let n = got.size;
              Object.entries(chunkDone).forEach(([A, v]) => { if (!chunkFinished[A]) n += v; });
              return Math.min(45, n);
            };
            const gpUpdateCount = () => { if (gpCountEl) gpCountEl.textContent = String(doneCount()); };
            const updateRealProgress = (msgText) => {
              gpUpdateCount();
              setGenProgress(Math.max(1, Math.round((doneCount() / 45) * 90)), msgText); // 45문항이 다 나와야 90%, 나머지 10%는 조판·검토
            };
            window._korUpdateRealPartPct = (pk, pct, msgText) => {
              if (String(pk).startsWith('all:')) {
                // 덩어리 출제(1~17/18~34/35~45): 막대는 실제로 다 쓴 문항 수(서버 "12/17문항 작성됨")로만 움직임
                const A = Number(String(pk).slice(4));
                if (chunkFinished[A]) return; // 은행으로 먼저 채우고 넘어간 덩어리의 늦은 진행 소식은 무시
                const isCheck = /검토|다시 풀/.test(String(msgText || ''));
                ({ 1: ['p1', 'p2'], 18: ['p3_lit1', 'p4_lit2'], 35: ['p5_elec'] }[A] || []).forEach(k => {
                  realPartPct[k] = Math.max(Number(realPartPct[k] || 0), Math.min(99, Number(pct || 0)));
                  gpSetPart(k, 'work', isCheck ? '검토 중' : '출제 중');
                });
                const m = String(msgText || '').match(/(\d+)\/\d+문항 작성됨/);
                if (m) chunkDone[A] = Number(m[1]);
                if (isCheck) chunkDone[A] = { 1: 17, 18: 17, 35: 11 }[A] || chunkDone[A];
                updateRealProgress(`${doneCount()}/45문항 작성됨`);
                return;
              }
              realPartPct[pk] = Math.max(Number(realPartPct[pk] || 0), Math.min(100, Number(pct || 0)));
              const m = String(msgText || '');
              const p = Number(pct || 0);
              const rg = { p1: '1~9', p2: '10~17', p3_lit1: '18~26', p4_lit2: '27~34', p5_elec: '35~45' }[pk] || '';
              let say = `${rg}번 출제 중`;
              if (p >= 100) { gpSetPart(pk, 'done', '완성'); say = `${rg}번 완성`; }
              else if (/지연|실패|오류/.test(m) && p === 0) { gpSetPart(pk, 'retry', '다시 시도 예정'); say = `${rg}번 다시 시도 예정`; }
              else if (/검토|다시 풀/.test(m)) { gpSetPart(pk, 'work', '검토 중'); say = `${rg}번 검토 중`; }
              else if (/보충|복구|다시 출제|재출제|나눠/.test(m)) { gpSetPart(pk, 'retry', '다시 출제 중'); say = `${rg}번 다시 출제 중`; }
              else if (/대기|한도|기다리|회복/.test(m)) { gpSetPart(pk, 'work', '잠시 대기'); say = '잠시 기다렸다 이어서 출제하는 중'; }
              else gpSetPart(pk, 'work', '출제 중');
              gpUpdateCount();
              updateRealProgress(say);
            };
            setGenProgress(1, '출제 중');
            // 첫 출제: 파트마다 지문 세트 2개로 나눠 10개 세트를 한꺼번에 출제 → 요청 하나가 쓰는 분량이 절반이라 전체 시간이 크게 줆
            // (AI는 글자를 일정한 속도로 써 내려가므로 '가장 긴 요청'이 제작 시간을 정함. 소재 설계표는 examSeed로 10개 세트가 공유)
            const FIRST_PASS_SETS = { p1: [[1, 3], [4, 9]], p2: [[10, 13], [14, 17]], p3_lit1: [[18, 21], [22, 26]], p4_lit2: [[27, 30], [31, 34]], p5_elec: [[35, 39], [40, 45]] };
            const runPartBySets = async ([pk, lbl], partIdx) => {
              window._korUpdateRealPartPct(pk, 10, `${lbl} 출제 요청 중...`);
              const sets = FIRST_PASS_SETS[pk];
              const lists = await Promise.all(sets.map(async ([a, b], setIdx) => {
                await new Promise(r => setTimeout(r, (partIdx * 2 + setIdx) * 250)); // 한꺼번에 몰리지 않게 0.25초씩 띄워 시작
                try {
                  const res = await runSinglePartWithRetry(pk, `${lbl.replace(/\d+~\d+번/, '')}${a}~${b}번`.trim(), genDeadlineAt, [a, b]);
                  return (Array.isArray(res) ? res : []).map(p => Object.assign({}, p, { questions: ((p && p.questions) || []).filter(q => { const n = Number(q && q.no); return n >= a && n <= b; }) })).filter(p => p.questions.length);
                } catch (setErr) {
                  if (setErr && setErr.message === 'CANCELLED') throw setErr;
                  window._korLastPartErr = (setErr && setErr.message) || window._korLastPartErr || '';
                  return []; // 이 세트만 비면 아래 복구 라운드가 그 번호만 다시 출제
                }
              }));
              completedMap[pk] = [].concat(...lists);
              const lo = sets[0][0], hi = sets[sets.length - 1][1];
              const got = new Set();
              completedMap[pk].forEach(p => (p.questions || []).forEach(q => { const n = Number(q && q.no); if (n >= lo && n <= hi) got.add(n); }));
              const stillMiss = (hi - lo + 1) - got.size;
              if (completedMap[pk].length > 0) {
                donePartCount++;
                window._korUpdateRealPartPct(pk, stillMiss ? 60 : 100, stillMiss ? `${lbl} 일부 보충 예정` : `${lbl} 완료 (${donePartCount}/${totalParts} 파트)`);
              } else {
                window._korUpdateRealPartPct(pk, 0, `${lbl} 응답 지연 · 다음 파트 진행 중...`);
              }
            };
            // 첫 출제는 시험지 1회분을 요청 1번에(무료 하루 한도는 요청 횟수로 셈 → 세트 10개 요청보다 한도를 1/10만 씀).
            // 빠지거나 끊긴 세트는 아래 복구 라운드가 세트 단위로 다시 요청. (runPartBySets는 쓰지 않지만 되돌릴 때를 위해 남겨 둠)
            // 사용자 선택: 1개로는 3~5분이라 너무 느려 독서 1~17 / 문학 18~34 / 선택 35~45 세 덩어리를 동시에(약 1/3 시간, 호출 약 6번)
            const PART_OF = (n) => (n <= 9 ? 'p1' : n <= 17 ? 'p2' : n <= 26 ? 'p3_lit1' : n <= 34 ? 'p4_lit2' : 'p5_elec');
            // 사용자 요청(2026-12-04): API로 먼저 출제하고, 제대로 안 만들어진 세트(예: 4~9번)만 문제 은행(mock_bank.json)에서 그 세트를 불러와 끼움.
            // 한 번 쓴 세트는 서버가 다시 안 줌. 오늘 API 사용량이 하루 한도 절반을 넘었으면 API 없이 은행으로만.
            // 문학 18~34번은 서버가 미리 만든 재고가 있으면 먼저 꺼냄(API로 만든 것). 요청 사항을 적었으면 은행·재고 없이 전부 새로 출제.
            const ALL_SETS = [[1, 3], [4, 9], [10, 13], [14, 17], [18, 21], [22, 26], [27, 30], [31, 34], [35, 39], [40, 45]];
            const putPassages = (list) => (Array.isArray(list) ? list : []).forEach(p => { const n = Number(((p && p.questions) || [])[0] && p.questions[0].no) || 0; if (n >= 1 && n <= 45) (completedMap[PART_OF(n)] = completedMap[PART_OF(n)] || []).push(p); });
            const gotNos = () => new Set(Object.values(completedMap).flat().flatMap(p => ((p && p.questions) || []).map(q => Number(q && q.no))));
            const setMissing = ([a, b]) => { const g = gotNos(); for (let n = a; n <= b; n++) if (!g.has(n)) return true; return false; };
            const takeBank = async (sets, force) => {
              if (userPrompt && !apiOff && !force && sets.length) return; // 요청 사항이 있으면 새로 출제 — 단, API를 못 쓰면 요청 사항이 있어도 은행으로(사용자 요청: 멈추지 말 것)
              try {
                const br = await fetch('/api/korean-mock-generate/bank/take', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ elective, userId: uidStr, sets }) });
                const bj = await br.json().catch(() => null);
                ((bj && bj.sets) || []).forEach(s => {
                  const [a, b] = s.range; // 그 세트 번호의 불완전한 AI 지문은 빼고 은행 세트로 통째로 바꿔 끼움
                  Object.keys(completedMap).forEach(k => { completedMap[k] = (completedMap[k] || []).filter(p => !((p && p.questions) || []).some(q => { const n = Number(q && q.no); return n >= a && n <= b; })); });
                  putPassages(s.passages);
                });
                if (bj && bj.apiOk === false) apiOff = true;
              } catch (be) {}
            };
            const markFullParts = () => {
              const g0 = gotNos();
              partQueue.forEach(([pk]) => { const [s0, e0] = { p1: [1, 9], p2: [10, 17], p3_lit1: [18, 26], p4_lit2: [27, 34], p5_elec: [35, 45] }[pk]; let full = true; for (let n = s0; n <= e0; n++) if (!g0.has(n)) full = false; if (full) gpSetPart(pk, 'done', '완성'); });
            };
            await takeBank([]); // 세트는 안 꺼내고 오늘 API를 써도 되는지만 확인
            if (!userPrompt || apiOff) {
              try {
                const sr = await fetch('/api/korean-mock-generate/stock/take', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ elective, userId: uidStr }) });
                const sj = await sr.json().catch(() => null);
                if (sr.ok && sj && sj.ok) putPassages(sj.passages);
              } catch (se) {}
              if (apiOff) await takeBank(ALL_SETS.filter(setMissing));
              markFullParts();
              updateRealProgress(`${doneCount()}/45문항 준비됨`);
            }
            // 덩어리 전체가 비었을 때만 덩어리째 출제, 일부만 빈 덩어리는 아래 복구 라운드가 빠진 세트만 요청
            const firstChunks = apiOff ? [] : [[1, 17], [18, 34], [35, 45]].filter(([a, b]) => ALL_SETS.filter(([x, y]) => x >= a && y <= b).every(setMissing));
            const pendingChunks = new Set(firstChunks.map(([a]) => a));
            const CHUNK_WANT = { 1: 17, 18: 17, 35: 11 };
            const firstRuns = Promise.all(firstChunks.map(async ([a, b], i) => {
              await new Promise(r => setTimeout(r, i * 300));
              try {
                const got = await runSinglePartWithRetry('all', `${a}~${b}번`, genDeadlineAt, [a, b]);
                const have = gotNos(); // 늦게 온 덩어리: 은행 세트로 이미 채운 번호는 다시 넣지 않음
                (Array.isArray(got) ? got : []).forEach(p => {
                  const n = Number(((p && p.questions) || [])[0] && p.questions[0].no) || 0;
                  if (n >= a && n <= b && !have.has(n)) (completedMap[PART_OF(n)] = completedMap[PART_OF(n)] || []).push(p);
                });
              } catch (wErr) {
                if (wErr && wErr.message === 'CANCELLED') throw wErr;
                window._korLastPartErr = (wErr && wErr.message) || '';
                await takeBank(ALL_SETS.filter(([x, y]) => x >= a && y <= b).filter(setMissing), true); // API가 막히면 기다리지 않고 바로 은행 세트로(사용자 요청: API 탓에 멈추지 말 것)
              } finally {
                chunkFinished[a] = true; // 이제 이 덩어리 문항은 completedMap으로 셈(스트림 개수는 버림)
                pendingChunks.delete(a);
                markFullParts(); // 끝난 덩어리는 다른 덩어리를 기다리지 않고 바로 '완성' 표시(사용자 지적: 42문항인데 완료가 안 뜸)
                gpUpdateCount();
              }
            }));
            // 사용자 요청: 더 빠르게 — 가장 느린 덩어리를 끝까지 기다리지 않음. 2분 30초가 지나면(거의 다 쓴 덩어리는 최대 4분까지 기다림)
            // 아직 안 끝난 덩어리의 세트는 문제 은행에서 바로 끼우고 넘어감. 은행에 없는 세트가 있으면 그 덩어리는 끝까지 기다림.
            firstRuns.catch(() => {}); // 기다리지 않고 넘어간 경우의 처리 안 된 오류 방지(취소는 아래 단계의 mySeq 검사가 처리)
            const fpStart = Date.now();
            const fpSleep = (ms) => new Promise(r => setTimeout(r, ms));
            await Promise.race([firstRuns, fpSleep(150000)]);
            while (pendingChunks.size && Date.now() - fpStart < 240000 && [...pendingChunks].some(a => (chunkDone[a] || 0) >= 0.7 * CHUNK_WANT[a])) await Promise.race([firstRuns, fpSleep(2000)]);
            if (pendingChunks.size && (!userPrompt || apiOff)) {
              await takeBank(ALL_SETS.filter(setMissing));
              markFullParts();
              { pendingChunks.forEach(a => { chunkFinished[a] = true; }); window._korGcHide = true; updateRealProgress(`${doneCount()}/45문항 준비됨`); } // 끝까지 안 기다린 덩어리의 호출 수는 알 수 없어 '○번 사용' 표시를 숨김
            } else await firstRuns;
            // 첫 출제에서 제대로 안 나온 세트만 문제 은행에서 불러옴 → 남은 빈 세트만 아래 복구 라운드가 API로 다시 출제
            if (ALL_SETS.some(setMissing)) await takeBank(ALL_SETS.filter(setMissing));
            partQueue.forEach(([pk, lbl]) => {
              const has = Array.isArray(completedMap[pk]) && completedMap[pk].length > 0;
              if (has) donePartCount++;
              const want = { p1: 9, p2: 8, p3_lit1: 9, p4_lit2: 8, p5_elec: 11 }[pk];
              const miss = has ? want - new Set(completedMap[pk].flatMap(p => (p.questions || []).map(q => Number(q && q.no)))).size : 1;
              window._korUpdateRealPartPct(pk, has ? (miss ? 60 : 100) : 0, has ? (miss ? `${lbl} 일부 보충 예정` : `${lbl} 완료`) : `${lbl} 응답 지연 · 다시 출제 예정`);
            });

            // 실패한 파트는 무료 API 분당 한도가 풀리도록 기다렸다가 다시 출제 (최대 3라운드, 라운드마다 대기 시간 증가)
            // 문제 모음집 대체가 없으므로, 여기서도 실패하면 어떤 파트가 왜 비었는지 분명히 알린다
            // 파트별 번호 범위 — 빠진 번호를 세어, 파트가 비었거나 일부 문항만 온 경우 모두 다시 출제한다
            // (예전엔 파트가 통째로 비었을 때만 다시 출제해, 9문항 중 6문항만 온 파트가 그대로 시험지에 실렸음)
            const PART_RANGE = { p1: [1, 9], p2: [10, 17], p3_lit1: [18, 26], p4_lit2: [27, 34], p5_elec: [35, 45] };
            const missingNosOf = (pk, list) => {
              const [s0, e0] = PART_RANGE[pk];
              const seen = new Set();
              (Array.isArray(list) ? list : []).forEach(p => (p && Array.isArray(p.questions) ? p.questions : []).forEach(q => {
                const n = Number(q && q.no);
                if (n >= s0 && n <= e0) seen.add(n);
              }));
              const miss = [];
              for (let n = s0; n <= e0; n++) if (!seen.has(n)) miss.push(n);
              return miss;
            };
            // 빠진 문항 복구: 45문항이 다 나올 때까지 최대 40분까지 이어 감
            // - 파트 전체가 아니라 빠진 번호가 든 지문 세트만(예: 4~9번) 짧게 다시 요청 → 응답이 짧아 무료 모델이 훨씬 잘 끝냄
            // - 새 세트가 그 번호 범위를 더 많이 채우면 기존 세트와 바꿔 끼움(이미 온전한 세트는 그대로)
            // - 대기는 점점 길게(무료 분당 한도는 1분이면 풀림), 세트 요청은 12초 간격으로 하나씩 시작
            const RECOVERY_SETS = { p1: [[1, 3], [4, 9]], p2: [[10, 13], [14, 17]], p3_lit1: [[18, 21], [22, 26]], p4_lit2: [[27, 30], [31, 34]], p5_elec: [[35, 39], [40, 45]] };
            const coverIn = (list, a, b) => { const set = new Set(); (Array.isArray(list) ? list : []).forEach(p => ((p && p.questions) || []).forEach(q => { const n = Number(q && q.no); if (n >= a && n <= b) set.add(n); })); return set; };
            const mergeSet = (oldList, newList, a, b) => {
              const fresh = (Array.isArray(newList) ? newList : []).map(p => Object.assign({}, p, { questions: ((p && p.questions) || []).filter(q => { const n = Number(q && q.no); return n >= a && n <= b; }) })).filter(p => p.questions.length);
              if (coverIn(fresh, a, b).size <= coverIn(oldList, a, b).size) return oldList;
              const kept = (Array.isArray(oldList) ? oldList : []).filter(p => !((p && p.questions) || []).some(q => { const n = Number(q && q.no); return n >= a && n <= b; }));
              return kept.concat(fresh);
            };
            const RECOVERY_WAITS = [10, 20, 30, 45, 60];
            let noGain = 0;
            for (let round = 0; ; round++) {
              if (apiOff || noGain >= 2) break; // API가 두 번 연속 하나도 못 채우면 있는 문항으로 시험지를 만듦 // 오늘 AI 사용량 절반을 넘음 → API로 더 만들지 않음
              const tasks = [];
              partQueue.forEach(([pk, lbl]) => {
                const miss = missingNosOf(pk, completedMap[pk]);
                (RECOVERY_SETS[pk] || []).forEach(([a, b]) => { if (miss.some(n => n >= a && n <= b)) tasks.push([pk, lbl, a, b]); });
              });
              if (!tasks.length) break;
              const wait = RECOVERY_WAITS[Math.min(round, RECOVERY_WAITS.length - 1)];
              if (genHardCapAt - Date.now() < wait * 1000 + 90000) break;
              const missCnt = partQueue.reduce((a2, [pk]) => a2 + missingNosOf(pk, completedMap[pk]).length, 0);
              for (let left = wait; left > 0; left--) {
                if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
                updateRealProgress(`빠진 ${missCnt}문항 다시 출제 중`);
                await new Promise(r => setTimeout(r, 1000));
              }
              if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
              const roundDeadline = Math.min(Date.now() + 8 * 60 * 1000, genHardCapAt);
              const missBefore = missCnt;
              await Promise.all(tasks.map(async ([pk, lbl, a, b], i) => {
                if (i) await new Promise(r => setTimeout(r, i * 12000));
                if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
                try {
                  const recRes = await runSinglePartWithRetry(pk, `${lbl.replace(/\d+~\d+번/, '')}${a}~${b}번`.trim(), roundDeadline, [a, b]);
                  const before = missingNosOf(pk, completedMap[pk]).length;
                  const merged = mergeSet(completedMap[pk], recRes, a, b);
                  if (missingNosOf(pk, merged).length < before) {
                    const wasEmpty = !Array.isArray(completedMap[pk]) || completedMap[pk].length === 0;
                    completedMap[pk] = merged;
                    if (wasEmpty) donePartCount++;
                    const stillMiss = missingNosOf(pk, merged).length;
                    window._korUpdateRealPartPct(pk, stillMiss ? 60 : 100, stillMiss ? `${a}~${b}번 보충 완료` : `${lbl} 완료`);
                  }
                } catch (recErr) {
                  if (recErr && recErr.message === 'CANCELLED') throw recErr;
                  window._korLastPartErr = (recErr && recErr.message) || window._korLastPartErr || '';
                }
              }));
              const missAfter = partQueue.reduce((a2, [pk]) => a2 + missingNosOf(pk, completedMap[pk]).length, 0);
              noGain = missAfter < missBefore ? 0 : noGain + 1;
            }
            if (ALL_SETS.some(setMissing)) await takeBank(ALL_SETS.filter(setMissing), true); // 마지막 안전망: API로 못 채운 세트는 요청 사항이 있어도 은행으로(멈추지 말 것)
            const finalMissing = partQueue.map(([pk, lbl]) => ({ pk, lbl, miss: missingNosOf(pk, completedMap[pk]) })).filter(x => x.miss.length > 0);
            finalMissing.forEach(x => gpSetPart(x.pk, 'miss', `${x.miss.length}문항 빠짐`));
            if (finalMissing.length > 0) {
              const quotaLike = /429|한도|quota|RESOURCE_EXHAUSTED/i.test(String(window._korLastPartErr || ''));
              const totalMiss = finalMissing.reduce((a2, x) => a2 + x.miss.length, 0);
              window._korMissingPartsMsg = `45문항 중 ${totalMiss}문항이 빠졌습니다 (${finalMissing.map(x => `${x.lbl}: ${x.miss.join('·')}번`).join(' / ')}). ` + (apiOff
                ? '오늘 AI 사용량이 하루 한도의 절반을 넘어(남은 양은 모의고사 질문용) 문제 은행에 없는 세트는 만들지 않았습니다. 한국 시간 오후 5시 무렵(여름철 오후 4시) 초기화된 뒤 다시 만들면 됩니다.'
                : quotaLike
                ? '무료 AI 사용 한도에 걸린 것으로 보입니다. 분당 한도라면 몇 분 뒤, 하루 한도라면 한국 시간 오후 5시 무렵(여름철 오후 4시) 초기화된 뒤 다시 만들면 됩니다.'
                : (window._korLastPartErr ? `원인: ${String(window._korLastPartErr).slice(0, 160)}` : 'AI가 일부 문항을 빠뜨린 채 응답했습니다. 다시 만들어 주세요.'));
            } else {
              window._korMissingPartsMsg = '';
            }

            const allRaw = [
              ...(completedMap.p1 || []),
              ...(completedMap.p2 || []),
              ...(completedMap.p3_lit1 || []),
              ...(completedMap.p4_lit2 || []),
              ...(completedMap.p5_elec || [])
            ];
            if (allRaw.length === 0) {
              throw new Error(window._korLastPartErr || 'AI 호출 한도 초과(429)로 생성에 실패했습니다. 1분 후 다시 시도해 주세요.');
            }
            setGenProgress(95, '최종 45문항 조판 및 표지 검증 중...');
            for (let fa = 1; fa <= 3; fa++) {
              try {
                const finRes = await fetch('/api/korean-mock-generate/finalize', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title, elective, userId: uidStr, rawPassages: allRaw })
                });
                const fj = await finRes.json().catch(() => null);
                if (finRes.ok && fj && fj.ok && Array.isArray(fj.passages)) {
                  d = fj;
                  break;
                }
              } catch (fe) {}
              if (fa < 3) await new Promise(r => setTimeout(r, 1500));
            }
            if (!d || !d.ok || !Array.isArray(d.passages)) {
              if (allRaw.length > 0) {
                d = { ok: true, title, elective, passages: allRaw };
              } else {
                d = { ok: false, error: (d && d.error) || window._korLastPartErr || '모의고사 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.' };
              }
            }
            // Claude 검토 단계: 정답 직접 풀이 · 지문 사실성 · 문학 원문 진위 · 난이도 (서버에 ANTHROPIC_API_KEY가 있을 때만)
            if (d && d.ok && d.claudeReviewAvailable && Array.isArray(d.passages) && d.passages.length > 0) {
              try {
                setGenProgress(96, 'Claude 검토 시작: 정답·지문·원문·난이도 확인...');
                const rvStart = await fetch('/api/korean-mock-generate/claude-review', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title: d.title, elective: d.elective, passages: d.passages })
                });
                const rvStartJson = await rvStart.json().catch(() => ({}));
                if (!rvStart.ok || !rvStartJson.ok || !rvStartJson.jobId) throw new Error(rvStartJson.error || 'Claude 검토 시작 실패');
                const rvStartedAt = Date.now();
                let rvFail = 0;
                while (true) {
                  await new Promise(r => setTimeout(r, 3000));
                  if (mySeq !== window._korMockSessionSeq) throw new Error('CANCELLED');
                  if (Date.now() - rvStartedAt > 15 * 60 * 1000) throw new Error('Claude 검토 시간 초과');
                  let st = null;
                  try {
                    const stRes = await fetch(`/api/korean-mock-generate/status/${encodeURIComponent(rvStartJson.jobId)}`);
                    st = await stRes.json().catch(() => null);
                    if (stRes.status === 404) throw new Error('Claude 검토 작업이 사라졌습니다(서버 재시작).');
                  } catch (pe) {
                    if (pe && /사라졌습니다/.test(pe.message)) throw pe;
                    if (++rvFail > 8) throw new Error('Claude 검토 상태 확인 실패');
                    continue;
                  }
                  rvFail = 0;
                  if (st && st.status === 'done' && st.data && Array.isArray(st.data.passages)) {
                    d = { ...d, passages: st.data.passages, claudeReview: st.data.claudeReview, qaReport: st.data.qaReport || d.qaReport };
                    break;
                  }
                  if (st && st.status === 'error') throw new Error(st.error || 'Claude 검토 실패');
                  if (st && st.msg) setGenProgress(96 + Math.round(Number(st.pct || 0) * 0.03), st.msg);
                }
              } catch (rvErr) {
                if (rvErr && rvErr.message === 'CANCELLED') throw rvErr;
                showToast(`Claude 검토를 완료하지 못해 검토 전 버전으로 표시합니다. (${(rvErr && rvErr.message) || '오류'})`, 'error');
              }
            }
            // 완료 문구는 실제 문항 수 기준 (빠진 문항이 있는데 '45문항 출제 완료!'로 보이지 않게)
            const doneQCount = (d.ok && Array.isArray(d.passages)) ? new Set(d.passages.flatMap(p => (p.questions || []).map(q => Number(q.no)))).size : 0;
            const gcUsed = !window._korGcHide && window._korGc0 !== Infinity && window._korGc1 >= window._korGc0 ? ` · Gemini ${window._korGc1 - window._korGc0}번 사용` : '';
            const doneMsg = (doneQCount >= 45 ? '45문항 출제 완료!' : `출제 끝 — 45문항 중 ${doneQCount}문항만 완성 (아래 빨간 안내 확인)`) + gcUsed;
            if (d.ok) setGenProgress(100, doneMsg);
            if (d.ok && Array.isArray(d.passages)) {
              lastGeneratedKorMock = d;
              resWrap.classList.remove('hidden');
              document.getElementById('korGenResultHeaderTitle').textContent = `${d.title} (${d.elective} · 총 ${d.passages.reduce((a, p) => a + (p.questions ? p.questions.length : 0), 0)}문항)`;
              // 조판은 글자 높이를 실제로 재서 단을 나누므로, 시험지 글꼴(Noto Serif/Sans KR)의 이번 시험지 글자 조각을 먼저 받아 둔다
              // (덜 받은 상태로 재면 대체 글꼴 높이로 나뉘어 실제 화면에서 단 끝이 비거나 넘침)
              try {
                const fp = document.createElement('div');
                fp.style.cssText = 'position:fixed;left:-99999px;top:0;visibility:hidden;';
                const allTxt = JSON.stringify(d.passages || []).slice(0, 300000);
                [["'Noto Serif KR'", 400], ["'Noto Serif KR'", 700], ["'Noto Sans KR'", 400], ["'Noto Sans KR'", 700]].forEach(([fam, w]) => {
                  const sp = document.createElement('span'); sp.style.fontFamily = fam; sp.style.fontWeight = w; sp.textContent = allTxt; fp.appendChild(sp);
                });
                document.body.appendChild(fp);
                void fp.offsetHeight;
                if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 5000))]);
                fp.remove();
              } catch (fe) {}
              paperEl.innerHTML = buildKicePaperHtml(d);
              try {
                const availW = Math.max(280, paperEl.clientWidth - 28);
                const pages = paperEl.querySelectorAll('.kice-page');
                pages.forEach(pg => {
                  const pw = pg.offsetWidth || 794;
                  if (availW < pw && window.innerWidth >= 640) {
                    pg.style.zoom = (availW / pw).toFixed(3);
                  } else {
                    pg.style.zoom = '';
                  }
                });
              } catch (ze) {}
              if (window.kiceFixLastLines) { if (paperEl.offsetWidth) window.kiceFixLastLines(paperEl); else { const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); window.kiceFixLastLines(paperEl); } }); io.observe(paperEl); } } // 축소(zoom) 뒤 실제 보이는 줄로 판단, 숨긴 탭에선 줄 폭을 잴 수 없어 보일 때 실행

              const allQs = d.passages.flatMap(p => p.questions || []).sort((a, b) => Number(a.no) - Number(b.no));
              ansEl.innerHTML = `<h4 class="text-sm font-bold text-slate-900">정답 및 간단 해설</h4>
                <div class="grid grid-cols-5 sm:grid-cols-9 gap-1.5">${allQs.map(q => `<div class="rounded-lg border border-slate-200 p-1.5 text-center text-xs"><div class="text-[10px] text-slate-400">${q.no}번</div><div class="font-extrabold text-emerald-700">${escapeHtml(q.answer || '-')}</div></div>`).join('')}</div>
                <div class="space-y-1.5 pt-2 text-xs text-slate-700">${allQs.map(q => `<div><strong>${q.no}번 (${escapeHtml(q.answer || '-')})</strong>: ${escapeHtml(q.explain || '')}</div>`).join('')}</div>`;
              let rvEl = document.getElementById('korClaudeReviewReport');
              if (!rvEl && ansEl && ansEl.parentNode) {
                rvEl = document.createElement('div');
                rvEl.id = 'korClaudeReviewReport';
                rvEl.className = 'mt-3';
                ansEl.parentNode.insertBefore(rvEl, ansEl);
              }
              const ovl = (d.qaReport && Array.isArray(d.qaReport.topicOverlaps) && d.qaReport.topicOverlaps) || (Array.isArray(d.topicOverlaps) ? d.topicOverlaps : []);
              const ovlHtml = ovl.length
                ? `<div class="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 mb-2"><strong>소재 중복 확인 필요</strong> — 아래 세트끼리 핵심어가 많이 겹칩니다. 해당 파트만 다시 출제하는 것을 권장합니다.<ul class="mt-1 space-y-0.5">${ovl.map(o => `<li>${escapeHtml(o.a || '')} ↔ ${escapeHtml(o.b || '')}: ${escapeHtml((o.shared || []).join(', '))}</li>`).join('')}</ul></div>`
                : '';
              // 서버 최종 정리 단계에서 빠진 번호가 확인되면(화면 쪽 검사에서 못 잡은 경우) 그것도 알림
              const finMiss = (d.qaReport && Array.isArray(d.qaReport.missingNos)) ? d.qaReport.missingNos : [];
              if (finMiss.length && !window._korMissingPartsMsg) window._korMissingPartsMsg = `45문항 중 ${finMiss.length}문항이 빠졌습니다 (${finMiss.join('·')}번). 다시 만들어 주세요.`;
              const missHtml = window._korMissingPartsMsg
                ? `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 mb-2"><strong>일부 파트 미완성</strong> — ${escapeHtml(window._korMissingPartsMsg)}</div>`
                : '';
              // 무료 AI가 정답 키를 보지 않고 다시 푼 결과 (자동 수정은 하지 않고 확인 목록만)
              const sc = (d.qaReport && d.qaReport.selfCheck) || null;
              const scHtml = sc
                ? `<div class="rounded-2xl border ${sc.flags.length ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'} p-3 text-xs mb-2"><strong>AI 다시 풀기 검토</strong> — ${sc.checked}문항을 정답 키 없이 다시 풀었습니다. ${sc.flags.length ? `정답 키와 다르게 풀렸거나 문제가 의심되는 문항 ${sc.flags.length}건을 확인해 주세요.` : '모든 문항이 정답 키와 같게 풀렸습니다.'}${sc.flags.length ? `<ul class="mt-1 space-y-0.5">${sc.flags.map(f => `<li><strong>${escapeHtml(String(f.no))}번</strong> (정답 키 ${escapeHtml(f.key || '-')} · 다시 푼 답 ${escapeHtml(f.solved || '-')}): ${escapeHtml(f.issue || '')}</li>`).join('')}</ul>` : ''}${sc.unchecked ? `<div class="mt-1 text-slate-500">한도·시간 문제로 검토하지 못한 문항 ${escapeHtml(String(sc.unchecked))}개</div>` : ''}<div class="mt-1 text-slate-500">무료 AI의 풀이도 틀릴 수 있어 정답은 자동으로 바꾸지 않았습니다.</div></div>`
                : '';
              // 기출 대조: 번호별 기출 발문·[3점] 위치·부정 발문 비율·정답 분포 비교
              const gc = (d.qaReport && d.qaReport.gichul) || null;
              const gcEsc = (t) => (typeof escapeHtml === 'function' ? escapeHtml(String(t || '')) : String(t || '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])));
              const gcHtml = gc && gc.compared
                ? `<details class="rounded-2xl border ${gc.notes.length ? 'border-violet-200 bg-violet-50/60' : 'border-emerald-200 bg-emerald-50'} p-3 text-xs mb-2 text-slate-800" ${gc.notes.length ? 'open' : ''}>
                    <summary class="cursor-pointer font-bold">${gc.notes.length ? '기출 대조 — 확인할 점 ' + gc.notes.length + '개' : '기출 대조 — 평가원 기출 구성과 맞음'} <span class="font-normal text-slate-500">(기출 발문과 같은 유형 ${gc.matched}/${gc.compared}문항 · 부정 발문 ${gc.negRatio}% · 정답 ①${gc.answerDist[0]} ②${gc.answerDist[1]} ③${gc.answerDist[2]} ④${gc.answerDist[3]} ⑤${gc.answerDist[4]})</span></summary>
                    ${gc.notes.length ? `<ul class="mt-2 list-disc pl-5 space-y-0.5">${gc.notes.map(n => `<li>${gcEsc(n)}</li>`).join('')}</ul>` : ''}
                    ${gc.rows.length ? `<table class="mt-2 w-full text-left border-collapse"><thead><tr class="text-slate-500"><th class="py-1 pr-2 font-semibold">번호</th><th class="py-1 pr-2 font-semibold">기출 발문</th><th class="py-1 font-semibold">이번 발문</th></tr></thead><tbody>${gc.rows.map(r => `<tr class="border-t border-violet-100 align-top"><td class="py-1 pr-2 font-bold">${r.no}</td><td class="py-1 pr-2">${gcEsc(r.expected)}</td><td class="py-1">${gcEsc(r.got)}</td></tr>`).join('')}</tbody></table>` : ''}
                  </details>`
                : '';
              if (rvEl) rvEl.innerHTML = missHtml + gcHtml + scHtml + ovlHtml + (d.claudeReview ? buildClaudeReviewHtml(d.claudeReview) : '');
              if (window._korMissingPartsMsg) showToast(window._korMissingPartsMsg, 'error');
              if (stEl) stEl.textContent = doneQCount >= 45 ? '완료!' : doneMsg;
              if (gpCountEl) gpCountEl.textContent = String(Math.min(45, doneQCount));
              if (typeof window._gpFinish === 'function') window._gpFinish(doneQCount);
              if (!window._korMissingPartsMsg) showToast(`${d.title} 생성이 완료되었습니다!`, 'success');
            } else {
              if (stEl) stEl.textContent = d.error || '생성에 실패했습니다.';
              if (pLbl) pLbl.textContent = '만들지 못했습니다. 잠시 후 다시 시도해 주세요.';
              if (typeof window._gpFinish === 'function') window._gpFinish(0);
              showToast(d.error || '모의고사 생성 실패', 'error');
            }
          } catch (e) {
            const errMsg = (e && e.message && e.message !== 'Failed to fetch')
              ? e.message
              : '서버 연결이 일시적으로 끊어졌습니다. 잠시 후 다시 시도해 주세요.';
            // 화면에는 모델 이름·HTTP 코드 같은 기술 내용 없이 짧게만 보여 줌
            const errShort = String(errMsg).replace(/\s*\((?:Gemini|Gemma|OpenRouter|GitHub|Claude|HTTP|AI 응답)[\s\S]*$/, '').trim() || '만들지 못했습니다. 잠시 후 다시 시도해 주세요.';
            if (stEl) stEl.textContent = errShort;
            if (pLbl) pLbl.textContent = errShort;
            if (typeof window._gpFinish === 'function') window._gpFinish(0);
            showToast(errShort, 'error');
          } finally {
            if (typeof progTicker !== 'undefined') clearInterval(progTicker);
            window._korGenInFlight = false;
            try { if (_korWakeLock && _korWakeLock.release) _korWakeLock.release(); } catch (we) {}
          korGenBtn.disabled = false;
          }
        });
      }

      // Claude 검토 보고서 (모든 값 escapeHtml 처리 — AI 출력이 HTML로 실행되지 않도록)
