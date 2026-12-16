'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nativeResult, captureNativeResult } = require('../src/native-training-result');

// Small sanitized DOM fixture with the native hierarchy from the Web capture.
function element(tag, ...classes) {
  return {
    nodeType: 1, tagName: tag.toUpperCase(), classList: classes, children: [], parentElement: null,
    textContent: '', role: null,
    append(child) { child.parentElement = this; this.children.push(child); return child; },
    contains(node) { return node === this || this.children.some(child => child.contains(node)); },
    querySelectorAll() {
      const found = [];
      const visit = node => { if (node.tagName === 'P' && node.role === 'alert') found.push(node); node.children.forEach(visit); };
      visit(this); return found;
    }
  };
}
function fixture() {
  const root = element('div'); root.isConnected = true;
  const content = root.append(element('div', 'gymContent___g_5HJ'));
  const message = content.append(element('div', 'message___Xl2qE', 'success___lbP2I', 'default___DmG97'));
  const wrapper = message.append(element('div', 'messageWrapper___mzDt_'));
  const container = wrapper.append(element('div'));
  const result = () => { const p = container.append(element('p', 'gained___gOGKX')); p.role = 'alert'; return p; };
  return { root, container, result };
}
// The real DOM's contains accepts text nodes too.
function update(p, text) {
  p.textContent = text;
  const node = { parentElement: p };
  const previous = p.contains;
  p.contains = value => value === node || previous.call(p, value);
  return { type: 'characterData', target: node };
}

test('live first capture: newly inserted native alert reports speed', () => {
  const f = fixture(), capture = captureNativeResult(f.root, 'speed'), p = f.result();
  p.textContent = 'You gained 61.97 speed';
  const record = { type: 'childList', target: f.container, addedNodes: [p] };
  assert.deepEqual(capture.evaluate([record]), { status: 'fresh', stat: 'speed', reportedGain: '61.97' });
  assert.deepEqual(capture.evaluate([record]), { status: 'stale' });
});

test('live second capture: persistent speed result is stale until reused node changes to strength', () => {
  const f = fixture(), p = f.result(); p.textContent = 'You gained 61.97 speed';
  const capture = captureNativeResult(f.root, 'strength');
  assert.deepEqual(capture.evaluate([]), { status: 'stale' });
  const record = update(p, 'You gained 58.63 strength');
  assert.deepEqual(capture.evaluate([record, { type: 'attributes', target: p }]),
    { status: 'fresh', stat: 'strength', reportedGain: '58.63' });
  assert.deepEqual(capture.evaluate([record]), { status: 'stale' });
});

test('same text, unrelated mutations and unobserved changes cannot prove freshness', () => {
  const f = fixture(), p = f.result(); p.textContent = 'You gained 58.63 strength';
  const capture = captureNativeResult(f.root, 'strength');
  assert.deepEqual(capture.evaluate([update(p, p.textContent)]), { status: 'ambiguous' });
  assert.deepEqual(capture.evaluate([update(p, 'You gained 59.00 strength')]), { status: 'ambiguous' });
  const next = captureNativeResult(f.root, 'strength');
  assert.deepEqual(next.evaluate([{ type: 'attributes', target: p }]), { status: 'stale' });
  p.textContent = 'You gained 59.00 strength';
  assert.deepEqual(next.evaluate([]), { status: 'stale' });
});

test('replacement can be fresh, but an identical replacement remains ambiguous', () => {
  for (const [text, expected] of [['You gained 58.63 strength', 'fresh'], ['You gained 61.97 speed', 'ambiguous']]) {
    const f = fixture(), old = f.result(); old.textContent = 'You gained 61.97 speed';
    const capture = captureNativeResult(f.root, text.endsWith('speed') ? 'speed' : 'strength'); f.container.children = [];
    const next = f.result(); next.textContent = text;
    const record = { type: 'childList', target: f.container, addedNodes: [next] };
    assert.equal(capture.evaluate([record]).status, expected);
  }
});

test('strict hierarchy, parsing and expected stat fail closed', () => {
  const f = fixture(), p = f.result();
  for (const text of ['You gained 1e3 strength', 'You gained 1,00 strength', 'You gained -1 strength',
    'You gained 1 strength extra', 'You gained 01 strength', 'You gained 1 happiness']) {
    p.textContent = text; assert.equal(nativeResult(f.root).status, 'invalid');
  }
  p.textContent = 'You gained 1,234.50 strength';
  assert.equal(nativeResult(f.root).reportedGain, '1234.50');
  const capture = captureNativeResult(f.root, 'strength');
  assert.equal(capture.evaluate([update(p, 'You gained 2.00 speed')]).status, 'ambiguous');
  const extra = f.result(); extra.textContent = 'You gained 2.00 strength';
  assert.equal(nativeResult(f.root).status, 'ambiguous');
  f.container.children.pop(); p.classList = ['other'];
  assert.equal(nativeResult(f.root).status, 'absent');
  f.root.isConnected = false; assert.equal(nativeResult(f.root).status, 'unavailable');
});

test('a later contradictory gain or stat is surfaced after one-time delivery', () => {
  for (const [text, stat, gain] of [['You gained 62.01 speed', 'speed', '62.01'],
    ['You gained 61.97 strength', 'strength', '61.97']]) {
    const f = fixture(), capture = captureNativeResult(f.root, 'speed'), p = f.result();
    p.textContent = 'You gained 61.97 speed';
    assert.equal(capture.evaluate([{ type: 'childList', target: f.container, addedNodes: [p] }]).status, 'fresh');
    assert.deepEqual(capture.evaluate([update(p, text)]), { status: 'contradictory', stat, reportedGain: gain });
    assert.equal(capture.evaluate([]).status, 'contradictory');
  }
});

test('formatting differences do not prove freshness or contradict a delivered gain', () => {
  for (const text of ['You gained 1,234.50 speed', 'You gained 1234.500 speed', 'You gained 1234.5 speed']) {
    const f = fixture(), p = f.result(); p.textContent = 'You gained 1234.50 speed';
    const capture = captureNativeResult(f.root, 'speed');
    assert.equal(capture.evaluate([update(p, text)]).status, 'ambiguous');
  }
  const f = fixture(), capture = captureNativeResult(f.root, 'speed'), p = f.result();
  p.textContent = 'You gained 1,234.50 speed';
  assert.deepEqual(capture.evaluate([{ type: 'childList', target: f.container, addedNodes: [p] }]),
    { status: 'fresh', stat: 'speed', reportedGain: '1234.50' });
  assert.equal(capture.evaluate([update(p, 'You gained 1234.500 speed')]).status, 'stale');
});

test('decimal comparison remains exact beyond floating-point precision', () => {
  const f = fixture(), p = f.result(); p.textContent = 'You gained 99999999999999999999.00000000000000000001 speed';
  const capture = captureNativeResult(f.root, 'speed');
  assert.deepEqual(capture.evaluate([update(p, 'You gained 99999999999999999999.00000000000000000002 speed')]),
    { status: 'fresh', stat: 'speed', reportedGain: '99999999999999999999.00000000000000000002' });
});
