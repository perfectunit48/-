// 취약점 테스트: 로그인 없이 막혀야 할 곳, 남의 계정, 관리자 기능, 서버 내부 정보 노출, 내부망 주소 요청(SSRF)
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, api } = require('./helpers');

let srv, tokenA, idA, idB;
test.before(async () => {
  srv = await startServer();
  idA = 'sa_' + Date.now().toString(36); idB = 'sb_' + Date.now().toString(36);
  tokenA = (await api(srv.base, 'POST', '/api/signup', { body: { userId: idA, name: 'A', pw: 'pass1234' } })).json.token;
  await api(srv.base, 'POST', '/api/signup', { body: { userId: idB, name: 'B', pw: 'pass1234', state: { secret: 'B의 기록' } } });
});
test.after(async () => { if (srv) await srv.stop(); });

test('로그인 없이 계정 기록을 읽거나 쓸 수 없음', async () => {
  assert.equal((await api(srv.base, 'GET', `/api/state/${idA}`)).status, 401);
  assert.equal((await api(srv.base, 'PUT', `/api/state/${idA}`, { body: { state: {} } })).status, 401);
});

test('다른 사람 계정은 읽거나 쓸 수 없음', async () => {
  const g = await api(srv.base, 'GET', `/api/state/${idB}`, { token: tokenA });
  assert.equal(g.status, 403);
  assert.equal(g.text.includes('B의 기록'), false);
  assert.equal((await api(srv.base, 'PUT', `/api/state/${idB}`, { token: tokenA, body: { state: { x: 1 } } })).status, 403);
});

test('가짜·위조 토큰은 통하지 않음', async () => {
  const forged = Buffer.from(JSON.stringify({ uid: 'jace48', exp: Date.now() + 1e9 })).toString('base64') + '.abc';
  assert.equal((await api(srv.base, 'GET', '/api/state/jace48', { token: forged })).status, 401);
  assert.equal((await api(srv.base, 'GET', '/api/admin/accounts', { token: forged })).status, 401);
});

test('일반 계정은 관리자 기능을 못 씀', async () => {
  for (const [m, u] of [['GET', '/api/admin/accounts'], ['GET', '/api/admin/errors'], ['DELETE', '/api/admin/errors'], ['GET', '/api/admin/backup/download'], ['GET', '/api/admin/security-audit'], ['GET', '/api/admin/suggestions'], ['DELETE', `/api/admin/accounts/${idB}`]]) {
    const r = await api(srv.base, m, u, { token: tokenA });
    assert.ok(r.status === 401 || r.status === 403, `${m} ${u} → ${r.status}`);
  }
});

test('시스템 계정(__sys_)으로는 가입·로그인 불가', async () => {
  assert.equal((await api(srv.base, 'POST', '/api/signup', { body: { userId: '__sys_errors__', pw: 'pass1234' } })).status, 400);
  assert.equal((await api(srv.base, 'POST', '/api/login', { body: { userId: '__sys_errors__', pw: 'x' } })).status, 400);
});

test('너무 큰 요청·깨진 JSON에도 서버 내부 정보를 내보내지 않음', async () => {
  const big = await api(srv.base, 'POST', '/api/login', { body: JSON.stringify({ userId: 'x', pw: 'y'.repeat(3 * 1024 * 1024) }) });
  assert.ok(big.status === 413 || big.status === 400, String(big.status));
  const broken = await api(srv.base, 'POST', '/api/login', { body: '{"userId": ' });
  assert.equal(broken.status, 400);
  for (const r of [big, broken]) {
    assert.equal(/at \w+ \(|node_modules|server\.js|\/home\//.test(r.text), false, '오류에 코드 위치가 보이면 안 됨');
  }
});

test('서버 소스·비밀 파일은 내려받을 수 없음', async () => {
  for (const u of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/.env', '/db.json', '/package.json']) {
    const r = await api(srv.base, 'GET', u);
    assert.equal(r.text.includes('require(\'express\')'), false, u);
    assert.equal(r.text.includes('SESSION_SECRET'), false, u);
  }
});

test('X-Powered-By 헤더 숨김', async () => {
  const r = await api(srv.base, 'GET', '/api/version');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('PDF 중계로 내부망·로컬 파일을 읽을 수 없음(SSRF)', async () => {
  for (const target of ['http://127.0.0.1:22/', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd', 'http://localhost/', 'http://[::1]/', 'http://10.0.0.1/x.pdf']) {
    const r = await api(srv.base, 'GET', `/api/pdf-proxy?url=${encodeURIComponent(target)}`, { token: tokenA });
    assert.notEqual(r.status, 200, target);
    assert.equal(r.text.includes('root:'), false, target);
  }
});

test('비밀번호 5번 틀리면 사람 확인 없이는 로그인 시도 불가(맞는 비밀번호도)', async () => {
  const id = 'cap_' + Date.now().toString(36);
  await api(srv.base, 'POST', '/api/signup', { body: { userId: id, name: 'c', pw: 'rightpw1' } });
  let r;
  for (let i = 0; i < 5; i++) r = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'wrong' + i } });
  assert.equal(r.status, 401);
  assert.ok(r.json.captcha && r.json.captcha.token, '5번째 실패 때 다음에 쓸 그림을 같이 줌');
  const noCap = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'rightpw1' } });
  assert.equal(noCap.status, 403);
  assert.equal(noCap.json.needCaptcha, true);
  assert.ok(!noCap.json.token, '사람 확인 없이 맞는 비밀번호로 로그인되면 안 됨');
  const badCap = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'rightpw1', captchaToken: noCap.json.captcha.token, captchaAnswer: '00000' } });
  assert.equal(badCap.status, 403, '틀린 숫자면 거절');
  assert.ok(badCap.json.captcha.token !== noCap.json.captcha.token, '새 그림을 줌');
  const fake = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'rightpw1', captchaToken: 'AAAAAAAAAAAAAAAA.9999999999999.' + 'a'.repeat(43), captchaAnswer: '12345' } });
  assert.equal(fake.status, 403, '만든 토큰은 통하지 않음');
});

test('사람 확인 그림에는 숫자가 글자로 들어 있지 않음', async () => {
  const r = await api(srv.base, 'GET', '/api/login-captcha');
  assert.equal(r.status, 200);
  const svg = Buffer.from(r.json.captcha.image.split(',')[1], 'base64').toString('utf8');
  assert.match(svg, /^<svg/);
  assert.equal(/<text|<tspan/.test(svg), false);
  assert.equal(r.json.captcha.token.split('.').length, 3);
});

test('같은 곳에서 여러 아이디로 돌려 가며 틀려도 사람 확인', async () => {
  // 위 테스트에서 이 IP가 이미 5번 넘게 틀렸으므로, 처음 보는 아이디도 사람 확인을 요구해야 함
  const r = await api(srv.base, 'POST', '/api/login', { body: { userId: 'nobody_' + Date.now().toString(36), pw: 'x1234' } });
  assert.equal(r.status, 403);
  assert.equal(r.json.needCaptcha, true);
});

test('로그인 안 한 사람은 AI 기능을 못 씀', async () => {
  for (const u of ['/api/korean-explain', '/api/korean-parse-answers', '/api/analyze-essay', '/api/reflect-photos', '/api/ocr-text']) {
    const r = await api(srv.base, 'POST', u, { body: {} });
    assert.ok([400, 401, 403].includes(r.status), `${u} → ${r.status}`);
  }
});
