    const ACCOUNTS_KEY = 'tutor_workspace_accounts_v1';
    const REMEMBER_KEY = 'tutor_workspace_remember_v1';
    const SESSION_USER_KEY = 'tutor_workspace_session_user_v1';
    const LOGIN_AT_KEY = 'tutor_workspace_login_at_v1';
    const EXPLICIT_LOGOUT_KEY = 'tutor_explicit_logout_v1';
    const CLIENT_BUILD_VERSION = '20261128_v106';
    try { const u = new URL(location.href); if (u.searchParams.has('_v')) { u.searchParams.delete('_v'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch(e) {}
    // Android 인앱 브라우저(카카오톡·네이버·인스타 등) 접속 시 자동으로 Chrome으로 전환해 앱 설치 지원
    (function redirectInAppToChrome() {
      try {
        if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
        const ua = navigator.userAgent || '';
        const isAndroid = /Android/i.test(ua);
        const isInApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line|DaumApps/i.test(ua);
        if (isAndroid && isInApp && !sessionStorage.getItem('tutor_chrome_redirect_tried')) {
          sessionStorage.setItem('tutor_chrome_redirect_tried', '1');
          location.href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;end`;
        }
        const isIOS = /iPhone|iPad|iPod/i.test(ua);
        if (isIOS && /KAKAOTALK/i.test(ua) && !sessionStorage.getItem('tutor_safari_redirect_tried')) {
          sessionStorage.setItem('tutor_safari_redirect_tried', '1');
          location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
        }
      } catch (e) {}
    })();

    const USE_LOCAL_NODE_SERVER = true;
    const SVG_ICONS = {
      'alert-circle': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
      'bar-chart-3': '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
      'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
      'megaphone': '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
      'mail': '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
      'settings': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      'book-marked': '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><polyline points="10 2 10 10 13 7 16 10 16 2"/>',
      'bug': '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
      'book-open': '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      'chevron-left': '<path d="m15 18-6-6 6-6"/>',
      'chevron-right': '<path d="m9 18 6-6-6-6"/>',
      'calendar': '<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      'calendar-check': '<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/>',
      'calendar-clock': '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h5"/><path d="M17.5 17.5 16 16.25V14"/><circle cx="16" cy="16" r="6"/>',
      'check-circle-2': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
      'check-square': '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
      'clock': '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      'compass': '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
      'clipboard-paste': '<path d="M15 2H9a1 1 0 0 0-1 1v2c0 .6.4 1 1 1h6c.6 0 1-.4 1-1V3c0-.6-.4-1-1-1Z"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2M16 4h2a2 2 0 0 1 2 2v2M11 14h10"/><path d="m17 10 4 4-4 4"/>',
      'copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
      'cpu': '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
      'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      'eraser': '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
      'file-edit': '<path d="M4 13.5V4a2 2 0 0 1 2-2h8.5L20 7.5V20a2 2 0 0 1-2 2h-5.5"/><polyline points="14 2 14 8 20 8"/><path d="M10.42 12.61a2.1 2.1 0 1 1 2.97 2.97L7.95 21 4 22l.99-3.95 5.43-5.44Z"/>',
      'file-text': '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/>',
      'graduation-cap': '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
      'history': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
      'image-plus': '<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><line x1="16" y1="5" x2="22" y2="5"/><line x1="19" y1="2" x2="19" y2="8"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
      'list-checks': '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
      'loader-2': '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
      'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
      'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      'pencil': '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
      'save': '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
      'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
      'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
      'wallet': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
      'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      'more-horizontal': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
      'send': '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
      'smartphone': '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
      'sparkles': '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
      'tags': '<path d="M9 5H2v7l6.29 6.29c.94.94 2.48.94 3.42 0l3.58-3.58c.94-.94.94-2.48 0-3.42L9 5Z"/><path d="M6 9.01V9"/><path d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19"/>',
      'thumbs-up': '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2h0a3.13 3.13 0 0 1 3 3.88Z"/>',
      'trash': '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
      'trash-2': '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
      'upload': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
      'user': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      'user-minus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="22" y1="11" x2="16" y2="11"/>',
      'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>',
      'line-chart': '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
      'clipboard-check': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
      'wand-2': '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/><path d="m14 7 3 3"/>',
      'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
    };

    function safeIcons() {
      document.querySelectorAll('i[data-lucide]').forEach(el => {
        const name = el.getAttribute('data-lucide');
        const paths = SVG_ICONS[name];
        if (!paths) return;
        const cls = el.getAttribute('class') || 'w-4 h-4';
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', cls);
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = paths;
        el.replaceWith(svg);
      });
    }
    async function cloudFetchAccount(uid) { return null; }
    // 서버 동기화(Render 대역폭 절약):
    // - 내용이 마지막으로 보낸 것과 같으면 전송하지 않음 (예전에는 7초마다 전체 state를 무조건 업로드)
    // - 연속 수정은 3초 동안 모아서 마지막 내용만 1번 전송, 탭을 닫거나 숨길 때 즉시 전송
    // - pw는 서버가 currentPw 없이는 쓰지 않으므로 보내지 않음
    // 두 기기 동시 저장 보호 (사용자 요청 2026-12-12):
    // 서버는 state.__rev(저장 번호)를 매번 1씩 올리고, 보낼 때 baseRev(마지막으로 맞춘 번호)가 다르면 409로 최신 기록을 돌려준다.
    // 그러면 '마지막으로 맞춘 기록(base)·이 기기(local)·서버(server)'를 학생·항목(id) 단위로 합친 뒤 다시 보낸다.
    // 한쪽만 바뀐 곳은 바뀐 쪽을, 양쪽이 같은 칸을 다르게 바꾼 곳만 이 기기 내용을 쓴다.
    let _cloudLastSent = { uid: '', json: '' };
    let _cloudPending = null;
    let _cloudTimer = null;
    let _cloudBase = { uid: '', rev: null, json: '' };
    let _cloudInFlight = false;
    function _syncBaseKey(uid) { return `tutor_sync_base_${uid}_v1`; }
    function _syncStrip(v) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
      const o = {}; Object.keys(v).forEach(k => { if (k !== '__rev') o[k] = v[k]; }); return o;
    }
    function _syncEq(a, b) {
      try { return JSON.stringify(_syncStrip(a)) === JSON.stringify(_syncStrip(b)); } catch (e) { return false; }
    }
    function _syncIsIdList(v) { return Array.isArray(v) && v.every(x => x && typeof x === 'object' && !Array.isArray(x) && x.id !== undefined && x.id !== null); }
    function _syncIsObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
    function _syncMergeVal(b, l, s) {
      if (_syncEq(l, b)) return s;
      if (_syncEq(s, b)) return l;
      if (_syncEq(l, s)) return l;
      if (_syncIsIdList(l) && _syncIsIdList(s) && (b === undefined || _syncIsIdList(b))) return _syncMergeList(b || [], l, s);
      if (_syncIsObj(l) && _syncIsObj(s) && (b === undefined || _syncIsObj(b))) return _syncMergeObj(b || {}, l, s);
      return l;
    }
    function _syncMergeObj(b, l, s) {
      const out = {};
      const keys = new Set([...Object.keys(s), ...Object.keys(l), ...Object.keys(b)]);
      keys.forEach(k => {
        if (k === '__rev') return;
        const inB = Object.prototype.hasOwnProperty.call(b, k), inL = Object.prototype.hasOwnProperty.call(l, k), inS = Object.prototype.hasOwnProperty.call(s, k);
        if (inL && inS) { out[k] = _syncMergeVal(b[k], l[k], s[k]); return; }
        if (inL && !inS) { if (!inB || !_syncEq(l[k], b[k])) out[k] = l[k]; return; }
        if (inS && !inL) { if (!inB || !_syncEq(s[k], b[k])) out[k] = s[k]; }
      });
      return out;
    }
    function _syncMergeList(b, l, s) {
      const key = x => String(x.id);
      const B = new Map(b.map(x => [key(x), x])), L = new Map(l.map(x => [key(x), x])), S = new Map(s.map(x => [key(x), x]));
      const order = [...s.map(key), ...l.map(key).filter(k => !S.has(k))];
      const out = [];
      order.forEach(k => {
        const bi = B.get(k), li = L.get(k), si = S.get(k);
        if (li && si) { out.push(_syncMergeVal(bi, li, si)); return; }
        if (li && !si) { if (!bi || !_syncEq(li, bi)) out.push(li); return; }
        if (si && !li) { if (!bi || !_syncEq(si, bi)) out.push(si); }
      });
      return out;
    }
    function cloudMergeStates(baseState, localState, serverState) {
      return _syncMergeObj(_syncIsObj(baseState) ? baseState : {}, _syncIsObj(localState) ? localState : {}, _syncIsObj(serverState) ? serverState : {});
    }
    function cloudSetBase(uid, serverState, rev) {
      let json = '';
      try { json = JSON.stringify(serverState || {}); } catch (e) { return; }
      const r = Number.isFinite(Number(rev)) ? Number(rev) : Number((serverState && serverState.__rev) || 0);
      _cloudBase = { uid, rev: r, json };
      if (json.length < 2000000) { try { window.localStorage.setItem(_syncBaseKey(uid), JSON.stringify({ rev: r, json })); } catch (e) {} }
    }
    function cloudGetBase(uid) {
      if (_cloudBase.uid === uid && _cloudBase.rev !== null) return _cloudBase;
      try {
        const raw = window.localStorage.getItem(_syncBaseKey(uid));
        if (raw) { const o = JSON.parse(raw); if (o && typeof o.json === 'string') { _cloudBase = { uid, rev: Number(o.rev) || 0, json: o.json }; return _cloudBase; } }
      } catch (e) {}
      return null;
    }
    // 서버에서 받은 기록을 이 기기 기록과 합쳐 화면에 반영 (같은 계정일 때만)
    function cloudAdoptServerState(uid, serverState) {
      if (!serverState || !Array.isArray(serverState.students) || uid !== currentUserId) return false;
      const base = cloudGetBase(uid);
      let next;
      if (base) {
        let b = {}; try { b = JSON.parse(base.json); } catch (e) {}
        next = cloudMergeStates(b, state, serverState);
      } else {
        next = (serverState.students.length > 0 || (state.students || []).length === 0) ? serverState : state;
      }
      if (!Array.isArray(next.students)) next.students = [];
      next.__rev = serverState.__rev || 0;
      const changedLocal = !_syncEq(next, state);
      const needsPush = !_syncEq(next, serverState);
      state = next;
      cloudSetBase(uid, serverState);
      try { safeSetItem(getUserStorageKey(uid), JSON.stringify(state)); } catch (e) {}
      if (needsPush) { _cloudLastSent = { uid: '', json: '' }; saveState(); }
      return changedLocal;
    }
    function _cloudSendNow(useKeepalive) {
      if (_cloudTimer) { clearTimeout(_cloudTimer); _cloudTimer = null; }
      if (_cloudInFlight && !useKeepalive) { _cloudTimer = setTimeout(() => _cloudSendNow(false), 1500); return Promise.resolve(true); }
      const job = _cloudPending;
      _cloudPending = null;
      if (!job || (job.uid === _cloudLastSent.uid && job.json === _cloudLastSent.json)) return Promise.resolve(true);
      const prev = _cloudLastSent;
      _cloudLastSent = { uid: job.uid, json: job.json };
      const base = cloudGetBase(job.uid);
      const body = '{"name":' + JSON.stringify(job.name) + ',"state":' + job.stateJson + (base ? ',"baseRev":' + Number(base.rev || 0) : '') + '}';
      _cloudInFlight = true;
      return fetch(`/api/state/${encodeURIComponent(job.uid)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: Boolean(useKeepalive && body.length < 60000)
      }).then(async r => {
        _cloudInFlight = false;
        if (r.status === 409) {
          const d = await r.json().catch(() => null);
          _cloudLastSent = prev;
          if (d && d.state && job.uid === currentUserId) {
            cloudAdoptServerState(job.uid, d.state);
            if (typeof renderAll === 'function') renderAll();
            if (typeof showToast === 'function') showToast('다른 기기에서 바뀐 기록과 합쳐서 저장했어요.', 'info');
          }
          return false;
        }
        if (r.ok) {
          const d = await r.json().catch(() => null);
          if (d && Number.isFinite(Number(d.rev))) {
            let sent = null; try { sent = JSON.parse(job.stateJson); } catch (e) {}
            if (sent) { sent.__rev = Number(d.rev); cloudSetBase(job.uid, sent, d.rev); }
            if (job.uid === currentUserId && state) state.__rev = Number(d.rev);
          }
          return true;
        }
        if (r.status !== 401 && r.status !== 403) _cloudLastSent = prev;
        return false;
      }).catch(() => { _cloudInFlight = false; _cloudLastSent = prev; return false; });
    }
    async function cloudUpsertAccount(uid, name, pw, userState) {
      if (!USE_LOCAL_NODE_SERVER) return false;
      let stateJson = '';
      try { stateJson = JSON.stringify(_syncStrip(userState)); } catch (e) { return false; }
      const json = JSON.stringify(name) + '|' + stateJson;
      if (uid === _cloudLastSent.uid && json === _cloudLastSent.json) {
        _cloudPending = null;
        return true;
      }
      _cloudPending = { uid, name, stateJson, json };
      if (!_cloudTimer) _cloudTimer = setTimeout(() => _cloudSendNow(false), 3000);
      return true;
    }
    // 다른 기기에서 고친 기록을, 이 화면으로 돌아올 때 받아 옴 (20초에 한 번까지)
    let _cloudLastPull = 0;
    function cloudPullIfNewer() {
      if (!USE_LOCAL_NODE_SERVER || !currentUserId || _cloudPending || _cloudInFlight) return;
      const now = Date.now();
      if (now - _cloudLastPull < 20000) return;
      _cloudLastPull = now;
      const uid = currentUserId;
      fetch(`/api/state/${encodeURIComponent(uid)}`).then(r => r.ok ? r.json() : null).then(d => {
        if (!d || !d.ok || !d.state || uid !== currentUserId || _cloudPending || _cloudInFlight) return;
        const base = cloudGetBase(uid);
        if (base && Number(d.state.__rev || 0) === Number(base.rev)) return;
        if (cloudAdoptServerState(uid, d.state) && typeof renderAll === 'function') renderAll();
      }).catch(() => {});
    }
    window.addEventListener('focus', cloudPullIfNewer);
    window.addEventListener('pagehide', () => { try { _cloudSendNow(true); } catch (e) {} });
    // 새 버전 저절로 바꾸기 전에 저장이 끝났는지 보는 용도 (2026-12-13)
    window.smCloudBusy = () => Boolean(_cloudPending || _cloudInFlight || _cloudTimer);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { try { _cloudSendNow(true); } catch (e) {} }
      else if (document.visibilityState === 'visible') { try { cloudPullIfNewer(); } catch (e) {} }
    });
    let currentUserId = null;

    function getUserStorageKey(uid) {
      return `tutor_workspace_user_${uid}_v1`;
    }

    const MEMORY_STORAGE = {};
    function setPersistCookie(k, v) {
      try {
        if (k !== ACCOUNTS_KEY && k !== REMEMBER_KEY && k !== LOGIN_AT_KEY && k !== EXPLICIT_LOGOUT_KEY) return;
        const enc = encodeURIComponent(String(v || ''));
        if (enc.length < 3500) {
          document.cookie = `${encodeURIComponent(k)}=${enc}; max-age=31536000; path=/; SameSite=Lax`;
        }
      } catch (e) {}
    }
    function getPersistCookie(k) {
      try {
        const prefix = encodeURIComponent(k) + '=';
        const part = document.cookie.split('; ').find(c => c.startsWith(prefix));
        return part ? decodeURIComponent(part.slice(prefix.length)) : null;
      } catch (e) { return null; }
    }
    function safeGetItem(k) {
      try {
        const v = window.localStorage.getItem(k);
        if (v !== null && v !== '') return v;
      } catch (e) {}
      const ck = getPersistCookie(k);
      if (ck) {
        try { window.localStorage.setItem(k, ck); } catch (e) {}
        return ck;
      }
      return Object.prototype.hasOwnProperty.call(MEMORY_STORAGE, k) ? MEMORY_STORAGE[k] : null;
    }
    function safeSetItem(k, v) {
      MEMORY_STORAGE[k] = v;
      try {
        window.localStorage.setItem(k, v);
      } catch (e) {}
      setPersistCookie(k, v);
    }
    function safeRemoveItem(k) {
      delete MEMORY_STORAGE[k];
      try {
        window.localStorage.removeItem(k);
      } catch (e) {}
      try {
        document.cookie = `${encodeURIComponent(k)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; SameSite=Lax`;
        document.cookie = `${encodeURIComponent(k)}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/`;
      } catch (e) {}
    }

    function getSavedAccounts() {
      try {
        return JSON.parse(safeGetItem(ACCOUNTS_KEY) || '{}');
      } catch (e) {
        return {};
      }
    }

    function saveAccounts(accounts) {
      try {
        safeSetItem(ACCOUNTS_KEY, JSON.stringify(accounts));
      } catch (e) {}
    }

    function getDefaultState() {
      return {
        activeStudentId: null,
        students: []
      };
    }

    function loadStateForUser(uid) {
      try {
        const raw = safeGetItem(getUserStorageKey(uid));
        if (!raw) return getDefaultState();
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.students)) {
          return getDefaultState();
        }
        return parsed;
      } catch (e) {
        return getDefaultState();
      }
    }

    function saveState() {
      if (!currentUserId) return;
      try {
        safeSetItem(getUserStorageKey(currentUserId), JSON.stringify(state));
      } catch (e) {}
      const accounts = getSavedAccounts();
      const acc = accounts[currentUserId];
      const name = (acc && typeof acc === 'object' && acc.name) ? acc.name : currentUserId;
      const pw = (acc && typeof acc === 'object' && acc.pw) ? acc.pw : '';
      cloudUpsertAccount(currentUserId, name, pw, state);
      try { if (typeof smPushSync === 'function') smPushSync(); } catch (e) {}
    }

    let state = getDefaultState();
    let currentAnalysisDraft = null;
    let currentAttendanceFilter = 'all';
    let scoreChartInstance = null;
    let weaknessChartInstance = null;

    function getActiveStudent() {
      if (!state.students || state.students.length === 0) return null;
      return state.students.find(s => s.id === state.activeStudentId) || state.students[0];
    }

    // 수업 시간 칸: 숫자만 받고 '19:00~21:00' 꼴로 자동 정리 (2026-12-12 사용자 요청: 'ㄱ:00' 같은 값 막기)
    function smFmtTime(v) {
      const raw = String(v || '');
      const m = raw.match(/^\s*(\d{1,2})\s*:?\s*(\d{2})\s*[~\-]\s*(\d{1,2})\s*:?\s*(\d{2})\s*$/);
      if (m && raw.match(/[:~\-]/)) return m[1].padStart(2, '0') + ':' + m[2] + '~' + m[3].padStart(2, '0') + ':' + m[4];
      const d = raw.replace(/\D/g, '').slice(0, 8);
      let o = d.slice(0, 2);
      if (d.length > 2) o += ':' + d.slice(2, 4);
      if (d.length > 4) o += '~' + d.slice(4, 6);
      if (d.length > 6) o += ':' + d.slice(6, 8);
      return o;
    }
    function smTimeErr(v) {
      const t = String(v || '').trim();
      if (!t) return '';
      const m = t.match(/^([01]\d|2[0-3]):([0-5]\d)~([01]\d|2[0-3]):([0-5]\d)$/);
      if (t.includes('--')) return '시작과 끝나는 시간의 시·분을 모두 골라 주세요.';
      if (!m) return '수업 시간을 시·분으로 다시 골라 주세요.';
      if (Number(m[3]) * 60 + Number(m[4]) <= Number(m[1]) * 60 + Number(m[2])) return '끝나는 시간이 시작 시간보다 늦어야 해요.';
      return '';
    }
    // 시간 칸을 "시"·"분" 고르기로 바꿈 (2026-12-12 사용자 요청). 실제 값은 원래 입력칸(숨김)에 '19:00~21:00'으로 들어감
    (function () {
      const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
      const MINS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      const opts = (list, ph) => `<option value="">${ph}</option>` + list.map(v => `<option value="${v}">${v}</option>`).join('');
      function enhance(inp) {
        if (!inp || inp._smTimePick) return;
        inp._smTimePick = true;
        const wrap = document.createElement('div');
        wrap.className = 'sm-time-pick ' + inp.className.split(/\s+/).filter(c => /^((sm|lg):)?col-span-|^flex-1$|^w-full$|^mt-1$|^min-w-0$/.test(c)).join(' ');
        wrap.innerHTML = `<select data-tp="sh" aria-label="시작 시">${opts(HOURS, '시')}</select><span class="sm-tp-c">:</span><select data-tp="sm" aria-label="시작 분">${opts(MINS, '분')}</select>`
          + `<span class="sm-tp-to">~</span><select data-tp="eh" aria-label="끝 시">${opts(HOURS, '시')}</select><span class="sm-tp-c">:</span><select data-tp="em" aria-label="끝 분">${opts(MINS, '분')}</select>`;
        const sel = k => wrap.querySelector(`[data-tp="${k}"]`);
        const setSel = (k, v) => {
          const el = sel(k);
          if (v && !Array.from(el.options).some(o => o.value === v)) el.add(new Option(v, v));
          el.value = v || '';
        };
        const read = (v) => {
          const m = String(v || '').match(/^\s*(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})\s*$/);
          if (m) { setSel('sh', m[1].padStart(2, '0')); setSel('sm', m[2]); setSel('eh', m[3].padStart(2, '0')); setSel('em', m[4]); }
          else ['sh', 'sm', 'eh', 'em'].forEach(k => setSel(k, ''));
        };
        const write = () => {
          const v = ['sh', 'sm', 'eh', 'em'].map(k => sel(k).value);
          desc.set.call(inp, v.every(x => !x) ? '' : `${v[0] || '--'}:${v[1] || '--'}~${v[2] || '--'}:${v[3] || '--'}`);
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        };
        wrap.addEventListener('change', (e) => {
          const k = e.target && e.target.dataset ? e.target.dataset.tp : '';
          // 시를 고르면 분은 00으로, 시작을 고르면 끝은 2시간 뒤로 미리 채움(바꿀 수 있음)
          if (k === 'sh' && sel('sh').value) {
            if (!sel('sm').value) sel('sm').value = '00';
            if (!sel('eh').value) { setSel('eh', String((Number(sel('sh').value) + 2) % 24).padStart(2, '0')); if (!sel('em').value) sel('em').value = sel('sm').value; }
          }
          if (k === 'sm' && !sel('em').value && sel('eh').value) sel('em').value = sel('sm').value;
          if (k === 'eh' && sel('eh').value && !sel('em').value) sel('em').value = '00';
          write();
        });
        Object.defineProperty(inp, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); read(v); } });
        inp.classList.add('hidden');
        inp.insertAdjacentElement('afterend', wrap);
        read(desc.get.call(inp));
      }
      const scan = (root) => (root.querySelectorAll ? root.querySelectorAll('input[data-time-range]') : []).forEach(enhance);
      scan(document);
      new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches && n.matches('input[data-time-range]')) enhance(n); else scan(n); } }))).observe(document.body, { childList: true, subtree: true });
    })();
    (function () {
      const fix = (el) => { const n = smFmtTime(el.value); if (n !== el.value) el.value = n; };
      document.addEventListener('input', (e) => { const el = e.target; if (el && el.matches && el.matches('input[data-time-range]') && !e.isComposing) fix(el); });
      document.addEventListener('compositionend', (e) => { const el = e.target; if (el && el.matches && el.matches('input[data-time-range]')) setTimeout(() => fix(el), 0); });
    })();
    function showToast(message, type = 'info') {
      const container = document.getElementById('toastContainer');
      const colors = {
        info: 'bg-slate-900 text-white',
        success: 'bg-emerald-600 text-white',
        warning: 'bg-amber-600 text-white',
        error: 'bg-rose-600 text-white'
      };
      const el = document.createElement('div');
      el.className = `pointer-events-auto px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-semibold animate-fade-in ${colors[type] || colors.info}`;
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s';
        setTimeout(() => el.remove(), 250);
      }, (type === 'warning' || type === 'error') ? 4200 : 2600);
    }

    // Built-in Korean/English Tutoring Feedback Pattern Analyzer
    function analyzeLocally(studentText, feedbackText, promptSummary = '') {
      const strengths = [];
      const weaknesses = [];
      const tags = new Set();

      const lines = feedbackText.split(/\n+/).map(l => l.trim()).filter(Boolean);
      const strengthMarkers = /(강점|잘함|좋음|우수|명확|자연스럽|안정적|적절|칭찬|good|great|clear|well|strong)/i;
      const weaknessMarkers = /(약점|보완|부족|아쉬|수정|오류|어색|주의|필요|교정|비문|중복|생략|틀림|error|weak|missing|fix|->)/i;

      lines.forEach(line => {
        const clean = line.replace(/^(\[?(강점|약점|보완|수정|총평|잘함)\]?[:\-\s]*)/i, '').trim();
        if (!clean) return;
        if (strengthMarkers.test(line) && !/^\[?(보완|약점|수정)/i.test(line)) {
          strengths.push(clean);
        }
        if (weaknessMarkers.test(line) || /^\[?(보완|약점|수정)/i.test(line)) {
          weaknesses.push(clean);
        }
      });

      // Pattern-based specific essay-skill tag detection (never content nouns, never vague catch-alls)
      const tagRules = [
        { tag: '사례 누락', regex: /(사례|예시|구체적 경험|근거 자료|example)/i },
        { tag: '근거 불충분', regex: /(근거|논거|뒷받침|증명|reasoning|evidence)/i },
        { tag: '인과 비약', regex: /(인과|비약|연결고리|단정|추상|jump)/i },
        { tag: '문장 호응 오류', regex: /(주어|서술어|호응|비문|문장 길이|복문|grammar)/i },
        { tag: '어휘력 미흡', regex: /(어휘|단어 선택|부정확한 말|vocabulary|wording)/i },
        { tag: '어휘 반복', regex: /(중복|반복|단조|같은 말)/i },
        { tag: '구어체·문체 오류', regex: /(어미|구어체|문체|생각한다|어조|tone)/i },
        { tag: '맞춤법·시제 오류', regex: /(맞춤법|띄어쓰기|오탈자|시제|수일치|spelling)/i },
        { tag: '논제 조건 누락', regex: /(논제|조건|분량|요구사항|문항|출제 의도|prompt)/i },
        { tag: '제시문 요약 편향', regex: /(제시문|요약|독해|논지|편향|reading)/i },
        { tag: '비교 기준 불명확', regex: /(비교|대조|차이점|공통점|기준)/i },
        { tag: '반론 고려 미흡', regex: /(반론|반박|한계|역지사지|대안)/i }
      ];

      tagRules.forEach(rule => {
        if (rule.regex.test(feedbackText)) {
          tags.add(rule.tag);
        }
      });

      // Structural analysis of studentText if markers were sparse
      const charCount = studentText.replace(/\s+/g, '').length;
      const sentences = studentText.split(/[.!?。\n]+/).map(s => s.trim()).filter(Boolean);
      const connectors = (studentText.match(/(그러나|하지만|따라서|그러므로|예를 들어|반면|실제로|First|However|Therefore|Also|Moreover)/g) || []).length;

      if (strengths.length === 0) {
        if (connectors >= 2) {
          strengths.push(`글 내 접속어/전환어(${connectors}회)를 활용해 문장 간 논리적 흐름을 연결하려는 시도가 돋보임`);
        }
        if (sentences.length >= 4) {
          strengths.push(`총 ${sentences.length}개 문장으로 주장과 뒷받침 내용을 일정 분량(${charCount}자) 이상 전개함`);
        }
        if (strengths.length === 0) {
          strengths.push('핵심 주제에 대한 본인의 입장을 분명하게 제시함');
        }
      }

      if (weaknesses.length === 0) {
        if (feedbackText.trim().length > 0) {
          weaknesses.push(feedbackText.trim().slice(0, 140) + (feedbackText.trim().length > 140 ? '...' : ''));
        } else {
          weaknesses.push('첨삭 텍스트에서 구체적 수정 포인트를 입력하면 더 정교한 약점이 추출됩니다.');
        }
      }

      if (tags.size === 0) {
        if (charCount > 0 && charCount < 350) tags.add('분량·근거 미흡');
        else tags.add('구체화 부족');
      }

      const tagArr = Array.from(tags);
      const actionRecommendations = [];
      if (tagArr.includes('사례 누락') || tagArr.includes('근거 불충분')) actionRecommendations.push('주장 뒤에 "구체적 사례 + 해석 문장" 2단 구성 연습');
      if (tagArr.includes('인과 비약')) actionRecommendations.push('원인과 결과 사이에 매개 개념을 넣어 연결 문장 보완');
      if (tagArr.includes('문장 호응 오류')) actionRecommendations.push('한 문장 40자 이내로 끊어 쓰며 주어-서술어 짝 맞추기');
      if (tagArr.includes('어휘력 미흡') || tagArr.includes('어휘 반복')) actionRecommendations.push('추상적 형용사 대신 정확한 개념어·대체 어휘 3개 이상 적용');
      if (tagArr.includes('구어체·문체 오류')) actionRecommendations.push('구어체("~생각한다") 배제 및 객관적 서술 어미 통일');
      if (tagArr.includes('맞춤법·시제 오류')) actionRecommendations.push('작성 후 3분 자가 교정(시제·맞춤법) 체크리스트 적용');
      if (tagArr.includes('논제 조건 누락') || tagArr.includes('비교 기준 불명확')) actionRecommendations.push('논제 요구 행위(요약·비교·비판)별 문단 배분 점검');
      if (actionRecommendations.length === 0) {
        actionRecommendations.push('첨삭 지적 사항을 반영해 동일 논제 1회 재작성(리라이팅) 진행');
      }

      if (promptSummary && promptSummary.trim()) {
        const cleanSummary = promptSummary.replace(/\[[^\]]+\]/g, ' ');
        const reqVerbs = ['요약', '비교', '대조', '비판', '평가', '대안', '추론', '해석', '적용'].filter(v => cleanSummary.includes(v));
        const kwCandidates = [...new Set(
          (cleanSummary.match(/[가-힣]{2,8}/g) || [])
            .filter(w => !['제시문', '핵심', '요지', '질문', '논제', '요구사항', '해설', '포인트', '첨부', '현황', '이미지', '내용', '정리', '확인', '포함', '여부', '점검', '기준', '서술', '방식', '글자', '조건', '단위', '논거', '반영', '여기에', '함께', '강점', '약점'].includes(w))
        )].slice(0, 8);
        const matchedKws = kwCandidates.filter(k => studentText.includes(k));
        const missedKws = kwCandidates.filter(k => !studentText.includes(k));

        if (matchedKws.length > 0) {
          strengths.unshift(`반영된 제시문·논제 핵심 개념(${matchedKws.slice(0, 3).join(', ')})을 답안에 직접 활용함`);
        }
        if (missedKws.length >= 2) {
          weaknesses.unshift(`제시문·논제 요약의 주요 개념(${missedKws.slice(0, 3).join(', ')}) 반영이 다소 부족함`);
          if (!tagArr.includes('논제 조건 누락') && tagArr.length < 4) tagArr.unshift('제시문 핵심어 누락');
          actionRecommendations.unshift(`반영된 제시문 핵심어(${missedKws.slice(0, 2).join(', ')})를 답안 문장에 명시적으로 연결하기`);
        } else if (reqVerbs.length > 0 && !feedbackText) {
          actionRecommendations.unshift(`논제 요구(${reqVerbs.join('·')})에 맞춘 문단별 역할 점검`);
        }
      }

      return {
        strengths: strengths.slice(0, 5),
        weaknesses: weaknesses.slice(0, 5),
        tags: tagArr,
        actionPlan: actionRecommendations.join(' / ')
      };
    }

    function renderStudentSelector() {
      const select = document.getElementById('studentSelect');
      select.innerHTML = '';
      if (!state.students || state.students.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '등록된 학생 없음';
        select.appendChild(opt);
      } else {
        state.students.forEach(s => {
          const opt = document.createElement('option');
          opt.value = s.id;
          opt.textContent = `${s.name} (${s.grade || '학년 미정'})`;
          if (s.id === state.activeStudentId) opt.selected = true;
          select.appendChild(opt);
        });
      }

      const stu = getActiveStudent();
      const stuLblEl = document.getElementById('studentSelectLabel');
      if (stuLblEl) stuLblEl.textContent = stu ? stu.name : '학생 없음';
      const avBadge = document.getElementById('studentAvatarBadge');
      if (avBadge) avBadge.textContent = stu && stu.name ? stu.name.trim().charAt(0) : '학';
      const gPill = document.getElementById('studentGradePill');
      if (gPill) {
        if (stu && stu.grade) { gPill.textContent = stu.grade; gPill.classList.remove('hidden'); }
        else { gPill.textContent = ''; gPill.classList.add('hidden'); }
      }
      const cntBadge = document.getElementById('studentCountBadge');
      if (cntBadge) cntBadge.textContent = `${(state.students || []).length}명`;
      const ddList = document.getElementById('studentDropdownList');
      if (ddList) {
        if (!state.students || state.students.length === 0) {
          ddList.innerHTML = '<div class="px-3 py-4 text-center text-xs text-slate-400">등록된 학생이 없습니다.</div>';
        } else {
          ddList.innerHTML = state.students.map(s => {
            const active = s.id === state.activeStudentId;
            const ini = (s.name || '?').trim().charAt(0);
            return `<div class="flex items-center gap-1 rounded-xl px-1.5 py-1 transition ${active ? 'bg-indigo-50/90 border border-indigo-200 text-indigo-900' : 'hover:bg-slate-50 border border-transparent text-slate-700'}">
              <button type="button" data-stu-id="${escapeHtml(s.id)}" class="flex-1 min-w-0 flex items-center justify-between gap-2 px-1 py-1 text-left">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-7 h-7 rounded-full ${active ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white' : 'bg-slate-100 text-slate-600'} text-xs font-extrabold flex items-center justify-center shrink-0">${escapeHtml(ini)}</span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold truncate">${escapeHtml(s.name)}</div>
                    <div class="text-[10px] text-slate-500 truncate">${escapeHtml(s.grade || '학년 미정')} · ${escapeHtml(s.subject || '인문논술')}</div>
                  </div>
                </div>
                ${active ? '<span class="shrink-0 px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">선택됨</span>' : ''}
              </button>
              <button type="button" data-del-stu-id="${escapeHtml(s.id)}" class="shrink-0 w-6 h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-xs font-bold transition" title="${escapeHtml(s.name)} 학생 삭제" aria-label="${escapeHtml(s.name)} 학생 삭제">✕</button>
            </div>`;
          }).join('');
          ddList.querySelectorAll('button[data-stu-id]').forEach(btn => {
            btn.addEventListener('click', () => {
              state.activeStudentId = btn.dataset.stuId;
              saveState();
              renderAll();
              const menu = document.getElementById('studentDropdownMenu');
              if (menu) menu.classList.add('hidden');
            });
          });
          ddList.querySelectorAll('button[data-del-stu-id]').forEach(dbtn => {
            dbtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              const targetId = dbtn.dataset.delStuId;
              const targetStu = (state.students || []).find(x => x.id === targetId);
              if (!targetStu) return;
              window._pendingDeleteStudentId = targetId;
              const menu = document.getElementById('studentDropdownMenu');
              if (menu) menu.classList.add('hidden');
              const nmEl = document.getElementById('deleteStudentTargetName');
              if (nmEl) nmEl.textContent = targetStu.name;
              const dm = document.getElementById('deleteStudentModal');
              if (dm) { dm.classList.remove('hidden'); dm.classList.add('flex'); }
            });
          });
        }
      }
      const delBtn = document.getElementById('deleteStudentBtn');
      if (delBtn) {
        delBtn.disabled = !stu;
        delBtn.classList.toggle('opacity-40', !stu);
        delBtn.classList.toggle('cursor-not-allowed', !stu);
      }

      const metaBar = document.getElementById('studentMetaBar');
      if (!stu) {
        metaBar.innerHTML = `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-medium border border-amber-200">
            <i data-lucide="user-plus" class="w-3.5 h-3.5"></i> 상단 학생 목록(▾)을 눌러 새 학생을 등록해 주세요.
          </span>`;
      } else {
        const doneProgress = (stu.progress || []).filter(p => p.done).length;
        const totalAtt = (stu.attendance || []).length;
        const presentCount = (stu.attendance || []).filter(a => a.status === '출석' || a.status === '보강').length;
        const attLabel = totalAtt ? `${Math.round((presentCount / totalAtt) * 100)}%` : '-';

        metaBar.innerHTML = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
            <i data-lucide="book-open" class="w-3.5 h-3.5 text-indigo-500"></i> ${escapeHtml(stu.subject || '인문논술')}
          </span>
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
            <i data-lucide="check-square" class="w-3.5 h-3.5 text-emerald-500"></i> 진도 ${doneProgress}/${(stu.progress || []).length}
          </span>
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
            <i data-lucide="calendar" class="w-3.5 h-3.5 text-amber-500"></i> 출석률 ${attLabel}
          </span>
        `;
      }
      const engineEl = document.getElementById('analysisEngineLabel');
      if (engineEl) engineEl.textContent = '내장 첨삭 패턴 분석기 사용 중';
      safeIcons();
    }

