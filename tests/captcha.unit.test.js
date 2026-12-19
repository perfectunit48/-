// 단위 테스트: 로그인 사람 확인(그림 숫자) 검사 함수만 떼어서 확인
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const a = src.indexOf('const LOGIN_CAPTCHA_AFTER = 5;');
const b = src.indexOf("app.get('/api/login-captcha'");
assert.ok(a > 0 && b > a, 'server.js에서 사람 확인 코드를 찾음');
const ctx = { crypto: require('node:crypto'), SESSION_SECRET: 'unit-test', Buffer, Date, Math, module: { exports: {} } };
vm.createContext(ctx);
vm.runInContext(src.slice(a, b) + '\nmodule.exports = { newLoginCaptcha, checkLoginCaptcha, captchaMac, loginNeedsCaptcha, failRecAdd, LOGIN_FAIL_ID, LOGIN_FAIL_IPC };', ctx);
const m = ctx.module.exports;

const tok = (nonce, exp, ans) => `${nonce}.${exp}.${m.captchaMac(nonce, exp, ans)}`;

test('맞는 숫자면 통과, 같은 그림은 두 번 못 씀', () => {
  const t = tok('A'.repeat(16), Date.now() + 60000, '48213');
  assert.equal(m.checkLoginCaptcha(t, '48213'), true);
  assert.equal(m.checkLoginCaptcha(t, '48213'), false);
});

test('틀린 숫자·만료·고친 토큰은 거절', () => {
  assert.equal(m.checkLoginCaptcha(tok('B'.repeat(16), Date.now() + 60000, '11111'), '11112'), false);
  assert.equal(m.checkLoginCaptcha(tok('C'.repeat(16), Date.now() - 1, '11111'), '11111'), false);
  const t = tok('D'.repeat(16), Date.now() + 60000, '22222');
  assert.equal(m.checkLoginCaptcha(t.replace(/.$/, c => (c === 'a' ? 'b' : 'a')), '22222'), false);
  assert.equal(m.checkLoginCaptcha('', '12345'), false);
  assert.equal(m.checkLoginCaptcha(tok('E'.repeat(16), Date.now() + 60 * 60000, '33333'), '33333'), false, '너무 먼 만료 시각은 거절');
});

test('새 그림은 매번 다르고 숫자 5개짜리', () => {
  const x = m.newLoginCaptcha(), y = m.newLoginCaptcha();
  assert.notEqual(x.token, y.token);
  assert.match(x.image, /^data:image\/svg\+xml;base64,/);
});

test('5번째 실패부터 사람 확인 필요', () => {
  for (let i = 0; i < 4; i++) m.failRecAdd(m.LOGIN_FAIL_ID, 'u1', 86400000);
  assert.equal(m.loginNeedsCaptcha('1.1.1.1', 'u1'), false);
  m.failRecAdd(m.LOGIN_FAIL_ID, 'u1', 86400000);
  assert.equal(m.loginNeedsCaptcha('1.1.1.1', 'u1'), true);
  assert.equal(m.loginNeedsCaptcha('1.1.1.1', 'u2'), false);
});
