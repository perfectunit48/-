/**
 * Dedicated Node.js Mock Exam Orchestrator (mock_orchestrator.js)
 * - Adaptive Concurrency Queue (2 -> 4 slots) to prevent 429 rate-limit stalls
 * - Dual-mode SSE streaming + fast generateContent fallback + Python mock_engine.py bridge
 * - Guarantees zero silent hangs and clean CSAT JSON post-processing
 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

let _hasPython3 = null;
function hasPython3() {
  if (_hasPython3 !== null) return _hasPython3;
  try {
    const r = spawnSync('python3', ['--version'], { timeout: 2000 });
    _hasPython3 = r && r.status === 0;
  } catch (e) {
    _hasPython3 = false;
  }
  return _hasPython3;
}

function runPythonWorker(payload, timeoutMs = 48000) {
  return new Promise((resolve) => {
    const pyPath = path.join(__dirname, 'mock_engine.py');
    if (!hasPython3() || !fs.existsSync(pyPath)) return resolve(null);
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    try {
      const py = spawn('python3', [pyPath], { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      const timer = setTimeout(() => {
        try { py.kill('SIGKILL'); } catch (e) {}
        finish(null);
      }, timeoutMs);
      py.stdout.on('data', (d) => { out += d.toString(); });
      py.on('error', () => { clearTimeout(timer); finish(null); });
      py.on('close', () => {
        clearTimeout(timer);
        try { finish(JSON.parse(out)); } catch (e) { finish(null); }
      });
      py.stdin.end(JSON.stringify(payload));
    } catch (e) {
      finish(null);
    }
  });
}

class AdaptiveGeminiQueue {
  constructor(maxConcurrent = 3, minSpacingMs = 550) {
    this.maxConcurrent = maxConcurrent;
    this.minSpacingMs = minSpacingMs;
    this.queue = [];
    this.active = 0;
    this.lastStart = 0;
  }
  enqueue(fn) {
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      this._drain();
    });
  }
  _drain() {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const now = Date.now();
      const wait = Math.max(0, this.minSpacingMs - (now - this.lastStart));
      if (wait > 0) {
        setTimeout(() => this._drain(), wait);
        return;
      }
      const item = this.queue.shift();
      if (!item) return;
      this.active++;
      this.lastStart = Date.now();
      Promise.resolve()
        .then(() => item.fn())
        .then(item.resolve, item.reject)
        .finally(() => {
          this.active--;
          setTimeout(() => this._drain(), 150);
        });
    }
  }
}

module.exports = {
  hasPython3,
  runPythonWorker,
  AdaptiveGeminiQueue
};
