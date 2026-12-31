const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const pda = require('../pda/attack_hospital_timer_pda.user.js');
// Reuse existing controlled fixtures while exercising the maintained PDA source.
function loadFixture(file, edits) {
    let source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    source = source.slice(source.indexOf('function fixture'), source.indexOf("test('"));
    for (const [from, to] of edits) source = source.replace(from, to);
    return vm.runInThisContext(`(function(createTimer, createPersonalTimer) { ${source}; return fixture; })`)(pda.createTimer, pda.createPersonalTimer);
}
const attackFixture = loadFixture('../attack_hospital_timer.test.js', [["const env = { document:", "const env = { apiKey: 'abcdefghijklmnop', document:"]]);
const personalFixture = loadFixture('personal-hospital.test.js', [[/ej_personal_hospital_enabled/g, 'ej_personal_hospital_enabled_pda']]);
const state = seconds => JSON.stringify({ statusIcons: { icons: seconds === null ? {} : { hospital: { timerExpiresAt: seconds } } } });

test('PDA attack timer handles status, stale responses, navigation and combat suspension', () => {
    const f = attackFixture(); f.advance(0); assert.equal(f.requests.length, 1);
    f.win.location.href = 'https://www.torn.com/page.php?sid=attack&user2ID=2'; f.listeners.popstate(); f.advance(0);
    assert.equal(f.requests[0].aborted, true); f.respond(f.requests[0], 'Hospital', 2000); assert.equal(f.timer.getState().active, false);
    f.respond(f.requests[1], 'Hospital', 2000); f.advance(0); assert.equal(f.timer.getState().active, true);
    f.melee.classList = ['attackStarted___x']; f.listeners.resize(); f.advance(0); assert.equal(f.timer.getState().combat, true);
    f.doc.visibilityState = 'hidden'; f.listeners.visibilitychange(); f.advance(90000); assert.equal(f.requests.length, 2);
    f.win.location.href = 'https://www.torn.com/index.php'; f.doc.visibilityState = 'visible'; f.listeners.visibilitychange(); assert.equal(f.timer.getState().targetId, null);
});
test('PDA attack timer retries invalid responses and blocks API errors', () => {
    const f = attackFixture(); f.advance(0); f.requests[0].options.onload({status:200,responseText:'bad'}); f.advance(45000); assert.equal(f.requests.length,2);
    f.requests[1].options.onload({status:200,responseText:JSON.stringify({error:{code:2,error:'invalid'}})}); f.advance(90000); assert.equal(f.requests.length,2); assert.equal(f.timer.getState().blocked,true);
});
test('PDA personal timer follows local expiry updates and cleans up', () => {
    const f = personalFixture(state(3000)); f.personal.navigate(); assert(f.show());
    f.entries.set('sidebarData1',state(2000)); f.advance(1000); assert.match(f.show().textContent, /16:39/);
    f.entries.set('sidebarData1',state(null)); f.advance(1000); assert.equal(f.show(),undefined);
    f.personal.setEnabled(false); assert.equal(f.saved.get('ej_personal_hospital_enabled_pda'),false); assert.equal(f.timers.size,0);
});
test('PDA storage persists values, synchronizes events, and reports write failure', () => {
    const values = new Map(), listeners = {}, alerts = [];
    const win = { localStorage:{ getItem:k=>values.get(k) ?? null, setItem:(k,v)=>values.set(k,v) }, addEventListener:(name,fn)=>listeners[name]=fn, alert:x=>alerts.push(x) };
    const storage = pda.createPdaStorage(win); assert.equal(storage.setValue('enabled',true),true); assert.equal(pda.createPdaStorage(win).getValue('enabled',false),true);
    let received; storage.listen('enabled',(_k,_o,value)=>{received=value;}); listeners.storage({key:'enabled',newValue:'false'}); assert.equal(received,false);
    win.localStorage.setItem=()=>{throw Error('blocked');}; assert.equal(storage.setValue('enabled',true),false); assert.equal(alerts.length,1);
});
test('PDA HTTP adapter handles replies, failures, timeout and late cancellation', async () => {
    let timer, resolve, reject; const calls = [];
    const win = { setTimeout(fn){timer=fn; return 1;}, clearTimeout(){timer=null;} };
    const send = pda.createPdaTransport(win, () => new Promise((ok,fail)=>{resolve=ok;reject=fail;}));
    const options = {url:'https://api.torn.com/',headers:{},timeout:10000,onload:r=>calls.push(r),onerror:()=>calls.push('error'),ontimeout:()=>calls.push('timeout')};
    send(options); resolve({status:200,responseText:'{}'}); await Promise.resolve(); assert.deepEqual(calls.shift(),{status:200,responseText:'{}'});
    send(options); reject(Error('network')); await Promise.resolve(); assert.equal(calls.shift(),'error');
    send(options); timer(); resolve({status:200,responseText:'{}'}); await Promise.resolve(); assert.deepEqual(calls,['timeout']); calls.length=0;
    const handle=send(options); handle.abort(); resolve({status:200,responseText:'{}'}); await Promise.resolve(); assert.deepEqual(calls,[]);
});
test('PDA settings require one matching header identity and a placement anchor', () => {
    const nodes = [], parent = {}, location = { href: 'https://www.torn.com/profiles.php?XID=12' };
    let links = [], anchorPresent = true, headerQueries = 0;
    function element(tag) { return { tagName: tag, style: {}, children: [], appendChild(child) { this.children.push(child); },
        addEventListener() {}, remove() { const i = nodes.indexOf(this); if (i >= 0) nodes.splice(i, 1); } }; }
    const anchor = { parentElement: parent, before(node) { node.parentElement = parent; nodes.push(node); } };
    const container = { querySelectorAll: s => s === ':scope > .medals-wrapper' && anchorPresent ? [anchor] : [] };
    const root = { querySelectorAll: s => s === '.user-profile' ? [container] : [] };
    const doc = { documentElement: {}, createElement: element, querySelectorAll(s) {
        if (s.startsWith('#header-root')) { headerQueries++; return links.map(href => ({ href })); }
        if (s.startsWith('#sidebarroot')) throw Error('Unexpected sidebar query');
        if (s === '#profileroot') return [root];
        if (s.includes('ej-attack-hospital-timer-settings')) return nodes;
        return [];
    } };
    class Observer { observe() {} disconnect() {} }
    const win = { location, MutationObserver: Observer, setTimeout: () => 1, clearTimeout() {} };
    const personal = { onSettingsChange() {}, isEnabled: () => false };
    const profile = pda.createProfileSettings({ document: doc, window: win }, personal);
    const link = id => `https://www.torn.com/profiles.php?XID=${id}`;
    profile.navigate(); assert.equal(nodes.length, 0, 'missing identity');
    links = ['https://example.com/profiles.php?XID=12']; profile.navigate(); assert.equal(nodes.length, 0, 'invalid identity');
    links = [link(12), link(13)]; profile.navigate(); assert.equal(nodes.length, 0, 'ambiguous identity');
    links = [link(12), link(12)]; anchorPresent = false; profile.navigate(); assert.equal(nodes.length, 0, 'missing anchor');
    anchorPresent = true; profile.navigate(); assert.equal(nodes.length, 1, 'own profile with one unique identity');
    profile.navigate(); assert.equal(nodes.length, 1, 'no duplicate settings');
    location.href = link(13); profile.navigate(); assert.equal(nodes.length, 0, 'other profile');
    assert.equal(headerQueries, 7);
});

test('PDA synchronous HTTP failures are reported asynchronously', async () => {
    const events=[]; const send=pda.createPdaTransport({setTimeout:()=>1,clearTimeout(){}},()=>{throw Error('unavailable');});
    send({timeout:100,url:'',headers:{},onerror:()=>events.push('error')}); assert.deepEqual(events,[]); await Promise.resolve(); assert.deepEqual(events,['error']);
});
