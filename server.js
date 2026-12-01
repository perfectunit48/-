process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.stack ? err.stack : err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason && reason.stack ? reason.stack : reason);
});
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');


function loadDotEnv() {
  try {
    const envPath = path.join(__dirname, '.env');
    if (!fs.existsSync(envPath)) return;
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    });
  } catch (e) {}
}
loadDotEnv();

const crypto = require('crypto');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() ||
  crypto.createHmac('sha256', 'student_mgr_session_v156_salt')
    .update(String(process.env.SUPABASE_KEY || process.env.GEMINI_API_KEY || __dirname))
    .digest('hex');

const LOGOUT_EPOCH_CACHE = new Map();
const RATE_LIMIT_MAP = new Map();

function checkRateLimit(key, maxCount, windowMs) {
  const now = Date.now();
  const rec = RATE_LIMIT_MAP.get(key);
  if (!rec || (now - rec.firstAt) >= windowMs) {
    RATE_LIMIT_MAP.set(key, { count: 1, firstAt: now });
    return true;
  }
  if (rec.count >= maxCount) return false;
  rec.count += 1;
  return true;
}

function b64urlEncode(bufOrStr) {
  return Buffer.from(bufOrStr).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  let b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return Buffer.from(b64, 'base64').toString('utf8');
}

function signSessionToken(userId) {
  const now = Date.now();
  const payload = b64urlEncode(JSON.stringify({
    uid: String(userId || '').trim(),
    iat: now,
    exp: now + 14 * 24 * 3600 * 1000,
    jti: crypto.randomBytes(8).toString('hex')
  }));
  const sig = b64urlEncode(crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest());
  return `${payload}.${sig}`;
}

function parseCookies(req) {
  const raw = String((req && req.headers && req.headers.cookie) || '');
  const out = {};
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

function verifySessionToken(token) {
  try {
    const parts = String(token || '').trim().split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = b64urlEncode(crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest());
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(b64urlDecode(payloadB64));
    if (!data || !data.uid || !data.exp || Date.now() > Number(data.exp)) return null;
    const loAt = LOGOUT_EPOCH_CACHE.get(String(data.uid).toLowerCase()) || 0;
    if (loAt > 0 && Number(data.iat || 0) <= loAt) return null;
    return data;
  } catch (e) {
    return null;
  }
}

function getAuthUser(req) {
  const authHdr = String((req && req.headers && req.headers.authorization) || '');
  if (/^Bearer\s+/i.test(authHdr)) {
    const t = authHdr.replace(/^Bearer\s+/i, '').trim();
    const v = verifySessionToken(t);
    if (v) return v;
  }
  const cookies = parseCookies(req);
  if (cookies.sm_session) {
    const v = verifySessionToken(cookies.sm_session);
    if (v) return v;
  }
  return null;
}

function setSessionCookie(req, res, token) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `sm_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${14 * 24 * 3600}`
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = ['sm_session=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAuth(req, res) {
  const u = getAuthUser(req);
  if (!u) {
    res.status(401).json({ ok: false, error: '인증이 필요합니다. 다시 로그인해 주세요.' });
    return null;
  }
  return u;
}

function requireOwnerOrAdmin(req, res, targetUserId) {
  const u = requireAuth(req, res);
  if (!u) return null;
  const target = String(targetUserId || '').trim().toLowerCase();
  if (!target || target.startsWith('__sys_')) {
    res.status(403).json({ ok: false, error: '접근이 허용되지 않은 대상입니다.' });
    return null;
  }
  const actor = String(u.uid || '').trim().toLowerCase();
  if (actor !== target && actor !== 'jace48') {
    res.status(403).json({ ok: false, error: '본인 계정의 데이터만 접근할 수 있습니다.' });
    return null;
  }
  return u;
}

function requireAdmin(req, res) {
  const u = requireAuth(req, res);
  if (!u) return null;
  if (String(u.uid || '').trim().toLowerCase() !== 'jace48') {
    res.status(403).json({ ok: false, error: '관리자 권한이 필요합니다.' });
    return null;
  }
  return u;
}

const dnsMod = require('dns');
const netMod = require('net');

// 사설·루프백·링크로컬·메타데이터·예약 대역 판정 (IPv4 / IPv6 / IPv4-mapped IPv6)
function isPrivateOrReservedIp(rawIp) {
  let addr = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const zoneIdx = addr.indexOf('%');
  if (zoneIdx >= 0) addr = addr.slice(0, zoneIdx);
  const fam = netMod.isIP(addr);
  if (fam === 4) {
    const [a, b, c] = addr.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;          // CGNAT
    if (a === 169 && b === 254) return true;                     // 링크로컬·클라우드 메타데이터
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;                                   // 멀티캐스트·예약·브로드캐스트
    return false;
  }
  if (fam === 6) {
    if (addr === '::' || addr === '::1') return true;
    const mappedDot = addr.match(/^::(?:ffff:(?:0{1,4}:)?)?(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mappedDot) return isPrivateOrReservedIp(mappedDot[1]);
    const mappedHex = addr.match(/^::ffff:(?:0{1,4}:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isPrivateOrReservedIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    const first = parseInt(addr.split(':')[0] || '0', 16) || 0;
    if ((first & 0xfe00) === 0xfc00) return true;                // fc00::/7 ULA
    if ((first & 0xffc0) === 0xfe80) return true;                // fe80::/10 링크로컬
    if ((first & 0xffc0) === 0xfec0) return true;                // fec0::/10 사이트로컬
    if ((first & 0xff00) === 0xff00) return true;                // 멀티캐스트
    if (first === 0x2002) return true;                           // 6to4 (내부 IPv4 내장 가능)
    if (/^64:ff9b:/.test(addr)) return true;                     // NAT64
    if (/^2001:(?:0{1,4})?:/.test(addr) || /^2001:db8:/.test(addr)) return true; // Teredo·문서용
    return false;
  }
  return true; // IP 형식이 아니면 안전하다고 볼 수 없음
}

function isSafePublicPdfUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!host) return false;
    if (netMod.isIP(host)) return !isPrivateOrReservedIp(host);
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') ||
        host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home.arpa') ||
        !host.includes('.')) return false;
    return true;
  } catch (e) {
    return false;
  }
}

// DNS 해석 결과까지 검사하는 lookup (도메인 → 사설 IP, DNS 리바인딩 차단). 검증한 주소로만 접속합니다.
function safePublicLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  const opts = (options && typeof options === 'object') ? options : { family: options };
  dnsMod.lookup(hostname, { ...opts, all: true }, (err, addrs) => {
    if (err) return callback(err);
    const list = Array.isArray(addrs) ? addrs : [];
    if (!list.length || list.some(a => isPrivateOrReservedIp(a && a.address))) {
      const e = new Error('SSRF 차단: 사설/예약 IP로 해석되는 호스트입니다.');
      e.code = 'ESSRFBLOCKED';
      return callback(e);
    }
    if (opts.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

function getClientIp(req) {
  return String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
}

// 보안 헤더 미들웨어 (Cloudflare & Render HTTPS 호환)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const LOGIN_FAIL_MAP = new Map();
function hashPasswordScrypt(pw) {
  const raw = String(pw || '');
  if (!raw || raw.startsWith('scrypt$')) return raw;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(raw, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}
function verifyPasswordSafe(stored, input) {
  const s = String(stored || '');
  const inp = String(input || '');
  if (!s || !inp) return false;
  if (s.startsWith('scrypt$')) {
    const parts = s.split('$');
    if (parts.length !== 3) return false;
    const derived = crypto.scryptSync(inp, parts[1], 32);
    const expected = Buffer.from(parts[2], 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  const a = Buffer.from(s, 'utf8');
  const b = Buffer.from(inp, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'db.json');
const EXAMS_DIR = path.join(__dirname, 'public', 'exams');

if (!fs.existsSync(EXAMS_DIR)) {
  fs.mkdirSync(EXAMS_DIR, { recursive: true });
}

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (/^https:\/\/student-manager-0rsy\.onrender\.com$/i.test(origin)) return cb(null, true);
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    const hasBadKey = (obj, depth = 0) => {
      if (!obj || typeof obj !== 'object' || depth > 10) return false;
      for (const k of Object.keys(obj)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return true;
        if (hasBadKey(obj[k], depth + 1)) return true;
      }
      return false;
    };
    if (hasBadKey(req.body)) {
      return res.status(400).json({ ok: false, error: '허용되지 않은 요청 키가 포함되어 있습니다.' });
    }
  }
  next();
});
const zlib = require('zlib');
// 응답 gzip 압축 미들웨어 (페이지 로딩 속도 및 Core Web Vitals 최적화)
app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip') || req.path === '/api/pdf-proxy') return next();
  const origSend = res.send.bind(res);
  res.send = (body) => {
    try {
      const ct = String(res.getHeader('Content-Type') || '');
      if (typeof body === 'string' && body.length > 1024 && /html|json|xml|javascript|text|svg/i.test(ct || 'text/html')) {
        const gz = zlib.gzipSync(Buffer.from(body, 'utf8'));
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.end(gz);
      }
    } catch (e) {}
    return origSend(body);
  };
  next();
});
const CLIENT_BUILD_VERSION = '20261128_v106';
app.get('/sw.js', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Surrogate-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', 'sw.js'));
});
let CACHED_INDEX_RAW = null;
let CACHED_INDEX_BR = null;
let CACHED_INDEX_GZ = null;
(function precompressIndexHtml() {
  try {
    const pubIdx = path.join(__dirname, 'public', 'index.html');
    const rootIdx = path.join(__dirname, 'index.html');
    const target = fs.existsSync(pubIdx) ? pubIdx : rootIdx;
    if (!fs.existsSync(target)) return;
    const rawStr = fs.readFileSync(target, 'utf8');
    // Safely trim leading spaces/tabs per line (preserves newlines & JS syntax)
    const minStr = rawStr.replace(/^[ \t]+/gm, '');
    CACHED_INDEX_RAW = Buffer.from(minStr, 'utf8');
    if (typeof zlib.brotliCompressSync === 'function') {
      CACHED_INDEX_BR = zlib.brotliCompressSync(CACHED_INDEX_RAW, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 }
      });
    }
    CACHED_INDEX_GZ = zlib.gzipSync(CACHED_INDEX_RAW, { level: 9 });
  } catch (e) {}
})();

app.get(['/', '/index.html'], (req, res) => {
  const etag = '"sm-v175"';
  res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  res.setHeader('ETag', etag);
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === etag) {
    return res.status(304).end();
  }
  const accept = String(req.headers['accept-encoding'] || '');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (CACHED_INDEX_BR && accept.includes('br')) {
    res.setHeader('Content-Encoding', 'br');
    return res.end(CACHED_INDEX_BR);
  }
  if (CACHED_INDEX_GZ && accept.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.end(CACHED_INDEX_GZ);
  }
  if (CACHED_INDEX_RAW) {
    return res.end(CACHED_INDEX_RAW);
  }
  const pubIdx = path.join(__dirname, 'public', 'index.html');
  const rootIdx = path.join(__dirname, 'index.html');
  res.sendFile(fs.existsSync(pubIdx) ? pubIdx : rootIdx);
});
// 정적 파일은 '/', '/index.html' 전용 Brotli·ETag 라우트 뒤에 등록해야 /index.html 직접 요청도 압축 캐시를 탑니다.
app.use(express.static(path.join(__dirname, 'public'), { index: false, maxAge: '7d' }));

function readDb() {
  if (!fs.existsSync(DB_FILE)) return { accounts: {}, examFiles: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { accounts: parsed.accounts || {}, examFiles: parsed.examFiles || {} };
  } catch (e) {
    return { accounts: {}, examFiles: {} };
  }
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function getSupabaseCfg() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_KEY || '').trim();
  return (url.startsWith('https://') && key) ? { url, key } : null;
}

function getSupabaseHeaders(key, extra = {}) {
  const h = { apikey: key, ...extra };
  if (key.startsWith('eyJ')) {
    h.Authorization = `Bearer ${key}`;
  }
  return h;
}

async function dbGetAccount(userId) {
  const sb = getSupabaseCfg();
  if (sb) {
    try {
      const r = await fetch(`${sb.url}/rest/v1/tutor_accounts?user_id=eq.${encodeURIComponent(userId)}&select=*`, {
        headers: getSupabaseHeaders(sb.key)
      });
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows) && rows[0]) {
          return { name: rows[0].name, pw: rows[0].pw, state: rows[0].state || {} };
        }
        return null;
      } else {
        const errTxt = await r.text().catch(() => '');
        console.error('[Supabase GET] HTTP', r.status, errTxt.slice(0, 200));
      }
    } catch (e) {
      console.error('[Supabase GET]', e.message);
    }
  }
  const db = readDb();
  return db.accounts[userId] || null;
}

async function dbSaveAccount(userId, accountObj) {
  const sb = getSupabaseCfg();
  if (sb) {
    try {
      const r = await fetch(`${sb.url}/rest/v1/tutor_accounts`, {
        method: 'POST',
        headers: getSupabaseHeaders(sb.key, {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify({
          user_id: userId,
          name: accountObj.name || userId,
          pw: accountObj.pw || '',
          state: accountObj.state || {},
          updated_at: new Date().toISOString()
        })
      });
      if (r.ok) return true;
      const errTxt = await r.text().catch(() => '');
      console.error('[Supabase UPSERT] HTTP', r.status, errTxt.slice(0, 200));
    } catch (e) {
      console.error('[Supabase UPSERT]', e.message);
    }
  }
  const db = readDb();
  db.accounts[userId] = {
    name: accountObj.name || userId,
    pw: accountObj.pw || '',
    state: accountObj.state || {},
    updatedAt: new Date().toISOString()
  };
  writeDb(db);
  return true;
}

// 1. 영구 중앙 DB (Supabase 연동 시 재배포에도 유지) 회원가입 / 로그인 / 상태 동기화 (HMAC-SHA256 세션 보호)
app.post('/api/signup', async (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`signup::${ip}`, 8, 15 * 60 * 1000)) {
    return res.status(429).json({ error: '회원가입 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  }
  const { userId, name, pw, state } = req.body || {};
  const cleanId = String(userId || '').trim();
  if (!cleanId || !pw || String(pw).length < 4) {
    return res.status(400).json({ error: '아이디와 4자 이상의 비밀번호가 필요합니다.' });
  }
  if (/^__sys_/i.test(cleanId) || /^(admin|root|system)$/i.test(cleanId) || !/^[a-zA-Z0-9_.-]{3,32}$/.test(cleanId)) {
    return res.status(400).json({ error: '아이디는 3~32자 영문, 숫자, _, ., - 만 사용할 수 있습니다.' });
  }
  const existing = await dbGetAccount(cleanId);
  if (existing) return res.status(409).json({ error: '이미 있는 아이디입니다. 다른 아이디를 사용하거나 로그인해 주세요.' });
  const hashedPw = hashPasswordScrypt(pw);
  await dbSaveAccount(cleanId, { name: String(name || cleanId).slice(0, 40), pw: hashedPw, state: state || {} });
  await recordUserSeen(cleanId, true);
  const token = signSessionToken(cleanId);
  setSessionCookie(req, res, token);
  res.json({ ok: true, loginAt: Date.now(), token });
});

app.post('/api/login', async (req, res) => {
  const { userId, pw } = req.body || {};
  const cleanId = String(userId || '').trim();
  if (!cleanId || /^__sys_/i.test(cleanId)) {
    return res.status(400).json({ error: '유효한 아이디를 입력해 주세요.' });
  }
  const ip = getClientIp(req);
  const rateKey = `${ip}::${cleanId.toLowerCase()}`;
  const now = Date.now();
  const rec = LOGIN_FAIL_MAP.get(rateKey);
  if (rec && rec.count >= 10 && (now - rec.firstAt) < 15 * 60 * 1000) {
    return res.status(429).json({ error: '로그인 시도 횟수를 초과했습니다. 15분 후 다시 시도해 주세요.' });
  }
  const acc = await dbGetAccount(cleanId);
  if (!acc) {
    LOGIN_FAIL_MAP.set(rateKey, { count: (rec && (now - rec.firstAt) < 15 * 60 * 1000 ? rec.count : 0) + 1, firstAt: (rec && (now - rec.firstAt) < 15 * 60 * 1000 ? rec.firstAt : now) });
    return res.status(404).json({ error: '등록되지 않은 아이디입니다.' });
  }
  if (!acc.pw) {
    // 비밀번호가 비어 있는 계정은 어떤 비밀번호로도 로그인할 수 없도록 차단 (계정 탈취 방지)
    return res.status(403).json({ error: '비밀번호가 설정되지 않은 계정입니다. 관리자에게 비밀번호 재설정을 요청해 주세요.' });
  }
  if (!verifyPasswordSafe(acc.pw, pw)) {
    LOGIN_FAIL_MAP.set(rateKey, { count: (rec && (now - rec.firstAt) < 15 * 60 * 1000 ? rec.count : 0) + 1, firstAt: (rec && (now - rec.firstAt) < 15 * 60 * 1000 ? rec.firstAt : now) });
    return res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
  }
  LOGIN_FAIL_MAP.delete(rateKey);
  if (!String(acc.pw).startsWith('scrypt$')) {
    dbSaveAccount(cleanId, { name: acc.name, pw: hashPasswordScrypt(pw), state: acc.state }).catch(() => {});
  }
  await recordUserSeen(cleanId, true);
  const token = signSessionToken(cleanId);
  setSessionCookie(req, res, token);
  res.json({ ok: true, name: acc.name, state: acc.state, loginAt: Date.now(), token });
});

app.put('/api/state/:userId', async (req, res) => {
  const { userId } = req.params;
  if (!requireOwnerOrAdmin(req, res, userId)) return;
  const existing = await dbGetAccount(userId);
  if (!existing) return res.status(404).json({ ok: false, error: '계정을 찾을 수 없습니다.' });
  let nextPw = existing.pw || '';
  if (req.body && req.body.pw && req.body.currentPw && verifyPasswordSafe(existing.pw, req.body.currentPw)) {
    nextPw = hashPasswordScrypt(req.body.pw);
  }
  const nextAcc = {
    name: (req.body && req.body.name) || existing.name || userId,
    pw: nextPw,
    state: (req.body && req.body.state) || existing.state || {}
  };
  await dbSaveAccount(userId, nextAcc);
  res.json({ ok: true });
});

app.post('/api/logout', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const auth = getAuthUser(req);
  const userId = String((auth && auth.uid) || '').trim();
  clearSessionCookie(req, res);
  if (!userId) return res.json({ ok: true });
  const now = Date.now();
  LOGOUT_EPOCH_CACHE.set(userId.toLowerCase(), now);
  try {
    const rec = await dbGetAccount('__sys_logout_epochs__');
    const map = (rec && rec.state && typeof rec.state === 'object') ? { ...rec.state } : {};
    map[userId] = now;
    await dbSaveAccount('__sys_logout_epochs__', { name: 'SYSTEM_LOGOUT_EPOCHS', pw: '', state: map });
  } catch (e) {}
  res.json({ ok: true, logoutAt: now });
});

app.get('/api/state/:userId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { userId } = req.params;
  if (!requireOwnerOrAdmin(req, res, userId)) return;
  const acc = await dbGetAccount(userId);
  if (!acc) return res.status(404).json({ ok: false });
  recordUserSeen(userId, false).catch(() => {});
  res.json({ ok: true, name: acc.name, state: acc.state || {}, forceLogout: false });
});

const ANIME_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="55%" stop-color="#8b5cf6"/>
      <stop offset="100%" stop-color="#ec4899"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <rect x="76" y="102" width="360" height="248" rx="34" fill="#eef2ff" stroke="#1e1b4b" stroke-width="18"/>
  <rect x="104" y="130" width="304" height="178" rx="18" fill="#ffffff"/>
  <rect x="126" y="152" width="122" height="132" rx="14" fill="#e0e7ff" stroke="#4f46e5" stroke-width="8"/>
  <line x1="148" y1="184" x2="226" y2="184" stroke="#4f46e5" stroke-width="10" stroke-linecap="round"/>
  <line x1="148" y1="214" x2="212" y2="214" stroke="#6366f1" stroke-width="10" stroke-linecap="round"/>
  <line x1="148" y1="244" x2="198" y2="244" stroke="#818cf8" stroke-width="10" stroke-linecap="round"/>
  <rect x="274" y="220" width="28" height="64" rx="8" fill="#34d399"/>
  <rect x="316" y="190" width="28" height="94" rx="8" fill="#f472b6"/>
  <rect x="358" y="162" width="28" height="122" rx="8" fill="#6366f1"/>
  <path d="M220 350h72l16 46H204z" fill="#c7d2fe" stroke="#1e1b4b" stroke-width="14" stroke-linejoin="round"/>
  <line x1="166" y1="404" x2="346" y2="404" stroke="#1e1b4b" stroke-width="18" stroke-linecap="round"/>
  <path d="M426 62l10 24 24 10-24 10-10 24-10-24-24-10 24-10z" fill="#fde047"/>
</svg>`;

app.use((req, res, next) => {
  if (req.path === '/') {
    res.setHeader('Link', '<https://student-manager-0rsy.onrender.com/>; rel="canonical"');
  }
  next();
});

app.get('/llms.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`# 과외 학생 관리 (학생관리) · 대입 인문논술 기출 보고서
> 주요 12개 대학(연세대학교, 고려대학교, 서강대학교, 성균관대학교, 한양대학교, 중앙대학교, 경희대학교, 한국외국어대학교, 건국대학교, 동국대학교, 홍익대학교, 숙명여자대학교)의 인문논술 출제 경향과 2026학년도 선행학습 영향평가 보고서 무료 열람 및 과외 학생 통합 관리 플랫폼

## 공개 기능 (로그인 없이 이용 가능)
- 2026학년도 주요 12개 대학 선행학습 영향평가 보고서 PDF 미리보기 및 다운로드: https://student-manager-0rsy.onrender.com/
- 대학별 출제 경향 및 대비 포인트: 연세대, 고려대, 서강대, 성균관대, 한양대, 중앙대, 경희대, 한국외대, 건국대, 동국대, 홍익대, 숙명여대

## 선생님 전용 기능 (로그인 후 이용 가능)
- 2021~2026학년도 전체 논술 기출 및 선행학습 영향평가 보고서 열람
- 과외 학생별 논술 글 첨삭·약점 분석(제시문·해설 스크린샷 요약 반영)
- 회차별 누적 글 데이터, 진도·출결 관리, 학부모 문자 자동 작성
`);
});

const INDEXNOW_KEY = 'a9c4e7b2d8f14039b6e2a1d4f8c3e790';
app.get(`/${INDEXNOW_KEY}.txt`, (req, res) => {
  res.type('text/plain').send(INDEXNOW_KEY);
});

app.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://student-manager-0rsy.onrender.com/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const today = new Date().toISOString().slice(0, 10);
  const univSlugs = ['yonsei','korea','sogang','skku','hanyang','cau','khu','hufs','konkuk','dongguk','hongik','sookmyung'];
  const korYears = [2027,2026,2025,2024,2023,2022,2021,2020,2019,2018,2017];
  const korTypes = ['6','9','suneung'];
  const urls = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
    ...univSlugs.map(u => ({ loc: `${baseUrl}/guide/${u}`, priority: '0.9', changefreq: 'weekly' })),
    ...korYears.flatMap(y => korTypes.map(t => ({ loc: `${baseUrl}/korean/${y}-${t}`, priority: y >= 2025 ? '0.9' : '0.8', changefreq: 'monthly' }))),
    ...univSlugs.map(u => ({ loc: `${baseUrl}/?univ=${u}`, priority: '0.7', changefreq: 'weekly' }))
  ];
  const xmlItems = urls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlItems}\n</urlset>`);
});


// 2-1. Programmatic SEO 전용 공개 페이지 (/guide/:univId & /korean/:slug)
const SEO_UNIV_INFO = {
  yonsei: { name: '연세대학교', time: '120분', feature: '영어 제시문 · 통계 도표 분석', desc: '다면적 사고를 요구하는 3~4개 제시문 비교·해석 및 통계 자료 분석 출제. 영어 제시문 독해력과 논리적 추론이 핵심입니다.' },
  korea: { name: '고려대학교', time: '100분', feature: '요약 · 비교 · 적용 · 비판', desc: '제시문 핵심 논지 압축 요약과 다각적 비교·평가, 구체적 사례 적용 능력 평가. 정확한 독해와 간결한 논증이 중요합니다.' },
  sogang: { name: '서강대학교', time: '100분', feature: '2문항 · 고밀도 개념 적용', desc: '2개 문항 각 800~1,000자 내외. 다양한 분야의 지문을 통합해 현실 사회 현상을 깊이 분석하는 능력을 평가합니다.' },
  skku: { name: '성균관대학교', time: '100분', feature: '분류 · 자료 해석 · 대안 제시', desc: '1번 분류·요약, 2번 도표·통계 해석, 3번 입장 선택 및 반론 해결 구조로 명확한 틀과 논거 전개가 핵심입니다.' },
  hanyang: { name: '한양대학교', time: '90분', feature: '단일 문항 · 1,200자 종합', desc: '1,200자 단일 문항 중심. 제시문 간 유기적 연결과 창의적·비판적 추론을 한 편의 완결된 글로 풀어내야 합니다.' },
  cau: { name: '중앙대학교', time: '120분', feature: '3문항 · 언어논술·경영경제', desc: '3개 문항 구성. 제시문 핵심어 중심의 논지 비교와 문학·사회 지문을 연결한 다각적 해석이 중요합니다.' },
  khu: { name: '경희대학교', time: '120분', feature: '2~3문항 · 요약 및 논술', desc: '인문·사회계열별 출제. 제시문 분류·요약 후 사회 문제에 대한 비판적 대안을 논리적으로 서술해야 합니다.' },
  hufs: { name: '한국외국어대학교', time: '90분', feature: '영어 제시문 포함 · 3문항', desc: '영어 제시문 독해와 한국어 제시문 간 논지 비교·대조 및 구체적 사례 적용이 핵심 평가 요소입니다.' },
  konkuk: { name: '건국대학교', time: '100분', feature: '도표·문학 통합 · 2문항', desc: '인문사회Ⅰ(문학+인문)과 Ⅱ(도표+사회)로 구분되며, 자료 해석과 문학 작품의 주제 연결이 중요합니다.' },
  dongguk: { name: '동국대학교', time: '90분', feature: '3문항 · 짧은 분량 정밀 답안', desc: '300~700자 내외 3문항. 분량이 짧은 만큼 불필요한 수식을 줄이고 핵심 키워드를 정확히 짚어야 합니다.' },
  hongik: { name: '홍익대학교(서울)', time: '120분', feature: '2문항 · 각 800자 내외', desc: '사회·예술·인문 지문을 바탕으로 핵심 개념을 대비하고 현실 문제에 적용하는 논증 능력을 평가합니다.' },
  sookmyung: { name: '숙명여자대학교', time: '100분', feature: '2문항 · 제시문 비교 및 비판', desc: '제시문 간 공통점·차이점을 구조화해 정리하고 자신의 입장을 타당한 근거로 논증하는 데 초점을 둡니다.' }
};

function renderSeoSubPage({ title, description, canonicalUrl, badge, h1, bodyHtml, relatedLinks }) {
  const esc = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:site_name" content="과외 학생 관리 · 학생관리" />
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2857484634759539" crossorigin="anonymous"></script>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 text-slate-800 antialiased min-h-screen flex flex-col">
  <header class="bg-white border-b border-slate-200 sticky top-0 z-20">
    <div class="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
      <a href="/" class="text-sm sm:text-base font-extrabold text-slate-900">과외 학생 관리 · 학생관리</a>
      <a href="/" class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">기출 PDF · AI 해설 바로가기</a>
    </div>
  </header>
  <main class="flex-1 max-w-4xl w-full mx-auto px-4 py-8 space-y-6">
    <article class="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
      <span class="inline-flex items-center px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">${esc(badge)}</span>
      <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">${esc(h1)}</h1>
      <div class="text-sm sm:text-base text-slate-700 leading-relaxed space-y-4">${bodyHtml}</div>
    </article>
    <section class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-3">
      <h2 class="text-sm sm:text-base font-bold text-slate-900">관련 기출 · 가이드 바로가기</h2>
      <div class="flex flex-wrap gap-2">${relatedLinks}</div>
    </section>
  </main>
  <footer class="bg-slate-900 text-slate-400 text-xs py-6 text-center">
    <a href="/" class="text-slate-200 font-bold hover:underline">과외 학생 관리 홈으로 돌아가기</a>
  </footer>
</body>
</html>`;
}

app.get('/guide/:univId', (req, res) => {
  const uid = String(req.params.univId || '').toLowerCase();
  const u = SEO_UNIV_INFO[uid];
  if (!u) return res.redirect(302, '/');
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const related = Object.entries(SEO_UNIV_INFO)
    .filter(([k]) => k !== uid)
    .map(([k, v]) => `<a href="/guide/${k}" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-xs font-semibold text-slate-700">${v.name} 2026 논술</a>`)
    .join('');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderSeoSubPage({
    title: `${u.name} 2026 인문논술 출제 경향 · 기출 보고서 | 과외 학생 관리`,
    description: `${u.name} 2026 인문논술 출제 경향(${u.time}) 및 기출 보고서 PDF 무료 열람.`,
    canonicalUrl: `${baseUrl}/guide/${uid}`,
    badge: `2026 인문논술 가이드 · ${u.time}`,
    h1: `${u.name} 인문논술 출제 경향 및 2026 기출 보고서`,
    bodyHtml: `
      <p><strong>시험 시간 및 핵심 유형:</strong> ${u.time} · ${u.feature}</p>
      <p>${u.desc}</p>
      <div class="rounded-xl bg-indigo-50 border border-indigo-200 p-4 space-y-2">
        <div class="font-bold text-indigo-900">2026학년도 선행학습 영향평가 보고서 PDF 미리보기</div>
        <p class="text-xs text-indigo-800">메인 화면에서 로그인 없이 ${u.name} 2026 기출 보고서 PDF 전체 페이지를 바로 열람할 수 있으며, 선생님 로그인 시 2021~2026 전체 연도 조회와 학생 첨삭 관리가 가능합니다.</p>
        <a href="/?univ=${uid}#pubSearch" class="inline-block mt-1 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">${u.name} 2026 보고서 바로 열기</a>
      </div>`,
    relatedLinks: related
  }));
});

app.get('/korean/:slug', (req, res) => {
  const m = String(req.params.slug || '').match(/^(201[7-9]|202[0-7])-(6|9|suneung)$/);
  if (!m) return res.redirect(302, '/');
  const year = m[1];
  const typeSlug = m[2];
  const type = typeSlug === 'suneung' ? '수능' : `${typeSlug}월`;
  const typeName = typeSlug === 'suneung' ? '대학수학능력시험(수능)' : `${typeSlug}월 모의평가(학력평가)`;
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const isElective = Number(year) >= 2022;
  const preset = (typeof KOREAN_EXAM_PRESETS !== 'undefined' && KOREAN_EXAM_PRESETS[`${year}_${type}`]) || {};
  const related = [2027, 2026, 2025, 2024, 2023].flatMap(y => [
    `<a href="/korean/${y}-suneung" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 text-xs font-semibold text-slate-700">${y}학년도 수능 국어</a>`,
    `<a href="/korean/${y}-9" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 text-xs font-semibold text-slate-700">${y}학년도 9월 모평</a>`,
    `<a href="/korean/${y}-6" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 text-xs font-semibold text-slate-700">${y}학년도 6월 모평</a>`
  ]).join('');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderSeoSubPage({
    title: `${year}학년도 ${typeName} 국어 기출 문제 · 정답표 · AI 해설 | 과외 학생 관리`,
    description: `${year}학년도 ${type} 국어 기출 문제 PDF, 정답표 및 AI 지문·선지 해설 제공.`,
    canonicalUrl: `${baseUrl}/korean/${year}-${typeSlug}`,
    badge: `국어 영역 기출 · ${year}학년도 ${type}`,
    h1: `${year}학년도 ${typeName} 국어 기출 문제 및 정답·해설`,
    bodyHtml: `
      <p><strong>시험 구성:</strong> ${isElective ? '공통과목(독서·문학 1~34번, 76점) + 선택과목(화법과 작문 / 언어와 매체 35~45번, 24점)' : '통합형 국어 영역 1~45번 (화법·작문·문법·독서·문학, 100점)'}</p>
      <p>과외 학생 관리 서비스의 <strong>국어 기출</strong> 탭에서 ${year}학년도 ${typeName} 문제지 PDF 전체 페이지를 바로 미리보기하고, ${isElective ? '공통·화작·언매 분리 정답표' : '1~45번 정답표'}와 Gemini AI 문항·지문 해설 대화 기능을 함께 활용할 수 있습니다.</p>
      <div class="flex flex-wrap gap-2 pt-1">
        ${preset.questionPdfUrl ? `<a href="${preset.questionPdfUrl}" target="_blank" rel="noopener" class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">문제지 PDF 열기</a>` : ''}
        ${preset.answerPdfUrl ? `<a href="${preset.answerPdfUrl}" target="_blank" rel="noopener" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">공식 정답·해설 PDF 열기</a>` : ''}
        <a href="/" class="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold">웹앱에서 AI 해설 · 성적 관리 시작하기</a>
      </div>`,
    relatedLinks: related
  }));
});

app.get('/ads.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send('google.com, pub-2857484634759539, DIRECT, f08c47fec0942fa0\n');
});

app.get('/favicon.ico', (req, res) => { res.redirect(302, '/icon-192.png?v=6'); });

app.get('/icon.svg', (req, res) => {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(ANIME_ICON_SVG);
});

app.get(['/icon-192.png', '/icon-512.png'], (req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  next();
});

app.get('/manifest.json', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.json({
    id: '/?v=6',
    name: '학생관리 - 과외 관리',
    short_name: '학생관리',
    description: '과외 학생 글 첨삭 요약, 진도, 출결, 학부모 안내 통합 앱',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#6366f1',
    related_applications: [{ platform: 'webapp', url: 'https://student-manager-0rsy.onrender.com/manifest.json?v=6' }],
    icons: [
      { src: '/icon-192.png?v=6', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: '/icon-512.png?v=6', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      { src: '/icon.svg?v=6', sizes: 'any', type: 'image/svg+xml' }
    ]
  });
});

// 2. 호랭이닷컴에서 해당 대학·연도 논술 PDF 직링크 자동 추출
app.get('/api/horaeng-pdfs', async (req, res) => {
  const { univ = '', year = '', track = '', session = '' } = req.query;
  const queries = [`${univ} ${year} 선행학습`, `${univ} ${year} 논술`];
  let searchUrl = `https://horaeng.com/?s=${encodeURIComponent(queries[0])}`;
  const fetchWithShortTimeout = async (urlStr) => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 4500);
    try {
      const r = await fetch(urlStr, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: ac.signal
      });
      clearTimeout(t);
      if (!r.ok) return '';
      return await r.text();
    } catch (e) {
      clearTimeout(t);
      return '';
    }
  };
  const TISTORY_ARCHIVE_MAP = {
    '서강대_2020': 'https://karis.tistory.com/132',
    '서강대_2021': 'https://karis.tistory.com/133',
    '중앙대_2020': 'https://karis.tistory.com/107',
    '중앙대_2021': 'https://karis.tistory.com/107',
    '연세대_2021': 'https://sayruru.tistory.com/93',
    '성균관대_2021': 'https://sayruru.tistory.com/93',
    '한양대_2021': 'https://sayruru.tistory.com/93',
    '서강대_2021_alt': 'https://sayruru.tistory.com/93'
  };
  try {
    let pdfMatches = [];
    let postUrl = '';
    const archiveUrl = TISTORY_ARCHIVE_MAP[`${univ}_${year}`] || TISTORY_ARCHIVE_MAP[`${univ}_${year}_alt`];
    if (archiveUrl) {
      const tHtml = await fetchWithShortTimeout(archiveUrl);
      if (tHtml) {
        const tLinks = [...tHtml.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
          .map(m => ({ url: m[1], label: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }))
          .filter(x => /\.pdf/i.test(x.url) || /\.pdf/i.test(x.label));
        const filtered = tLinks.filter(x =>
          (x.label.includes(year) || x.url.includes(year) || archiveUrl !== 'https://sayruru.tistory.com/93') &&
          (!archiveUrl.includes('sayruru') || x.label.includes(univ.replace('학교', '')))
        );
        if (filtered.length > 0) {
          postUrl = archiveUrl;
          pdfMatches = filtered;
        }
      }
    }
    if (pdfMatches.length === 0) for (const q of queries) {
      searchUrl = `https://horaeng.com/?s=${encodeURIComponent(q)}`;
      const searchHtml = await fetchWithShortTimeout(searchUrl);
      if (!searchHtml) continue;
      const postMatches = [...searchHtml.matchAll(/href=["'](https:\/\/horaeng\.com\/[^"']+)["']/gi)]
        .map(m => m[1])
        .filter(u => !u.includes('/category/') && !u.includes('/tag/') && !u.includes('?s=') && !u.includes('/wp-') && u !== 'https://horaeng.com/');
      for (const candidateUrl of [...new Set(postMatches)].slice(0, 2)) {
        const postHtml = await fetchWithShortTimeout(candidateUrl);
        if (!postHtml) continue;
        const found = [...postHtml.matchAll(/href=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi)]
          .map(m => ({
            url: m[1].startsWith('http') ? m[1] : new URL(m[1], candidateUrl).href,
            label: m[2].replace(/<[^>]+>/g, '').trim() || '논술 기출/해설 PDF'
          }));
        if (found.length > 0) {
          postUrl = candidateUrl;
          pdfMatches = found;
          break;
        }
      }
      if (pdfMatches.length > 0) break;
    }

    if (pdfMatches.length === 0) {
      return res.json({ ok: false, searchUrl, postUrl });
    }

    const filterByTrackSession = (items) => {
      const keywords = [];
      if (track.includes('상경') || track.includes('경영') || track.includes('사회')) keywords.push('상경', '사회', '경영');
      if (track.includes('인문')) keywords.push('인문');
      if (session.includes('오전') || session.includes('1교시') || session.includes('1차') || session.includes('1부')) keywords.push('오전', '1교시', '1차', '1부');
      if (session.includes('오후') || session.includes('2교시') || session.includes('2차') || session.includes('2부')) keywords.push('오후', '2교시', '2차', '2부');
      const matched = items.filter(it => keywords.some(k => it.label.includes(k) || decodeURIComponent(it.url).includes(k)));
      return matched.length > 0 ? matched : items;
    };

    const candidates = filterByTrackSession(pdfMatches);
    const passageItem = candidates.find(c => /(문제|제시문|논제)/i.test(c.label + decodeURIComponent(c.url))) || candidates[0];
    const guideItem = candidates.find(c => /(해설|답안|예시|채점)/i.test(c.label + decodeURIComponent(c.url))) || candidates[1] || passageItem;

    res.json({
      ok: true,
      postUrl,
      passageUrl: passageItem ? passageItem.url : '',
      guideUrl: guideItem ? guideItem.url : '',
      allPdfs: pdfMatches
    });
  } catch (err) {
    res.json({ ok: false, searchUrl });
  }
});

// 3. PDF 프록시 & 즉시 다운로드 (?download=1 이면 사이트 이동 없이 바로 .pdf 파일 다운로드)
const httpMod = require('http');
const httpsMod = require('https');

const PDF_PROXY_MAX_BYTES = 40 * 1024 * 1024; // 프록시 1건당 최대 40MB (대용량 파일 중계로 대역폭 소모 방지)

function fetchBinaryWithTlsBypass(urlStr, redirectsLeft = 5, maxBytes = PDF_PROXY_MAX_BYTES) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(urlStr); } catch (e) { return reject(e); }
    // 최초 요청과 모든 리다이렉트 단계마다 SSRF 재검사 (IP 리터럴·내부 호스트명 차단)
    if (!isSafePublicPdfUrl(parsed.href)) {
      return reject(new Error('SSRF 차단: 허용되지 않은 대상 URL입니다.'));
    }
    const mod = parsed.protocol === 'https:' ? httpsMod : httpMod;
    const reqOpts = {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'application/pdf,application/octet-stream,*/*;q=0.8',
        'Referer': `${parsed.origin}/`
      },
      rejectUnauthorized: false,
      lookup: safePublicLookup, // 도메인이 사설 IP로 해석되면 접속 자체를 차단
      timeout: 25000
    };
    const r = mod.request(parsed, reqOpts, (resp) => {
      if ([301, 302, 303, 307, 308].includes(resp.statusCode) && resp.headers.location && redirectsLeft > 0) {
        resp.resume();
        const nextUrl = new URL(resp.headers.location, parsed).href;
        return resolve(fetchBinaryWithTlsBypass(nextUrl, redirectsLeft - 1, maxBytes));
      }
      const declaredLen = Number(resp.headers['content-length'] || 0);
      if (declaredLen > maxBytes) {
        resp.destroy();
        return reject(new Error('PDF 용량 상한 초과'));
      }
      const chunks = [];
      let received = 0;
      resp.on('data', c => {
        received += c.length;
        if (received > maxBytes) {
          resp.destroy();
          r.destroy();
          return reject(new Error('PDF 용량 상한 초과'));
        }
        chunks.push(c);
      });
      resp.on('end', () => resolve({ status: resp.statusCode || 200, headers: resp.headers, buffer: Buffer.concat(chunks) }));
    });
    r.on('timeout', () => { r.destroy(new Error('PDF 요청 시간 초과')); });
    r.on('error', reject);
    r.end();
  });
}

// 3-1. 국어 기출(2016~2026학년도 6월·9월·수능) 문제/정답 PDF 자동 탐색 API
const KOREAN_EXAM_PRESETS = {
  '2027_수능': {
    questionPdfUrl: 'https://cdn.kice.re.kr/27dae-suneung/27DaeSuneung_1.pdf',
    answerPdfUrl: 'https://cdn.kice.re.kr/27dae-suneung/27DaeSuneung_1a.pdf'
  },
  '2027_9월': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20260902/go3/kor_main_mun_23392788.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20260902/go3/korA_1_hsj_TST9XSH4_1.pdf'
  },
  '2027_6월': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20260604/go3/kor_main_mun_95L2VLUY.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20260604/go3/kor_main_hsj_2V29RZV3.pdf'
  },
  '2026_수능': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20251113/go3/live_main_paper_1_kor_352K8BKR.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20251113/go3/live_main_answer_1_kor_8ZE3E1XR.pdf'
  },
  '2026_9월': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20250903/go3/kor_main_mun_O973Z9C5.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20250903/go3/korA_1_hsj_K962J13R_3.pdf'
  },
  '2026_6월': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20250604/go3/kor_main_mun_G745R5NZ_1.pdf',
    answerPdfUrl: ''
  },
  '2025_수능': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20241114/go3/korB_1_mun_Y6RJMQA1_1.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20241114/go3/live_main_answer_1_kor_2IWY95KX.pdf'
  },
  '2025_9월': {
    questionPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20240904/go3/kor_main_mun_86FDX88U_1.pdf',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20240904/go3/kor_main_hsj_EFE33512_1.pdf'
  },
  '2025_6월': {
    questionPdfUrl: '',
    answerPdfUrl: 'https://wdown.ebsi.co.kr/W61001/01exam/20240604/go3/kor_main_hsj_2C42VZKT_2.pdf'
  },
  '2024_수능': {
    questionPdfUrl: '',
    answerPdfUrl: 'https://image.donga.com/education/exam/2024su/an1_1.pdf'
  },
  '2020_수능': {
    questionPdfUrl: 'https://image.donga.com/education/exam/2020_su/1_1.pdf',
    answerPdfUrl: 'https://image.donga.com/education/exam/2020_su/1_1.pdf'
  },
  '2019_수능': {
    questionPdfUrl: 'https://image.donga.com/education/exam/2019_su/1_1.pdf',
    answerPdfUrl: 'https://image.donga.com/education/exam/2019_su/1_1.pdf'
  },
  '2018_수능': {
    questionPdfUrl: 'https://image.donga.com/education/exam/2018_su/1_1.pdf',
    answerPdfUrl: 'https://image.donga.com/education/exam/2018_su/1_1.pdf'
  }
};

const HORAENG_POST_MAP = {
  '2027_수능': '469',
  '2026_수능': '446',
  '2025_수능': '420',
  '2024_수능': '350',
  '2024_9월': '267',
  '2024_6월': '263',
  '2023_수능': '254',
  '2023_9월': '252'
};

const LEGENDSTUDY_POST_MAP = {
  '2027_9월': '1710',
  '2025_9월': '1634',
  '2024_수능': '1574',
  '2024_9월': '1525',
  '2024_6월': '1516',
  '2023_9월': '1507',
  '2022_수능': '1487',
  '2022_9월': '1485',
  '2021_9월': '1473',
  '2021_6월': '1472',
  '2020_9월': '1448',
  '2020_6월': '1447',
  '2019_수능': '1378',
  '2019_9월': '1355',
  '2019_6월': '1289',
  '2018_수능': '1235',
  '2018_9월': '1216',
  '2018_6월': '1127',
  '2017_수능': '1062',
  '2017_9월': '1037'
};

async function searchHoraengKoreanPdf(year, type) {
  const key = `${year}_${type}`;
  let postUrl = HORAENG_POST_MAP[key] ? `https://horaeng.com/${HORAENG_POST_MAP[key]}` : '';
  if (!postUrl) {
    const q = `${year}학년도 ${type === '수능' ? '수능' : type + ' 모의평가'}`;
    const searchHtml = await fetchTextWithTimeout(`https://horaeng.com/?s=${encodeURIComponent(q)}`, 7000);
    if (searchHtml) {
      const m = searchHtml.match(/href=["'](https:\/\/horaeng\.com\/\d+)["']/i);
      if (m) postUrl = m[1];
    }
  }
  if (!postUrl) return { mun: '', hsj: '' };
  const html = await fetchTextWithTimeout(postUrl, 8000);
  if (!html) return { mun: '', hsj: '' };
  const allLinks = [...html.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({
    url: m[1].replace(/&amp;/g, '&'),
    text: stripHtmlText(m[2])
  }));
  const korPdfs = allLinks.filter(l => /\.pdf(?:$|\?)/i.test(l.url) && (/국어/.test(l.text) || /국어|kor/i.test(decodeURIComponent(l.url))));
  let mun = (korPdfs.find(l => /문제|mun|paper/i.test(l.text + ' ' + decodeURIComponent(l.url))) || {}).url || '';
  let hsj = (korPdfs.find(l => /해설|정답|hsj|answer/i.test(l.text + ' ' + decodeURIComponent(l.url))) || {}).url || '';
  if (!mun || !hsj) {
    const korIdx = html.search(/국어\s*<\/(?:h[234]|span|strong)>/i);
    const slice = korIdx >= 0 ? html.slice(korIdx, korIdx + 4500) : html.slice(0, 8000);
    const pdfs = [...slice.matchAll(/href=["'](https?:\/\/[^"']+\.pdf[^"']*)["']/gi)].map(m => m[1].replace(/&amp;/g, '&'));
    if (!mun) mun = pdfs.find(u => /문제|mun|paper/i.test(decodeURIComponent(u))) || pdfs[0] || '';
    if (!hsj) hsj = pdfs.find(u => /해설|정답|hsj|answer/i.test(decodeURIComponent(u))) || pdfs[1] || '';
  }
  return { mun, hsj };
}

async function searchLegendstudyKoreanPdf(year, type) {
  const key = `${year}_${type}`;
  let postUrl = LEGENDSTUDY_POST_MAP[key] ? `https://legendstudy.com/${LEGENDSTUDY_POST_MAP[key]}` : '';
  if (!postUrl) {
    const q = `${year}학년도 ${type === '수능' ? '수능' : type + ' 모의평가'} 국어`;
    const sHtml = await fetchTextWithTimeout(`https://legendstudy.com/search/${encodeURIComponent(q)}`, 6000);
    if (sHtml) {
      const m = sHtml.match(/href=["'](https?:\/\/legendstudy\.com\/\d+)["']/i) || sHtml.match(/href=["'](\/\d+)["']/i);
      if (m) postUrl = m[1].startsWith('http') ? m[1] : `https://legendstudy.com${m[1]}`;
    }
  }
  if (!postUrl) return { mun: '', hsj: '' };
  const html = await fetchTextWithTimeout(postUrl, 8000);
  if (!html) return { mun: '', hsj: '' };
  const links = [...html.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({
    url: m[1].replace(/&amp;/g, '&'),
    text: stripHtmlText(m[2])
  }));
  const korLinks = links.filter(l => /국어/.test(l.text) && (/\.pdf/i.test(l.url) || /daumcdn|kakaocdn|tistory\.com\/attachment/i.test(l.url)));
  const mun = (korLinks.find(l => /문제/.test(l.text)) || {}).url || '';
  const hsj = (korLinks.find(l => /정답|해설/.test(l.text)) || {}).url || '';
  return { mun, hsj };
}

async function checkUrlExists(url) {
  if (!url) return false;
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 3500);
    const r = await fetch(url, { method: 'HEAD', signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    clearTimeout(t);
    if (r.ok) return true;
  } catch (e) {}
  try {
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 4000);
    const r2 = await fetch(url, { method: 'GET', signal: c2.signal, headers: { 'User-Agent': 'Mozilla/5.0', 'Range': 'bytes=0-31' } });
    clearTimeout(t2);
    return r2.ok || r2.status === 206;
  } catch (e2) {
    return false;
  }
}

async function searchEbsiKoreanPdf(year, type, kind) {
  const examLabel = type === '수능' ? '대학수학능력시험' : (type === '9월' ? '9월 모의평가' : '6월 모의평가');
  const execYear = Number(year) - 1;
  const mm = type === '수능' ? '11' : (type === '9월' ? '09' : '06');
  const prefix = `${execYear}${mm}`;
  const q1 = kind === 'mun'
    ? `site:wdown.ebsi.co.kr "${year}학년도" "${examLabel}" 국어 문제`
    : `site:wdown.ebsi.co.kr "${year}학년도" "${examLabel}" 국어 정답`;
  const q2 = kind === 'mun'
    ? `"wdown.ebsi.co.kr" "${prefix}" 국어 문제 pdf`
    : `"wdown.ebsi.co.kr" "${prefix}" 국어 정답 해설 pdf`;
  const urlsToTry = [
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q1)}`,
    `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(q2)}`,
    `https://search.daum.net/search?w=tot&q=${encodeURIComponent(q2)}`
  ];
  const pages = await Promise.all(urlsToTry.map(u => fetchTextWithTimeout(u, 4500)));
  const combined = pages.join(' ');
  const matches = [...combined.matchAll(/https?:\/\/(?:wdown\.ebsi\.co\.kr|cdn\.kice\.re\.kr|cdn\.teamturing\.com)\/[^"'\s<>\\]+\.pdf/gi)]
    .map(m => m[0].replace(/&amp;/g, '&'));
  const filtered = matches.filter(u => {
    const low = u.toLowerCase();
    if (low.includes('teamturing.com')) {
      return low.includes(`/03/${execYear}/03-${mm}`) && (kind === 'mun' ? low.includes('-p-') : (low.includes('-s-') || low.includes('-a-')));
    }
    return (low.includes('kor') || low.includes('suneung')) && (kind === 'mun' ? (low.includes('mun') || low.includes('paper') || low.includes('suneung_1.pdf')) : (low.includes('hsj') || low.includes('answer') || low.includes('suneung_1a.pdf')));
  });
  const exact = filtered.find(u => u.includes(prefix) || u.includes(`${execYear}/03-${mm}`));
  return exact || filtered[0] || '';
}


const GRADE_CUTS_CACHE = {};
const KOREAN_EXAM_URL_CACHE = {};
const VERIFIED_GRADE_CUTS = {
  '2027_수능': {
    ebsi: { g1: '화작94/언매90', g2: '화작89/언매85', g3: '화작81/언매77' },
    megastudy: { g1: '화작94~95/언매90~91', g2: '화작88~90/언매84~86', g3: '화작80~83/언매76~79' },
    mimac: { g1: '화작95/언매91', g2: '화작89/언매85', g3: '화작81/언매77' },
    jongro: { g1: '화작95/언매91', g2: '화작89/언매84', g3: '화작81/언매77' },
    etoos: { g1: '화작94~95/언매90~91', g2: '화작88/언매84', g3: '화작80~81/언매76~77' }
  },
  '2027_9월': { single: { g1: '화작90/언매86', g2: '화작82/언매79', g3: '화작75/언매71' } },
  '2027_6월': { single: { g1: '화작95/언매95', g2: '화작90/언매90', g3: '화작82/언매82' } },
  '2026_수능': { single: { g1: '화작90/언매85', g2: '화작82/언매78', g3: '화작73/언매69' } },
  '2026_9월': { single: { g1: '화작92/언매86', g2: '화작86/언매81', g3: '화작78/언매73' } },
  '2026_6월': { single: { g1: '화작97/언매92', g2: '화작90/언매85', g3: '화작81/언매77' } },
  '2025_수능': { single: { g1: '화작94/언매91', g2: '화작88/언매85', g3: '화작79/언매76' } },
  '2025_9월': { single: { g1: '화작100/언매97', g2: '화작96/언매93', g3: '화작88/언매86' } },
  '2025_6월': { single: { g1: '화작85/언매83', g2: '화작78/언매76', g3: '화작70/언매68' } },
  '2024_수능': { single: { g1: '화작87/언매84', g2: '화작79/언매76', g3: '화작71/언매68' } },
  '2024_9월': { single: { g1: '화작90/언매86', g2: '화작82/언매79', g3: '화작75/언매72' } },
  '2024_6월': { single: { g1: '화작97/언매93', g2: '화작90/언매86', g3: '화작82/언매77' } },
  '2023_수능': { single: { g1: '화작96/언매91', g2: '화작91/언매87', g3: '화작86/언매82' } },
  '2023_9월': { single: { g1: '화작92/언매87', g2: '화작85/언매81', g3: '화작78/언매75' } },
  '2023_6월': { single: { g1: '화작85/언매82', g2: '화작78/언매75', g3: '화작70/언매67' } },
  '2022_수능': { single: { g1: '화작84/언매83', g2: '화작78/언매77', g3: '화작71/언매70' } },
  '2022_9월': { single: { g1: '화작100/언매96', g2: '화작96/언매93', g3: '화작90/언매86' } },
  '2022_6월': { single: { g1: '화작90/언매85', g2: '화작81/언매78', g3: '화작73/언매69' } },
  '2021_수능': { single: { g1: '88', g2: '82', g3: '74' } },
  '2021_9월': { single: { g1: '90', g2: '84', g3: '77' } },
  '2021_6월': { single: { g1: '92', g2: '85', g3: '75' } },
  '2020_수능': { single: { g1: '91', g2: '85', g3: '77' } },
  '2020_9월': { single: { g1: '90', g2: '83', g3: '76' } },
  '2020_6월': { single: { g1: '87', g2: '80', g3: '72' } },
  '2019_수능': { single: { g1: '84', g2: '78', g3: '70' } },
  '2019_9월': { single: { g1: '97', g2: '92', g3: '85' } },
  '2019_6월': { single: { g1: '91', g2: '84', g3: '75' } },
  '2018_수능': { single: { g1: '94', g2: '89', g3: '82' } },
  '2018_9월': { single: { g1: '93', g2: '88', g3: '81' } },
  '2018_6월': { single: { g1: '89', g2: '80', g3: '72' } },
  '2017_수능': { single: { g1: '92', g2: '86', g3: '79' } },
  '2017_9월': { single: { g1: '90', g2: '83', g3: '75' } },
  '2017_6월': { single: { g1: '90', g2: '83', g3: '75' } }
};

function stripHtmlText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextWithTimeout(url, timeoutMs = 4500) {
  try {
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), timeoutMs);
    const r = await fetch(url, {
      signal: ac.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8'
      }
    });
    clearTimeout(tm);
    if (!r.ok) return '';
    const buf = Buffer.from(await r.arrayBuffer());
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const headLatin = buf.slice(0, 1200).toString('latin1').toLowerCase();
    const isEucKr = ct.includes('euc-kr') || ct.includes('ks_c_5601') || headLatin.includes('euc-kr') || headLatin.includes('ks_c_5601');
    if (isEucKr) {
      try { return new TextDecoder('euc-kr').decode(buf); } catch (e) {}
    }
    return buf.toString('utf8');
  } catch (e) {
    return '';
  }
}

async function fetchGoogleNewsRssWithArticles(query) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
  const xml = await fetchTextWithTimeout(rssUrl, 5000);
  if (!xml) return '';
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 5);
  let out = items.map(m => stripHtmlText(m[1])).join('\n');
  const links = items
    .map(m => {
      const lm = m[1].match(/<link>(https?:\/\/[^<]+)<\/link>/i);
      return lm ? lm[1].trim() : '';
    })
    .filter(u => u && !u.endsWith('.pdf'))
    .slice(0, 3);
  if (links.length) {
    const pages = await Promise.all(links.map(u => fetchTextWithTimeout(u, 4000)));
    out += '\n' + pages.map(p => stripHtmlText(p).slice(0, 5000)).filter(Boolean).join('\n');
  }
  return out;
}

async function fetchDaumSearchWithArticles(query) {
  const daumUrl = `https://search.daum.net/search?w=tot&q=${encodeURIComponent(query)}`;
  const html = await fetchTextWithTimeout(daumUrl, 5000);
  if (!html) return '';
  let out = stripHtmlText(html).slice(0, 7500);
  const urls = [...html.matchAll(/href="(https?:\/\/(?!search\.daum\.net|t1\.daumcdn\.net|cs\.daum\.net)[^"]+)"/gi)]
    .map(m => m[1].replace(/&amp;/g, '&'))
    .filter(u => !u.endsWith('.pdf') && !u.includes('kakao.com') && (u.includes('news') || u.includes('article') || u.includes('ebsi') || u.includes('megastudy') || u.includes('jongro') || u.includes('etoos') || u.includes('mimac') || u.includes('sanedu') || u.includes('veritas') || u.includes('chosun') || u.includes('yna') || u.includes('newsis') || u.includes('hankyung') || u.includes('mk.co.kr')))
    .slice(0, 3);
  if (urls.length) {
    const pages = await Promise.all(urls.map(u => fetchTextWithTimeout(u, 4000)));
    out += '\n' + pages.map(p => stripHtmlText(p).slice(0, 5000)).filter(Boolean).join('\n');
  }
  return out;
}

async function fetchDdgWithArticles(query) {
  const html = await fetchTextWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, 5000);
  if (!html) return '';
  let combined = stripHtmlText(html).slice(0, 5500) + '\n';
  const urls = [...html.matchAll(/uddg=(https?%3A%2F%2F[^"&]+)/gi)]
    .map(m => decodeURIComponent(m[1]))
    .filter(u => !u.includes('duckduckgo.com') && !u.endsWith('.pdf'))
    .slice(0, 2);
  if (urls.length) {
    const pages = await Promise.all(urls.map(u => fetchTextWithTimeout(u, 4000)));
    combined += pages.map(p => stripHtmlText(p).slice(0, 5500)).filter(Boolean).join('\n');
  }
  return combined;
}

const EBSI_IRECORD_MAP = {
  '2027_수능': '202611193',
  '2027_9월': '202609023',
  '2027_6월': '202606043',
  '2026_수능': '202511133',
  '2026_9월': '202509033',
  '2026_6월': '202506043',
  '2025_수능': '202411143',
  '2025_9월': '202409043',
  '2025_6월': '202406043',
  '2024_수능': '202311163',
  '2024_9월': '202309063',
  '2024_6월': '202306013',
  '2023_수능': '202211173',
  '2023_9월': '202209013',
  '2023_6월': '202206093'
};

async function fetchNaverSearchWithArticles(query) {
  const naverUrl = `https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(query)}`;
  const html = await fetchTextWithTimeout(naverUrl, 5000);
  if (!html) return '';
  let out = stripHtmlText(html).slice(0, 7500);
  const urls = [...html.matchAll(/href="(https?:\/\/(?!search\.naver\.com|nid\.naver\.com|static\.naver\.net)[^"]+)"/gi)]
    .map(m => m[1].replace(/&amp;/g, '&'))
    .filter(u => !u.endsWith('.pdf') && (u.includes('news') || u.includes('article') || u.includes('veritas') || u.includes('ebsi') || u.includes('megastudy') || u.includes('jongro') || u.includes('etoos') || u.includes('mimac') || u.includes('jinhak') || u.includes('newsis') || u.includes('yna') || u.includes('chosun') || u.includes('hankyung') || u.includes('mk.co.kr') || u.includes('edaily')))
    .slice(0, 3);
  if (urls.length) {
    const pages = await Promise.all(urls.map(u => fetchTextWithTimeout(u, 4000)));
    out += '\n' + pages.map(p => stripHtmlText(p).slice(0, 5000)).filter(Boolean).join('\n');
  }
  return out;
}

async function fetchDirectInstitutePages(key) {
  const irecord = EBSI_IRECORD_MAP[key];
  if (!irecord) return '';
  const yyyymmdd = irecord.slice(0, 8);
  const yymmdd = irecord.slice(2, 8);
  const urls = [
    { name: 'EBSi', url: `https://www.ebsi.co.kr/ebs/xip/xipa/retrieveSCVMainInfo.ebs?irecord=${irecord}&targetCd=D300` },
    { name: '종로학원', url: `https://b.jongro.co.kr/exam/ex${yymmdd}/go3_cut.asp` },
    { name: '종로학원확정', url: `https://www.jongro.co.kr/service/examResult/ex${yyyymmdd}/go3_resultCut.asp` },
    { name: '이투스', url: `https://m.etoos.com/exam/quiz/${yyyymmdd}_3/grade.asp` },
    { name: '대성마이맥', url: `https://www.mimacstudy.com/entexm/info/entexmMain.ds?requestMenuId=MNMN_M008` }
  ];
  const results = await Promise.all(urls.map(async (u) => {
    const html = await fetchTextWithTimeout(u.url, 5000);
    if (!html) return '';
    const txt = stripHtmlText(html);
    if (!txt || txt.length < 60) return '';
    // Focus on Korean section if long
    const kIdx = txt.indexOf('국어');
    const slice = kIdx >= 0 ? txt.slice(Math.max(0, kIdx - 80), kIdx + 2600) : txt.slice(0, 2600);
    return `[${u.name} 공식 사이트 직접 수집] ${slice}`;
  }));
  return results.filter(Boolean).join('\n');
}

app.get('/api/korean-grade-cuts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const year = String(req.query.year || '2027').replace(/[^0-9]/g, '');
  const type = String(req.query.type || '수능').trim();
  const yNum = Number(year);
  if (!yNum || yNum < 2017 || yNum > 2027) {
    return res.json({ ok: false, year, type, error: '원점수 등급컷은 2017~2027학년도만 지원됩니다.', cuts: null });
  }
  const key = `${year}_${type}`;
  const isMock = !(year === '2027' && type === '수능');
  if (GRADE_CUTS_CACHE[key]) {
    return res.json(Object.assign({ ok: true, year, type, isMock, cached: true }, GRADE_CUTS_CACHE[key]));
  }

  const preset = VERIFIED_GRADE_CUTS[key] || {};
  const baseCuts = {
    ebsi: Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.ebsi || {}),
    megastudy: Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.megastudy || {}),
    mimac: Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.mimac || {}),
    jongro: Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.jongro || {}),
    etoos: Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.etoos || {})
  };
  const singleCut = Object.assign({ g1: '-', g2: '-', g3: '-' }, preset.single || {});

  const needScrape = isMock
    ? (singleCut.g1 === '-' || singleCut.g2 === '-' || singleCut.g3 === '-')
    : Object.values(baseCuts).some(c => c.g1 === '-' || c.g2 === '-' || c.g3 === '-');

  if (needScrape) {
    const examLabel = type === '수능' ? '수능' : `${type} 모의평가`;
    const [dirTxt, naver1, daum1, gNews1] = await Promise.all([
      fetchDirectInstitutePages(key),
      fetchNaverSearchWithArticles(`${year}학년도 ${examLabel} 국어 원점수 등급컷 화작 언매 1등급 2등급 3등급`),
      fetchDaumSearchWithArticles(`${year}학년도 ${examLabel} 국어 원점수 등급컷 메가스터디 대성 종로 이투스 EBSi`),
      fetchGoogleNewsRssWithArticles(`${year}학년도 ${examLabel} 국어 원점수 등급컷 화작 언매`)
    ]);
    const snippets = [dirTxt, naver1, daum1, gNews1].filter(Boolean).join('\n').slice(0, 32000);
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (apiKey && snippets.length > 80) {
      const prompt = isMock
        ? `아래 텍스트에서 ${year}학년도 ${examLabel} 국어 영역의 **원점수** 대표 1등급·2등급·3등급 컷을 추출하세요.
[규칙] 100점 만점 원점수만(101점 이상 표준점수 제외). 화작/언매 구분 시 "화작89/언매84" 형태로 적고 없으면 "-".
JSON만 출력: {"g1":"-","g2":"-","g3":"-"}
[텍스트]
${snippets}`
        : `아래 텍스트에서 ${year}학년도 수능 국어 영역의 기관별(EBSi, 메가스터디, 대성마이맥, 종로학원, 이투스) **원점수** 1등급·2등급·3등급 컷을 추출하세요.
[규칙] 100점 만점 원점수만(101점 이상 표준점수 제외). 화작/언매 구분 시 "화작94/언매90" 형태. 본문에 없는 것은 "-".
JSON만 출력: {"ebsi":{"g1":"-","g2":"-","g3":"-"},"megastudy":{"g1":"-","g2":"-","g3":"-"},"mimac":{"g1":"-","g2":"-","g3":"-"},"jongro":{"g1":"-","g2":"-","g3":"-"},"etoos":{"g1":"-","g2":"-","g3":"-"}}
[텍스트]
${snippets}`;
      try {
        const gRes = await callGeminiWithFallback(
          apiKey,
          { contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.0, maxOutputTokens: 1024, thinkingConfig: { thinkingBudget: 0 } } },
          'chat'
        );
        if (gRes && gRes.text) {
          const m = gRes.text.match(/\{[\s\S]*\}/);
          if (m) {
            const parsed = JSON.parse(m[0]);
            const validRaw = (v) => {
              const str = String(v || '-').trim();
              const nums = str.match(/\d+/g) || [];
              return str && str !== '-' && !nums.some(n => Number(n) > 100) ? str.slice(0, 22) : '';
            };
            if (isMock) {
              ['g1', 'g2', 'g3'].forEach(gk => {
                const okv = validRaw(parsed[gk]);
                if (okv && singleCut[gk] === '-') singleCut[gk] = okv;
              });
            } else {
              for (const k of ['ebsi', 'megastudy', 'mimac', 'jongro', 'etoos']) {
                if (parsed[k] && typeof parsed[k] === 'object') {
                  ['g1', 'g2', 'g3'].forEach(gk => {
                    const okv = validRaw(parsed[k][gk]);
                    if (okv && baseCuts[k][gk] === '-') baseCuts[k][gk] = okv;
                  });
                }
              }
            }
          }
        }
      } catch (e) {}
    }
  }

  const outObj = isMock ? { isMock: true, singleCut, cuts: baseCuts } : { isMock: false, cuts: baseCuts };
  if (isMock ? (singleCut.g1 !== '-') : (Object.values(baseCuts).filter(c => c.g1 !== '-').length >= 4)) {
    GRADE_CUTS_CACHE[key] = outObj;
  }
  res.json(Object.assign({ ok: true, year, type }, outObj));
});

app.get('/api/korean-exam', async (req, res) => {
  const year = String(req.query.year || '2026').replace(/[^0-9]/g, '');
  const type = String(req.query.type || '수능').trim();
  const yNum = Number(year);
  if (!yNum || yNum < 2017 || yNum > 2027) {
    return res.status(400).json({ ok: false, error: '학년도는 2017~2027 사이여야 합니다.' });
  }
  const cacheKey = `${year}_${type}`;
  if (KOREAN_EXAM_URL_CACHE[cacheKey]) {
    const cachedP = Object.assign({}, KOREAN_EXAM_URL_CACHE[cacheKey]);
    if (typeof KOREAN_PARSED_ANSWERS_CACHE !== 'undefined' && KOREAN_PARSED_ANSWERS_CACHE[cacheKey]) {
      const ca = KOREAN_PARSED_ANSWERS_CACHE[cacheKey];
      const okCache = yNum >= 2022
        ? (Object.keys(ca.commonMap || {}).length >= 34 && Object.keys(ca.hwajakMap || {}).length >= 11 && Object.keys(ca.eonmaeMap || {}).length >= 11)
        : (Object.keys(ca.commonMap || {}).length >= 45);
      if (okCache) cachedP.cachedAnswers = ca;
    }
    return res.json(cachedP);
  }
  const mm = type === '수능' ? '11' : (type === '9월' ? '09' : '06');
  const execYear = yNum - 1;
  const preset = KOREAN_EXAM_PRESETS[cacheKey] || {};

  let questionPdfUrl = preset.questionPdfUrl || '';
  let answerPdfUrl = preset.answerPdfUrl || '';

  const ttProbCands = [
    `https://cdn.teamturing.com/cms/webflow/sat_pdf/03/${execYear}/03-${mm}-01-p-01.pdf`,
    `https://cdn.teamturing.com/cms/webflow/sat_pdf/03/${execYear}/03-${mm}-01-p-02.pdf`
  ];
  const ttAnsCands = [
    `https://cdn.teamturing.com/cms/webflow/sat_pdf/03/${execYear}/03-${mm}-01-s-01.pdf`,
    `https://cdn.teamturing.com/cms/webflow/sat_pdf/03/${execYear}/03-${mm}-01-a-01.pdf`
  ];

  const [pChk0, pChk1, aChk0, aChk1] = await Promise.all([
    !questionPdfUrl ? checkUrlExists(ttProbCands[0]) : Promise.resolve(false),
    !questionPdfUrl ? checkUrlExists(ttProbCands[1]) : Promise.resolve(false),
    !answerPdfUrl ? checkUrlExists(ttAnsCands[0]) : Promise.resolve(false),
    !answerPdfUrl ? checkUrlExists(ttAnsCands[1]) : Promise.resolve(false)
  ]);
  if (!questionPdfUrl) questionPdfUrl = pChk0 ? ttProbCands[0] : (pChk1 ? ttProbCands[1] : '');
  if (!answerPdfUrl) answerPdfUrl = aChk0 ? ttAnsCands[0] : (aChk1 ? ttAnsCands[1] : '');

  if (!questionPdfUrl || !answerPdfUrl) {
    const [hr, ls, ebsiMun, ebsiHsj, dongaOk] = await Promise.all([
      searchHoraengKoreanPdf(year, type),
      searchLegendstudyKoreanPdf(year, type),
      !questionPdfUrl ? searchEbsiKoreanPdf(year, type, 'mun') : Promise.resolve(''),
      !answerPdfUrl ? searchEbsiKoreanPdf(year, type, 'hsj') : Promise.resolve(''),
      (!questionPdfUrl && type === '수능' && yNum <= 2020)
        ? checkUrlExists(`https://image.donga.com/education/exam/${year}_su/1_1.pdf`)
        : Promise.resolve(false)
    ]);
    if (!questionPdfUrl) questionPdfUrl = hr.mun || ls.mun || ebsiMun || (dongaOk ? `https://image.donga.com/education/exam/${year}_su/1_1.pdf` : '');
    if (!answerPdfUrl) answerPdfUrl = hr.hsj || ls.hsj || ebsiHsj || (dongaOk ? `https://image.donga.com/education/exam/${year}_su/1_1.pdf` : '');
  }

  let cachedAns = (typeof KOREAN_PARSED_ANSWERS_CACHE !== 'undefined' && KOREAN_PARSED_ANSWERS_CACHE[cacheKey]) || null;
  const isAnsComplete = (ca) => {
    if (!ca) return false;
    const cLen = Object.keys(ca.commonMap || {}).length;
    const hLen = Object.keys(ca.hwajakMap || {}).length;
    const eLen = Object.keys(ca.eonmaeMap || {}).length;
    return yNum >= 2022 ? (cLen >= 34 && hLen >= 11 && eLen >= 11) : (cLen >= 45);
  };
  if (!isAnsComplete(cachedAns)) {
    cachedAns = null;
    const targetPdfForAns = answerPdfUrl || questionPdfUrl;
    if (targetPdfForAns && typeof extractKoreanAnswersFromPdfOnServer === 'function') {
      const extracted = await extractKoreanAnswersFromPdfOnServer(yNum, type, targetPdfForAns);
      if (isAnsComplete(extracted)) cachedAns = extracted;
    }
  }

  const payload = {
    ok: true,
    year,
    type,
    questionPdfUrl,
    answerPdfUrl,
    cachedAnswers: cachedAns,
    ebsiUrl: 'https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D300'
  };
  if (questionPdfUrl && answerPdfUrl) {
    KOREAN_EXAM_URL_CACHE[cacheKey] = payload;
  }
  res.json(payload);
});



const KOREAN_PARSED_ANSWERS_CACHE = (() => {
  try {
    const db = readDb();
    return (db && db.koreanParsedAnswers) ? db.koreanParsedAnswers : {};
  } catch (e) { return {}; }
})();
function saveParsedAnswersCache() {
  try {
    const db = readDb();
    db.koreanParsedAnswers = KOREAN_PARSED_ANSWERS_CACHE;
    writeDb(db);
  } catch (e) {}
}
async function extractKoreanAnswersFromPdfOnServer(yNum, type, pdfUrl) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const key = `${yNum}_${type}`;
  if (!apiKey || !pdfUrl) return null;
  if (KOREAN_PARSED_ANSWERS_CACHE[key] && KOREAN_PARSED_ANSWERS_CACHE[key].schema === 'v2_odd_verified') {
    const c = KOREAN_PARSED_ANSWERS_CACHE[key];
    const ok = yNum >= 2022
      ? (Object.keys(c.commonMap || {}).length >= 34 && Object.keys(c.hwajakMap || {}).length >= 11 && Object.keys(c.eonmaeMap || {}).length >= 11)
      : (Object.keys(c.commonMap || {}).length >= 45);
    if (ok) return c;
  }
  try {
    const up = await fetchBinaryWithTlsBypass(pdfUrl);
    if (!up || up.status < 200 || up.status >= 400 || !up.buffer || up.buffer.length > 9 * 1024 * 1024) return null;
    const pdfB64 = up.buffer.toString('base64');
    const isElective = yNum >= 2022;
    const typeLabel = type === '수능' ? '대학수학능력시험(수능)' : `${type || ''} 모의평가`;
    const prompt = isElective
      ? `첨부된 ${yNum}학년도 ${typeLabel} 국어 영역 PDF에서 반드시 **'( 홀수 )형' 정답표**만 찾아 1~34번 공통과목, 35~45번 화법과 작문, 35~45번 언어와 매체 정답을 모두 추출해 원문자(①,②,③,④,⑤) JSON만 출력하세요. 없는 과목은 {}로 두세요.
[필수 주의사항]
1. PDF에 '홀수형'과 '짝수형'이 함께 있는 경우 반드시 **홀수형 정답표**만 읽고 짝수형은 절대 읽지 마세요.
2. 만약 PDF에 공식 '정답표'나 '정답 및 해설'이 전혀 없고 문제지만 있다면, 절대 문제를 직접 풀거나 추측하지 말고 {}만 출력하세요.
{"common":{"1":"①"},"hwajak":{"35":"④"},"eonmae":{"35":"②"}}`
      : `첨부된 ${yNum}학년도 ${typeLabel} 국어 영역 PDF에서 반드시 **'( 홀수 )형' 정답표 페이지**만 찾아 1~45번 공식 정답을 추출해 원문자(①,②,③,④,⑤) JSON만 출력하세요.
[필수 주의사항]
1. PDF에 '홀수형' 정답표와 '짝수형' 정답표가 함께 들어있는 경우(예: 마지막 전 페이지가 홀수형, 마지막 페이지가 짝수형) 반드시 **홀수형 정답표**만 읽고 짝수형은 절대 읽지 마세요.
2. 만약 PDF에 공식 '정답표'나 '정답 및 해설'이 전혀 없고 문제지만 있다면, 절대 문제를 직접 풀거나 추측하지 말고 빈 JSON {}만 출력하세요.
{"common":{"1":"①"}}`;
    const r = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: 'application/pdf', data: pdfB64 } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 2048, responseMimeType: 'application/json' }
    }, 'chat');
    if (r && r.text) {
      const m = r.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        const cMap = parsed.common || {};
        const hMap = parsed.hwajak || {};
        const eMap = parsed.eonmae || {};
        const ok = isElective
          ? (Object.keys(cMap).length >= 34 && Object.keys(hMap).length >= 11 && Object.keys(eMap).length >= 11)
          : (Object.keys(cMap).length >= 45);
        if (ok) {
          const out = { ok: true, schema: 'v2_odd_verified', commonMap: cMap, hwajakMap: hMap, eonmaeMap: eMap };
          KOREAN_PARSED_ANSWERS_CACHE[key] = out;
          saveParsedAnswersCache();
          return out;
        }
      }
    }
  } catch (e) {}
  return null;
}

app.post('/api/korean-cache-answers', (req, res) => {
  const { year, type, commonMap, hwajakMap, eonmaeMap } = req.body || {};
  const key = year && type ? `${year}_${type}` : '';
  const yN = Number(year || 2026);
  const cLen = commonMap ? Object.keys(commonMap).length : 0;
  const hLen = hwajakMap ? Object.keys(hwajakMap).length : 0;
  const eLen = eonmaeMap ? Object.keys(eonmaeMap).length : 0;
  const isComplete = yN >= 2022 ? (cLen >= 34 && hLen >= 11 && eLen >= 11) : (cLen >= 45);
  if (key && isComplete) {
    KOREAN_PARSED_ANSWERS_CACHE[key] = {
      ok: true,
      schema: 'v2_odd_verified',
      commonMap,
      hwajakMap: hwajakMap || {},
      eonmaeMap: eonmaeMap || {}
    };
    saveParsedAnswersCache();
  }
  res.json({ ok: true });
});

const BUILTIN_OFFICIAL_ANSWERS = {
  '2020_수능': {
    ok: true,
    schema: 'v2_odd_verified',
    commonMap: {
      1:'④',2:'③',3:'①',4:'⑤',5:'②',6:'②',7:'④',8:'③',9:'④',10:'①',11:'⑤',12:'②',
      13:'④',14:'③',15:'①',16:'②',17:'②',18:'④',19:'⑤',20:'②',21:'②',22:'⑤',23:'①',24:'③',
      25:'①',26:'⑤',27:'①',28:'③',29:'①',30:'①',31:'⑤',32:'⑤',33:'③',34:'④',35:'③',36:'③',
      37:'①',38:'③',39:'④',40:'⑤',41:'⑤',42:'③',43:'④',44:'②',45:'④'
    },
    hwajakMap: {},
    eonmaeMap: {}
  }
};

app.get('/api/korean-cached-answers', async (req, res) => {
  const year = String(req.query.year || '').trim();
  const type = String(req.query.type || '').trim();
  const key = year && type ? `${year}_${type}` : '';
  const yN = Number(year || 2026);
  if (key && BUILTIN_OFFICIAL_ANSWERS[key]) {
    return res.json(BUILTIN_OFFICIAL_ANSWERS[key]);
  }
  const isOk = (ca) => {
    if (!ca || ca.schema !== 'v2_odd_verified') return false;
    const cLen = Object.keys(ca.commonMap || {}).length;
    const hLen = Object.keys(ca.hwajakMap || {}).length;
    const eLen = Object.keys(ca.eonmaeMap || {}).length;
    return yN >= 2022 ? (cLen >= 34 && hLen >= 11 && eLen >= 11) : (cLen >= 45);
  };
  if (key && isOk(KOREAN_PARSED_ANSWERS_CACHE[key])) {
    return res.json(KOREAN_PARSED_ANSWERS_CACHE[key]);
  }
  const preset = KOREAN_EXAM_PRESETS[key] || KOREAN_EXAM_URL_CACHE[key] || {};
  const pdfUrl = preset.answerPdfUrl || '';
  if (pdfUrl && typeof extractKoreanAnswersFromPdfOnServer === 'function') {
    const ext = await extractKoreanAnswersFromPdfOnServer(yN, type, pdfUrl);
    if (isOk(ext)) return res.json(ext);
  }
  return res.json({ ok: false, commonMap: {}, hwajakMap: {}, eonmaeMap: {} });
});

function getLocalKoreanPdfPath(year, type, kind) {
  const safeY = String(year || '').replace(/[^0-9]/g, '');
  const safeT = String(type || '').replace(/[^가-힣a-zA-Z0-9]/g, '');
  const safeK = kind === 'a' ? 'a' : 'q';
  if (!safeY || !safeT) return '';
  const pubPath = path.join(__dirname, 'public', 'pdfs', `${safeY}_${safeT}_${safeK}.pdf`);
  if (fs.existsSync(pubPath)) return pubPath;
  const cacheDir = path.join(__dirname, 'data', 'korean_pdfs');
  try { if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true }); } catch (e) {}
  return path.join(cacheDir, `${safeY}_${safeT}_${safeK}.pdf`);
}

async function prewarmKoreanExamCache() {
  try {
    const years = [2027, 2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
    const types = ['수능', '9월', '6월'];
    for (const y of years) {
      for (const t of types) {
        const key = `${y}_${t}`;
        const ca = KOREAN_PARSED_ANSWERS_CACHE[key];
        const ok = ca && (y >= 2022
          ? (Object.keys(ca.commonMap || {}).length >= 34 && Object.keys(ca.hwajakMap || {}).length >= 11 && Object.keys(ca.eonmaeMap || {}).length >= 11)
          : (Object.keys(ca.commonMap || {}).length >= 45));
        if (ok) continue;
        const preset = KOREAN_EXAM_PRESETS[key] || {};
        let qUrl = preset.questionPdfUrl || '';
        let aUrl = preset.answerPdfUrl || '';
        if (!qUrl || !aUrl) {
          const hr = await searchHoraengKoreanPdf(y, t).catch(() => ({ mun: '', hsj: '' }));
          if (!qUrl) qUrl = hr.mun || (await searchEbsiKoreanPdf(y, t, 'mun').catch(() => ''));
          if (!aUrl) aUrl = hr.hsj || (await searchEbsiKoreanPdf(y, t, 'hsj').catch(() => ''));
        }
        if (qUrl || aUrl) {
          KOREAN_EXAM_URL_CACHE[key] = { ok: true, year: String(y), type: t, questionPdfUrl: qUrl, answerPdfUrl: aUrl, ebsiUrl: 'https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D300' };
          const targetA = aUrl || qUrl;
          if (targetA) await extractKoreanAnswersFromPdfOnServer(y, t, targetA).catch(() => null);
        }
        await new Promise(r => setTimeout(r, 2500));
      }
    }
  } catch (e) {}
}
setTimeout(() => { prewarmKoreanExamCache(); }, 8000);

app.post('/api/korean-parse-answers', async (req, res) => {
  if (!checkRateLimit(`kpa::${getClientIp(req)}`, 20, 5 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: '요청이 너무 많습니다.' });
  }
  const _reqKey = req.body && req.body.year && req.body.type ? `${req.body.year}_${req.body.type}` : '';
  if (_reqKey && KOREAN_PARSED_ANSWERS_CACHE[_reqKey]) {
    const cached = KOREAN_PARSED_ANSWERS_CACHE[_reqKey];
    const yN = Number(req.body.year || 2026);
    const hasAll = yN >= 2022
      ? (Object.keys(cached.commonMap || {}).length >= 34 && Object.keys(cached.hwajakMap || {}).length >= 11 && Object.keys(cached.eonmaeMap || {}).length >= 11)
      : (Object.keys(cached.commonMap || {}).length >= 45);
    if (hasAll) return res.json(cached);
  }
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ ok: false, error: 'GEMINI_API_KEY 미설정' });
  }
  const { year, type, answerText, pageImageBase64, pageImagesBase64 } = req.body || {};
  const yNum = Number(year || 2026);
  const isElective = yNum >= 2022;
  const typeLabel = type === '수능' ? '대학수학능력시험(수능)' : `${type || ''} 학력평가`;

  const prompt = isElective
    ? `다음은 ${yNum}학년도 ${typeLabel} 국어 영역 공식 정답표/해설지 자료입니다.
제공된 이미지와 텍스트에서 **홀수형 기준**으로:
1) 공통과목(1~34번)
2) 화법과 작문(35~45번)
3) 언어와 매체(35~45번)
모든 문항의 정답을 빠짐없이 정확히 추출해 원문자(①,②,③,④,⑤) JSON으로 출력하세요.
[절대 규칙]
- 이미지나 텍스트에 실제로 보이는 정답만 추출하고, 없는 과목/문항은 {}로 두세요.
- 화법과 작문 답을 언어와 매체에 복사하지 마세요.
JSON 형식만 출력:
{"common":{"1":"①"},"hwajak":{"35":"④"},"eonmae":{"35":"②"}}

[정답/해설지 텍스트]
${String(answerText || '').slice(0, 14000)}`
    : `다음은 ${yNum}학년도 ${typeLabel} 국어 영역 공식 정답표/해설지 자료입니다.
자료에서 **홀수형 기준** 1~45번 공식 정답을 빠짐없이 원문자(①,②,③,④,⑤) JSON으로 출력하세요.
JSON 형식만 출력:
{"common":{"1":"①"}}

[정답/해설지 텍스트]
${String(answerText || '').slice(0, 14000)}`;

  const parts = [{ text: prompt }];
  const imgsList = Array.isArray(pageImagesBase64) ? pageImagesBase64.slice(0, 4) : [];
  if (imgsList.length === 0 && typeof pageImageBase64 === 'string' && pageImageBase64.length > 100) {
    imgsList.push(pageImageBase64);
  }
  for (const imgB64 of imgsList) {
    if (typeof imgB64 === 'string' && imgB64.length > 100) {
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: imgB64.replace(/^data:image\/\w+;base64,/, '') } });
    }
  }

  let result = await callGeminiWithFallback(
    apiKey,
    { contents: [{ parts }], generationConfig: { temperature: 0.0, maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 0 } } },
    imgsList.length > 0 ? 'vision' : 'chat'
  );
  if (!result || !result.text) {
    result = await callGeminiWithFallback(
      apiKey,
      { contents: [{ parts }], generationConfig: { temperature: 0.0, maxOutputTokens: 2048 } },
      imgsList.length > 0 ? 'vision' : 'chat'
    );
  }
  if (!result || !result.text) {
    return res.status(502).json({ ok: false, error: '정답 추출 실패' });
  }
  try {
    const m = result.text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('JSON 없음');
    const parsed = JSON.parse(m[0]);
    const norm = (obj) => {
      const out = {};
      const cMap = { '1':'①','2':'②','3':'③','4':'④','5':'⑤','①':'①','②':'②','③':'③','④':'④','⑤':'⑤' };
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) {
          const qn = String(Number(k));
          const sv = String(v || '').trim();
          if (qn !== 'NaN' && cMap[sv]) out[qn] = cMap[sv];
        }
      }
      return out;
    };
    const sanity = (mp) => {
      const vals = Object.values(mp);
      if (vals.length >= 6 && new Set(vals).size <= 1) return {};
      let run = 1;
      for (let i = 1; i < vals.length; i++) {
        run = (vals[i] === vals[i - 1]) ? run + 1 : 1;
        if (run >= 7) return {};
      }
      return mp;
    };
    const outObj = {
      ok: true,
      commonMap: sanity(norm(parsed.common)),
      hwajakMap: sanity(norm(parsed.hwajak)),
      eonmaeMap: sanity(norm(parsed.eonmae))
    };
    const stillMissing = isElective
      ? (Object.keys(outObj.commonMap).length < 34 || Object.keys(outObj.hwajakMap).length < 11 || Object.keys(outObj.eonmaeMap).length < 11)
      : (Object.keys(outObj.commonMap).length < 45);
    if (stillMissing && yNum >= 2017 && yNum <= 2027) {
      try {
        const examKw = type === '수능' ? '수능' : `${type} 모의평가`;
        const qStr = `${yNum}학년도 ${examKw} 국어 정답표 홀수형 ${isElective ? '화법과 작문 언어와 매체 35번 45번' : '1번 45번'}`;
        const qHw = isElective ? `${yNum}학년도 ${examKw} 국어 화법과 작문 35번 45번 정답 홀수형` : qStr;
        const [nv, dm, gn] = await Promise.all([
          fetchNaverSearchWithArticles(qStr),
          fetchDaumSearchWithArticles(qHw),
          fetchGoogleNewsRssWithArticles(qStr)
        ]);
        const webTxt = [nv, dm, gn].filter(Boolean).join('\n').slice(0, 24000);
        if (webTxt.length > 80) {
          const webPrompt = isElective
            ? `아래 웹 검색 결과에서 ${yNum}학년도 ${typeLabel} 국어 영역 홀수형 정답(공통 1~34, 화법과 작문 35~45, 언어와 매체 35~45)을 원문자(①~⑤) JSON으로 추출하세요.\nJSON만 출력: {"common":{"1":"①"},"hwajak":{"35":"④"},"eonmae":{"35":"②"}}\n[검색 결과]\n${webTxt}`
            : `아래 웹 검색 결과에서 ${yNum}학년도 ${typeLabel} 국어 영역 홀수형 1~45번 정답을 원문자(①~⑤) JSON으로 추출하세요.\nJSON만 출력: {"common":{"1":"①"}}\n[검색 결과]\n${webTxt}`;
          const wRes = await callGeminiWithFallback(
            apiKey,
            { contents: [{ parts: [{ text: webPrompt }] }], generationConfig: { temperature: 0.0, maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 0 } } },
            'chat'
          );
          const wm = wRes && wRes.text && wRes.text.match(/\{[\s\S]*\}/);
          if (wm) {
            const wp = JSON.parse(wm[0]);
            outObj.commonMap = Object.assign({}, sanity(norm(wp.common)), outObj.commonMap);
            if (isElective) {
              outObj.hwajakMap = Object.assign({}, sanity(norm(wp.hwajak)), outObj.hwajakMap);
              outObj.eonmaeMap = Object.assign({}, sanity(norm(wp.eonmae)), outObj.eonmaeMap);
            }
          }
        }
      } catch (we) {}
    }
    if (_reqKey && Object.keys(outObj.commonMap).length >= 25) {
      KOREAN_PARSED_ANSWERS_CACHE[_reqKey] = outObj;
      saveParsedAnswersCache();
    }
    res.json(outObj);
  } catch (e) {
    res.status(502).json({ ok: false, error: '정답 JSON 파싱 실패' });
  }
});


const KOREAN_MOCK_JOBS = {};

// ===== KICE V4.1 기출 정합성 엔진: 세트별 문항 청사진 · 발문 표준화 · 정답 분포 · 출처 위치 =====
const KICE_CIRC = ['①', '②', '③', '④', '⑤'];
// 3점 10문항(독서 4 · 문학 4 · 선택 2) — 각 세트의 <보기> 적용·감상 문항에 배치 (프롬프트 청사진과 일치)
const KICE_3PT_TARGETS = new Set([6, 8, 12, 17, 21, 25, 30, 34, 39, 44]);

// 실제 평가원 기출의 세트별 문항 배열·발문을 모델링한 청사진
const KICE_SET_BLUEPRINTS = [
  { s: 1, e: 3, text: `[1~3] 독서론: 1. 윗글의 내용과 일치하지 않는 것은? / 2. ㉠~㉢에 대한 이해로 가장 적절한 것은? / 3. 윗글을 바탕으로 <보기>를 이해한 내용으로 적절하지 않은 것은?(<보기>=학생의 독서 활동 기록)` },
  { s: 4, e: 9, text: `[4~9] 주제 통합 (가)/(나): 4. (가)와 (나)에 대한 설명으로 가장 적절한 것은?(서술 방식 비교) / 5. (가)에서 알 수 있는 내용으로 적절하지 않은 것은? / 6. [A]를 바탕으로 <보기>를 이해한 내용으로 가장 적절한 것은? [3점] / 7. (나)의 ㉠, ㉡에 대한 이해로 가장 적절한 것은? / 8. (가)의 관점과 (나)의 관점에서 <보기>를 평가한 내용으로 적절하지 않은 것은? [3점] / 9. 문맥상 ⓐ와 가장 가까운 의미로 쓰인 것은?` },
  { s: 10, e: 13, text: `[10~13] 과학·기술: 10. 윗글의 내용과 일치하지 않는 것은? / 11. ㉠에 대한 이해로 가장 적절한 것은?(원리·인과 관계) / 12. 윗글을 바탕으로 <보기>를 이해한 내용으로 가장 적절한 것은? [3점](조건·수치 변화 적용) / 13. 문맥상 ⓐ～ⓔ를 바꿔 쓰기에 가장 적절한 것은?` },
  { s: 14, e: 17, text: `[14~17] 사회·법·경제: 14. 윗글에 대한 이해로 가장 적절한 것은? / 15. ㉮와 ㉯에 대한 설명으로 적절하지 않은 것은?(개념·입장 비교) / 16. 윗글을 읽고 추론한 내용으로 가장 적절한 것은? / 17. 윗글을 바탕으로 <보기>의 사례를 이해한 내용으로 적절하지 않은 것은? [3점](갑·을 사례 6~7문장)` },
  { s: 18, e: 21, text: `[18~21] 현대소설: 18. 윗글의 서술상 특징으로 가장 적절한 것은? / 19. 윗글의 내용에 대한 이해로 적절하지 않은 것은?(인물·사건) / 20. [A]와 [B]를 비교한 내용으로 가장 적절한 것은? 또는 ㉠~㉤에 대한 이해로 가장 적절한 것은? / 21. <보기>를 참고하여 윗글을 감상한 내용으로 적절하지 않은 것은? [3점]` },
  { s: 22, e: 26, text: `[22~26] 갈래 복합: 22. (가)와 (나)의 공통점으로 가장 적절한 것은? / 23. (가)에 대한 이해로 적절하지 않은 것은? / 24. ㉠~㉤에 대한 이해로 가장 적절한 것은?((다) 수필 중심) / 25. <보기>를 참고하여 (가)~(다)를 감상한 내용으로 적절하지 않은 것은? [3점] / 26. (나)와 (다)를 비교한 내용으로 가장 적절한 것은?` },
  { s: 27, e: 30, text: `[27~30] 고전소설: 27. 윗글의 내용에 대한 이해로 가장 적절한 것은? / 28. 윗글의 서술상 특징으로 가장 적절한 것은? / 29. ㉠과 ㉡에 대한 설명으로 가장 적절한 것은?(소재·발화의 기능) / 30. <보기>를 참고하여 윗글을 감상한 내용으로 적절하지 않은 것은? [3점]` },
  { s: 31, e: 34, text: `[31~34] 현대시: 31. (가)와 (나)의 표현상 공통점으로 가장 적절한 것은? / 32. (가)에 대한 이해로 가장 적절한 것은? / 33. ㉠~㉤에 대한 이해로 적절하지 않은 것은? / 34. <보기>를 바탕으로 (가)와 (나)를 감상한 내용으로 적절하지 않은 것은? [3점]` },
  { s: 35, e: 45, elective: '화법과 작문', text: `[35~45] 화법과 작문: 35. 위 발표에 활용된 말하기 방식으로 적절하지 않은 것은? / 36. 발표자의 자료 활용 방법으로 가장 적절한 것은?([자료 1]·[자료 2]) / 37. 위 발표를 들은 청중의 반응을 분석한 내용으로 가장 적절한 것은? / 38. (가)에 나타난 참여자들의 말하기 방식으로 가장 적절한 것은? / 39. (가)의 대화 내용이 (나)에 반영된 양상으로 적절하지 않은 것은? [3점] / 40~42. (나) 초고의 글쓰기 전략·자료 활용·고쳐쓰기 / 43. 초고에 활용된 글쓰기 전략으로 가장 적절한 것은? / 44. <보기>의 자료를 활용하여 초고를 보완하려 할 때, 활용 방안으로 적절하지 않은 것은? [3점] / 45. <조건>에 따라 초고의 마지막 문단을 고쳐 쓴 것으로 가장 적절한 것은?` },
  { s: 35, e: 45, elective: '언어와 매체', text: `[35~45] 언어와 매체: 35. 윗글을 바탕으로 이해한 내용으로 적절하지 않은 것은? / 36. 윗글을 바탕으로 <보기>를 분석한 내용으로 가장 적절한 것은? / 37. <보기>의 음운 변동에 대한 설명으로 가장 적절한 것은? / 38. <학습 활동>의 탐구 결과로 가장 적절한 것은?(단어 형성·문장 성분) / 39. <보기>의 중세 국어 자료를 탐구한 내용으로 적절하지 않은 것은? [3점] / 40. (가)의 정보 전달 방식에 대한 설명으로 가장 적절한 것은? / 41. 매체 언어에 쓰인 문법 요소의 기능으로 적절하지 않은 것은? / 42. 수용자의 반응으로 가장 적절한 것은? / 43. (나)에 반영된 제작 계획으로 적절하지 않은 것은? / 44. 대화 참여자의 매체 활용 양상으로 가장 적절한 것은? [3점] / 45. 화면 구성 계획이 반영된 양상으로 적절하지 않은 것은?` }
];

const KICE_CHOICE_RULES = `[선지 작성 규칙(평가원 기출 정합)]
- 5개 선지는 길이·문장 구조를 비슷하게(서로 ±30% 이내) 맞추고, 정답 선지만 길거나 구체적이지 않게 하세요. 내용 선지는 모두 '-다.'로 끝나는 완결된 평서문입니다.
- 오답 선지 하나마다 함정 하나만 정교하게 심으세요: 인과 역전, 조건 누락, 범위 확대·축소, 주체·대상 바꿔치기, 개념 뒤섞기, 지문에 없는 정보 추가. 지문 문장을 그대로 베끼지 말고 재진술하세요.
- 세트마다 '적절하지 않은 것은?'(부정 발문)과 '가장 적절한 것은?'(긍정 발문)을 고르게 섞으세요(부정 발문 40~55%). '가장 적절하지 않은'·'옳은'·'알맞은'·'위 글'은 쓰지 말고 반드시 '적절하지 않은'·'가장 적절한'·'윗글'로 쓰세요.
- 정답 번호는 ①~⑤에 고르게 분산하고 같은 번호가 3문항 연속되지 않게 하세요.
- <보기> 문항은 지문 내용을 새로운 사례·관점·자료에 적용하는 추론형으로 출제하고, 정답 근거가 지문과 <보기>에 모두 명확히 있어야 합니다(복수 정답·정답 없음 금지).`;

function kiceBlueprintFor(rangeText, elective) {
  const nums = String(rangeText || '').match(/\d+/g) || [];
  const s = Number(nums[0] || 1);
  const e = Number(nums[1] || nums[0] || 45);
  const hits = KICE_SET_BLUEPRINTS.filter(b => b.s <= e && b.e >= s && (!b.elective || b.elective === elective));
  if (!hits.length) return '';
  return `[평가원 기출 세트 청사진 — 문항 번호별 발문·배열·[3점] 위치를 이 구성에 맞추세요(발문 문구는 기출 표현 그대로). 단, 이번 출제 범위(${s}~${e}번) 밖의 번호는 출제하지 마세요]\n${hits.map(b => '- ' + b.text).join('\n')}\n${KICE_CHOICE_RULES}`;
}

// 발문을 평가원 표준 표현으로 정규화
function kiceNormalizeStem(stem, no) {
  let s = String(stem || '').replace(/？/g, '?');
  s = s.replace(/(^|[\s.(])윗\s+글(?=[을의에은과로를]|\s)/g, '$1윗글')
       .replace(/(^|[\s.(])위\s?글(?=[을의에은과로를]|\s)/g, '$1윗글');
  s = s.replace(/가장\s+적절하지\s*않은/g, '적절하지 않은')
       .replace(/알맞지\s*않은\s*것은/g, '적절하지 않은 것은')
       .replace(/(?:가장\s*)?알맞은\s*것은/g, '가장 적절한 것은');
  if (Number(no) <= 34) {
    s = s.replace(/옳지\s*않은\s*것은/g, '적절하지 않은 것은')
         .replace(/(?:가장\s*)?옳은\s*것은/g, '가장 적절한 것은');
  }
  s = s.replace(/(?:가장\s*)?적절한\s*것은(?=\s*\??\s*(?:\[[23]점\])?\s*$)/, '가장 적절한 것은');
  s = s.replace(/것은\s*$/, '것은?');
  return s.replace(/\s{2,}/g, ' ').trim();
}

// 선지 순서가 의미를 갖는 문항(ⓐ~ⓔ·㉠~㉤ 순서형, <보기> ㄱ·ㄴ 조합형, 수치형 등)은 재배열 금지
function kiceIsFixedOrder(q) {
  const stem = String(q && q.stem || '');
  if (/바꿔\s*쓰기/.test(stem)) return true;
  const ch = (Array.isArray(q && q.choices) ? q.choices : []).map(c => String(c || '').replace(/^\s*[①②③④⑤]\s*/, '').trim());
  if (ch.length !== 5) return true;
  const seqs = [['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ'], ['㉠', '㉡', '㉢', '㉣', '㉤'], ['[A]', '[B]', '[C]', '[D]', '[E]'], ['(가)', '(나)', '(다)', '(라)', '(마)']];
  if (seqs.some(seq => ch.every((c, i) => c.startsWith(seq[i])))) return true;
  if (ch.every(c => /^[ㄱ-ㅁ](?:\s*,\s*[ㄱ-ㅁ])*$/.test(c))) return true;
  if (ch.every(c => /^[\d.,\s~%:/()]+[가-힣]{0,2}$/.test(c))) return true;
  if (ch.some(c => /[①②③④⑤]/.test(c))) return true;
  return false;
}

// 정답 분포를 실제 기출처럼 고르게(45문항 기준 번호별 최대 10개, 3연속 금지) 재배열. 선지 문장과 해설 번호를 함께 교환합니다.
function kiceRebalanceAnswers(allQuestions) {
  const qs = (Array.isArray(allQuestions) ? allQuestions : [])
    .filter(q => q && Array.isArray(q.choices) && q.choices.length === 5 && KICE_CIRC.includes(String(q.answer || '').trim()))
    .sort((a, b) => Number(a.no) - Number(b.no));
  if (qs.length < 5) return;
  const counts = [0, 0, 0, 0, 0];
  qs.forEach(q => { q.answer = String(q.answer).trim(); counts[KICE_CIRC.indexOf(q.answer)]++; });
  const cap = Math.ceil(qs.length / 5) + 1;
  const ansIdx = (q) => (q ? KICE_CIRC.indexOf(q.answer) : -1);
  const strip = (t) => String(t || '').replace(/^\s*[①②③④⑤]\s*/, '').trim();
  const swap = (q, from, to) => {
    const a = strip(q.choices[from]);
    const b = strip(q.choices[to]);
    q.choices = q.choices.map((c, i) => (i === from ? `${KICE_CIRC[from]} ${b}` : i === to ? `${KICE_CIRC[to]} ${a}` : (/^\s*[①②③④⑤]/.test(String(c)) ? String(c) : `${KICE_CIRC[i]} ${String(c).trim()}`)));
    q.answer = KICE_CIRC[to];
    if (q.explain) {
      q.explain = String(q.explain).split(KICE_CIRC[from])
        .map(seg => seg.split(KICE_CIRC[to]).join('\u0000'))
        .join(KICE_CIRC[to]).split('\u0000').join(KICE_CIRC[from]);
    }
    counts[from]--;
    counts[to]++;
  };
  const pickTarget = (i, cur) => {
    const banned = new Set([cur, ansIdx(qs[i - 1]), ansIdx(qs[i + 1])]);
    let best = -1;
    for (let k = 0; k < 5; k++) {
      if (banned.has(k)) continue;
      if (best < 0 || counts[k] < counts[best]) best = k;
    }
    return best;
  };
  for (let round = 0; round < 3; round++) {
    let changed = false;
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      if (kiceIsFixedOrder(q)) continue;
      const cur = ansIdx(q);
      const streak3 = i >= 2 && ansIdx(qs[i - 1]) === cur && ansIdx(qs[i - 2]) === cur;
      const over = counts[cur] > cap;
      const skew = counts[cur] === Math.max(...counts) && Math.max(...counts) - Math.min(...counts) >= 4;
      if (!(streak3 || over || skew)) continue;
      const to = pickTarget(i, cur);
      if (to < 0 || (!streak3 && counts[to] + 1 >= counts[cur])) continue;
      swap(q, cur, to);
      changed = true;
    }
    if (!changed) break;
  }
}

// 소설([18~21], [27~30])·수필([22~26] (다)) 출처는 지문 맨 마지막 줄에 1회만, '계열/창작/재구성' 표기 제거
function kiceEnforceAttribution(rawBody, firstQNum) {
  const ATTR_RE = /^\s*[―\-–—]\s*[^\n]+「[^」]+」/;
  const cleanAttr = (ln) => ln.trim()
    .replace(/^([―\-–—]\s*)([^「]*?)\s*(?:계열|창작|재구성)[^「,]*(,?\s*「)/, '$1$2$3')
    .replace(/\s*\((?:창작|재구성|각색)[^)]*\)/g, '');
  let body = String(rawBody || '');
  const moveToEnd = (text) => {
    const kept = [];
    const attrs = [];
    text.split(/\n/).forEach(ln => { if (ATTR_RE.test(ln)) attrs.push(cleanAttr(ln)); else kept.push(ln); });
    return attrs.length ? kept.join('\n').trim() + '\n' + attrs[attrs.length - 1] : text;
  };
  if ((firstQNum >= 18 && firstQNum <= 21) || (firstQNum >= 27 && firstQNum <= 30)) {
    body = moveToEnd(body);
  } else if (firstQNum >= 22 && firstQNum <= 26 && body.includes('(다)')) {
    const idxDa = body.indexOf('(다)');
    body = body.slice(0, idxDa) + moveToEnd(body.slice(idxDa));
  }
  if (firstQNum >= 18 && firstQNum <= 34) {
    body = body.split(/\n/).map(ln => (ATTR_RE.test(ln) ? cleanAttr(ln) : ln)).join('\n');
  }
  return body;
}

// 3점 10문항(총 100점) 정규화
function kiceNormalizePoints(flatQs) {
  if (!Array.isArray(flatQs) || flatQs.length !== 45) return;
  let threeList = flatQs.filter(q => Number(q.points) === 3);
  if (threeList.length > 10) {
    let excess = threeList.length - 10;
    for (const q of threeList) { if (excess <= 0) break; if (!KICE_3PT_TARGETS.has(Number(q.no))) { q.points = 2; excess--; } }
    threeList = flatQs.filter(q => Number(q.points) === 3);
    while (threeList.length > 10) threeList.pop().points = 2;
  } else if (threeList.length < 10) {
    for (const q of flatQs) { if (threeList.length >= 10) break; if (Number(q.points) !== 3 && KICE_3PT_TARGETS.has(Number(q.no))) { q.points = 3; threeList.push(q); } }
    for (const q of flatQs) { if (threeList.length >= 10) break; if (Number(q.points) !== 3 && q.box && String(q.box).length > 20) { q.points = 3; threeList.push(q); } }
    for (const q of flatQs) { if (threeList.length >= 10) break; if (Number(q.points) !== 3) { q.points = 3; threeList.push(q); } }
  }
  flatQs.forEach(q => { if (Number(q.points) !== 3) q.points = 2; });
}

async function runHighQualityKoreanMockJob(jobId, { title, elective, userPrompt, apiKey, partKey = '', fastFallback = false }) {
  const job = KOREAN_MOCK_JOBS[jobId];
  try {
  const updateJob = (pct, msg) => {
    if (!job) return;
    job.pct = pct;
    job.msg = msg;
    job.updatedAt = Date.now();
  };

  if (!global._korMockRecentSeeds) global._korMockRecentSeeds = [];
  const pickFresh = (pool, count = 1) => {
    const recent = new Set(global._korMockRecentSeeds);
    const avail = pool.filter(x => !recent.has(x));
    const src = avail.length >= count ? avail : pool;
    const shuffled = [...src].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, count);
    global._korMockRecentSeeds.push(...chosen);
    if (global._korMockRecentSeeds.length > 40) {
      global._korMockRecentSeeds = global._korMockRecentSeeds.slice(-40);
    }
    return chosen;
  };
  const [tTheory] = pickFresh([
    '독서의 인지적 과정과 스키마', '비판적 읽기와 논증 타당성 평가', '매체 환경 변화와 심층 독해 전략',
    '상호텍스트적 읽기와 의미 재구성', '독해 중 자기 점검과 추론 조정', '통합적 읽기와 관점 비교 전략',
    '어휘 추론과 문맥적 의미 구성', '질문 생성을 통한 능동적 독해'
  ], 1);
  const [tHum] = pickFresh([
    '조선 후기 실학파의 인식론과 이용후생(가)/(나)', '고대 동양의 예악 사상과 근대 시민 윤리(가)/(나)',
    '현상학과 해석학의 의미 이해 이론(가)/(나)', '언어철학의 지시 이론과 화용론(가)/(나)',
    '미학에서의 숭고 개념과 현대 예술론(가)/(나)', '역사 서술의 객관성과 사료 해석(가)/(나)',
    '근대 자연법 사상과 사회계약론(가)/(나)', '불교의 연기설과 중도 사상의 인식론(가)/(나)',
    '과학철학의 반증주의와 패러다임 전환(가)/(나)', '유가와 도가의 자연관 및 수양론 비교(가)/(나)'
  ], 1);
  const [tSci] = pickFresh([
    '능동 소음 제어(노이즈 캔슬링)와 파동 간섭 원리', '게코 도마뱀 발바닥과 반데르발스 힘 생체 모방',
    '유전자 가위(CRISPR)의 표적 인식과 염기 편집', 'GPS 위성 원자시계와 상대성 이론 시간 보정',
    '전고체 배터리 전해질과 이온 전도 메커니즘', 'MRI 핵자기 공명과 T1/T2 이완 시간 영상화',
    '해수 담수화 역삼투압 막과 삼투 현상 제어', '초전도체의 마이스너 효과와 자기 부상 원리',
    '항공기 날개 양력과 베르누이·받음각 원리', '블록체인 영지식 증명과 암호학적 검증',
    '지진파 P파·S파 굴절과 지구 내부 층상 구조', '효소의 알로스테릭 조절과 대사 경로 피드백',
    '광촉매 반응과 수질 정화 산화·환원 원리', '음성 인식 멜-스펙트로그램과 음향 모델링'
  ], 1);
  const [tLaw] = pickFresh([
    '행정행위의 부관과 비례의 원칙', '계약 해제와 원상회복 의무 및 손해배상',
    '중앙은행의 통화 정책과 유동성 함정', '저작권법상 공정이용 법리와 변형적 이용',
    '채권자취소권과 사해행위의 성립 요건', '공정거래법상 시장 지배적 지위 남용 규제',
    '형사소송상 위법수집증거 배제 법칙과 독수과실', '환경오염 외부효과와 피구세·배출권 거래제',
    '정보 비대칭과 역선택·도덕적 해이 해결 기제', '행정소송상 처분성과 원고적격 판단 기준',
    '환율 변동과 경상수지 J-커브 효과', '민법상 표현대리와 거래 안전 보호 법리'
  ], 1);

  const uniquePromptSeed = `출제 고유 시드: ${Date.now()}-${Math.floor(Math.random()*100000)}
[V4.1 제재 완전 개방 및 재탕 금지 원칙]
- 고정 예시나 이전 회차 단골 소재(초인지 독서, 칸트/매킨타이어 윤리, 능동 소음 제어, 중고차 역선택, 달밤, 소대성전, 남신의주 유동 박시봉방, 나그네, 어부사시사, 슬견설, 음운변동 보옵시고, 반도체 EUV)는 절대 다시 출제하지 마세요.
- 인문·사회·과학·기술·예술·한국문학사의 방대한 영역에서 매 회차 완전히 새로운 학술 제재와 실존 문학 작품을 독립적으로 발굴해 출제하세요(참고 방향: 독서=${tTheory}, 인문=${tHum}, 과학=${tSci}, 사회=${tLaw}).`;

  const commonPolicy = `당신은 한국교육과정평가원(KICE) 수능 국어 영역 수석 출제위원입니다.
2017~2027학년도 수능(특히 최신 2027학년도 수능 국어)의 출제 기조, 실제 수능 지문 분량과 논리 밀도, 선지 함정 패턴(인과 역전, 조건 누락, 범위 확대/축소, 개념 뒤바꾸기, <보 기> 외적 준거 적용), 시각 자료(도표·그래프·매체 화면) 활용 방식을 극한으로 정밀하게 반영해 출제하세요.
목표 난이도는 1등급 컷 원점수 84~91점(변별력 있는 중상~상 난이도, [3점] 고난도 추론·적용 문항 다수 포함)입니다.

[분량 · 배점(10개년 기출 기준) · 문학 출처 필수 조건]
- 배점은 실제 수능 국어 10개년 기준과 동일하게 **총 100점 = 2점 35문항 + 3점 10문항**으로 엄격히 맞추세요(독서 4문항, 문학 4문항, 선택과목 2문항에 points:3 배정, 나머지 35문항은 points:2).
- 문학 지문([18~21] 현대소설, [22~26] 갈래복합 (가) 시·(나) 시·(다) 수필 3작품, [27~30] 고전소설, [31~34] 현대시 (가)/(나))의 **모든 개별 작품 끝마다** 실제 수능처럼 반드시 "- 작가명, 「작품명」 -" 형식의 출처 표기 줄(예: "- 김승옥, 「무진기행」 -" 또는 "- 작자 미상, 「유충렬전」 -")을 넣으세요. 특히 [22~26]은 반드시 (가) 시, (나) 시, (다) 수필 3편으로 구성하세요.
- 문학 지문 본문에서 <보기> 감상 문제 등의 선지에 직접 인용('...')되는 핵심 시어·구절 4~8개는 독자가 지문에서 바로 찾을 수 있도록 반드시 <b>...</b>로 진하게 표시하세요(예: 빈 <b>버스</b>가 <b>곤두박질치듯</b> 달려 나가고).
- 단, 문항 발문·<보 기>·선지 안에서는 절대 <b>...</b>나 **...** 볼드 강조를 쓰지 말고 반드시 작은따옴표('봄볕', '겨울')로만 표기하세요.
- [출제 금지 유형] 문학([18~34])에서 <보기>의 학생 감상 노트에 ⓐ~ⓔ를 달아 놓고 "ⓐ~ⓔ 중 맥락/적절성에 어긋나는 것은? ① ⓐ ② ⓑ ③ ⓒ ④ ⓓ ⑤ ⓔ" 형태로 고르게 하는 문제는 절대 출제하지 마세요. 문학 <보기> 문항은 반드시 실제 수능처럼 비평적 관점(외적 준거)을 <보기> 박스로 제시하고, ①~⑤가 모두 완전한 감상 문장으로 된 5지선다형으로 출제하세요.
- [출제 금지 신유형] 문학([18~34])에서 "밑줄 친 시어의 문맥상 의미가 가장 이질적인 것은? ① (가)의 눈 ② (나)의 목련 ..."처럼 단어만 나열해 이질적인 것을 고르는 비기출 신유형은 절대 출제하지 마세요. 문학은 오직 실제 평가원 기출에 나온 정통 문항 유형(표현상/서술상 특징, ㉠~㉤ 이해, [A]/[B] 비교, 인물의 심리·태도, <보 기> 외적 준거 감상 — 선지 ①~⑤는 모두 완전한 서술형 문장)으로만 출제하세요.
- [출제 금지 비기출 발문 — 절대 사용 금지]
  1) "ㄱ과 ㄴ의 문맥적 의미와 기능에 대한 추론으로 옳은 것은?" 같은 어색한 추론 발문 금지.
  2) "찬바람과 문맥상 의미가 가장 유사한 정서나 분위기를 형성하는 시어나 구절을 위글에서 찾아 밑줄 친 부분으로 적절하지 않은 것은?"처럼 지문에서 특정 정서와 유사한 시어를 찾아 밑줄을 묻는 자의적 신유형 금지.
  3) "위 글을 바탕으로 할 때, 중앙은행의 통화 정책 작동 원리로 가장 적절한 것은?"처럼 대상 범위 없이 포괄적으로 원리를 묻는 비기출 발문 금지.
  4) **문학([18~34])에서 "밑줄 친 부분의 문맥적 의미와 기능에 대한 설명으로 가장 적절하지 않은 것은? ① (가)의 발치: ... ② (가)의 골짜기: ..."처럼 시어나 단어의 문맥적 의미를 묻는 문제는 절대 출제하지 마세요.** (어휘/문맥적 의미 문항은 오직 독서 [4~9]와 [10~13] 마지막 문항에만 출제하세요.)
  5) **문학 비교 발문 대칭성 필수**: "(가)의 '그러나'와 (나)의 시상 전개 방식을 비교하여..."처럼 특정 접속사·시어와 시상 전개 방식을 비대칭으로 엮는 어색한 발문 금지. 반드시 "(가)와 (나)의 시상 전개 방식을 비교하여 감상한 것으로 적절한 것은?", "(가)와 (나)의 공통점으로 가장 적절한 것은?", "(가)와 (나)의 표현상 특징으로 가장 적절한 것은?" 등 평가원 정통 대칭 발문만 쓰세요.
  6) **선지 인용 시 슬래시(/) 금지**: 시 구절을 선지에 인용할 때 '지평선 너머에서 / 새벽을 틔우는'처럼 / 기호를 넣지 말고 자연스러운 구절이나 한 행만 작은따옴표로 인용하세요.
  7) **소설·수필 밑줄 문장 기호 통일**: 지문 속 1~3문장에 밑줄을 쳐서 묻는 문항은 반드시 [A]가 아닌 **원문자 ㉠, ㉡**(㉠ <u>문장</u>)을 사용하세요. ([A]는 여러 줄 문단 전체를 왼쪽 대괄호로 묶는 구간 표지에만 사용하세요.)
  독서는 반드시 실제 평가원 기출 발문("윗글의 내용과 일치하지 않는 것은?", "윗글에서 알 수 있는 내용으로 가장 적절한 것은?", "윗글을 읽고 추론한 내용으로 적절하지 않은 것은?", "㉠~㉢에 대한 이해로 가장 적절한 것은?", "<보기>를 바탕으로 윗글을 이해한 내용으로 적절하지 않은 것은?")만 사용하세요.
- [비기출 참신 문학 작품 선정 원칙] 문학([18~34])은 유형만 평가원 기출을 따르고, 작품 소재는 수능·평가원 기출에 이미 출제된 대표작(채만식 「레디메이드 인생」, 김승옥 「무진기행」, 윤흥길 「장마」, 이효석 「메밀꽃 필 무렵」, 김유정 「봄봄」·「동백꽃」, 황순원 「소나기」, 현진건 「운수 좋은 날」, 이상 「날개」, 최인훈 「광장」, 조세희 「난장이가 쏘아올린 작은 공」, 윤동주 「서시」·「별 헤는 밤」, 김소월 「진달래꽃」, 정철 「사미인곡」·「속미인곡」·「관동별곡」, 「춘향전」·「심청전」·「흥부전」·「홍길동전」·「구운몽」·「유충렬전」 등)을 피하고, 한국 문학사의 가치 있는 비기출 작품으로 매번 새롭게 출제하세요.
- **밑줄 표시 필수 원칙**: 어떤 문항이든 발문에서 "밑줄 친 ..." 또는 "㉠~㉤"을 물으면, 반드시 해당 지문(passage.body) 속 그 어휘·구절에 <u>...</u> 밑줄을 실제로 쳐서 출제하세요.
- 문항 발문·<보기>·선지에서 시어나 구절을 인용할 때 『발치』와 같은 겹낫표(『...』)는 절대 사용하지 말고, 반드시 작은따옴표('발치')만 사용하세요. 특히 [31~34] 현대시는 절대 32번 문항의 <보 기> 안에 시를 넣지 말고, 반드시 [31~34] 지문(passage.header/body)에 (가), (나) 두 편을 배치하세요.
- 본문·발문 문자열에 <i> 같은 불필요한 HTML 태그는 쓰지 마세요(문학 지문 핵심 구절 <b>...</b>, 독서 지문 밑줄 구절 ㉠ <u>구절</u>, 어휘 문항 선지 ①~⑤ 비교 단어 <u>단어</u> 밑줄만 허용).
- **영단어 병기 엄격 금지**: 국어 독서·문학 지문 본문에 '(schema)', '(mental representation)', '(assimilation)', '(accommodation)' 같은 영어 단어 병기를 절대 쓰지 마세요(불가피한 대문자 약어 DNA, GDP 등 외에는 순수 한국어로만 작성).
- **독서 지문 문단 수 · 문단당 문장 수 · 전체 분량 (실제 평가원 기출 기준 — 절대 축소 금지)**:
  · [1~3] 독서 이론: **반드시 1,250~1,450자(1단 전체를 꽉 채우는 3~4문단: 1문단 5문장 ~270자 + 2문단 7~8문장 ~530자 + 3문단 7문장 ~480자)**로 작성하고, 실제 기출처럼 2문단에 반드시 밑줄 구절 **㉠ <u>...</u>, ㉡ <u>...</u>, ㉢ <u>...</u>**(각 10~20자 구절 밑줄)을 넣어 2번 또는 3번 문항으로 출제하세요!
  · [4~9] 인문·사회 (가)/(나): **(가) 3문단(도입 3문장 ~170자 + 전개 6~7문장 ~500자 + [A] 심화 6~7문장 ~520자, 총 1,300~1,450자) + (나) 4문단(도입 2문장 ~130자 + 전개·대립·보완 각 4~6문장 380~460자, 총 1,350~1,550자) = 총 7문단 내외, 2,700~3,000자**
  · **[4~9] (나) 작성 절대 규칙**: (가)와 (나)는 서로 다른 필자가 쓴 독립된 글이므로, **(나)의 첫 문장을 절대 '그러나', '하지만', '반면', '한편', '그런데' 같은 접속부사로 시작하지 마세요.** 반드시 새로운 시대적·이론적 배경을 독립적으로 도입하고, 4문단(1,350~1,550자) 분량을 꽉 채우세요.
  · [10~13] 과학·기술: **5문단(1문단 도입 2~3문장 120~160자, 2~5문단 각 6~9문장 380~620자), 총 1,950~2,150자**
  · [14~17] 사회·법·경제: **4~5문단(문단당 5~7문장 390~560자로 밀도 있게 서술), 총 1,950~2,150자**
  · **[14~17] 사회 지문의 <보 기> 문항(17번 [3점] 등)**: 실제 기출처럼 '갑'과 '을' 또는 'A사/B국' 등의 구체적 사례·발언·조건을 **6~7문장, 320~420자 이상**으로 길고 치밀하게 작성해 지문 속 대립 입장(㉮/㉯ 등)을 입체적으로 적용해 풀도록 출제하세요.
  각 핵심 문단은 짧은 2줄짜리로 쪼개지 말고 **문단당 5~8문장(370~560자)**의 호흡이 긴 완성형 문단으로 작성하며, [A], [B] 구간 표지나 ㉠~㉤, ⓐ~ⓔ 표지를 실제 수능처럼 배치하세요.
- 문학 지문도 실제 수능처럼 인물 대사·서술·시 연·고전 어휘 현대어 풀이(예: 즈믄 해=천 년), [중략 줄거리]가 살아있는 완성도 높은 분량으로 작성하세요.
- box 필드(<보기> 내용) 안에는 절대 "<보 기>"나 "<보기>" 제목 글자를 쓰지 마세요. 또한 모든 발문(stem)·선지(choices)·해설(explain) 안에서도 띄어쓰기 없는 "<보기>"로만 표기하세요(절대 "<보 기>"처럼 가운데 공백을 넣지 마세요).
- **독서 지문 <보 기> 출제 개수(필수 준수)**: **(가)·(나) 복합 지문([4~9])에는 반드시 <보 기> 문항을 2개 출제하고, 나머지 독서 지문([1~3], [10~13], [14~17])에는 각각 <보 기> 문항을 1개씩 필수로 출제하세요.**
- 독서 어휘 문항은 실제 2026·2027 수능 PDF처럼 **[1~3] 독서 이론에는 절대 출제하지 말고**, [4~9] (가)/(나) 지문 마지막 문항(9번)에 1문항 + [10~13] 또는 [14~17] 지문 마지막 문항(13번 또는 17번)에 1문항, 총 2문항만 출제하세요(box는 반드시 빈 문자열 ""):
  · 유형 1(다의어 문맥 의미): 지문 내 1개 단어에만 ⓐ를 표기하고, 발문은 반드시 **"문맥상 ⓐ와 가장 가까운 의미로 쓰인 것은?"**으로만 쓰세요(절대 "다음은 위 글을 읽은 학생이 어휘 학습을 위해 정리한 내용이다." 같은 불필요한 서두나 '매몰되어' 같은 단어 병기를 넣지 말 것!). 선지 ①~⑤에는 **절대 ⓐ 기호를 넣지 말고** 5개 선지 모두에서 의미를 비교할 핵심 서술어/단어에 반드시 <u>...</u> 밑줄을 쳐서 제시하세요(예: ① 우리 대표팀은 경기 초반의 열세를 딛고 역전승을 <u>거머쥐었다</u>.).
  · 유형 2(어휘 바꿔 쓰기, 13번 또는 17번에 반드시 1문항 출제): 지문 내 5개 어휘에 반드시 ⓐ 단어~ⓔ 단어를 표기하고, 발문은 "문맥상 ⓐ～ⓔ를 바꿔 쓰기에 가장 적절한 것은?"으로 하며, 선지 ①~⑤는 실제 2027 수능 13번처럼 반드시 **"① ⓐ: 소요(所要)된다"**, **"② ⓑ: 부과(賦課)된다"** 형식으로 ⓐ~ⓔ 기호와 한자어(또는 대체어)만 제시하세요(절대 "① 수반된다: 동반된다"처럼 기호를 빼거나 '->' 화살표를 쓰지 마세요!). 발문은 반드시 "문맥상 ⓐ～ⓔ를 바꿔 쓰기에 가장 적절한 것은?" 한 문장으로만 끝내고 뒤에 [학습 활동]이나 단어 목록을 붙이지 마세요.
- <보 기> 안에 빈칸 추론(예: '특히 ㉠ ________.')을 넣을 때는 반드시 긴 밑줄 빈칸을 포함하고, 선지 ①~⑤는 빈칸 문맥에 자연스럽게 이어지는 완성된 문장형(또는 서술절)으로 끝맺으세요.
- stem 안에 [학습 활동] 본문이나 비교표를 섞어 넣지 말고, 추가 자료는 box 필드에 넣으세요.
- 모든 문항의 stem 앞에는 반드시 문항 번호("1. ", "2. " ... "45. ")를 붙이고, 지정된 범위의 모든 번호를 1문항도 빠짐없이 출제하세요.

[시의적절한 시각 자료(visual) 및 기출 정합성 필수 지침]
- 실제 평가원 기출처럼 **표·그래프·도식 아래에는 절대 '출처: ...' 문구를 넣지 마세요** (caption 필드 사용 금지). 문학 작품 끝의 '― 작가명, 「작품명」'만 표기합니다.
- 독서 지문(passage.visual)에는 굳이 그림·도식을 넣지 마세요(기본값 null). 문항 풀이에 그림·표·그래프가 꼭 필요한 경우에만 해당 문항의 <보 기>(question.visual) 안에만 간결하게 넣으세요.
- 화법과 작문([35~37] 발표, [43~45] 자료 활용)과 언어와 매체([40~45] 누리 소통망 대화방·인터넷 게시판/기사)에는 실제 기출처럼 visual을 적극 활용하세요.
- <보 기>(box) 텍스트 안에는 절대 'labels:', 'series:', 'values:', 'chartType:' 같은 영문 JSON 속성명을 쓰지 말고 순수 한국어 설명만 적으세요.
- [40~45] 매체·화작 세트에서 발문이 (가)·(나)를 언급할 때는 반드시 passage.body에도 (가)·(나)의 실제 지문/소개/대화 내용을 충실히 채워 비어 있지 않게 하세요.
- 한국어 단어 중간에 한자를 섞어 쓰지 마세요(예: '무謂손실' 금지 -> '무위손실' 또는 '무위손실(無爲損失)').
- 자료가 2개 이상([자료 1], [자료 2] 등)인 문항은 절대 하나의 그래프/표에 합치지 말고, 반드시 question.visuals 배열(["visuals": [ {...}, {...} ]])에 자료마다 별도 객체로 분리해 넣으세요. 단일 자료일 때는 question.visual 또는 passage.visual을 사용하며, 아래 5가지 타입을 지원합니다:
  1) {"type":"chart","chartType":"bar"|"line"|"pie","title":"[자료 1] 제목","unit":"단위(%)","labels":["항목1","항목2","항목3"],"series":[{"name":"계열1","values":[30,50,20]}]}
  2) {"type":"diagram","title":"<그림> 제목","nodes":[{"id":"A","label":"핵심 개념 A"},{"id":"B","label":"핵심 개념 B"},{"id":"C","label":"결과 C"}],"edges":[{"from":"A","to":"B","label":"조건/작용"},{"from":"B","to":"C","label":"산출"}]}
  3) {"type":"table","title":"<표> 제목","headers":["구분","내용1","내용2"],"rows":[["항목A","값1","값2"],["항목B","값3","값4"]]}
  4) {"type":"chat","title":"누리 소통망 대화방 (동아리 발표 준비)","messages":[{"sender":"윤호","time":"오후 4:10","text":"발표 자료 초안 공유할게."},{"sender":"서연","time":"오후 4:12","text":"여기에 그래프를 추가하면 좋겠어."}]}
  5) {"type":"webpage","site":"○○일보 / ○○고등학교 누리집","title":"기사·게시글 제목","meta":"작성자 ○○○ | 2026.11.15. | 조회 412","body":"게시글/기사 본문 내용","comments":["댓글1: ...","댓글2: ..."]}

[회차별 다양성 지침]
${uniquePromptSeed}
[추가 요청사항]
${userPrompt || '2027학년도 수능 국어와 동등한 최고 난이도·완성도로 균형 있게 출제'}

반드시 아래 순수 JSON 형식만 출력하세요:
{"passages":[{"range":"[1~3]","header":"[1~3] 다음 글을 읽고 물음에 답하시오.","body":"지문 본문(문단 구분은 \n\n, ㉠~㉤, ⓐ~ⓔ 포함)","visual":null,"questions":[{"no":1,"stem":"1. 발문","box":"<보 기> 내용 없으면 빈 문자열","visual":null,"points":2,"choices":["① 선지1","② 선지2","③ 선지3","④ 선지4","⑤ 선지5"],"answer":"③","explain":"정답 및 오답 핵심 근거 2~3줄"}]}]}`;

  const safeParsePassages = (txt) => {
    if (!txt) return [];
    let cleaned = String(txt).replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const tryExtract = (raw) => {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.passages)) return parsed.passages;
      if (parsed && Array.isArray(parsed.data)) return parsed.data;
      if (parsed && parsed.passage && typeof parsed.passage === 'object') return [parsed.passage];
      if (parsed && Array.isArray(parsed.questions)) return [parsed];
      return [];
    };
    const m = cleaned.match(/\{[\s\S]*\}/) || cleaned.match(/\[[\s\S]*\]/);
    const candidate = m ? m[0] : cleaned;
    try {
      return tryExtract(candidate);
    } catch (e) {
      try {
        const fixed = candidate.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0019]+/g, ' ');
        return tryExtract(fixed);
      } catch (e2) {
        const recovered = [];
        const pMatches = candidate.match(/\{"range"\s*:[\s\S]*?"questions"\s*:\s*\[[\s\S]*?\]\s*\}/g) || [];
        for (const pm of pMatches) {
          try { recovered.push(JSON.parse(pm.replace(/,\s*([}\]])/g, '$1'))); } catch (e3) {}
        }
        return recovered;
      }
    }
  };

  const hydratePassagesLocally = (list) => {
    const CIRC = KICE_CIRC;
    const TARGET_3PT = KICE_3PT_TARGETS;
    return (Array.isArray(list) ? list : []).map(p => {
      if (!p || typeof p !== 'object') return p;
      const rng = String(p.range || '').trim();
      const bracketRng = rng ? (rng.startsWith('[') ? rng : `[${rng}]`) : '';
      const header = String(p.header || '').trim() || (bracketRng ? `${bracketRng} 다음 글을 읽고 물음에 답하시오.` : '다음 글을 읽고 물음에 답하시오.');
      const visual = p.visual || null;
      const questions = (Array.isArray(p.questions) ? p.questions : []).map(q => {
        if (!q || typeof q !== 'object') return q;
        const no = Number(q.no || 0);
        const rawChoices = Array.isArray(q.choices) ? q.choices : [];
        const choices = rawChoices.map((c, idx) => {
          const cs = String(c || '').trim();
          if (/^[①②③④⑤]/.test(cs)) return cs;
          return `${CIRC[idx] || (idx + 1)} ${cs}`;
        });
        const pts = (Number(q.points) === 2 || Number(q.points) === 3) ? Number(q.points) : (TARGET_3PT.has(no) ? 3 : 2);
        return {
          ...q,
          no,
          stem: kiceNormalizeStem(q.stem, no),
          box: typeof q.box === 'string' ? q.box : (q.box ? String(q.box) : ''),
          visual: q.visual || null,
          points: pts,
          choices,
          explain: String(q.explain || '').trim() || `정답: ${q.answer || ''}`
        };
      });
      return { ...p, header, visual, questions };
    });
  };

  const partErrors = [];
  const callGeminiJson = async (promptText, thinkBudget = 256, useFastModel = fastFallback, isHeavyPart = false, shardIndex = -1) => {
    const cgjStartedAt = Date.now();
    const configs = [
      { temperature: 0.75, maxOutputTokens: 16384, responseMimeType: 'application/json' },
      { temperature: 0.68, maxOutputTokens: 8192 }
    ];
    for (const genCfg of configs) {
      if (Date.now() - cgjStartedAt > 95000) break;
      const r = await callGeminiWithFallback(
        apiKey,
        {
          _fastThinking: true,
          _skipDiscover: true,
          _preferFast: Boolean(useFastModel),
          _shardIndex: shardIndex,
          _reqTimeoutMs: isHeavyPart ? 65000 : 55000,
          _thinkBudget: thinkBudget,
          _onStreamProgress: (charLen) => {
            const p = Math.min(85, 25 + Math.round((charLen / 5000) * 60));
            if (job && job.status === 'running') {
              if (p > Number(job.pct || 0)) job.pct = p;
              if (charLen > 0) job.msg = `지문·문항 수신 중 (${charLen.toLocaleString()}자)...`;
              job.updatedAt = Date.now();
            }
          },
          _onModelStatus: (mMsg) => {
            if (job && job.status === 'running' && mMsg) {
              job.msg = mMsg;
              job.updatedAt = Date.now();
            }
          },
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: genCfg
        },
        'chat'
      );
      if (r && r.text) {
        const list = safeParsePassages(r.text);
        if (list.length > 0) return list;
        partErrors.push('JSON 파싱 실패');
      } else {
        if (r && r.error) partErrors.push(r.error);
        if (r && r.error && /429/.test(r.error)) {
          break; // Already waited 12s & retried inside callGeminiWithFallback; don't double-wait!
        }
        const rFallback = await callGeminiWithFallback(
          apiKey,
          { _fastThinking: true, _skipDiscover: true, _forceNonSse: true, _preferFast: true, _reqTimeoutMs: 42000, _thinkBudget: 0, contents: [{ parts: [{ text: promptText }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 8192, responseMimeType: 'application/json' } },
          'chat'
        );
        if (rFallback && rFallback.text) {
          const list2 = safeParsePassages(rFallback.text);
          if (list2.length > 0) return list2;
        }
        break;
      }
      await new Promise(res => setTimeout(res, 600));
    }
    return [];
  };

  // Pass 1: Draft + Pass 2: KICE Review Committee Refinement (self-critique, expand short texts, fix dual-answers, verify visuals & modern formatting)
  const draftAndRefinePart = async (partName, partDesc, expectedRange, customBudget = 384, shardIndex = -1) => {
    const isReadPart = /^독서/.test(partName);
    const isLitPart = /소설|갈래|현대시/.test(partName);
    const leanPolicy = isReadPart
      ? `당신은 KICE 수능 국어 독서 출제위원입니다(1컷 84~91점, [3점] 포함).
[필수 규칙]
1) [V3.0 묵직한 4~5문단(문단당 350~450자, 짧은 토막 문단 금지)] [1~3] 1,000~1,200자 4문단(㉠·㉡·㉢ 밑줄, <보기> 1개, 어휘 금지) / [4~9] (가) 1,250자+([A] 포함)+(나) 1,150자+=2,400자+ +(나) 첫 문장 접속부사 금지+<보기> 2개+9번 다의어 / [10~13] 1,700~2,000자 5~6문단(인과·비례식)+3점 <보기> 300~480자+SVG(visual:{"type":"svg",...}, 그림 변수와 선지 100% 일치)+13번 바꿔쓰기(ⓐ~ⓔ) / [14~17] 1,700~2,000자 5~6문단(수치·Trade-off)+3점 <보기> 300~480자. 문단 끝 '이처럼/결국' AI 요약투 종결 절대 금지.
2) 영단어 병기 절대 금지(DNA·GDP 등 대문자 약어만 허용). '무조건/완전히/오직/항상/절대' 같은 극단적 오답 표현 금지(인과 역전·조건 누락·주체 치환 등 정교한 함정 출제). 13번 ⓐ~ⓔ는 본문에 각 1회만 표기하고 선지는 본문 단어 그대로 쓰지 말고 다른 한자어/유의어(① ⓐ: 소요(所要)된다)로 제시. 겹낫표(『...』) 금지·작은따옴표('...')만 사용. 발문/선지/box 내 볼드 금지 및 "<보 기>" 띄어쓰기 금지("<보기>"로만 표기). 비기출 발문("ㄱ과 ㄴ의 문맥적 의미...", 포괄적 원리 묻기) 금지. 지문 속 ㉠~㉤/ⓐ~ⓔ는 본문에 <u>로 실제 표기.
[시드/요청] ${uniquePromptSeed}
${userPrompt || ''}
JSON(header·visual:null·points·①~⑤번호 생략 가능—서버 자동 조립): {"passages":[{"range":"[1~3]","body":"본문(\\n\\n 문단 구분)","questions":[{"no":1,"stem":"1. 발문","box":"","choices":["선지1","선지2","선지3","선지4","선지5"],"answer":"③","explain":"핵심 근거(15자)"}]}]}`
      : (isLitPart
        ? `당신은 KICE 수능 국어 문학 출제위원입니다(1컷 84~91점, [3점] 포함).
[필수 규칙]
1) 절대 '○○ 계열 창작 재구성'을 지어내지 말고, 반드시 한국 문학사에 실존하는 기성 작가의 실제 작품 원문(예: 이태준 「달밤」·「돌다리」, 이규보 「슬견설」, 백석 「여승」, 박목월 「나그네」 등)만 인용하며 정확한 '- 작가명, 「작품명」 -'을 표기(AI 창작 가짜 시/소설·유파 오기 절대 금지), 단 기출 빈출작(레디메이드 인생·무진기행·장마·메밀꽃 필 무렵·봄봄·동백꽃·소나기·운수 좋은 날·날개·광장·난장이가 쏘아올린 작은 공·서시·별 헤는 밤·진달래꽃·사미인곡·속미인곡·관동별곡·춘향전·심청전·흥부전·홍길동전·구운몽·유충렬전 금지). 모든 개별 작품 끝에 "- 작가명, 「작품명」 -" 필수.
2) [V3.0 문학 절대 규격(소설 출처는 반드시 지문 맨 끝 1회만, PUA 옛한글 ☒ 금지·표준 한글 자모 사용)] [18~21] 현대소설·[27~30] 고전소설 각 1,850~2,200자(원문 호흡 대화·심리 유지). [22~26] 총 1,600~1,900자((가) 연시조 3~4수/가사 12행+ + (나) 시조/한시 + (다) 고전수필 950~1,200자). [31~34] 짧은 시 2편 금지! 반드시 패턴A(28~45행 장시 1편+단시 1편) 또는 패턴B(시2편+평론/수필 800자+).
3) 지문 핵심 시어·구절 4~8개는 <b>...</b> 진하게. 발문·<보기>·선지 내 볼드 금지·작은따옴표('...')만 사용(겹낫표·슬래시(/)·"<보 기>" 띄어쓰기 금지).
4) '무조건/완전히/오직/절대' 같은 뻔한 극단적 오답 금지. 금지 유형: 문학 문맥적 의미(① (가)의 발치:...), 이질적인 것은?, ⓐ~ⓔ 감상노트, 비대칭 비교("(가)의 '그러나'와 (나)의 시상 전개..."). 인라인 밑줄 문장은 ㉠ <u>...</u> 사용([A]는 여러 줄 대괄호 구간만).
[시드/요청] ${uniquePromptSeed}
${userPrompt || ''}
JSON(header·visual:null·points·①~⑤번호 생략 가능—서버 자동 조립): {"passages":[{"range":"[18~21]","body":"본문(\\n\\n 문단 구분)","questions":[{"no":18,"stem":"18. 발문","box":"","choices":["선지1","선지2","선지3","선지4","선지5"],"answer":"③","explain":"핵심 근거(15자)"}]}]}`
        : `당신은 KICE 수능 국어 선택과목(${elective}) 출제위원입니다(1컷 84~91점, [3점] 포함).
[필수 규칙]
1) 선택과목 35~45번(총 11문항)을 1문항도 빠짐없이 출제하세요.
2) 발문·<보기>·선지 내 볼드 금지·작은따옴표('...')만 사용(겹낫표·"<보 기>" 띄어쓰기 금지, "<보기>"로만 표기). 표·그래프 아래 '출처:' 금지.
3) 자료 2개 이상([자료 1], [자료 2])은 반드시 question.visuals 배열에 분리하고, 단일 자료는 visual(chart|diagram|table|chat|webpage)에 넣으세요. [40~45]·[44~45]에서 '아래 ~를 참고하시오' 같은 빈 플레이스홀더만 쓰지 말고, 반드시 (가)/(나) 본문·요약카드·시각자료에 실제 수치와 구체적 내용을 꽉 채우세요. 35~39번 문법은 고3 수능 수준의 복합 음운 변동·다층 복합어·정확한 중세 국어 옛한글을 사용하고, 대화방(chat)은 실제 고등학생 말투로 자연스럽게 작성하세요.
[추가 요청] ${userPrompt || '2027학년도 수능 수준'}
JSON(header·visual:null·points·①~⑤번호 생략 가능—서버 자동 조립): {"passages":[{"range":"[35~37]","body":"본문(\\n\\n 문단 구분)","questions":[{"no":35,"stem":"35. 발문","box":"","choices":["선지1","선지2","선지3","선지4","선지5"],"answer":"③","explain":"핵심 근거(15자)"}]}]}`);
    const blueprint = kiceBlueprintFor(expectedRange || partName, elective);
    const draftPrompt = `${leanPolicy}\n\n[이번에 출제할 파트: ${partName}]\n${partDesc}${blueprint ? '\n\n' + blueprint : ''}`;
    const draft = await callGeminiJson(draftPrompt, customBudget, fastFallback, /4~9|22~26|35~39|40~45/.test(String(expectedRange || '')), shardIndex);
    return Array.isArray(draft) ? draft : [];
  };

  const ensureRangeComplete = async (partName, partPassages, startNo, endNo, partDesc) => {
    let list = Array.isArray(partPassages) ? partPassages : [];
    const getMissing = (arr) => {
      const seen = new Set();
      arr.forEach(p => (p.questions || []).forEach(q => {
        const n = Number(q.no || 0);
        if (n >= startNo && n <= endNo) seen.add(n);
      }));
      const miss = [];
      for (let n = startNo; n <= endNo; n++) {
        if (!seen.has(n)) miss.push(n);
      }
      return miss;
    };

    for (let attempt = 0; attempt < 1; attempt++) {
      const missing = getMissing(list);
      if (missing.length === 0 && list.length > 0) break;

      await new Promise(r => setTimeout(r, 900));
      if (list.length === 0) {
        const retryPrompt = `${commonPolicy}\n\n[필수 출제 파트: ${partName}]\n${partDesc}\n${kiceBlueprintFor(`${startNo}~${endNo}`, elective)}\n반드시 ${startNo}번부터 ${endNo}번까지 총 ${endNo - startNo + 1}문항을 1문항도 빠짐없이 출제하세요.`;
        const retried = await callGeminiJson(retryPrompt, 0, true, false);
        if (retried.length > 0) list = retried;
        continue;
      }

      const existingSummary = list.map((p, idx) => {
        const qNos = (p.questions || []).map(q => Number(q.no || 0)).filter(Boolean).join(',');
        return `[지문 ${idx + 1}] range=${p.range || ''} (기존 문항: ${qNos})\n${String(p.body || '').slice(0, 2200)}`;
      }).join('\n\n');

      const fillPrompt = `${commonPolicy}\n\n[누락 문항 긴급 보충: ${partName}]
현재 ${startNo}~${endNo}번 중 다음 문항 번호가 누락되었습니다: [${missing.join(', ')}번]
아래 기존 지문 내용을 그대로 유지하고, 누락된 [${missing.join(', ')}번] 문항만 기존 지문에 어울리게 새로 출제해 JSON으로 출력하세요.
${kiceBlueprintFor(`${startNo}~${endNo}`, elective)}
(반드시 questions 배열에 누락된 번호 ${missing.join(', ')}를 모두 포함하고, 기존 지문의 range와 맞춰 주세요.)

[기존 지문 요약]
${existingSummary}

출력 JSON 형식: {"passages":[{"range":"[해당 범위]","header":"...","body":"","questions":[{"no":${missing[0]},"stem":"${missing[0]}. 발문","box":"","points":2,"choices":["① ...","② ...","③ ...","④ ...","⑤ ..."],"answer":"③","explain":"..."}]}]}`;
      const filled = await callGeminiJson(fillPrompt, 0, true, false);
      if (filled.length > 0) {
        filled.forEach(fp => {
          const fqs = Array.isArray(fp.questions) ? fp.questions.filter(q => missing.includes(Number(q.no || 0))) : [];
          if (!fqs.length) return;
          // Attach to matching existing passage by range or closest question numbers
          let target = list.find(ep => ep.range && fp.range && ep.range.replace(/\s+/g, '') === fp.range.replace(/\s+/g, ''));
          if (!target) {
            const fFirst = Number(fqs[0].no || 0);
            target = list.reduce((best, ep) => {
              const eFirst = Number((ep.questions && ep.questions[0] && ep.questions[0].no) || 0);
              const bFirst = Number((best.questions && best.questions[0] && best.questions[0].no) || 0);
              return Math.abs(eFirst - fFirst) < Math.abs(bFirst - fFirst) ? ep : best;
            }, list[0]);
          }
          if (target) {
            target.questions = [...(target.questions || []), ...fqs];
          } else {
            list.push(fp);
          }
        });
      }
    }
    return list;
  };

    const p3Spec = elective === '언어와 매체'
      ? `선택과목 '언어와 매체' 35~45번(총 11문항):
  - [35~36] 국어 문법/어문 규정 지문(1,200자+) + 2문항(36번은 <보 기> 자료표 포함 [3점]).
  - 37번, 38번, 39번: 각각 독립 문법·중세국어 문항(<학습 활동> 또는 <보 기>/<자 료> 표 포함).
  - [40~43] (가) 인터넷 방송/온라인 알림 + (나) 학생 블로그·카드뉴스(반드시 visual:{"type":"webpage",...} 또는 diagram 포함, 글자만 출제 금지) + 4문항.
  - [44~45] (가) 누리 소통망 메신저 대화방(반드시 visual:{"type":"chat",...} 포함) + (나) 발표 자료 슬라이드/특집 기사 웹 화면(반드시 visual:{"type":"webpage"|"table"|"chart",...} 포함, 절대 글만 있는 지문 금지) + 2문항.`
      : `선택과목 '화법과 작문' 35~45번(총 11문항):
  - [35~37] 학생 발표(1,100자+, (㉠~㉢ 자료 제시)) + 36번 [자료 1], [자료 2] (필요시 [자료 3])는 절대 1개 그래프에 합치지 말고 반드시 question.visuals 배열에 자료별로 각각 분리해 실제 기출 수준의 비교 표/다중 막대·꺾은선 그래프/구조화 도식으로 출제 + 3문항.
  - [38~42] (가) 학생들의 대화(반드시 passage.visual:{"type":"chat","title":"모둠 활동 대화방","messages":[...]} 형태로 메신저 대화방 UI로 구조화하거나 화자: 대사 형식 포함) + (나) 초고/보고서(합산 2,200자+) + 5문항.
  - [43~45] 작문 상황 + [초고](1,300자+) + 45번 <보기> 조사 결과는 실제 평가원 화작 기출처럼 [자료 1](설문 표/원형·막대 그래프)과 [자료 2](비교 추이 그래프/도표)를 question.visuals 배열에 별도 자료로 분리해 풍부하게 출제 + 3문항.`;

    const PART_DEFS = {
      p1: ['독서 1~9번', '공통과목 독서 1~9번(총 9문항): [1~3] 독서 이론(3문단 1,250~1,450자, 영단어 금지, ㉠ <u>구절</u>·㉡ <u>구절</u>·㉢ <u>구절</u> 밑줄 필수, <보기> 1개, 어휘 금지) + [4~9] 인문·사회 (가)/(나)((가) 3문단 1,350자([A] 포함) + (나) 4문단 1,450자, (나) 첫 문장 접속부사 금지, <보기> 2개, 9번 다의어 ⓐ, [3점] 포함). 반드시 1~9번(9문항)을 모두 출제하세요.', '1~9번', 1, 9],
      p2: ['독서 10~17번', '공통과목 독서 10~17번(총 8문항): [10~13] 과학·기술(5문단 1,950~2,150자, <보기> 1개, 13번 ⓐ~ⓔ 바꿔쓰기 1문항, [3점] 포함) + [14~17] 법·경제(4~5문단 1,950~2,150자, <보기> 1개 17번 사례형 6~7문장 320자+ [3점], 어휘 금지). 반드시 10~17번(8문항)을 모두 출제하세요.', '10~17번', 10, 17],
      p3_lit1: ['문학 18~26번', '공통과목 문학 18~26번(총 9문항): [18~21] 현대소설(2,400~2,800자, 비기출 참신 작품, [A] 구간) + [22~26] 갈래복합 (가) 시 + (나) 시 + (다) 수필(1,050~1,350자 1.5배 분량, 총 2,600자+, 각 작품 끝 "- 작가명, 「작품명」 -"). 반드시 18~26번(9문항)을 모두 출제하세요.', '18~26번', 18, 26],
      p4_lit2: ['문학 27~34번', '공통과목 문학 27~34번(총 8문항): [27~30] 고전소설(2,400~2,800자, [중략 줄거리]·어휘 각주 포함, 비기출 작품) + [31~34] 현대시 (가)/(나) 2편 전문(passage.body에 (가)·(나) 배치, "- 작가명, 「작품명」 -"). 반드시 27~34번(8문항)을 모두 출제하세요.', '27~34번', 27, 34],
      p5_elec: [`선택과목 ${elective} 35~45번`, p3Spec, '35~45번', 35, 45]
    };

    if (partKey && PART_DEFS[partKey]) {
      const [pName, pDesc, pRange, sNo, eNo] = PART_DEFS[partKey];
      const PART_BUDGETS = { p1: 0, p2: 0, p3_lit1: 0, p4_lit2: 0, p5_elec: 0 };
      const PART_SHARDS = { p1: 0, p2: 1, p3_lit1: 2, p4_lit2: 3, p5_elec: 4 };
      const partBudget = typeof PART_BUDGETS[partKey] === 'number' ? PART_BUDGETS[partKey] : 256;
      const partShard = typeof PART_SHARDS[partKey] === 'number' ? PART_SHARDS[partKey] : -1;
      updateJob(25, `${pName} 출제 중...`);
      let pRes = await draftAndRefinePart(pName, pDesc, pRange, partBudget, partShard);
      if (partKey === 'p5_elec' && (!Array.isArray(pRes) || pRes.length === 0)) {
        updateJob(50, `${pName} 2분할 경량 모드로 자동 재출제 중 (35~39번 / 40~45번)...`);
        const subA = `${elective} 35~39번(5문항만 출제): 35~37번 세트 + 38~39번 세트. 반드시 35~39번만 출력.`;
        const subB = `${elective} 40~45번(6문항만 출제): 40~43번 매체/작문 세트(visual 포함) + 44~45번 세트. 반드시 40~45번만 출력.`;
        const [resA, resB] = await Promise.all([
          draftAndRefinePart(`${elective} 35~39번`, subA, '35~39번', 0, 1),
          draftAndRefinePart(`${elective} 40~45번`, subB, '40~45번', 0, 2)
        ]);
        pRes = [...(Array.isArray(resA) ? resA : []), ...(Array.isArray(resB) ? resB : [])];
      }
      updateJob(70, `${pName} 누락 문항 검수 중...`);
      pRes = await ensureRangeComplete(pName, pRes, sNo, eNo, pDesc);
      if (Array.isArray(pRes) && pRes.length > 0) {
        try {
          const cachePath = path.join(__dirname, 'kice_cache.json');
          const cKey = partKey === 'p5_elec' ? `${partKey}_${elective}` : partKey;
          let cacheObj = {};
          if (fs.existsSync(cachePath)) {
            cacheObj = JSON.parse(fs.readFileSync(cachePath, 'utf8') || '{}') || {};
          }
          if (!Array.isArray(cacheObj[cKey])) cacheObj[cKey] = [];
          cacheObj[cKey].unshift(pRes);
          if (cacheObj[cKey].length > 12) cacheObj[cKey].length = 12;
          fs.writeFileSync(cachePath, JSON.stringify(cacheObj), 'utf8');
        } catch (ce) {}
      }
      if (!Array.isArray(pRes) || pRes.length === 0) {
        try {
          const { spawnSync } = require('child_process');
          const pyBank = spawnSync('python3', [path.join(__dirname, 'mock_engine.py')], {
            input: JSON.stringify({ mode: 'local_bank', partKey, elective }),
            encoding: 'utf8',
            timeout: 3000
          });
          if (pyBank && pyBank.status === 0 && pyBank.stdout) {
            const parsedBank = JSON.parse(pyBank.stdout.trim());
            if (parsedBank && parsedBank.ok && Array.isArray(parsedBank.passages) && parsedBank.passages.length > 0) {
              pRes = parsedBank.passages;
            }
          }
        } catch (be) {}
      }
      if (!Array.isArray(pRes) || pRes.length === 0) {
        const detail = [...new Set(partErrors)].slice(-2).join(' / ');
        job.status = 'error';
        job.error = `${pName} 생성 실패 (${detail || 'AI 응답 오류'})`;
        return;
      }
      pRes = hydratePassagesLocally(pRes);
      job.status = 'done';
      job.pct = 100;
      job.msg = `${pName} 완료`;
      job.result = { ok: true, partKey, passages: pRes };
      return;
    }

    updateJob(12, '1단계: 독서(1~17번) · 현대소설 · 갈래 복합(18~26번) 병렬 동시 출제 중...');
    const stagger = (ms, fn) => new Promise(r => setTimeout(r, ms)).then(fn);
    let [p1a, p1b, p2a_1, p2a_2] = await Promise.all([
      stagger(0, () => draftAndRefinePart('독서 1~9번', '공통과목 독서 1~9번(총 9문항): [1~3] 독서 이론(3문단 1,250~1,450자, 영단어 병기 금지, 반드시 지문에 ㉠ <u>구절</u>·㉡ <u>구절</u>·㉢ <u>구절</u> 밑줄과 연계 문항 포함, 3문항), [4~9] 인문·사회 주제 통합 (가)/(나)((가) 3문단 1,350자 + (나) 4문단 1,450자 합산 2,750~3,000자, 6문항, 9번은 어휘 문항, [3점] 포함).', '1~9번')),
      draftAndRefinePart('독서 10~17번', '공통과목 독서 10~17번(총 8문항): [10~13] 과학·기술(5문단 1,950~2,150자, 4문항, 13번은 어휘 바꿔 쓰기 1문항, [3점] 포함 — 과도한 이과 전공 지식·수식·전문 약어 배제, 지문 속 친절한 개념 정의와 직관적 비유·인과 설명만으로 문과 학생도 논리적으로 충분히 풀 수 있는 적정 난이도 유지), [14~17] 법·경제(4~5문단 1,950~2,150자, 4문항, 17번은 절대 어휘 문항 출제 금지 — 반드시 6~7문장 320자+ 사례형 <보 기> 추론·적용 [3점] 문항으로 출제).', '10~17번'),
      draftAndRefinePart('현대소설 18~21번', '공통과목 문학 [18~21] 현대소설(총 4문항, 18~21번): 2,400~2,800자, 7~10문단, 인물 대화·심리 서술·[A]/[B] 구간 포함. [중복 소재 금지: 채만식 레디메이드 인생, 김승옥 무진기행, 윤흥길 장마 등 자주 쓰인 작품은 피하고 매번 다른 작가·작품을 선정하세요.] 반드시 18~21번만 출제하세요.', '18~21번'),
      draftAndRefinePart('갈래 복합 22~26번', '공통과목 문학 [22~26] 갈래 복합 (가) 시(고전시가 또는 현대시) + (나) 시(현대시 또는 고전시가) + (다) 수필(고전수필 또는 현대수필) 3작품 구성(총 5문항, 22~26번): 특히 (다) 수필은 기존보다 1.5배 이상 긴 1,050~1,350자(4~5문단)의 충실한 산문 분량으로 작성해 전체 합산 2,600자 이상이 되게 하세요. 반드시 (가)·(나)는 시, (다)는 수필로 출제하고 비기출 작품을 선정해 각 작품 끝에 "- 작가명, 「작품명」 -"을 표기하세요. 반드시 22~26번만 출제하세요.', '22~26번')
    ]);
    updateJob(45, '1차 병렬 출제 완료 · 누락 문항 검수 중...');
    [p1a, p1b, p2a_1, p2a_2] = await Promise.all([
      ensureRangeComplete('독서 1~9번', p1a, 1, 9, '공통과목 독서 1~9번(총 9문항): [1~3] 독서 이론, [4~9] 인문·사회 (가)/(나).'),
      ensureRangeComplete('독서 10~17번', p1b, 10, 17, '공통과목 독서 10~17번(총 8문항): [10~13] 과학·기술(13번 어휘 1문항), [14~17] 법·경제(어휘 문항 없음).'),
      ensureRangeComplete('현대소설 18~21번', p2a_1, 18, 21, '공통과목 문학 [18~21] 현대소설(2,400자+, 4문항: 18, 19, 20, 21번).'),
      ensureRangeComplete('갈래 복합 22~26번', p2a_2, 22, 26, '공통과목 문학 [22~26] 갈래 복합(5문항: 22, 23, 24, 25, 26번).')
    ]);
    const p2a = [...p2a_1, ...p2a_2];

    updateJob(60, `2단계: 고전소설 · 현대시(27~34번) · 선택과목(${elective} 35~45번) 병렬 동시 출제 중...`);


    let [p2b_1, p2b_2, p3] = await Promise.all([
      draftAndRefinePart('고전소설 27~30번', '공통과목 문학 [27~30] 고전소설(총 4문항, 27~30번): 2,400~2,800자, 7~10문단, 인물 대화·고전 문체·사건 전개·[중략 줄거리]·[A] 구간·어휘 각주 포함. 반드시 27~30번만 출제하세요.', '27~30번'),
      draftAndRefinePart('현대시 31~34번', '공통과목 문학 [31~34] 현대시 (가)/(나) 2편 전문(총 4문항, 31~34번): passage.header="[31~34] 다음 글을 읽고 물음에 답하시오.", passage.body에 (가), (나) 시 배치 — 절대 문항 <보 기> 안에 시를 넣지 말 것! 반드시 31~34번만 출제하세요.', '31~34번'),
      draftAndRefinePart(`선택과목 ${elective} 35~45번`, p3Spec, '35~45번')
    ]);
    updateJob(85, '2차 병렬 출제 완료 · 누락 문항 최종 검수 중...');
    [p2b_1, p2b_2, p3] = await Promise.all([
      ensureRangeComplete('고전소설 27~30번', p2b_1, 27, 30, '공통과목 문학 [27~30] 고전소설(4문항: 27, 28, 29, 30번).'),
      ensureRangeComplete('현대시 31~34번', p2b_2, 31, 34, '공통과목 문학 [31~34] 현대시 (가)/(나)(4문항: 31, 32, 33, 34번).'),
      ensureRangeComplete(`선택과목 ${elective} 35~45번`, p3, 35, 45, `선택과목 '${elective}' 35~45번(총 11문항)을 빠짐없이 출제하세요.`)
    ]);
    const p2b = [...p2b_1, ...p2b_2];

    updateJob(96, '6단계: 1~45번(공통 34문항 + 선택 11문항) 누락 검증 및 조판 정리 중...');
    const seenGlobal = new Set();
    const rawAllPassages = [...p1a, ...p1b, ...p2a, ...p2b, ...p3].filter(p => p && typeof p === 'object');
    if (rawAllPassages.length === 0) {
      throw new Error(partErrors.slice(-2).join(' / ') || 'AI 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
    const passages = rawAllPassages.map(p => {
      let rawHdr = String(p.header || p.range || '').trim();
      let rawBody = String(p.body || '').trim();
      const hm = rawHdr.match(/^([\s\S]*?물음에\s*답하시오\.?)[\s\n]+([\s\S]+)$/);
      if (hm) {
        rawHdr = hm[1].trim();
        rawBody = (hm[2].trim() + (rawBody ? '\n\n' + rawBody : '')).trim();
      } else if (rawHdr.length > 90 && !rawBody) {
        rawBody = rawHdr;
        rawHdr = String(p.range || '').trim() + ' 다음 글을 읽고 물음에 답하시오.';
      }
      rawBody = rawBody
        .replace(/[\uE000-\uF8FF]/g, '')
        .replace(/\(([a-z][a-z\s,\-\/]{2,40})\)/g, '')
        .replace(/(\(나\)\s*)(?:그러나|하지만|반면|한편|그런데)[,\s]+/g, '$1');
      // firstQNum은 사용 전에 선언해야 함 (이전에는 선언 전 참조로 ReferenceError → 전체 출제 모드 항상 실패)
      const qsAll = Array.isArray(p.questions) ? p.questions : [];
      const firstQNum = Number((qsAll[0] && qsAll[0].no) || (String(p.range || '').match(/(\d+)/) || [])[1] || 0);
      rawBody = kiceEnforceAttribution(rawBody, firstQNum);
      const isLitPassage = firstQNum >= 18 && firstQNum <= 34;

      // Convert inline [A] <u>...</u> to ㉠ <u>...</u> in literature/reading prose
      if (/\[[A-D]\]\s*<u>/i.test(rawBody)) {
        const inlineMap = { '[A]': '㉠', '[B]': '㉡', '[C]': '㉢', '[D]': '㉣' };
        rawBody = rawBody.replace(/(\[[A-D]\])\s*(<u>)/gi, (_, tag, uTag) => `${inlineMap[tag.toUpperCase()] || '㉠'} ${uTag}`);
      }

      // In literature passages, strip stray <u>...</u> not preceded by ㉠~㉤/ⓐ~ⓔ (keep bold <b> instead)
      if (isLitPassage) {
        rawBody = rawBody.replace(/(?<![㉠-㉤ⓐ-ⓔ]\s*)<u>([^<]{1,25})<\/u>/gi, '<b>$1</b>');
      }

      // Auto-underline words referenced in "밑줄 친 '...'" stems ONLY for non-literature passages
      if (!isLitPassage) {
        qsAll.forEach(qq => {
          const st = String(qq && qq.stem || '');
          if (/밑줄\s*친/.test(st)) {
            for (const m of st.matchAll(/['‘]([^'’]{1,20})['’]/g)) {
              const w = m[1].trim();
              if (w && rawBody.includes(w) && !new RegExp(`<u>[^<]*${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^<]*<\/u>`).test(rawBody)) {
                rawBody = rawBody.replace(w, `<u>${w}</u>`);
              }
            }
          }
        });
      }

      // Guarantee every ㉠~㉤ marker referenced in stem/box exists in rawBody (or q.box)
      const circMarkers = ['㉠', '㉡', '㉢', '㉣', '㉤'];
      circMarkers.forEach(mk => {
        const refQ = qsAll.find(qq => new RegExp(mk).test(String(qq && qq.stem || '')));
        if (!refQ) return;
        const inBox = new RegExp(mk).test(String(refQ.box || ''));
        if (!rawBody.includes(mk) && !inBox) {
          const expStr = String(refQ.explain || '') + ' ' + (Array.isArray(refQ.choices) ? refQ.choices.join(' ') : '');
          const kwM = expStr.match(/['‘]([가-힣A-Za-z0-9\s]{2,18})['’]/);
          if (kwM && rawBody.includes(kwM[1].trim())) {
            const kw = kwM[1].trim();
            rawBody = rawBody.replace(kw, `${mk} <u>${kw}</u>`);
          } else {
            // Fallback: attach marker to the most relevant noun/phrase in the 2nd paragraph
            const parasTmp = rawBody.split(/\n+/);
            const targetIdx = parasTmp.length > 1 ? 1 : 0;
            const sentM = parasTmp[targetIdx] && parasTmp[targetIdx].match(/^([^.!?]{8,40})/);
            if (sentM) {
              const phrase = sentM[1].trim().split(/\s+/).slice(-2).join(' ');
              if (phrase && parasTmp[targetIdx].includes(phrase)) {
                parasTmp[targetIdx] = parasTmp[targetIdx].replace(phrase, `${mk} <u>${phrase}</u>`);
                rawBody = parasTmp.join('\n\n');
              }
            }
          }
        }
      });
      // Ensure ⓐ is present in p.body if a question asks about 문맥상 ⓐ
      const qsRaw = Array.isArray(p.questions) ? p.questions : [];
      const qA = qsRaw.find(qq => /문맥상\s*ⓐ/.test(String(qq && qq.stem || '')) && !/바꿔\s*쓰기/.test(String(qq && qq.stem || '')));
      if (qA && !rawBody.includes('ⓐ')) {
        const exp = String(qA.explain || '');
        const wm = exp.match(/['‘]([가-힣]{2,6})['’]/) || String(qA.stem || '').match(/['‘]([가-힣]{2,6})['’]/);
        if (wm && rawBody.includes(wm[1])) {
          rawBody = rawBody.replace(wm[1], `ⓐ${wm[1]}`);
        } else {
          const fallbackWordM = rawBody.match(/([가-힣]{2,4}(?:하다|되다|이다|지다|는다|었다|았다))/);
          if (fallbackWordM) rawBody = rawBody.replace(fallbackWordM[1], `ⓐ${fallbackWordM[1]}`);
        }
      }
      p = Object.assign({}, p, { header: rawHdr, body: rawBody });
      const qs = Array.isArray(p.questions) ? p.questions.map(q => {
        const no = Number(q.no || 0);
        if (no < 1 || no > 45 || seenGlobal.has(no)) return null;
        seenGlobal.add(no);
        let stem = String(q.stem || '').replace(/\s*\[[23]점\]\s*/g, ' ').replace(/<\s*보\s*기\s*>/g, '<보기>').replace(/\[\s*보\s*기\s*\]/g, '<보기>').replace(/\s{2,}/g, ' ').trim();
        if (no > 0 && !new RegExp('^' + no + '\\s*[\\.\\)]').test(stem)) {
          stem = `${no}. ${stem}`;
        }
        let qVisual = q.visual || null;
        let qVisuals = Array.isArray(q.visuals) ? q.visuals.filter(v => v && typeof v === 'object' && v.type) : null;
        let rawBoxVal = q.box;
        if (rawBoxVal && typeof rawBoxVal === 'object') {
          if (rawBoxVal.type && !qVisual) {
            qVisual = rawBoxVal;
            rawBoxVal = '';
          } else if (Array.isArray(rawBoxVal)) {
            rawBoxVal = rawBoxVal.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join('\n');
          } else {
            rawBoxVal = Object.entries(rawBoxVal).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n');
          }
        }
        let box = String(rawBoxVal || '')
          .replace(/\[object Object\]/g, '')
          .replace(/^\s*(?:<\s*보\s*기\s*>|\[\s*보\s*기\s*\])\s*/i, '')
          .replace(/^\s*[-•*]?\s*(?:labels|series|values|chartType|headers|rows)\s*:\s*.*$/gim, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        let choices = Array.isArray(q.choices) ? q.choices.map(c => String(c || '')) : [];
        choices = choices.map(c => String(c || '').replace(/'([^'\n]+?)\s*\/\s*([^'\n]+?)'/g, "'$1 $2'"));
        if ((no <= 17 || /문맥상\s*[ⓐ-ⓔ]/.test(stem)) && /문맥상\s*[ⓐ-ⓔ]|문맥적\s*의미/.test(stem)) {
          stem = stem
            .replace(/^(\d+\.\s*)다음은\s*위\s*글을\s*읽은\s*학생이\s*어휘\s*학습을\s*위해\s*정리한\s*내용이다\.\s*/i, '$1')
            .replace(/([ⓐ-ⓔ])\s*['"‘’“”][가-힣]+['"‘’“”]/g, '$1');
          if (/바꿔\s*쓰기/.test(stem)) {
            stem = stem
              .replace(/문맥상\s*([ⓐ-ⓔ])(?!\s*[~～-])\s*(?:을|를)?\s*바꿔\s*쓰기에/, '문맥상 ⓐ～ⓔ를 바꿔 쓰기에')
              .replace(/\s*\[학습\s*활동\][\s\S]*$/i, '')
              .replace(/\s*\*\s*다음\s*단어의\s*의미를[\s\S]*$/i, '')
              .trim();
            const symList = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ'];
            const cNums = ['①', '②', '③', '④', '⑤'];
            choices = choices.map((cs, ci) => {
              const arrM = cs.match(/^\s*([①②③④⑤])\s*([ⓐ-ⓔ])\s*[:：]?[\s\S]*?(?:->|→)\s*(.+)$/);
              if (arrM) {
                return `${arrM[1]} ${arrM[2]}: ${arrM[3].replace(/<\/?u>/gi, '').trim()}`;
              }
              const noSymM = cs.match(/^\s*([①②③④⑤])\s*(?![ⓐ-ⓔ])[^:：]+[:：]\s*(.+)$/);
              if (noSymM && ci < 5) {
                return `${cNums[ci]} ${symList[ci]}: ${noSymM[2].replace(/<\/?u>/gi, '').trim()}`;
              }
              const parenM = cs.match(/^\s*([①②③④⑤])\s*(?![ⓐ-ⓔ])[가-힣]+\s*\(([^)]+)\)\s*$/);
              if (parenM && ci < 5) {
                return `${cNums[ci]} ${symList[ci]}: ${parenM[2].replace(/<\/?u>/gi, '').trim()}`;
              }
              return cs;
            });
          } else if (/가까운\s*의미|문맥적\s*의미/.test(stem)) {
            choices = choices.map(cs => {
              if (/<u>/i.test(cs)) return cs;
              if (/[ⓐ-ⓔ]\s*[가-힣]+/.test(cs)) return cs.replace(/[ⓐ-ⓔ]\s*([가-힣]+)/g, '<u>$1</u>');
              return cs.replace(/([가-힣]{2,6})([\.!?]?\s*)$/, '<u>$1</u>$2');
            });
          }
        }
        box = box.replace(/<\s*보\s*기\s*>/g, '<보기>').replace(/\[\s*보\s*기\s*\]/g, '<보기>');
        choices = choices.map(c => String(c || '').replace(/<\s*보\s*기\s*>/g, '<보기>'));
        stem = kiceNormalizeStem(stem, no);
        return Object.assign({}, q, { no, stem, box, visual: qVisual, visuals: qVisuals, choices });
      }).filter(Boolean).sort((a, b) => a.no - b.no) : [];
      return Object.assign({}, p, { questions: qs });
    }).filter(p => p.questions.length > 0 || (p.body && p.body.length > 50))
      .sort((a, b) => ((a.questions[0] && a.questions[0].no) || 99) - ((b.questions[0] && b.questions[0].no) || 99));

    // Final global 1~45 completeness & choice/answer integrity audit
    const auditMissing = () => {
      const present = new Set();
      passages.forEach(p => {
        p.questions = (p.questions || []).filter(q =>
          q && Number(q.no) >= 1 && Number(q.no) <= 45 &&
          String(q.stem || '').trim().length >= 4 &&
          Array.isArray(q.choices) && q.choices.length === 5 &&
          String(q.answer || '').trim().length >= 1
        );
        p.questions.forEach(q => present.add(Number(q.no)));
      });
      const miss = [];
      for (let n = 1; n <= 45; n++) {
        if (!present.has(n)) miss.push(n);
      }
      return miss;
    };
    const missingGlobal = auditMissing();
    if (missingGlobal.length > 0 && passages.length > 0) {
      updateJob(98, `최종 검수: 누락·불완전 문항(${missingGlobal.join(', ')}번) 자동 복구 중...`);
      const ctxSummary = passages.map(p => {
        const qNos = (p.questions || []).map(q => q.no).join(',');
        return `[${p.range || ''}] (보유 문항: ${qNos})\n${String(p.body || '').slice(0, 1200)}`;
      }).join('\n\n').slice(0, 14000);
      const repairPrompt = `${commonPolicy}\n\n[최종 45문항 무결성 복구]
현재 전체 1~45번 중 다음 번호가 누락되었거나 선지(5개)·정답이 불완전합니다: [${missingGlobal.join(', ')}번]
아래 지문들과 맥락에 맞게 해당 번호(${missingGlobal.join(', ')}) 문항만 5지선다·정답·해설을 완벽히 채워 JSON으로 출력하세요.
[기존 지문]
${ctxSummary}`;
      const repaired = await callGeminiJson(repairPrompt);
      if (repaired.length > 0) {
        repaired.forEach(rp => {
          const rqs = (rp.questions || []).filter(q => missingGlobal.includes(Number(q.no || 0)) && Array.isArray(q.choices) && q.choices.length === 5);
          rqs.forEach(rq => {
            const qn = Number(rq.no);
            let targetP = passages.reduce((best, ep) => {
              const eFirst = Number((ep.questions && ep.questions[0] && ep.questions[0].no) || 99);
              const bFirst = Number((best.questions && best.questions[0] && best.questions[0].no) || 99);
              return Math.abs(eFirst - qn) < Math.abs(bFirst - qn) ? ep : best;
            }, passages[0]);
            if (targetP) {
              targetP.questions = [...(targetP.questions || []).filter(x => Number(x.no) !== qn), rq].sort((a, b) => a.no - b.no);
            }
          });
        });
      }
    }

    // 정답 분포 균형(기출처럼 ①~⑤ 고르게, 3연속 금지) + 3점 10문항(총 100점) 정규화
    const flatQs = passages.flatMap(p => p.questions || []);
    kiceRebalanceAnswers(flatQs);
    kiceNormalizePoints(flatQs);

    if (passages.length === 0) {
      const detail = [...new Set(partErrors)].slice(0, 3).join(' / ');
      job.status = 'error';
      job.error = `모의고사 생성에 실패했습니다. (${detail || 'AI 응답 파싱 오류'}) 다시 시도해 주세요.`;
      return;
    }
    job.status = 'done';
    job.pct = 100;
    job.msg = '최고 퀄리티 45문항 모의고사 제작 완료!';
    job.result = { ok: true, title, elective, passages };
  } catch (e) {
    job.status = 'error';
    job.error = '모의고사 생성 중 오류가 발생했습니다: ' + (e.message || '');
  }
}

// ===== Claude 검토위원: 정답 검증(직접 풀이) · 독서 지문 사실성 · 문학 원문 진위 · 난이도 판정 =====
// CLAUDE.md 규칙(외부 npm 패키지 금지)에 따라 공식 SDK 대신 Node 내장 fetch로 Messages API를 호출합니다.
const CLAUDE_REVIEW_MODEL = (process.env.CLAUDE_REVIEW_MODEL || 'claude-opus-5-5').trim();
const CLAUDE_REVIEW_EFFORT = (process.env.CLAUDE_REVIEW_EFFORT || 'high').trim();
const CLAUDE_REVIEW_CONCURRENCY = 4;
function getAnthropicKey() { return (process.env.ANTHROPIC_API_KEY || '').trim(); }

const CLAUDE_CIRC_ENUM = ['①', '②', '③', '④', '⑤'];
const CLAUDE_REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'setQuality', 'difficulty', 'passageFixes', 'literatureWorks', 'questions'],
  properties: {
    summary: { type: 'string' },
    setQuality: { type: 'integer' },
    difficulty: {
      type: 'object',
      additionalProperties: false,
      required: ['level', 'expectedCorrectRate', 'vsTarget', 'comment'],
      properties: {
        level: { type: 'string', enum: ['하', '중하', '중', '중상', '상', '최상'] },
        expectedCorrectRate: { type: 'integer' },
        vsTarget: { type: 'string', enum: ['too_easy', 'on_target', 'too_hard'] },
        comment: { type: 'string' }
      }
    },
    passageFixes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'excerpt', 'replacement', 'reason', 'confidence'],
        properties: {
          kind: { type: 'string', enum: ['factual_error', 'logic_error', 'unclear'] },
          excerpt: { type: 'string' },
          replacement: { type: 'string' },
          reason: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] }
        }
      }
    },
    literatureWorks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['attribution', 'authenticity', 'correctedAttribution', 'note'],
        properties: {
          attribution: { type: 'string' },
          authenticity: { type: 'string', enum: ['matches_known_text', 'minor_deviation', 'likely_fabricated_or_altered', 'wrong_attribution', 'cannot_verify'] },
          correctedAttribution: { type: 'string' },
          note: { type: 'string' }
        }
      }
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['no', 'solvedAnswer', 'verdict', 'issue', 'action', 'newAnswer', 'choiceIndex', 'newChoiceText', 'newExplain', 'confidence', 'expectedCorrectRate'],
        properties: {
          no: { type: 'integer' },
          solvedAnswer: { type: 'string', enum: [...CLAUDE_CIRC_ENUM, '복수정답', '정답없음'] },
          verdict: { type: 'string', enum: ['ok', 'wrong_key', 'multiple_answers', 'no_answer', 'flawed'] },
          issue: { type: 'string' },
          action: { type: 'string', enum: ['keep', 'change_answer', 'rewrite_choice', 'flag_only'] },
          newAnswer: { type: 'string', enum: [...CLAUDE_CIRC_ENUM, ''] },
          choiceIndex: { type: 'integer' },
          newChoiceText: { type: 'string' },
          newExplain: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          expectedCorrectRate: { type: 'integer' }
        }
      }
    }
  }
};

const CLAUDE_REVIEW_SYSTEM = `당신은 한국교육과정평가원 수능 국어 영역 검토위원입니다. AI가 출제한 모의고사 한 세트(지문 + 문항)를 받아, 학생에게 배포해도 되는지 엄격하게 검토하고 수정안을 제시합니다. 출력은 지정된 JSON 스키마로만, 모든 서술은 한국어로 씁니다.

[검토 절차]
1. 정답 검증: 각 문항을 제공된 정답 키를 보기 전에 지문과 <보기>만 근거로 직접 풀어 solvedAnswer에 적으세요. 그다음 정답 키와 비교합니다. 근거가 지문에 있는 선지가 둘 이상이면 '복수정답', 하나도 없으면 '정답없음'입니다.
   - verdict: ok(정답 키가 맞고 정답이 하나뿐) / wrong_key(정답 키가 틀리고 다른 선지 하나가 명확한 정답) / multiple_answers / no_answer / flawed(발문·선지 자체에 결함).
2. 독서 지문 사실성: [1~17] 독서 지문의 개념·원리·법리·인과 설명이 실제 학술적 사실과 다르거나 앞뒤가 모순되면 passageFixes에 넣으세요. excerpt는 지문 본문에서 글자 그대로 복사한 10~80자 구간이어야 하고, replacement는 같은 위치에 들어갈 수정 문장입니다. 원문자(㉠~㉤, ⓐ~ⓔ), [A] 표지, <u>·<b> 태그가 excerpt에 있으면 replacement에도 똑같이 남기세요. 문체 다듬기는 넣지 마세요.
3. 문학 원문 진위: [18~34] 문학 지문은 작품 끝 출처('- 작가명, 「작품명」 -')마다 literatureWorks 항목을 만드세요. 당신이 실제로 알고 있는 원문과 대조해 matches_known_text / minor_deviation(어휘·행 일부 차이) / likely_fabricated_or_altered(원문과 다르거나 지어낸 것으로 보임) / wrong_attribution(작가와 작품 연결 오류 — correctedAttribution에 올바른 '- 작가명, 「작품명」 -' 기재) / cannot_verify(원문을 확실히 알지 못함) 중 하나로 판정합니다. 기억이 불확실하면 반드시 cannot_verify를 쓰고 추측으로 판정하지 마세요. 문학 원문은 passageFixes로 고치지 말고 판정과 note만 남기세요. 문학이 아닌 세트는 빈 배열입니다.
4. 난이도: 목표는 2027학년도 수능 국어 수준(1등급 컷 원점수 84~91점)입니다. 문항별 expectedCorrectRate(예상 정답률 %, 0~100)와 세트 전체 difficulty를 판정하고, 목표 대비 쉬우면 too_easy, 어려우면 too_hard로 적으세요. setQuality는 0~100 배포 적합도입니다.

[수정 action 규칙 — 확신이 없으면 고치지 말고 flag_only]
- keep: 문제없음. newAnswer는 '', choiceIndex는 -1, newChoiceText·newExplain은 ''.
- change_answer: 정답 키만 틀렸고 solvedAnswer가 명확한 단일 정답일 때. newAnswer=solvedAnswer, newExplain에 정답 근거와 주요 오답 근거 2~3줄.
- rewrite_choice: 복수정답·정답없음·결함 선지를 선지 하나만 고쳐 해결할 수 있을 때. choiceIndex는 0~4(①=0), newChoiceText는 번호 기호 없는 선지 문장, newAnswer는 수정 후 정답, newExplain도 갱신. 수정 후 정답이 정확히 하나인지 다시 확인하세요. 세트가 too_easy일 때 정답을 바꾸지 않고 매력적인 오답 하나를 더 정교하게 다듬는 데에도 쓸 수 있습니다.
- flag_only: 사람이 직접 확인해야 하는 문제. issue에 무엇을 확인해야 하는지 구체적으로 쓰세요.
- confidence는 수정이 옳다고 확신하는 정도입니다. high가 아닌 수정은 자동 반영되지 않고 확인 목록으로 갑니다.
- questions 배열에는 입력된 모든 문항을 번호마다 정확히 한 번씩 넣으세요.`;

async function callClaudeReviewOnce(userText, { timeoutMs = 480000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': getAnthropicKey(),
        'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01'
      },
      body: JSON.stringify({
        model: CLAUDE_REVIEW_MODEL,
        max_tokens: 64000,
        stream: true,
        thinking: { type: 'adaptive' },
        output_config: { effort: CLAUDE_REVIEW_EFFORT, format: { type: 'json_schema', schema: CLAUDE_REVIEW_SCHEMA } },
        fallbacks: 'default',
        system: CLAUDE_REVIEW_SYSTEM,
        messages: [{ role: 'user', content: userText }]
      }),
      signal: ac.signal
    });
    if (!r.ok) {
      const errText = await r.text().catch(() => '');
      const e = new Error(`Claude API ${r.status}: ${errText.slice(0, 300)}`);
      e.status = r.status;
      e.retryAfter = Number(r.headers.get('retry-after') || 0);
      throw e;
    }
    // SSE 스트림 파싱 (긴 검토도 HTTP 헤더 타임아웃 없이 수신)
    const reader = r.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const texts = {};
    let buf = '';
    let stopReason = '';
    let servedModel = '';
    let streamErr = null;
    const handleEvent = (raw) => {
      const data = raw.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n');
      if (!data) return;
      let ev;
      try { ev = JSON.parse(data); } catch (pe) { return; }
      if (ev.type === 'message_start' && ev.message) servedModel = ev.message.model || servedModel;
      else if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'text') texts[ev.index] = ev.content_block.text || '';
      else if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') texts[ev.index] = (texts[ev.index] || '') + (ev.delta.text || '');
      else if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason) stopReason = ev.delta.stop_reason;
      else if (ev.type === 'error') streamErr = ev.error || { message: 'stream error' };
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        handleEvent(buf.slice(0, idx));
        buf = buf.slice(idx + 2);
      }
    }
    if (buf.trim()) handleEvent(buf);
    if (streamErr) {
      const e = new Error(`Claude 스트림 오류: ${streamErr.message || streamErr.type || ''}`);
      e.status = streamErr.type === 'overloaded_error' ? 529 : 500;
      throw e;
    }
    if (stopReason === 'refusal') throw new Error('Claude가 이 세트의 검토를 거절했습니다(refusal).');
    if (stopReason === 'max_tokens') throw new Error('검토 응답이 길이 한도에서 잘렸습니다.');
    const idxs = Object.keys(texts).map(Number).sort((a, b) => a - b);
    const finalText = idxs.length ? texts[idxs[idxs.length - 1]] : '';
    return { review: JSON.parse(finalText), model: servedModel || CLAUDE_REVIEW_MODEL };
  } finally {
    clearTimeout(timer);
  }
}

async function callClaudeReviewWithRetry(userText) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await callClaudeReviewOnce(userText);
    } catch (e) {
      lastErr = e;
      const retryable = !e.status || e.status === 429 || e.status === 529 || e.status >= 500;
      if (!retryable || attempt === 2) break;
      const waitMs = e.retryAfter ? Math.min(60000, e.retryAfter * 1000) : 4000 * (attempt + 1);
      await new Promise(r => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

function buildClaudeReviewInput(p, elective) {
  const qs = (p.questions || []).map(q => ({
    no: q.no, stem: q.stem, box: q.box || '', visual: q.visual || null, visuals: q.visuals || null,
    points: q.points, choices: q.choices
  }));
  const keys = (p.questions || []).map(q => ({ no: q.no, answer: q.answer, explain: q.explain || '' }));
  return `[선택과목] ${elective}
[검토할 세트] ${p.range || ''}
${p.header || ''}

[지문 본문]
${p.body || '(지문 없음 — 독립 문항)'}
${p.visual ? `\n[지문 시각 자료(JSON)]\n${JSON.stringify(p.visual)}` : ''}

[문항(JSON) — 먼저 정답 키 없이 직접 푸세요]
${JSON.stringify(qs, null, 1)}

[출제자 정답 키·해설(JSON) — 직접 푼 뒤에만 대조하세요]
${JSON.stringify(keys, null, 1)}`;
}

// Claude 검토 결과를 안전 규칙에 따라 반영 (high 확신 + 형식 검증 통과분만 자동 수정, 나머지는 확인 목록)
function applyClaudeReview(p, review, report) {
  const rng = p.range || (p.questions && p.questions[0] ? `${p.questions[0].no}번~` : '');
  const firstNo = Number((p.questions && p.questions[0] && p.questions[0].no) || 0);
  const isLit = firstNo >= 18 && firstNo <= 34;
  const markerList = (s) => (String(s).match(/[㉠-㉤ⓐ-ⓔ]|\[[A-E]\]|<\/?[ub]>/g) || []).sort().join('');

  (review.passageFixes || []).forEach(fx => {
    const ex = String(fx.excerpt || '');
    const rep = String(fx.replacement || '');
    const body = String(p.body || '');
    const occurrences = ex ? body.split(ex).length - 1 : 0;
    const safe = !isLit && fx.confidence === 'high' && ex.length >= 4 && rep.length >= 2 && rep.length <= ex.length * 3 + 60 &&
      occurrences === 1 && markerList(ex) === markerList(rep);
    if (safe) {
      p.body = body.replace(ex, rep);
      report.applied.push({ where: rng, type: '지문 수정', detail: `"${ex}" → "${rep}" (${fx.reason})` });
    } else {
      report.flags.push({ where: rng, type: '지문 확인 필요', detail: `${fx.reason} — 문제 구간: "${ex}"${rep ? ` / 제안: "${rep}"` : ''}` });
    }
  });

  (review.literatureWorks || []).forEach(w => {
    const entry = { where: rng, attribution: w.attribution, authenticity: w.authenticity, note: w.note, corrected: '' };
    if (w.authenticity === 'wrong_attribution' && w.correctedAttribution) {
      const wrongLine = String(w.attribution || '').trim();
      const fixed = String(w.correctedAttribution).trim();
      const body = String(p.body || '');
      if (wrongLine && /「[^」]+」/.test(fixed) && body.split(wrongLine).length - 1 === 1) {
        p.body = body.replace(wrongLine, fixed);
        entry.corrected = fixed;
        report.applied.push({ where: rng, type: '출처 수정', detail: `${wrongLine} → ${fixed}` });
      }
    }
    if (w.authenticity !== 'matches_known_text' && !entry.corrected) {
      report.flags.push({ where: rng, type: '문학 원문 확인 필요', detail: `${w.attribution}: ${w.note}` });
    }
    report.literature.push(entry);
  });

  const byNo = new Map((p.questions || []).map(q => [Number(q.no), q]));
  (review.questions || []).forEach(rq => {
    const q = byNo.get(Number(rq.no));
    if (!q) return;
    report.questionRates.push({ no: Number(q.no), points: Number(q.points) || 2, rate: Math.max(0, Math.min(100, Number(rq.expectedCorrectRate) || 0)) });
    const newAns = CLAUDE_CIRC_ENUM.includes(rq.newAnswer) ? rq.newAnswer : '';
    let applied = false;
    if (rq.confidence === 'high' && rq.action === 'change_answer' && newAns && newAns !== q.answer && rq.solvedAnswer === newAns) {
      report.applied.push({ where: `${q.no}번`, type: '정답 수정', detail: `${q.answer} → ${newAns} (${rq.issue})` });
      q.answer = newAns;
      if (rq.newExplain) q.explain = rq.newExplain;
      applied = true;
    } else if (rq.confidence === 'high' && rq.action === 'rewrite_choice' && Number.isInteger(rq.choiceIndex) && rq.choiceIndex >= 0 && rq.choiceIndex <= 4 &&
               Array.isArray(q.choices) && q.choices.length === 5) {
      const txt = String(rq.newChoiceText || '').replace(/^\s*[①②③④⑤]\s*/, '').trim();
      if (txt && txt.length <= 400) {
        const before = q.choices[rq.choiceIndex];
        q.choices[rq.choiceIndex] = `${CLAUDE_CIRC_ENUM[rq.choiceIndex]} ${txt}`;
        if (newAns) q.answer = newAns;
        if (rq.newExplain) q.explain = rq.newExplain;
        report.applied.push({ where: `${q.no}번`, type: '선지 수정', detail: `${before} → ${q.choices[rq.choiceIndex]} (${rq.issue})` });
        applied = true;
      }
    }
    if (!applied && (rq.verdict !== 'ok' || rq.action === 'flag_only' || rq.action === 'change_answer' || rq.action === 'rewrite_choice')) {
      report.flags.push({ where: `${q.no}번`, type: rq.verdict === 'ok' ? '검토 의견' : '문항 확인 필요', detail: `${rq.issue || rq.verdict} (Claude 풀이: ${rq.solvedAnswer}, 정답 키: ${q.answer})` });
    }
  });

  report.sets.push({
    range: rng,
    quality: Number(review.setQuality) || 0,
    level: review.difficulty && review.difficulty.level,
    expectedCorrectRate: review.difficulty && review.difficulty.expectedCorrectRate,
    vsTarget: review.difficulty && review.difficulty.vsTarget,
    comment: review.difficulty && review.difficulty.comment,
    summary: review.summary
  });
}

async function runClaudeReviewJob(jobId, passagesIn, { title, elective }) {
  const job = KOREAN_MOCK_JOBS[jobId];
  const passages = JSON.parse(JSON.stringify(passagesIn));
  const report = { model: CLAUDE_REVIEW_MODEL, effort: CLAUDE_REVIEW_EFFORT, sets: [], applied: [], flags: [], literature: [], questionRates: [], failedSets: [] };
  const targets = passages.filter(p => Array.isArray(p.questions) && p.questions.length > 0);
  let done = 0;
  let cursor = 0;
  const servedModels = new Set();
  const update = (msg) => {
    if (!job) return;
    job.pct = Math.min(95, 5 + Math.round((done / Math.max(1, targets.length)) * 88));
    job.msg = msg;
    job.updatedAt = Date.now();
  };
  update(`Claude 검토 시작 (0/${targets.length} 세트)...`);
  const worker = async () => {
    while (cursor < targets.length) {
      const p = targets[cursor++];
      try {
        const { review, model } = await callClaudeReviewWithRetry(buildClaudeReviewInput(p, elective));
        servedModels.add(model);
        applyClaudeReview(p, review, report);
      } catch (e) {
        report.failedSets.push({ range: p.range || '', error: String(e && e.message || e).slice(0, 200) });
      }
      done++;
      update(`Claude 검토 중: 정답 풀이·지문·원문·난이도 확인 (${done}/${targets.length} 세트)`);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(CLAUDE_REVIEW_CONCURRENCY, targets.length) }, worker));
    if (targets.length > 0 && report.failedSets.length === targets.length) {
      job.status = 'error';
      job.error = `Claude 검토 실패: ${report.failedSets[0].error}`;
      return;
    }
    // 정답 수정 후 분포가 치우치면 다시 균형 (선지·해설 번호 함께 교환)
    kiceRebalanceAnswers(passages.flatMap(p => p.questions || []));
    const totalPts = report.questionRates.reduce((a, q) => a + q.points, 0);
    report.expectedAvgScore = totalPts ? Math.round(report.questionRates.reduce((a, q) => a + q.points * q.rate / 100, 0) * 10) / 10 : null;
    report.reviewedQuestions = report.questionRates.length;
    report.servedModels = [...servedModels];
    delete report.questionRates;
    let qaReport = null;
    try {
      const { spawnSync } = require('child_process');
      const pyAudit = spawnSync('python3', [path.join(__dirname, 'mock_engine.py')], { input: JSON.stringify({ mode: 'audit', passages }), encoding: 'utf8', timeout: 2500 });
      if (pyAudit && pyAudit.status === 0 && pyAudit.stdout) qaReport = JSON.parse(pyAudit.stdout.trim());
    } catch (ae) {}
    job.status = 'done';
    job.pct = 100;
    job.msg = `Claude 검토 완료 (자동 수정 ${report.applied.length}건 · 확인 필요 ${report.flags.length}건)`;
    job.result = { ok: true, title, elective, passages, claudeReview: report, qaReport };
  } catch (e) {
    job.status = 'error';
    job.error = 'Claude 검토 중 오류: ' + (e && e.message || '');
  }
}

app.post('/api/korean-mock-generate/claude-review', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  if (!getAnthropicKey()) {
    return res.status(503).json({ ok: false, code: 'NO_KEY', error: 'ANTHROPIC_API_KEY가 설정되어 있지 않아 Claude 검토를 건너뜁니다.' });
  }
  const { title = 'AI 자체제작 모의고사', elective = '화법과 작문', passages = [] } = req.body || {};
  if (!Array.isArray(passages) || passages.length === 0 || passages.length > 30) {
    return res.status(400).json({ ok: false, error: '검토할 지문 세트가 올바르지 않습니다.' });
  }
  const jobId = 'kreview_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
  KOREAN_MOCK_JOBS[jobId] = { id: jobId, status: 'running', pct: 2, msg: 'Claude 검토 준비 중...', createdAt: Date.now(), updatedAt: Date.now(), result: null, error: '' };
  runClaudeReviewJob(jobId, passages, { title: String(title).slice(0, 120), elective: String(elective).slice(0, 40) });
  res.json({ ok: true, jobId });
});

app.post('/api/korean-mock-generate/start', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ ok: false, error: 'GEMINI_API_KEY가 설정되어 있지 않습니다.' });
  }
  const { title = 'AI 자체제작 모의고사 1회', elective = '화법과 작문', userPrompt = '', partKey = '', fastFallback = false } = req.body || {};
  const jobId = 'kmock_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  KOREAN_MOCK_JOBS[jobId] = {
    id: jobId,
    status: 'running',
    pct: 3,
    msg: 'v170 KICE V4.1 무한다양성·무결성 출제 시작...',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    result: null,
    error: ''
  };
  // Clean old jobs > 1 hour
  for (const [k, v] of Object.entries(KOREAN_MOCK_JOBS)) {
    if (Date.now() - v.createdAt > 3600000) delete KOREAN_MOCK_JOBS[k];
  }
  runHighQualityKoreanMockJob(jobId, { title, elective, userPrompt, apiKey, partKey, fastFallback: Boolean(fastFallback) });
  res.json({ ok: true, jobId });
});

app.get('/api/korean-mock-generate/status/:jobId', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const job = KOREAN_MOCK_JOBS[req.params.jobId];
  if (!job) {
    return res.status(404).json({ ok: false, error: '출제 작업을 찾을 수 없습니다.' });
  }
  if (job.status === 'done') {
    const outPayload = { ok: true, status: 'done', pct: 100, msg: job.msg, data: job.result };
    delete KOREAN_MOCK_JOBS[req.params.jobId];
    return res.json(outPayload);
  }
  if (job.status === 'error') {
    return res.json({ ok: false, status: 'error', pct: job.pct, error: job.error });
  }
  res.json({ ok: true, status: 'running', pct: job.pct, msg: job.msg });
});

app.post('/api/korean-mock-generate/finalize', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const { title = 'AI 자체제작 모의고사 1회', elective = '화법과 작문', rawPassages = [] } = req.body || {};
  try {
    const seenGlobal = new Set();
    const passages = (Array.isArray(rawPassages) ? rawPassages : []).filter(p => p && typeof p === 'object').map(p => {
      let rawHdr = String(p.header || p.range || '').trim();
      let rawBody = String(p.body || '').trim();
      const hm = rawHdr.match(/^([\s\S]*?물음에\s*답하시오\.?)([\s\n]+)([\s\S]+)$/);
      if (hm) {
        rawHdr = hm[1].trim();
        rawBody = (hm[3].trim() + (rawBody ? '\n\n' + rawBody : '')).trim();
      } else if (rawHdr.length > 90 && !rawBody) {
        rawBody = rawHdr;
        rawHdr = String(p.range || '').trim() + ' 다음 글을 읽고 물음에 답하시오.';
      }
      rawBody = rawBody
        .replace(/[-]/g, '')
        .replace(/\(([a-z][a-z\s,\-\/]{2,40})\)/g, '')
        .replace(/(\(나\)\s*)(?:그러나|하지만|반면|한편|그런데)[,\s]+/g, '$1');
      const qsAll = Array.isArray(p.questions) ? p.questions : [];
      const firstQNum = Number((qsAll[0] && qsAll[0].no) || (String(p.range || '').match(/(\d+)/) || [])[1] || 0);
      rawBody = kiceEnforceAttribution(rawBody, firstQNum);
      const isLitPassage = firstQNum >= 18 && firstQNum <= 34;
      if (/\[[A-D]\]\s*<u>/i.test(rawBody)) {
        const inlineMap = { '[A]': '㉠', '[B]': '㉡', '[C]': '㉢', '[D]': '㉣' };
        rawBody = rawBody.replace(/(\[[A-D]\])\s*(<u>)/gi, (_, tag, uTag) => `${inlineMap[tag.toUpperCase()] || '㉠'} ${uTag}`);
      }
      if (isLitPassage) {
        rawBody = rawBody.replace(/(?<![㉠-㉤ⓐ-ⓔ]\s*)<u>([^<]{1,25})<\/u>/gi, '<b>$1</b>');
      }
      ['㉠', '㉡', '㉢', '㉣', '㉤'].forEach(mk => {
        const refQ = qsAll.find(qq => new RegExp(mk).test(String(qq && qq.stem || '')));
        if (!refQ) return;
        const inBox = new RegExp(mk).test(String(refQ.box || ''));
        if (!rawBody.includes(mk) && !inBox) {
          const expStr = String(refQ.explain || '') + ' ' + (Array.isArray(refQ.choices) ? refQ.choices.join(' ') : '');
          const kwM = expStr.match(/['‘]([가-힣A-Za-z0-9\s]{2,18})['’]/);
          if (kwM && rawBody.includes(kwM[1].trim())) {
            const kw = kwM[1].trim();
            rawBody = rawBody.replace(kw, `${mk} <u>${kw}</u>`);
          } else {
            const parasTmp = rawBody.split(/\n+/);
            const targetIdx = parasTmp.length > 1 ? 1 : 0;
            const sentM = parasTmp[targetIdx] && parasTmp[targetIdx].match(/^([^.!?]{8,40})/);
            if (sentM) {
              const phrase = sentM[1].trim().split(/\s+/).slice(-2).join(' ');
              if (phrase && parasTmp[targetIdx].includes(phrase)) {
                parasTmp[targetIdx] = parasTmp[targetIdx].replace(phrase, `${mk} <u>${phrase}</u>`);
                rawBody = parasTmp.join('\n\n');
              }
            }
          }
        }
      });
      const qA = qsAll.find(qq => /문맥상\s*ⓐ/.test(String(qq && qq.stem || '')) && !/바꿔\s*쓰기/.test(String(qq && qq.stem || '')));
      if (qA && !rawBody.includes('ⓐ')) {
        const exp = String(qA.explain || '');
        const wm = exp.match(/['‘]([가-힣]{2,6})['’]/) || String(qA.stem || '').match(/['‘]([가-힣]{2,6})['’]/);
        if (wm && rawBody.includes(wm[1])) rawBody = rawBody.replace(wm[1], `ⓐ${wm[1]}`);
      }
      const qs = qsAll.map(q => {
        const no = Number(q.no || 0);
        if (no < 1 || no > 45 || seenGlobal.has(no)) return null;
        seenGlobal.add(no);
        let stem = String(q.stem || '').replace(/\s*\[[23]점\]\s*/g, ' ').replace(/<\s*보\s*기\s*>/g, '<보기>').replace(/\[\s*보\s*기\s*\]/g, '<보기>').replace(/\s{2,}/g, ' ').trim();
        if (no > 0 && !new RegExp('^' + no + '\\s*[\\.\\)]').test(stem)) stem = `${no}. ${stem}`;
        stem = kiceNormalizeStem(stem, no);
        let qVisual = q.visual || null;
        let qVisuals = Array.isArray(q.visuals) ? q.visuals.filter(v => v && typeof v === 'object' && v.type) : null;
        let box = String(typeof q.box === 'string' ? q.box : '').replace(/<\s*보\s*기\s*>/g, '<보기>').replace(/\[\s*보\s*기\s*\]/g, '<보기>').trim();
        let choices = (Array.isArray(q.choices) ? q.choices : []).map(c => String(c || '').replace(/<\s*보\s*기\s*>/g, '<보기>').replace(/'([^'\n]+?)\s*\/\s*([^'\n]+?)'/g, "'$1 $2'"));
        return Object.assign({}, q, { no, stem, box, visual: qVisual, visuals: qVisuals, choices });
      }).filter(Boolean).sort((a, b) => a.no - b.no);
      return Object.assign({}, p, { header: rawHdr, body: rawBody, questions: qs });
    }).filter(p => p.questions.length > 0 || (p.body && p.body.length > 50))
      .sort((a, b) => ((a.questions[0] && a.questions[0].no) || 99) - ((b.questions[0] && b.questions[0].no) || 99));
    // Deduplicate ⓐ~ⓔ in 바꿔 쓰기 passages & fix bold-only ⓐ target word
    passages.forEach(p => {
      const qs = p.questions || [];
      const qSub = qs.find(qq => /바꿔\s*쓰기/.test(String(qq && qq.stem || '')));
      if (qSub && p.body) {
        const seenSym = new Set();
        p.body = p.body.replace(/([ⓐ-ⓔ])/g, (m, sym) => {
          if (seenSym.has(sym)) return '';
          seenSym.add(sym);
          return sym;
        });
      }
      const qCtx = qs.find(qq => /문맥상\s*ⓐ/.test(String(qq && qq.stem || '')) && !/바꿔\s*쓰기/.test(String(qq && qq.stem || '')));
      if (qCtx && p.body && !p.body.includes('ⓐ')) {
        const bm = p.body.match(/<b>([가-힣]{2,6})<\/b>/);
        if (bm) {
          p.body = p.body.replace(bm[0], `ⓐ<u>${bm[1]}</u>`);
        }
      }
    });

    // 정답 분포 균형: 선지 순서형·<보기> 조합형은 고정, 해설의 번호도 양방향 교환(이전엔 한쪽만 치환되어 해설이 어긋남)
    const allQsForBal = passages.flatMap(p => p.questions || []);
    kiceRebalanceAnswers(allQsForBal);

    // 배점 정규화 (2점 35 + 3점 10 = 100점)
    kiceNormalizePoints(allQsForBal);

    if ((process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || process.env.OPENROUTER_API_KEY || '').trim()) {
      await reviewMockQualityWithAux(passages);
    }

    const presentNos = new Set();
    passages.forEach(p => (p.questions || []).forEach(q => presentNos.add(Number(q.no))));
    if (presentNos.size === 0) {
      return res.status(502).json({ ok: false, error: 'AI 응답을 받지 못했습니다. (API 한도 초과 또는 일시 장애) 잠시 후 다시 시도해 주세요.' });
    }
    let qaReport = null;
    if (mockOrch && mockOrch.hasPython3 && mockOrch.hasPython3()) {
      try {
        const { spawnSync } = require('child_process');
        const pyAudit = spawnSync('python3', [path.join(__dirname, 'mock_engine.py')], {
          input: JSON.stringify({ mode: 'audit', passages }),
          encoding: 'utf8',
          timeout: 2500
        });
        if (pyAudit && pyAudit.status === 0 && pyAudit.stdout) {
          qaReport = JSON.parse(pyAudit.stdout.trim());
        }
      } catch (e) {}
    }
    return res.json({ ok: true, title, elective, passages, qaReport, claudeReviewAvailable: Boolean(getAnthropicKey()) });
  } catch (e) {
    return res.status(500).json({ ok: false, error: '최종 조판 중 오류: ' + (e.message || '') });
  }
});

app.post('/api/korean-mock-generate', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return res.status(503).json({ ok: false, error: 'GEMINI_API_KEY가 설정되어 있지 않습니다.' });
  const { title = 'AI 자체제작 모의고사 1회', elective = '화법과 작문', userPrompt = '' } = req.body || {};
  const jobId = 'kmock_sync_' + Date.now();
  KOREAN_MOCK_JOBS[jobId] = { id: jobId, status: 'running', pct: 3, msg: '출제 중...', createdAt: Date.now(), updatedAt: Date.now(), result: null, error: '' };
  await runHighQualityKoreanMockJob(jobId, { title, elective, userPrompt, apiKey });
  const job = KOREAN_MOCK_JOBS[jobId];
  delete KOREAN_MOCK_JOBS[jobId];
  if (job && job.status === 'done') return res.json(job.result);
  return res.status(502).json({ ok: false, error: (job && job.error) || '모의고사 생성 실패' });
});

app.post('/api/korean-explain', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAuth(req, res)) return;
  if (!checkRateLimit(`kexp::${getClientIp(req)}`, 20, 5 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ ok: false, error: '서버에 GEMINI_API_KEY가 설정되어 있지 않습니다.' });
  }
  const { year, type, questionNo, choiceFocus, userQuestion, examText, answerText, pageImagesBase64, chatHistory } = req.body || {};
  const qNo = Number(questionNo || 0);
  const typeLabel = type === '수능' ? '대학수학능력시험(수능)' : `${type || ''} 학력평가`;
  const imgs = Array.isArray(pageImagesBase64) ? pageImagesBase64.slice(0, 3) : [];

  const sysPrompt = `당신은 대한민국 수능·평가원 국어 영역 최고 전문가입니다.
제공된 기출 시험지 원문(및 이미지/해설지 참고)을 바탕으로 학생의 질문에 정확하고 명쾌하게 답하세요.

[답변 작성 원칙]
1. 반드시 제공된 시험지 지문·문제·선지 내용을 근거로 설명하세요. 추측이나 지문에 없는 내용을 지어내지 마세요.
2. 아래 구조로 알기 쉽게 정리하세요:
   - **핵심 지문 근거**: 해당 문항이 묻는 지문의 핵심 문장/문단 요점
   - **정답 선지 해설**: 정답 번호와 왜 그 선지가 지문과 정확히 일치하는지
   - **오답 선지 분석**: ${choiceFocus && choiceFocus !== '전체' ? `${choiceFocus}번 선지를 중심으로` : '주요 오답 선지(①~⑤)가'} 지문의 어떤 부분과 어긋나서 틀렸는지 구체적으로 설명
3. 학생이나 과외 선생님이 바로 수업에 쓸 수 있게 명확하고 논리적인 한국어로 작성하세요.`;

  const userMsg = `[시험 정보] ${year || ''}학년도 ${typeLabel} 국어 영역 ${qNo > 0 ? `${qNo}번 문항` : '지문 내용 전체'}
[분석 대상] ${qNo > 0 ? (choiceFocus && choiceFocus !== '전체' ? `${choiceFocus}번 선지 중심` : '전체 선지(①~⑤)') : '지문 독해 · 구조 · 핵심 개념 해설'}
[질문] ${userQuestion || (qNo > 0 ? `${qNo}번 문제의 정답 이유와 오답 선지가 틀린 이유를 지문 근거로 자세히 설명해 주세요.` : '해당 지문의 핵심 구조, 주제, 어려운 개념이나 문장 의미를 알기 쉽게 설명해 주세요.')}

${examText ? `[시험지 추출 원문]\n${String(examText).slice(0, 14000)}\n` : ''}
${answerText ? `[정답/해설지 참고]\n${String(answerText).slice(0, 4000)}\n` : ''}`;

  const parts = [{ text: sysPrompt + '\n\n' + userMsg }];
  for (const b64 of imgs) {
    if (typeof b64 === 'string' && b64.length > 100) {
      const clean = b64.replace(/^data:image\/\w+;base64,/, '');
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: clean } });
    }
  }

  const contents = [{ role: 'user', parts }];
  if (Array.isArray(chatHistory) && chatHistory.length > 0) {
    for (const turn of chatHistory.slice(-10)) {
      if (!turn || !turn.text) continue;
      contents.push({
        role: turn.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(turn.text).slice(0, 4000) }]
      });
    }
    if (userQuestion) {
      contents.push({ role: 'user', parts: [{ text: String(userQuestion).slice(0, 2000) }] });
    }
  }
  const result = await callGeminiWithFallback(
    apiKey,
    { contents, generationConfig: { temperature: 0.2, maxOutputTokens: 2048 } },
    imgs.length > 0 ? 'vision' : 'chat'
  );
  if (!result || !result.text) {
    return res.status(502).json({ ok: false, error: (result && result.error) || 'AI 해설 생성에 실패했습니다.' });
  }
  res.json({ ok: true, explanation: result.text, model: result.model });
});

// 실제 PDF인지 매직 바이트(%PDF)로 확인 — 동영상·HTML 등 임의 파일 중계 차단
function looksLikePdf(buf) {
  if (!buf || buf.length < 5) return false;
  return buf.subarray(0, 1024).includes(Buffer.from('%PDF-'));
}

app.get('/api/pdf-proxy', async (req, res) => {
  // 로그인한 사용자만 사용 (외부인이 Render 5GB 대역폭을 소모하는 공개 프록시로 악용하지 못하게)
  const authUser = requireAuth(req, res);
  if (!authUser) return;
  const proxyUid = String(authUser.uid || '').toLowerCase();
  if (proxyUid !== 'jace48' && !checkRateLimit(`pdfproxy::${proxyUid}`, 120, 10 * 60 * 1000)) {
    res.setHeader('Retry-After', '600');
    return res.status(429).send('PDF 요청이 너무 많습니다. 10분 후 다시 시도해 주세요.');
  }
  const targetUrl = req.query.url;
  const isDownload = req.query.download === '1';
  const year = String(req.query.year || '').trim();
  const type = String(req.query.type || '').trim();
  const kind = String(req.query.kind || 'q').trim();
  const useFallback = req.query.fallback === '1';
  const fileName = (req.query.name || 'essay_exam').replace(/[^a-zA-Z0-9가-힣._-]/g, '_') + '.pdf';

  const localPath = (year && type) ? getLocalKoreanPdfPath(year, type, kind) : '';
  if (localPath && fs.existsSync(localPath)) {
    try {
      const buf = fs.readFileSync(localPath);
      if (buf && buf.length > 1000) {
        const pdfTag = `"pdf-${year}-${type}-${kind}-${buf.length}"`;
        res.setHeader('Cache-Control', 'private, max-age=604800');
        res.setHeader('ETag', pdfTag);
        if (req.headers['if-none-match'] === pdfTag) return res.status(304).end();
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', isDownload ? `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}` : 'inline');
        return res.send(buf);
      }
    } catch (e) {}
  }

  if (!targetUrl || !isSafePublicPdfUrl(targetUrl)) {
    return res.status(400).send('허용되지 않은 PDF URL입니다.');
  }

  const candidateUrls = [targetUrl];
  if (useFallback && year && type) {
    try {
      const hr = await searchHoraengKoreanPdf(year, type);
      const mirror = kind === 'a' ? hr.hsj : hr.mun;
      if (mirror && !candidateUrls.includes(mirror)) candidateUrls.unshift(mirror);
      const yN = Number(year);
      if (type === '수능' && yN <= 2020) {
        const dg = `https://image.donga.com/education/exam/${year}_su/1_1.pdf`;
        if (!candidateUrls.includes(dg)) candidateUrls.push(dg);
      }
    } catch (e) {}
  }

  for (const u of candidateUrls) {
    try {
      const upstream = await fetchBinaryWithTlsBypass(u);
      if (upstream.status >= 200 && upstream.status < 400 && upstream.buffer && upstream.buffer.length > 1000 && looksLikePdf(upstream.buffer)) {
        if (localPath) {
          try { fs.writeFileSync(localPath, upstream.buffer); } catch (e) {}
        }
        const upTag = `"pdfu-${crypto.createHash('sha1').update(upstream.buffer).digest('hex').slice(0, 16)}"`;
        res.setHeader('Cache-Control', 'private, max-age=604800');
        res.setHeader('ETag', upTag);
        if (req.headers['if-none-match'] === upTag) return res.status(304).end();
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', isDownload ? `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}` : 'inline');
        return res.send(upstream.buffer);
      }
    } catch (err) {
      console.error('[PDF Proxy]', u, err.message);
    }
  }
  res.status(502).send('PDF 서버 연결에 실패했습니다.');
});


// 4. 사진 반영하기 & 첨삭 분석 (Render 환경변수 GEMINI_API_KEY 사용 — 브라우저에 절대 노출되지 않음)
app.get('/api/health', async (req, res) => {
  const hasApiKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const sb = getSupabaseCfg();
  let supabaseOk = false;
  let supabaseError = '';
  if (sb) {
    try {
      const r = await fetch(`${sb.url}/rest/v1/tutor_accounts?select=user_id&limit=1`, {
        headers: getSupabaseHeaders(sb.key)
      });
      if (r.ok) supabaseOk = true;
      else {
        const errBody = await r.text().catch(() => '');
        supabaseError = `HTTP ${r.status} (${sb.key.slice(0, 6)}..len=${sb.key.length}): ${errBody.slice(0, 140)}`;
      }
    } catch (e) {
      supabaseError = e.message;
    }
  } else {
    supabaseError = 'SUPABASE_URL 또는 SUPABASE_KEY 미설정';
  }
  const hasOpenRouter = Boolean((process.env.OPENROUTER_API_KEY || '').trim());
  const hasGitHubModels = Boolean((process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || '').trim());
  res.json({ ok: true, appVersion: 'v175', hasApiKey, hasOpenRouter, hasGitHubModels, hasSupabase: Boolean(sb), supabaseOk, supabaseError });
});

let CACHED_DISCOVERED_MODELS = { ts: 0, list: [] };
const BAD_GEMINI_MODELS = new Set();
async function discoverAvailableGeminiModels(apiKey, forceRefresh = false) {
  if (!forceRefresh && CACHED_DISCOVERED_MODELS.list.length > 0 && (Date.now() - CACHED_DISCOVERED_MODELS.ts < 600000)) {
    return CACHED_DISCOVERED_MODELS.list.filter(m => !BAD_GEMINI_MODELS.has(m));
  }
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!r.ok) return (CACHED_DISCOVERED_MODELS.list || []).filter(m => !BAD_GEMINI_MODELS.has(m));
    const data = await r.json();
    const list = (data.models || [])
      .filter(m =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        !/tts|embedding|imagen|image|veo|lyria|audio|live|robotics|transcribe|aqa|computer-use|deep-research|nano-banana|customtools|gemma/i.test(m.name || '')
      )
      .map(m => (m.name || '').replace(/^models\//, ''))
      .filter(id => !BAD_GEMINI_MODELS.has(id));
    const score = (id) => {
      let s = 0;
      if (id.includes('gemini-4')) s += 400;
      else if (id.includes('gemini-3.8')) s += 380;
      else if (id.includes('gemini-3.5')) s += 350;
      else if (id.includes('gemini-3.1')) s += 320;
      else if (id.includes('gemini-3')) s += 300;
      else if (id.includes('gemini-2.5')) s += 250;
      if (id.includes('flash') && !id.includes('lite')) s += 120;
      if (id.includes('neon') || id.includes('argon') || id.includes('carbon')) s += 80;
      if (id.includes('pro')) s += 10;
      if (id.includes('hydrogen') || id.includes('lite')) s += 15;
      if (id.includes('preview') || id.includes('exp')) s -= 5;
      return s;
    };
    const sorted = [...new Set(list)].sort((a, b) => score(b) - score(a));
    if (sorted.length > 0) {
      CACHED_DISCOVERED_MODELS = { ts: Date.now(), list: sorted };
    }
    return sorted;
  } catch (e) {
    return (CACHED_DISCOVERED_MODELS.list || []).filter(m => !BAD_GEMINI_MODELS.has(m));
  }
}

const CACHED_MODELS = { vision: '', chat: '' };
const MODEL_COOLDOWN_UNTIL = {};
let GEMINI_GLOBAL_COOLDOWN_UNTIL = 0;

let CACHED_OR_FREE_MODELS = { ts: 0, list: [] };
let OPENROUTER_COOLDOWN_UNTIL = 0;
async function discoverOpenRouterFreeModels(orKey) {
  if (CACHED_OR_FREE_MODELS.list.length > 0 && (Date.now() - CACHED_OR_FREE_MODELS.ts < 600000)) {
    return CACHED_OR_FREE_MODELS.list;
  }
  try {
    const r = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { 'Authorization': `Bearer ${orKey}` }
    });
    if (r.ok) {
      const d = await r.json().catch(() => null);
      const freeList = (d && Array.isArray(d.data) ? d.data : [])
        .filter(m => m && m.id && m.pricing && String(m.pricing.prompt) === '0' && String(m.pricing.completion) === '0' && !/image|vision|audio|tts|embed/i.test(m.id))
        .sort((a, b) => {
          const score = (x) => {
            let sc = Number(x.context_length || 0) >= 32000 ? 50 : 0;
            if (/gemini|qwen|deepseek|llama-3\.3|mistral|gpt/i.test(x.id)) sc += 100;
            return sc;
          };
          return score(b) - score(a);
        })
        .map(m => m.id)
        .slice(0, 6);
      if (freeList.length > 0) {
        CACHED_OR_FREE_MODELS = { ts: Date.now(), list: freeList };
        return freeList;
      }
    }
  } catch (e) {}
  return CACHED_OR_FREE_MODELS.list || [];
}

async function callOpenRouterChat(promptOrMessages, opts = {}) {
  const orKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!orKey) return { text: '', model: '', error: 'NO_OPENROUTER_KEY' };
  if (Date.now() < OPENROUTER_COOLDOWN_UNTIL) {
    return { text: '', model: '', error: 'OpenRouter 15초 쿨다운 중(즉시 다음 엔진 전환)' };
  }
  const customModel = (process.env.OPENROUTER_MODEL || '').trim();
  const discoveredFree = await discoverOpenRouterFreeModels(orKey);
  const candidates = [
    ...(customModel ? [customModel] : []),
    ...discoveredFree,
    'openrouter/free'
  ];
  const messages = Array.isArray(promptOrMessages)
    ? promptOrMessages
    : [{ role: 'user', content: String(promptOrMessages || '') }];
  const timeoutMs = Number(opts.timeoutMs || 25000);
  const errors = [];
  for (const model of [...new Set(candidates)]) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const body = {
        model,
        messages,
        temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.45,
        max_tokens: Number(opts.maxTokens || 8192)
      };
      if (opts.jsonMode) body.response_format = { type: 'json_object' };
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${orKey}`,
          'HTTP-Referer': 'https://student-manager-0rsy.onrender.com',
          'X-Title': 'Student Manager'
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        const txt = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
        if (txt && String(txt).trim()) {
          return { text: String(txt).trim(), model: 'openrouter:' + model, error: '' };
        }
        errors.push(`${model}: 빈 응답`);
      } else {
        errors.push(`${model}: HTTP ${r.status}`);
        if (r.status === 429) {
          // OpenRouter free tier shares account-wide RPM; stop hammering 6 more free models
          const cnt429 = errors.filter(e => e.includes('429')).length;
          if (cnt429 >= 2) {
            OPENROUTER_COOLDOWN_UNTIL = Date.now() + 15000;
            break;
          }
        }
      }
    } catch (e) {
      errors.push(`${model}: ${e.name === 'AbortError' ? '시간 초과' : e.message}`);
    } finally {
      clearTimeout(tid);
    }
  }
  return { text: '', model: '', error: errors.join(' / ') };
}

async function callGitHubModelsChat(promptOrMessages, opts = {}) {
  const ghToken = (process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || '').trim();
  if (!ghToken) return { text: '', model: '', error: 'NO_GITHUB_TOKEN' };
  const customModel = (process.env.GITHUB_MODEL || '').trim();
  const candidates = [
    ...(customModel ? [customModel] : []),
    'openai/gpt-4.1-mini',
    'openai/gpt-4o-mini',
    'deepseek/DeepSeek-V3-0324',
    'meta/Llama-3.3-70B-Instruct'
  ];
  const messages = Array.isArray(promptOrMessages)
    ? promptOrMessages
    : [{ role: 'user', content: String(promptOrMessages || '') }];
  const timeoutMs = Number(opts.timeoutMs || 35000);
  const errors = [];
  for (const model of [...new Set(candidates)]) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const body = {
        model,
        messages,
        temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.4,
        max_tokens: Math.min(4096, Number(opts.maxTokens || 4096))
      };
      if (opts.jsonMode && model.startsWith('openai/')) body.response_format = { type: 'json_object' };
      const r = await fetch('https://models.github.ai/inference/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${ghToken}`,
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'StudentManager/1.0',
          'X-GitHub-Api-Version': '2022-11-28'
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        const msg = d && d.choices && d.choices[0] && d.choices[0].message;
        let txt = '';
        if (msg) {
          if (typeof msg.content === 'string') txt = msg.content;
          else if (Array.isArray(msg.content)) txt = msg.content.map(c => (c && c.text) || '').join('');
          if (!txt && typeof msg.reasoning_content === 'string') txt = msg.reasoning_content;
        }
        if (txt && String(txt).trim()) {
          return { text: String(txt).trim(), model: 'github:' + model, error: '' };
        }
        const reason = (d && d.error && d.error.message) || (d && d.choices && d.choices[0] && d.choices[0].finish_reason) || '빈 응답';
        errors.push(`${model}: ${reason}`);
      } else {
        errors.push(`${model}: HTTP ${r.status}`);
      }
    } catch (e) {
      errors.push(`${model}: ${e.name === 'AbortError' ? '시간 초과' : e.message}`);
    } finally {
      clearTimeout(tid);
    }
  }
  return { text: '', model: '', error: errors.join(' / ') };
}

async function reviewMockQualityWithAux(passages) {
  const ghToken = (process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || '').trim();
  const orKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if ((!ghToken && !orKey) || !Array.isArray(passages) || passages.length === 0) return passages;
  try {
    const compact = passages.map(p => ({
      range: p.range,
      questions: (p.questions || []).map(q => ({ no: q.no, stem: q.stem, box: (q.box || '').slice(0, 300), choices: q.choices, answer: q.answer }))
    }));
    const prompt = `당신은 수능 국어 검토위원입니다. 아래 문항 JSON을 빠르게 검토해 명백한 오류가 있는 문항만 수정 목록으로 반환하세요.
검토 항목:
1) 어휘 바꿔쓰기 문항(ⓐ~ⓔ)에서 선지가 본문 단어를 그대로 반복한 경우 → 적절한 한자어/유의어로 교체
2) 문학 <보기>의 문학사 유파·시대·작가 사실관계가 명백히 틀린 경우 → 정확한 사실로 수정
3) 선지에 '무조건', '완전히', '오직', '절대' 같은 극단적 오답 표현이 있는 경우 → 자연스러운 평가원식 표현으로 다듬기
문제가 없으면 {"fixes":[]} 만 반환하세요.
반환 JSON 형식: {"fixes":[{"no":13,"box":"수정할 경우만","choices":["① ...","② ...","③ ...","④ ...","⑤ ..."]}]}
대상 JSON:
${JSON.stringify(compact).slice(0, 12000)}`;
    let res = ghToken ? await callGitHubModelsChat(prompt, { jsonMode: true, temperature: 0.2, maxTokens: 2048, timeoutMs: 12000 }) : null;
    if ((!res || !res.text) && orKey) {
      res = await callOpenRouterChat(prompt, { jsonMode: true, temperature: 0.2, maxTokens: 2048, timeoutMs: 12000 });
    }
    if (!res || !res.text) return passages;
    const cleaned = res.text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned);
    const fixes = Array.isArray(parsed && parsed.fixes) ? parsed.fixes : [];
    if (fixes.length === 0) return passages;
    const fixMap = new Map();
    fixes.forEach(fx => { if (fx && Number(fx.no)) fixMap.set(Number(fx.no), fx); });
    passages.forEach(p => {
      (p.questions || []).forEach(q => {
        const fx = fixMap.get(Number(q.no));
        if (!fx) return;
        if (typeof fx.box === 'string' && fx.box.trim().length > 10) q.box = fx.box.trim();
        if (Array.isArray(fx.choices) && fx.choices.length === 5) q.choices = fx.choices.map(c => String(c || '').trim());
      });
    });
  } catch (e) {}
  return passages;
}

let mockOrch = null;
try { mockOrch = require('./mock_orchestrator.js'); } catch (e) {}
const adaptiveQueue = mockOrch ? new mockOrch.AdaptiveGeminiQueue(2, 1200) : null;
function enqueueGeminiTask(fn) {
  if (adaptiveQueue) return adaptiveQueue.enqueue(fn);
  return fn();
}

async function callGeminiWithFallback(apiKey, bodyObj, mode = 'vision') {
  const preferFast = Boolean(bodyObj && bodyObj._preferFast);
  let liveDiscovered = await discoverAvailableGeminiModels(apiKey, false);
  const baseFallback = preferFast
    ? ['gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.5-flash']
    : ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  const shardIdx = (bodyObj && typeof bodyObj._shardIndex === 'number') ? bodyObj._shardIndex : -1;
  const preferred = liveDiscovered.length > 0
    ? [...new Set(preferFast ? [...liveDiscovered].sort((a, b) => (/lite|hydrogen|flash/i.test(b) ? 1 : 0) - (/lite|hydrogen|flash/i.test(a) ? 1 : 0)) : liveDiscovered)].slice(0, 6)
    : baseFallback;

  let rotated = preferred;
  if (shardIdx >= 0 && preferred.length > 1) {
    const off = shardIdx % preferred.length;
    rotated = [...preferred.slice(off), ...preferred.slice(0, off)];
  }
  const nowMs = Date.now();
  const baseOrder = (shardIdx < 0 && !preferFast && CACHED_MODELS[mode] && rotated.includes(CACHED_MODELS[mode]))
    ? [CACHED_MODELS[mode], ...rotated.filter(m => m !== CACHED_MODELS[mode])]
    : rotated;
  const readyModels = baseOrder.filter(m => !(MODEL_COOLDOWN_UNTIL[m] > nowMs));
  const coolingModels = baseOrder.filter(m => (MODEL_COOLDOWN_UNTIL[m] > nowMs)).sort((a, b) => (MODEL_COOLDOWN_UNTIL[a] || 0) - (MODEL_COOLDOWN_UNTIL[b] || 0));
  const order = [...readyModels, ...coolingModels];

  const errors = [];
  const startedAt = Date.now();
  let retryWaitMs = 1200;
  const fastThink = Boolean(bodyObj && bodyObj._fastThinking);
  const cleanBaseBody = { ...(bodyObj || {}) };
  delete cleanBaseBody._fastThinking;
  delete cleanBaseBody._skipDiscover;
  delete cleanBaseBody._preferFast;
  delete cleanBaseBody._shardIndex;
  const customReqTimeout = Number(bodyObj && bodyObj._reqTimeoutMs || 0);
  delete cleanBaseBody._reqTimeoutMs;
  const onStreamProgress = typeof (bodyObj && bodyObj._onStreamProgress) === 'function' ? bodyObj._onStreamProgress : null;
  delete cleanBaseBody._onStreamProgress;
  const onModelStatus = typeof (bodyObj && bodyObj._onModelStatus) === 'function' ? bodyObj._onModelStatus : null;
  delete cleanBaseBody._onModelStatus;
  delete cleanBaseBody._forceNonSse;

  const tryModel = (model) => (onStreamProgress ? enqueueGeminiTask(() => _tryModelExec(model)) : _tryModelExec(model));
  const _tryModelExec = async (model) => {
    const controller = new AbortController();
    const reqTimeout = customReqTimeout > 0 ? (preferFast ? 35000 : customReqTimeout) : (fastThink ? (preferFast ? 35000 : 50000) : ((cleanBaseBody.generationConfig && cleanBaseBody.generationConfig.maxOutputTokens >= 8192) ? 65000 : 45000));
    let timer = setTimeout(() => controller.abort(), onStreamProgress ? 25000 : reqTimeout);
    const maxCapTimer = onStreamProgress ? setTimeout(() => controller.abort(), Math.max(reqTimeout, 90000)) : null;
    const resetIdleTimer = () => {
      if (!onStreamProgress) return;
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 24000);
    };
    const reqBody = JSON.parse(JSON.stringify(cleanBaseBody));
    const customTb = cleanBaseBody._thinkBudget;
    delete reqBody._thinkBudget;
    if (fastThink && /2\.5|3\./.test(model)) {
      reqBody.generationConfig = { ...(reqBody.generationConfig || {}), thinkingConfig: { thinkingBudget: typeof customTb === 'number' ? Math.min(384, customTb) : 256 } };
    }
    let text = '';
    try {
      const useSseNow = Boolean(onStreamProgress && !cleanBaseBody._forceNonSse);
      const endpoint = useSseNow ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${endpoint}key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody),
        signal: controller.signal
      });
      if (r.ok) {
        if (useSseNow && r.body && typeof r.body.getReader === 'function') {
          const reader = r.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let sseBuf = '';
          let sseBytes = 0;
          const parseLines = (lines) => {
            for (const rawLn of lines) {
              const ln = rawLn.trim();
              if (!ln.startsWith('data:')) continue;
              const payload = ln.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              try {
                const obj = JSON.parse(payload);
                const parts = obj?.candidates?.[0]?.content?.parts || [];
                for (const pt of parts) {
                  if (pt && typeof pt.text === 'string') text += pt.text;
                }
              } catch (pe) {}
            }
          };
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            resetIdleTimer();
            sseBytes += (value ? value.byteLength : 0);
            sseBuf += decoder.decode(value, { stream: true });
            const lines = sseBuf.split(/\r?\n/);
            sseBuf = lines.pop() || '';
            parseLines(lines);
            onStreamProgress(Math.max(text.length, Math.round(sseBytes * 0.45)));
          }
          sseBuf += decoder.decode();
          if (sseBuf.trim()) parseLines([sseBuf]);
          onStreamProgress(text.length);
        } else {
          const data = await r.json();
          text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        }
        if (text) {
          CACHED_MODELS[mode] = model;
          return { text, model, error: '' };
        }
        errors.push(`${model}: 빈 응답`);
      } else {
        const ra = Number(r.headers.get('retry-after') || 0);
        if (ra > 0) retryWaitMs = Math.min(6000, ra * 1000);
        const errBody = await r.text().catch(() => '');
        console.error(`[Gemini ${model}] HTTP ${r.status}`, errBody.slice(0, 200));
        if (r.status === 404 || r.status === 400) BAD_GEMINI_MODELS.add(model);
        if (r.status === 429) MODEL_COOLDOWN_UNTIL[model] = Date.now() + 18000;
        errors.push(`${model}: HTTP ${r.status}`);
      }
    } catch (err) {
      if (text && text.length > 450 && /"questions"\s*:/.test(text)) {
        return { text, model, error: '' };
      }
      console.error(`[Gemini ${model}] Error:`, err.message);
      errors.push(`${model}: ${err.name === 'AbortError' ? '시간 초과' : err.message}`);
    } finally {
      clearTimeout(timer);
      if (maxCapTimer) clearTimeout(maxCapTimer);
    }
    return null;
  };

  const hasAuxEngine = Boolean((process.env.OPENROUTER_API_KEY || process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || '').trim());
  const hasBinaryInput = Array.isArray(cleanBaseBody.contents) && cleanBaseBody.contents.some(c => Array.isArray(c.parts) && c.parts.some(pt => pt && pt.inline_data));
  const skipGeminiNow = hasAuxEngine && !hasBinaryInput && Date.now() < GEMINI_GLOBAL_COOLDOWN_UNTIL;

  if (!skipGeminiNow) {
    const tryOrder = (hasAuxEngine && !hasBinaryInput) ? order.slice(0, 2) : order;
    for (const model of tryOrder) {
      if (onModelStatus && model === tryOrder[0]) onModelStatus(`주 엔진(Gemini ${model}) 출제 중...`);
      const ok = await tryModel(model);
      if (ok) {
        GEMINI_GLOBAL_COOLDOWN_UNTIL = 0;
        return ok;
      }
      if (CACHED_MODELS[mode] === model && BAD_GEMINI_MODELS.has(model)) CACHED_MODELS[mode] = '';
      const lastErr = errors[errors.length - 1] || '';
      await new Promise(r => setTimeout(r, (hasAuxEngine && lastErr.includes('429')) ? 150 : 300));
    }
  } else {
    errors.push('Gemini 45초 회복 대기 중(즉시 보조 전환)');
  }

  const all429 = errors.length > 0 && errors.every(e => e.includes('429'));
  if (all429 && hasAuxEngine && !hasBinaryInput) {
    // Immediately enter 45s Gemini cooldown and jump straight to OpenRouter/GitHub Models without 12s sleep!
    // After 45s, the next request automatically tries primary Gemini again.
    GEMINI_GLOBAL_COOLDOWN_UNTIL = Date.now() + 45000;
  } else {
    if (all429) {
      const minLeft = Math.min(...order.map(m => Math.max(0, (MODEL_COOLDOWN_UNTIL[m] || 0) - Date.now())));
      const waitMs = Math.max(3000, Math.min(12000, minLeft + 400));
      if (onModelStatus) onModelStatus(`API 한도 회복 중 (${Math.ceil(waitMs / 1000)}초 후 자동 재개)...`);
      await new Promise(r => setTimeout(r, waitMs));
      const sortedCool = [...order].sort((a, b) => (MODEL_COOLDOWN_UNTIL[a] || 0) - (MODEL_COOLDOWN_UNTIL[b] || 0));
      for (const model of sortedCool.slice(0, 2)) {
        const ok2 = await tryModel(model);
        if (ok2) { GEMINI_GLOBAL_COOLDOWN_UNTIL = 0; return ok2; }
        await new Promise(r => setTimeout(r, 500));
      }
    }
    if (errors.length > 0 && !all429 && mockOrch) {
      try {
        const pyRes = await mockOrch.runPythonWorker({ apiKey, models: order, bodyObj: cleanBaseBody, timeoutSec: 22 }, 25000);
        if (pyRes && pyRes.ok && pyRes.text) {
          GEMINI_GLOBAL_COOLDOWN_UNTIL = 0;
          return { text: pyRes.text, model: pyRes.model || order[0], error: '' };
        }
      } catch (e) {}
    }
    const has404 = errors.some(e => e.includes('404'));
    if ((!bodyObj?._skipDiscover || has404) && Date.now() - startedAt < 85000) {
      const discovered = await discoverAvailableGeminiModels(apiKey, has404);
      const extraModels = discovered.filter(m => !order.includes(m) && !/image|tts|audio|embedding/i.test(m)).slice(0, 3);
      for (const model of extraModels) {
        if (Date.now() - startedAt > 90000) break;
        const ok = await tryModel(model);
        if (ok) { GEMINI_GLOBAL_COOLDOWN_UNTIL = 0; return ok; }
        const lastErr = errors[errors.length - 1] || '';
        await new Promise(r => setTimeout(r, lastErr.includes('429') ? 1500 : 300));
      }
    }
    if (!hasAuxEngine && errors.some(e => e.includes('429')) && (Date.now() - startedAt < 92000)) {
      const bestLive = [...order].filter(m => !BAD_GEMINI_MODELS.has(m)).sort((a, b) => (MODEL_COOLDOWN_UNTIL[a] || 0) - (MODEL_COOLDOWN_UNTIL[b] || 0))[0];
      if (bestLive) {
        await new Promise(r => setTimeout(r, 3500));
        const retryOk = await tryModel(bestLive);
        if (retryOk) { GEMINI_GLOBAL_COOLDOWN_UNTIL = 0; return retryOk; }
      }
    }
  }

  // Emergency OpenRouter fallback when all Gemini models fail/429 (text-only prompts)
  const orKeyFallback = (process.env.OPENROUTER_API_KEY || '').trim();
  if (orKeyFallback) {
    try {
      const contents = Array.isArray(cleanBaseBody.contents) ? cleanBaseBody.contents : [];
      const hasBinary = contents.some(c => Array.isArray(c.parts) && c.parts.some(pt => pt && pt.inline_data));
      if (!hasBinary && contents.length > 0) {
        if (onModelStatus) onModelStatus('Gemini 한도 초과 → OpenRouter 보조 엔진으로 자동 전환 중...');
        const orMsgs = [];
        const sysTxt = cleanBaseBody.systemInstruction?.parts?.map(p => p.text || '').join('\n').trim();
        if (sysTxt) orMsgs.push({ role: 'system', content: sysTxt });
        contents.forEach(c => {
          const txt = (c.parts || []).map(p => p.text || '').join('\n').trim();
          if (txt) orMsgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: txt });
        });
        const isJson = Boolean(cleanBaseBody.generationConfig && cleanBaseBody.generationConfig.responseMimeType === 'application/json');
        const orRes = await callOpenRouterChat(orMsgs, {
          jsonMode: isJson,
          temperature: cleanBaseBody.generationConfig?.temperature ?? 0.5,
          maxTokens: cleanBaseBody.generationConfig?.maxOutputTokens || 8192,
          timeoutMs: 45000
        });
        if (orRes && orRes.text) return orRes;
        if (orRes && orRes.error) errors.push('OpenRouter: ' + orRes.error);
      }
    } catch (e) {}
  }

  // 3rd-tier emergency fallback: GitHub Models (for short/medium text tasks within 8K input / 4K output caps)
  const ghTokenFallback = (process.env.GITHUB_MODELS_TOKEN || process.env.GITHUB_TOKEN || '').trim();
  if (ghTokenFallback) {
    try {
      const contents = Array.isArray(cleanBaseBody.contents) ? cleanBaseBody.contents : [];
      const hasBinary = contents.some(c => Array.isArray(c.parts) && c.parts.some(pt => pt && pt.inline_data));
      if (!hasBinary && contents.length > 0) {
        const ghMsgs = [];
        const sysTxt = cleanBaseBody.systemInstruction?.parts?.map(p => p.text || '').join('\n').trim();
        if (sysTxt) ghMsgs.push({ role: 'system', content: sysTxt });
        contents.forEach(c => {
          const txt = (c.parts || []).map(p => p.text || '').join('\n').trim();
          if (txt) ghMsgs.push({ role: c.role === 'model' ? 'assistant' : 'user', content: txt });
        });
        const totalChars = ghMsgs.reduce((acc, m) => acc + (m.content ? m.content.length : 0), 0);
        if (totalChars > 0 && totalChars <= 18000) {
          if (onModelStatus) onModelStatus('보조 엔진(GitHub Models)으로 자동 복구 중...');
          const isJson = Boolean(cleanBaseBody.generationConfig && cleanBaseBody.generationConfig.responseMimeType === 'application/json');
          const ghRes = await callGitHubModelsChat(ghMsgs, {
            jsonMode: isJson,
            temperature: cleanBaseBody.generationConfig?.temperature ?? 0.45,
            maxTokens: Math.min(4096, Number(cleanBaseBody.generationConfig?.maxOutputTokens || 4096)),
            timeoutMs: 35000
          });
          if (ghRes && ghRes.text) return ghRes;
          if (ghRes && ghRes.error) errors.push('GitHubModels: ' + ghRes.error);
        }
      }
    } catch (e) {}
  }

  return { text: '', model: '', error: errors.join(' / ') };
}

app.post('/api/reflect-photos', async (req, res) => {
  if (!requireAuth(req, res)) return;
  if (!checkRateLimit(`reflect::${getClientIp(req)}`, 15, 5 * 60 * 1000)) {
    return res.status(429).json({ ok: false, reason: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const { passageImages = [], guideImages = [], note = '' } = req.body || {};
  if (!apiKey) {
    return res.json({ ok: false, reason: 'Render Environment Variables에 GEMINI_API_KEY가 설정되지 않았습니다.' });
  }
  try {
    const parts = [{
      text: `당신은 대한민국 최상위권 대입 인문논술 전문 선생님 보조입니다.
첨부된 제시문·해설·논제 이미지와 선생님 메모("${note}")를 작은 글자·각주·도표·수치까지 한 글자도 빠뜨리지 말고 정밀하게 판독한 뒤, 수업과 첨삭에 바로 활용할 수 있도록 아래 형식에 맞춰 **구체적이고 상세하게** 정리하세요.

[핵심 개념어]
- 제시문과 논제를 관통하는 주요 개념어 6~10개 (쉼표로 구분)

[제시문별 상세 요약]
- (가), (나), (다) 등 각 제시문마다 중심 주장, 논거(사례/실험/이론), 핵심 전제와 결론을 3~5문장으로 상세히 서술

[제시문 간 관계 및 대립·연결 구도]
- 제시문들 사이의 공통점·차이점, 대립 축, 또는 한 제시문이 다른 제시문을 어떻게 설명·비판·보완하는지 구조적으로 정리

[질문(논제) 요구사항 및 작성 조건]
- 문항별([문제 1], [문제 2] 등) 요구 행위(요약, 비교·대조, 비판·평가, 적용 등), 글자 수 분량, 배점 및 세부 조건을 빠짐없이 정리

[해설 및 채점기준 핵심 포인트]
- 모범 답안의 논리 전개 방향, 반드시 포함해야 할 핵심 논점, 학생이 흔히 놓치는 감점 주의사항`
    }];
    [...passageImages, ...guideImages].forEach(img => {
      if (img && img.dataUrl && img.dataUrl.includes(',')) {
        parts.push({ inline_data: { mime_type: img.mimeType || 'image/jpeg', data: img.dataUrl.split(',')[1] } });
      }
    });
    const result = await callGeminiWithFallback(apiKey, {
      contents: [{ parts }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 }
    }, 'vision');
    if (result.text) {
      return res.json({ ok: true, summary: result.text, model: result.model });
    }
    res.json({ ok: false, reason: result.error || 'AI 모델 응답 실패' });
  } catch (e) {
    res.json({ ok: false, reason: e.message || '서버 처리 오류' });
  }
});

app.post('/api/analyze-essay', async (req, res) => {
  if (!requireAuth(req, res)) return;
  if (!checkRateLimit(`essay::${getClientIp(req)}`, 20, 5 * 60 * 1000)) {
    return res.status(429).json({ ok: false, reason: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const { studentText = '', feedbackText = '', promptSummary = '' } = req.body || {};
  if (!apiKey) return res.json({ ok: false, reason: 'NO_API_KEY' });
  try {
    const prompt = `당신은 대입 인문논술 과외 선생님 보조입니다. 아래 [반영된 제시문·논제 요약], [학생의 글], [선생님 첨삭]을 바탕으로 JSON만 반환하세요.

[분석 지침]
1. [반영된 제시문·논제 요약]이 있을 경우, 그 안에 정리된 제시문 핵심 논지, 논제 요구사항(요약·비교·비판 등), 채점기준을 기준으로 학생 글이 어떤 포인트를 잘 짚었는지(strengths)와 어떤 조건/논점을 놓쳤거나 어긋났는지(weaknesses)를 반드시 직접 연결해 구체적으로 작성하세요.
2. tags(약점 유형 태그, 2~4개) 작성 규칙:
   - 제시문이나 학생 글의 소재·주제어(예: '플랫폼 노동자', '노동자성 인정', '인공지능', '자유주의' 등 본문 내용 명사)는 **절대** 넣지 마세요.
   - '논리 전개', '글쓰기 부족', '전반적 미흡' 같은 **포괄적·추상적 표현도 금지**합니다.
   - 반드시 다음처럼 **구체적인 글쓰기·논술 약점 유형**만 4~10자 내외로 뽑으세요:
     예시: '어휘력 미흡', '사례 누락', '근거 불충분', '인과 비약', '문장 호응 오류', '구어체·비문', '논제 조건 누락', '비교 기준 불명확', '제시문 요약 편향', '주장·근거 불일치', '개념어 오용', '반론 고려 미흡', '맞춤법·시제 오류', '결론 단정적 서술', '분량 조절 실패'

키: strengths(문자열 배열 2~4개), weaknesses(문자열 배열 2~4개), tags(문자열 배열 2~4개), actionPlan(다음 수업 처방 한두 문장).

[반영된 제시문·논제 요약]
${promptSummary || '(없음)'}

[학생의 글]
${studentText}

[선생님 첨삭]
${feedbackText}`;
    const result = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
    }, 'chat');
    if (!result.text) return res.json({ ok: false, reason: result.error });
    const parsed = JSON.parse(result.text);
    if (Array.isArray(parsed.strengths) && Array.isArray(parsed.weaknesses)) {
      return res.json({ ok: true, result: parsed });
    }
    res.json({ ok: false, reason: 'JSON 파싱 실패' });
  } catch (e) {
    res.json({ ok: false, reason: e.message });
  }
});


// 5. jace48 전용 논술 대화 · 자료 학습(이미지/PDF) · 제시문/문제 제작 AI 채팅
app.post('/api/essay-studio-chat', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const { targetUniv = '연세대', univMeta = '', messages = [], sourceRef = '', attachments = [] } = req.body || {};
  if (!apiKey) {
    return res.json({ ok: false, reason: 'Render Environment Variables에 GEMINI_API_KEY가 설정되지 않았습니다.' });
  }
  try {
    const sysPrompt = `당신은 대한민국 최상위권 대입 인문논술(특히 ${targetUniv}) 전문 파트너이자 제시문·문항·읽기자료 제작 AI 어시스턴트입니다.
현재 선택된 대학 채팅방: ${targetUniv}
대학별 출제 특성: ${univMeta || '해당 대학 인문논술 기출 스타일'}

[2025학년도 연세대학교 인문논술 공식 시험지 틀 (완전 학습 반영)]
- 상단: 우측 상단 자료집 표기 + 중앙 굵은 고딕 제목("${targetUniv} 수시모집 모의논술시험 문제 인문계열") + 우측 수험생 기입란(모집단위 | 수험번호 | 성명) + "※ 아래 제시문을 읽고 문제에 답하시오. (총 100점)"
- 제시문 영역: 외곽 실선 사각형(1단 전체 폭) 안에 제시문 (가), (나), (다), (라) 배치.
  · 제시문 (가)/(나): 철학·윤리·사회·자연과학 등 대립·보완 관점의 고밀도 학술 지문(각 800~1,100자).
  · 제시문 (다): 연세대 특유의 영어 제시문(3~4단락, 하단 * 각주 어휘 풀이 포함) 또는 비평 제시문.
  · 제시문 (라): 사회조사/실험 상황 + <표 1>, <표 2> (나란히 배치) + <그림 1> (막대/선 그래프) 포함 자료형 제시문.
- 문항 영역(하단):
  · [문제 1-1] 다면 비교·설명형 (600자 안팎, 25점)
  · [문제 1-2] [지문 A] 박스 제시문 포함 비교·평가형 (600자 안팎, 25점)
  · [문제 2-1] [가]/[나] 바탕으로 [라] 도표·그래프 분석형 (600자 안팎, 25점)
  · [문제 2-2] 확률·함수·기댓값 등 수리논술 조건 + 제시문 연결 해석형 (글자 수 제한 없음, 25점)

[대화 및 작업 원칙]
1. 유연한 대화와 학습:
   - 일반 대화·수업 상의에는 자연스럽고 명쾌한 한국어로 대화하세요.
   - 이미지나 PDF 첨부 시 문체, 논지, 출제 구조, 폰트·배치 특징을 정밀 분석해 이후 제작에 반영하세요.
2. 인문논술 문제지/모의논술 제작 요청 시:
   - 본문 답변에 [출제 의도·채점 기준·예시 답안] 요약을 작성하고, 답변 맨 마지막에 실제 시험지 틀로 렌더링할 수 있도록 반드시 아래 형식의 <EXAM_PAPER_JSON> 블록을 함께 출력하세요(일반 대화나 단순 질문일 때는 출력하지 마세요):
<EXAM_PAPER_JSON>
{
  "collectionLabel": "2027학년도 ${targetUniv} 대학별고사 자료집",
  "title": "2027학년도 ${targetUniv} 수시모집 모의논술시험 문제 인문계열",
  "totalScore": "총 100점",
  "passages": [
    { "label": "제시문 (가)", "lang": "ko", "body": "본문...", "footnote": "" },
    { "label": "제시문 (나)", "lang": "ko", "body": "본문...", "footnote": "" },
    { "label": "제시문 (다)", "lang": "en", "body": "English passage...", "footnote": "* term1: 뜻1  ** term2: 뜻2" },
    {
      "label": "제시문 (라)", "lang": "ko", "body": "조사 설명...",
      "tables": [
        { "title": "<표 1> 제목", "headers": ["구분","항목1","항목2"], "rows": [["A 그룹","20","10"],["B 그룹","10","20"]] },
        { "title": "<표 2> 제목", "headers": ["구분","변경 전","변경 후"], "rows": [["A-1","20","18"],["A-2","20","14"]] }
      ],
      "chart": { "title": "<그림 1> 제목", "yMax": 100, "labels": ["A","A-1 전","A-1 후","A-2 전","A-2 후","B"], "values": [72,72,78,72,56,50] }
    }
  ],
  "questions": [
    { "label": "[문제 1-1]", "stem": "제시문 (다)를 제시문 (가)와 제시문 (나)의 관점에서 각각 설명하시오. (600자 안팎, 25점)", "extraBoxTitle": "", "extraBoxBody": "" },
    { "label": "[문제 1-2]", "stem": "아래 [지문 A]를 읽고 제시문 (가)의 관점과 비교 설명하시오. (600자 안팎, 25점)", "extraBoxTitle": "[지문 A]", "extraBoxBody": "지문 A 본문..." },
    { "label": "[문제 2-1]", "stem": "제시문 (가)와 제시문 (나)를 바탕으로 제시문 (라)를 분석하고 설명하시오. (600자 안팎, 25점)", "extraBoxTitle": "", "extraBoxBody": "" },
    { "label": "[문제 2-2]", "stem": "수리 조건 및 제시문 연결 해석 문항... (글자 수 제한 없음, 25점)", "extraBoxTitle": "", "extraBoxBody": "" }
  ]
}
</EXAM_PAPER_JSON>` + (sourceRef ? `\n\n[사용자가 첨부한 참고 출처/원문]\n${sourceRef}` : '');

    const rawMsgs = Array.isArray(messages) ? messages.slice(-16) : [];
    const contents = [];
    rawMsgs.forEach((m, i) => {
      if (!m || !m.text) return;
      const parts = [{ text: String(m.text) }];
      // Attach uploaded image/PDF inline_data to the latest user message
      if (i === rawMsgs.length - 1 && m.role !== 'model' && Array.isArray(attachments)) {
        attachments.forEach(att => {
          if (att && att.dataUrl && att.dataUrl.includes(',')) {
            parts.push({
              inline_data: {
                mime_type: att.mimeType || 'image/jpeg',
                data: att.dataUrl.split(',')[1]
              }
            });
          }
        });
      }
      contents.push({
        role: m.role === 'model' ? 'model' : 'user',
        parts
      });
    });

    if (contents.length === 0) {
      return res.status(400).json({ ok: false, reason: '대화 내용이 비어 있습니다.' });
    }

    const mode = (Array.isArray(attachments) && attachments.length > 0) ? 'vision' : 'chat';
    const result = await callGeminiWithFallback(apiKey, {
      _fastThinking: true,
      systemInstruction: { parts: [{ text: sysPrompt + '\n[속도 원칙] 본문 해설은 핵심 출제 의도·채점 기준·예시 답안 요점만 간결히(600자 이내) 쓰고 바로 <EXAM_PAPER_JSON>을 출력해 전체 생성을 신속히 완료하세요.' }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 8192 }
    }, mode);

    if (result.text) {
      let cleanReply = result.text;
      let examPaper = null;
      const jp = result.text.match(/<EXAM_PAPER_JSON>([\s\S]*?)<\/EXAM_PAPER_JSON>/i);
      if (jp && jp[1]) {
        cleanReply = result.text.replace(/<EXAM_PAPER_JSON>[\s\S]*?<\/EXAM_PAPER_JSON>/gi, '').trim();
        try {
          examPaper = JSON.parse(jp[1].trim().replace(/```json\s*/gi, '').replace(/```/g, ''));
        } catch (pe) {
          try {
            examPaper = JSON.parse(jp[1].trim().replace(/,\s*([}\]])/g, '$1'));
          } catch (pe2) {}
        }
      }
      return res.json({ ok: true, reply: cleanReply || '모의논술 시험지가 생성되었습니다.', examPaper, model: result.model });
    }
    res.json({ ok: false, reason: result.error || 'AI 응답 생성 실패' });
  } catch (e) {
    res.json({ ok: false, reason: e.message || '서버 오류' });
  }
});


async function dbListAllRows() {
  const sb = getSupabaseCfg();
  if (sb) {
    try {
      const r = await fetch(`${sb.url}/rest/v1/tutor_accounts?select=*`, {
        headers: getSupabaseHeaders(sb.key)
      });
      if (r.ok) {
        const rows = await r.json();
        if (Array.isArray(rows)) return rows;
      }
    } catch (e) {
      console.error('[Supabase LIST]', e.message);
    }
  }
  const db = readDb();
  return Object.entries(db.accounts || {}).map(([user_id, v]) => ({
    user_id,
    name: v.name || user_id,
    pw: v.pw || '',
    state: v.state || {},
    updated_at: v.updatedAt || new Date().toISOString()
  }));
}

async function dbDeleteAccount(userId) {
  const sb = getSupabaseCfg();
  if (sb) {
    try {
      await fetch(`${sb.url}/rest/v1/tutor_accounts?user_id=eq.${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: getSupabaseHeaders(sb.key)
      });
    } catch (e) {
      console.error('[Supabase DELETE]', e.message);
    }
  }
  const db = readDb();
  if (db.accounts && db.accounts[userId]) {
    delete db.accounts[userId];
    writeDb(db);
  }
  return true;
}

// 6. 공지사항 CRUD (jace48 작성/수정/삭제, 전체 열람)
app.get('/api/notices', async (req, res) => {
  const rec = await dbGetAccount('__sys_notices__');
  const notices = (rec && rec.state && Array.isArray(rec.state.notices)) ? rec.state.notices : [];
  res.json({ ok: true, notices });
});

app.post('/api/notices', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const { title = '', body = '' } = req.body || {};
  if (!title.trim() || !body.trim()) return res.status(400).json({ ok: false });
  const rec = await dbGetAccount('__sys_notices__');
  const notices = (rec && rec.state && Array.isArray(rec.state.notices)) ? rec.state.notices : [];
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const kr = new Date(now.getTime() + 9 * 3600 * 1000);
  const createdAt = `${kr.getUTCFullYear()}-${pad(kr.getUTCMonth() + 1)}-${pad(kr.getUTCDate())} ${pad(kr.getUTCHours())}:${pad(kr.getUTCMinutes())}`;
  notices.unshift({ id: 'n-' + Date.now(), title: title.trim(), body: body.trim(), createdAt, updatedAt: '' });
  await dbSaveAccount('__sys_notices__', { name: 'SYSTEM_NOTICES', pw: '', state: { notices } });
  res.json({ ok: true, notices });
});

app.put('/api/notices/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const { title = '', body = '' } = req.body || {};
  const rec = await dbGetAccount('__sys_notices__');
  const notices = (rec && rec.state && Array.isArray(rec.state.notices)) ? rec.state.notices : [];
  const target = notices.find(n => n.id === req.params.id);
  if (!target) return res.status(404).json({ ok: false });
  if (title.trim()) target.title = title.trim();
  if (body.trim()) target.body = body.trim();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const kr = new Date(now.getTime() + 9 * 3600 * 1000);
  target.updatedAt = `${kr.getUTCFullYear()}-${pad(kr.getUTCMonth() + 1)}-${pad(kr.getUTCDate())} ${pad(kr.getUTCHours())}:${pad(kr.getUTCMinutes())}`;
  await dbSaveAccount('__sys_notices__', { name: 'SYSTEM_NOTICES', pw: '', state: { notices } });
  res.json({ ok: true, notices });
});

app.delete('/api/notices/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const rec = await dbGetAccount('__sys_notices__');
  const notices = ((rec && rec.state && Array.isArray(rec.state.notices)) ? rec.state.notices : []).filter(n => n.id !== req.params.id);
  await dbSaveAccount('__sys_notices__', { name: 'SYSTEM_NOTICES', pw: '', state: { notices } });
  res.json({ ok: true, notices });
});

// 7. 시스템 상태(점검 모드), 하트비트, 다른 계정 오류 수집 & jace48 개발자 모드
const ONLINE_HEARTBEATS = {};
const LAST_DB_HB_WRITE = {};

async function recordUserSeen(userId, forcePersist = false) {
  const uid = String(userId || '').trim();
  if (!uid || uid.startsWith('__sys_')) return;
  const now = Date.now();
  ONLINE_HEARTBEATS[uid] = now;
  const lastWrite = LAST_DB_HB_WRITE[uid] || 0;
  if (!forcePersist && (now - lastWrite) < 20000) return;
  LAST_DB_HB_WRITE[uid] = now;
  try {
    const rec = await dbGetAccount('__sys_heartbeats__');
    const map = (rec && rec.state && typeof rec.state === 'object') ? { ...rec.state } : {};
    for (const [k, v] of Object.entries(ONLINE_HEARTBEATS)) {
      if (Number(v) > Number(map[k] || 0)) map[k] = Number(v);
    }
    map[uid] = Math.max(now, Number(map[uid] || 0));
    await dbSaveAccount('__sys_heartbeats__', { name: 'SYSTEM_HEARTBEATS', pw: '', state: map });
  } catch (e) {}
}

app.post('/api/heartbeat', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { userId = '' } = req.body || {};
  if (userId) await recordUserSeen(userId, true);
  res.json({ ok: true });
});

app.get('/api/system-status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawUserId = String(req.query.userId || '').trim();
  const userId = rawUserId.toLowerCase();
  const loginAt = Number(req.query.loginAt || 0);
  let forceLogout = false;
  if (rawUserId) {
    await recordUserSeen(rawUserId, false);
    try {
      const loRec = await dbGetAccount('__sys_logout_epochs__');
      const loAt = Number((loRec && loRec.state && loRec.state[rawUserId]) || 0);
      forceLogout = false;
    } catch (e) {}
  }
  const rec = await dbGetAccount('__sys_maintenance__');
  const st = (rec && rec.state) ? rec.state : {};
  let status = st.status || (st.enabled ? 'active' : 'idle');
  let startAt = Number(st.startAt || 0);
  let endedAt = Number(st.endedAt || 0);
  if (status === 'scheduled' && startAt > 0 && Date.now() >= startAt) {
    status = 'active';
    await dbSaveAccount('__sys_maintenance__', { name: 'SYSTEM_MAINTENANCE', pw: '', state: { status: 'active', startAt, endedAt: 0 } });
  }
  const isActive = status === 'active';
  res.json({
    ok: true,
    status,
    startAt,
    endedAt,
    maintenance: isActive,
    blocked: isActive && userId !== 'jace48',
    forceLogout,
    clientVersion: CLIENT_BUILD_VERSION
  });
});

app.post('/api/admin/maintenance', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const { enabled = false } = req.body || {};
  const now = Date.now();
  const nextState = enabled
    ? { status: 'scheduled', startAt: now + 5 * 60 * 1000, endedAt: 0 }
    : { status: 'ended', startAt: 0, endedAt: now };
  await dbSaveAccount('__sys_maintenance__', { name: 'SYSTEM_MAINTENANCE', pw: '', state: nextState });
  res.json({ ok: true, ...nextState });
});

app.post('/api/report-error', async (req, res) => {
  if (!checkRateLimit(`err::${getClientIp(req)}`, 20, 5 * 60 * 1000)) return res.json({ ok: true });
  const { userId = 'guest', source = '', detail = '', time = '' } = req.body || {};
  if (String(userId).trim().toLowerCase() === 'jace48') return res.json({ ok: true });
  const rec = await dbGetAccount('__sys_errors__');
  const errors = (rec && rec.state && Array.isArray(rec.state.errors)) ? rec.state.errors : [];
  errors.unshift({ userId, source, detail: String(detail || '').slice(0, 400), time: time || new Date().toISOString() });
  if (errors.length > 60) errors.length = 60;
  await dbSaveAccount('__sys_errors__', { name: 'SYSTEM_ERRORS', pw: '', state: { errors } });
  res.json({ ok: true });
});

app.get('/api/admin/accounts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const rows = await dbListAllRows();
  const hbRow = rows.find(r => r.user_id === '__sys_heartbeats__');
  const persistedHb = (hbRow && hbRow.state && typeof hbRow.state === 'object') ? hbRow.state : {};
  const now = Date.now();
  const accounts = rows
    .filter(r => !String(r.user_id || '').startsWith('__sys_') && String(r.user_id || '').toLowerCase() !== 'jace48')
    .map(r => {
      const memSeen = Math.max(ONLINE_HEARTBEATS[r.user_id] || 0, ONLINE_HEARTBEATS[String(r.user_id || '').toLowerCase()] || 0);
      const dbSeen = Math.max(Number(persistedHb[r.user_id] || 0), Number(persistedHb[String(r.user_id || '').toLowerCase()] || 0));
      const updSeen = r.updated_at ? (Date.parse(r.updated_at) || 0) : 0;
      const lastSeenAt = Math.max(memSeen, dbSeen, updSeen);
      const isOnline = lastSeenAt > 0 && (now - lastSeenAt) < 120000;
      const studentCount = (r.state && Array.isArray(r.state.students)) ? r.state.students.length : 0;
      return { userId: r.user_id, name: r.name || r.user_id, isOnline, lastSeenAt, studentCount };
    });
  res.json({ ok: true, accounts });
});

app.delete('/api/admin/accounts/:targetId', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  await dbDeleteAccount(req.params.targetId);
  res.json({ ok: true });
});

app.get('/api/admin/security-audit', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { spawnSync } = require('child_process');
    const r = spawnSync('python3', [path.join(__dirname, 'security_audit.py'), '--audit-server'], {
      encoding: 'utf8',
      timeout: 3000
    });
    if (r && r.status === 0 && r.stdout) {
      return res.json({ ok: true, audit: JSON.parse(r.stdout.trim()) });
    }
    return res.status(500).json({ ok: false, error: (r && r.stderr) || 'Python audit failed' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/admin/errors', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const rec = await dbGetAccount('__sys_errors__');
  const errors = (rec && rec.state && Array.isArray(rec.state.errors)) ? rec.state.errors : [];
  res.json({ ok: true, errors });
});


// 8. 건의사항 접수 (Gemini API 장난/무의미 판별) & jace48 열람
app.post('/api/suggestions', async (req, res) => {
  if (!checkRateLimit(`sug::${getClientIp(req)}`, 6, 15 * 60 * 1000)) {
    return res.status(429).json({ ok: false, rejected: true, reason: '건의사항 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  }
  const { userId = 'guest', category = '건의', content = '' } = req.body || {};
  const text = String(content || '').trim();
  if (text.length < 5) {
    return res.json({ ok: false, rejected: true, reason: '건의 내용을 5자 이상 구체적으로 작성해 주세요.' });
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey) {
    try {
      const checkPrompt = `당신은 교육 서비스 건의사항 검수 관리자입니다.
아래 사용자 건의가 실제 서비스 개선·오류 제보·기출 수정 요청·제휴 문의에 해당하는지, 아니면 장난·비속어·도배·무의미한 글자 나열인지 판별해 JSON만 반환하세요.
키: valid(boolean), reason(거절 시 사용자에게 띄울 정중한 경고 한 문장, 승인 시 빈 문자열).
카테고리: ${category}
내용: ${text}`;
      const aiRes = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: checkPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
      }, 'chat');
      if (aiRes && aiRes.text) {
        const parsed = JSON.parse(aiRes.text);
        if (parsed && parsed.valid === false) {
          return res.json({
            ok: false,
            rejected: true,
            reason: parsed.reason || '장난스럽거나 무의미한 건의는 접수할 수 없습니다. 구체적인 내용을 다시 작성해 주세요.'
          });
        }
      }
    } catch (e) {}
  }

  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const pad = (x) => String(x).padStart(2, '0');
  const ts = `${now.getUTCFullYear()}-${pad(now.getUTCMonth()+1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
  const rec = await dbGetAccount('__sys_suggestions__');
  const suggestions = (rec && rec.state && Array.isArray(rec.state.suggestions)) ? rec.state.suggestions : [];
  suggestions.unshift({ id: 's-' + Date.now(), userId, category, content: text.slice(0, 1000), createdAt: ts });
  if (suggestions.length > 100) suggestions.length = 100;
  await dbSaveAccount('__sys_suggestions__', { name: 'SYSTEM_SUGGESTIONS', pw: '', state: { suggestions } });
  res.json({ ok: true });
});

app.get('/api/admin/suggestions', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const rec = await dbGetAccount('__sys_suggestions__');
  const suggestions = (rec && rec.state && Array.isArray(rec.state.suggestions)) ? rec.state.suggestions : [];
  res.json({ ok: true, suggestions });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`학생관리 서버 실행 중: http://0.0.0.0:${PORT}`);
});
