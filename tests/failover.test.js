// 장애 대비 테스트: 저장소(Supabase)에 연결이 안 될 때 계정을 '없음'으로 착각해 덮어쓰지 않는지,
// 요청이 멈추지 않고 '잠시 후 다시'(503)로 답하는지 확인
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, api } = require('./helpers');

let srv;
// 아무것도 듣지 않는 주소 → 연결 즉시 실패
test.before(async () => { srv = await startServer({ SUPABASE_URL: 'https://127.0.0.1:9', SUPABASE_KEY: 'test-key' }); });
test.after(async () => { if (srv) await srv.stop(); });

test('저장소가 끊기면 가입은 503(잠시 후 다시), 계정 덮어쓰기 없음', async () => {
  const t0 = Date.now();
  const r = await api(srv.base, 'POST', '/api/signup', { body: { userId: 'someone_exists', name: 'x', pw: 'pass1234' } });
  assert.equal(r.status, 503, r.text);
  assert.ok(Date.now() - t0 < 20000, '오래 멈춰 있으면 안 됨');
  assert.match(r.json.error, /잠시 후/);
});

test('저장소가 끊기면 로그인은 "없는 아이디"가 아니라 503', async () => {
  const r = await api(srv.base, 'POST', '/api/login', { body: { userId: 'someone_exists', pw: 'pass1234' } });
  assert.equal(r.status, 503, r.text);
});

test('저장소가 끊겨도 국어 기출 확인된 정답은 바로 나옴', async () => {
  const r = await api(srv.base, 'GET', `/api/korean-cached-answers?year=2019&type=${encodeURIComponent('수능')}`);
  assert.equal(r.json.ok, true);
  assert.equal(Object.keys(r.json.commonMap).length, 45);
});

test('저장소가 끊겨도 서버는 계속 답함(버전 확인)', async () => {
  const r = await api(srv.base, 'GET', '/api/version');
  assert.equal(r.status, 200);
});
