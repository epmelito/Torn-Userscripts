const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTimer, readTargetId, format } = require('./web/attack_hospital_timer_web.user.js');

function fixture(options = {}) {
    let time = 1000000, id = 0, ready = options.ready !== false, phase = options.phase || 'hospital';
    const observers = [], listenerOptions = {};
    const timers = new Map(), requests = [], listeners = {}, menus = {};
    const parent = { insertBefore() {} };
    const melee = { classList: [], closest: () => area };
    const panel = { contains: () => false, closest: selector => selector.includes('playersModelWrap___') ? shared : null };
    const shared = { contains: node => node === area, getBoundingClientRect: () => ({ top: 200, bottom: 600, right: 700, width: 320 }) };
    const area = { querySelectorAll: selector => selector.includes('playerWindow') ? [panel] : [] };
    const title = { textContent: 'This person is currently in hospital and cannot be attacked' };
    const dialog = { classList: ['dialog___x', 'red___x'], querySelectorAll: selector => selector.includes('title___') && phase === 'hospital' ? [title] : [] };
    const wrapper = { querySelectorAll: selector => selector.includes('dialog___') && phase === 'hospital' ? [dialog] : [] };
    const modal = { classList: ['modal___x', 'defender___x'],
        get textContent() { return phase === 'result' ? 'You defeated Player CONTINUE' : ''; },
        querySelectorAll(selector) {
            if (selector.includes('dialogWrapper___')) return phase === 'hospital' ? [wrapper] : [];
            if (selector !== 'button' || phase === 'hospital' || phase === 'unknown') return [];
            const labels = phase === 'start' ? ['Start fight'] : phase === 'result' ? ['CONTINUE'] : phase === 'finishing' ? ['', 'mug', 'hospitalize'] : ['leave', 'mug', 'hospitalize'];
            return labels.map(textContent => ({ textContent, matches: () => phase === 'finishing' }));
        },
        querySelector: () => phase === 'finishing' ? {} : null };
    const root = { parentNode: parent, contains: node => node === shared, getBoundingClientRect: () => ({ top: 200, bottom: 600, left: 0, right: 700 }), querySelectorAll(selector) {
        if (selector.includes('weapon_melee')) return [melee];
        if (selector.includes('playerArea')) return [area];
        if (selector.includes('playerWindow')) return [panel];
        if (selector.includes('modal___')) return phase === 'idle' ? [] : [modal];
        return [];
    }, querySelector: () => null };
    let displayed = null, colorWrites = [];
    const body = {};
    panel.appendChild = el => { displayed = el; el.isConnected = true; el.parentNode = panel; };
    const doc = { visibilityState: 'visible', body, documentElement: {},
        querySelectorAll: selector => selector === '#attack-root' && ready ? [root] : [],
        addEventListener: (name, fn, options) => { listeners[name] = fn; listenerOptions[name] = options; },
        elementsFromPoint: () => [],
        createElement() {
            const values = {};
            const style = new Proxy(values, { set(target, name, value) {
                if (name === 'color') colorWrites.push(value);
                if (name === 'cssText') target.color = '#f1f1f1';
                target[name] = value; return true;
            } });
            return { isConnected: false, style, dataset: {}, setAttribute() {}, remove() { this.isConnected = false; } };
        } };
    class Observer { constructor(fn) { this.fn = fn; this.active = false; observers.push(this); } observe() { this.active = true; } disconnect() { this.active = false; } }
    const win = { location: { href: 'https://www.torn.com/page.php?sid=attack&user2ID=1' }, innerWidth: 1000, innerHeight: 800, MutationObserver: Observer, Element: class {},
        setTimeout(fn, delay) { const key = ++id; timers.set(key, { fn, at: time + delay }); return key; },
        clearTimeout(key) { timers.delete(key); }, addEventListener(name, fn) { listeners[name] = fn; }, alert() {}, prompt() {} };
    const env = { document: doc, window: win, now: () => time, getValue: () => 'abcdefghijklmnop', setValue() {}, menu: (n, fn) => { menus[n] = fn; },
        send(options) { const item = { options, aborted: false, abort() { this.aborted = true; } }; requests.push(item); return item; } };
    const timer = createTimer(env);
    function advance(ms) {
        const end = time + ms;
        for (;;) {
            let next, key;
            for (const [k, t] of timers) if (t.at <= end && (!next || t.at < next.at)) { key = k; next = t; }
            if (!next) break;
            timers.delete(key); time = Math.max(time, next.at); next.fn();
        }
        time = end;
    }
    function respond(item, status, until) { item.options.onload({ status: 200, responseText: JSON.stringify({ profile: { status: { state: status, until } } }) }); }
    return { timer, win, doc, requests, timers, listeners, listenerOptions, observers, menus, melee, title, dialog, colorWrites, advance, respond, display: () => displayed, time: () => time, setTime: t => { time = t; }, setReady: value => { ready = value; }, setPhase: value => { phase = value; } };
}

test('timestamp formatting and route parsing stay explicit', () => {
    assert.equal(format(3661), '1:01:01');
    assert.equal(readTargetId('https://www.torn.com/page.php?sid=attack&user2ID=17'), '17');
    assert.equal(readTargetId('https://www.torn.com/page.php?sid=other&user2ID=17'), null);
});

test('absolute countdown, delayed callbacks and changed expiry', () => {
    const f = fixture(); f.advance(0); assert.equal(f.requests.length, 1);
    f.respond(f.requests[0], 'Hospital', 1060); f.advance(0);
    assert.equal(f.timer.getState().until, 1060); assert.equal(f.display().textContent, 'Hospital: 01:00');
    f.setTime(f.time() + 5500); f.advance(0);
    assert.equal(f.display().textContent, 'Hospital: 00:55');
    f.advance(24500); assert.equal(f.requests.length, 2);
    f.respond(f.requests[1], 'Hospital', 1120); assert.equal(f.timer.getState().until, 1120);
});

test('target changes abort requests and ignore stale responses', () => {
    const f = fixture(); f.advance(0); const old = f.requests[0];
    f.win.location.href = 'https://www.torn.com/page.php?sid=attack&user2ID=2'; f.listeners.popstate();
    assert.equal(old.aborted, true); f.advance(0); assert.equal(f.requests.length, 2);
    f.respond(old, 'Hospital', 2000); assert.equal(f.timer.getState().targetId, '2'); assert.equal(f.timer.getState().active, false);
    f.respond(f.requests[1], 'Hospital', 2000); assert.equal(f.timer.getState().active, true);
});

test('hidden tabs suspend and restore; off-route cleanup stops recurring work', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1200); f.advance(1000);
    f.doc.visibilityState = 'hidden'; f.listeners.visibilitychange(); f.advance(90000);
    assert.equal(f.requests.length, 1); assert.equal(f.timers.size, 0);
    f.doc.visibilityState = 'visible'; f.listeners.visibilitychange(); f.advance(0); assert.equal(f.requests.length, 2);
    f.win.location.href = 'https://www.torn.com/index.php'; f.listeners.popstate();
    assert.equal(f.requests[1].aborted, true); assert.equal(f.timers.size, 0);
    f.advance(120000); assert.equal(f.requests.length, 2);
});

test('retry cadence, invalid hospital data and supported revisit after completed state', () => {
    const f = fixture(); f.advance(0); f.requests[0].options.onerror();
    f.advance(44999); assert.equal(f.requests.length, 1); f.advance(1); assert.equal(f.requests.length, 2);
    f.respond(f.requests[1], 'Hospital', null); f.advance(44999); assert.equal(f.requests.length, 2);
    f.advance(1); assert.equal(f.requests.length, 3); f.respond(f.requests[2], 'Okay', 0);
    f.advance(100000); assert.equal(f.requests.length, 3);
    f.listeners.popstate(); f.advance(0); assert.equal(f.requests.length, 4);
    f.respond(f.requests[3], 'Hospital', 2000); assert.equal(f.timer.getState().active, true);
});


test('combat state cancels tracking and resumes only after a supported signal', () => {
    const f = fixture(); f.advance(0); const request = f.requests[0];
    f.melee.classList = ['attackStarted___x']; f.listeners.resize(); f.advance(0);
    assert.equal(request.aborted, true); assert.equal(f.timer.getState().combat, true);
    f.advance(60000); assert.equal(f.requests.length, 1);
    f.melee.classList = []; f.setPhase('victory'); f.listeners.resize(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'victory'); assert.equal(f.requests.length, 1);
    f.setPhase('result'); f.listeners.resize(); f.advance(0); assert.equal(f.requests.length, 1);
    f.setPhase('idle'); f.listeners.resize(); f.advance(0); assert.equal(f.requests.length, 2);
});

test('API errors block retries and invalid expiry never becomes a valid status', () => {
    const f = fixture(); f.advance(0);
    f.requests[0].options.onload({ status: 200, responseText: JSON.stringify({ error: { code: 2, error: 'Invalid key' } }) });
    f.advance(120000); assert.equal(f.requests.length, 1); assert.equal(f.timer.getState().blocked, true);
    const g = fixture(); g.advance(0); g.respond(g.requests[0], 'Hospital', true);
    assert.equal(g.timer.getState().completed, false); g.advance(45000); assert.equal(g.requests.length, 2);
});


test('visibility restoration rechecks an expiry that elapsed while hidden', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1010); f.advance(0);
    f.doc.visibilityState = 'hidden'; f.listeners.visibilitychange(); f.advance(35000);
    f.doc.visibilityState = 'visible'; f.listeners.visibilitychange(); f.advance(0);
    assert.equal(f.requests.length, 2);
    f.respond(f.requests[1], 'Hospital', 1100); assert.equal(f.timer.getState().until, 1100);
});


test('capture input handles delayed combat and does not observe every melee action', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1200); f.advance(1000);
    assert.deepEqual(f.listenerOptions.click, { capture: true, passive: true });
    assert.deepEqual(f.listenerOptions.keydown, { capture: true, passive: true });
    const button = { id: 'likidy-attack-controller-button', textContent: 'ATTACK' };
    const target = new f.win.Element(); target.closest = () => button;
    f.listeners.click({ type: 'click', isTrusted: true, target });
    const transition = f.observers.at(-1); assert.equal(transition.active, true);
    f.advance(4000); f.melee.classList = ['attackStarted___x']; transition.fn(); f.advance(0);
    assert.equal(f.timer.getState().combat, true); assert.equal(transition.active, false);
    const count = f.observers.length;
    for (let i = 0; i < 20; i++) f.listeners.click({ type: 'click', isTrusted: true, target });
    assert.equal(f.observers.length, count);
    f.melee.classList = []; f.setPhase('victory'); f.listeners.click({ type: 'click', isTrusted: true, target });
    const finish = f.observers.at(-1); assert.equal(finish.active, true);
    f.setPhase('finishing'); f.advance(4000); finish.fn(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'finishing'); assert.equal(finish.active, true);
    f.setPhase('result'); finish.fn(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'result'); assert.equal(finish.active, false); assert.equal(f.requests.length, 1);
});

test('missing DOM remains unknown and delayed initialization is observed', () => {
    const f = fixture({ ready: false }); f.advance(5000);
    assert.equal(f.timer.getState().combat, null); assert.equal(f.requests.length, 0);
    const observer = f.observers[0]; assert.equal(observer.active, true);
    f.setReady(true); observer.fn(); f.advance(0);
    assert.equal(f.timer.getState().combat, false); assert.equal(observer.active, false);
    assert.equal(f.requests.length, 1);
});

test('scheduled API work checks combat even without an observed input', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1200); f.advance(1000);
    f.melee.classList = ['attackStarted___x']; f.advance(29000);
    assert.equal(f.requests.length, 1); assert.equal(f.timer.getState().combat, true);
    f.listeners.popstate(); assert.equal(f.timer.getState().active, false);
});


test('native Leave observes victory, finishing and confirmed result without premature requests', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1200); f.advance(1000);
    f.melee.classList = ['attackStarted___x']; f.listeners.popstate();
    f.melee.classList = []; f.setPhase('victory');
    const target = new f.win.Element(); target.closest = () => ({ id: '', textContent: 'Leave' });
    f.listeners.click({ type: 'click', isTrusted: true, target });
    const observer = f.observers.at(-1); assert.equal(observer.active, true);
    assert.equal(f.timer.getState().phase, 'victory');
    f.advance(4000); f.setPhase('finishing'); observer.fn(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'finishing'); assert.equal(observer.active, true);
    f.advance(30000); assert.equal(f.requests.length, 1);
    // Use a fresh finishing observer after the bounded one expires.
    f.setPhase('result'); f.listeners.popstate(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'result'); assert.equal(f.requests.length, 1);
});

test('an API response cannot reactivate tracking during confirmed combat', () => {
    const f = fixture(); f.advance(0); f.melee.classList = ['attackStarted___x'];
    f.respond(f.requests[0], 'Hospital', 1200);
    assert.equal(f.timer.getState().combat, true); assert.equal(f.timer.getState().active, false);
    f.advance(60000); assert.equal(f.requests.length, 1);
});


test('hospital and unknown restrictions preserve API-driven tracking', () => {
    const f = fixture(); f.advance(0);
    assert.equal(f.requests.length, 1); assert.equal(f.timer.getState().phase, 'idle');
    f.respond(f.requests[0], 'Hospital', 1200); f.advance(0);
    assert.equal(f.display().textContent, 'Hospital: 03:20');
    f.setPhase('start'); f.listeners.resize(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'idle');
    f.setPhase('unknown'); f.listeners.resize(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'idle'); assert.equal(f.timer.getState().active, true);
    f.advance(60000); assert.equal(f.requests.length, 2);
});


test('unrecognized restriction text and markup do not block initial hospital tracking', () => {
    const wrongTitle = fixture(); wrongTitle.title.textContent = 'YOU DO NOT HAVE ENOUGH ENERGY'; wrongTitle.advance(0);
    assert.equal(wrongTitle.timer.getState().phase, 'idle'); assert.equal(wrongTitle.requests.length, 1);
    const wrongContext = fixture(); wrongContext.dialog.classList = ['dialog___x']; wrongContext.advance(0);
    assert.equal(wrongContext.timer.getState().phase, 'idle'); assert.equal(wrongContext.requests.length, 1);
});

test('unrecognized restrictions never clear a confirmed fight in progress', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1200); f.advance(1000);
    f.melee.classList = ['attackStarted___x']; f.listeners.popstate();
    f.melee.classList = []; f.setPhase('unknown'); f.listeners.resize(); f.advance(0);
    assert.equal(f.timer.getState().phase, 'unknown'); f.advance(60000); assert.equal(f.requests.length, 1);
});


test('countdown colors change only at the specified boundaries and zero removes the timer', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1061); f.advance(0);
    assert.equal(f.display().style.color, '#f1f1f1'); assert.deepEqual(f.colorWrites, []);
    f.advance(1000); assert.equal(f.display().style.color, '#facc15');
    f.advance(49000); assert.equal(f.display().textContent, 'Hospital: 00:11'); assert.deepEqual(f.colorWrites, ['#facc15']);
    f.advance(1000); assert.equal(f.display().style.color, '#fb923c');
    f.advance(6000); assert.equal(f.display().textContent, 'Hospital: 00:04'); assert.deepEqual(f.colorWrites, ['#facc15', '#fb923c']);
    f.advance(1000); assert.equal(f.display().style.color, '#ff4545');
    f.advance(2000); assert.equal(f.display().textContent, 'Hospital: 00:01');
    const timer = f.display(); f.advance(1000); assert.equal(timer.isConnected, false);
    assert.deepEqual(f.colorWrites, ['#facc15', '#fb923c', '#ff4545']);
});

test('an extended hospitalization reverses threshold colors', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1035); f.advance(32000);
    assert.equal(f.display().style.color, '#ff4545'); assert.equal(f.requests.length, 2);
    f.respond(f.requests[1], 'Hospital', 1200);
    assert.equal(f.display().style.color, '#f1f1f1');
    assert.deepEqual(f.colorWrites, ['#facc15', '#fb923c', '#ff4545', '#f1f1f1']);
});

test('visibility restoration recreates the display with the current threshold color', () => {
    const f = fixture(); f.advance(0); f.respond(f.requests[0], 'Hospital', 1010); f.advance(0);
    const original = f.display(); assert.equal(original.style.color, '#fb923c');
    f.doc.visibilityState = 'hidden'; f.listeners.visibilitychange(); f.advance(8000);
    f.doc.visibilityState = 'visible'; f.listeners.visibilitychange(); f.advance(0);
    assert.notEqual(f.display(), original); assert.equal(f.display().style.color, '#ff4545');
});
