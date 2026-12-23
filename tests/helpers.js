// 테스트용 서버 띄우기: 저장소 폴더를 더럽히지 않게 임시 폴더에 server.js·public을 복사해서 실행함.
// 새 패키지 없이 Node 기본 기능(node:test, fetch)만 씀.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');

const ROOT = path.join(__dirname, '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function startServer(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-test-'));
  fs.copyFileSync(path.join(ROOT, 'server.js'), path.join(dir, 'server.js'));
  fs.cpSync(path.join(ROOT, 'public'), path.join(dir, 'public'), { recursive: true });
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), SESSION_SECRET: 'test-secret-only-for-tests', GEMINI_API_KEY: '', OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_KEY: '', SESSIONS_VALID_AFTER_MS: '0', ...extraEnv };
  // node_modules는 저장소의 것을 씀
  env.NODE_PATH = [path.join(ROOT, 'node_modules'), process.env.NODE_PATH || ''].filter(Boolean).join(path.delimiter);
  const child = spawn(process.execPath, ['server.js'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    try { const r = await fetch(`${base}/api/version`); if (r.ok) break; } catch (e) {}
    await new Promise(r => setTimeout(r, 200));
  }
  return {
    base, dir, log: () => log,
    async stop() {
      child.kill('SIGTERM');
      await new Promise(r => setTimeout(r, 200));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

async function api(base, method, url, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(base + url, { method, headers: h, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined, redirect: 'manual' });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) {}
  return { status: r.status, json, text, headers: r.headers };
}

module.exports = { startServer, api, ROOT };
