// 통합 테스트: 서버를 실제로 띄워서 가입·로그인·저장·불러오기와 국어 기출 정답이 제대로 되는지 확인
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, api } = require('./helpers');

let srv;
test.before(async () => { srv = await startServer(); });
test.after(async () => { if (srv) await srv.stop(); });

test('버전 확인', async () => {
  const r = await api(srv.base, 'GET', '/api/version');
  assert.equal(r.status, 200);
  assert.match(r.json.appVersion, /^v\d+$/);
});

test('가입 → 로그인 → 저장 → 불러오기', async () => {
  const id = 'tester_' + Date.now().toString(36);
  const su = await api(srv.base, 'POST', '/api/signup', { body: { userId: id, name: '테스트', pw: 'pass1234', state: { students: [] } } });
  assert.equal(su.status, 200, su.text);
  assert.ok(su.json.token);
  const dup = await api(srv.base, 'POST', '/api/signup', { body: { userId: id, name: 'x', pw: 'other999' } });
  assert.equal(dup.status, 409, '같은 아이디로 다시 가입되면 안 됨');
  const bad = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'wrongpw' } });
  assert.notEqual(bad.status, 200, '틀린 비밀번호로 로그인되면 안 됨');
  const li = await api(srv.base, 'POST', '/api/login', { body: { userId: id, pw: 'pass1234' } });
  assert.equal(li.status, 200, li.text);
  const token = li.json.token;
  const put = await api(srv.base, 'PUT', `/api/state/${id}`, { token, body: { state: { students: [{ id: 's1', name: '김학생' }] } } });
  assert.equal(put.status, 200, put.text);
  const get = await api(srv.base, 'GET', `/api/state/${id}`, { token });
  assert.equal(get.status, 200, get.text);
  const st = (get.json && (get.json.state || (get.json.account && get.json.account.state))) || {};
  assert.equal(JSON.stringify(st).includes('김학생'), true, '저장한 학생이 다시 보여야 함');
});

test('두 기기 동시 저장: 오래된 번호로 덮어쓰면 409', async () => {
  const id = 'rev_' + Date.now().toString(36);
  const su = await api(srv.base, 'POST', '/api/signup', { body: { userId: id, name: 'r', pw: 'pass1234' } });
  const token = su.json.token;
  const a = await api(srv.base, 'PUT', `/api/state/${id}`, { token, body: { baseRev: 0, state: { n: 1 } } });
  assert.equal(a.status, 200, a.text);
  const b = await api(srv.base, 'PUT', `/api/state/${id}`, { token, body: { baseRev: 0, state: { n: 2 } } });
  assert.equal(b.status, 409);
});

test('국어 기출 확인된 정답은 바로, 빠짐없이 나옴', async () => {
  const exams = [['2019', '수능', 45], ['2021', '6월', 45], ['2023', '9월', 34], ['2027', '수능', 34], ['2027', '9월', 34]];
  for (const [y, t, n] of exams) {
    const t0 = Date.now();
    const r = await api(srv.base, 'GET', `/api/korean-cached-answers?year=${y}&type=${encodeURIComponent(t)}`);
    assert.ok(Date.now() - t0 < 5000, `${y} ${t}: 5초 안에`);
    assert.equal(r.json.ok, true, `${y} ${t}`);
    assert.equal(Object.keys(r.json.commonMap).length, n, `${y} ${t} 공통`);
    if (n === 34) {
      assert.equal(Object.keys(r.json.hwajakMap).length, 11, `${y} ${t} 화작`);
      assert.equal(Object.keys(r.json.eonmaeMap).length, 11, `${y} ${t} 언매`);
    }
    for (const v of [...Object.values(r.json.commonMap), ...Object.values(r.json.hwajakMap), ...Object.values(r.json.eonmaeMap)]) {
      assert.ok('①②③④⑤'.includes(v) && v.length === 1, `${y} ${t}: 정답은 ①~⑤만`);
    }
  }
});

test('이상한 시험 이름은 거절', async () => {
  const r = await api(srv.base, 'GET', '/api/korean-exam?year=1999&type=xx');
  assert.equal(r.status, 400);
});

test('업데이트 소식(개발 현황)이 읽히고, 맨 위 버전이 지금 버전과 같음', async () => {
  const v = (await api(srv.base, 'GET', '/api/version')).json.appVersion;
  const pub = await api(srv.base, 'GET', '/changelog.json');
  assert.equal(pub.status, 404, '업데이트 소식은 관리자만 봄');
  const anon = await api(srv.base, 'GET', '/api/changelog');
  assert.equal(anon.status, 401, '로그인 안 하면 못 읽음');
  const d = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'changelog.json'), 'utf8'));
  assert.ok(Array.isArray(d.versions) && d.versions.length > 0);
  assert.equal(d.versions[0].v, v, 'changelog.json 맨 위에 새 버전을 적어야 함');
});

test('논술 기출 PDF 찾기: 잘못된 대학·학년도는 거절, 정상 요청은 답함', async () => {
  const { startServer: st, api: a } = require('./helpers');
  const s2 = await st();
  try {
    assert.equal((await a(s2.base, 'GET', '/api/essay-pdf-find?univ=nope&year=2020')).status, 400);
    assert.equal((await a(s2.base, 'GET', '/api/essay-pdf-find?univ=hanyang&year=1999')).status, 400);
    const r = await a(s2.base, 'GET', '/api/essay-pdf-find?univ=hanyang&year=2020');
    assert.equal(r.status, 200);
    assert.equal(typeof r.json.ok, 'boolean');
  } finally { await s2.stop(); }
});
