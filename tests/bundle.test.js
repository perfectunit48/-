// v291: 화면 코드를 파일로 나눈 뒤에도 한 덩어리로 이어 붙였을 때 문법이 맞는지, index.html이 그 파일을 부르는지 확인
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'public', 'js', 'app');

test('public/js/app 파일을 이어 붙이면 문법 오류 없는 스크립트 하나가 됨', () => {
  const files = fs.readdirSync(dir).filter(f => /^\d\d-[\w-]+\.js$/.test(f)).sort();
  assert.ok(files.length >= 10);
  const src = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('').replace(/^[ \t]+/gm, '');
  assert.doesNotThrow(() => new vm.Script(src, { filename: 'app.js' }));
});

test('index.html이 /app.js와 /site.css를 부르고, 안쪽 스크립트 문법도 맞음', () => {
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="/app.js?v=APPJS"></script>'));
  assert.ok(html.includes('href="/site.css?v=SITECSS"'));
  const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    if (/json|module/.test(m[1])) continue;
    assert.doesNotThrow(() => new vm.Script(m[2]), 'index.html 안쪽 스크립트');
  }
});
