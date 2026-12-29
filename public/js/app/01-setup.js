      // 단 끝에서 다음 단으로 이어지는 문단은 마지막 줄을 양쪽 정렬하는데, 그 줄이 덜 차 있으면 띄어쓰기가 30~70px로 벌어짐(사용자 지적: 지문 띄어쓰기).
      // 실제로 그려진 뒤 마지막 줄이 90% 미만으로 차 있으면 양쪽 정렬을 풂. 미리보기·인쇄 창 둘 다에서 실행(숨겨진 화면에선 잴 수 없어 그대로 둠).
      window.kiceFixLastLines = function kiceFixLastLines(root) {
        try {
          (root || document).querySelectorAll('p').forEach(function (p) {
            if (p.style.textAlignLast !== 'justify') return;
            p.style.textAlignLast = 'auto';
            var r = document.createRange(); r.selectNodeContents(p);
            var rects = r.getClientRects(); var pb = p.getBoundingClientRect();
            if (!rects.length || !pb.width) { p.style.textAlignLast = 'justify'; return; }
            if ((rects[rects.length - 1].right - pb.left) / pb.width >= 0.9) p.style.textAlignLast = 'justify';
          });
        } catch (e) {}
      };
    (function setupSecureApiFetch() {
      const origFetch = window.fetch.bind(window);
      window.getSmAuthToken = function () {
        try { return localStorage.getItem('sm_auth_token') || ''; } catch (e) { return ''; }
      };
      window.setSmAuthToken = function (t) {
        try {
          if (t) localStorage.setItem('sm_auth_token', String(t));
          else localStorage.removeItem('sm_auth_token');
        } catch (e) {}
      };
      window.fetch = function (input, init) {
        try {
          const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
          if (url && (url.startsWith('/api/') || url.startsWith(location.origin + '/api/'))) {
            const nextInit = init ? { ...init } : {};
            const headers = new Headers(nextInit.headers || (typeof input !== 'string' && input && input.headers ? input.headers : undefined) || {});
            const tok = window.getSmAuthToken();
            if (tok && !headers.has('Authorization')) {
              headers.set('Authorization', 'Bearer ' + tok);
            }
            nextInit.headers = headers;
            if (!nextInit.credentials) nextInit.credentials = 'same-origin';
            return origFetch(input, nextInit);
          }
        } catch (e) {}
        return origFetch(input, init);
      };
    })();
    const APP_DEBUG_LOGS = [];
    function recordDebugLog(level, source, detail) {
      const time = new Date().toLocaleTimeString('ko-KR', { hour12: false });
      APP_DEBUG_LOGS.unshift({ time, level, source, detail: String(detail || '') });
      if (APP_DEBUG_LOGS.length > 80) APP_DEBUG_LOGS.pop();
      if (level === 'ERROR' && typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
        try {
          const uid = typeof currentUserId !== 'undefined' && currentUserId ? currentUserId : 'guest';
          if (String(uid).trim() !== 'jace48') {
            fetch('/api/report-error', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId: uid, source, detail, time })
            }).catch(() => {});
          }
        } catch (e) {}
      }
      const badge = document.getElementById('debugErrorBadge');
      if (badge) {
        const errCount = APP_DEBUG_LOGS.filter(l => l.level === 'ERROR').length;
        badge.textContent = String(errCount);
        badge.classList.toggle('hidden', errCount === 0);
      }
    }
    window.addEventListener('error', (e) => {
      recordDebugLog('ERROR', 'JS 실행 오류', `${e.message || 'Unknown error'} (${e.filename ? e.filename.split('/').pop() : ''}:${e.lineno || 0})`);
    });
    window.addEventListener('unhandledrejection', (e) => {
      const msg = e.reason && e.reason.message ? e.reason.message : String(e.reason || 'Promise rejection');
      recordDebugLog('ERROR', '비동기 오류', msg);
    });
    (function hookConsoleError() {
      const origErr = console.error.bind(console);
      console.error = function (...args) {
        try {
          recordDebugLog('ERROR', 'Console', args.map(a => (a && a.message) ? a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
        } catch (err) {}
        origErr(...args);
      };
    })();
    async function safeCopyText(str) {
      const val = String(str || '');
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(val);
          return true;
        }
      } catch (e) {}
      try {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) {
        return false;
      }
    }

