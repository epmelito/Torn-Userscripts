const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, 'web/war-attack-links.user.js'), 'utf8');
const handlers = {};
const routes = {};
const opened = [];
const assigned = [];
const style = {};
const location = { hash: '#/war/example', origin: 'https://www.torn.com', assign: url => assigned.push(url) };
const history = {
  pushState(_state, _title, url) { location.hash = url; },
  replaceState(_state, _title, url) { location.hash = url; }
};
const window = { addEventListener: (type, fn) => { routes[type] = fn; }, open: (...args) => opened.push(args) };
window.top = window.self = window;
class Element {
  constructor(kind, parent = null) { this.kind = kind; this.parentElement = parent; }
  closest(selector) {
    for (let item = this; item; item = item.parentElement) {
      if ((selector === 'a[href]' && item.kind === 'link') ||
          (selector === 'ul.members-list li.enemy' && item.kind === 'row') ||
          (selector === '.attack' && item.kind === 'cell')) return item;
    }
    return null;
  }
  contains(item) { for (; item; item = item.parentElement) if (item === this) return true; return false; }
  querySelector() { return this.label || null; }
  querySelectorAll() { return this.profiles || []; }
}
const document = {
  createElement: () => style,
  head: { appendChild() {} },
  addEventListener: (type, fn) => { handlers[type] = fn; }
};
vm.runInNewContext(source, { window, document, location, history, Element, URL });
const row = new Element('row');
const cell = new Element('cell', row);
const label = new Element('label', cell);
label.textContent = 'Attack';
cell.label = label;
row.profiles = [{ href: 'https://www.torn.com/profiles.php?XID=123' }];
function fire(type, target = label, overrides = {}) {
  const event = { target, button: type === 'click' ? 0 : 1, isTrusted: true,
    preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...overrides };
  handlers[type](event);
  return event;
}
const url = 'https://www.torn.com/page.php?sid=attack&user2ID=123';
assert.equal(style.disabled, false);
assert.equal(fire('click').prevented, true);
assert.deepEqual(assigned, [url]);
for (const key of ['ctrlKey', 'metaKey', 'shiftKey']) fire('click', label, { [key]: true });
fire('auxclick');
assert.equal(opened.length, 4);
assert.ok(opened.every(args => args[0] === url && args[1] === '_blank' && args[2] === 'noopener'));
assert.equal(fire('mousedown').prevented, true);
for (const type of ['click', 'auxclick', 'mousedown']) assert.equal(fire(type, label, { isTrusted: false }).prevented, undefined);
assert.equal(fire('click', new Element('link', cell)).prevented, undefined);
assert.equal(fire('click', new Element('label', row)).prevented, undefined);
for (const profiles of [[], [{ href: 'https://evil.example/profiles.php?XID=123' }],
  [{ href: 'https://www.torn.com/profiles.php?XID=0' }],
  [{ href: 'https://www.torn.com/profiles.php?XID=123&XID=456' }],
  [{ href: 'https://www.torn.com/profiles.php?XID=123' }, { href: 'https://torn.com/profiles.php?XID=456' }]]) {
  row.profiles = profiles;
  assert.equal(fire('click').prevented, undefined);
}
row.profiles = [{ href: 'https://www.torn.com/profiles.php?XID=123' }];
history.pushState(null, '', '#/other');
assert.equal(style.disabled, true);
assert.equal(fire('click').prevented, undefined);
history.replaceState(null, '', '#/war/again');
assert.equal(style.disabled, false);
location.hash = '#/other'; routes.hashchange(); assert.equal(style.disabled, true);
location.hash = '#/war/again'; routes.popstate(); assert.equal(style.disabled, false);
console.log('War attack links regression tests passed.');
