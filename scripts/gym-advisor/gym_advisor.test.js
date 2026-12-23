const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

// Small UI fixtures: run the real reader, renderer and autofill without a DOM dependency.
function loadAdvisor(edition, saved = {}, options = {}) {
  const fixture = { energy: 100, happyText: 'Happy: 5,025 / 5,025', valueText: null, bars: [], writes: [], gymButtons: [] };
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
  const listeners = new Map();
  const tiles = Object.fromEntries(['strength', 'defense', 'speed', 'dexterity'].map((key, i) => {
    const input = new Input(key);
    const button = { textContent: 'Train', disabled: false, dataset: {} };
    const classes = new Set();
    return [key, {
      input, button, value: [300, 100, 300, 400][i], className: `${key}___fixture`,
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
  const nodes = new Map();
  const panel = { querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      textContent: '', style: { setProperty() {} },
      set innerHTML(html) { this.textContent = html.replace(/<[^>]*>/g, ''); },
      insertAdjacentText(_position, text) { this.textContent += text; }
    });
    return nodes.get(selector);
  } };
  const gym = {
    get innerText() {
      return `Welcome to George's!\nYou have ${fixture.energy ?? '?'} / 150 energy available`;
    },
    querySelectorAll: () => fixture.gymButtons
  };
  const document = {
    hidden: false, activeElement: null,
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
  let source = readFileSync(join(__dirname, edition, `gym_advisor_${edition}.js`), 'utf8');
  if (options.pdaKey) source = source.replace('###PDA-APIKEY###', options.pdaKey);
  // Expose closure state only in this VM; stop before mounting styles, observers or timers.
  const hooks = `globalThis.advisor = {
    readCurrentPage, refresh, trackTrainingCompletion, updateNativeCounts, pageContext,
    renderMembershipAlerts, renderWarStackingNotice, buildSettings, loadPerks, activeKey,
    get perks() { return perks; }, get apiKey() { return apiKey; },
    completedThisBatch, pendingTraining, manualEdits, autoAttempts,
    get stacking() { return warStacking; },
    set stacking(value) { warStacking = value; previousSignature = ''; },
    set override(value) { allowAnyTraining = value; previousSignature = ''; },
    get nativeData() { return lastNativeData; },
    get nativePlan() { return lastNativePlan; },
    get nativePicks() { return lastNativePicks; }
  }; return;`;
  const context = { document, window: {}, module: { exports: {} },
    localStorage: { getItem: key => { if (key === 'likidy-gym-advisor-api-key-v1' && options.failRead) throw Error('storage'); return saved[key] ?? null; }, setItem(key, value) { if (options.failSet) throw Error('storage'); saved[key] = value; }, removeItem(key) { if (options.failRemove) throw Error('storage'); delete saved[key]; } }, HTMLInputElement: Input,
    GM_xmlhttpRequest: options.transport, setTimeout: options.setTimeout || setTimeout, clearTimeout: options.clearTimeout || clearTimeout,
    Event: class { constructor(type) { this.type = type; } } };
  vm.runInNewContext(source.replace("  const style = document.createElement('style');", hooks), context);
  return { fixture, advisor: context.advisor, panel, tiles, document, listeners, context };
}

function resourceBar(text, attributes = {}) {
  return {
    textContent: text, closest: () => null,
    matches: selector => selector === '[aria-valuenow]' && 'aria-valuenow' in attributes,
    querySelector: () => null,
    getAttribute: name => attributes[name] ?? null
  };
}

for (const edition of ['web', 'pda']) {
  test(`${edition}: gain preview styling excludes both restricted tile classes`, () => {
    const source = readFileSync(join(__dirname, edition, `gym_advisor_${edition}.js`), 'utf8');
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

  test(`${edition}: manual edits during incomplete readings survive recovery`, () => {
    const { fixture, advisor, tiles, listeners } = loadAdvisor(edition);
    advisor.refresh();
    fixture.energy = null;
    advisor.refresh();
    tiles.strength.input.value = '7';
    listeners.get('input')({ target: tiles.strength.input });
    advisor.refresh();
    fixture.energy = 100;
    advisor.refresh();
    assert.equal(tiles.strength.input.value, '7');
    assert.equal(advisor.manualEdits.get('strength'), advisor.pageContext(advisor.nativeData));
  });
}


// Settings fixture exercises the maintained handlers with sanitized credentials.
function credentialSettings(advisor, panel) {
  const nodes = new Map();
  const form = {
    set innerHTML(html) {
      nodes.clear();
      for (const match of html.matchAll(/<input\b([^>]*)>/g)) {
        const attrs = match[1], cls = attrs.match(/class="([^"]+)"/)?.[1];
        const stat = attrs.match(/data-(stat|percent)="([^"]+)"/);
        const selector = cls ? '.' + cls : stat ? `[data-${stat[1]}="${stat[2]}"]` : null;
        if (selector) nodes.set(selector, { checked: /\bchecked\b/.test(attrs), value: attrs.match(/value="([^"]*)"/)?.[1] || '', placeholder: '' });
      }
      for (const selector of ['.tga-perks-refresh', '.tga-key-clear', '.tga-save', '.tga-error', '.tga-status']) nodes.set(selector, {});
    },
    querySelector(selector) {
      const node = nodes.get(selector);
      if (!node) throw Error('Missing fixture control ' + selector);
      node.addEventListener ||= function(type, callback) { this[type] = callback; };
      return node;
    }
  };
  const original = panel.querySelector.bind(panel), details = { open: true };
  panel.querySelector = selector => selector === '.tga-form' ? form : selector === '.tga-settings' ? details :
    nodes.has(selector) ? form.querySelector(selector) : original(selector);
  advisor.buildSettings(panel);
  return { node: selector => form.querySelector(selector), details };
}
const emptyPerks = () => ({ perks: Object.fromEntries(['faction','job','property','education','enhancer','book','stock','merit'].map(x => [x, []])) });
const keyStore = 'likidy-gym-advisor-api-key-v1';
for (const edition of ['web', 'pda']) {
  test(`${edition}: credential controls validate, persist and refresh`, async () => {
    const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', general = '1234567890abcdef';
    const saved = { [keyStore]: old }, calls = [];
    const options = { pdaKey: general, transport: request => { calls.push(request); return {}; } };
    const { advisor, panel } = loadAdvisor(edition, saved, options), ui = credentialSettings(advisor, panel);
    assert.equal(advisor.activeKey(), old); assert.notEqual(ui.node('.tga-api-key').disabled, true);
    ui.node('.tga-api-key').value = replacement;
    const pending = ui.node('.tga-perks-refresh').click();
    assert.match(ui.node('.tga-status').textContent, /Loading/); assert.equal(saved[keyStore], old);
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
    assert.equal(saved[keyStore], replacement); assert.equal(advisor.activeKey(), replacement);
    assert.match(ui.node('.tga-status').textContent, /loaded/);
    const refresh = ui.node('.tga-perks-refresh').click();
    calls[1].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await refresh;
    assert.equal(calls.length, 2);
    const clear = ui.node('.tga-key-clear').click();
    assert.equal(saved[keyStore], undefined); assert.equal(advisor.activeKey(), general);
    assert.match(ui.node('.tga-status').textContent, /Loading/);
    calls[2].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await clear;
    assert.match(ui.node('.tga-status').textContent, /PDA perks loaded/);
    ui.node('.tga-save').click(); assert.equal(ui.details.open, false);
    assert.match(ui.node('.tga-status').textContent, /Settings saved/);
    assert.match(panel.querySelector('.tga-save-notice').textContent, /Settings saved/);
  });
  test(`${edition}: replacement failures retain credentials and perks`, async () => {
    const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', saved = {[keyStore]:old}, calls=[];
    const options = { transport: request => { calls.push(request); return {}; } };
    const {advisor,panel} = loadAdvisor(edition,saved,options), ui = credentialSettings(advisor,panel);
    let load = ui.node('.tga-perks-refresh').click(); calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await load;
    const prior = advisor.perks;
    for (const [body, message] of [[{perks:{faction:[]}}, /Could not load/], [{error:{code:2}}, /invalid/], [{error:{code:16}}, /permission/]]) {
      ui.node('.tga-api-key').value = replacement; load = ui.node('.tga-perks-refresh').click();
      calls.at(-1).onload({status:200,responseText:JSON.stringify(body)}); await load;
      assert.equal(saved[keyStore],old); assert.equal(advisor.perks,prior); assert.match(ui.node('.tga-status').textContent,message);
    }
    options.failSet = true; load = ui.node('.tga-perks-refresh').click(); calls.at(-1).onload({status:200,responseText:JSON.stringify(emptyPerks())}); await load;
    assert.equal(advisor.apiKey,old); assert.equal(advisor.perks,prior); assert.match(ui.node('.tga-status').textContent,/Could not save/);
    options.failRemove = true; await ui.node('.tga-key-clear').click();
    assert.equal(advisor.apiKey,old); assert.equal(saved[keyStore],old); assert.equal(advisor.perks,prior); assert.match(ui.node('.tga-status').textContent,/Could not clear/);
  });
  test(`${edition}: duplicate requests, stale results and timeouts are contained`, async () => {
    const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', saved = {[keyStore]:old}, calls=[], timers=new Map(); let next=0;
    const options = {transport: request => {calls.push(request); return {};}, setTimeout: callback => {timers.set(++next,callback); return next;}, clearTimeout: id => timers.delete(id)};
    const {advisor,panel} = loadAdvisor(edition,saved,options), ui=credentialSettings(advisor,panel);
    const a=ui.node('.tga-perks-refresh').click(), b=ui.node('.tga-perks-refresh').click(); assert.equal(calls.length,1);
    ui.node('.tga-api-key').value=replacement; const c=ui.node('.tga-perks-refresh').click(); assert.equal(calls.length,2);
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await Promise.all([a,b]);
    assert.match(ui.node('.tga-status').textContent,/Loading/); assert.equal(saved[keyStore],old);
    calls[1].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await c; assert.equal(saved[keyStore],replacement);
    const stalled=ui.node('.tga-perks-refresh').click(); for (const callback of [...timers.values()]) callback(); await stalled;
    assert.match(ui.node('.tga-status').textContent,/timed out/);
    const retry=ui.node('.tga-perks-refresh').click(); calls.at(-1).onload({status:200,responseText:JSON.stringify(emptyPerks())}); await retry;
    assert.match(ui.node('.tga-status').textContent,/loaded/);
    const beforeClear=ui.node('.tga-perks-refresh').click(); await ui.node('.tga-key-clear').click();
    calls.at(-1).onload({status:200,responseText:JSON.stringify(emptyPerks())}); await beforeClear;
    assert.equal(saved[keyStore],undefined); assert.equal(advisor.perks,null); assert.match(ui.node('.tga-status').textContent,/cleared/);
  });
}


test('PDA bridge responses use the deadline and ignore a late reply', async () => {
  const saved = { [keyStore]: 'abcdefghijklmnop' }, timers = new Map(), pending = []; let next = 0;
  const options = { setTimeout: callback => { timers.set(++next, callback); return next; }, clearTimeout: id => timers.delete(id) };
  const { advisor, panel, context } = loadAdvisor('pda', saved, options);
  context.PDA_httpGet = () => new Promise(resolve => pending.push(resolve));
  const ui = credentialSettings(advisor, panel);
  const first = ui.node('.tga-perks-refresh').click(); await Promise.resolve();
  for (const callback of [...timers.values()]) callback(); await first;
  assert.match(ui.node('.tga-status').textContent, /timed out/);
  const second = ui.node('.tga-perks-refresh').click(); await Promise.resolve();
  pending[1]({status:200, responseText:JSON.stringify(emptyPerks())}); await second;
  pending[0]({status:200, responseText:JSON.stringify({error:{code:2}})}); await Promise.resolve();
  assert.match(ui.node('.tga-status').textContent, /loaded/); assert.ok(advisor.perks);
});


for (const edition of ['web', 'pda']) test(`${edition}: settings feedback survives a pending refresh and failed save`, async () => {
  const saved = { [keyStore]: 'abcdefghijklmnop' }, calls = [], options = { transport: request => { calls.push(request); return {}; } };
  const { advisor, panel } = loadAdvisor(edition, saved, options), ui = credentialSettings(advisor, panel);
  const pending = ui.node('.tga-perks-refresh').click();
  ui.node('[data-percent="strength"]').value = '10';
  ui.node('.tga-save').click(); assert.match(ui.node('.tga-status').textContent, /not saved/);
  calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
  assert.match(ui.node('.tga-status').textContent, /not saved/);
  ui.node('[data-percent="strength"]').value = '30'; options.failSet = true;
  ui.node('.tga-save').click(); assert.match(ui.node('.tga-status').textContent, /Could not save settings/);
  assert.equal(ui.details.open, true);
});


for (const edition of ['web', 'pda']) {
  test(`${edition}: malformed submission supersedes pending replacement`, async () => {
    const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', saved = {[keyStore]: old}, calls = [];
    const {advisor, panel} = loadAdvisor(edition, saved, {transport: request => {calls.push(request); return {};}});
    const ui = credentialSettings(advisor, panel);
    ui.node('.tga-api-key').value = replacement; const pending = ui.node('.tga-perks-refresh').click();
    ui.node('.tga-api-key').value = 'bad'; await ui.node('.tga-perks-refresh').click();
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
    assert.equal(saved[keyStore], old); assert.equal(advisor.apiKey, old); assert.match(ui.node('.tga-status').textContent, /16 letters/);
  });
  test(`${edition}: unreadable credential blocks fallback and recovers on retry`, async () => {
    const old = 'abcdefghijklmnop', general = 'ponmlkjihgfedcba', saved = {[keyStore]: old}, calls = [];
    const options = {failRead:true, pdaKey:general, transport: request => {calls.push(request); return {};}};
    const {advisor, panel} = loadAdvisor(edition, saved, options), ui = credentialSettings(advisor, panel);
    assert.equal(advisor.activeKey(), ''); assert.match(ui.node('.tga-status').textContent, /Could not read/);
    await ui.node('.tga-perks-refresh').click(); assert.equal(calls.length, 0);
    await ui.node('.tga-key-clear').click(); assert.equal(saved[keyStore],old);
    options.failRead = false; const pending = ui.node('.tga-perks-refresh').click();
    assert.equal(advisor.activeKey(),old); assert.equal(calls.length,1);
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
    assert.match(ui.node('.tga-status').textContent,/loaded/);
  });
  test(`${edition}: save during replacement retains completion and rebuilt input state`, async () => {
    const old = 'abcdefghijklmnop', replacement = 'ponmlkjihgfedcba', saved = {[keyStore]:old}, calls=[];
    const {advisor,panel} = loadAdvisor(edition,saved,{transport: request => {calls.push(request); return {};}});
    const ui = credentialSettings(advisor,panel); ui.node('.tga-api-key').value = replacement;
    const pending = ui.node('.tga-perks-refresh').click(); ui.node('.tga-save').click();
    assert.match(ui.node('.tga-status').textContent,/validation in progress/);
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
    assert.equal(saved[keyStore],replacement); assert.match(ui.node('.tga-status').textContent,/Key saved/);
    assert.match(ui.node('.tga-api-key').placeholder,/Key saved/);
    assert.match(panel.querySelector('.tga-save-notice').textContent,/Key saved/);
  });
  test(`${edition}: replacement failure identifies retained key and refresh identifies stale perks`, async () => {
    const old = 'abcdefghijklmnop', saved = {[keyStore]:old}, calls=[];
    const {advisor,panel} = loadAdvisor(edition,saved,{transport: request => {calls.push(request); return {};}});
    const ui = credentialSettings(advisor,panel); let pending = ui.node('.tga-perks-refresh').click();
    calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())}); await pending;
    ui.node('.tga-api-key').value='ponmlkjihgfedcba'; pending=ui.node('.tga-perks-refresh').click();
    calls[1].onload({status:200,responseText:JSON.stringify({error:{code:2}})}); await pending;
    assert.match(ui.node('.tga-status').textContent,/Existing key and perks unchanged/);
    ui.node('.tga-api-key').value=''; pending=ui.node('.tga-perks-refresh').click();
    calls[2].onerror(); await pending; assert.match(panel.querySelector('.tga-perks').textContent,/showing previous estimates/);
  });
}


for (const edition of ['web', 'pda']) test(`${edition}: same-key replacement shares in-flight fallback request`, async () => {
  const general = 'ponmlkjihgfedcba', saved = {}, calls = [];
  const {advisor, panel} = loadAdvisor(edition, saved, {pdaKey:general, transport: request => {calls.push(request); return {};}});
  const ui = credentialSettings(advisor, panel);
  const automatic = advisor.loadPerks(); ui.node('.tga-api-key').value = general;
  const replacement = ui.node('.tga-perks-refresh').click(); assert.equal(calls.length, 1);
  calls[0].onload({status:200,responseText:JSON.stringify(emptyPerks())});
  await Promise.all([automatic, replacement]); assert.equal(saved[keyStore], general);
  assert.match(ui.node('.tga-status').textContent, /Key saved/);
});
