'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { openDiagnosticStore, sessionId } = require('../src/diagnostic-store');

test('adapter rejects unavailable IndexedDB and needs secure session identifiers', async () => {
  await assert.rejects(openDiagnosticStore({ indexedDB: null }), /unavailable/);
  assert.throws(() => sessionId(null), /unavailable/);
  const id = sessionId({ getRandomValues(bytes) { bytes.fill(7); return bytes; } });
  assert.equal(id, '07'.repeat(16));
});

test('real IndexedDB transactions across independent connections', { skip: !process.env.GYM_INDEXEDDB_BROWSER }, async () => {
  const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-idb-'));
  const diagnostic = fs.readFileSync(path.join(root, 'src/diagnostics.js'), 'utf8');
  const store = fs.readFileSync(path.join(root, 'src/diagnostic-store.js'), 'utf8');
  const tests = fs.readFileSync(path.join(__dirname, 'diagnostic-store-browser.js'), 'utf8');
  const html = `<!doctype html><body><output id="result">WAIT</output><script>
    const modules = {}; let m = {exports:{}};
    new Function('module','require',${JSON.stringify(diagnostic)})(m,()=>{}); modules.diagnostics=m.exports;
    m={exports:{}}; new Function('module','require',${JSON.stringify(store)})(m,()=>modules.diagnostics); modules.store=m.exports;
    ${tests}
    verifyDiagnosticStore(modules.store).then(x=>document.getElementById('result').textContent=x, e=>document.getElementById('result').textContent='FAIL: '+e.stack);
  </script>`;
  const page = path.join(tmp, 'test.html'); fs.writeFileSync(page, html);
  const profile = path.join(tmp, 'profile');
  const child = spawn(process.env.GYM_INDEXEDDB_BROWSER, ['--headless', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`, pathToFileURL(page).href],
  { stdio: 'ignore', windowsHide: true });
  const pause = () => new Promise(resolve => setTimeout(resolve, 100));
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await pause();
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = pages.find(p => p.type === 'page' && p.url.startsWith('file:'));
      if (!target) await pause();
    }
    assert(target, 'browser test page did not open');
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let sequence = 0;
    const evaluate = () => new Promise((resolve, reject) => {
      const id = ++sequence;
      const listener = event => { const data = JSON.parse(event.data); if (data.id !== id) return;
        socket.removeEventListener('message', listener); data.error ? reject(Error(data.error.message)) : resolve(data.result.result.value); };
      socket.addEventListener('message', listener);
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: "document.getElementById('result').textContent" } }));
    });
    let output = 'WAIT';
    for (let i = 0; i < 100 && output === 'WAIT'; i++) { output = await evaluate(); if (output === 'WAIT') await pause(); }
    socket.close(); assert.equal(output, 'PASS');
  } finally { child.kill(); }
});
