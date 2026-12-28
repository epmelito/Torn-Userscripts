const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Small UI fixtures: run the real reader, renderer and autofill without a DOM dependency.
function loadAdvisor(edition, saved = {}, pdaBridge = false, pdaKey = null) {
  const fixture = { focused: true, visible: true, account: 1, gymName: "George's", panelWrites: 0, energy: 100, happyText: 'Happy: 5,025 / 5,025', valueText: null, bars: [], writes: [], gymButtons: [] };
  class Input {
    constructor(key) { this.key = key; this.type = 'number'; this._value = '0'; }
    get value() { return this._value; }
    set value(value) { this._value = value; }
    closest(selector) { return selector.startsWith('li[') ? tiles[this.key] : null; }
    dispatchEvent(event) {
      fixture.writes.push({ key: this.key, value: this.value });
      listeners.get(event.type)?.({ target: this });
    }
  }
  const timers = new Map();
  let nextTimer = 0;
  fixture.fireTimers = delay => { for (const [id, timer] of [...timers]) if (timer.delay === delay) { timers.delete(id); timer.callback(); } };
  fixture.flushRefresh = () => {
    for (const [id, timer] of [...timers]) if (timer.delay <= 120) { timers.delete(id); timer.callback(); }
  };
  const listeners = new Map(), windowListeners = new Map();
  const tiles = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map((key, i) => {
    const input = new Input(key);
    const button = { tagName: 'BUTTON', nodeType: 1, textContent: 'Train', disabled: false, dataset: {}, ariaDisabled: null,
      getAttribute(name) { return name === 'disabled' ? (this.disabled ? '' : null) : name === 'aria-disabled' ? this.ariaDisabled : null; },
      matches(selector) { return selector.startsWith('button,'); },
      closest(selector) { return selector.startsWith('li[') || selector.startsWith('#gymroot li[') ? tiles[key] : null; } };
    const classes = new Set();
    return [key, {
      input, button, nodeType: 1, value: [300, 100, 300, 400][i], className: `${key}___fixture`,
      closest: () => null, matches: selector => selector.startsWith('li['),
      getAttribute(name) { return name === 'class' ? `${this.className} ${[...classes].join(' ')}` : null; },
      classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
        contains: name => classes.has(name), [Symbol.iterator]: () => classes[Symbol.iterator]() }, attributes: new Map(),
      querySelector(selector) {
        if (selector === 'button.torn-btn') return this.button;
        return selector.includes('propertyValue') ? { textContent: this.value === null ? '' : String(this.value) } : null;
      },
      querySelectorAll: selector => selector === 'input' ? [input] : [],
      setAttribute(name, value) { this.attributes.set(name, value); },
      removeAttribute(name) { this.attributes.delete(name); }
    }];
  }));
  function makePanel() {
  const nodes = new Map();
  return { querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      _text: '', _hidden: false, children: [], style: { setProperty() {} },
      get textContent() { return this._text; }, set textContent(value) { this._text = value; fixture.panelWrites++; },
      get hidden() { return this._hidden; }, set hidden(value) { this._hidden = value; fixture.panelWrites++; },
      querySelector(selector) { return selector === 'details' ? this.children.find(child => child.tagName === 'DETAILS') ?? null : null; },
      replaceChildren() { this.children = []; }, appendChild(child) { this.children.push(child); },
      set innerHTML(html) { this.textContent = html.replace(/<[^>]*>/g, ''); },
      insertAdjacentText(_position, text) { this.textContent += text; }
    });
    return nodes.get(selector);
  } };
  }
  const panel = makePanel();
  const gym = {
    get innerText() {
      return `Welcome to ${fixture.gymName}!\nYou have ${fixture.energy ?? '?'} / 150 energy available`;
    },
    querySelector: () => null,
    contains: node => (fixture.resultElements || []).some(result => result.ancestry.includes(node)),
    querySelectorAll: selector => selector === 'button[class*="gymButton___"]' ? fixture.gymButtons :
      selector === 'p[role="alert"]' ? (fixture.resultElements || []).map(result => result.p) : []
  };
  const document = {
    get hidden() { return !fixture.visible; }, get visibilityState() { return fixture.visible ? 'visible' : 'hidden'; },
    hasFocus: () => fixture.focused, activeElement: null,
    createElement: tag => ({ tagName: tag.toUpperCase(), _text: '', children: [], open: false, style: {},
      get textContent() { return [this._text, ...this.children.map(child => child.textContent)].join(' '); },
      set textContent(value) { this._text = value; }, attributes: {},
      appendChild(child) { this.children.push(child); }, setAttribute(name, value) { this.attributes[name] = value; },
      getAttribute(name) { return this.attributes[name] ?? null; }, addEventListener(type, handler) { this['on' + type] = handler; } }),
    body: { get innerText() { return `${gym.innerText}\n${fixture.happyText}`; } },
    getElementById: () => panel,
    querySelector(selector) {
      if (selector === '#gymroot') return gym;
      if (selector === '#sidebarroot [class*="happy___"] [class*="barValue___"]') {
        return fixture.valueText === null ? null : { textContent: fixture.valueText };
      }
      return Object.entries(tiles).find(([key]) => selector.includes(`${key}___`))?.[1] ?? null;
    },
    querySelectorAll: selector => selector.startsWith('#barHappy') ? fixture.bars :
      (selector.startsWith('#header-root a[') || selector.startsWith('#sidebarroot [class*="menuValue__"]')) && fixture.account ? [{ href: `https://www.torn.com/profiles.php?XID=${fixture.account}` }] : [],
    addEventListener: (type, handler) => listeners.set(type, handler)
  };
  const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8');
  // Expose closure state only in this VM; stop before mounting styles, observers or timers.
  const hooks = `globalThis.advisor = {
    diagnostics, requestGymApi, sharedAcquisition, activeKey, readCurrentPage, refresh, trackTrainingCompletion, updateNativeCounts, pageContext, loadPerks, buildSettings, installedVersion, recordPermissions,
    diagnosticRuntime: typeof diagnosticRuntime === 'undefined' ? null : diagnosticRuntime,
    get override() { return allowAnyTraining; },
    get storedKey() { return apiKey; }, get currentPerks() { return perks; },
    renderMembershipAlerts, renderWarStackingNotice,
    completedThisBatch, pendingTraining, manualEdits, autoAttempts, restricted,
    get stacking() { return warStacking; },
    set stacking(value) { warStacking = value; previousSignature = ''; },
    set override(value) { allowAnyTraining = value; previousSignature = ''; },
    get nativeData() { return lastNativeData; },
    get nativePlan() { return lastNativePlan; },
    get nativePicks() { return lastNativePicks; }
    ,isRelevantGymMutation, handleGymMutations, setAdvisorDisabled
    ,installDiagnosticLifecycle: typeof installDiagnosticLifecycle === 'function' ? installDiagnosticLifecycle : undefined
    ,set observerRoot(value) { observedGymRoot = value; }
    ,set testGymObserver(value) { gymObserver = value; }
  }; return;`;
  const context = { performance, URL, crypto: require('node:crypto').webcrypto, GM_info: { script: { version: 'test-version' } }, document, window: { addEventListener(type, handler) { windowListeners.set(type, handler); } }, location: { pathname: '/gym.php', href: 'https://www.torn.com/gym.php' }, AbortController, module: { exports: {} },
    localStorage: { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; }, removeItem: key => { delete saved[key]; } },
    GM_xmlhttpRequest: options => fixture.transport(options), HTMLInputElement: Input,
    Event: class { constructor(type) { this.type = type; } },
    setTimeout: (callback, delay = 0) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id) };
  if (pdaBridge) context.PDA_httpGet = (url, headers) => new Promise(resolve => fixture.transport({ url, headers, onload: resolve }));
  vm.runInNewContext(source.replace("###PDA-APIKEY###", pdaKey || "###PDA-APIKEY###").replace("  const style = document.createElement('style');", hooks), context);
  return { fixture, advisor: context.advisor, panel, makePanel, tiles, document, listeners, windowListeners, context };
}

const diagnosticTick = () => new Promise(resolve => setImmediate(resolve));
function nativeResultFixture(fixture, text) {
  const node = (tagName, classes, parentElement) => ({ nodeType: 1, tagName, classList: classes,
    parentElement, closest: () => null, matches: () => false });
  const content = node('DIV', ['gymContent___g_5HJ'], null);
  const message = node('DIV', ['message___Xl2qE', 'success___lbP2I', 'default___DmG97'], content);
  const wrapper = node('DIV', ['messageWrapper___mzDt_'], message);
  const container = node('DIV', [], wrapper), p = node('P', ['gained___gOGKX'], container);
  p.textContent = text; p.contains = value => value === p || value.parentElement === p;
  const entry = { p, ancestry: [p, container, wrapper, message, content] };
  fixture.resultElements = [entry];
  return entry;
}
for (const edition of ['web', 'pda']) test(`${edition}: repeated overlapping actions cannot reuse an earlier response and recover after aggregate evidence`, () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ type: 'click', isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); click('strength'); click('speed');
  fixture.energy = 90; tiles.speed.value = 301; advisor.refresh();
  assert.equal(advisor.completedThisBatch.size, 0);
  assert(!JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.type === 'training' && event.data.status === 'estimated'));
  fixture.energy = 70; tiles.strength.value = 301; tiles.speed.value = 302; advisor.refresh();
  click('speed'); fixture.energy = 60; tiles.speed.value = 303;
  if (edition === 'web') {
    const result = nativeResultFixture(fixture, 'You gained 10 speed');
    advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  }
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
});
for (const edition of ['web', 'pda']) for (const scenario of ['regeneration masks spend', 'one action does not execute']) {
  test(`${edition}: overlap recovery at a new batch when ${scenario}`, () => {
    const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
    advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
    const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ type: 'click', isTrusted: true,
      target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
    click('speed'); click('strength'); click('dexterity');
    fixture.energy = scenario === 'regeneration masks spend' ? 75 : 80;
    tiles.speed.value = 301; tiles.strength.value = 301;
    if (scenario === 'regeneration masks spend') tiles.dexterity.value = 401;
    advisor.refresh(); assert.equal(advisor.completedThisBatch.size, 0);
    fixture.energy += 20; advisor.refresh();
    click('dexterity'); fixture.energy -= 10; tiles.dexterity.value++;
    const result = nativeResultFixture(fixture, 'You gained 10 dexterity');
    advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
    advisor.refresh(); assert.equal(advisor.completedThisBatch.has('dexterity'), true);
    const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
    assert(outcomes.some(event => event.data.status === 'unresolved' && event.data.reason === 'reset'));
    assert(outcomes.some(event => event.data.status === 'estimated' && event.data.action?.stat === 'dexterity'));
    assert(!outcomes.some(event => event.data.status === 'accepted' && event.data.action?.stat === 'dexterity'));
  });
}
test('web: aggregate overlap recovery keeps later-added stats in heuristic-only mode', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); click('strength'); click('dexterity');
  fixture.energy = 70; tiles.speed.value++; tiles.strength.value++; tiles.dexterity.value++; advisor.refresh();
  click('dexterity'); fixture.energy = 60; tiles.dexterity.value++;
  const result = nativeResultFixture(fixture, 'You gained 10 dexterity');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('dexterity'), true);
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome' && event.data.action?.stat === 'dexterity');
  assert(outcomes.some(event => event.data.status === 'estimated'));
  assert(outcomes.every(event => event.data.status !== 'accepted' && event.data.reportedGain === undefined));
});
test('pda: saving settings retires pending normal action and reports uncertainty', async () => {
  const { fixture, advisor, tiles, listeners, panel } = loadAdvisor('pda');
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  tiles.speed.input.value = '1'; listeners.get('click')({ type: 'click', isTrusted: true,
    target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} });
  const ui = settingsFixture(advisor, panel); await ui.node('.tga-save').click();
  fixture.energy = 90; tiles.speed.value = 301; advisor.refresh();
  assert.equal(advisor.completedThisBatch.has('speed'), false);
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.type === 'training' && event.data.status === 'unresolved' && event.data.reason === 'snapshot'));
});
test('pda normal settlement estimates sequential actions without attributing unverified native results', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('pda');
  let drains = 0;
  advisor.testGymObserver = { takeRecords: () => { drains++; return []; } };
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const action = (key, type = 'click') => { tiles[key].input.value = '1'; listeners.get(type)({ type, isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  action('speed', 'touchstart'); assert.equal(advisor.pendingTraining.size, 0);
  action('speed'); fixture.energy = 90;
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  tiles.speed.value = 301; action('strength');
  assert.equal(advisor.completedThisBatch.has('speed'), true);
  fixture.energy = 80; tiles.strength.value = 301;
  result.p.textContent = 'You gained 58.63 strength';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('strength'), true);
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert.equal(outcomes.filter(event => event.data.status === 'estimated').length, 2);
  assert(outcomes.every(event => event.data.status !== 'accepted' && event.data.reportedGain === undefined && event.data.observedGain === undefined));
  assert.equal(drains, 2);
});
test('pda overlapping actions and account changes cannot transfer attribution or batch state', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('pda');
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ type: 'click', isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); click('strength'); fixture.energy = 90; tiles.strength.value = 301; advisor.refresh();
  assert.equal(advisor.completedThisBatch.size, 0);
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.type === 'training' && event.data.status === 'unresolved'));
  advisor.completedThisBatch.add('speed'); fixture.account = 2; advisor.refresh();
  assert.equal(advisor.completedThisBatch.size, 0); assert.equal(advisor.pendingTraining.size, 0);
});
test('web native result mutations track consecutive execution without confirming animated integer gains', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] };
  advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const click = key => {
    tiles[key].input.value = '1';
    listeners.get('click')({ isTrusted: true, target: { closest: () => tiles[key].button },
      preventDefault() {}, stopImmediatePropagation() {} });
  };
  click('speed');
  fixture.energy = 90;
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  tiles.speed.value = 304; advisor.refresh();
  assert.equal(advisor.completedThisBatch.has('speed'), true);
  click('strength'); fixture.energy = 80;
  result.p.textContent = 'You gained 58.63 strength';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  tiles.strength.value = 308; advisor.refresh();
  assert.equal(advisor.completedThisBatch.has('strength'), true);
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert.deepEqual(events.filter(event => event.data.status === 'accepted').map(event => event.data.reportedGain), ['61.97', '58.63']);
  assert(events.every(event => event.data.observedGain === undefined));
});
test('web native result baseline drains queued mutations and treats identical evidence heuristically', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  let drains = 0;
  advisor.testGymObserver = { takeRecords: () => { drains++; return [{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]; } };
  advisor.override = true; advisor.refresh(); tiles.speed.input.value = '1';
  listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 90; tiles.speed.value = 340; advisor.refresh();
  assert.equal(drains, 1); assert.equal(advisor.completedThisBatch.has('speed'), false);
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
});
test('web live strength animation never becomes a confirmed final gain', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable();
  tiles.strength.value = 107688; advisor.refresh(); tiles.strength.input.value = '1';
  listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.strength.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 90; const result = nativeResultFixture(fixture, 'You gained 58.65 strength');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  for (const value of [107692, 107710, 107746]) { tiles.strength.value = value; advisor.refresh(); }
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert.equal(outcomes.filter(event => event.data.reportedGain === '58.65').length, 1);
  assert(outcomes.every(event => event.data.observedGain === undefined && event.data.status !== 'confirmed'));
});
test('web overlapping actions and account replacement cannot attribute an old result', () => {
  for (const transition of ['overlap', 'account']) {
    const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
    advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
    const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
      target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
    click('speed');
    if (transition === 'overlap') { click('strength'); click('speed'); } else fixture.account = 2;
    fixture.energy = 90;
    const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
    advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
    advisor.refresh(); assert.equal(advisor.completedThisBatch.size, 0);
  }
});
test('web contradictory post-execution result revokes the completed batch', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
  tiles.speed.input.value = '1'; listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 90; const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
  result.p.textContent = 'You gained 62.01 speed';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  assert.equal(advisor.completedThisBatch.has('speed'), false);
});
test('web ambiguous identical result does not suppress a later distinct stat', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); fixture.energy = 90;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), false);
  click('strength'); fixture.energy = 80; result.p.textContent = 'You gained 58.63 strength';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('strength'), true);
});
test('web ambiguous identical result permits estimated batch completion without inventing a gain', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  tiles.speed.input.value = '1'; listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 90; tiles.speed.value = 301;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert(outcomes.some(event => event.data.status === 'estimated'));
  assert(outcomes.every(event => event.data.reportedGain === undefined && event.data.observedGain === undefined));
  result.p.textContent = 'You gained 58.63 strength';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  assert.equal(advisor.completedThisBatch.has('speed'), false);
});

test('web subsequent same-stat action completes heuristically after an energy batch reset', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  const click = () => { tiles.speed.input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click(); fixture.energy = 90; tiles.speed.value = 301;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
  fixture.energy = 120; advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), false);
  click(); fixture.energy = 110; result.p.textContent = 'You gained 62.01 speed'; tiles.speed.value = 302;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), true);
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert.equal(outcomes.filter(event => event.data.status === 'estimated').length, 2);
  assert(outcomes.every(event => event.data.reportedGain === undefined && event.data.observedGain === undefined));
});
test('web cannot heuristically complete without matching energy and reports untracked dispatches', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  const click = () => listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.speed.button }, preventDefault() {}, stopImmediatePropagation() {} });
  tiles.speed.input.value = '1'; click(); fixture.energy = 95; tiles.speed.value = 301;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('speed'), false);
  tiles.strength.input.value = '0';
  listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.strength.button }, preventDefault() {}, stopImmediatePropagation() {} });
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert(outcomes.some(event => event.data.action?.stat === 'strength' && event.data.status === 'unresolved'));
});
test('web partial energy change with a fresh result and stat increase is estimated, not attributed', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable();
  fixture.energy = 20; tiles.dexterity.value = 143659; advisor.refresh(); tiles.dexterity.input.value = '1';
  listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.dexterity.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 15; const result = nativeResultFixture(fixture, 'You gained 75.56 dexterity');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('dexterity'), false);
  tiles.dexterity.value = 143735; advisor.refresh(); assert.equal(advisor.completedThisBatch.has('dexterity'), true);
  const outcomes = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.stage === 'outcome');
  assert(outcomes.some(event => event.data.status === 'estimated' && event.data.reason === 'unknown-observation'));
  assert(outcomes.every(event => event.data.status !== 'accepted' && event.data.reportedGain === undefined && event.data.observedGain === undefined));
});

test('web partial energy and stat increase without fresh native result stays unresolved', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
  fixture.energy = 20; tiles.dexterity.value = 143659; advisor.refresh(); tiles.dexterity.input.value = '1';
  listeners.get('click')({ isTrusted: true, target: { closest: () => tiles.dexterity.button }, preventDefault() {}, stopImmediatePropagation() {} });
  fixture.energy = 15; tiles.dexterity.value = 143735; advisor.refresh();
  assert.equal(advisor.completedThisBatch.has('dexterity'), false);
});

test('web late response for an uncertain stat cannot be assigned to a different action', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); fixture.energy = 90;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  click('strength'); fixture.energy = 80; result.p.textContent = 'You gained 62.01 speed';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.size, 0);
});

test('web confirms available execution evidence before the next dispatch', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.refresh();
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); fixture.energy = 90;
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  click('strength'); assert.equal(advisor.completedThisBatch.has('speed'), true);
  fixture.energy = 80; result.p.textContent = 'You gained 58.63 strength';
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: result.p } }]);
  advisor.refresh(); assert.equal(advisor.completedThisBatch.has('strength'), true);
});

test('web account replacement clears completed and saved normal batch state', () => {
  const { fixture, advisor } = loadAdvisor('web');
  advisor.refresh(); advisor.completedThisBatch.add('strength'); fixture.account = 2; advisor.refresh();
  assert.equal(advisor.completedThisBatch.size, 0);
  advisor.completedThisBatch.add('speed');
  fixture.account = 3; advisor.refresh();
  assert.equal(advisor.completedThisBatch.size, 0); assert.equal(advisor.pendingTraining.size, 0);
});

test('web reports unresolved settlement separately from confirmed execution', () => {
  const { fixture, advisor, tiles, listeners } = loadAdvisor('web');
  advisor.testGymObserver = { takeRecords: () => [] }; advisor.override = true; advisor.diagnostics.enable(); advisor.refresh();
  const click = key => { tiles[key].input.value = '1'; listeners.get('click')({ isTrusted: true,
    target: { closest: () => tiles[key].button }, preventDefault() {}, stopImmediatePropagation() {} }); };
  click('speed'); fixture.energy = 90;
  const result = nativeResultFixture(fixture, 'You gained 61.97 speed');
  advisor.handleGymMutations([{ type: 'childList', target: result.p.parentElement, addedNodes: [result.p] }]);
  advisor.refresh(); click('strength');
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event => event.type === 'training' && event.data.action?.stat === 'speed');
  assert.equal(events.filter(event => event.data.stage === 'outcome' && event.data.status === 'accepted').length, 1);
  assert.equal(events.filter(event => event.data.stage === 'outcome' && event.data.status === 'unresolved').length, 0);
  assert(events.some(event => event.data.stage === 'settlement' && event.data.status === 'unresolved' && event.data.reportedGain === '61.97'));
});
function webDiagnosticStore(load) {
  const writes = [], closed = [];
  return { writes, closed, load, close() { closed.push(true); },
    async append(account, batch) { writes.push({ account, batch });
      return { status: 'appended', metadata: { enabled: true, generation: 1, preferenceRevision: 2, count: writes.length } }; } };
}
const restoredDiagnosticMeta = { enabled: true, generation: 1, preferenceRevision: 2, count: 0 };


test('web account replacement rejects obsolete initialization and isolates the active recorder', async () => {
  const { fixture, advisor, context } = loadAdvisor('web');
  context.indexedDB = { open() {} }; let resolveOld;
  const old = webDiagnosticStore(() => new Promise(resolve => { resolveOld = resolve; }));
  const next = webDiagnosticStore(async () => ({ metadata: restoredDiagnosticMeta, events: [] }));
  let opens = 0; advisor.diagnosticRuntime.openDiagnosticStore = async () => ++opens === 1 ? old : next;
  advisor.diagnostics.isEnabled(); await diagnosticTick();
  fixture.account = 2; assert.equal(advisor.diagnostics.isEnabled(), false);
  await diagnosticTick(); await diagnosticTick(); assert.equal(advisor.diagnostics.isEnabled(), true);
  resolveOld({ metadata: restoredDiagnosticMeta, events: [] }); await diagnosticTick();
  advisor.diagnostics.record('api', { durationMs: 42 }); fixture.fireTimers(250); await diagnosticTick();
  assert.equal(old.writes.length, 0); assert.equal(old.closed.length, 1);
  assert.equal(next.writes[0].account, 2);
  assert(next.writes[0].batch.events.some(event => event.data.durationMs === 42));
  fixture.account = null; assert.equal(advisor.diagnostics.isEnabled(), false);
});

test('web storage failure retains account-scoped in-memory diagnostics and normal operation', async () => {
  const { fixture, advisor, context } = loadAdvisor('web');
  context.indexedDB = { open() {} };
  advisor.diagnosticRuntime.openDiagnosticStore = async () => { throw Error('unavailable'); };
  advisor.refresh(); await diagnosticTick(); advisor.diagnostics.enable();
  assert.equal(advisor.diagnostics.isEnabled(), true); advisor.refresh();
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.type === 'environment'));
  fixture.account = 2; assert.equal(advisor.diagnostics.isEnabled(), false);
  await diagnosticTick(); assert.deepEqual(JSON.parse(advisor.diagnostics.exportJSON()).events, []);
});

test('web manual recording stays in memory when the stored preference is disabled', async () => {
  const { fixture, advisor, context } = loadAdvisor('web');
  context.indexedDB = { open() {} };
  const store = webDiagnosticStore(async () => ({ metadata: { ...restoredDiagnosticMeta, enabled: false }, events: [] }));
  advisor.diagnosticRuntime.openDiagnosticStore = async () => store;
  advisor.diagnostics.isEnabled(); await diagnosticTick(); await diagnosticTick();
  advisor.diagnostics.enable(); assert.equal(advisor.diagnostics.isEnabled(), true);
  advisor.diagnostics.record('api', { durationMs: 42 }); fixture.fireTimers(250); await diagnosticTick();
  assert.equal(store.writes.length, 0);
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.data.durationMs === 42));
});

test('web does not open diagnostics or record before account identity is verified', async () => {
  const { fixture, advisor, context } = loadAdvisor('web');
  context.indexedDB = { open() {} }; fixture.account = null; let opens = 0;
  const store = webDiagnosticStore(async () => ({ metadata: restoredDiagnosticMeta, events: [] }));
  advisor.diagnosticRuntime.openDiagnosticStore = async () => { opens++; return store; };
  advisor.diagnostics.enable(); assert.equal(advisor.diagnostics.isEnabled(), false);
  assert.equal(advisor.diagnostics.record('api', { durationMs: 1 }), false); assert.equal(opens, 0);
  fixture.account = 3; assert.equal(advisor.diagnostics.isEnabled(), false);
  await diagnosticTick(); await diagnosticTick(); assert.equal(advisor.diagnostics.isEnabled(), true);
  fixture.fireTimers(250); await diagnosticTick(); assert.equal(store.writes[0].account, 3);
});

test('web does not record an old account request in the replacement recorder', async () => {
  const { fixture, advisor } = loadAdvisor('web'); let request;
  fixture.transport = options => { request = options; return { abort() {} }; };
  advisor.diagnostics.enable();
  const pending = advisor.requestGymApi('https://api.torn.com/v2/user/perks', 'abcdefghijklmnop');
  fixture.account = 2; advisor.diagnostics.enable();
  request.onload({ status: 200, responseText: '{}' }); await pending;
  assert(!JSON.parse(advisor.diagnostics.exportJSON()).events.some(event => event.type === 'api'));
});

















function resourceBar(text, attributes = {}) {
  return {
    textContent: text, closest: () => null,
    matches: selector => selector === '[aria-valuenow]' && 'aria-valuenow' in attributes,
    querySelector: () => null,
    getAttribute: name => attributes[name] ?? null
  };
}

for (const edition of ['web', 'pda']) {
  test(`${edition}: nested resource text does not concatenate separate numbers`, () => {
    const { fixture, advisor } = loadAdvisor(edition);
    fixture.valueText = null;
    fixture.happyText = 'Happy: 5,025 / 5,025';
    const bar = resourceBar('502513 / 502513');
    bar.childElementCount = 2;
    fixture.bars = [bar];
    assert.equal(advisor.readCurrentPage().happy, 5025);
  });

  test(`${edition}: gain preview styling excludes both restricted tile classes`, () => {
    const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8');
    const selector = source.match(/([^\n{}]+)::after\s*\{\s*content:attr\(data-tga-gain\)/)?.[1].trim();
    assert.equal(selector, '#gymroot li[data-tga-gain]:not(.tt-gym-locked):not(.tga-blocked)');
  });

  test(`${edition}: dedicated responsive value takes precedence and rejects malformed content`, () => {
    const { fixture, advisor } = loadAdvisor(edition);
    fixture.happyText = 'Happy: 4,000 / 5,025';
    fixture.bars = [resourceBar('3,000 / 5,025')];
    for (const [text, expected] of [
      ['5025', 5025], ['5,025 / 5,025', 5025], ['0', 0],
      ['99,999 / 5,025', 99999], [' 1,234 ', 1234]
    ]) {
      fixture.valueText = text;
      assert.equal(advisor.readCurrentPage().happy, expected);
      assert.equal(advisor.readCurrentPage().happyEstimated, false);
    }
    fixture.happyText = '';
    fixture.bars = [];
    for (const text of ['', ' ', '50%', 'Maximum: 5,025', 'level 500', '1,2', '1 / ?', '/ 5,025']) {
      fixture.valueText = text;
      assert.equal(advisor.readCurrentPage().happyEstimated, true, text);
    }
    fixture.valueText = null;
    assert.equal(advisor.readCurrentPage().happyEstimated, true);
  });

  test(`${edition}: responsive transitions and missing values recover on refresh`, () => {
    const { fixture, advisor, panel } = loadAdvisor(edition);
    fixture.happyText = '';
    for (const [text, expected, estimated] of [
      ['2,000 / 5,025', 2000, false], ['1500', 1500, false],
      [null, 5025, true], ['0', 0, false], ['6,000 / 5,025', 6000, false]
    ]) {
      fixture.valueText = text;
      advisor.refresh();
      assert.equal(advisor.nativeData.happy, expected);
      assert.equal(advisor.nativeData.happyEstimated, estimated);
      assert.equal(panel.querySelector('.tga-meta').textContent.includes('Happy unavailable'), estimated);
    }
  });

  for (const current of ['5,025', '99,999', '0']) {
    test(`${edition}: current happiness ${current} outside gymroot, not maximum`, () => {
      const { fixture, advisor } = loadAdvisor(edition);
      fixture.happyText = '';
      fixture.bars = [resourceBar(`${current} / 10,000`)];
      const page = advisor.readCurrentPage();
      assert.equal(page.happy, Number(current.replaceAll(',', '')));
      assert.equal(page.happyEstimated, false);
    });
  }

  test(`${edition}: labelled sidebar text and resource attributes use current values`, () => {
    const { fixture, advisor } = loadAdvisor(edition);
    fixture.happyText = 'Happiness\n99,999 / 5,025';
    assert.equal(advisor.readCurrentPage().happy, 99999);
    fixture.bars = [resourceBar('5,025', { 'aria-valuenow': '1234', 'aria-valuemax': '5025' })];
    assert.equal(advisor.readCurrentPage().happy, 1234);
    fixture.bars = [resourceBar('', { title: 'Happy: 2,000 / 5,025' })];
    assert.equal(advisor.readCurrentPage().happy, 2000);
    fixture.bars = [resourceBar('99,999 / 5,025', { 'aria-valuenow': '100', 'aria-valuemax': '100' })];
    assert.equal(advisor.readCurrentPage().happy, 99999);
    fixture.happyText = '';
    fixture.bars = [resourceBar('', { 'aria-valuenow': '100', 'aria-valuemax': '100' })];
    assert.equal(advisor.readCurrentPage().happyEstimated, true);
  });

  test(`${edition}: fallback gives recommendations; warning disappears on recovery`, () => {
    const { fixture, advisor, panel } = loadAdvisor(edition);
    fixture.happyText = '';
    fixture.bars = [resourceBar('Maximum happiness: 5,025')];
    advisor.refresh();
    assert.equal(advisor.nativeData.happy, 5025);
    assert.equal(advisor.nativeData.happyEstimated, true);
    assert.ok(advisor.nativePlan.used > 0);
    assert.match(panel.querySelector('.tga-meta').textContent, /Happy unavailable · estimating at 5,025/);
    fixture.happyText = 'Happy: 5,025 / 5,025';
    advisor.refresh();
    assert.equal(advisor.nativeData.happyEstimated, false);
    assert.doesNotMatch(panel.querySelector('.tga-meta').textContent, /Happy|estimating/);
  });

  test(`${edition}: conflicting membership and incomplete energy retain button ownership until safe recovery`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    const membership = (id, state) => ({
      classList: ['gymButton___abc', `${state}___xyz`],
      querySelectorAll: () => [{ className: `gym-${id}___abc` }],
      getAttribute: () => ''
    });
    fixture.gymButtons = [membership(24, 'active'), membership(32, 'active')];
    advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    fixture.gymButtons = [membership(24, 'new')];
    fixture.energy = null;
    advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    fixture.energy = 100;
    tiles.strength.classList.toggle('tt-gym-locked', true);
    advisor.refresh();
    assert.equal(advisor.nativePlan, null);
    assert.equal(tiles.strength.button.disabled, true);
    fixture.gymButtons = [membership(24, 'active')];
    advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    tiles.strength.classList.toggle('tt-gym-locked', false);
    tiles.strength.classList.toggle('locked___native', true);
    advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    tiles.strength.classList.toggle('locked___native', false);
    advisor.refresh();
    assert.equal(tiles.strength.button.disabled, false);
  });

  test(`${edition}: active native Woody ID resolves the live welcome and rejects ambiguity`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    const button = (id, state = 'active____k39r') => ({ classList: ['gymButton___t_KqU', state],
      querySelectorAll: () => [{ className: `gymIcon___d4c6t gym-${id}___PCGvv` }], getAttribute: () => '' });
    fixture.gymName = "Woody's Workout Club"; fixture.gymButtons = [button(3)];
    assert.equal(advisor.readCurrentPage().gym.id, 3);
    fixture.gymButtons = [button(14)]; assert.equal(advisor.readCurrentPage().gym, null);
    fixture.gymName = 'Complete Cardio'; fixture.gymButtons = [button(3)];
    assert.equal(advisor.readCurrentPage().gym, null);
    fixture.gymName = "Woody's Workout Club"; fixture.gymButtons = [];
    assert.equal(advisor.readCurrentPage().gym.id, 3);
    fixture.gymButtons = [button(3)];
    fixture.gymButtons.push(button(24, ''));
    advisor.refresh(); assert.equal(tiles.strength.button.disabled, true);
    fixture.gymButtons = [button(3), button(24)]; assert.equal(advisor.readCurrentPage().gym, null);
    fixture.gymButtons = [button(999)]; assert.equal(advisor.readCurrentPage().gym, null);
    fixture.gymButtons = [button(3)]; fixture.gymName = "George's";
    assert.equal(advisor.readCurrentPage().gym, null);
    fixture.gymButtons = []; assert.equal(advisor.readCurrentPage().gym.id, 24);
  });

  test(`${edition}: unverified gym blocks normal controls and restores them after a verified switch`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    const button = id => ({ classList: ['gymButton___t_KqU', 'active____k39r'],
      querySelectorAll: () => [{ className: `gymIcon___d4c6t gym-${id}___PCGvv` }], getAttribute: () => '' });
    advisor.diagnostics.enable(); fixture.gymButtons = [button(24), button(3)];
    advisor.refresh(); advisor.refresh(); assert.equal(tiles.strength.button.disabled, true);
    const evidence = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(event =>
      event.type === 'lifecycle' && event.data.reason === 'identity');
    assert.equal(evidence.length, 1);
    advisor.override = true; advisor.refresh(); assert.equal(tiles.strength.button.disabled, true);
    // Unknown identity never authorizes re-enabling a control previously disabled by the advisor.
    fixture.gymButtons = [button(24)]; advisor.refresh(); assert.equal(tiles.strength.button.disabled, false);
    advisor.override = false; fixture.gymButtons = [button(999)]; advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    tiles.strength.classList.toggle('tt-gym-locked', true); fixture.gymButtons = [button(24)]; advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    tiles.strength.classList.toggle('tt-gym-locked', false); advisor.stacking = true; advisor.refresh();
    assert.equal(tiles.strength.button.disabled, true);
    advisor.stacking = false; advisor.refresh(); assert.equal(tiles.strength.button.disabled, false);
    const manual = loadAdvisor(edition); manual.advisor.override = true;
    manual.fixture.gymButtons = [button(999)]; manual.advisor.refresh();
    assert.equal(manual.tiles.strength.button.disabled, false);
    manual.advisor.stacking = true; manual.advisor.refresh(); assert.equal(manual.tiles.strength.button.disabled, true);
  });

  test(`${edition}: a gym switch cannot bypass restrictions before the next refresh`, () => {
    const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
    advisor.refresh(); fixture.gymName = "Woody's Workout Club";
    fixture.gymButtons = [{ classList: ['gymButton___t_KqU', 'active____k39r'],
      querySelectorAll: () => [{ className: 'gymIcon___d4c6t gym-3___PCGvv' }], getAttribute: () => '' }];
    const tile = tiles.strength, control = { tagName: 'BUTTON', textContent: 'Train', closest: () => tile };
    let blocked = false;
    listeners.get('click')({ type: 'click', isTrusted: true, target: { closest: () => control },
      preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
    assert.equal(blocked, true);
  });

  test(`${edition}: stacking blocks controls, survives replacement, and restores recommendations`, () => {
    const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
    assert.equal(advisor.stacking, false);
    advisor.override = true;
    tiles.defense.button.disabled = true;
    tiles.speed.classList.toggle('tt-gym-locked', true);
    advisor.refresh();
    assert.ok(advisor.nativePlan);
    advisor.stacking = true;
    const writes = fixture.writes.length;
    advisor.refresh();
    assert.ok(Object.values(tiles).every(tile => tile.button.disabled));
    assert.equal(advisor.nativePlan, null);
    assert.equal(fixture.writes.length, writes);
    assert.ok(Object.values(tiles).every(tile => !tile.attributes.has('data-tga-gain')));
    const replacement = { textContent: 'Train', value: '', tagName: 'BUTTON', disabled: false, dataset: {},
      closest: () => tiles.strength };
    tiles.strength.button = replacement;
    // Model a new native button before the observer's scheduled refresh.
    let prevented = false;
    const event = { type: edition === 'pda' ? 'touchstart' : 'click',
      target: { closest: () => replacement }, preventDefault() { prevented = true; }, stopImmediatePropagation() {} };
    listeners.get(event.type)(event);
    assert.equal(prevented, true);
    advisor.stacking = false;
    advisor.refresh();
    assert.equal(tiles.defense.button.disabled, true);
    assert.equal(tiles.speed.button.disabled, true);
    assert.ok(advisor.nativePlan);
    assert.equal(loadAdvisor(edition, { 'likidy-gym-war-stacking-v1': 'true' }).advisor.stacking, true);
  });

  test(`${edition}: stacking and membership notices coexist and stacking notice is removed`, () => {
    const { advisor, panel, document } = loadAdvisor(edition);
    const order = [];
    function element(tag) {
      return { tag, id: '', dataset: {}, children: [], textContent: '',
        setAttribute() {}, appendChild(child) { this.children.push(child); },
        replaceChildren() { this.children = []; },
        remove() { const i = order.indexOf(this); if (i >= 0) order.splice(i, 1); },
        get nextElementSibling() { const i = order.indexOf(this); return i < 0 ? null : order[i + 1] ?? null; },
        insertAdjacentElement(_where, child) { child.remove(); order.splice(order.indexOf(this), 0, child); }
      };
    }
    const list = element('ul');
    order.push(list);
    panel.parentElement = { querySelector: () => list };
    document.createElement = element;
    document.getElementById = id => order.find(node => node.id === id) ?? null;
    advisor.stacking = true;
    advisor.renderMembershipAlerts(panel, { 15: '$3,000,000' });
    advisor.renderWarStackingNotice(panel);
    advisor.renderMembershipAlerts(panel, { 15: '$3,000,000' });
    advisor.renderWarStackingNotice(panel);
    assert.deepEqual(order.map(node => node.id), ['tga-war-stacking-alert', 'tga-membership-alert', '']);
    advisor.stacking = false;
    advisor.renderWarStackingNotice(panel);
    assert.deepEqual(order.map(node => node.id), ['tga-membership-alert', '']);
  });

  test(`${edition}: decimal readings and gain preview retain precision`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    fixture.valueText = '5,025.75 / 9,999.5';
    tiles.strength.value = 1234.56;
    advisor.refresh();
    assert.equal(advisor.nativeData.happy, 5025.75);
    assert.equal(advisor.nativeData.stats.strength, 1234.56);
    assert.match(tiles.strength.attributes.get('data-tga-gain'), /Est\. \+[\d,]+\.\d{2} STR/);
  });

  test(`${edition}: happiness changes recalculate plans and gain previews`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    advisor.refresh();
    const plan = advisor.nativePlan;
    // Hold a user-entered train count fixed so the preview change measures happiness.
    tiles.strength.input.value = '1';
    advisor.manualEdits.set('strength', advisor.pageContext(advisor.nativeData));
    advisor.refresh();
    const gain = tiles.strength.attributes.get('data-tga-gain');
    fixture.happyText = 'Happy: 99,999 / 5,025';
    advisor.refresh();
    assert.equal(advisor.nativeData.happy, 99999);
    assert.notEqual(advisor.nativePlan, plan);
    assert.notEqual(tiles.strength.attributes.get('data-tga-gain'), gain);
    advisor.refresh();
    assert.equal(advisor.nativeData.happy, 99999);
  });

  test(`${edition}: gradual regeneration resets a batch only after meaningful net gain`, () => {
    const { advisor } = loadAdvisor(edition);
    const page = energy => ({ energy, gym: { energy: 10 }, stats: {} });
    advisor.trackTrainingCompletion(page(0));
    advisor.completedThisBatch.add('strength');
    for (const energy of [0, 5, 5, 10, 15, 15]) {
      advisor.trackTrainingCompletion(page(energy));
      assert.ok(advisor.completedThisBatch.has('strength'));
    }
    advisor.trackTrainingCompletion(page(null));
    assert.ok(advisor.completedThisBatch.has('strength'));
    advisor.trackTrainingCompletion(page(20));
    assert.equal(advisor.completedThisBatch.size, 0);
  });

  test(`${edition}: energy spending restarts accumulation; large replenishment resets`, () => {
    const { advisor } = loadAdvisor(edition);
    const page = energy => ({ energy, gym: { energy: 10 }, stats: {} });
    advisor.trackTrainingCompletion(page(0));
    advisor.completedThisBatch.add('strength');
    for (const energy of [15, 10, 20, 25]) advisor.trackTrainingCompletion(page(energy));
    assert.ok(advisor.completedThisBatch.has('strength'));
    advisor.trackTrainingCompletion(page(30));
    assert.equal(advisor.completedThisBatch.size, 0);
    advisor.completedThisBatch.add('strength');
    advisor.trackTrainingCompletion(page(130));
    assert.equal(advisor.completedThisBatch.size, 0);
  });

  test(`${edition}: recommendations resume after a regenerated batch`, () => {
    const { fixture, advisor } = loadAdvisor(edition);
    advisor.refresh();
    for (const key of ['strength', 'speed', 'dexterity']) advisor.completedThisBatch.add(key);
    advisor.refresh();
    assert.equal(advisor.nativePlan.used, 0);
    for (const energy of [105, 110, 115]) {
      fixture.energy = energy;
      advisor.refresh();
      assert.equal(advisor.nativePlan.used, 0);
    }
    fixture.energy = 120;
    advisor.refresh();
    assert.ok(advisor.nativePlan.used > 0);
  });

  test(`${edition}: only confirmed energy-and-stat changes complete training`, () => {
    const { advisor } = loadAdvisor(edition);
    const before = { energy: 100, gym: { energy: 10 }, stats: { strength: 300 } };
    advisor.trackTrainingCompletion(before);
    advisor.pendingTraining.set('strength', { before, at: Date.now() });
    advisor.trackTrainingCompletion({ ...before, energy: 90 });
    assert.equal(advisor.completedThisBatch.size, 0);
    advisor.trackTrainingCompletion({ ...before, energy: 90, stats: { strength: 301 } });
    assert.equal(advisor.completedThisBatch.size, 0);
    assert.equal(advisor.pendingTraining.size, 1);
  });

  for (const missing of ['stats', 'energy']) {
    test(`${edition}: missing ${missing} invalidates autofill and recovers safely`, () => {
      const { fixture, advisor, tiles } = loadAdvisor(edition);
      advisor.refresh();
      const originalPlan = advisor.nativePlan;
      const manualValue = tiles.strength.input.value;
      advisor.manualEdits.set('strength', advisor.pageContext(advisor.nativeData));
      if (missing === 'stats') tiles.speed.value = null;
      else fixture.energy = null;
      fixture.writes.length = 0;
      advisor.refresh();
      assert.equal(advisor.nativePlan, null);
      assert.equal(advisor.nativeData, null);
      assert.equal(advisor.nativePicks, null);
      assert.equal(advisor.autoAttempts.size, 0);
      assert.ok(advisor.manualEdits.has('strength'));
      advisor.refresh(); // Previously this reused the old allocation.
      assert.equal(fixture.writes.length, 0);
      assert.equal(tiles.strength.attributes.has('data-tga-gain'), false);
      tiles.speed.value = 300;
      fixture.energy = 100;
      tiles.speed.input.value = '0';
      advisor.refresh();
      assert.ok(advisor.nativePlan.used > 0);
      assert.notEqual(advisor.nativePlan, originalPlan);
      assert.equal(tiles.strength.input.value, manualValue);
      assert.ok(advisor.manualEdits.has('strength'));
      assert.ok(fixture.writes.some(write => write.key === 'speed'));
    });
  }

  test(`${edition}: normal quantity edits during incomplete readings are corrected on recovery`, () => {
    const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
    advisor.refresh();
    fixture.energy = null;
    advisor.refresh();
    tiles.strength.input.value = '7';
    listeners.get('input')({ target: tiles.strength.input });
    advisor.refresh();
    fixture.energy = 100;
    advisor.refresh();
    const index = advisor.nativePlan.keys.indexOf('strength');
    assert.equal(Number(tiles.strength.input.value), advisor.nativePlan.counts[index]);
    assert.equal(advisor.manualEdits.has('strength'), false);
  });
}

for (const edition of ['web', 'pda']) {
  test(`${edition}: key replacement validates before saving and rejects obsolete responses`, async () => {
    const oldKey = 'abcdefghijklmnop', newKey = 'ponmlkjihgfedcba', badKey = 'abcdefghijkl1234';
    const saved = { 'likidy-gym-advisor-api-key-v1': oldKey };
    const { fixture, advisor } = loadAdvisor(edition, saved, edition === 'pda');
    const requests = [];
    fixture.transport = options => { requests.push(options); return { abort() {} }; };
    const reply = (request, payload) => request.onload({ status: 200, responseText: JSON.stringify(payload) });
    const info = { info: { selections: { user: ['perks'] } } };
    const perks = text => ({ perks: { faction: [text], job: [], property: [], education: [], enhancer: [], book: [], stock: [], merit: [] } });
    const oldRequest = advisor.loadPerks(true);
    reply(requests[0], info); await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests.length, 2);
    const replacement = advisor.loadPerks(true, newKey);
    assert.equal(requests.length, 3);
    assert.equal(saved['likidy-gym-advisor-api-key-v1'], oldKey);
    reply(requests[2], info); await new Promise(resolve => setImmediate(resolve));
    assert.equal(requests.length, 4);
    reply(requests[3], perks('+7% gym gains'));
    assert.equal((await replacement).status, 'loaded');
    assert.equal(saved['likidy-gym-advisor-api-key-v1'], newKey);
    assert.equal(advisor.currentPerks.factors.strength, 1.07);
    reply(requests[1], perks('+15% gym gains'));
    assert.equal((await oldRequest).status, 'obsolete');
    assert.equal(requests.length, 4);
    assert.equal(advisor.currentPerks.factors.strength, 1.07);
    const failed = advisor.loadPerks(true, badKey);
    reply(requests[4], { info: { selections: { user: [] } } });
    assert.equal((await failed).status, 'failed');
    assert.equal(saved['likidy-gym-advisor-api-key-v1'], newKey);
    assert.equal(advisor.storedKey, newKey);
    assert.equal(advisor.currentPerks.factors.strength, 1.07);
    const incomplete = advisor.loadPerks(true, badKey);
    reply(requests[5], info); await new Promise(resolve => setImmediate(resolve));
    reply(requests[6], { perks: { faction: [] } });
    assert.equal((await incomplete).status, 'failed');
    assert.equal(saved['likidy-gym-advisor-api-key-v1'], newKey);
    assert.equal(advisor.currentPerks.factors.strength, 1.07);
  });
}





for (const edition of ['web', 'pda']) test(`${edition}: observer recognizes independent lock changes but ignores Advisor classes`, () => {
  const { advisor } = loadAdvisor(edition);
  let classes = 'strength___x tga-blocked';
  const tile = { nodeType: 1, closest: () => null, matches: selector => selector.startsWith('li['),
    getAttribute: () => classes };
  const record = oldValue => ({ type: 'attributes', attributeName: 'class', oldValue, target: tile });
  assert.equal(advisor.isRelevantGymMutation(record('strength___x')), false);
  classes += ' tt-gym-locked';
  assert.equal(advisor.isRelevantGymMutation(record('strength___x tga-blocked')), true);
  classes = 'strength___x tga-blocked';
  assert.equal(advisor.isRelevantGymMutation(record('strength___x tt-gym-locked tga-blocked')), true);
  classes += ' locked___native';
  assert.equal(advisor.isRelevantGymMutation(record('strength___x tga-blocked')), true);
});










for (const edition of ['web', 'pda']) test(`${edition}: Advisor disabled writes are filtered without hiding native changes`, () => {
  const { advisor, tiles } = loadAdvisor(edition);
  const button = tiles.strength.button;
  advisor.observerRoot = { contains: node => node === button };
  advisor.setAdvisorDisabled(button, true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'disabled', oldValue: null, target: button }), false);
  button.disabled = false;
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'disabled', oldValue: '', target: button }), false);
  const tile = tiles.strength;
  tile.classList.toggle('tga-blocked', true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'class', oldValue: tile.className, target: tile }), false);
});


for (const edition of ['web', 'pda']) test(`${edition}: normal mode ignores success-class changes`, () => {
  const { advisor, tiles } = loadAdvisor(edition);
  const tile = tiles.strength;
  tile.classList.toggle('success__fresh', true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'class', oldValue: tile.className, target: tile }), false);
});



function settingsFixture(advisor, panel) {
  const nodes = new Map();
  const form = {
    set innerHTML(html) {
      nodes.clear();
      for (const match of html.matchAll(/<input\b([^>]*)>/g)) {
        const attrs = match[1];
        const key = attrs.match(/class="([^"]+)"/)?.[1];
        const stat = attrs.match(/data-(stat|percent)="([^"]+)"/);
        const selector = key ? '.' + key : stat ? `[data-${stat[1]}="${stat[2]}"]` : null;
        if (selector) nodes.set(selector, { checked: /\bchecked\b/.test(attrs), value: attrs.match(/value="([^"]*)"/)?.[1] || '', placeholder: '' });
      }
      for (const selector of ['.tga-version', '.tga-war-stacking', '.tga-perks-refresh', '.tga-action-status', '.tga-key-clear', '.tga-save', '.tga-error', '.tga-diag-count', '.tga-diag-clear', '.tga-diag-export', '.tga-diag-copy', '.tga-diag-json', '.tga-key-link', '.tga-key-status'])
        if (!nodes.has(selector)) nodes.set(selector, {});
    },
    querySelector(selector) {
      const node = nodes.get(selector);
      if (!node) throw Error('Missing fixture control ' + selector);
      node.addEventListener ||= function(type, callback) { this[type] = callback; };
      return node;
    }
  };
  const previous = panel.querySelector.bind(panel);
  const details = { open: true, addEventListener(type, callback) { this[type] = callback; } };
  panel.querySelector = selector => selector === '.tga-form' ? form : selector === '.tga-settings' ? details : nodes.has(selector) ? form.querySelector(selector) : previous(selector);
  advisor.buildSettings(panel);
  return { form, details, node: selector => form.querySelector(selector) };
}

function webControlsStore() {
  let metadata = { enabled: false, generation: 1, preferenceRevision: 1, count: 1, chargedBytes: 100, evicted: 0, rejected: 0, nextSequence: 2 };
  let events = [{ sequence: 1, sessionId: '01'.repeat(16), timestamp: 1, type: 'api', data: { durationMs: 99 } }];
  const gates = { enable: null, clear: null, load: null, append: null }, activity = { loads: 0, writes: 0, clears: 0 };
  return { gates, activity, async load() { activity.loads++; if (gates.load) await gates.load.promise; return { metadata: { ...metadata }, events: structuredClone(events) }; },
    async setEnabled(account, enabled) { if (gates.enable) await gates.enable.promise;
      if (metadata.enabled !== enabled) metadata.preferenceRevision++; metadata.enabled = enabled; return { ...metadata }; },
    async clear() { activity.clears++; if (gates.clear) await gates.clear.promise; events = []; metadata.generation++;
      metadata.count = metadata.chargedBytes = metadata.evicted = metadata.rejected = 0; return { ...metadata }; },
    async append(account, batch) { activity.writes++; if (gates.append) await gates.append.promise; for (const event of batch.events) events.push({ ...event, sequence: metadata.nextSequence++, sessionId: batch.sessionId });
      metadata.count = events.length; return { status: 'appended', metadata: { ...metadata } }; }, close() {} };
}
function controlGate() {
  let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function openWebDiagnosticControls(store, Channel) {
  const loaded = loadAdvisor('web'); loaded.context.indexedDB = { open() {} };
  if (Channel) loaded.context.BroadcastChannel = Channel;
  loaded.advisor.diagnosticRuntime.openDiagnosticStore = async () => store;
  loaded.advisor.diagnostics.isEnabled(); await diagnosticTick(); await diagnosticTick();
  loaded.ui = settingsFixture(loaded.advisor, loaded.panel);
  return loaded;
}

test('web persistent Settings enable, restore, disable, export and clear retained history', async () => {
  const store = webControlsStore(), first = await openWebDiagnosticControls(store), { ui, fixture } = first;
  assert.match(ui.node('.tga-diag-count').textContent, /1 recorded event/);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  assert.equal(first.advisor.diagnostics.isEnabled(), true);
  fixture.fireTimers(250); await diagnosticTick();
  const reloaded = await openWebDiagnosticControls(store);
  assert.equal(reloaded.ui.node('.tga-diag-enabled').checked, true);
  reloaded.ui.node('.tga-diag-enabled').checked = false; await reloaded.ui.node('.tga-diag-enabled').change();
  assert.equal(reloaded.advisor.diagnostics.isEnabled(), false);
  await reloaded.ui.node('.tga-diag-export').click();
  const out = JSON.parse(reloaded.ui.node('.tga-diag-json').value);
  assert(out.events.some(event => event.data.durationMs === 99));
  assert(out.events.some(event => event.type === 'environment'));
  await reloaded.ui.node('.tga-diag-clear').click();
  assert.deepEqual((await store.load()).events, []);
  assert.equal(reloaded.ui.node('.tga-diag-export').disabled, true);
});

test('web persistent Settings show pending state and report preference and clear failures', async () => {
  const store = webControlsStore(), { ui } = await openWebDiagnosticControls(store);
  store.gates.enable = controlGate(); ui.node('.tga-diag-enabled').checked = true;
  const enabling = ui.node('.tga-diag-enabled').change(); await diagnosticTick();
  assert.equal(ui.node('.tga-diag-enabled').disabled, true); assert.equal(ui.node('.tga-diag-clear').disabled, true);
  store.gates.enable.reject(Error('failed')); await enabling;
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.match(ui.node('.tga-diag-count').textContent, /operation failed/i);
  const another = webControlsStore(), next = await openWebDiagnosticControls(another);
  another.gates.clear = controlGate(); const clearing = next.ui.node('.tga-diag-clear').click(); await diagnosticTick();
  assert.equal(next.ui.node('.tga-diag-export').disabled, true);
  another.gates.clear.reject(Error('failed')); await clearing;
  assert.match(next.ui.node('.tga-diag-count').textContent, /operation failed/i);
  assert.equal((await another.load()).events.length, 1);
});

test('web discards an export when identity changes during its storage load', async () => {
  const store = webControlsStore(), { ui, fixture, advisor } = await openWebDiagnosticControls(store);
  store.gates.load = controlGate(); const exporting = ui.node('.tga-diag-export').click(); await diagnosticTick();
  fixture.account = 2; advisor.diagnostics.isEnabled(); store.gates.load.resolve(); await exporting;
  assert.equal(ui.node('.tga-diag-copy').hidden, true); assert.equal(ui.node('.tga-diag-json').value, '');
});

test('web in-memory Settings indicate session-only operation', async () => {
  const { advisor, panel } = loadAdvisor('web'), ui = settingsFixture(advisor, panel);
  assert.match(ui.node('.tga-diag-count').textContent, /Session only/);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  assert.equal(advisor.diagnostics.isEnabled(), true);
  await ui.node('.tga-diag-export').click(); assert.equal(JSON.parse(ui.node('.tga-diag-json').value).schemaVersion, 1);
  await ui.node('.tga-diag-clear').click(); assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, 0);
});

function webBroadcastFixture() {
  const channels = [];
  class Channel {
    constructor(name) { this.name = name; this.listeners = new Set(); this.closed = false; channels.push(this); }
    addEventListener(type, callback) { this.listeners.add(callback); }
    removeEventListener(type, callback) { this.listeners.delete(callback); }
    postMessage(data) { for (const other of channels) if (other !== this && !other.closed && other.name === this.name)
      for (const callback of other.listeners) callback({ data }); }
    close() { this.closed = true; }
  }
  return { Channel, channels };
}

test('web lifecycle flushes pending events on hidden and pagehide without polling', async () => {
  const store = webControlsStore(), { fixture, advisor, ui, listeners, windowListeners } = await openWebDiagnosticControls(store);
  advisor.installDiagnosticLifecycle();
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  fixture.visible = false; listeners.get('visibilitychange')(); await diagnosticTick();
  assert.equal(store.activity.writes, 1);
  advisor.diagnostics.record('api', { durationMs: 21 }); windowListeners.get('pagehide')(); await diagnosticTick();
  assert.equal(store.activity.writes, 2);
  ui.node('.tga-diag-enabled').checked = false; await ui.node('.tga-diag-enabled').change();
  const before = { ...store.activity }; fixture.fireTimers(250); await diagnosticTick();
  assert.deepEqual(store.activity, before);
});

test('web channels reconcile remote changes and clean up on account replacement', async () => {
  const store = webControlsStore(), bus = webBroadcastFixture();
  const first = await openWebDiagnosticControls(store, bus.Channel), second = await openWebDiagnosticControls(store, bus.Channel);
  first.advisor.installDiagnosticLifecycle(); second.advisor.installDiagnosticLifecycle();
  first.ui.node('.tga-diag-enabled').checked = true; await first.ui.node('.tga-diag-enabled').change();
  await diagnosticTick(); await diagnosticTick();
  assert.equal(second.ui.node('.tga-diag-enabled').checked, true);
  await first.ui.node('.tga-diag-clear').click(); await diagnosticTick(); await diagnosticTick();
  assert.equal(JSON.parse(second.advisor.diagnostics.exportJSON()).events.some(event => event.data.durationMs === 99), false);
  first.ui.node('.tga-diag-enabled').checked = false; await first.ui.node('.tga-diag-enabled').change();
  await diagnosticTick(); await diagnosticTick(); assert.equal(second.ui.node('.tga-diag-enabled').checked, false);
  const retired = bus.channels[0]; first.fixture.account = 2; first.advisor.diagnostics.isEnabled();
  assert.equal(retired.closed, true); assert.equal(retired.listeners.size, 0);
  await diagnosticTick(); await diagnosticTick(); assert(bus.channels.some(channel => channel.name.endsWith('-2')));
});

test('web clearing retries persistent storage after a failed append', async () => {
  const store = webControlsStore(), { fixture, ui } = await openWebDiagnosticControls(store);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  store.gates.append = controlGate(); fixture.fireTimers(250); await diagnosticTick();
  store.gates.append.reject(Error('offline')); await diagnosticTick();
  await ui.node('.tga-diag-clear').click();
  assert.equal(store.activity.clears, 1); assert.deepEqual((await store.load()).events, []);
});

test('web reports a failed persistent clear retry without claiming deletion', async () => {
  const store = webControlsStore(), { fixture, ui } = await openWebDiagnosticControls(store);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  store.gates.append = controlGate(); fixture.fireTimers(250); await diagnosticTick();
  store.gates.append.reject(Error('offline')); await diagnosticTick();
  store.gates.clear = controlGate(); const clearing = ui.node('.tga-diag-clear').click(); await diagnosticTick();
  store.gates.clear.reject(Error('still offline')); await clearing;
  assert.equal(store.activity.clears, 1); assert.equal((await store.load()).events.length, 1);
  assert.match(ui.node('.tga-diag-count').textContent, /operation failed/i);
  assert.match(ui.node('.tga-diag-count').textContent, /saved history unavailable/i);
});

test('web does not claim saved history was cleared when storage cannot be opened', async () => {
  const { advisor, context, panel } = loadAdvisor('web'); context.indexedDB = { open() {} };
  advisor.diagnosticRuntime.openDiagnosticStore = async () => { throw Error('blocked'); };
  advisor.diagnostics.isEnabled(); await diagnosticTick();
  const ui = settingsFixture(advisor, panel);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  assert.match(ui.node('.tga-diag-count').textContent, /saved history unavailable/i);
  await ui.node('.tga-diag-clear').click();
  assert.match(ui.node('.tga-diag-count').textContent, /operation failed/i);
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.length > 0);
});

test('web remote history clearing invalidates previously displayed export', async () => {
  const store = webControlsStore(), bus = webBroadcastFixture();
  const first = await openWebDiagnosticControls(store, bus.Channel), second = await openWebDiagnosticControls(store, bus.Channel);
  await second.ui.node('.tga-diag-export').click(); assert.equal(second.ui.node('.tga-diag-copy').hidden, false);
  second.ui.details.open = false;
  await first.ui.node('.tga-diag-clear').click(); await diagnosticTick();
  assert.equal(second.ui.node('.tga-diag-copy').hidden, true); assert.equal(second.ui.node('.tga-diag-json').value, '');
});

test('web Settings update when scheduled persistence succeeds or fails', async () => {
  const store = webControlsStore(), { fixture, ui } = await openWebDiagnosticControls(store);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  assert.match(ui.node('.tga-diag-count').textContent, /pending/);
  const reads = store.activity.loads;
  fixture.fireTimers(250); await diagnosticTick();
  assert.equal(store.activity.loads, reads);
  assert.doesNotMatch(ui.node('.tga-diag-count').textContent, /pending/);
  assert.match(ui.node('.tga-diag-count').textContent, /4 recorded events/);
  store.gates.append = controlGate();
  ui.node('.tga-diag-enabled').checked = false; await ui.node('.tga-diag-enabled').change();
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  fixture.fireTimers(250); await diagnosticTick(); store.gates.append.reject(Error('quota')); await diagnosticTick();
  assert.match(ui.node('.tga-diag-count').textContent, /saved history unavailable/i);
});

test('web reconciles on return when channels are unavailable', async () => {
  const store = webControlsStore(), { fixture, advisor, ui, listeners, windowListeners } = await openWebDiagnosticControls(store);
  advisor.installDiagnosticLifecycle();
  await store.setEnabled(1, true); fixture.visible = true; windowListeners.get('pageshow')();
  await diagnosticTick(); await diagnosticTick(); assert.equal(ui.node('.tga-diag-enabled').checked, true);
  await store.clear(1); await store.setEnabled(1, false); listeners.get('visibilitychange')();
  await diagnosticTick(); await diagnosticTick();
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, 0);
});

test('web ignores delayed reconciliation after an account changes', async () => {
  const store = webControlsStore(), { fixture, advisor, windowListeners } = await openWebDiagnosticControls(store);
  advisor.installDiagnosticLifecycle(); store.gates.load = controlGate();
  windowListeners.get('pageshow')(); await diagnosticTick(); fixture.account = 2;
  advisor.diagnostics.isEnabled(); store.gates.load.resolve(); await diagnosticTick(); await diagnosticTick();
  assert.equal(advisor.diagnostics.isEnabled(), false);
  assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, 0);
});

test('web retires a channel even while account initialization is still loading', async () => {
  const store = webControlsStore(), bus = webBroadcastFixture(), loaded = loadAdvisor('web');
  loaded.context.indexedDB = { open() {} }; loaded.context.BroadcastChannel = bus.Channel;
  loaded.advisor.diagnosticRuntime.openDiagnosticStore = async () => store;
  store.gates.load = controlGate(); loaded.advisor.diagnostics.isEnabled(); await diagnosticTick();
  const old = bus.channels[0]; assert.equal(old.listeners.size, 1);
  loaded.fixture.account = 2; loaded.advisor.diagnostics.isEnabled();
  assert.equal(old.closed, true); assert.equal(old.listeners.size, 0);
  store.gates.load.resolve(); await diagnosticTick(); await diagnosticTick();
  assert.equal(loaded.advisor.diagnostics.isEnabled(), false);
});

test('web remains usable when channel creation is blocked', async () => {
  const store = webControlsStore();
  class BlockedChannel { constructor() { throw Error('blocked'); } }
  const loaded = await openWebDiagnosticControls(store, BlockedChannel);
  loaded.advisor.installDiagnosticLifecycle();
  await store.setEnabled(1, true); loaded.windowListeners.get('pageshow')();
  await diagnosticTick(); await diagnosticTick();
  assert.equal(loaded.ui.node('.tga-diag-enabled').checked, true);
});

for (const edition of ['web', 'pda']) {
  test(`${edition}: manual override preserves quantities and normal allocation resumes`, () => {
    const { fixture, advisor, tiles } = loadAdvisor(edition);
    advisor.override = true;
    tiles.strength.input.value = '7'; tiles.defense.input.value = '4';
    const page = advisor.readCurrentPage();
    const plan = { keys: ['strength'], counts: [3] };
    advisor.updateNativeCounts(page, plan, { strength: page.gym });
    fixture.energy = 80;
    advisor.updateNativeCounts(advisor.readCurrentPage(), plan, { strength: page.gym });
    assert.equal(tiles.strength.input.value, '7');
    assert.equal(tiles.defense.input.value, '4');
    assert.equal(fixture.writes.length, 0);
    advisor.override = false;
    advisor.updateNativeCounts(advisor.readCurrentPage(), plan, { strength: page.gym });
    assert.ok(fixture.writes.length > 0);
  });
  test(`${edition}: settings save validates replacement and unrelated save makes no requests`, async () => {
    const oldKey = 'abcdefghijklmnop', newKey = 'ponmlkjihgfedcba';
    const saved = { 'likidy-gym-advisor-api-key-v1': oldKey };
    const { fixture, advisor, panel } = loadAdvisor(edition, saved, edition === 'pda');
    const requests = []; fixture.transport = options => { requests.push(options); return { abort() {} }; };
    let ui = settingsFixture(advisor, panel);
    await ui.node('.tga-save').click(); assert.equal(requests.length, 0);
    ui = settingsFixture(advisor, panel); ui.node('.tga-api-key').value = newKey;
    const saving = ui.node('.tga-save').click();
    assert.equal(requests.length, 1);
    requests[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
    await new Promise(resolve => setImmediate(resolve));
    requests[1].onload({ status: 200, responseText: JSON.stringify({ error: { code: 2 } }) });
    await saving; assert.equal(saved['likidy-gym-advisor-api-key-v1'], oldKey);
    assert.match(ui.node('.tga-action-status').textContent, /previous key retained/);
  });
}

for (const edition of ['web', 'pda']) test(`${edition}: saving a new key acquires data and stores it only after success`, async () => {
  const saved = {}, key = 'abcdefghijklmnop';
  const { fixture, advisor, panel } = loadAdvisor(edition, saved, edition === 'pda');
  const requests = []; fixture.transport = options => { requests.push(options); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-key-link').hidden, false);
  ui.node('.tga-api-key').value = key;
  const saving = ui.node('.tga-save').click();
  requests[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], undefined);
  requests[1].onload({ status: 200, responseText: JSON.stringify({ perks: { faction: [], job: [], property: [], education: [], enhancer: [], book: [], stock: [], merit: [] } }) });
  await saving;
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], key);
  assert.equal(advisor.currentPerks.factors.strength, 1);
  assert.equal(ui.node('.tga-key-link').hidden, true);
  assert.equal(requests.length, 2);
});


for (const edition of ['web', 'pda']) {
  test(`${edition}: input edits reconcile after focus leaves and do not loop`, () => {
    const { fixture, advisor, tiles, listeners, document } = loadAdvisor(edition);
    advisor.refresh();
    const expected = advisor.nativePlan.counts[advisor.nativePlan.keys.indexOf('strength')];
    fixture.writes.length = 0;
    document.activeElement = tiles.strength.input;
    tiles.strength.input.value = '7';
    listeners.get('input')({ target: tiles.strength.input });
    fixture.flushRefresh();
    assert.equal(tiles.strength.input.value, '7');
    document.activeElement = null;
    listeners.get('focusout')({ target: tiles.strength.input });
    fixture.flushRefresh();
    assert.equal(Number(tiles.strength.input.value), expected);
    const writes = fixture.writes.length;
    advisor.refresh(); fixture.flushRefresh();
    assert.equal(fixture.writes.length, writes);
  });
  test(`${edition}: disabling override through Settings immediately restores current allocation`, () => {
    const { advisor, panel, tiles, listeners } = loadAdvisor(edition);
    advisor.refresh();
    const ui = settingsFixture(advisor, panel);
    ui.node('.tga-allow-any').change({ target: { checked: true } });
    tiles.strength.input.value = '9';
    listeners.get('input')({ target: tiles.strength.input });
    advisor.refresh(); assert.equal(tiles.strength.input.value, '9');
    ui.node('.tga-allow-any').change({ target: { checked: false } });
    const expected = advisor.nativePlan.counts[advisor.nativePlan.keys.indexOf('strength')];
    assert.equal(Number(tiles.strength.input.value), expected);
  });
}

for (const edition of ['web', 'pda']) test(`${edition}: quantity correction respects independent locks and war stacking`, () => {
  const { fixture, advisor, tiles } = loadAdvisor(edition);
  const page = advisor.readCurrentPage(), plan = { keys: ['strength'], counts: [3] }, picks = { strength: page.gym };
  tiles.strength.input.value = '8'; tiles.strength.classList.toggle('tt-gym-locked', true);
  advisor.updateNativeCounts(page, plan, picks);
  assert.equal(tiles.strength.input.value, '8'); assert.equal(fixture.writes.length, 0);
  tiles.strength.classList.toggle('tt-gym-locked', false);
  advisor.stacking = true; advisor.updateNativeCounts(page, plan, picks);
  assert.equal(tiles.strength.input.value, '8'); assert.equal(fixture.writes.length, 0);
  advisor.stacking = false; advisor.updateNativeCounts(page, plan, picks);
  assert.equal(tiles.strength.input.value, '3');
});

for (const edition of ['web', 'pda']) test(`${edition}: production diagnostics record allocation and sanitize API failure`, async () => {
  const { advisor, fixture } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': 'abcdefghijklmnop' }, edition === 'pda');
  advisor.refresh();
  assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, 0);
  advisor.diagnostics.enable();
  fixture.energy = 95;
  advisor.refresh();
  for (let i = 0; i < 50; i++) advisor.refresh();
  const before = JSON.parse(advisor.diagnostics.exportJSON());
  assert(before.events.some(e => e.type === 'environment' && e.data.platform === edition));
  assert(before.events.some(e => e.type === 'decision' && e.data.phase === 'normal' && e.data.action.stat));
  assert(before.events.length < 20);
  fixture.transport = options => { options.onload({ status: 403, responseText: 'SECRET' }); return { abort() {} }; };
  await advisor.loadPerks(true);
  const json = advisor.diagnostics.exportJSON(), out = JSON.parse(json);
  assert(out.events.some(e => e.type === 'api' && e.data.status === 'failure'));
  assert(!json.includes('abcdefghijklmnop')); assert(!json.includes('SECRET'));
});



for (const edition of ['web', 'pda']) test(`${edition}: diagnostic Settings lifecycle, export fallback and remount`, async () => {
  const { advisor, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': 'abcdefghijklmnop' });
  let ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.match(ui.node('.tga-diag-count').textContent, /0 (?:events recorded|recorded events)/);
  assert.equal(ui.node('.tga-diag-export').disabled, true);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  let data = JSON.parse(advisor.diagnostics.exportJSON());
  assert(data.events.some(e => e.type === 'environment' && e.data.platform === edition));
  assert(data.events.some(e => e.type === 'settings'));
  assert(data.events.some(e => e.type === 'state' && e.data.energy === 100));
  const count = data.events.length;
  ui.node('.tga-diag-enabled').checked = false; await ui.node('.tga-diag-enabled').change();
  advisor.refresh(); assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, count);
  assert.equal(ui.node('.tga-diag-export').disabled, false);
  await ui.node('.tga-diag-export').click();
  assert.equal(ui.node('.tga-diag-copy').hidden, false);
  const json = ui.node('.tga-diag-json').value;
  assert.equal(JSON.parse(json).schemaVersion, 1); assert(!json.includes('abcdefghijklmnop'));
  assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, count);
  ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.match(ui.node('.tga-diag-count').textContent, /recorded events/);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  for (let i = 0; i < 510; i++) advisor.diagnostics.record('api', { durationMs: i });
  assert.match(ui.node('.tga-diag-count').textContent, /older discarded/);
  ui.node('.tga-diag-enabled').checked = false; await ui.node('.tga-diag-enabled').change();
  await ui.node('.tga-diag-clear').click();
  assert.match(ui.node('.tga-diag-count').textContent, /0 (?:events recorded|recorded events)/);
  assert.equal(ui.node('.tga-diag-export').disabled, true);
  const reloaded = loadAdvisor(edition);
  assert.equal(reloaded.advisor.diagnostics.isEnabled(), false);
  assert.equal(JSON.parse(reloaded.advisor.diagnostics.exportJSON()).events.length, 0);
});

for (const edition of ['web', 'pda']) test(`${edition}: diagnostic export initiates a named local JSON download when supported`, async () => {
  const { advisor, panel, document, context } = loadAdvisor(edition);
  let filename, content;
  context.Blob = class { constructor(parts) { content = parts.join(''); } };
  context.URL = class extends URL { static createObjectURL() { return 'blob:local'; } static revokeObjectURL() {} };
  const create = document.createElement;
  document.createElement = name => name === 'a' ? { download: '', click() { filename = this.download; } } : create(name);
  const ui = settingsFixture(advisor, panel);
  ui.node('.tga-diag-enabled').checked = true; await ui.node('.tga-diag-enabled').change();
  await ui.node('.tga-diag-export').click();
  assert.match(filename, new RegExp(`^gym-advisor-${edition}-.*\\.json$`));
  assert.equal(JSON.parse(content).schemaVersion, 1);
  assert.equal(ui.node('.tga-diag-json').value, content);
});

for (const edition of ['web', 'pda']) test(`${edition}: blocked manual Train attempts record distinct reasons without unrelated controls`, () => {
  const { advisor, listeners, tiles } = loadAdvisor(edition); advisor.diagnostics.enable();
  const tile = tiles.strength, control = { tagName: 'BUTTON', textContent: 'Train', disabled: false, closest: () => tile };
  const event = type => ({ type, isTrusted: true, target: { closest: () => control }, preventDefault() {}, stopImmediatePropagation() {} });
  advisor.stacking = true;
  if (edition === 'pda') listeners.get('touchstart')(event('touchstart'));
  listeners.get('click')(event('click'));
  advisor.stacking = false; advisor.restricted.add('strength');
  listeners.get('click')(event('click'));
  control.textContent = 'Other'; listeners.get('click')(event('click'));
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(e => e.type === 'training');
  assert.deepEqual(events.map(e => e.data.reason), ['war-stacking', 'advisor-restriction']);
});

for (const edition of ['web', 'pda']) test(`${edition}: normal allocation records correlated calculation inputs`, () => {
  const { advisor } = loadAdvisor(edition); advisor.diagnostics.enable(); advisor.refresh();
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events;
  const input = events.find(e => e.type === 'normal_input'), decision = events.find(e => e.type === 'decision' && e.data.phase === 'normal');
  assert(input && decision); assert.equal(input.correlationId, decision.correlationId);
  assert(Number.isFinite(input.data.stats.strength)); assert.equal(input.data.energy, 100);
  assert(Number.isFinite(input.data.happiness)); assert(Number.isFinite(input.data.targets.strength));
  assert(Number.isFinite(input.data.perks.strength)); assert(input.data.gyms.strength.id > 0);
});




for (const edition of ['web', 'pda']) test(`${edition}: credential storage failures preserve the committed key and perks`, async () => {
  const old = 'abcdefghijklmnop', next = 'ponmlkjihgfedcba', storageKey = 'likidy-gym-advisor-api-key-v1';
  const saved = { [storageKey]: old }, { advisor, fixture, panel, context } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const info = { info: { selections: { user: ['perks'] } } };
  const perks = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const first = advisor.loadPerks(true); calls[0].onload({ status: 200, responseText: JSON.stringify(info) });
  await new Promise(resolve => setImmediate(resolve)); calls[1].onload({ status: 200, responseText: JSON.stringify(perks) }); await first;
  const previous = advisor.currentPerks, ui = settingsFixture(advisor, panel);
  context.localStorage.setItem = (key, value) => { if (key === storageKey) throw Error('denied'); saved[key] = value; };
  ui.node('.tga-api-key').value = next; const loading = ui.node('.tga-perks-refresh').click();
  calls[2].onload({ status: 200, responseText: JSON.stringify(info) }); await new Promise(resolve => setImmediate(resolve));
  calls[3].onload({ status: 200, responseText: JSON.stringify(perks) }); await loading;
  assert.equal(saved[storageKey], old); assert.equal(advisor.activeKey(), old); assert.equal(advisor.currentPerks, previous);
  assert.match(ui.node('.tga-action-status').textContent, /Could not save/);
  context.localStorage.removeItem = () => { throw Error('denied'); };
  await ui.node('.tga-key-clear').click();
  assert.equal(saved[storageKey], old); assert.equal(advisor.currentPerks, previous);
  assert.match(ui.node('.tga-action-status').textContent, /Could not clear/);
});

for (const edition of ['web', 'pda']) test(`${edition}: manual refresh deduplicates transport and clear supersedes pending feedback`, async () => {
  const key = 'abcdefghijklmnop', saved = { 'likidy-gym-advisor-api-key-v1': key };
  const { advisor, fixture, panel } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel);
  const a = ui.node('.tga-perks-refresh').click(), b = ui.node('.tga-perks-refresh').click();
  assert.equal(calls.length, 1);
  await ui.node('.tga-key-clear').click();
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await Promise.all([a, b]);
  assert.equal(advisor.activeKey(), ''); assert.equal(advisor.currentPerks, null);
  assert.match(ui.node('.tga-action-status').textContent, /cleared/i); assert.equal(calls.length, 1);
  await ui.node('.tga-save').click(); assert.equal(ui.details.open, true);
  assert.match(ui.node('.tga-action-status').textContent, /Settings saved/);
});

for (const edition of ['web', 'pda']) test(`${edition}: unreadable dedicated storage blocks fallback until a successful retry`, async () => {
  const keyName = 'likidy-gym-advisor-api-key-v1', dedicated = 'abcdefghijklmnop', fallback = 'ponmlkjihgfedcba';
  let blocked = true;
  const saved = new Proxy({ [keyName]: dedicated }, { get(target, name) { if (name === keyName && blocked) throw Error('denied'); return target[name]; } });
  const { advisor, fixture, panel } = loadAdvisor(edition, saved, edition === 'pda', fallback);
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel);
  assert.equal(advisor.activeKey(), '');
  await ui.node('.tga-perks-refresh').click(); assert.equal(calls.length, 0);
  assert.match(ui.node('.tga-action-status').textContent, /Could not read/);
  blocked = false;
  const retry = ui.node('.tga-perks-refresh').click();
  assert.equal(advisor.activeKey(), dedicated); assert.equal(calls[0].headers.Authorization, `ApiKey ${dedicated}`);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await retry; assert.match(ui.node('.tga-action-status').textContent, /Perks loaded/);
});

for (const edition of ['web', 'pda']) test(`${edition}: clearing while Save validates prevents stale replacement and feedback`, async () => {
  const old = 'abcdefghijklmnop', next = 'ponmlkjihgfedcba', storageKey = 'likidy-gym-advisor-api-key-v1';
  const saved = { [storageKey]: old }, { advisor, fixture, panel } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel); ui.node('.tga-api-key').value = next;
  const saving = ui.node('.tga-save').click(); assert.equal(calls.length, 1);
  await ui.node('.tga-key-clear').click();
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await saving; assert.equal(saved[storageKey], undefined); assert.equal(advisor.activeKey(), '');
  assert.match(ui.node('.tga-action-status').textContent, /cleared/i); assert.equal(calls.length, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: Save during replacement preserves the validated key and current feedback`, async () => {
  const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', storageKey = 'likidy-gym-advisor-api-key-v1';
  const saved = { [storageKey]: old }, { advisor, fixture, panel } = loadAdvisor(edition, saved);
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel); ui.node('.tga-api-key').value = replacement;
  const loading = ui.node('.tga-perks-refresh').click(), saving = ui.node('.tga-save').click();
  assert.equal(calls.length, 1); assert.match(ui.node('.tga-action-status').textContent, /Validating/);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await Promise.all([loading, saving]);
  assert.equal(saved[storageKey], replacement); assert.equal(advisor.activeKey(), replacement);
  assert.equal(ui.details.open, true); assert.match(ui.node('.tga-action-status').textContent, /Settings saved/);
  assert.match(ui.node('.tga-api-key').placeholder, /Key saved/);
});

for (const edition of ['web', 'pda']) test(`${edition}: a dedicated key matching the injected key shares the pending acquisition`, async () => {
  const general = 'ponmlkjihgfedcba', storageKey = 'likidy-gym-advisor-api-key-v1', saved = {};
  const { advisor, fixture, panel } = loadAdvisor(edition, saved, false, general);
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel), automatic = advisor.loadPerks();
  ui.node('.tga-api-key').value = general; const replacement = ui.node('.tga-perks-refresh').click();
  assert.equal(calls.length, 1);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await Promise.all([automatic, replacement]); assert.equal(saved[storageKey], general);
  assert.match(ui.node('.tga-action-status').textContent, /Key saved/);
});

for (const edition of ['web', 'pda']) test(`${edition}: timed out manual refresh reports the timeout and retries`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key });
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel), first = ui.node('.tga-perks-refresh').click();
  fixture.fireTimers(12000); await first;
  assert.match(ui.node('.tga-action-status').textContent, /timed out/);
  const retry = ui.node('.tga-perks-refresh').click(); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[2].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await retry; assert.match(ui.node('.tga-action-status').textContent, /Perks loaded/);
});

test('PDA bridge timeout permits retry and ignores a late response', async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture, panel, context } = loadAdvisor('pda', { 'likidy-gym-advisor-api-key-v1': key });
  const pending = []; context.PDA_httpGet = () => new Promise(resolve => pending.push(resolve));
  const ui = settingsFixture(advisor, panel), first = ui.node('.tga-perks-refresh').click();
  assert.equal(pending.length, 1); fixture.fireTimers(12000); await first;
  assert.match(ui.node('.tga-action-status').textContent, /timed out/);
  const retry = ui.node('.tga-perks-refresh').click(); assert.equal(pending.length, 2);
  pending[1]({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(pending.length, 3);
  pending[2]({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await retry; pending[0]({ status: 200, responseText: JSON.stringify({ error: { code: 2 } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(ui.node('.tga-action-status').textContent, /Perks loaded/); assert.equal(advisor.currentPerks.factors.strength, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: saving ratios does not cancel an in-flight automatic perk acquisition`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const pending = advisor.loadPerks(), ui = settingsFixture(advisor, panel);
  await ui.node('.tga-save').click(); assert.equal(calls.length, 1);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  assert.equal((await pending).status, 'loaded'); assert.equal(advisor.currentPerks.factors.strength, 1);
  assert.equal(ui.details.open, true); assert.match(ui.node('.tga-action-status').textContent, /Settings saved/);
});

for (const edition of ['web', 'pda']) test(`${edition}: invalid Save replaces pending fallback feedback`, async () => {
  const dedicated = 'abcdefghijklmnop', fallback = 'ponmlkjihgfedcba';
  const { advisor, fixture, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': dedicated }, edition === 'pda', fallback);
  // The Web edition has no injected key; exercise a pending manual refresh there.
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel);
  const pending = edition === 'pda' ? ui.node('.tga-key-clear').click() : ui.node('.tga-perks-refresh').click();
  assert.match(ui.node('.tga-action-status').textContent, /Loading/);
  ui.node('.tga-api-key').value = 'bad'; await ui.node('.tga-save').click();
  assert.match(ui.node('.tga-action-status').textContent, /not saved/);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await pending; assert.match(ui.node('.tga-action-status').textContent, /not saved/);
});

for (const edition of ['web', 'pda']) test(`${edition}: key commit is explicit when saving ratios fails`, async () => {
  const old = 'abcdefghijklmnop', next = 'ponmlkjihgfedcba', storageKey = 'likidy-gym-advisor-api-key-v1';
  const saved = { [storageKey]: old }, { advisor, fixture, panel, context } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  context.localStorage.setItem = (key, value) => { if (key === 'likidy-gym-targets-v1') throw Error('denied'); saved[key] = value; };
  const ui = settingsFixture(advisor, panel); ui.node('.tga-api-key').value = next;
  const saving = ui.node('.tga-save').click();
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await saving; assert.equal(saved[storageKey], next); assert.equal(advisor.activeKey(), next);
  assert.match(ui.node('.tga-action-status').textContent, /Key saved.*Could not save training ratios/);
  assert.equal(ui.node('.tga-api-key').value, ''); assert.equal(ui.details.open, true);
});


for (const edition of ['web', 'pda']) test(`${edition}: temporary refresh failure retains only time-limited evidence`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture, context } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  let time = 10000000; context.Date = class extends Date { static now() { return time; } };
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const info = { info: { selections: { user: ['perks'] } } }, perks = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const initial = advisor.loadPerks(true); calls[0].onload({ status: 200, responseText: JSON.stringify(info) });
  await new Promise(resolve => setImmediate(resolve)); calls[1].onload({ status: 200, responseText: JSON.stringify(perks) }); await initial;
  const fail = advisor.loadPerks(true); calls[2].onload({ status: 200, responseText: JSON.stringify({ error: { code: 5 } }) });
  assert.equal((await fail).status, 'failed');
  assert.equal((await advisor.loadPerks()).status, 'skipped'); assert.equal(calls.length, 3);
  time += 15 * 60 * 1000;
  const retry = advisor.loadPerks(); assert.equal(calls.length, 4);
  calls[3].onload({ status: 200, responseText: JSON.stringify(perks) }); assert.equal((await retry).status, 'loaded');
});

for (const edition of ['web', 'pda']) test(`${edition}: validation distinguishes invalid, temporary and incomplete evidence without leaking keys`, async () => {
  const key = 'abcdefghijklmnop', next = 'ponmlkjihgfedcba';
  const { advisor, fixture, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel); advisor.diagnostics.enable();
  const request = async (payload, i) => { const p = advisor.loadPerks(true, next);
    calls[i].onload({ status: 200, responseText: JSON.stringify(payload) }); return p; };
  assert.equal((await request({ error: { code: 2 } }, 0)).reason, 'invalid');
  assert.match(ui.node('.tga-key-status').textContent, /invalid/); assert.equal(ui.node('.tga-key-link').hidden, true);
  assert.equal((await request({ error: { code: 5 } }, 1)).reason, 'temporary');
  assert.match(ui.node('.tga-key-status').textContent, /temporarily/); assert.equal(ui.node('.tga-key-link').hidden, true);
  assert.equal((await request({ info: {} }, 2)).reason, 'unverified');
  assert.match(ui.node('.tga-key-status').textContent, /could not be verified/); assert.equal(ui.node('.tga-key-link').hidden, true);
  const json = advisor.diagnostics.exportJSON(); assert(!json.includes(key)); assert(!json.includes(next));
  assert(JSON.parse(json).events.some(e => e.type === 'onboarding' && e.data.status === 'invalid'));
});


test('PDA dedicated key takes precedence and clearing it acquires the general key', async () => {
  const dedicated = 'abcdefghijklmnop', general = 'ponmlkjihgfedcba';
  const saved = { 'likidy-gym-advisor-api-key-v1': dedicated };
  const { advisor, fixture, panel } = loadAdvisor('pda', saved, true, general);
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel); assert.equal(advisor.activeKey(), dedicated); ui.node('.tga-key-clear').click();
  assert.equal(advisor.activeKey(), general);
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], undefined);
  assert.equal(calls[0].headers.Authorization, `ApiKey ${general}`);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve));
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(advisor.currentPerks.factors.strength, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: concurrent key and perk acquisition share only the matching in-flight request`, async () => {
  const { advisor, fixture } = loadAdvisor(edition, {}, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const key = 'abcdefghijklmnop';
  const first = advisor.sharedAcquisition('https://api.torn.com/v2/user/perks?comment=LikidyGym', key);
  const second = advisor.sharedAcquisition('https://api.torn.com/v2/user/perks?timestamp=123', key, new AbortController().signal);
  assert.equal(calls.length, 1);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ perks: {} }) });
  assert.deepEqual(await first, await second);
  const next = advisor.sharedAcquisition('https://api.torn.com/v2/user/perks?timestamp=124', key);
  assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: {} }) }); await next;
});




for (const edition of ['web', 'pda']) test(`${edition}: stalled shared acquisition expires, isolates cancellation, and allows explicit retry`, async () => {
  const { advisor, fixture } = loadAdvisor(edition, {}, edition === 'pda'); const calls = [];
  fixture.transport = o => { calls.push(o); return { abort() {} }; }; advisor.diagnostics.enable();
  const key = 'abcdefghijklmnop', url = 'https://api.torn.com/v2/user/perks?timestamp=1';
  const a = new AbortController(), b = new AbortController();
  const first = advisor.sharedAcquisition(url, key, a.signal), second = advisor.sharedAcquisition(url, key, b.signal);
  assert.equal(calls.length, 1); a.abort(); await assert.rejects(first, /cancelled/);
  fixture.fireTimers(12000); await assert.rejects(second, /timed out/);
  const retry = advisor.sharedAcquisition(url, key, b.signal); assert.equal(calls.length, 2);
  calls[0].onload({ status: 200, responseText: '{"perks":{"old":true}}' });
  await new Promise(resolve => setImmediate(resolve));
  const alsoRetry = advisor.sharedAcquisition(url, key); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: '{"perks":{"new":true}}' });
  assert.equal((await retry).perks.new, true); assert.equal((await alsoRetry).perks.new, true);
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events;
  assert(events.some(e => e.type === 'api' && e.data.error === 'timeout'));
  assert(!advisor.diagnostics.exportJSON().includes(key));
});

for (const edition of ['web', 'pda']) test(`${edition}: fetch fallback has the same 12-second deadline`, async () => {
  const { advisor, fixture, context } = loadAdvisor(edition);
  delete context.GM_xmlhttpRequest; context.fetch = () => new Promise(() => {}); advisor.diagnostics.enable();
  const request = advisor.requestGymApi('https://api.torn.com/v2/user/perks', 'abcdefghijklmnop');
  fixture.fireTimers(12000); await assert.rejects(request, /timed out/);
  assert(JSON.parse(advisor.diagnostics.exportJSON()).events.some(e => e.type === 'api' && e.data.error === 'timeout'));
});

for (const edition of ['web', 'pda']) test(`${edition}: cancelling one shared consumer leaves another able to finish`, async () => {
  const { advisor, fixture } = loadAdvisor(edition, {}, edition === 'pda'); const calls = [];
  fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const a = new AbortController(), b = new AbortController();
  const url = 'https://api.torn.com/v2/key/info', key = 'abcdefghijklmnop';
  const cancelled = advisor.sharedAcquisition(url, key, a.signal), survivor = advisor.sharedAcquisition(url, key, b.signal);
  a.abort(); await assert.rejects(cancelled, /cancelled/); assert.equal(calls.length, 1);
  calls[0].onload({ status: 200, responseText: '{"info":{"selections":{"user":["perks"]}}}' });
  assert.equal((await survivor).info.selections.user[0], 'perks');
});

for (const edition of ['web', 'pda']) test(`${edition}: late timed-out responses cannot replace successful retry evidence`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const first = advisor.loadPerks(true); fixture.fireTimers(12000); assert.equal((await first).status, 'failed');
  const retry = advisor.loadPerks(true); assert.equal(calls.length, 2);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: [] } } }) });
  calls[1].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.length, 3);
  calls[2].onload({ status: 200, responseText: JSON.stringify({ perks: { faction: ['+7% gym gains'], job: [], property: [], education: [], enhancer: [], book: [], stock: [], merit: [] } }) });
  assert.equal((await retry).status, 'loaded');
  await new Promise(resolve => setImmediate(resolve)); assert.equal(advisor.currentPerks.factors.strength, 1.07);
});

for (const edition of ['web', 'pda']) test(`${edition}: legacy Nice preference does not change ordinary operation`, () => {
  const saved = { 'likidy-gym-nice-mode-v1': 'true' };
  const { advisor } = loadAdvisor(edition, saved);
  advisor.refresh();
  assert.ok(advisor.nativePlan);
  assert.equal(saved['likidy-gym-nice-mode-v1'], 'true');
  const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8');
  assert.doesNotMatch(source, /likidy-gym-nice-mode-v1|tga-nice-enabled|Nice merit mode/);
});
for (const edition of ['web', 'pda']) for (const code of [2, 16]) test(`${edition}: revoked active permission ${code} preserves estimates and permits retry`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const info = { info: { selections: { user: ['perks'] } } }, perks = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const initial = advisor.loadPerks(true); calls[0].onload({ status: 200, responseText: JSON.stringify(info) });
  await new Promise(resolve => setImmediate(resolve)); calls[1].onload({ status: 200, responseText: JSON.stringify(perks) }); await initial;
  const previous = advisor.currentPerks;
  const failure = advisor.loadPerks(true); calls[2].onload({ status: 200, responseText: JSON.stringify({ error: { code } }) });
  assert.equal((await failure).status, 'failed'); assert.equal(advisor.currentPerks, previous);
  const retry = advisor.loadPerks(); assert.equal(calls.length, 4);
  calls[3].onload({ status: 200, responseText: JSON.stringify(info) }); await new Promise(resolve => setImmediate(resolve));
  calls[4].onload({ status: 200, responseText: JSON.stringify(perks) }); assert.equal((await retry).status, 'loaded');
});
for (const edition of ['web', 'pda']) test(`${edition}: settings report verified ordinary permission evidence`, () => {
  const key = 'abcdefghijklmnop';
  const { advisor, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key });
  const ui = settingsFixture(advisor, panel);
  advisor.recordPermissions(key, { info: {} });
  assert.match(ui.node('.tga-key-status').textContent, /not yet verified/);
  advisor.recordPermissions(key, { info: { selections: { user: [] } } });
  assert.match(ui.node('.tga-key-status').textContent, /lacks required permissions/);
  advisor.recordPermissions(key, { info: { selections: { user: ['perks'] } } });
  assert.match(ui.node('.tga-key-status').textContent, /compatible/);
});
