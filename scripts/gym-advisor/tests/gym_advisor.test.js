const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Small UI fixtures: run the real reader, renderer and autofill without a DOM dependency.
function loadAdvisor(edition, saved = {}, pdaBridge = false, pdaKey = null) {
  const fixture = { focused: true, visible: true, panelWrites: 0, energy: 100, happyText: 'Happy: 5,025 / 5,025', valueText: null, bars: [], writes: [], gymButtons: [] };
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
    if (selector === '.tga-nice-status') return nodes.get('.tga-nice')?.children.find(child => child.className?.includes('tga-nice-status')) ?? null;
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
      return `Welcome to George's!\nYou have ${fixture.energy ?? '?'} / 150 energy available`;
    },
    querySelectorAll: () => fixture.gymButtons
  };
  const document = {
    get hidden() { return !fixture.visible; }, get visibilityState() { return fixture.visible ? 'visible' : 'hidden'; },
    hasFocus: () => fixture.focused, activeElement: null,
    createElement: tag => ({ tagName: tag.toUpperCase(), _text: '', children: [], open: false, style: {},
      get textContent() { return [this._text, ...this.children.map(child => child.textContent)].join(' '); },
      set textContent(value) { this._text = value; }, attributes: {},
      appendChild(child) { this.children.push(child); }, setAttribute(name, value) { this.attributes[name] = value; },
      getAttribute(name) { return this.attributes[name] ?? null; }, addEventListener() {} }),
    body: { get innerText() { return `${gym.innerText}\n${fixture.happyText}`; } },
    getElementById: () => panel,
    querySelector(selector) {
      if (selector === '#gymroot') return gym;
      if (selector === '#sidebarroot [class*="happy___"] [class*="barValue___"]') {
        return fixture.valueText === null ? null : { textContent: fixture.valueText };
      }
      return Object.entries(tiles).find(([key]) => selector.includes(`${key}___`))?.[1] ?? null;
    },
    querySelectorAll: selector => selector.startsWith('#barHappy') ? fixture.bars : [],
    addEventListener: (type, handler) => listeners.set(type, handler)
  };
  const source = readFileSync(join(__dirname, '..', edition, `gym_advisor_${edition}.js`), 'utf8');
  // Expose closure state only in this VM; stop before mounting styles, observers or timers.
  const hooks = `globalThis.advisor = {
    diagnostics, requestGymApi, sharedAcquisition, activeKey, readCurrentPage, refresh, trackTrainingCompletion, updateNativeCounts, pageContext, loadPerks, buildSettings, installedVersion, recordNicePermissions,
    get niceEnabled() { return niceEnabled; }, get override() { return allowAnyTraining; },
    get storedKey() { return apiKey; }, get currentPerks() { return perks; },
    renderMembershipAlerts, renderWarStackingNotice,
    completedThisBatch, pendingTraining, manualEdits, autoAttempts, restricted,
    get stacking() { return warStacking; },
    set stacking(value) { warStacking = value; previousSignature = ''; },
    set override(value) { allowAnyTraining = value; previousSignature = ''; },
    get nativeData() { return lastNativeData; },
    get nativePlan() { return lastNativePlan; },
    get nativePicks() { return lastNativePicks; }
    ,set niceState(value) { niceSession = value.session; niceAuthorization = value.authorization; }
    ,set niceIntegration(value) { niceEnabled = value.enabled; niceSession = value.session; niceController = value.controller; niceResult = value.result; niceRequestedSnapshot = value.snapshot; niceAuthorization = value.authorization === undefined ? { snapshot: value.snapshot, result: value.result } : value.authorization; }
    ,updateNice: typeof updateNice === 'function' ? updateNice : undefined
    ,get niceResult() { return niceResult; }
    ,setNiceEnabled: typeof setNiceEnabled === 'function' ? setNiceEnabled : undefined
    ,get niceActive() { return niceSession?.enabled; }
    ,get niceAuthorization() { return niceAuthorization; }, enableNiceAcquisition
    ,isRelevantGymMutation, handleGymMutations, setAdvisorDisabled
    ,set observerRoot(value) { observedGymRoot = value; }
  }; return;`;
  const context = { performance, GM_info: { script: { version: 'test-version' } }, document, window: { addEventListener(type, handler) { windowListeners.set(type, handler); } }, location: { pathname: '/gym.php', href: 'https://www.torn.com/gym.php' }, AbortController, module: { exports: {} },
    localStorage: { getItem: key => saved[key] ?? null, setItem: (key, value) => { saved[key] = value; }, removeItem: key => { delete saved[key]; } },
    GM_xmlhttpRequest: options => fixture.transport(options), HTMLInputElement: Input,
    Event: class { constructor(type) { this.type = type; } },
    setTimeout: (callback, delay = 0) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id) };
  if (pdaBridge) context.PDA_httpGet = (url, headers) => new Promise(resolve => fixture.transport({ url, headers, onload: resolve }));
  vm.runInNewContext(source.replace("###PDA-APIKEY###", pdaKey || "###PDA-APIKEY###").replace("  const style = document.createElement('style');", hooks), context);
  return { fixture, advisor: context.advisor, panel, makePanel, tiles, document, listeners, windowListeners, context };
}

test('web capture handler enforces current Nice recommendation', () => {
  const { advisor, listeners, tiles } = loadAdvisor('web');
  const snapshot = { activeGym: 2, energy: 10 };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2 }, count: 2, cost: 10 } } };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot, recordTraining: () => false, trainingStarted: () => true };
  advisor.niceState = { session, authorization: { snapshot, result } };
  const tile = tiles.strength;
  tile.input.value = '1';
  const control = { tagName: 'BUTTON', textContent: 'Train', disabled: false, closest: () => tile };
  let blocked = false;
  const event = { isTrusted: true, target: { closest: () => control }, preventDefault: () => { blocked = true; },
    stopImmediatePropagation: () => {} };
  advisor.refresh();
  assert.equal(tiles.speed.button.disabled, true);
  listeners.get('click')(event);
  assert.equal(blocked, true);
  tile.input.value = '2';
  session.observe = () => ({ ...snapshot }); blocked = false;
  listeners.get('click')(event);
  assert.equal(blocked, true);
  session.observe = () => snapshot;
  tile.classList.toggle('tt-gym-locked', true); blocked = false;
  listeners.get('click')(event);
  assert.equal(blocked, true);
  tile.classList.toggle('tt-gym-locked', false);
  advisor.stacking = true; blocked = false;
  listeners.get('click')(event);
  assert.equal(blocked, true);
  advisor.stacking = false;
  tile.input.value = '2'; blocked = false;
  listeners.get('click')(event);
  assert.equal(blocked, false);
  blocked = false;
  listeners.get('click')(event);
  assert.equal(blocked, true);
});


test('web Nice panel uses current recommendation and restores normal presentation', () => {
  const { advisor, panel, tiles } = loadAdvisor('web');
  const snapshot = { activeGym: 2, energy: 100, stats: {
    strength: { value: '6969' }, defense: { value: '420' }, speed: { value: '69' }, dexterity: { value: '420' }
  } };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  tiles.strength.input.value = '2';
  advisor.updateNice(panel, advisor.readCurrentPage());
  const view = panel.querySelector('.tga-nice');
  assert.match(view.children[0].textContent, /5 \/ 5 matches.*69 occurrences.*3.*420 occurrences.*2/);
  assert.match(view.children[1].textContent, /Strength: 2 trains, 10 E/);
  assert.equal(view.children[2].textContent, 'Ready to train');
  tiles.strength.input.value = '1';
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(view.children[2].textContent, 'Set train count to 2');
  advisor.niceIntegration = { enabled: false };
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(view.hidden, true);
  assert.equal(panel.querySelector('.tga-grid').hidden, false);
});


test('web Nice panel discards results from an obsolete snapshot', async () => {
  const { advisor, panel } = loadAdvisor('web');
  const stats = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map(key => [key, { value: '1' }]));
  let snapshot = { stats, activeGym: 2, energy: 100 };
  const pending = [];
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const controller = { calculate: () => new Promise(resolve => pending.push(resolve)) };
  advisor.niceIntegration = { enabled: true, session, controller };
  advisor.updateNice(panel, advisor.readCurrentPage());
  snapshot = { ...snapshot, energy: 90 };
  advisor.updateNice(panel, advisor.readCurrentPage());
  pending[1]({ status: 'qualified' });
  await Promise.resolve();
  pending[0]({ status: 'unresolved' });
  await Promise.resolve();
  assert.equal(advisor.niceResult.status, 'qualified');
});



test('pda Nice enable suspends safely without a readable view and exit restores normal state', () => {
  const saved = {};
  const { advisor, panel, tiles } = loadAdvisor('pda', saved);
  advisor.completedThisBatch.add('speed');
  advisor.refresh();
  advisor.setNiceEnabled(true);
  assert.equal(saved['likidy-gym-nice-mode-v1'], 'true');
  assert.equal(advisor.niceActive, true);
  assert.equal(tiles.strength.button.disabled, true);
  assert.equal(panel.querySelector('.tga-nice').children[1].textContent, 'Waiting for gym data');
  advisor.setNiceEnabled(false);
  assert.equal(saved['likidy-gym-nice-mode-v1'], 'false');
  assert.equal(advisor.niceActive, false);
  assert.equal(tiles.strength.button.disabled, false);
  assert.equal(advisor.completedThisBatch.has('speed'), true);
});

test('pda Nice touch validates without consuming; click consumes the current authorization', () => {
  const { advisor, listeners, tiles } = loadAdvisor('pda');
  const snapshot = { activeGym: 2, energy: 10 };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2 }, count: 2, cost: 10 } } };
  let starts = 0;
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot, recordTraining: () => false, trainingStarted: () => { starts++; return true; } };
  advisor.niceState = { session, authorization: { snapshot, result } };
  advisor.refresh();
  const tile = tiles.strength;
  tile.input.value = '2';
  const control = { textContent: 'Train', disabled: false, closest: () => tile };
  let blocked = false;
  const event = type => ({ type, isTrusted: true, target: { closest: () => control },
    preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} });
  listeners.get('touchstart')(event('touchstart'));
  assert.equal(blocked, false);
  assert.equal(starts, 0);
  listeners.get('click')(event('click'));
  assert.equal(blocked, false);
  assert.equal(starts, 1);
  listeners.get('click')(event('click'));
  assert.equal(blocked, true);
  advisor.niceState = { session, authorization: { snapshot, result } };
  tile.input.value = '1'; blocked = false;
  listeners.get('touchstart')(event('touchstart'));
  assert.equal(blocked, true);
  tile.input.value = '2'; blocked = false;
  session.observe = () => ({ ...snapshot });
  listeners.get('click')(event('click'));
  assert.equal(blocked, true);
});



test('pda discards delayed planning after the native snapshot changes', async () => {
  const { advisor, panel } = loadAdvisor('pda');
  const stats = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map(key => [key, { value: '1' }]));
  let snapshot = { stats, activeGym: 2, energy: 100 };
  const pending = [];
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const controller = { calculate: () => new Promise(resolve => pending.push(resolve)) };
  advisor.niceIntegration = { enabled: true, session, controller };
  advisor.updateNice(panel, advisor.readCurrentPage());
  snapshot = { ...snapshot, energy: 90 };
  advisor.updateNice(panel, advisor.readCurrentPage());
  pending[1]({ status: 'qualified' });
  await new Promise(resolve => setImmediate(resolve));
  pending[0]({ status: 'unresolved' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(advisor.niceResult.status, 'qualified');
});

test('pda qualification suspends recommendations and keeps controls protected', () => {
  const { advisor, panel, tiles } = loadAdvisor('pda');
  const snapshot = { activeGym: 2, energy: 100, stats: Object.fromEntries(
    ['strength', 'defense', 'speed', 'dexterity'].map(key => [key, { value: '6969420' }])) };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot, recordTraining: () => false };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result: { status: 'qualified' }, snapshot };
  advisor.refresh();
  assert.equal(panel.querySelector('.tga-nice').children[1].textContent, 'Requirements detected; check your merit');
  assert.equal(tiles.strength.button.disabled, true);
});

test('pda Nice panel uses fresh affordability and preserves its rendered view', () => {
  const { advisor, panel, tiles } = loadAdvisor('pda');
  const snapshot = { activeGym: 2, energy: 5, stats: Object.fromEntries(
    ['strength', 'defense', 'speed', 'dexterity'].map(key => [key, { value: '69' }])) };
  const result = { status: 'insufficient-energy', recommendation: { stat: 'strength', affordable: false,
    action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  advisor.niceIntegration = { enabled: true, session: { enabled: true, evidenceFresh: () => true, observe: () => snapshot },
    controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const view = panel.querySelector('.tga-nice');
  assert.equal(view.children[2].textContent, 'Need 5 more energy');
  const status = view.children[2];
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(view.children[2], status);
  advisor.niceIntegration = { enabled: false };
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(view.hidden, true);
  assert.equal(panel.querySelector('.tga-grid').hidden, false);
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
    assert.ok(advisor.completedThisBatch.has('strength'));
    assert.equal(advisor.pendingTraining.size, 0);
    advisor.trackTrainingCompletion({ ...before, energy: 90, stats: { strength: 301 } });
    assert.ok(advisor.completedThisBatch.has('strength'));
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


for (const edition of ['web', 'pda']) test(`${edition}: Nice intent survives normal pending completion until delayed success`, async () => {
  const { advisor } = loadAdvisor(edition);
  const api = require('../src/nice-session');
  const stats = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map(key =>
    [key, { kind: 'native', value: key === 'speed' ? '6969' : '100', protected: false }]));
  let page = { account: 1, view: {}, route: '/gym.php', stats, success: { strength: false },
    happiness: 5000, energy: 100, energyMax: 150, activeGym: 2,
    gyms: [{ id: 2, energy: 5, available: true, dots: { strength: 2 } }] };
  const session = api.createNiceSession({ read: () => page, readKey: () => '', request: async () => ({}), parsePerks: () => ({}) });
  session.enable(); session.trainingStarted('strength');
  advisor.niceState = { session, authorization: null };
  advisor.pendingTraining.set('strength', { before: { energy: 100, stats: { strength: 100 } }, at: Date.now() });
  page = { ...page, energy: 95, stats: { ...stats, strength: { ...stats.strength, value: '101' } } };
  advisor.trackTrainingCompletion({ energy: 95, stats: { strength: 101 }, gym: { energy: 5 } });
  assert.equal(advisor.pendingTraining.size, 0);
  assert.equal((await session.calculate({})).status, 'awaiting-training-outcome');
  page = { ...page, success: { strength: true } };
  advisor.trackTrainingCompletion({ energy: 95, stats: { strength: 101 }, gym: { energy: 5 } });
  assert.equal((await session.calculate({})).status, 'missing-api-key');
});

for (const edition of ['web', 'pda']) test(`${edition}: mode exit and reentry retain the unresolved session intent`, async () => {
  const { advisor } = loadAdvisor(edition);
  const api = require('../src/nice-session');
  const stats = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map(key =>
    [key, { kind: 'native', value: '100', protected: false }]));
  const page = { account: 1, view: {}, route: '/gym.php', stats, success: { strength: false },
    happiness: 5000, energy: 100, energyMax: 150, activeGym: 2,
    gyms: [{ id: 2, energy: 5, available: true, dots: { strength: 2 } }] };
  const session = api.createNiceSession({ read: () => page, readKey: () => '', request: async () => ({}), parsePerks: () => ({}) });
  session.enable(); session.trainingStarted('strength');
  advisor.niceIntegration = { enabled: true, session, controller: { disable: () => session.disable() } };
  advisor.setNiceEnabled(false);
  advisor.setNiceEnabled(true);
  assert.equal((await session.calculate({})).status, 'awaiting-training-outcome');
});

for (const edition of ['web', 'pda']) test(`${edition}: stale evidence blocks the native Train event`, () => {
  const { advisor, listeners, tiles } = loadAdvisor(edition);
  const snapshot = { activeGym: 2, energy: 10 };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2 }, count: 2, cost: 10 } } };
  let fresh = true, started = 0;
  const session = { enabled: true, observe: () => snapshot, evidenceFresh: () => fresh,
    recordTraining: () => false, trainingStarted: () => { started++; return true; } };
  advisor.niceState = { session, authorization: { snapshot, result } };
  advisor.refresh(); tiles.strength.input.value = '2'; fresh = false;
  const control = { tagName: 'BUTTON', textContent: 'Train', disabled: false, closest: () => tiles.strength };
  let blocked = false;
  const event = { type: 'click', isTrusted: true, target: { closest: () => control },
    preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} };
  listeners.get('click')(event);
  assert.equal(blocked, true);
  assert.equal(started, 0);
});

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


for (const edition of ['web', 'pda']) test(`${edition}: readiness, current energy and one snapshot per protection pass`, () => {
  const { fixture, advisor, panel, tiles } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  let reads = 0;
  const session = { enabled: true, evidenceFresh: () => true, observe: () => { reads++; return snapshot; }, recordTraining: () => false };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  tiles.strength.input.value = '2'; tiles.strength.button.disabled = true;
  advisor.refresh();
  assert.equal(panel.querySelector('.tga-nice').children[2].textContent, 'Training unavailable');
  assert.equal(reads, 2);
  fixture.energy = 80;
  advisor.refresh();
  assert.match(panel.querySelector('.tga-meta').textContent, /80 E available/);
});

for (const edition of ['web', 'pda']) test(`${edition}: normal refresh avoids Nice presentation writes`, () => {
  const { fixture, advisor, panel } = loadAdvisor(edition);
  advisor.updateNice(panel, advisor.readCurrentPage());
  const before = fixture.panelWrites;
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(fixture.panelWrites, before);
});

for (const edition of ['web', 'pda']) test(`${edition}: plan presentation distinguishes estimates, modeled routes and conditional search`, () => {
  const { advisor, panel, tiles } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const action = { gym: { id: 2, name: "George's" }, count: 2, cost: 10 };
  tiles.strength.input.value = '2';
  const show = result => { advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot }; advisor.updateNice(panel, advisor.readCurrentPage()); return panel.querySelector('.tga-nice'); };
  const recommendation = { stat: 'strength', affordable: true, action };
  let view = show({ status: 'candidate', phase: 'progression', recommendation, estimatedRemainingEnergy: 53500,
    plan: { targets: { strength: { lower: 690, upper: 700 }, speed: { unchanged: true } }, uncertainTargets: 1, unresolvedRecovery: 1 },
    selection: { coverage: { complete: false } } });
  assert.equal(view.children[3].textContent, 'Estimated energy to merit: 53,500 E');
  let details = view.children.find(child => child.tagName === 'DETAILS');
  assert.match(details.textContent, /Strength.*100.*690.*699.*Speed.*100.*Keep/);
  assert.match(view.children.map(x => x.textContent).join(' '), /If you miss the target, you may need a new plan/);
  details.open = true;
  view = show({ status: 'candidate', phase: 'global', plan: { stat: 'strength', target: [690, 700], profiles: ['1,0','0,1','2,0','0,1'] },
    recommendation: { ...recommendation, supportingEvidence: { complete: true, path: { status: 'supported', fixedEnergy: 40 } } },
    search: { exhausted: true } });
  assert.equal(view.children[3].textContent, 'Modeled energy to merit: 40 E (includes this train)');
  details = view.children.find(child => child.tagName === 'DETAILS');
  assert.equal(details.open, true);
  assert.match(details.children.map(x => x.textContent).join(' '), /Strength.*100.*690.*699.*0.*1/);
  assert.match(view.children.map(x => x.textContent).join(' '), /Plan search reached its limit/);
  view = show({ status: 'insufficient-energy', phase: 'global', plan: { profiles: ['1,0','0,1','2,0','0,1'] },
    recommendation: { ...recommendation, affordable: false, conditionalModeledSpend: 70,
      precisionAfterBatch: true, supportingEvidence: { complete: true, path: { status: 'conditional', fixedEnergy: null } },
      recovery: { status: 'unresolved-on-miss' } } });
  assert.equal(view.children[2].textContent, 'Not enough energy to train');
  assert.equal(view.children[3].textContent, 'Conditional modeled energy to merit: 70 E (includes this train)');
  assert.match(view.children.find(child => child.tagName === 'DETAILS').textContent, /next train depends/);
  assert.doesNotMatch(view.children.find(child => child.tagName === 'DETAILS').textContent, /Refresh your exact stat/);
});

for (const edition of ['web', 'pda']) test(`${edition}: precision plans disclose conditional evidence without inventing route cost`, () => {
  const { advisor, panel, tiles } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'precision', plan: { targets: { strength: { lower: 690, upper: 700 } } },
    recommendation: { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 },
      supportingEvidence: { kind: 'numerical' }, precisionAfterBatch: true } };
  tiles.strength.input.value = '2';
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const view = panel.querySelector('.tga-nice');
  assert.equal(view.children[3].textContent, 'Energy to merit: unavailable');
  const details = view.children.find(child => child.tagName === 'DETAILS');
  assert.match(details.textContent, /next train depends/);
  assert.doesNotMatch(details.textContent, /Refresh your exact stat/);
});


for (const edition of ['web', 'pda']) test(`${edition}: observer-driven delayed success resolves only with matching training evidence`, async () => {
  const { fixture, advisor, tiles } = loadAdvisor(edition);
  const api = require('../src/nice-session');
  const stats = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map(key =>
    [key, { kind: 'native', value: key === 'speed' ? '6969' : '100', protected: false }]));
  let page = { account: 1, view: {}, route: '/gym.php', stats, success: { strength: false },
    happiness: 5000, energy: 100, energyMax: 150, activeGym: 2,
    gyms: [{ id: 2, energy: 5, available: true, dots: { strength: 2 } }] };
  const session = api.createNiceSession({ read: () => page, readKey: () => '', request: async () => ({}), parsePerks: () => ({}) });
  session.enable(); session.trainingStarted('strength', { cost: 5 });
  const snapshot = session.observe();
  advisor.niceIntegration = { enabled: true, session, controller: { calculate: options => session.calculate(options) },
    result: { status: 'awaiting-training-outcome' }, snapshot };
  tiles.strength.value = 100;
  advisor.pendingTraining.set('strength', { before: { energy: 100, stats: { strength: 100 } }, at: Date.now() });
  tiles.strength.classList.toggle('success__fresh', true);
  page = { ...page, success: { strength: true } };
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'class', oldValue: tiles.strength.className, target: tiles.strength }]);
  fixture.flushRefresh();
  assert.equal(session.hasTrainingIntent, true, 'success marker alone is insufficient');
  tiles.strength.classList.toggle('success__fresh', false);
  page = { ...page, success: { strength: false }, energy: 95,
    stats: { ...stats, strength: { ...stats.strength, value: '101' } } };
  fixture.energy = 95; tiles.strength.value = 101;
  advisor.handleGymMutations([{ type: 'characterData', target: { nodeType: 3, parentElement: tiles.strength } }]);
  fixture.flushRefresh();
  assert.equal(advisor.pendingTraining.size, 0);
  assert.equal(session.hasTrainingIntent, true);
  tiles.strength.classList.toggle('success__fresh', true);
  page = { ...page, success: { strength: true } };
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'class', oldValue: tiles.strength.className, target: tiles.strength }]);
  fixture.flushRefresh();
  assert.equal(session.hasTrainingIntent, false);
  assert.equal((await session.calculate({})).status, 'missing-api-key');
});

for (const edition of ['web', 'pda']) test(`${edition}: availability transitions update readiness and preserve authorization`, () => {
  const { fixture, advisor, panel, tiles, listeners } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  let starts = 0;
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot,
    recordTraining: () => false, trainingStarted: () => { starts++; return true; } };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  const button = tiles.strength.button; tiles.strength.input.value = '2';
  advisor.refresh();
  let blocked = false;
  const event = { type: 'click', isTrusted: true, target: { closest: () => button },
    preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} };
  button.ariaDisabled = 'true';
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'aria-disabled', oldValue: null, target: button }]);
  fixture.flushRefresh();
  assert.equal(panel.querySelector('.tga-nice').children[2].textContent, 'Training unavailable');
  listeners.get('click')(event);
  assert.equal(blocked, true); assert.equal(starts, 0);
  button.ariaDisabled = 'false'; blocked = false;
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'aria-disabled', oldValue: 'true', target: button }]);
  fixture.flushRefresh();
  assert.equal(panel.querySelector('.tga-nice').children[2].textContent, 'Ready to train');
  button.disabled = true;
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'disabled', oldValue: null, target: button }]);
  fixture.flushRefresh();
  assert.equal(panel.querySelector('.tga-nice').children[2].textContent, 'Training unavailable');
  listeners.get('click')(event);
  assert.equal(blocked, true); assert.equal(starts, 0);
  button.disabled = false; blocked = false;
  advisor.handleGymMutations([{ type: 'attributes', attributeName: 'disabled', oldValue: '', target: button }]);
  fixture.flushRefresh();
  assert.equal(panel.querySelector('.tga-nice').children[2].textContent, 'Ready to train');
  listeners.get('click')(event);
  assert.equal(blocked, false); assert.equal(starts, 1);
  blocked = false; listeners.get('click')(event);
  assert.equal(blocked, true); assert.equal(starts, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: Advisor disabled writes are filtered without hiding native changes`, () => {
  const { advisor, tiles } = loadAdvisor(edition);
  const button = tiles.strength.button;
  const session = { enabled: true, observe: () => ({}), evidenceFresh: () => true };
  advisor.niceState = { session, authorization: null };
  advisor.observerRoot = { contains: node => node === button };
  advisor.setAdvisorDisabled(button, true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'disabled', oldValue: null, target: button }), false);
  button.disabled = false;
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'disabled', oldValue: '', target: button }), true);
  const tile = tiles.strength;
  tile.classList.toggle('tga-blocked', true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'class', oldValue: tile.className, target: tile }), false);
});

for (const edition of ['web', 'pda']) test(`${edition}: local numerical limit is disclosed beside supported recovery`, () => {
  const { advisor, panel, tiles } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 1000 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'precision', estimatedRemainingEnergy: 1200,
    plan: { targets: { strength: { lower: 690, upper: 700 } } },
    detail: { status: 'precision-handoff', local: { status: 'limit' } },
    recommendation: { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 69, cost: 690 },
      supportingEvidence: { kind: 'numerical' } } };
  tiles.strength.input.value = '69';
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const view = panel.querySelector('.tga-nice');
  assert.match(view.children[1].textContent, /69 trains, 690 E/);
  assert.equal(view.children[3].textContent, 'Estimated energy to merit: 1,200 E');
  const details = view.children.find(child => child.tagName === 'DETAILS');
  assert.match(view.children.map(child => child.textContent).join(' '), /Plan search reached its limit/);
});

for (const edition of ['web', 'pda']) test(`${edition}: normal mode ignores success-class changes`, () => {
  const { advisor, tiles } = loadAdvisor(edition);
  const tile = tiles.strength;
  tile.classList.toggle('success__fresh', true);
  assert.equal(advisor.isRelevantGymMutation({ type: 'attributes', attributeName: 'class', oldValue: tile.className, target: tile }), false);
});

for (const edition of ['web', 'pda']) test(`${edition}: selective coverage is distinguished from local exhaustion`, () => {
  const { advisor, panel, tiles } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'precision', detail: { local: { status: 'complete' } },
    selection: { coverage: { complete: false, exhausted: false } },
    recommendation: { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  tiles.strength.input.value = '2';
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const details = panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  const copy = details.children.map(child => child.textContent).join(' ');
  assert.doesNotMatch(copy, /Other targets may also work/i);
  assert.doesNotMatch(copy, /Search stopped/);
});


async function focusHarness(edition) {
  const context = loadAdvisor(edition);
  const { fixture, advisor } = context;
  const api = require('../src/nice-session');
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key =>
    [key, { kind: 'native', value: key === 'strength' ? '100' : '1', protected: false }]));
  let page = { account: 1, view: {}, route: '/gym.php', stats, success: { strength: false },
    happiness: 5000, energy: 100, energyMax: 150, activeGym: 2,
    gyms: [{ id: 2, name: "George's", energy: 5, available: true, dots: { strength: 2 } }] };
  let now = Date.now(), planned = 0;
  const calls = [], planningInputs = [];
  const session = api.createNiceSession({ read: () => page, readKey: () => 'abcdefghijklmnop',
    isActive: () => fixture.focused && fixture.visible, now: () => now,
    request: async url => {
      calls.push(url);
      if (url === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
      if (url === '/v2/user/basic') return { profile: { id: 1 } };
      if (url.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
      if (url.startsWith('/v2/user/gym')) return { gym: { id: 2, unlocked_gyms: [{ id: 2, available: true }] } };
      return { log: [{ id: 'precise', timestamp: Math.floor(now / 1000) - 1, details: { id: 5300 },
        data: { gym: 2, trains: 1, energy_used: 5, strength_before: '99.1000', strength_after: 100.25 } }] };
    }, parsePerks: () => ({ factors: {}, unknown: [] }),
    plan: input => { planned++; planningInputs.push(input); return { status: 'candidate', plan: { id: 1 }, recommendation: { stat: 'strength', affordable: true,
      action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } }; } });
  advisor.niceState = { session, authorization: null };
  const controller = advisor.enableNiceAcquisition();
  const result = await controller.calculate({ preciseStat: 'strength' });
  const snapshot = session.observe();
  advisor.niceIntegration = { enabled: true, session, controller, result, snapshot };
  context.tiles.strength.input.value = '2';
  advisor.refresh(); fixture.flushRefresh();
  return { ...context, session, controller, calls, planningInputs, get planned() { return planned; },
    advance: ms => { now += ms; }, setPage: value => { page = value; }, getPage: () => page };
}

for (const edition of ['web', 'pda']) test(`${edition}: focus and visibility cycles reuse fresh authorized planning`, async () => {
  const h = await focusHarness(edition);
  const initialCalls = h.calls.length, initialPlans = h.planned, initialResult = h.advisor.niceResult;
  const view = h.panel.querySelector('.tga-nice');
  assert.equal(view.children[2].textContent, 'Ready to train');
  for (let i = 0; i < 3; i++) {
    h.fixture.focused = false; h.windowListeners.get('blur')(); h.fixture.flushRefresh();
    assert.equal(h.advisor.niceAuthorization, undefined);
    assert.equal(view.children[2].textContent, 'Return to this window to continue');
    h.fixture.focused = true; h.windowListeners.get('focus')(); h.fixture.flushRefresh();
    assert.equal(h.advisor.niceAuthorization.result, initialResult);
    assert.equal(view.children[2].textContent, 'Ready to train');
  }
  h.fixture.visible = false; h.listeners.get('visibilitychange')(); h.fixture.flushRefresh();
  assert.equal(h.advisor.niceAuthorization, undefined);
  h.fixture.visible = true; h.listeners.get('visibilitychange')(); h.fixture.flushRefresh();
  assert.equal(h.advisor.niceAuthorization.result, initialResult);
  assert.equal(h.calls.length, initialCalls);
  assert.equal(h.planned, initialPlans);
  assert.equal(h.advisor.niceResult, initialResult);
});

for (const edition of ['web', 'pda']) test(`${edition}: return revalidates changes and expires inactive evidence`, async () => {
  const h = await focusHarness(edition);
  const initialCalls = h.calls.length, initialPlans = h.planned;
  h.fixture.focused = false; h.windowListeners.get('blur')();
  h.setPage({ ...h.getPage(), energy: 90 }); h.fixture.energy = 90;
  h.fixture.focused = true; h.windowListeners.get('focus')(); h.fixture.flushRefresh();
  await new Promise(resolve => setImmediate(resolve)); h.fixture.flushRefresh();
  assert.equal(h.planned, initialPlans + 1);
  assert.equal(h.planningInputs.at(-1).stats.strength.kind, 'precise');
  assert.equal(h.calls.length, initialCalls);
  h.fixture.visible = false; h.listeners.get('visibilitychange')();
  h.advance(15 * 60 * 1000 + 1);
  h.fixture.visible = true; h.listeners.get('visibilitychange')(); h.fixture.flushRefresh();
  await new Promise(resolve => setImmediate(resolve)); h.fixture.flushRefresh();
  assert.equal(h.calls.length, initialCalls + 2);
  assert.equal(h.planned, initialPlans + 2);
});

for (const edition of ['web', 'pda']) test(`${edition}: suspension keeps unresolved training intent protected`, async () => {
  const h = await focusHarness(edition);
  assert.equal(h.session.trainingStarted('strength', { cost: 10 }), true);
  h.advisor.niceIntegration = { enabled: true, session: h.session, controller: h.controller,
    result: { status: 'awaiting-training-outcome' }, snapshot: h.session.observe(), authorization: null };
  h.fixture.focused = false; h.windowListeners.get('blur')();
  h.fixture.focused = true; h.windowListeners.get('focus')(); h.fixture.flushRefresh();
  assert.equal(h.session.hasTrainingIntent, true);
  assert.equal(h.advisor.niceAuthorization, undefined);
  assert.equal((await h.session.calculate({})).status, 'awaiting-training-outcome');
});


for (const edition of ['web', 'pda']) test(`${edition}: an in-flight response from before blur cannot authorize`, async () => {
  const { fixture, advisor, windowListeners } = loadAdvisor(edition);
  const api = require('../src/nice-session');
  const stats = Object.fromEntries(['strength', 'speed', 'defense', 'dexterity'].map(key =>
    [key, { kind: 'native', value: '100', protected: false }]));
  const page = { account: 1, view: {}, route: '/gym.php', stats, success: { strength: false },
    happiness: 5000, energy: 100, energyMax: 150, activeGym: 2,
    gyms: [{ id: 2, energy: 5, available: true, dots: { strength: 2 } }] };
  let finish;
  const session = api.createNiceSession({ read: () => page, readKey: () => 'abcdefghijklmnop',
    isActive: () => fixture.focused && fixture.visible,
    request: () => new Promise(resolve => { finish = resolve; }), parsePerks: () => ({}) });
  advisor.niceState = { session, authorization: null };
  const controller = advisor.enableNiceAcquisition();
  const pending = controller.calculate({});
  assert.equal(typeof finish, 'function');
  fixture.focused = false; windowListeners.get('blur')();
  finish({ info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } });
  assert.equal((await pending).status, 'obsolete');
  assert.equal(advisor.niceAuthorization, undefined);
});


for (const edition of ['web', 'pda']) test(`${edition}: Nice clears only Advisor-owned stale counts and restores them on exit`, () => {
  const { advisor, panel, tiles, listeners } = loadAdvisor(edition);
  const page = advisor.readCurrentPage();
  advisor.updateNativeCounts(page, { keys: ['strength'], counts: [3] }, { strength: page.gym });
  assert.equal(tiles.strength.input.value, '3');
  advisor.stacking = true; advisor.updateNativeCounts(page, null, null); advisor.stacking = false;
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100', protected: false }]));
  const snapshot = { stats, activeGym: page.gym.id, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot, disable() { this.enabled = false; }, recordTraining: () => false };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'speed', affordable: true,
    action: { gym: page.gym, count: 2, cost: 10 } } };
  advisor.niceIntegration = { enabled: true, session, controller: { disable: () => session.disable() }, result, snapshot };
  tiles.strength.classList.toggle('tt-gym-locked', true);
  advisor.updateNice(panel, page);
  assert.equal(tiles.strength.input.value, '3');
  tiles.strength.classList.toggle('tt-gym-locked', false);
  advisor.updateNice(panel, page);
  assert.equal(tiles.strength.input.value, '0');
  advisor.setNiceEnabled(false);
  assert.equal(tiles.strength.input.value, '3');
  advisor.updateNativeCounts(page, { keys: ['strength'], counts: [3] }, { strength: page.gym });
  tiles.strength.input.value = '7'; listeners.get('input')({ target: tiles.strength.input });
  advisor.niceIntegration = { enabled: true, session, controller: { disable: () => session.disable() }, result, snapshot };
  advisor.updateNice(panel, page);
  assert.equal(tiles.strength.input.value, '7');
});

for (const edition of ['web', 'pda']) test(`${edition}: Nice uses singular train and keeps both-pattern requirement explicit`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = { strength: { value: '6969696969', protected: true }, speed: { value: '0' }, defense: { value: '0' }, dexterity: { value: '0' } };
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const view = panel.querySelector('.tga-nice');
  assert.match(view.children[0].textContent, /both patterns required/i);
  assert.match(view.children[1].textContent, /1 train, 5 E/);
  const details = view.children.find(child => child.tagName === 'DETAILS');
  assert.match(details.textContent, /Strength.*6,969,696,969.*Not selected.*5.*0/);
});

for (const edition of ['web', 'pda']) test(`${edition}: covered target attempt is distinguished from a progression step`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const recommendation = { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 },
    supportingEvidence: { kind: 'covered' } };
  const result = { status: 'candidate', phase: 'precision', recommendation };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.match(panel.querySelector('.tga-nice').children[1].textContent, /Target attempt - Strength: 1 train/);
});


for (const edition of ['web', 'pda']) test(`${edition}: semantic plan table presents exact, wide, locked and unknown targets`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = { strength: { value: '69' }, defense: { value: '420', protected: true },
    speed: { value: '100' }, dexterity: { value: '0' } };
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'precision', estimatedRemainingEnergy: 100,
    plan: { targets: { strength: { lower: 690, upper: 691, count69: 1, count420: 0 },
      defense: { unchanged: true, count69: 0, count420: 1 }, speed: { lower: 1690, upper: 1700, count69: 1, count420: 0 } } },
    recommendation: { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const details = panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  const table = details.children.find(child => child.tagName === 'TABLE');
  assert.deepEqual(table.children[0].children[0].children.map(cell => cell.textContent.trim()), ['Stat','Current','Target','69','420','Total']);
  const rows = table.children[1].children;
  assert.deepEqual(rows.slice(0, 4).map(row => row.children[0].textContent.trim().split(' ')[0]), ['Strength','Defense','Speed','Dexterity']);
  assert.equal(rows[0].children[2].textContent.trim(), '690');
  assert.equal(rows[1].children[2].textContent.trim(), 'Keep');
  assert.equal(rows[1].children[0].children[0].getAttribute('aria-label'), 'Stat locked');
  assert.match(rows[2].children[2].textContent.trim(), /^1,690.*1,699$/);
  assert.equal(rows[3].children[2].textContent.trim(), 'Not selected');
  assert.match(rows[2].children[3].textContent, /0.*1/);
  assert.match(rows[4].children[3].textContent, /1.*\?/);
});

for (const edition of ['web', 'pda']) test(`${edition}: action heading updates when evidence changes without a new action`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const action = { gym: { id: 2, name: "George's" }, count: 1, cost: 5 };
  const show = result => { advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot }; advisor.updateNice(panel, advisor.readCurrentPage()); return panel.querySelector('.tga-nice').children[1].textContent; };
  assert.match(show({ status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true, action } }), /^Next step/);
  assert.match(show({ status: 'candidate', phase: 'precision', recommendation: { stat: 'strength', affordable: true, action, supportingEvidence: { kind: 'covered' } } }), /^Target attempt/);
});

for (const edition of ['web', 'pda']) test(`${edition}: partial global evidence does not borrow a different route estimate`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'global', estimatedRemainingEnergy: 900,
    recommendation: { stat: 'strength', affordable: true, action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 }, supportingEvidence: { complete: false } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(panel.querySelector('.tga-nice').children.find(child => child.className === 'tga-nice-cost').textContent, 'Energy to merit: unavailable');
});

for (const edition of ['web', 'pda']) test(`${edition}: an unowned Speed quantity is never cleared for appearance`, () => {
  const { advisor, panel, tiles } = loadAdvisor(edition);
  tiles.speed.input.value = '7';
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 2, cost: 10 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  assert.equal(tiles.speed.input.value, '7');
});


for (const edition of ['web', 'pda']) test(`${edition}: plan expansion survives result changes and a panel remount`, () => {
  const { advisor, panel, makePanel } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100' }]));
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const action = { gym: { id: 2, name: "George's" }, count: 1, cost: 5 };
  const show = (targetPanel, result) => { advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot }; advisor.updateNice(targetPanel, advisor.readCurrentPage()); return targetPanel.querySelector('.tga-nice'); };
  const first = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true, action } };
  let view = show(panel, first);
  view.children.find(child => child.tagName === 'DETAILS').open = true;
  view = show(panel, { ...first, estimatedRemainingEnergy: 100 });
  assert.equal(view.children.find(child => child.tagName === 'DETAILS').open, true);
  const remounted = makePanel();
  view = show(remounted, { ...first, estimatedRemainingEnergy: 90 });
  assert.equal(view.children.find(child => child.tagName === 'DETAILS').open, true);
});

for (const edition of ['web', 'pda']) test(`${edition}: native gym unavailability is not presented as stat protection`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = Object.fromEntries(['strength','speed','defense','dexterity'].map(key => [key, { value: '100', protected: false }]));
  const snapshot = { stats, restrictions: { dexterity: { native: true, checked: false, tornTools: false } }, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const details = panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  const rows = details.children.find(child => child.tagName === 'TABLE').children[1].children;
  assert.equal(rows[3].children[0].children.length, 0);
});

for (const edition of ['web', 'pda']) test(`${edition}: plan table exposes numeric targets and occurrence totals`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = { strength: { value: '69' }, defense: { value: '420' }, speed: { value: '100' }, dexterity: { value: '0' } };
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const targets = { strength: { lower: 690, upper: 700, count69: 1, count420: 0 }, defense: { unchanged: true },
    speed: { lower: 1690.2, upper: 1691.8, count69: 1, count420: 0 }, dexterity: { unchanged: true } };
  const result = { status: 'candidate', phase: 'progression', plan: { targets }, recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const details = panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  const table = details.children.find(child => child.tagName === 'TABLE');
  const rows = table.children[1].children;
  assert.match(rows[0].children[2].textContent, /690.*699/);
  assert.equal(rows[0].children[2].children[1].tagName, 'WBR');
  assert.match(rows[2].children[2].textContent, /1,690.*1,691.*\*/);
  assert.match(rows[2].children[5].textContent, /0.*1/);
  assert.match(rows[4].children[5].textContent, /2.*3/);
  assert.match(details.textContent, /decimal values may affect the target/);
});

for (const edition of ['web', 'pda']) test(`${edition}: expanded plan survives focus and gym state revalidation`, async () => {
  const h = await focusHarness(edition);
  let details = h.panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  details.open = true;
  h.fixture.focused = false; h.windowListeners.get('blur')();
  h.fixture.focused = true; h.windowListeners.get('focus')(); h.fixture.flushRefresh();
  details = h.panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  assert.equal(details.open, true);
  h.fixture.focused = false; h.windowListeners.get('blur')();
  const nextGym = { ...h.getPage().gyms[0], id: 3 };
  h.setPage({ ...h.getPage(), activeGym: 3, gyms: [nextGym] });
  h.fixture.focused = true; h.windowListeners.get('focus')(); h.fixture.flushRefresh();
  await new Promise(resolve => setImmediate(resolve)); h.fixture.flushRefresh();
  details = h.panel.querySelector('.tga-nice').children.find(child => child.tagName === 'DETAILS');
  assert.equal(details.open, true);
});


for (const edition of ['web', 'pda']) test(`${edition}: planner recommendation remains protected across a gym switch`, () => {
  const { createPlanner } = require('../src/nice-orchestration');
  const { GYM_BY_NAME } = require('../web/gym_advisor_web');
  const gyms = [...new Map([...GYM_BY_NAME.values()].map(gym => [gym.id, { ...gym, available: true }])).values()]
    .filter(gym => gym.id <= 15).sort((a, b) => a.id - b.id);
  const values = [100100, 800, 102100, 140100];
  const names = ['strength','defense','speed','dexterity'];
  const stats = Object.fromEntries(names.map((name, i) => [name, { kind: 'native', value: String(values[i]), protected: name === 'defense' }]));
  const args = { stats, perks: { strength: 1.1, defense: 1.1, speed: 1.1, dexterity: 1.1 },
    happiness: 4970, naturalHappinessMax: 5025, sessionEnergy: 150, available: 125 };
  const planner = createPlanner();
  const before = planner.plan({ ...args, gyms, activeGym: 1 });
  const chosenGym = before.recommendation.action.gym.id;
  assert.notEqual(chosenGym, 1);
  const { advisor, listeners, tiles } = loadAdvisor(edition);
  let snapshot = { activeGym: 1, energy: 125 };
  let starts = 0;
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot,
    recordTraining: () => false, trainingStarted: () => { starts++; return true; } };
  advisor.niceState = { session, authorization: { snapshot, result: before } };
  advisor.refresh();
  const tile = tiles[before.recommendation.stat], button = tile.button;
  tile.input.value = String(before.recommendation.action.count);
  let blocked = false;
  const click = { type: 'click', isTrusted: true, target: { closest: () => button },
    preventDefault: () => { blocked = true; }, stopImmediatePropagation() {} };
  listeners.get('click')(click);
  assert.equal(blocked, true); assert.equal(starts, 0);
  const after = planner.plan({ ...args, gyms: [gyms.find(g => g.id === chosenGym), ...gyms.filter(g => g.id !== chosenGym)], activeGym: chosenGym });
  assert.equal(after.recommendation.action.gym.id, chosenGym);
  snapshot = { activeGym: chosenGym, energy: 125 };
  advisor.niceState = { session, authorization: { snapshot, result: after } };
  advisor.refresh(); tile.input.value = String(after.recommendation.action.count); blocked = false;
  listeners.get('click')(click);
  assert.equal(blocked, false); assert.equal(starts, 1);
  blocked = false; listeners.get('click')(click);
  assert.equal(blocked, true); assert.equal(starts, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: occurrence indicators separate patterns, counts and presence`, () => {
  const { advisor, panel } = loadAdvisor(edition);
  const stats = { strength: { value: '69' }, defense: { value: '100' }, speed: { value: '0' }, dexterity: { value: '0' } };
  const snapshot = { stats, activeGym: 2, energy: 100 };
  const session = { enabled: true, evidenceFresh: () => true, observe: () => snapshot };
  const result = { status: 'candidate', phase: 'progression', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2, name: "George's" }, count: 1, cost: 5 } } };
  advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
  advisor.updateNice(panel, advisor.readCurrentPage());
  const indicators = panel.querySelector('.tga-nice').children[0].children[0].children[1].children;
  assert.equal(indicators[0].children[0].textContent, '69 occurrences');
  assert.equal(indicators[0].children[1].children[0].textContent, '1');
  assert.equal(indicators[0].children[1].children.length, 1);
  assert.match(indicators[0].className, /is-present/);
  assert.equal(indicators[1].children[0].textContent, '420 occurrences');
  assert.equal(indicators[1].children[1].children[0].textContent, '0');
  assert.equal(indicators[1].children[1].children.length, 1);
  assert.doesNotMatch(indicators[1].className, /is-present/);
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
      for (const selector of ['.tga-version', '.tga-nice-key-hint', '.tga-war-stacking', '.tga-key-clear', '.tga-save', '.tga-error', '.tga-diag-count', '.tga-diag-clear', '.tga-diag-export', '.tga-diag-copy', '.tga-diag-json', '.tga-key-link', '.tga-key-status'])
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
  return { form, node: selector => form.querySelector(selector) };
}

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
  test(`${edition}: settings synchronize exclusive modes and preserve war stacking`, () => {
    const saved = {};
    const { advisor, panel } = loadAdvisor(edition, saved);
    const ui = settingsFixture(advisor, panel);
    const manual = ui.node('.tga-allow-any'), nice = ui.node('.tga-nice-enabled');
    manual.change({ target: { checked: true } });
    assert.equal(saved['likidy-gym-allow-any-training-v1'], 'true');
    nice.change({ target: { checked: true } });
    assert.equal(advisor.override, false); assert.equal(manual.checked, false);
    assert.equal(saved['likidy-gym-nice-mode-v1'], 'true');
    nice.change({ target: { checked: false } });
    assert.equal(advisor.niceEnabled, false);
    assert.equal(saved['likidy-gym-nice-mode-v1'], 'false');
    nice.change({ target: { checked: true } });
    ui.node('.tga-war-stacking').change({ target: { checked: true } });
    assert.equal(advisor.stacking, true);
    manual.change({ target: { checked: true } });
    assert.equal(advisor.niceEnabled, false); assert.equal(nice.checked, false);
    assert.equal(advisor.stacking, true);
  });
  test(`${edition}: settings classify only verified permission evidence`, () => {
    const key = 'abcdefghijklmnop';
    const { advisor, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key });
    const ui = settingsFixture(advisor, panel), hint = ui.node('.tga-nice-key-hint');
    assert.equal(ui.node('.tga-version').textContent, 'vtest-version');
    assert.equal(hint.hidden, true);
    advisor.recordNicePermissions(key, { info: {} }); assert.equal(hint.hidden, true);
    advisor.recordNicePermissions(key, { info: { selections: { user: ['perks'] } } }); assert.equal(hint.hidden, true);
    advisor.recordNicePermissions(key, { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } });
    assert.equal(hint.hidden, true);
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
    assert.match(ui.node('.tga-error').textContent, /previous key retained/);
  });
}

for (const edition of ['web', 'pda']) test(`${edition}: saving a new key acquires data and stores it only after success`, async () => {
  const saved = {}, key = 'abcdefghijklmnop';
  const { fixture, advisor, panel } = loadAdvisor(edition, saved, edition === 'pda');
  const requests = []; fixture.transport = options => { requests.push(options); return { abort() {} }; };
  const ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-nice-key-hint').hidden, false);
  ui.node('.tga-api-key').value = key;
  const saving = ui.node('.tga-save').click();
  requests[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], undefined);
  requests[1].onload({ status: 200, responseText: JSON.stringify({ perks: { faction: [], job: [], property: [], education: [], enhancer: [], book: [], stock: [], merit: [] } }) });
  await saving;
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], key);
  assert.equal(advisor.currentPerks.factors.strength, 1);
  assert.equal(ui.node('.tga-nice-key-hint').hidden, true);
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
  test(`${edition}: Nice retains full precision batch when its gym cost exceeds current energy`, () => {
    const { fixture, advisor, panel, tiles, listeners, document } = loadAdvisor(edition);
    fixture.energy = 25;
    const gym = advisor.readCurrentPage().gym;
    const snapshot = { stats: Object.fromEntries(['strength','defense','speed','dexterity'].map(k => [k, { value: '100' }])), activeGym: gym.id, energy: 25 };
    const result = { status: 'insufficient-energy', phase: 'precision', recommendation: { stat: 'strength', affordable: false, precisionAfterBatch: true,
      action: { gym, count: 3, cost: 3 * gym.energy } } };
    assert.equal(gym.energy, 10); assert.equal(result.recommendation.action.cost, 30);
    const session = { enabled: true, observe: () => snapshot, evidenceFresh: () => true, recordTraining: () => false };
    advisor.niceIntegration = { enabled: true, session, controller: {}, result, snapshot };
    tiles.strength.input.value = '1';
    listeners.get('input')({ target: tiles.strength.input });
    document.activeElement = null;
    advisor.refresh();
    assert.equal(tiles.strength.input.value, '3');
    assert.match(panel.querySelector('.tga-nice-status').textContent, /Need 5 more energy/);
    let prevented = false;
    const control = { tagName: 'BUTTON', textContent: 'Train', closest: () => tiles.strength };
    listeners.get('click')({ target: { closest: () => control }, preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
    assert.equal(prevented, true);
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

for (const edition of ['web', 'pda']) test(`${edition}: training authorization records rejection and consumption`, () => {
  const { advisor, listeners, tiles } = loadAdvisor(edition);
  advisor.diagnostics.enable();
  const snapshot = { activeGym: 2, energy: 10 };
  const result = { status: 'candidate', recommendation: { stat: 'strength', affordable: true,
    action: { gym: { id: 2 }, count: 2, cost: 10 } } };
  const session = { enabled: true, correlationId: 7, evidenceFresh: () => true, observe: () => snapshot,
    recordTraining: () => false, trainingStarted: () => true };
  advisor.niceState = { session, authorization: { snapshot, result } };
  const tile = tiles.strength, control = { tagName: 'BUTTON', textContent: 'Train', disabled: false, closest: () => tile };
  const click = { type: 'click', isTrusted: true, target: { closest: () => control }, preventDefault() {}, stopImmediatePropagation() {} };
  tile.input.value = '1'; listeners.get('click')(click);
  tile.input.value = '2'; listeners.get('click')(click);
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events.filter(e => e.type === 'training');
  assert(events.some(e => e.data.status === 'rejected' && e.correlationId === 7));
  assert(events.some(e => e.data.status === 'consumed' && e.correlationId === 7));
});


for (const edition of ['web', 'pda']) test(`${edition}: diagnostic Settings lifecycle, export fallback and remount`, () => {
  const { advisor, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': 'abcdefghijklmnop' });
  let ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.match(ui.node('.tga-diag-count').textContent, /No events/);
  assert.equal(ui.node('.tga-diag-export').disabled, true);
  ui.node('.tga-diag-enabled').checked = true; ui.node('.tga-diag-enabled').change();
  let data = JSON.parse(advisor.diagnostics.exportJSON());
  assert(data.events.some(e => e.type === 'environment' && e.data.platform === edition));
  assert(data.events.some(e => e.type === 'settings'));
  assert(data.events.some(e => e.type === 'state' && e.data.energy === 100));
  const count = data.events.length;
  ui.node('.tga-diag-enabled').checked = false; ui.node('.tga-diag-enabled').change();
  advisor.refresh(); assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, count);
  assert.equal(ui.node('.tga-diag-export').disabled, false);
  ui.node('.tga-diag-export').click();
  assert.equal(ui.node('.tga-diag-copy').hidden, false);
  const json = ui.node('.tga-diag-json').value;
  assert.equal(JSON.parse(json).schemaVersion, 1); assert(!json.includes('abcdefghijklmnop'));
  assert.equal(JSON.parse(advisor.diagnostics.exportJSON()).events.length, count);
  ui = settingsFixture(advisor, panel);
  assert.equal(ui.node('.tga-diag-enabled').checked, false);
  assert.match(ui.node('.tga-diag-count').textContent, /recorded events/);
  ui.node('.tga-diag-enabled').checked = true; ui.node('.tga-diag-enabled').change();
  for (let i = 0; i < 510; i++) advisor.diagnostics.record('calculation', { durationMs: i });
  assert.match(ui.node('.tga-diag-count').textContent, /older discarded/);
  ui.node('.tga-diag-enabled').checked = false; ui.node('.tga-diag-enabled').change();
  ui.node('.tga-diag-clear').click();
  assert.match(ui.node('.tga-diag-count').textContent, /No events/);
  assert.equal(ui.node('.tga-diag-export').disabled, true);
  const reloaded = loadAdvisor(edition);
  assert.equal(reloaded.advisor.diagnostics.isEnabled(), false);
  assert.equal(JSON.parse(reloaded.advisor.diagnostics.exportJSON()).events.length, 0);
});

for (const edition of ['web', 'pda']) test(`${edition}: diagnostic export initiates a named local JSON download when supported`, () => {
  const { advisor, panel, document, context } = loadAdvisor(edition);
  let filename, content;
  context.Blob = class { constructor(parts) { content = parts.join(''); } };
  context.URL = { createObjectURL: () => 'blob:local', revokeObjectURL() {} };
  const create = document.createElement;
  document.createElement = name => name === 'a' ? { download: '', click() { filename = this.download; } } : create(name);
  const ui = settingsFixture(advisor, panel);
  ui.node('.tga-diag-enabled').checked = true; ui.node('.tga-diag-enabled').change();
  ui.node('.tga-diag-export').click();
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

for (const edition of ['web', 'pda']) test(`${edition}: enabling diagnostics passes the displayed Nice result to the session`, () => {
  const { advisor, panel } = loadAdvisor(edition); let captured;
  const result = { status: 'candidate', recommendation: { stat: 'strength', action: { count: 1 } } };
  advisor.niceState = { session: { beginDiagnostics(value) { captured = value; } }, authorization: { result } };
  const ui = settingsFixture(advisor, panel);
  ui.node('.tga-diag-enabled').checked = true; ui.node('.tga-diag-enabled').change();
  assert.equal(captured, result);
});

for (const edition of ['web', 'pda']) test(`${edition}: enabling after an actual session recommendation links authorization and outcome`, async () => {
  const { createNiceSession } = require('../src/nice-session');
  const { advisor, panel, tiles, listeners } = loadAdvisor(edition);
  const gym = { id: 2, energy: 5, available: true, dots: { strength: 2 } };
  let page = { account: 1, view: {}, route: '/gym.php', energy: 10, energyMax: 150, happiness: 5000,
    stats: { strength: { kind: 'native', value: '60', protected: false }, speed: { kind: 'native', value: '420', protected: true },
      defense: { kind: 'native', value: '696969', protected: true }, dexterity: { kind: 'native', value: '0', protected: true } },
    success: { strength: false }, gyms: [gym], activeGym: 2 };
  const factors = { strength: 1, speed: 1, defense: 1, dexterity: 1 }, categories = ['faction','job','property','education','enhancer','book','stock','merit'];
  let requests = 0;
  const session = createNiceSession({ diagnostics: advisor.diagnostics, read: () => page, readKey: () => 'abcdefghijklmnop',
    parsePerks: () => ({ factors, unknown: [] }), request: async path => {
      requests++;
      if (path === '/v2/key/info') return { info: { selections: { user: ['basic','gym','perks','log'] }, access: { log: { custom_permissions: false } } } };
      if (path === '/v2/user/basic') return { profile: { id: 1 } };
      if (path.startsWith('/v2/user/perks')) return { perks: Object.fromEntries(categories.map(x => [x, []])) };
      return { gym: { id: 2, unlocked_gyms: [{ id: 2, available: true }] } };
    }, plan: () => ({ status: 'candidate', phase: 'progression', plan: { targets: { strength: { lower: 69, upper: 70 } } },
      recommendation: { stat: 'strength', affordable: true, action: { gym, count: 1, cost: 5 } } }) });
  session.enable(); const result = await session.calculate({}); const snapshot = session.observe();
  advisor.niceState = { session, authorization: { snapshot, result } };
  const ui = settingsFixture(advisor, panel), before = requests;
  ui.node('.tga-diag-enabled').checked = true; ui.node('.tga-diag-enabled').change(); assert.equal(requests, before);
  const id = session.correlationId, tile = tiles.strength; tile.input.value = '1';
  const control = { tagName: 'BUTTON', textContent: 'Train', disabled: false, closest: () => tile };
  let blocked = false;
  listeners.get('click')({ type: 'click', isTrusted: true, target: { closest: () => control }, preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
  assert.equal(blocked, false);
  page = { ...page, energy: 5, success: { strength: true }, stats: { ...page.stats, strength: { ...page.stats.strength, value: '61' } } };
  assert(session.recordTraining());
  const events = JSON.parse(advisor.diagnostics.exportJSON()).events;
  assert(events.some(e => e.type === 'decision' && e.data.source === 'previously-calculated' && e.correlationId === id));
  assert(events.some(e => e.type === 'training' && e.data.status === 'consumed' && e.correlationId === id));
  assert(events.some(e => e.type === 'training' && e.data.status === 'confirmed' && e.correlationId === id));
});

for (const edition of ['web', 'pda']) test(`${edition}: active Nice validates replacements transactionally and accepts broader permissions`, async () => {
  const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba';
  const saved = { 'likidy-gym-advisor-api-key-v1': old };
  const { advisor, fixture, panel } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  advisor.setNiceEnabled(true);
  const ui = settingsFixture(advisor, panel);
  const reply = (i, body) => calls[i].onload({ status: 200, responseText: JSON.stringify(body) });
  const normalOnly = { info: { selections: { user: ['perks'] } } };
  const broad = { info: { selections: { user: ['basic','gym','perks','log','profile'] }, access: { log: { custom_permissions: false } } } };
  const perks = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const bad = advisor.loadPerks(true, replacement);
  assert.match(ui.node('.tga-key-status').textContent, /Validating/); reply(0, normalOnly);
  assert.equal((await bad).reason, 'insufficient'); assert.equal(saved['likidy-gym-advisor-api-key-v1'], old);
  assert.match(ui.node('.tga-key-status').textContent, /lacks required permissions/);
  assert.equal(ui.node('.tga-key-link').hidden, false); assert.equal(calls.length, 1);
  const good = advisor.loadPerks(true, replacement); reply(1, broad); await new Promise(resolve => setImmediate(resolve));
  reply(2, perks); assert.equal((await good).status, 'loaded');
  assert.equal(saved['likidy-gym-advisor-api-key-v1'], replacement);
  assert.match(ui.node('.tga-key-status').textContent, /compatible/); assert.equal(ui.node('.tga-key-link').hidden, true);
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

for (const edition of ['web', 'pda']) test(`${edition}: changing mode supersedes in-flight replacement validation`, async () => {
  const old = 'abcdefghijklmnop', next = 'ponmlkjihgfedcba', saved = { 'likidy-gym-advisor-api-key-v1': old };
  const { advisor, fixture } = loadAdvisor(edition, saved, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const pending = advisor.loadPerks(true, next); advisor.setNiceEnabled(true);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  assert.equal((await pending).status, 'obsolete'); assert.equal(saved['likidy-gym-advisor-api-key-v1'], old);
  assert.equal(calls.length, 1);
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

for (const edition of ['web', 'pda']) test(`${edition}: normal-only permission evidence is not reused as Nice-compatible`, async () => {
  const key = 'abcdefghijklmnop';
  const { advisor, fixture, panel } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const info = { info: { selections: { user: ['perks'] } } };
  const perks = { perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) };
  const normal = advisor.loadPerks(true); calls[0].onload({ status: 200, responseText: JSON.stringify(info) });
  await new Promise(resolve => setImmediate(resolve)); calls[1].onload({ status: 200, responseText: JSON.stringify(perks) }); await normal;
  const ui = settingsFixture(advisor, panel); advisor.setNiceEnabled(true);
  assert.match(ui.node('.tga-key-status').textContent, /lacks required permissions/);
  const nice = advisor.loadPerks(true); assert.equal(calls.length, 3);
  calls[2].onload({ status: 200, responseText: JSON.stringify(info) });
  assert.equal((await nice).status, 'failed'); assert.equal(advisor.currentPerks.factors.strength, 1);
});

for (const edition of ['web', 'pda']) test(`${edition}: returning to normal resumes superseded acquisition and shares the original request`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  const prior = advisor.loadPerks(true); assert.equal(calls.length, 1);
  advisor.setNiceEnabled(true); advisor.setNiceEnabled(false); assert.equal(calls.length, 1);
  calls[0].onload({ status: 200, responseText: JSON.stringify({ info: { selections: { user: ['perks'] } } }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal((await prior).status, 'obsolete'); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(advisor.currentPerks.factors.strength, 1);
  advisor.setNiceEnabled(true); advisor.setNiceEnabled(false); assert.equal(calls.length, 2);
});

for (const edition of ['web', 'pda']) test(`${edition}: returning from failed Nice permission validation acquires normal perks`, async () => {
  const key = 'abcdefghijklmnop', { advisor, fixture } = loadAdvisor(edition, { 'likidy-gym-advisor-api-key-v1': key }, edition === 'pda');
  const calls = []; fixture.transport = o => { calls.push(o); return { abort() {} }; };
  advisor.setNiceEnabled(true); const nice = advisor.loadPerks(true);
  const info = { info: { selections: { user: ['perks'] } } };
  calls[0].onload({ status: 200, responseText: JSON.stringify(info) }); assert.equal((await nice).status, 'failed');
  advisor.setNiceEnabled(false); assert.equal(calls.length, 2);
  calls[1].onload({ status: 200, responseText: JSON.stringify(info) }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 3);
  calls[2].onload({ status: 200, responseText: JSON.stringify({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) }) });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(advisor.currentPerks.factors.strength, 1);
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
  const request = advisor.requestGymApi('https://api.torn.com/v2/user/basic', 'abcdefghijklmnop');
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
