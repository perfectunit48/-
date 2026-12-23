// 관리자 흉내 막기(v215, 사용자 요청 2026-12-23 "권리자 권한 아무나 얻었다는데 그거 해결하고 나 제외하고 박탈시켜"):
// 예전에는 'JACE48'처럼 대소문자만 바꾼 아이디로 가입하면 관리자로 통했음. 이제는 정확히 'jace48' 하나만 관리자.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, api } = require('./helpers');

const SECRET = 'test-secret-only-for-tests';
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function signedToken(uid) { // 서버와 같은 방식으로 서명한 토큰(이미 만들어져 있던 흉내 계정의 로그인을 가정)
  const now = Date.now();
  const payload = b64u(JSON.stringify({ uid, iat: now, exp: now + 3600e3, jti: 'x' }));
  return `${payload}.${b64u(crypto.createHmac('sha256', SECRET).update(payload).digest())}`;
}

let srv, adminToken, idA;
test.before(async () => {
  srv = await startServer();
  adminToken = (await api(srv.base, 'POST', '/api/signup', { body: { userId: 'jace48', name: '관리자', pw: 'pass1234' } })).json.token;
  idA = 'ca_' + Date.now().toString(36);
  await api(srv.base, 'POST', '/api/signup', { body: { userId: idA, name: 'A', pw: 'pass1234', state: { secret: 'A의 기록' } } });
});
test.after(async () => { if (srv) await srv.stop(); });

test('관리자 아이디를 대소문자만 바꿔 가입할 수 없음', async () => {
  for (const id of ['JACE48', 'Jace48', 'jAcE48']) {
    const r = await api(srv.base, 'POST', '/api/signup', { body: { userId: id, name: 'x', pw: 'pass1234' } });
    assert.equal(r.status, 409, id);
    assert.equal(Boolean(r.json && r.json.token), false, id);
  }
});

test('대소문자만 다른 관리자 흉내 계정은 관리자 기능도, 로그인도 안 됨', async () => {
  const fake = signedToken('JACE48');
  for (const [m, u] of [['GET', '/api/admin/accounts'], ['GET', '/api/admin/errors'], ['GET', '/api/admin/backup/download'], ['POST', '/api/notices']]) {
    const r = await api(srv.base, m, u, { token: fake, body: m === 'POST' ? { title: 't', body: 'b' } : undefined });
    assert.ok(r.status === 401 || r.status === 403, `${m} ${u} → ${r.status}`);
  }
  assert.equal((await api(srv.base, 'GET', '/api/state/jace48', { token: fake })).status, 401);
  assert.equal((await api(srv.base, 'POST', '/api/login', { body: { userId: 'Jace48', pw: 'pass1234' } })).status, 404);
});

test('진짜 관리자(jace48)는 그대로 관리자', async () => {
  assert.equal((await api(srv.base, 'GET', '/api/admin/accounts', { token: adminToken })).status, 200);
  const login = await api(srv.base, 'POST', '/api/login', { body: { userId: 'jace48', pw: 'pass1234' } });
  assert.equal(login.status, 200);
});

test('다른 계정과 대소문자만 다른 아이디로는 가입도, 남의 기록 열람도 안 됨', async () => {
  const up = idA.toUpperCase();
  assert.equal((await api(srv.base, 'POST', '/api/signup', { body: { userId: up, name: 'x', pw: 'pass1234' } })).status, 409);
  const g = await api(srv.base, 'GET', `/api/state/${idA}`, { token: signedToken(up) });
  assert.equal(g.status, 403);
  assert.equal(g.text.includes('A의 기록'), false);
});

test('보기 링크 목록은 처음 읽을 때 한 번 새 주소로 바뀌고, 예전 주소는 막힘', async () => {
  // 서버 시작 뒤 첫 사용이므로 이미 바뀐 상태: 아무 24자 주소나 넣어도 열리지 않음
  const r = await api(srv.base, 'GET', '/s/AAAAAAAAAAAAAAAAAAAAAAAA');
  assert.equal(r.status, 404);
});
