// 단위 테스트(v291): 수업료 계산(tuStatus)만 화면 코드에서 떼어서 확인
// 사용자 규칙: 받은 것보다 더 한 수업은 반드시 받을 돈으로 잡혀야 함
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '..', 'public', 'js', 'app');
const src = fs.readdirSync(dir).filter(f => /^\d\d-[\w-]+\.js$/.test(f)).sort()
  .map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('');

// 함수 선언 하나를 중괄호 짝으로 잘라 냄(문자열 안 중괄호는 이 함수들에 없음)
function pick(name) {
  const at = src.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${name}을 찾음`);
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  return src.slice(at, i + 1);
}

const NAMES = ['apMd', 'tuCfg', 'tuMonthKey', 'tuMonthAdd', 'tuMonthLabel', 'tuPayDayIn', 'tuWon', 'tuIsLesson', 'tuStatus'];
function load(nowIso) {
  const RealDate = Date;
  const fixed = new RealDate(nowIso).getTime();
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(fixed); }
    static now() { return fixed; }
  }
  const ctx = { Date: FakeDate, Math, Number, String, Set, Array, module: { exports: {} } };
  vm.createContext(ctx);
  vm.runInContext(NAMES.map(pick).join('\n') + '\nmodule.exports = { tuStatus };', ctx);
  return ctx.module.exports.tuStatus;
}

const lessons = (dates, status = '출석') => dates.map(date => ({ date, status }));

test('횟수제: 받은 횟수보다 더 한 수업은 1회 값만큼 받을 돈으로 잡힘', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  const s = {
    tuition: { mode: 'count', amount: 200000, count: 4 },
    payments: [{ period: 'count', paidAt: '2026-12-01', lessons: 4 }],
    attendance: lessons(['2026-12-02', '2026-12-05', '2026-12-09', '2026-12-12', '2026-12-16'])
  };
  const st = tuStatus(s);
  assert.equal(st.state, 'due');
  assert.equal(st.over, 1);
  assert.equal(st.left, 50000);
});

test('횟수제: 결석은 세지 않고, 남은 횟수를 알려 줌', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  const s = {
    tuition: { mode: 'count', amount: 200000, count: 4 },
    payments: [{ period: 'count', paidAt: '2026-12-01', lessons: 4 }],
    attendance: [...lessons(['2026-12-02', '2026-12-05', '2026-12-09']), { date: '2026-12-12', status: '결석' }]
  };
  const st = tuStatus(s);
  assert.equal(st.remaining, 1);
  assert.equal(st.left, 0);
  assert.equal(st.state, 'soon');
});

test('횟수제: 받은 기록 전 수업은 세지 않음, 받은 수업을 다 하면 0회 남음', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  const s = {
    tuition: { mode: 'count', amount: 160000, count: 4 },
    payments: [{ period: 'count', paidAt: '2026-12-10', lessons: 4 }],
    attendance: lessons(['2026-12-01', '2026-12-03', '2026-12-10', '2026-12-14', '2026-12-17', '2026-12-21'])
  };
  const st = tuStatus(s);
  assert.equal(st.n, 4);
  assert.equal(st.remaining, 0);
  assert.equal(st.left, 0);
});

test('월제: 이번 달 받는 날이 지났는데 안 받았으면 받을 차례', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  const st = tuStatus({ tuition: { mode: 'month', amount: 300000, payDay: 25, since: '2026-12-01' }, payments: [] });
  assert.equal(st.state, 'due');
  assert.deepEqual([...st.owed], ['2026-12']);
  assert.equal(st.left, 300000);
});

test('월제: 두 달 밀리면 두 달 치를 받을 돈으로 잡음', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  const st = tuStatus({ tuition: { mode: 'month', amount: 300000, payDay: 5, since: '2026-11-01' }, payments: [] });
  assert.equal(st.owed.length, 2);
  assert.equal(st.left, 600000);
});

test('월제: 이번 달 받았으면 받음, 받는 날 전이면 예정', () => {
  let tuStatus = load('2026-12-29T12:00:00+09:00');
  const paid = tuStatus({ tuition: { mode: 'month', amount: 300000, payDay: 5, since: '2026-12-01' }, payments: [{ period: '2026-12', paidAt: '2026-12-05' }] });
  assert.equal(paid.state, 'paid');
  assert.equal(paid.left, 0);
  tuStatus = load('2026-12-03T12:00:00+09:00');
  const soon = tuStatus({ tuition: { mode: 'month', amount: 300000, payDay: 5, since: '2026-12-01' }, payments: [] });
  assert.equal(soon.state, 'soon');
});

test('수업료를 안 정했으면 계산하지 않음', () => {
  const tuStatus = load('2026-12-29T12:00:00+09:00');
  assert.equal(tuStatus({}), null);
  assert.equal(tuStatus({ tuition: { amount: 0 } }), null);
});
