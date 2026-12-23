const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPersonalTimer, createProfileSettings } = require('../web/attack_hospital_timer_web.user.js');

function fixture(initial = null, saved = new Map([['ej_personal_hospital_enabled', true]])) {
    let time = 1_000_000, sequence = 0, currentHeader, faction, factionAvailable = true, dividerAvailable = true;
    const timers = new Map(), observers = [], entries = new Map(), stats = { keys: 0, reads: 0, headerQueries: 0, factionQueries: 0 };
    if (initial !== null) entries.set('sidebarData1', initial);
    function makeHeader() {
        const heading = { kind: 'heading' }, links = { kind: 'links' };
        const h = { children: [heading, links], isConnected: true, setAttribute() {}, removeAttribute() {},
            querySelector(s) { stats.headerQueries++; return s.includes('skip-to-content') ? heading : s.includes('page-head-delimiter') ? (dividerAvailable ? {} : null) : links; },
            insertBefore(el, before) { this.children.splice(this.children.indexOf(before), 0, el); el.parent = this; el.isConnected = true; } };
        for (const el of [heading, links]) Object.defineProperty(el, 'nextElementSibling', { get() { return h.children[h.children.indexOf(el) + 1] || null; } });
        return h;
    }
    currentHeader = makeHeader();
    const root = {};
    faction = { isConnected: true, parentElement: root, querySelector: () => currentHeader };
    const doc = { visibilityState: 'visible', documentElement: {}, head: { appendChild() {} }, querySelector: s => { stats.factionQueries++; return s === '#factions' && factionAvailable ? faction : null; },
        createElement() { const el = { style: {}, dataset: {}, textContent: '', isConnected: false,
            remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.isConnected = false; this.parent = null; } };
            Object.defineProperty(el, 'nextElementSibling', { get() { return el.parent?.children[el.parent.children.indexOf(el) + 1] || null; } }); return el; } };
    class Observer { constructor(fn) { this.fn = fn; this.active = false; observers.push(this); } observe() { this.active = true; } disconnect() { this.active = false; } }
    const storage = { get length() { return entries.size; }, key(i) { stats.keys++; return [...entries.keys()][i]; }, getItem(k) { stats.reads++; return entries.get(k) ?? null; } };
    const win = { location: { href: 'https://www.torn.com/factions.php?step=your&type=1' }, sessionStorage: storage, MutationObserver: Observer,
        setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, at: time + delay }); return id; }, clearTimeout(id) { timers.delete(id); } };
    let onChange;
    const personal = createPersonalTimer({ document: doc, window: win, now: () => time,
        getValue: (key, fallback) => saved.has(key) ? saved.get(key) : fallback,
        setValue: (key, value) => saved.set(key, value),
        listen: (_key, callback) => { onChange = callback; } });
    function advance(ms) { const end = time + ms; for (;;) { let next, id; for (const [k,v] of timers) if (v.at <= end && (!next || v.at < next.at)) { id = k; next = v; } if (!next) break; timers.delete(id); time = next.at; next.fn(); } time = end; }
    function show() { return currentHeader.children.find(x => x.id === 'ej-personal-hospital-countdown'); }
    return { personal, entries, win, doc, timers, observers, stats, saved, advance, show, remote(value) { onChange(null, null, value, true); }, setFactionAvailable(value) { factionAvailable = value; }, setDividerAvailable(value) { dividerAvailable = value; observers.filter(x => x.active).forEach(x => x.fn()); }, replaceHeader() { currentHeader.isConnected = false; currentHeader = makeHeader(); observers.filter(x => x.active).forEach(x => x.fn([{ target: currentHeader }])); }, header: () => currentHeader };
}
const state = seconds => JSON.stringify({ statusIcons: { icons: seconds === null ? {} : { hospital: { timerExpiresAt: seconds } } } });

test('healthy onset, partial recovery, thresholds, release and natural expiry', () => {
    const f = fixture(state(null)); f.personal.navigate(); assert.equal(f.show(), undefined); assert.equal(f.timers.size, 1);
    f.entries.set('sidebarData1', state(2300)); f.advance(1000); assert.equal(f.show().textContent, 'Hospital: 21:39'); assert.equal(f.show().style.color, '#fb923c');
    f.entries.set('sidebarData1', state(2202)); f.advance(1000); assert.equal(f.show().textContent, 'Hospital: 20:00'); assert.equal(f.show().style.color, '#4ade80');
    f.entries.set('sidebarData1', state(null)); f.advance(1000); assert.equal(f.show(), undefined);
    f.entries.set('sidebarData1', state(1005)); f.advance(1000); assert(f.show()); f.advance(1000); assert.equal(f.show(), undefined);
});

test('hospitalized initialization, cached reads and header replacement', () => {
    const f = fixture(state(1600)); f.personal.navigate(); assert.equal(f.show().textContent, 'Hospital: 10:00');
    const enumerated = f.stats.keys; f.advance(5000); assert.equal(f.stats.keys, enumerated); assert.equal(f.timers.size, 1);
    const old = f.show(); f.replaceHeader(); assert.equal(old.isConnected, false); assert.equal(f.show().textContent, 'Hospital: 09:55');
    assert.equal(f.observers.filter(x => x.active).length, 1); assert.equal(f.header().children.length, 3);
});

test('missing, malformed, ambiguous and replaced storage fail closed and recover', () => {
    const f = fixture(); f.personal.navigate(); assert.equal(f.show(), undefined);
    f.entries.set('sidebarData1', '{'); f.advance(10000); assert.equal(f.show(), undefined); const enumerated = f.stats.keys; f.advance(1000); assert.equal(f.stats.keys, enumerated);
    f.entries.set('sidebarData1', state(2000)); f.advance(1000); assert(f.show());
    f.entries.set('sidebarData2', state(2100)); f.advance(1000); assert.equal(f.show(), undefined);
    f.entries.delete('sidebarData1'); f.advance(10000); assert.equal(f.show().textContent, 'Hospital: 17:57');
    f.entries.delete('sidebarData2'); f.entries.set('sidebarData3', state(1800)); f.advance(1000); assert.equal(f.show().textContent, 'Hospital: 12:56');
    f.entries.set('sidebarData3', JSON.stringify({ statusIcons: { icons: { hospital: { timerExpiresAt: '1800' } } } })); f.advance(1000); assert.equal(f.show(), undefined);
});

test('navigation and visibility pause, resume and avoid duplicate work', () => {
    const f = fixture(state(1500)); f.personal.navigate(); f.personal.navigate(); assert.equal(f.timers.size, 1); assert.equal(f.observers.filter(x => x.active).length, 1);
    f.win.location.href = 'https://www.torn.com/factions.php?step=your&type=2'; f.personal.navigate(); assert(f.show()); assert.equal(f.timers.size, 1);
    f.doc.visibilityState = 'hidden'; f.personal.visibility(); assert.equal(f.timers.size, 0); assert.equal(f.show(), undefined); assert.equal(f.observers.filter(x => x.active).length, 0);
    f.doc.visibilityState = 'visible'; f.personal.visibility(); assert(f.show()); assert.equal(f.timers.size, 1);
    f.win.location.href = 'https://www.torn.com/factions.php?step=profile'; f.personal.navigate(); assert.equal(f.timers.size, 0); assert.equal(f.show(), undefined);
});


test('default off, immediate toggling, persistence and disabled resource cleanup', () => {
    const saved = new Map(), f = fixture(state(1600), saved);
    f.personal.navigate(); f.personal.visibility(); f.advance(3000);
    assert.equal(f.stats.reads, 0); assert.equal(f.stats.keys, 0); assert.equal(f.timers.size, 0);
    assert.equal(f.observers.length, 0); assert.equal(f.show(), undefined);
    assert.equal(f.personal.isEnabled(), false);
    f.personal.setEnabled(true); assert.equal(saved.get('ej_personal_hospital_enabled'), true); assert(f.show());
    assert.equal(f.timers.size, 1); assert.equal(f.observers.filter(x => x.active).length, 1);
    assert.equal(f.personal.isEnabled(), true);
    const resumed = fixture(state(1600), saved); resumed.personal.navigate(); assert(resumed.show());
    f.remote(false); const reads = f.stats.reads, keys = f.stats.keys;
    assert.equal(f.show(), undefined);
    assert.equal(f.timers.size, 0); assert.equal(f.observers.filter(x => x.active).length, 0);
    f.personal.navigate(); f.personal.visibility(); f.advance(5000);
    assert.equal(f.stats.reads, reads); assert.equal(f.stats.keys, keys);
    f.personal.setEnabled(false);
    const reloaded = fixture(state(1600), saved); reloaded.personal.navigate(); assert.equal(reloaded.show(), undefined);
    f.personal.setEnabled(true); assert(f.show()); f.personal.setEnabled(false); assert.equal(f.timers.size, 0); assert.equal(f.show(), undefined);
});

test('own-profile settings placement, toggle and cross-tab synchronization', () => {
    const f = fixture(state(1600), new Map());
    const location = { href: 'https://www.torn.com/profiles.php?XID=12' };
    const nodes = [], parent = {};
    function element(tag) {
        return { tagName: tag, style: {}, children: [], parentElement: null,
            appendChild(child) { child.parentElement = this; this.children.push(child); },
            addEventListener(name, callback) { this[name] = callback; },
            remove() { const i = nodes.indexOf(this); if (i >= 0) nodes.splice(i, 1); this.parentElement = null; } };
    }
    const anchor = { parentElement: parent, before(node) { node.parentElement = parent; nodes.push(node); } };
    const container = { querySelectorAll: selector => selector === ':scope > .medals-wrapper' ? [anchor] : [] };
    const root = { querySelectorAll: selector => selector === '.user-profile' ? [container] : [] };
    const doc = { documentElement: {}, createElement: element, querySelectorAll(selector) {
        if (selector.startsWith('[class^=')) return [{ href: 'https://www.torn.com/profiles.php?XID=12' }];
        if (selector === '#profileroot') return [root];
        if (selector.includes('ej-attack-hospital-timer-settings')) return nodes;
        return [];
    } };
    const profile = createProfileSettings({ document: doc, window: { location } }, f.personal);
    profile.navigate(); assert.equal(nodes.length, 1); const panel = nodes[0];
    assert.equal(panel.tagName, 'details'); assert.equal(panel.children[0].textContent, 'Attack Hospital Timer Settings');
    const input = panel.children[2].children[0]; assert.equal(input.checked, false);
    assert.equal(panel.children[2].children[1].textContent, 'Personal hospital timer');
    input.checked = true; input.change(); assert.equal(f.saved.get('ej_personal_hospital_enabled'), true); assert(f.show());
    f.remote(false); assert.equal(input.checked, false); assert.equal(f.show(), undefined); assert.equal(f.timers.size, 0);
    profile.navigate(); assert.equal(nodes.length, 1);
    location.href = 'https://www.torn.com/profiles.php?XID=13'; profile.navigate(); assert.equal(nodes.length, 0);
});


test('key rediscovery is bounded and detects same-count ambiguity and recovery', () => {
    const f = fixture(state(1600)); f.entries.set('unrelated', 'x'); f.personal.navigate();
    const first = f.stats.keys; f.advance(9000); assert.equal(f.stats.keys, first);
    f.entries.delete('unrelated'); f.entries.set('sidebarData2', state(1700));
    f.advance(1000); assert.equal(f.show(), undefined); const ambiguous = f.stats.keys;
    f.advance(9000); assert.equal(f.stats.keys, ambiguous);
    f.entries.delete('sidebarData2'); f.entries.set('unrelated', 'x'); f.advance(1000); assert(f.show());
    const missing = fixture(); missing.entries.set('unrelated', 'x'); missing.personal.navigate();
    const checked = missing.stats.keys;
    for (let i = 0; i < 9; i++) { missing.entries.set(`other${i}`, 'x'); missing.advance(1000); }
    assert.equal(missing.stats.keys, checked);
    missing.entries.delete('unrelated'); missing.entries.set('sidebarData3', state(1600));
    missing.advance(1000); assert(missing.show());
});

test('unchanged countdown ticks reuse structure and unchanged JSON', () => {
    const f = fixture(state(1600)); f.personal.navigate();
    const queries = f.stats.headerQueries, originalParse = JSON.parse; let parses = 0;
    JSON.parse = (...args) => { parses++; return originalParse(...args); };
    try { f.advance(5000); } finally { JSON.parse = originalParse; }
    assert.equal(parses, 0); assert.equal(f.stats.headerQueries, queries);
    assert.equal(f.show().textContent, 'Hospital: 09:55');
});

test('missing faction root does not observe document and later recovers', () => {
    const f = fixture(state(1600)); f.setFactionAvailable(false); f.personal.navigate();
    assert.equal(f.observers.length, 0); f.advance(20000); assert.equal(f.observers.length, 0);
    f.setFactionAvailable(true); f.advance(1000); assert(f.show());
    assert.equal(f.observers.filter(x => x.active).length, 1);
    f.personal.setEnabled(false); assert.equal(f.observers.filter(x => x.active).length, 0); assert.equal(f.timers.size, 0);
});

test('profile settings skip cleanup queries on unrelated routes', () => {
    let queries = 0;
    const personal = { onSettingsChange() {} };
    const doc = { querySelectorAll() { queries++; return []; } };
    const profile = createProfileSettings({ document: doc, window: { location: { href: 'https://www.torn.com/page.php?sid=attack' } } }, personal);
    profile.navigate(); profile.navigate(); assert.equal(queries, 0);
});


test('countdown waits for the header divider and recovers when it returns', () => {
    const f = fixture(state(1600)); f.setDividerAvailable(false); f.personal.navigate(); assert.equal(f.show(), undefined);
    f.setDividerAvailable(true); assert(f.show()); f.setDividerAvailable(false); assert.equal(f.show(), undefined);
});
