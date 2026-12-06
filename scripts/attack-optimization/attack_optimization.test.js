const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { action, handleInput, mount } = require('./web/attack_optimization_web.user.js');
const { validateSettings, prepareStrategy, createHotkeyLifecycle } = require('./web/attack_optimization_web.user.js');

test('profile settings reject invalid stored values independently', () => {
  assert.deepEqual(validateSettings({ temporaryFirst: 'true', mainWeapon: 'PRIMARY', spaceHotkey: 1 }),
    { temporaryFirst: true, mainWeapon: 'melee', spaceHotkey: false });
  assert.deepEqual(validateSettings({ temporaryFirst: false, mainWeapon: 'secondary', spaceHotkey: true }),
    { temporaryFirst: false, mainWeapon: 'secondary', spaceHotkey: true });
});

test('strategy preparation preserves defaults and configures each weapon and hotkey', () => {
  const defaults = prepareStrategy({});
  assert.equal(defaults.temporaryFirst, true); assert.equal(defaults.firearm, false); assert.equal(defaults.spaceHotkey, false);
  for (const [weapon, id, label] of [['primary', 'weapon_main', 'label_attacker_primary'], ['secondary', 'weapon_second', 'label_attacker_secondary']]) {
    const strategy = prepareStrategy({ temporaryFirst: false, mainWeapon: weapon, spaceHotkey: true });
    assert.equal(strategy.temporaryFirst, false); assert.equal(strategy.firearm, true); assert.equal(strategy.spaceHotkey, true);
    assert.equal(strategy.selector, `[id="${id}"][aria-describedby~="${label}"]`);
  }
});

function element(text = '', classes = [], label = '') {
  const e = { textContent: text, isConnected: true, disabled: false, blocked: false, disarmed: false, clicks: 0,
    classList: Object.assign(classes, { contains(name) { return this.includes(name); } }),
    nodeType: 1, parentElement: null, ownerDocument: null, contains(node) { return node === this; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 10, height: 10 }; },
    getAttribute(name) { return name === 'aria-label' ? label : null; },
    matches(selector) { return selector === 'button[type="submit"]' ? this.submit : this.disabled; },
    closest() { return this.blocked || this.disarmed ? this : null; },
    querySelector() { return this.disarmed ? this : null; },
    click() { this.clicks++; } };
  return e;
}
function fixture() {
  const f = { buttons: [], melee: [], temp: [], blocker: false, dialog: false };
  const modal = element('', ['modal___x', 'defender___x']);
  const wrapper = element('', ['dialogWrapper___x']);
  const dialog = element('', ['dialog___x', 'green___x']);
  const dialogButtons = element('', ['dialogButtons___x']);
  modal.querySelectorAll = selector => selector === 'button' ? f.buttons : selector.includes('dialogWrapper___') ? [wrapper] : [];
  wrapper.querySelectorAll = selector => selector.includes('dialog___') ? [dialog] : [];
  dialog.querySelectorAll = selector => selector.includes('dialogButtons___') ? [dialogButtons] : [];
  dialogButtons.querySelectorAll = selector => selector === 'button' ? f.buttons : [];
  const window = element(); const otherWindow = element();
  const area = { querySelectorAll: () => [window] }; const otherArea = { querySelectorAll: () => [otherWindow] };
  f.root = { isConnected: true, contains: () => true, querySelector: () => f.dialog ? modal : null, querySelectorAll(selector) {
    if (selector.includes('playerArea___')) return [area, otherArea];
    if (selector.includes('playerWindow___')) return [window, otherWindow];
    if (selector.includes('role="dialog"')) return [...(f.dialog ? [modal, wrapper, dialogButtons] : []), ...(f.blocker ? [element('', ['loading'])] : [])];
    if (selector === 'button') return f.buttons;
    if (selector.includes('weapon_melee')) { assert.equal(selector, '[id="weapon_melee"][aria-describedby~="label_attacker_melee"]'); return f.melee; }
    if (selector.includes('weapon_temp')) { assert.equal(selector, '[id="weapon_temp"][aria-describedby~="label_attacker_temporary"]'); return f.temp; }
    if (selector.includes('modal___')) return f.dialog ? [modal] : [];
    throw Error(selector);
  } };
  f.doc = { visibilityState: 'visible', hasFocus: () => true, defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', pointerEvents: 'auto', opacity: '1' }) }, elementFromPoint: () => f.hit,
    querySelectorAll: selector => selector === '#attack-root' ? [f.root] : [] };
  const setup = value => { value.ownerDocument = f.doc; value.closest = selector => selector.includes('playerArea___') ? area : (value.blocked || value.disarmed ? value : null); return value; };
  f.setup = setup; f.area = area; f.window = window; f.defenderWindow = otherWindow;
  dialogButtons.contains = node => f.buttons.includes(node);
  f.melee = [setup(element())];
  f.hit = null; f.doc.elementFromPoint = () => f.hit || f.buttons[0] || f.temp[0] || f.melee[0];
  f.dialogNodes = { modal, wrapper, dialog, dialogButtons };
  return f;
}
const active = ['attackStarted___x', 'hoverEnabled___x', 'c-pointer'];
function weapons(f) {
  f.hit = null;
  f.melee = [f.setup(element('', [...active], 'Attack with a melee weapon'))];
  f.temp = [f.setup(element('', [...active], 'Attack with a temporary weapon'))];
}
function empty(f) { f.temp = [f.setup(element('', ['attackStarted___x', 'emptySlot___x'], 'This weapon is not available'))]; f.hit = f.melee[0]; }
const route = { hostname: 'www.torn.com', pathname: '/page.php', search: '?sid=attack&user2ID=1' };
function key(overrides = {}) { return { isTrusted: true, defaultPrevented: false, code: 'Space', repeat: false,
  target: { closest: () => null }, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {}, ...overrides }; }
function input(f, event = key()) { handleInput(event, f.doc, route, 'keyboard'); }

test('configured melee strategy reaches both input paths and rejects duplicate roots and stale layout', () => {
  const f = fixture(); weapons(f); const strategy = prepareStrategy({ temporaryFirst: false, mainWeapon: 'melee' });
  f.hit = f.melee[0]; const button = { parentElement: f.defenderWindow, remove() { this.removed = true; } };
  handleInput(key(), f.doc, route, 'keyboard', strategy);
  handleInput({ isTrusted: true, detail: 1 }, f.doc, route, 'button', strategy, f.root, button);
  assert.equal(f.melee[0].clicks, 2); assert.equal(f.temp[0].clicks, 0);
  f.doc.querySelectorAll = selector => selector === '#attack-root' ? [f.root, f.root] : [];
  handleInput({ isTrusted: true, detail: 1 }, f.doc, route, 'button', strategy, f.root, button);
  assert.equal(button.removed, true); assert.equal(f.melee[0].clicks, 2);
  button.removed = false; button.parentElement = f.window;
  f.doc.querySelectorAll = selector => selector === '#attack-root' ? [f.root] : [];
  handleInput({ isTrusted: true, detail: 1 }, f.doc, route, 'button', strategy, f.root, button);
  assert.equal(button.removed, true); assert.equal(f.melee[0].clicks, 2);
});

test('keyboard listener is installed and removed only when enabled', () => {
  const calls = []; const doc = { addEventListener(...args) { calls.push(['add', ...args]); }, removeEventListener(...args) { calls.push(['remove', ...args]); } };
  const set = createHotkeyLifecycle(doc, route); set(false); set(true); set(true); set(false); set(false);
  assert.equal(calls.length, 2); assert.equal(calls[0][0], 'add'); assert.equal(calls[1][0], 'remove'); assert.equal(calls[0][2], calls[1][2]);
});

test('registered keyboard callback uses stored strategy', () => {
  const f = fixture(); weapons(f); f.hit = f.melee[0];
  let callback; f.doc.addEventListener = (name, fn) => { if (name === 'keydown') callback = fn; };
  f.doc.removeEventListener = () => {}; f.doc.getElementById = () => ({});
  const window = { addEventListener() {} };
  const context = { document: f.doc, window, location: { ...route }, URLSearchParams, Symbol,
    GM_getValue: () => ({ temporaryFirst: false, mainWeapon: 'melee', spaceHotkey: true }), GM_setValue() {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('./web/attack_optimization_web.user.js'), 'utf8'), context);
  assert.equal(typeof callback, 'function'); const event = key(); callback(event);
  assert.equal(f.melee[0].clicks, 1); assert.equal(f.temp[0].clicks, 0); assert.equal(event.prevented, true);
  let stopped = 0;
  for (const target of [{ roleButton: true }, { parentRoleButton: true }]) {
    const excluded = key({ target: { closest(selector) { assert.match(selector, /\[role~="button"\]/); return target; } }, stopImmediatePropagation() { stopped++; } });
    callback(excluded); assert.equal(excluded.prevented, undefined);
  }
  assert.equal(stopped, 0); assert.equal(f.melee[0].clicks, 1);
});

test('entry, active weapons, repeated melee and finishing use current nodes', () => {
  const f = fixture(); const start = f.setup(element('Start fight')); start.submit = true; f.buttons = [start]; f.dialog = true;
  input(f); assert.equal(start.clicks, 1);
  f.buttons = []; f.dialog = false; weapons(f); input(f); assert.equal(f.temp[0].clicks, 1);
  empty(f); for (let i = 0; i < 30; i++) input(f);
  assert.equal(f.melee[0].clicks, 30);
  const old = f.melee[0]; weapons(f); empty(f); input(f);
  assert.equal(old.clicks, 30); assert.equal(f.melee[0].clicks, 1);
  f.melee = [f.setup(element())]; f.temp = []; f.hit = null; const leave = f.setup(element('leave'));
  f.buttons = [leave, f.setup(element('mug')), f.setup(element('hospitalize'))]; f.buttons.forEach(button => { button.submit = true; }); f.dialog = true; input(f); assert.equal(leave.clicks, 1);
  f.buttons = [element('CONTINUE')]; assert.equal(action(f.root, f.doc), null);
});

test('fail closed for missing, duplicated, disabled, disarmed, loading and ambiguous controls', () => {
  const f = fixture(); weapons(f); const temp = f.temp[0];
  f.temp = []; assert.equal(action(f.root, f.doc), null);
  f.temp = [temp, temp]; assert.equal(action(f.root, f.doc), null);
  f.temp = [temp]; temp.disabled = true; assert.equal(action(f.root, f.doc), null);
  temp.disabled = false; temp.disarmed = true; assert.equal(action(f.root, f.doc), null);
  temp.disarmed = false; f.blocker = true; assert.equal(action(f.root, f.doc), null);
  f.blocker = false; f.buttons = [element('Join')]; assert.equal(action(f.root, f.doc), null);
  f.buttons = []; empty(f); f.melee[0].disabled = true; assert.equal(action(f.root, f.doc), null);
  f.melee[0].disabled = false; f.temp[0].classList.push('c-pointer'); assert.equal(action(f.root, f.doc), null);
  f.temp = [element('', ['attackStarted___x'], 'This weapon is not available')]; assert.equal(action(f.root, f.doc), null);
  f.melee = []; assert.equal(action(f.root, f.doc), null);
});

test('fresh trusted unmodified focused input only; no retries or keyboard button duplication', () => {
  const f = fixture(); weapons(f); const t = f.temp[0];
  for (const e of [key({ isTrusted: false }), key({ repeat: true }), key({ defaultPrevented: true }),
    key({ shiftKey: true }), key({ target: { closest: () => ({}) } })]) input(f, e);
  f.doc.hasFocus = () => false; input(f); f.doc.hasFocus = () => true;
  f.doc.visibilityState = 'hidden'; input(f); f.doc.visibilityState = 'visible';
  handleInput({ isTrusted: true, detail: 0 }, f.doc, route, 'button');
  handleInput(key(), f.doc, { ...route, search: '?sid=other' }, 'keyboard');
  assert.equal(t.clicks, 0); input(f); assert.equal(t.clicks, 1); input(f); assert.equal(t.clicks, 2);
});

test('entry rejects duplicate and disabled start, and finish requires all three controls', () => {
  const f = fixture(); const start = f.setup(element('Start fight')); start.submit = true;
  f.dialog = true; f.buttons = [start, start]; assert.equal(action(f.root, f.doc), null);
  f.buttons = [start]; start.disabled = true; assert.equal(action(f.root, f.doc), null);
  f.buttons = [element('leave'), element('mug')]; assert.equal(action(f.root, f.doc), null);
});


test('recognized dialogs reject pending, result, unexpected and conflicting states', () => {
  const f = fixture(); f.dialog = true;
  const start = f.setup(element('Start fight')); start.submit = true; f.buttons = [start];
  assert.equal(action(f.root, f.doc), start);
  start.disabled = true; start.textContent = ''; f.blocker = true;
  assert.equal(action(f.root, f.doc), null);
  f.blocker = false; f.buttons = [element('CONTINUE')]; assert.equal(action(f.root, f.doc), null);
  const leave = f.setup(element('leave'));  const mug = f.setup(element('mug')); const hospitalize = f.setup(element('hospitalize'));
  f.buttons = [leave, mug, hospitalize]; f.buttons.forEach(button => { button.submit = true; });
  assert.equal(action(f.root, f.doc), leave);
  mug.disabled = true; assert.equal(action(f.root, f.doc), null); mug.disabled = false;
  f.blocker = true; assert.equal(action(f.root, f.doc), null); f.blocker = false;
  f.dialogNodes.dialog.classList.splice(1, 1); assert.equal(action(f.root, f.doc), null);
  f.dialogNodes.dialog.classList.push('green___x'); f.buttons.push(element('Join'));
  assert.equal(action(f.root, f.doc), null);
});

test('mount uses the defender window and never duplicates', () => {
  const f = fixture(); let created = null;
  const window = f.window; f.defenderWindow.appendChild = button => { button.parentElement = f.defenderWindow; created = button; };
  let windows = [window];
  const area = f.area; area.querySelectorAll = () => windows;
  const melee = element(); melee.closest = selector => selector.includes('playerArea___') ? area : null;
  f.melee = [melee];
  f.doc.getElementById = () => created;
  f.doc.createElement = () => ({ style: {}, dataset: {}, addEventListener(type, fn) { this.listener = fn; } });
  assert.equal(mount(f.doc, route), true); assert.equal(created.textContent, 'ATTACK');
  assert.deepEqual(created.style, { position: 'absolute', zIndex: '2', left: '50%', bottom: '40px', transform: 'translateX(-50%)', width: '160px', maxWidth: '90%', minWidth: '0', boxSizing: 'border-box', height: '34px', border: '1px solid #656565', borderRadius: '5px', backgroundColor: '#262626', color: '#f1f1f1', font: '600 13px/1.2 Arial,sans-serif', boxShadow: 'none', textTransform: 'uppercase', opacity: '1', animation: 'none', transition: 'none' });
  assert.equal(mount(f.doc, route), false);
  const start = f.setup(element('Start fight')); start.submit = true; f.buttons = [start]; f.dialog = true;
  created.listener({ isTrusted: true, detail: 1, stopImmediatePropagation() {} }); assert.equal(start.clicks, 1);
  created.listener({ isTrusted: true, detail: 0, stopImmediatePropagation() {} }); assert.equal(start.clicks, 1);
  created = null; windows = [window, {}]; assert.equal(mount(f.doc, route), false);
  windows = [window]; f.melee = [melee, melee]; assert.equal(mount(f.doc, route), false);
  f.melee = []; assert.equal(mount(f.doc, route), false);
  f.melee = [melee]; melee.closest = () => null; assert.equal(mount(f.doc, route), false);
  assert.equal(mount(f.doc, { ...route, search: '?sid=other' }), false);
});


test('visibility, hit testing and accepted input isolation', () => {
  const f = fixture(); weapons(f); const temp = f.temp[0];
  f.doc.elementFromPoint = () => ({}); assert.equal(action(f.root, f.doc), null);
  f.doc.elementFromPoint = () => temp;
  f.doc.defaultView.getComputedStyle = () => ({ display: 'block', visibility: 'visible', pointerEvents: 'none', opacity: '1' });
  assert.equal(action(f.root, f.doc), null);
  f.doc.defaultView.getComputedStyle = () => ({ display: 'block', visibility: 'visible', pointerEvents: 'auto', opacity: '1' });
  let stopped = 0; const event = key({ stopImmediatePropagation() { stopped++; } });
  input(f, event); assert.equal(stopped, 1); assert.equal(event.prevented, true); assert.equal(temp.clicks, 1);
  const join = element('Join Fight'); f.buttons = [join]; assert.equal(action(f.root, f.doc), null);
});


test('a stale mounted button cannot dispatch after target navigation or root replacement', () => {
  const f = fixture(); const melee = f.setup(element()); f.melee = [melee];
  let button; f.defenderWindow.appendChild = node => { node.parentElement = f.defenderWindow; button = node; };
  f.doc.getElementById = () => button || null;
  f.doc.createElement = () => ({ style: {}, dataset: {}, remove() { this.removed = true; }, addEventListener(type, fn) { this.listener = fn; } });
  const current = { ...route }; assert.equal(mount(f.doc, current), true);
  current.search = '?sid=attack&user2ID=2';
  button.listener({ isTrusted: true, detail: 1, stopImmediatePropagation() {} }); assert.equal(button.removed, true);
  button = null; current.search = route.search; assert.equal(mount(f.doc, current), true);
  f.root.isConnected = false;
  button.listener({ isTrusted: true, detail: 1, stopImmediatePropagation() {} }); assert.equal(button.removed, true);
});
